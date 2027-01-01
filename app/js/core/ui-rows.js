/* Trellis UI shell, part 6 of 9, task rows (rowHTML, rowMeta, the compact meta and the Details line; pipe row:html)
 * and the list semantics written into the markup (listOpen, rowsList, list groups, Show / Hide completed).
 * Loaded by a classic script tag in index.html after js/core/ui-sidebar.js. Tests: test/list-markup.smoke.js,
 * test/task-list-polish.test.js, test/task-list-polish.smoke.js. */
"use strict";
/* ---------- task rows ---------- */
/** Exact date (and time) for hover titles next to relative labels such as "Thursday" (Mindwtr: exact date on hover). */
function fmtExact(s) {
  if (!s) return ""; const d = parseYmd(dateOf(s)), f = S.settings.dateFormat, c = fmtDateCal(dateOf(s), f ? 0 : { weekday: "short", year: "numeric", month: "short", day: "numeric" });
  const txt = c ? (f ? d.toLocaleDateString(undefined, { weekday: "short" }) + " " : "") + c : typeof fmtDateCustom === "function" && f ? fmtDateCustom(dateOf(s), true) : d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
  return txt + (String(s).length > 10 ? " " + fmtTime(String(s).slice(11, 16)) : "");
}
/** Deadline countdown (round 10, Things #26): a deadline chip also says "4 days left" or "2 days ago" with Choose how Trellis
 * works → "Show deadlines as days left" (dueCountdown; unset follows the Things look). */
function dueCountdown(t) {
  if (!t || !t.due || !isOpen(t) || !(S.settings.dueCountdown ?? S.settings.lookFeel === "things")) return ""; // C78b: any look
  const n = diffDays(today(), dateOf(t.due)); if (!n) return "";
  return ` <span class="th-left">${esc(n > 0 ? LX("tt.cdLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }) : LX("tt.cdAgo", "{count, plural, one {# day ago} other {# days ago}}", { count: -n }))}</span>`;
}
/** The meta chips of a task row, in their order: each (t, o: rowHTML's options, T: today) → its html, a list of them, or
 * nothing (any false value). */
const ROW_CHIPS = [
  (t, o, T) => { // due, with the Things countdown
    const day = t.due && dateOf(t.due), over = day && isOpen(t) && day < T;
    return day && `<span class="m-due ${over ? "m-over" : day === T ? "m-today" : ""}" title="${esc(LX("drawer.sum.due", "Due {when}", { when: fmtExact(t.due) }))}">${ic(over ? "clock" : "today")}${fmtWhen(t.due)}${dueCountdown(t)}</span>`;
  },
  t => t.recurrence && `<span title="${esc(typeof Recur !== "undefined" ? Recur.describe(t.recurrence) : "Repeats")}">${ic("repeat")}</span>`,
  t => t.start && !Engine.startPassed(t, ctx()) && `<span title="${esc(LX("drawer.sum.start", "Starts {when}", { when: fmtExact(t.start) }))}">${ic("play")}${esc(LX("drawer.sum.start", "Starts {when}", { when: fmtWhen(t.start) }))}</span>`,
  (t, o, T) => t.reviewAt && isOpen(t) && `<span class="${dateOf(t.reviewAt) <= T ? "m-today" : ""}">${ic("review")}Review ${fmtDate(t.reviewAt)}</span>`,
  t => { // the next reminder, and how many follow
    const rems = activeReminderTimes(t).filter(x => x.at > nowStr());
    return rems.length && isOpen(t) && `<span title="${esc(LX("ix.lit.reminder", "Reminder"))}">${ic("bell")}${fmtWhen(rems[0].at)}${rems.length > 1 ? ` +${rems.length - 1}` : ""}</span>`;
  },
  (t, o, T) => VS(t, "myDay") === T && S.route !== "myday" && `<span>${ic("sun")}My Day</span>`,
  (t, o) => t.assignee && !o.noPerson && `<span>${ic("person")}${esc(t.assignee)}</span>`,
  t => (t.contexts || []).map(c => `<span>@${esc(c)}</span>`),
  t => (t.tags || []).map(l => `<span class="m-label" style="color:${esc(tagInk(l))};--tc:${esc(tagColor(l))}">#${esc(l)}</span>`), // --tc: label pills (Vikunja look, js/settings/look-presets.js)
  t => t.priority && S.settings.priorities && t.priority >= (S.settings.minPriorityBadge || 1) && `<span class="prio ${prioClass(t.priority)}">${esc(prioLabel(t.priority))}</span>`,
  t => t.estimate && S.settings.estimates !== false && `<span>${ic("clock")}${fmtEst(t.estimate)}</span>`,
  t => t.energy && `<span>${ic("bolt")}${esc(t.energy)}</span>`,
  t => { // checklist steps done
    const n = (t.steps || []).length, d = n && t.steps.filter(s => s.done).length;
    return n && `<span class="${d === n ? "m-today" : ""}">${ic("steps")}${d}/${n}</span>`;
  },
  t => t.notes && `<span>${ic("note")}</span>`,
  t => { const n = (t.attachments || []).length + (t.links || []).length; return n && `<span>${ic("clip")}${n}</span>`; },
  t => (t.comments || []).length && `<span>${ic("note")}${t.comments.length}</span>`,
  t => (t.pushCount || 0) >= 3 && `<span class="m-over" title="Postponed ${+t.pushCount} times">${ic("hourglass")}${+t.pushCount}</span>`,
  t => Engine.isBlocked(t, S.tasks) && `<span class="m-over">${ic("lock")}Blocked</span>`,
  (t, o) => o.showStatus && t.status !== "done" && (o.showStatus === "all" || t.status !== "next") && `<span>${esc(STATUS[t.status])}</span>`, // "all": Next too (review All tasks)
  t => t.cancelled && "<span>Cancelled</span>",
  (t, o) => { // the project with the task's identifier; the identifier alone in the project's own list (VK-T26)
    const p = S.projects[t.projectId], ident = p && p.identifier && t.num ? `${esc(p.identifier)}-${esc(t.num)}` : "";
    if (p && !o.noProject) return `<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}${ident && ` <span class="mono">${ident}</span>`}</span>`;
    return ident && `<span class="mono m-ident">${ident}</span>`;
  },
];
/** A task row's meta chips: ROW_CHIPS, then the ROW_META extras and o.extra. */
function rowMeta(t, o = {}) {
  const T = today(), meta = ROW_CHIPS.flatMap(chip => chip(t, o, T) || []);
  ROW_META.forEach(fn => { try { const x = fn(t); if (x) meta.push(x); } catch (e) { /* one part of the row fails: the others are shown */ } });
  if (o.extra) meta.push(o.extra);
  return meta;
}
/** List "Details" toggle (per view, per device): off → title plus the due date and project only. */
const curView = () => S.search ? "search" : String(S.route || "");
const detailsOn = (view = curView()) => lpGet("details:" + view, true) !== false;
/** A task row (through render-perf's windowing layer and the row:html pipe): pick box, check, title with crumb and meta
 * (full or compact by the details setting), row menu, Focus and Important toggles. o: depth, details, crumb, later,
 * actions, twisty, noProject … */
function rowHTML(t, o = {}) { const o0 = arguments[1]; return RenderPass.outer("row", () => { // render-perf's windowing layer (o0: the opts as passed)
  const full = o.details !== undefined ? o.details : detailsOn();
  const meta = full ? rowMeta(t, o) : compactMeta(t, o); const done = isDoneStatus(t), i = esc(t.id); // ids escaped too (CU-01)
  return Pipes.run("row:html", `<div class="row ${done ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""} ${o.later ? "is-later" : ""} ${S.sel.has(t.id) ? "picked" : ""}" data-act="open" data-id="${i}"${o.depth ? ` data-depth="${o.depth}"` : ""}${liA(o.depth, o.ps, o.sz)} ${t.color || o.depth ? `style="${t.color ? `--tc:${esc(safeColor(t.color))};` : ""}${o.depth ? `--depth:${o.depth}` : ""}"` : ""} ${o.drag ? `draggable="true" data-drag-task="${i}"` : finePointer() ? `draggable="true" data-task-drag="${i}"` : ""}>
    ${S.sel.size ? `<input type="checkbox" class="pick" data-act="pick" data-id="${i}" ${S.sel.has(t.id) ? "checked" : ""} aria-label="${esc(I7("selectTask", "Select task"))}">` : ""}${o.twisty || ""}
    <button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${i}" aria-label="${done ? "Mark not done" : "Complete"}">${ic("check")}</button>
    <div class="row-main ${full ? "" : "compact"}"><div class="row-title">${o.crumb || ""}${t.color ? `<span class="tdot"></span>` : ""}${esc(t.title) || "<em>Untitled</em>"}${o.later ? ` <span class="later-tag">Later in sequence</span>` : ""}</div>${full && t.notes ? notesLineHTML(t.notes) : ""}${meta.length ? `<div class="row-meta">${meta.join("")}</div>` : ""}</div>
    ${o.actions || ""}<button type="button" class="row-acts" data-act="row-menu" data-id="${i}" aria-label="${esc(L("row.actions", { title: t.title || "" }))}">${esc(L("row.actionsShort"))}</button>
    ${t.status !== "reference" && !done ? `<button class="tog focus ${VS(t, "focused") ? "on" : ""}" data-act="focus" data-id="${i}" aria-label="Today's Focus" title="Today's Focus">${ic("focus")}</button>` : ""}
    <button class="tog star ${t.starred ? "on" : ""}" data-act="star" data-id="${i}" aria-label="Important" title="Important">${ic("star")}</button></div>`, t, o);
}, t, o0); }
/** Mindwtr Details toggle: the first non-empty description line, rendered as inline Markdown (links shown as text). */
/** The first line of a task's notes for a row with Details on: inline Markdown without web links; [[task:id|label]] /
 *  [[project:id|label]] show their label as an in-app link (Mindwtr 251; a missing target as plain text). */
function notesLineHTML(notes) {
  const line = String(notes).split(/\r?\n/).map(x => x.trim()).find(Boolean); if (!line) return "";
  const links = [];
  const txt = line.replace(/^#{1,6}\s+/, "").replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "").replace(/^\[[ xX]\]\s+/, "").replace(/^\d+[.)]\s+/, "").replace(/^>\s?/, "")
    .replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]]+))?\]\]/gi, (m, kind, id, label) => { links.push({ kind: kind.toLowerCase(), id, label }); return `\u0002${links.length - 1}\u0002`; });
  let html = typeof mdInline === "function" ? mdInline(txt).replace(/<a\b(?<!<a\b(?:(?!<\/a>)[\s\S])*?<a\b)[^>]*>(.*?)<\/a>/g, "$1") : esc(txt);
  html = html.replace(/\u0002(\d+)\u0002/g, (m, i) => {
    const l = links[+i]; const o = l.kind === "task" ? S.tasks[l.id] : S.projects[l.id]; const label = esc(l.label || (o && (o.title || o.name)) || l.id);
    if (!o || o.deletedAt) return label;
    return l.kind === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${esc(l.id)}">${label}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${esc(l.id)}">${label}</a>`;
  });
  return `<div class="row-desc">${html}</div>`;
}
/** The short meta of a compact row: due (overdue / today marked), repeat icon, the person waited on, project (unless
 * o.noProject) and o.extra. */
function compactMeta(t, o = {}) {
  const T = today(); const p = S.projects[t.projectId]; const meta = [];
  if (t.due) { const over = isOpen(t) && dateOf(t.due) < T; meta.push(`<span class="m-due ${over ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}">${ic(over ? "clock" : "today")}${fmtWhen(t.due)}</span>`); }
  if (t.recurrence) meta.push(`<span>${ic("repeat")}</span>`);
  if (t.assignee && t.status === "waiting" && !o.noPerson) meta.push(`<span>${ic("person")}${esc(t.assignee)}</span>`);
  if (p && !o.noProject) meta.push(`<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}</span>`);
  if (o.extra) meta.push(o.extra);
  return meta;
}
/** A task row's list semantics: role listitem, aria-level (depth + 1) and its place among the rows of its level (i of n); "" without n (a row outside a list). */
const liA = (d, i, n) => n ? ` role="listitem" aria-level="${(d || 0) + 1}" aria-posinset="${i}" aria-setsize="${n}"` : "";
/** Number items per level for their list semantics: each item's [level (dep(x), capped at 6), place, its level's set]; a
 * shallower item ends the deeper levels' sets, so a set's length is its size once all are placed (js/tasks/outline.js
 * nestedRowsHTML, js/core/a11y.js relist). */
const liLevels = (a, dep, p = []) => a.map(x => { const d = Math.min(+dep(x) || 0, 6); p.length = d + 1; const s = p[d] ||= []; return [d, s.push(x), s]; });
/** A task list's accessible name from its heading's html, for an attribute: its text (tags dropped) without the count
 * badge (.n), on one line. */
const nameOf = h => String(h).replace(/<span class="n">[^<]*<\/span>|<(?<!<[^>]*?<)[^>]*>/g, " ").replace(/\s+/g, " ").trim().replace(/"/g, "&quot;");
/** A task list's opening tag (.list plus cls, then attributes at). name: its heading's html (role list named after it);
 * 0, "" or left out: role list named after the page's title (its h1); false: a plain .list (no task rows in it). */
const listOpen = (name, cls, at = "") => { const n = nameOf(name || viewTitle); return `<div class="list${cls ? " " + cls : ""}"${at}${name === false ? "" : ` role="list"${n ? ` aria-label="${n}"` : ""}`}>`; };
/** A flat task list (no nesting): listOpen(name, cls), then each task's row with opts f(t, i) and its place in the list. */
const rowsList = (name, ts, f, cls) => listOpen(name, cls) + ts.map((t, i) => rowHTML(t, { ...f && f(t, i), ps: i + 1, sz: ts.length })).join("") + "</div>";
/** A flat list of a view's own task rows: listOpen(name, cls), then f(item) for each item (html that starts with the
 * row's "<div"), which gets the row's list semantics and place (liA). */
const flatList = (name, a, f, cls) => listOpen(name, cls) + a.map((x, i) => f(x).replace("<div", "<div" + liA(0, i + 1, a.length))).join("") + "</div>";
const listHTML = (ts, o, name) => listOpen(name) + nestedRowsHTML(ts, o) + "</div>"; // nestedRowsHTML: subtasks under parents (js/tasks/outline.js)
/** A list group with its title and rows (a twisty when it has a key; collapsed by S.ui.expanded or o.collapsed); empty
 * for no tasks unless o.always. */
function groupHTML(title, ts, o = {}) {
  if (!ts.length && !o.always) return "";
  const key = o.key; const collapsed = key && S.ui.expanded[key] === false || (key && o.collapsed && S.ui.expanded[key] !== true);
  return `<div class="group"><div class="group-h ${o.cls || ""}">${key ? `<button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" data-default="${o.collapsed ? "closed" : "open"}" aria-label="${esc(LX("ix.toggleGroup", "Toggle group"))}">${ic("arrowr")}</button>` : ""}${I7h(title)}<span class="n">${ts.length}</span>${o.right || ""}</div>${collapsed ? "" : ts.length ? listHTML(ts, o.rowOpts || o, I7h(title)) : (o.emptyText ? `<p class="muted pad">${I7h(o.emptyText)}</p>` : "")}</div>`;
}
/** The Show / Hide completed (count) button for list key; empty when nothing is done. */
function doneToggle(key, done, o) {
  if (!done.length) return "";
  const on = S.ui.showDone[key];
  return `<button class="more-toggle" data-act="show-done" data-v="${esc(key)}">${ic(on ? "x" : "done")}${esc(on ? LX("ix.hideDone", "Hide completed ({count})", { count: done.length }) : LX("ix.showDone", "Show completed ({count})", { count: done.length }))}</button>${on ? listHTML(done.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)), o) : ""}`;
}
function emptyHTML(icon, title, text) { return `<div class="empty">${ic(icon, "art i")}<h3>${I7h(title)}</h3><p>${I7h(text)}</p></div>`; }
