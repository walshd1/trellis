/* Taskwarrior gap wave B, item 12: colour rules (audit rows 156–158; prefix twk, strings twb.k.*).
 * Clean-room from task-color(5) and taskrc(5) color.* / rule.precedence.color / rule.color.merge.
 *   - Ordered rules colour task rows (lists, table views): built-in state rules (overdue, due today, being timed
 *     (active), blocked, blocking, tagged, repeating, planned (scheduled)), plus your own rules by filter, word in the
 *     title (keyword), tag or project. Each sets a text and/or background colour and can be switched off.
 *   - The order is the precedence (move rules up and down); without "merge" the first matching rule decides, with merge
 *     each colour comes from the first matching rule that sets it (lib/twb.js pickColors).
 *   - Readable in light and dark themes: backgrounds are drawn as a tint over the theme's surface, and the text colour
 *     is replaced by near-black or white when it would fall under 4.5:1 contrast on that tint (lib/twb.js readableOn).
 * Data: S.settings.colorRules = {merge, rules: [{id, kind: "state"|"filter"|"keyword"|"tag"|"project", value, fg, bg, on}]}.
 * Settings → Appearance → Colour rules. API: TWK = {rules(), colorsOf(task), apply()}. Tests: test/twb.test.js TWL-07,
 * test/taskwarrior-b.smoke.js TWB-5x. */
"use strict";
const TWK = (() => {
  if (!globalThis.document) return {};
  const L2 = TwbLib;
  const T = (k, fb, v) => LX("twb.k." + k, fb, v);
  const STATES = [["overdue", () => LX("fd.overdueH", "Overdue"), "#c62828", ""], ["dueToday", () => T("sDueToday", "Due today"), "#b35c00", ""], ["active", () => LX("twb.u.k.active", "Being timed"), "", "#2a78d6"],
    ["blocked", () => LX("twb.u.k.blocked", "Blocked"), "#8a8a85", ""], ["blocking", () => LX("twb.u.k.blocking", "Blocking another task"), "", "#eda100"], ["tagged", () => T("sTagged", "Has tags"), "", ""],
    ["recurring", () => T("sRecurring", "Repeating"), "", ""], ["scheduled", () => LX("afd.planned", "Planned"), "", ""]];
  const KINDS = [["filter", () => LX("twb.c.filter", "Filter")], ["keyword", () => LX("twb.u.k.word", "Word in title")], ["tag", () => LX("plx.labels", "Labels")], ["project", () => LX("plx.f.project", "Project")]];
  /** Stored rules with every built-in state present (off until switched on), in the stored order. */
  function rules() {
    const c = S.settings.colorRules || {}; const have = Array.isArray(c.rules) ? c.rules.filter(r => r && r.id) : [];
    const out = have.slice(); STATES.forEach(([k, l, fg, bg]) => { if (!out.some(r => r.kind === "state" && r.value === k)) out.push({ id: "st-" + k, kind: "state", value: k, fg, bg, on: false }); });
    return out;
  }
  const merge = () => !!(S.settings.colorRules && S.settings.colorRules.merge);
  const compiled = new Map();
  /** Whether task t matches a colour rule's filter query q (compiled once through compileSearchQuery, the last 50 kept). */
  const filterTest = q => { if (!compiled.has(q)) { let f = null; try { f = compileSearchQuery(q); } catch (e) { f = null; } compiled.set(q, f); if (compiled.size > 50) compiled.delete(compiled.keys().next().value); } const f = compiled.get(q); return t => !!f && !(f.errors || []).length && f.test(t); };
  /** Whether colour rule r applies to task t: by state (overdue, active, blocked, blocking, tagged, recurring, scheduled …), keyword, tag, project or a filter query. */
  function matches(r, t) {
    const v = String(r.value || ""); const lc = v.toLowerCase(); const T0 = today();
    switch (r.kind) {
      case "state":
        if (v === "overdue") return isOpen(t) && !!t.due && dateOf(t.due) < T0;
        if (v === "dueToday") return isOpen(t) && !!t.due && dateOf(t.due) === T0;
        if (v === "active") { const tr = S.settings.tracking; return (!!tr && tr.taskId === t.id) || (globalThis.TW2 && TW2.isActive ? TW2.isActive(t.id) : false); } // round 2: several timers
        if (v === "blocked") return Engine.isBlocked(t, S.tasks);
        if (v === "blocking") return (t.relations || []).some(x => x.kind === "blocking" && S.tasks[x.taskId] && isOpen(S.tasks[x.taskId]));
        if (v === "tagged") return (t.tags || []).length > 0;
        if (v === "recurring") return !!t.recurrence;
        if (v === "scheduled") return !!t.planned;
        return false;
      case "keyword": return !!lc && String(t.title || "").toLowerCase().includes(lc);
      case "tag": return (t.tags || []).some(x => String(x).toLowerCase() === lc.replace(/^#/, ""));
      case "project": { let p = S.projects[t.projectId], n = 0; while (p && n++ < 20) { if (String(p.name || "").toLowerCase() === lc) return true; p = p.parentId ? S.projects[p.parentId] : null; } return false; }
      case "filter": return !!v && filterTest(v)(t);
    }
    return false;
  }
  const colorsOf = (t, rs) => L2.pickColors(rs || rules(), r => matches(r, t), merge());
  /** Whether the dark theme is showing (the chosen theme, or System following the browser). */
  const dark = () => { const d = document.documentElement.dataset.theme; return d === "dark" || (d !== "light" && matchMedia && matchMedia("(prefers-color-scheme: dark)").matches); };
  /** The colours as drawn: a background tint over the theme surface and a text colour readable on it. */
  function drawn(c) {
    const base = dark() ? "#1f1f1d" : "#ffffff"; const hex = v => (/^#(?:[0-9a-f]{3}){1,2}$/i.test(String(v || "")) ? v : null); c = { fg: hex(c.fg), bg: hex(c.bg) }; // synced settings: only plain colours reach the page
    const bg = c.bg ? L2.mix(c.bg, base, dark() ? 0.35 : 0.2) : null;
    const fg = c.fg ? L2.readableOn(bg || base, c.fg) : null;
    return { fg, bg };
  }
  /** Colour the task rows in view with the first matching rule's text and background colours (rules that are on), clearing the others. */
  function apply() {
    const active = rules().filter(r => r.on !== false && (r.fg || r.bg)); const rows = document.querySelectorAll("#viewBody .row[data-id], #viewBody tr[data-id]");
    rows.forEach(el => {
      const t = active.length ? S.tasks[el.dataset.id] : null; const c = t ? drawn(colorsOf(t, active)) : { fg: null, bg: null };
      el.classList.toggle("twk-on", !!(c.fg || c.bg));
      if (c.fg) el.style.setProperty("--twk-fg", c.fg); else el.style.removeProperty("--twk-fg");
      if (c.bg) el.style.setProperty("--twk-bg", c.bg); else el.style.removeProperty("--twk-bg");
    });
  }
  AFTER.push(apply);

  /* ---------------------------------------------------------------- Settings → Appearance → Colour rules */
  const write = (rs, m) => { S.settings.colorRules = { merge: m === undefined ? merge() : !!m, rules: rs }; saveSettings(); compiled.clear(); scheduleRender(); (window.refreshSettings || Object)(); };
  /** A colour rule's name in Settings: its state, or its kind and value. */
  const labelOf = r => (r.kind === "state" ? (STATES.find(s => s[0] === r.value) || [0, () => r.value])[1]() : `${(KINDS.find(k => k[0] === r.kind) || [0, () => r.kind])[1]()}: ${r.value}`);
  /** A colour rule's text or background colour input. */
  const col = (r, k) => `<label class="twk-c"><span>${esc(k === "fg" ? T("fg", "Text") : T("bg", "Background"))}</span><input type="color" value="${esc(safeColor(r[k], k === "fg" ? "#1d1d1b" : "#ffffff"))}" data-act-change="twk-col" data-v="${esc(r.id)}" data-k="${k}"></label>${r[k] ? `<button type="button" class="icon-btn sm" data-act="twk-nocol" data-v="${esc(r.id)}" data-k="${k}" aria-label="${esc(LX("afd.colorNone", "No colour"))}">${ic("x")}</button>` : ""}`;
  /** Settings → Row colours: the switch, the rules in precedence order (move, colours, on / off, remove) and the form to add one. */
  function settingsHTML() {
    const rs = rules();
    return `<p class="muted">${esc(T("intro", "Rules colour task rows. Earlier rules win; move a rule up or down to change its precedence."))}</p>
      <label class="switch"><input type="checkbox" data-act-change="twk-merge" ${merge() ? "checked" : ""}><span>${esc(T("merge", "Merge colours from every matching rule"))}</span></label>
      <ol class="twk-list">${rs.map((r, i) => `<li class="twk-r"><input type="checkbox" data-act-change="twk-on" data-v="${esc(r.id)}" ${r.on !== false ? "checked" : ""} aria-label="${esc(labelOf(r))}"><span class="twk-l" style="${(d => `${d.fg ? `--twk-fg:${esc(d.fg)};` : ""}${d.bg ? `--twk-bg:${esc(d.bg)};` : ""}`)(drawn({ fg: safeColor(r.fg, ""), bg: safeColor(r.bg, "") }))}">${esc(labelOf(r))}</span>${col(r, "fg")}${col(r, "bg")}
        <button type="button" class="icon-btn sm" data-act="twk-move" data-v="${esc(r.id)}" data-d="-1" ${i ? "" : "disabled"} aria-label="${esc(T("up", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="twk-move" data-v="${esc(r.id)}" data-d="1" ${i < rs.length - 1 ? "" : "disabled"} aria-label="${esc(T("down", "Move down"))}">↓</button>
        ${r.kind === "state" ? "" : `<button type="button" class="icon-btn sm" data-act="twk-del" data-v="${esc(r.id)}" aria-label="${esc(LX("plx.removeName", "Remove {name}", { name: labelOf(r) }))}">${ic("x")}</button>`}</li>`).join("")}</ol>
      <form class="hstack twk-add" data-form="twk-add" autocomplete="off"><select class="ctl sm" name="kind" aria-label="${esc(LX("twb.u.kind", "Applies to"))}">${KINDS.map(([k, l]) => `<option value="${k}">${esc(l())}</option>`).join("")}</select><input class="ctl sm" name="value" required placeholder="${esc(T("valuePh", "#errand, invoice, priority >= 3 …"))}" aria-label="${esc(LX("afd.chartValue", "Value"))}"><input type="color" name="fg" value="#c62828" aria-label="${esc(T("fg", "Text"))}"><button class="btn sm">${ic("plus")}${esc(T("add", "Add rule"))}</button></form>`;
  }
  SETTINGS_SECTIONS.push({ id: "twk-colors", title: () => T("title", "Colour rules"), html: settingsHTML });
  SETTINGS_CATEGORY_OF["twk-colors"] = "appearance";
  const edit = (id, fn) => { const rs = rules().map(r => Object.assign({}, r)); const r = rs.find(x => x.id === id); if (r) fn(r, rs); return rs; };
  Object.assign(ACT, {
    "twk-merge": el => write(rules(), el.checked),
    "twk-on": el => write(edit(el.dataset.v, r => { r.on = !!el.checked; })),
    "twk-col": el => write(edit(el.dataset.v, r => { r[el.dataset.k] = el.value; if (r.on === false && r.kind !== "state") r.on = true; })),
    "twk-nocol": el => write(edit(el.dataset.v, r => { r[el.dataset.k] = ""; })),
    "twk-move": el => { const rs = rules().slice(); const i = rs.findIndex(r => r.id === el.dataset.v); const j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= rs.length) return; [rs[i], rs[j]] = [rs[j], rs[i]]; write(rs); },
    "twk-del": el => write(rules().filter(r => r.id !== el.dataset.v)),
    "form:twk-add": f => { const value = f.value.value.trim(); if (!value) return; write([{ id: "cr" + newId(), kind: f.kind.value, value, fg: f.fg.value, bg: "", on: true }].concat(rules())); },
  });
  addStyle(`.row.twk-on,tr.twk-on>td{background:var(--twk-bg,transparent)}.row.twk-on .row-title,tr.twk-on .tb-title{color:var(--twk-fg,inherit)}
  .twk-list{list-style:none;padding:0;margin:8px 0;display:flex;flex-direction:column;gap:4px}.twk-r{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .twk-l{flex:1;min-width:140px;padding:2px 8px;border-radius:6px;background:var(--twk-bg,transparent);color:var(--twk-fg,inherit)}
  .twk-c{display:inline-flex;align-items:center;gap:4px;font-size:12px}.twk-c input{width:24px;height:22px;padding:0;border:0;background:none}.twk-add{flex-wrap:wrap;gap:6px}`);
  return { rules, colorsOf, drawn, apply, matches };
})();
