/* Taskwarrior gap wave B, item 3: urgency (docs/benchmarks audit "Urgency" rows 93–101; prefix twu, strings twb.u.*).
 * Clean-room from Taskwarrior's documented behaviour (taskrc(5) urgency.*); the formula is the pure lib/urgency.js.
 *   - every open task has an urgency score from its due date, blocking / blocked relations, priority, planned (scheduled)
 *     date, time tracking (active), age, comments (annotations), tags, project, deferred start (waiting), the "next" tag
 *     or Today's Focus star, and user coefficients per tag, project, word and property (value);
 *   - Settings → General → Urgency edits every coefficient (defaults = Taskwarrior's), turns inheritance through
 *     blocking chains on, and shows the score on rows;
 *   - "Urgency" in every sort menu (list toolbar, the Display menu's Order by, table columns), an Urgency column for
 *     table views, the filter terms `urgency > N` / `urgency < N` (also >=, <=, =, and urgency.over:N / .below:N), and the Urgent view.
 * Trellis → Taskwarrior mapping (lib/tw-prio.js, shared with import / export / filters / contexts): priority High, Urgent and
 * Do now = H, Medium = M, Low = L; scheduled = the
 * planned date; waiting = a start date still ahead; active = the task being timed; annotations = comments.
 * Settings: S.settings.urgency = {<coefficient>: number, inherit, user: [{kind, name, value?, coef}]}, urgencyBadge.
 * API: TWU = {of(task), terms(task), facts(task), scores(), coef(), TERMS (filter-term registry, also used by
 *   properties.js), propsOf (hook: task → {name: value})}. Tests: test/urgency.test.js (TWU-xx), test/taskwarrior-b.smoke.js. */
"use strict";
const TWU = (() => {
  if (!globalThis.document) return {};
  const U = UrgencyLib;
  const T = (k, fb, v) => LX("twb.u." + k, fb, v);
  const H = { TERMS: [] };
  /** A Trellis date or date-time as milliseconds, or null. */
  const toMs = s => { if (!s) return null; const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(String(s)); return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : null; };
  const coef = () => U.normalize(S.settings.urgency);
  const PRI = p => TwPrio.letter(p); // the shared table (lib/tw-prio.js): High and above = H
  /** The names of a task's project and its parents, innermost first. */
  function projPath(t) { const out = []; let p = S.projects[t.projectId], n = 0; while (p && n++ < 20) { out.push(p.name || ""); p = p.parentId ? S.projects[p.parentId] : null; } return out; }
  const openRel = (t, kind) => (t.relations || []).filter(r => r.kind === kind && S.tasks[r.taskId] && isOpen(S.tasks[r.taskId])).map(r => r.taskId);
  /** Property values by name (project properties; properties.js adds global ones). */
  H.propsOf = t => {
    const o = {}; const A = AFDB; if (!A.fieldsOf) return o;
    A.fieldsOf(S.projects[t.projectId]).forEach(f => { const v = A.textOf(t, f); if (v !== "" && v != null) o[f.name] = f.type === "multi" ? String(v).split(/\s*,\s*/) : v; });
    return o;
  };
  entryLayers(H, "twu:")("propsOf");
  /** The facts urgency scores a task on: due, tags, next (focused), annotations, project path, active, scheduled, created, waiting, blocked, blocking, priority, text and properties. */
  function facts(t, c) {
    c = c || ctx(); const tr = S.settings.tracking;
    return { id: t.id, due: toMs(t.due), tags: t.tags || [], next: !!VS(t, "focused"), annotations: (t.comments || []).length, project: projPath(t), active: !!(tr && tr.taskId === t.id) || (globalThis.TW2 && TW2.isActive ? TW2.isActive(t.id) : false),
      scheduled: toMs(t.planned), created: t.createdAt || null, waiting: !!t.start && !Engine.startPassed(t, c), blocked: openRel(t, "blocked").length > 0, blocking: openRel(t, "blocking").length > 0,
      priority: PRI(t.priority || 0), text: t.title || "", props: H.propsOf(t) };
  }
  /* scores of every open task, kept until the next write or for a minute (age and the due curve move slowly) */
  let cache = null;
  /** Every open task's urgency (all workspaces), cached for a minute. */
  function scores() {
    const now = Date.now();
    if (cache && now - cache.at < 60000) return cache.map;
    const c = ctx(); const fs = {}, blocks = {};
    inAllWorkspaces(() => all()).forEach(t => { if (!isOpen(t)) return; fs[t.id] = facts(t, c); blocks[t.id] = openRel(t, "blocking"); });
    cache = { at: now, map: U.scoreAll(fs, blocks, coef(), now) };
    return cache.map;
  }
  Store.on("change", () => { cache = null; }, Store.PRIO.OBSERVE);
  const of = t => { if (!t) return 0; const m = scores(); return m[t.id] != null ? m[t.id] : U.score(facts(t), coef(), Date.now()); };
  const terms = t => U.terms(facts(t), coef(), Date.now());
  const fmt = v => (Math.round(v * 10) / 10).toFixed(1);
  const badge = t => `<span class="twu-b" title="${esc(T("score", "Urgency {n}", { n: fmt(of(t)) }))}">${ic("bolt")}${fmt(of(t))}</span>`;
  Object.assign(H, { of, terms, facts, scores, coef, badge, fmt, toMs, projPath });

  /* ---------------------------------------------------------------- sort menus, column, row badge */
  const label = () => T("name", "Urgency");
  SORT_EXTRA.urgency = { label, cmp: (a, b) => of(b) - of(a) };
  if (AFDB.ORDER) AFDB.ORDER.urgency = t => of(t);
  if (PLV.ORDER_BY) PLV.ORDER_BY.push(["urgency", label]);
  if (ProjectUI.TCOLS) {
    ProjectUI.TCOLS["tw:urgency"] = { label: "Urgency", lx: label, val: t => (isOpen(t) ? of(t) : null), html: t => (isOpen(t) ? `<span class="twu-n">${fmt(of(t))}</span>` : "") };
    if (AFDB.EXTRA_COLS) { AFDB.EXTRA_COLS.push("tw:urgency"); if (AFDB.BI) AFDB.BI["tw:urgency"] = { kind: "number", get: t => (isOpen(t) ? of(t) : null) }; }
  }
  ROW_META.push(t => ((S.settings.urgencyBadge || S.route === "urgent") && isOpen(t) ? badge(t) : ""));

  /* ---------------------------------------------------------------- filter terms: urgency > N … (and other registered terms) */
  const URG_TERM = { re: /(?<![\w.])urgency\s*(>=|<=|!=|=|>|<)\s*(-?\d+(?:\.\d+)?)(?![\w.])/gi, make: m => {
    const op = m[1], n = +m[2];
    return { fn: t => { const v = of(t); return op === ">" ? v > n : op === "<" ? v < n : op === ">=" ? v >= n : op === "<=" ? v <= n : op === "=" ? Math.abs(v - n) < 0.05 : Math.abs(v - n) >= 0.05; } };
  } };
  H.TERMS.push(URG_TERM);
  // round 11 (Taskwarrior bug 4): the modifier form urgency.over:8 / urgency.below:1 (also above, after, under, before, by,
  // is / equals, not / isnt) reads the same as urgency > 8 / urgency < 1
  const UMOD = { over: ">", above: ">", after: ">", under: "<", below: "<", before: "<", by: "<=", is: "=", equals: "=", not: "!=", isnt: "!=" };
  H.TERMS.push({ re: /(?<![\w.])urgency\.([a-z]+):(-?\d+(?:\.\d+)?)(?![\w.])/gi, make: m => {
    const op = UMOD[m[1].toLowerCase()]; if (!op) return null;
    return URG_TERM.make([m[0], op, m[2]]);
  } });
  /** Replace each registered term with a tag placeholder the inner compiler understands, then tag the task with the
   *  placeholders whose condition holds (the same technique as js/projects/database.js's property conditions). */
  function withTerms(orig, q, ctx2) {
    q = String(q == null ? "" : q); const conds = []; let q2 = q;
    for (const term of H.TERMS) { term.re.lastIndex = 0; q2 = q2.replace(term.re, (...m) => { let c = null; try { c = term.make(m, ctx2); } catch (e) { c = null; } if (!c) return m[0]; conds.push(c); return "\u0001" + (conds.length - 1) + "\u0001"; }); }
    if (!conds.length) return orig(q, ctx2);
    const rest = q2.replace(/\u0001\d+\u0001/g, " ");
    // round 3 (bug 3): terms alone ("size.is:large points.over:5") become tags joined by spaces, which mean AND
    const vik = !!rest.trim() && (/&&|\|\|/.test(rest) || Filter.dialect(rest) === "vikunja");
    q2 = q2.replace(/\u0001(\d+)\u0001/g, (m, i) => (vik ? `labels in twbq${i}z` : `#twbq${i}z`));
    const r = orig(q2, ctx2); const test = r.test;
    const errors = (r.errors || []).concat(conds.map(c => c.error).filter(Boolean));
    return Object.assign({}, r, { errors, test: t => {
      if (!t) return test(t);
      const extra = conds.map((c, i) => { try { return c.fn(t) ? "twbq" + i + "z" : null; } catch (e) { return null; } }).filter(Boolean);
      return test(extra.length ? Object.assign({}, t, { tags: (t.tags || []).concat(extra) }) : t);
    } });
  }
  if (!Filter.__twb) {
    const oc = Filter.compile, os = Filter.search;
    Filter.compile = (q, c) => withTerms(oc, q, c);
    if (os) Filter.search = (q, c) => withTerms(os, q, c);
    Filter.validate = (q, c) => Filter.compile(q, c).errors;
    Filter.__twb = true;
  }

  /* ---------------------------------------------------------------- the Urgent view (Taskwarrior's next report) */
  const urgentList = () => heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && Engine.startPassed(t, ctx()))).sort((a, b) => of(b) - of(a) || byDefault(a, b));
  ROUTES.push(r => (r === "urgent" ? { kind: "twu-urgent", title: T("view", "Urgent"), get sub() { return T("viewSub", "Open tasks, most urgent first. Change the weights in Settings → General → Urgency."); }, defaults: { status: "next" }, toolbar: "urgent" } : null));
  BODY["twu-urgent"] = () => {
    const list = urgentList();
    if (!list.length) return emptyHTML("bolt", esc(T("empty", "Nothing urgent")), esc(T("emptySub", "Tasks with a due date, a priority or a Focus star rise to the top here.")));
    const tl = toolbarList("urgent", list); if (tl !== null) return tl;
    const lim = 50;
    return listHTML(list.slice(0, lim)) + (list.length > lim ? `<p class="muted">${esc(T("more", "{n} more with lower urgency", { n: list.length - lim }))}</p>` : "");
  };
  NAV_EXTRA.push({ group: "extras", route: "urgent", get label() { return T("view", "Urgent"); }, icon: "bolt", count: () => "" });

  /* ---------------------------------------------------------------- Settings → General → Urgency */
  const KEYS = [["next", () => T("k.next", "“next” tag or Focus star")], ["due", () => LX("sort.due", "Due date")], ["blocking", () => T("k.blocking", "Blocking another task")], ["priorityH", () => T("k.pH", "Priority Urgent")],
    ["priorityM", () => T("k.pM", "Priority High")], ["priorityL", () => T("k.pL", "Priority Medium")], ["scheduled", () => T("k.sched", "Planned date passed")], ["active", () => T("k.active", "Being timed")], ["age", () => T("k.age", "Age")],
    ["ageMax", () => T("k.ageMax", "Age maximum (days)")], ["annotations", () => LX("plx.f.comments", "Comments")], ["tags", () => LX("plx.labels", "Labels")], ["project", () => LX("plx.f.project", "Project")],
    ["waiting", () => T("k.waiting", "Start date ahead")], ["blocked", () => T("k.blocked", "Blocked")]];
  const KINDS = [["tag", () => LX("plx.labels", "Labels")], ["project", () => LX("plx.f.project", "Project")], ["keyword", () => T("k.word", "Word in title")], ["prop", () => T("k.prop", "Property")]];
  const stored = () => Object.assign({}, S.settings.urgency || {});
  const write = o => { S.settings.urgency = o; saveSettings(); scheduleRender(); (window.refreshSettings || Object)(); };
  /** Settings → Urgency: the coefficient of each reason (Taskwarrior's defaults), your own tag / project ones, and a reset. */
  function settingsHTML() {
    const c = coef(); const user = c.user;
    return `<p class="muted">${esc(T("intro", "Urgency adds up weighted reasons for doing a task now. The defaults are Taskwarrior's."))}</p>
      <div class="twu-grid">${KEYS.map(([k, l]) => `<label class="lbl">${esc(l())}<input class="ctl" type="number" step="0.1" data-act-change="twu-coef" data-k="${k}" value="${esc(c[k])}"></label>`).join("")}</div>
      <label class="switch"><input type="checkbox" data-act-change="twu-flag" data-k="inherit" ${c.inherit ? "checked" : ""}><span>${esc(T("inherit", "A blocking task inherits the urgency of what it blocks"))}</span></label>
      <label class="switch"><input type="checkbox" data-act-change="twu-badge" ${S.settings.urgencyBadge ? "checked" : ""}><span>${esc(T("badge", "Show urgency on task rows"))}</span></label>
      <div class="fp-h">${esc(T("user", "Your own weights"))}</div>
      <div class="stack twu-user">${user.map((u, i) => `<div class="hstack"><span class="chip">${esc((KINDS.find(k => k[0] === u.kind) || [0, () => u.kind])[1]())}: ${esc(u.name)}${u.value !== undefined ? " = " + esc(u.value) : ""}</span><span class="mono">${esc(String(u.coef))}</span><button type="button" class="icon-btn sm" data-act="twu-udel" data-v="${i}" aria-label="${esc(LX("plx.removeName", "Remove {name}", { name: u.name }))}">${ic("x")}</button></div>`).join("")}</div>
      <form class="hstack twu-uadd" data-form="twu-uadd" autocomplete="off"><select class="ctl sm" name="kind" aria-label="${esc(T("kind", "Applies to"))}">${KINDS.map(([k, l]) => `<option value="${k}">${esc(l())}</option>`).join("")}</select><input class="ctl sm" name="name" required placeholder="${esc(LX("plx.name", "Name"))}" aria-label="${esc(LX("plx.name", "Name"))}"><input class="ctl sm" name="value" placeholder="${esc(T("valueOpt", "Value (optional)"))}" aria-label="${esc(T("valueOpt", "Value (optional)"))}"><input class="ctl sm" name="coef" type="number" step="0.1" required value="1" aria-label="${esc(T("weight", "Weight"))}" style="max-width:90px"><button class="btn sm">${ic("plus")}${esc(T("add", "Add weight"))}</button></form>
      <div class="row-btns"><button type="button" class="btn sm" data-act="twu-reset">${esc(T("reset", "Restore Taskwarrior's defaults"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "twu-urgency", title: label, html: settingsHTML });
  SETTINGS_CATEGORY_OF["twu-urgency"] = "general";
  Object.assign(ACT, {
    "twu-coef": el => { const o = stored(); const v = el.value.trim(); if (v === "" || !isFinite(+v)) delete o[el.dataset.k]; else o[el.dataset.k] = +v; write(o); },
    "twu-flag": el => { const o = stored(); o[el.dataset.k] = !!el.checked; write(o); },
    "twu-badge": el => { S.settings.urgencyBadge = !!el.checked; saveSettings(); scheduleRender(); },
    "twu-udel": el => { const o = stored(); o.user = (o.user || []).filter((u, i) => i !== +el.dataset.v); write(o); },
    "form:twu-uadd": f => { const name = f.name.value.trim(); const c = +f.coef.value; if (!name || !isFinite(c)) return; const o = stored(); o.user = (o.user || []).concat([{ kind: f.kind.value, name, value: f.value.value.trim() || undefined, coef: c }]); write(o); },
    "twu-reset": () => { const o = stored(); write({ user: o.user || [] }); toast(T("resetDone", "Urgency weights restored")); },
  });

  /* ---------------------------------------------------------------- the task panel: score and its reasons */
  const TERM_LABEL = k => { const x = KEYS.find(y => y[0] === k || (k === "priority" && y[0] === "priorityH")); return k === "priority" ? LX("plx.priority", "Priority") : x ? x[1]() : k.replace(/^(\w+):/, "$1 "); };
  DRAWER_SECTIONS.push(t => {
    if (!isOpen(t)) return "";
    const ts = terms(t); if (!ts.length) return "";
    return `<details class="twu-why"><summary>${ic("bolt")}${esc(T("score", "Urgency {n}", { n: fmt(of(t)) }))}</summary><table class="twu-t">${ts.map(x => `<tr><td>${esc(TERM_LABEL(x.key))}</td><td class="mono">${esc(String(Math.round(x.coef * 100) / 100))} × ${esc(String(Math.round(x.factor * 1000) / 1000))}</td><td class="mono">${esc(fmt(x.value))}</td></tr>`).join("")}</table></details>`;
  });

  addStyle(`.twu-b{display:inline-flex;align-items:center;gap:2px;font-variant-numeric:tabular-nums;color:var(--accent,#2a78d6)}
  .twu-b .i{width:12px;height:12px}.twu-n{font-variant-numeric:tabular-nums}
  .twu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}.twu-grid .ctl{max-width:120px}
  .twu-uadd{flex-wrap:wrap;gap:6px}.twu-why summary{cursor:pointer;display:flex;align-items:center;gap:6px}.twu-t td{padding:2px 8px 2px 0;font-size:12.5px}`);
  return H;
})();
