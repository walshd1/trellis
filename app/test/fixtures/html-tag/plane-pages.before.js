/* Fixture for app/test/html-tag.smoke.js (HT-17): js/plane/plane-pages.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals), run in the same page after the current file to require the same markup.
 * Never loaded by the app. The original header follows. */
/* Plane-style pages, the part loaded on first use (prefix pl; split out of js/plane/plane.js for the start-up weight): project
 * settings (States, Estimates, Labels, Automations; the dialog and the project-settings-<id> page), the Cycles and cycle pages
 * (cards, burndown, transfer), the Modules and module pages, the Analytics page (tiles and the bar chart builder) and Stickies,
 * with the cycle and module dialogs and every action they use.
 * Loads lazily (lazy, loaded by js/plane/plane.js Lazy.group("planepages")), not at start-up: on first use (one of those pages,
 * an action, the project settings button, the palette's New cycle / New module / New sticky, the n c / n m shortcuts) or when
 * the browser is idle. plane.js keeps their routes, sidebar entries, the drawer section, row chips, sweeps (snapshots, roll-over)
 * and the palette, and stubs each BODY (Lazy.body) and ACT (Lazy.act) defined here; shared helpers come from Plane._h.
 * Exposes: Plane._psOpen (window.planeProjectSettings in plane.js calls it once loaded), Plane._psRefresh (Plane.psRefresh calls it).
 * Tests: test/ui-plane.smoke.js, test/plane-a.smoke.js, test/plane-b.smoke.js, test/r2-plane.smoke.js. */
"use strict";
(() => {
  const P = Plane;
  const { ui, cycles, modules, stickies, cycleById, moduleById, sd, range, projName, scopeName, projectStates, planeStateOf, planeGroupOf,
    setTaskState, enableStates, progressInfo, cycleTasks, snapshotOf, freezeSnapshots, sweepCycles } = P._h;

  /** The States section of project settings: each state with its group, name, colour, default and move/delete controls. */
  function statesHTML(p) {
    const st = projectStates(p.id);
    let h = `<label class="switch"><input type="checkbox" data-act-change="pl-ps-states" data-pid="${p.id}" ${st ? "checked" : ""}><span>${esc(I7s("Use workflow states"))}<span class="sub">${esc(I7s("Group work into Backlog, Unstarted, Started, Completed and Cancelled. Picking a state also sets the task's GTD status."))}</span></span></label>`;
    if (!st) return h;
    const cf = ui().confirm;
    P.GROUPS.forEach(g => {
      const list = P.sortStates(st).filter(s => s.group === g.key);
      h += `<div class="pl-sg"><div class="pl-sg-h"><i class="pl-dot" style="background:${g.color}"></i>${g.label}<span class="muted">${list.length}</span></div>`;
      list.forEach((s, i) => {
        h += `<div class="pl-st-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${esc(s.color)}" data-act-change="pl-ps-st-color" data-pid="${p.id}" data-v="${s.id}" aria-label="Colour of ${esc(s.name)}">
          <input class="ctl sm pl-st-name" value="${esc(s.name)}" maxlength="40" data-act-change="pl-ps-st-name" data-pid="${p.id}" data-v="${s.id}" aria-label="${esc(I7s("State name"))}">
          <button class="chip btnchip ${s.isDefault ? "on" : ""}" data-act="pl-ps-st-default" data-pid="${p.id}" data-v="${s.id}" ${s.isDefault ? "aria-pressed=\"true\"" : ""} title="${esc(I7s("Default state for new tasks"))}">${s.isDefault ? "Default" : I7s("Make default")}</button>
          <span class="pl-st-acts">${list.length > 1 ? `<button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="Move up">${ic("up")}</button>
          <button class="icon-btn sm" data-act="pl-ps-st-move" data-pid="${p.id}" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="Move down">${ic("arrowd")}</button>` : ""}
          <button class="btn sm ${cf === "st:" + s.id ? "danger" : ""}" data-act="pl-ps-st-del" data-pid="${p.id}" data-v="${s.id}" aria-label="Delete state ${esc(s.name)}">${cf === "st:" + s.id ? "Confirm delete" : ic("trash")}</button></span></div>`;
      });
      h += `<form class="pl-st-add" data-form="pl-ps-st-add"><input type="hidden" name="pid" value="${p.id}"><input type="hidden" name="group" value="${g.key}"><input class="ctl sm" name="name" maxlength="40" placeholder="+ Add a state to ${g.label}" aria-label="New ${g.label} state"></form></div>`;
    });
    return h;
  }
  /** The Estimates section: the estimates in use, and the form that sets or changes them (type, template, values). */
  function estimatesHTML(p) {
    const est = p.estimate; const d = ui().estDraft[p.id];
    let h = est ? `<p>${esc(I7s("Using"))} <b>${P.EST_TYPES[est.type]}</b>: ${est.values.map(v => `<span class="chip">${esc(P.estLabel(est, v))}</span>`).join(" ")}</p>` : `<p class="muted">${esc(I7s("No estimates for this project yet."))}</p>`;
    if (!d) return h + `<div class="hstack"><button class="btn sm" data-act="pl-ps-est-edit" data-pid="${p.id}">${est ? I7s("Change estimates") : I7s("Set up estimates")}</button>${est ? `<button class="btn sm" data-act="pl-ps-est-off" data-pid="${p.id}">${esc(I7s("Remove estimates"))}</button>` : ""}</div>`;
    h += `<form class="stack pl-est" data-form="pl-ps-est"><input type="hidden" name="pid" value="${p.id}">
      <div class="seg sm">${Object.entries(P.EST_TYPES).map(([k, l]) => `<button type="button" class="${d.type === k ? "on" : ""}" data-act="pl-ps-est-type" data-pid="${p.id}" data-v="${k}">${l}</button>`).join("")}</div>
      <div class="hstack">${P.EST_TEMPLATES[d.type].map(tp => `<button type="button" class="chip btnchip" data-act="pl-ps-est-tpl" data-pid="${p.id}" data-v="${tp.key}">${tp.label}${tp.values.length ? ` <span class="muted">${tp.values.join(", ")}</span>` : ""}</button>`).join("")}</div>
      <label>${esc(I7s("Values, separated by commas"))}<input class="ctl" name="values" value="${esc(d.values)}" placeholder="${d.type === "categories" ? "S, M, L" : "1, 2, 3"}" aria-label="${esc(I7s("Estimate values"))}"></label>
      <p class="pl-err" role="alert">${esc(d.err || "")}</p>
      <div class="hstack"><button class="btn sm primary">${esc(I7s("Save estimates"))}</button><button type="button" class="btn sm" data-act="pl-ps-est-cancel" data-pid="${p.id}">Cancel</button></div></form>`;
    return h;
  }
  /** The Automations section: archive done tasks, or close open ones, not updated for N months. */
  function automationHTML(p) {
    const a = p.automation || {};
    const sel = (k, label) => `<label class="pl-auto">${label}<select class="ctl sm" data-act-change="pl-ps-auto" data-pid="${p.id}" data-k="${k}">${P.MONTH_CHOICES.map(n => `<option value="${n}" ${(a[k] || 0) === n ? "selected" : ""}>${n ? I7p(n, "month") : "Never"}</option>`).join("")}</select></label>`;
    return `${sel("archiveMonths", I7s("Archive done tasks not updated for"))}${sel("closeMonths", I7s("Close open tasks not updated for"))}<p class="muted pl-small">${esc(I7s("Closing cancels the task. Tasks in a current cycle, or in a module whose target date is still ahead, are left alone. Changes are logged as made by automation."))}</p>`;
  }
  /** Project settings → Labels (Plane 104; wave G): the project's own labels (project.labels, tag names; colours stay the
   * workspace's tagColors), each with its colour and Remove, an add box, and "Add the labels its tasks use". The task's
   * label picker shows them when "Labels belong to a project" (projectLabels, on in the Plane look) is on. */
  function labelsHTML(p) {
    const own = projectLabelList(p); const used = [...new Set(projectTasks(p.id).flatMap(t => t.tags || []))].filter(x => !own.includes(x));
    const note = S.settings.projectLabels ? "" : `<p class="muted pl-small">${esc(LX("gco.pjLabelsOff", "Every label is shared by all projects now. Turn on “Labels belong to a project” in Settings → Choose how Trellis works to pick only these."))}</p>`;
    const rows = own.map(l => `<div class="pl-st-row pl-lb-row" data-pid="${p.id}"><input type="color" class="pl-color" value="${esc(/^#[0-9a-f]{6}$/i.test(tagColor(l)) ? tagColor(l) : "#888888")}" data-act-change="pl-ps-lb-color" data-pid="${p.id}" data-v="${esc(l)}" aria-label="${esc(LX("gco.lbColor", "Colour of {name}", { name: l }))}"><span class="pl-lb-name">#${esc(l)}</span><button class="btn sm" data-act="pl-ps-lb-del" data-pid="${p.id}" data-v="${esc(l)}" aria-label="${esc(LX("gco.lbDel", "Remove the label {name} from this project", { name: l }))}">${ic("trash")}</button></div>`).join("");
    return `${note}${rows || `<p class="muted">${esc(LX("gco.lbNone", "No labels for this project yet."))}</p>`}<form class="pl-st-add" data-form="pl-ps-lb-add"><input type="hidden" name="pid" value="${p.id}"><input class="ctl sm" name="name" maxlength="60" placeholder="${esc(LX("gco.lbAdd", "+ Add a label"))}" aria-label="${esc(LX("gco.lbNew", "New label"))}"></form>${used.length ? `<button class="btn sm" data-act="pl-ps-lb-used" data-pid="${p.id}">${esc(LX("gco.lbUsed", "Add the labels its tasks use ({count})", { count: used.length }))}</button>` : ""}`;
  }
  /** The whole settings dialog body: states, estimates, labels, automations, then the Plane.psSections other files add. */
  function psHTML(p) {
    return `<div class="pl-ps" data-pid="${p.id}"><section><h3>${esc(I7s("States"))}</h3>${statesHTML(p)}</section><section><h3>${esc(I7s("Estimates"))}</h3>${estimatesHTML(p)}</section><section class="pl-ps-labels"><h3>${esc(LX("gco.labels", "Labels"))}</h3>${labelsHTML(p)}</section><section><h3>${esc(I7s("Automations"))}</h3>${automationHTML(p)}</section>${(P.psSections || []).map(f => f(p)).join("")}</div>`; // types.js, home-analytics.js
  }
  /** Open a project's settings dialog and fill it (Plane._psOpen; plane.js's window.planeProjectSettings calls it). */
  function planeProjectSettings(pid) {
    const p = S.projects[pid]; if (!p) return;
    openModal(`<div class="pl-ps-modal" data-pid="${pid}"></div>`);
    psRefresh();
  }
  P._psOpen = planeProjectSettings;
  /** Redraw the open settings dialog in place (Plane.psRefresh). */
  function psRefresh() {
    const box = document.querySelector("#modalWrap .pl-ps-modal"); if (!box) return;
    const p = S.projects[box.dataset.pid]; if (!p) return;
    box.innerHTML = `<h2>Project settings</h2><p class="sub">${esc(p.name)}</p>${psHTML(p)}<div class="row-btns"><button class="btn" data-act="pl-nav" data-v="project-settings-${p.id}">${esc(I7s("Open as page"))}</button><button class="btn primary" data-act="close-modal">Done</button></div>`;
  }
  const psProject = el => S.projects[(el.closest("[data-pid]") || el).dataset.pid];
  const psSave = p => { saveProject(p); psRefresh(); };

  BODY["pl-psettings"] = m => { const p = S.projects[m.pid]; return p ? `<div class="card">${psHTML(p)}</div>` : ""; };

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
    if (!n) return `<div class="pl-bar" aria-label="No tasks"></div>`;
    const useStates = tasks.some(t => planeStateOf(t));
    const segs = useStates ? P.GROUPS.filter(g => g.key !== "backlog").map(g => ({ label: g.label, n: pr.byGroup[g.key], color: g.color })).concat([{ label: "Backlog", n: pr.byGroup.backlog, color: P.groupInfo("backlog").color }])
      : [{ label: "Done", n: pr.done, color: "var(--ok)" }];
    return `<div class="pl-bar" role="img" aria-label="${pr.done} of ${pr.total} done">${segs.filter(s => s.n).map(s => `<i style="width:${(s.n / n * 100).toFixed(1)}%;background:${s.color}" title="${s.label}: ${s.n}"></i>`).join("")}</div>`;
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
    return `<div class="pl-legend">${P.GROUPS.map(g => `<span><i class="pl-dot" style="background:${g.color}"></i>${g.label} <b class="mono">${pr.byGroup[g.key]}</b></span>`).join("")}</div>`;
  }

  /** One cycle's card in the Cycles list. */
  function cycleCard(c) {
    const ts = cycleTasks(c); const T = today(); const s = P.cycleStatus(c, T);
    return `<div class="card pl-card" data-act="nav" data-route="cycle-${c.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${esc(c.name)}</b><span class="chip pl-st-${s}">${esc(P.cycleStatusLabel(c, T))}</span>${(P.statusBadge || (() => ""))(c)}</div>
      <div class="pl-small muted">${esc(range(c.start, c.end))} · ${esc(scopeName(c))}${c.archivedAt ? " · archived" : ""}</div>${progressBar(ts)}<div class="pl-small">${esc(progressText(ts))}</div></div>`;
  }
  BODY["pl-cycles"] = () => {
    const T = today(); const featOn = c => !c.projectId || !P.featureOn || P.featureOn(c.projectId, "cycles"); // Cycles switched off in a project: its cycles are hidden here too
    const live = cycles().filter(c => !c.archivedAt && featOn(c)); const arch = cycles().filter(c => c.archivedAt && featOn(c));
    let h = `<label class="switch pl-roll"><input type="checkbox" data-act-change="pl-rollover" ${S.settings.cycleAutoRollover ? "checked" : ""}><span>${esc(I7s("Move unfinished tasks to the next cycle automatically"))}<span class="sub">${esc(I7s("When a cycle ends, its open tasks go to the next upcoming cycle in the same scope."))}</span></span></label>`;
    if (!cycles().length) return h + emptyHTML("cycle", "No cycles yet", "Create a cycle to time-box a week or two of work, then add tasks to it from their details panel or the cycle page.");
    [["current", "Current"], ["upcoming", "Upcoming"], ["draft", I7s("Drafts")], ["completed", "Completed"]].forEach(([k, l]) => {
      const list = live.filter(c => P.cycleStatus(c, T) === k).sort((a, b) => (a.start || "").localeCompare(b.start || "") * (k === "completed" ? -1 : 1));
      if (list.length) h += `<div class="group"><div class="group-h">${l}<span class="n">${list.length}</span></div><div class="pl-cards">${list.map(cycleCard).join("")}</div></div>`;
    });
    if (arch.length) { const open = S.ui.expanded["pl-carch"] === true; h += `<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-carch" data-default="closed" aria-label="${esc(I7s("Toggle archived cycles"))}">${ic("arrowr")}</button>Archived<span class="n">${arch.length}</span></div>${open ? `<div class="pl-cards">${arch.map(cycleCard).join("")}</div>` : ""}</div>`; }
    return h;
  };

  /** The burndown chart of a cycle as inline SVG. */
  function burndownSVG(b, unit) {
    const W = 640, H = 240, L = 44, R = 14, Tp = 14, B = 36; const n = b.days.length; const ticks = P.axisTicks(b.scope); const max = ticks[ticks.length - 1];
    const x = i => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1)); const y = v => Tp + (1 - v / max) * (H - Tp - B);
    const xl = [...new Set([0, Math.floor((n - 1) / 2), n - 1])];
    const pts = arr => arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return `<div class="pl-chart-scroll"><svg class="pl-chart" viewBox="0 0 ${W} ${H}" style="max-width:${W + 80}px" role="img" aria-label="Burndown chart: remaining ${unit} per day">
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="pl-grid"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`).join("")}
      ${xl.map(i => `<text x="${x(i)}" y="${H - B + 16}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}" class="pl-ax">${esc(sd(b.days[i]))}</text>`).join("")}
      <text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" class="pl-ax">Day</text>
      <text x="12" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax" transform="rotate(-90 12 ${(Tp + H - B) / 2})">Remaining ${unit}</text>
      <polyline points="${pts(b.ideal)}" class="pl-ideal"/>
      ${b.actual.length ? `<polyline points="${pts(b.actual)}" class="pl-actual"/>${b.actual.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" class="pl-pt"><title>${esc(sd(b.days[i]))}: ${fmtNum(v)} ${unit} remaining (ideal ${fmtNum(b.ideal[i])})</title></circle>`).join("")}` : ""}
    </svg></div><div class="pl-legend"><span><i class="pl-line pl-line-ideal"></i>${esc(I7s("Ideal"))}</span><span><i class="pl-line"></i>${esc(I7s("Actual remaining"))}</span></div>`;
  }
  BODY["pl-cycle"] = m => {
    const c = cycleById(m.cid); if (!c) return "";
    const T = today(); const s = P.cycleStatus(c, T); const ts = cycleTasks(c); const u = ui();
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    if (s === "completed" && !c.snapshot) setTimeout(freezeSnapshots, 0);
    let h = `<div class="hstack pl-wrap pl-toolbar">${s === "completed" && !c.archivedAt ? `<button class="btn sm" data-act="pl-cycle-archive" data-v="${c.id}">${ic("archive")}Archive</button>` : ""}${c.archivedAt ? `<button class="btn sm" data-act="pl-cycle-unarchive" data-v="${c.id}">${esc(I7s("Restore from archive"))}</button>` : ""}<button class="btn sm ${u.confirm === "cdel:" + c.id ? "danger" : ""}" data-act="pl-cycle-del" data-v="${c.id}">${ic("trash")}${u.confirm === "cdel:" + c.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (c.description) h += `<p class="pl-desc">${esc(c.description)}</p>`;
    h += `<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${esc(progressText(ts))}</div>${groupLegend(ts)}`;
    if (c.snapshot) h += `<p class="pl-small muted">Frozen when the cycle ended: ${c.snapshot.done} of ${c.snapshot.total - (c.snapshot.cancelled || 0)} done${c.snapshot.points ? `, ${fmtNum(c.snapshot.pointsDone)} of ${fmtNum(c.snapshot.points)} points` : ""}.</p>`;
    if (s === "completed" && open.length) {
      const targets = cycles().filter(o => o.id !== c.id && !o.archivedAt && ["upcoming", "current"].includes(P.cycleStatus(o, T)));
      h += u.transfer === c.id ? `<div class="hstack pl-wrap">${targets.length ? `<select class="ctl sm" id="pl-transfer-to" aria-label="${esc(I7s("Move to cycle"))}">${targets.map(o => `<option value="${o.id}">${esc(o.name)} · ${esc(P.cycleStatusLabel(o, T))}</option>`).join("")}</select><button class="btn sm primary" data-act="pl-transfer-go" data-v="${c.id}">Move ${I7p(open.length, "task")}</button>` : `<span class="muted">${esc(I7s("Create an upcoming cycle first, then transfer the tasks."))}</span>`}<button class="btn sm" data-act="pl-transfer" data-v="">Cancel</button></div>`
        : `<button class="btn sm" data-act="pl-transfer" data-v="${c.id}">${ic("next")}Transfer ${I7p(open.length, "incomplete task")}</button>`;
    }
    h += `</div>`;
    const hasPts = ts.some(t => P.pointsOf(t));
    const mode = hasPts && u.burn === "points" ? "points" : "count";
    const b = P.burndown(ts, c, mode, T);
    h += `<div class="card pl-sec"><div class="pl-card-h"><div class="section-t">${esc(I7s("Burndown"))}</div>${hasPts ? `<span class="seg sm"><button class="${mode === "count" ? "on" : ""}" data-act="pl-burn" data-v="count">Tasks</button><button class="${mode === "points" ? "on" : ""}" data-act="pl-burn" data-v="points">${esc(I7s("Points"))}</button></span>` : ""}</div>${b ? (b.scope ? burndownSVG(b, mode === "points" ? "points" : "tasks") : `<p class="muted">${esc(I7s("Add tasks to this cycle to see its burndown."))}</p>`) : `<p class="muted">${esc(I7s("Set start and end dates to see a burndown."))}</p>`}</div>`;
    const tags = {}; ts.forEach(t => (t.tags || []).forEach(g => { const e = tags[g] = tags[g] || { n: 0, d: 0 }; e.n++; if (planeGroupOf(t) === "completed") e.d++; }));
    const tk = Object.keys(tags).sort((a, b2) => tags[b2].n - tags[a].n);
    if (tk.length) h += `<div class="card pl-sec"><div class="section-t">By tag</div>${tk.map(g => `<div class="pl-tagrow"><span class="m-label" style="color:${esc(tagInk(g))}">#${esc(g)}</span><div class="pl-bar"><i style="width:${(tags[g].d / tags[g].n * 100).toFixed(1)}%;background:var(--ok)"></i></div><span class="mono pl-small">${tags[g].d}/${tags[g].n}</span></div>`).join("")}</div>`;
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
    openModal(`<h2>${c ? I7s("Edit cycle") : I7s("New cycle")}</h2><p class="sub">${esc(I7s("Leave both dates empty to save it as a draft."))}</p><form data-form="pl-cycle" class="stack"><input type="hidden" name="id" value="${c ? c.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${esc(c ? c.name : "")}" placeholder="${esc(I7s("e.g. Sprint 12"))}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${esc(c ? c.description || "" : "")}</textarea></label>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${c ? c.start || "" : T}"></label><label>End date<input type="date" class="ctl" name="end" value="${c ? c.end || "" : addDays(T, 13)}"></label></div>
      <label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "cycles") || (c && c.projectId === p.id)).map(p => `<option value="${p.id}" ${c && c.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${c ? I7s("Save cycle") : I7s("Create cycle")}</button></div></form>`);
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
    "pl-rollover": el => { setSetting("cycleAutoRollover", el.checked); if (el.checked) sweepCycles(); },
  });

  const moduleTasks = m => all().filter(t => (t.modules || []).includes(m.id));

  /** A module's status as a coloured chip. */
  const modStatusChip = m => { const si = P.moduleStatusInfo(m.status); return `<span class="chip pl-mchip" style="--mc:${si.color}"><i class="pl-dot" style="background:${si.color}"></i>${si.label}</span>`; };
  BODY["pl-modules"] = () => {
    const u = ui(); const who = u.modPerson ? String(u.modPerson).toLowerCase() : ""; const mine = m => (!m.projectId || !P.featureOn || P.featureOn(m.projectId, "modules")) && (!who || String(m.lead || "").toLowerCase() === who || (m.members || []).some(n => n.toLowerCase() === who)); // a project with Modules switched off hides its modules here too
    const live = modules().filter(m => !m.archivedAt && mine(m)); const arch = modules().filter(m => m.archivedAt && mine(m));
    const ppl = [...new Set(modules().flatMap(m => [m.lead].concat(m.members || [])).filter(Boolean))].sort();
    let h = `<div class="filters"><span class="seg sm"><button class="${u.modView === "list" ? "on" : ""}" data-act="pl-mod-view" data-v="list">${ic("list", "i mini")} ${esc(I7s("List"))}</button><button class="${u.modView === "gallery" ? "on" : ""}" data-act="pl-mod-view" data-v="gallery">${ic("area", "i mini")} ${esc(I7s("Gallery"))}</button></span>${ppl.length ? `<label class="lbl">${esc(LX("plx.leadOrMember", "Lead or member"))} <select class="ctl sm" data-act-change="pl-mod-person"><option value="">${esc(LX("plx.anyone", "Anyone"))}</option>${ppl.map(n => `<option value="${esc(n)}" ${u.modPerson === n ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>` : ""}</div>`;
    if (!modules().length) return h + emptyHTML("module", "No modules yet", "Create a module for a feature or deliverable, then add tasks to it. A task can belong to several modules.");
    const order = P.MODULE_STATUSES.map(x => x[0]);
    const sorted = list => list.slice().sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
    const item = m => { const ts = moduleTasks(m); return u.modView === "gallery"
      ? `<div class="card pl-card" data-act="nav" data-route="module-${m.id}" role="link" tabindex="0"><div class="pl-card-h"><b>${esc(m.name)}</b>${modStatusChip(m)}</div>${m.description ? `<p class="pl-small muted pl-clamp">${esc(m.description)}</p>` : ""}<div class="pl-small muted">${esc(range(m.start, m.target))} · ${esc(scopeName(m))}${m.lead ? ` · ${esc(LX("plx.lead", "Lead"))}: ${esc(m.lead)}` : ""}</div>${progressBar(ts)}<div class="pl-small">${esc(progressText(ts))}</div></div>`
      : `<div class="row pl-mrow" data-act="nav" data-route="module-${m.id}"><div class="row-main"><div class="row-title">${esc(m.name)}</div><div class="row-meta">${modStatusChip(m)}<span>${esc(range(m.start, m.target))}</span><span>${esc(scopeName(m))}</span>${m.lead ? `<span class="pl-lead">${P.personChip ? P.personChip(m.lead) : esc(m.lead)}</span>` : ""}<span>${esc(progressText(ts))}</span></div></div><div class="pl-mbar">${progressBar(ts)}</div></div>`; };
    const wrap = list => u.modView === "gallery" ? `<div class="pl-cards">${list.map(item).join("")}</div>` : `<div class="list">${list.map(item).join("")}</div>`;
    h += wrap(sorted(live));
    if (arch.length) { const open = S.ui.expanded["pl-march"] === true; h += `<div class="group"><div class="group-h"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pl-march" data-default="closed" aria-label="${esc(I7s("Toggle archived modules"))}">${ic("arrowr")}</button>Archived<span class="n">${arch.length}</span></div>${open ? wrap(sorted(arch)) : ""}</div>`; }
    return h;
  };
  BODY["pl-module"] = mt => {
    const m = moduleById(mt.mid); if (!m) return ""; const u = ui(); const ts = moduleTasks(m);
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    let h = `<div class="hstack pl-wrap pl-toolbar"><label class="lbl">Status <select class="ctl sm" data-act-change="pl-mod-status" data-v="${m.id}">${P.MODULE_STATUSES.map(([k, l]) => `<option value="${k}" ${m.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${m.archivedAt ? `<button class="btn sm" data-act="pl-mod-unarchive" data-v="${m.id}">${esc(I7s("Restore from archive"))}</button>` : P.canArchiveModule(m) ? `<button class="btn sm" data-act="pl-mod-archive" data-v="${m.id}">${ic("archive")}Archive</button>` : ""}
      <button class="btn sm ${u.confirm === "mdel:" + m.id ? "danger" : ""}" data-act="pl-mod-delete" data-v="${m.id}">${ic("trash")}${u.confirm === "mdel:" + m.id ? "Confirm delete" : "Delete"}</button></div>`;
    if (m.description) h += `<p class="pl-desc">${esc(m.description)}</p>`;
    if ((m.links || []).length) h += `<div class="hstack pl-wrap">${m.links.map(l => `<a class="chip" ${linkHref(l.url) ? `href="${esc(linkHref(l.url))}"` : ""} target="_blank" rel="noopener">${ic("link", "i mini")}${esc(l.title || l.url)}</a>`).join("")}</div>`;
    h += `<div class="card pl-sec"><div class="section-t">Progress</div>${progressBar(ts)}<div>${esc(progressText(ts))}</div>${groupLegend(ts)}</div>`;
    if (m.lead || (m.members || []).length) h += `<div class="hstack pl-wrap pl-people">${m.lead ? `<span class="chip">${esc(LX("plx.lead", "Lead"))}: ${P.personChip ? P.personChip(m.lead) : esc(m.lead)}</span>` : ""}${(m.members || []).length ? `<span class="chip">${esc(LX("plx.members", "Members"))}: ${m.members.map(n => (P.personChip ? P.personChip(n) : esc(n))).join(" ")}</span>` : ""}</div>`;
    if (P.pageViews) return h + P.pageViews("module", m, ts);
    h += groupHTML("Tasks", open, { always: true, emptyText: "No open tasks in this module. Add one above, or add this module from a task's details." }) + doneToggle("pl-mod-" + m.id, done);
    return h;
  };
  /** The new / edit module dialog; m is null for a new module. */
  function moduleModal(m) {
    openModal(`<h2>${m ? I7s("Edit module") : I7s("New module")}</h2><p class="sub">${esc(I7s("A module groups the tasks for one feature or deliverable."))}</p><form data-form="pl-mod" class="stack"><input type="hidden" name="id" value="${m ? m.id : ""}">
      <label>Name<input class="ctl" name="name" maxlength="120" value="${esc(m ? m.name : "")}" required></label>
      <label>Description<textarea class="ctl" name="description" rows="2">${esc(m ? m.description || "" : "")}</textarea></label>
      <div class="pl-2col"><label>Status<select class="ctl" name="status">${P.MODULE_STATUSES.map(([k, l]) => `<option value="${k}" ${(m ? m.status : "planned") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>Scope<select class="ctl" name="projectId"><option value="">All projects</option>${activeProjects().filter(p => !P.featureOn || P.featureOn(p.id, "modules") || (m && m.projectId === p.id)).map(p => `<option value="${p.id}" ${m && m.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>
      <div class="pl-2col"><label>Start date<input type="date" class="ctl" name="start" value="${m ? m.start || "" : ""}"></label><label>${esc(I7s("Target date"))}<input type="date" class="ctl" name="target" value="${m ? m.target || "" : ""}"></label></div>
      <div class="pl-2col"><label>${esc(LX("plx.lead", "Lead"))}<input class="ctl" name="lead" list="pl-people" value="${esc(m ? m.lead || "" : "")}" placeholder="${esc(LX("plx.personName", "A person's name"))}"></label><label>${esc(LX("plx.members", "Members"))}<input class="ctl" name="members" list="pl-people" value="${esc(m ? (m.members || []).join(", ") : "")}" placeholder="${esc(LX("plx.namesComma", "Names, separated by commas"))}"></label></div><datalist id="pl-people">${(S.settings.people || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
      <label>${esc(I7s("Links, one per line"))}<textarea class="ctl" name="links" rows="2" placeholder="${esc(I7s("Spec | https://example.com/spec"))}">${esc(m ? (m.links || []).map(l => l.title && l.title !== l.url ? `${l.title} | ${l.url}` : l.url).join("\n") : "")}</textarea></label>
      <p class="pl-err" id="pl-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">Cancel</button><button class="btn primary">${m ? I7s("Save module") : I7s("Create module")}</button></div></form>`);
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
    return `<div class="pl-chart-scroll"><svg class="pl-chart pl-bars" viewBox="0 0 ${W} ${H}" style="width:${W}px;min-width:${W}px" role="img" aria-label="${esc(I7("chartBy", "{y} by {x}", { y: yLabel, x: xLabel }))}">
      ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="pl-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="pl-ax">${fmtNum(v)}</text>`).join("")}
      ${data.map((d, i) => { const cx = L + i * BW + BW / 2; const top = y(d.value); const lab = d.label.length > 9 ? d.label.slice(0, 8) + "…" : d.label;
        return `<g class="pl-barg"><rect x="${(cx - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw}" height="${Math.max(0, H - B - top).toFixed(1)}" rx="3" class="pl-bar-r"><title>${esc(d.label)}: ${fmtNum(d.value)}</title></rect><text x="${cx}" y="${H - B + 14}" text-anchor="middle" class="pl-ax">${esc(lab)}<title>${esc(d.label)}</title></text></g>`; }).join("")}
      <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="pl-axis"/>
      <text x="${(L + W - R) / 2}" y="${H - 18}" text-anchor="middle" class="pl-ax pl-ax-t">${esc(xLabel)}</text>
      <text x="13" y="${(Tp + H - B) / 2}" text-anchor="middle" class="pl-ax pl-ax-t" transform="rotate(-90 13 ${(Tp + H - B) / 2})">${esc(yLabel)}</text></svg></div>`;
  }
  BODY["pl-analytics"] = () => {
    const u = ui(); const ax = u.ax;
    const scope = all().filter(t => !ax.scope || t.projectId === ax.scope);
    const pr = progressInfo(scope);
    const tiles = [["Total", scope.filter(t => t.status !== "reference").length, ""], ["Backlog", pr.byGroup.backlog, "backlog"], ["Unstarted", pr.byGroup.unstarted, "unstarted"], ["Started", pr.byGroup.started, "started"], ["Completed", pr.byGroup.completed, "completed"]];
    let h = `<div class="pl-tiles">${tiles.map(([l, n, g]) => `<div class="card pl-tile">${g ? `<i class="pl-dot" style="background:${P.groupInfo(g).color}"></i>` : ""}<span class="pl-small muted">${esc(I7s(l))}</span><b class="mono">${n}</b></div>`).join("")}</div>`;
    h += `<p class="pl-small muted">${esc(I7s("Tasks in projects with workflow states use their state group. Others map from their GTD status: Someday is Backlog, Inbox is Unstarted, Next and Waiting are Started, Done is Completed."))}</p>`;
    const xl = (P.X_AXES.find(x => x[0] === ax.x) || P.X_AXES[0])[1]; const yl = ax.y === "points" ? I7s("Estimate points") : I7s("Tasks"); const xl_ = I7s(xl);
    h += `<div class="card pl-sec"><div class="filters pl-builder"><label class="lbl">${esc(I7s("X axis"))} <select class="ctl sm" data-act-change="pl-ax" data-k="x">${P.X_AXES.map(([k, l]) => `<option value="${k}" ${ax.x === k ? "selected" : ""}>${esc(I7s(l))}</option>`).join("")}</select></label>
      <label class="lbl">${esc(I7s("Y axis"))} <select class="ctl sm" data-act-change="pl-ax" data-k="y"><option value="count" ${ax.y === "count" ? "selected" : ""}>${esc(I7s("Task count"))}</option><option value="points" ${ax.y === "points" ? "selected" : ""}>${esc(I7s("Points sum"))}</option></select></label>
      <label class="lbl">${esc(I7s("Project"))} <select class="ctl sm" data-act-change="pl-ax" data-k="scope"><option value="">${esc(I7s("All projects"))}</option>${activeProjects().map(p => `<option value="${p.id}" ${ax.scope === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label></div>`;
    const data = P.chartData(scope, ax.x, ax.y, chartLookups()).filter(d => ax.y !== "points" || d.value);
    h += data.length ? barChartSVG(data.map(d => Object.assign({}, d, { label: I7s(d.label) })), yl, xl_) + `<p class="pl-small muted">${esc(I7("barsHover", "{count, plural, one {# bar} other {# bars}} · hover a bar for its value.", { count: data.length }))}</p>` : `<p class="muted">${esc(I7s("Nothing to chart for this combination yet."))}${ax.y === "points" ? " " + esc(I7s("Set up estimates in a project's settings and give tasks points.")) : ""}</p>`;
    return h + `</div>` + (P.analyticsSections || []).map(f => f()).join(""); // home-analytics.js: custom analytics with a segment, CSV / XLSX
  };
  ACT["pl-ax"] = el => { ui().ax[el.dataset.k] = el.value; renderBody(); };

  const STICKY_COLORS = ["#F5C443", "#7CB7F5", "#7FD19B", "#F59EB8", "#B9A3F2", "#BDBDBD"];

  const sortedStickies = () => stickies().slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  BODY["pl-stickies"] = () => {
    const list = sortedStickies(); const q = (ui().stickyQ || "").trim().toLowerCase();
    let h = `<div class="filters"><input class="ctl" id="pl-sticky-q" placeholder="${esc(I7s("Search stickies by title…"))}" value="${esc(ui().stickyQ || "")}" aria-label="${esc(I7s("Search stickies"))}"></div>`;
    if (!list.length) return h + emptyHTML("sticky", "No stickies yet", "Jot down a thought, a snippet or a reminder that doesn't need to be a task.");
    h += `<div class="pl-stickies">${list.map((s, i) => `<div class="pl-sticky" style="--sc:${esc(s.color || STICKY_COLORS[0])}" data-sticky="${s.id}" data-title="${esc((s.title || "").toLowerCase())}" ${q && !(s.title || "").toLowerCase().includes(q) ? "hidden" : ""}>
      <input class="pl-st-title" maxlength="100" value="${esc(s.title || "")}" placeholder="Title" data-act-change="pl-st-title" data-v="${s.id}" aria-label="${esc(I7s("Sticky title"))}">
      <textarea class="pl-st-body" rows="4" placeholder="${esc(I7s("Write a note…"))}" data-act-change="pl-st-body" data-v="${s.id}" aria-label="${esc(I7s("Sticky note"))}">${esc(s.body || "")}</textarea>
      <div class="pl-st-foot"><span class="pl-swatches">${STICKY_COLORS.map(col => `<button class="pl-sw ${col === s.color ? "on" : ""}" style="background:${col}" data-act="pl-st-color" data-v="${s.id}" data-k="${col}" aria-label="Colour ${col}"></button>`).join("")}</span>
      <span class="hstack"><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(I7s("Move earlier"))}">${ic("up")}</button><button class="icon-btn sm" data-act="pl-st-move" data-v="${s.id}" data-k="1" ${i === list.length - 1 ? "disabled" : ""} aria-label="${esc(I7s("Move later"))}">${ic("arrowd")}</button><button class="icon-btn sm" data-act="pl-st-del" data-v="${s.id}" aria-label="${esc(I7s("Delete sticky"))}">${ic("trash")}</button></span></div></div>`).join("")}</div>`;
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
