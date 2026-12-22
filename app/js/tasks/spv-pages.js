/* The pages and dialogs of the spv features that only run on first use: the add-bar pickers' forms (date, tags,
 * estimate, repeat; js/tasks/add-bar.js), the details panel's repeat actions (skip / unskip a date, separate one, the
 * template for new copies, inherit subtasks) and the Recurring tasks page (js/tasks/repeat-options.js), the bookmarklet's
 * add form (js/tasks/bookmarklet.js), the Kanban bucket mode and filter (js/projects/kanban-filter-buckets.js),
 * notification history (js/tasks/notification-history.js) and hiding a project from the sidebar
 * (js/projects/hide-from-sidebar.js).
 * Loads lazily (lazy, loaded by js/tasks/add-bar.js Lazy.group("spvpages")), not at start-up: when the browser is idle, or
 * on first use (its Lazy.act / Lazy.body stubs). Uses spvChecklist._h (the helpers those files share).
 * Tests: test/sp-vik.smoke.js, test/fixes-data.smoke.js, test/startup-split.test.js, test/html-tag.smoke.js (HT-51). */
"use strict";
(() => {
  const { T, live, QX, pkDone, skipDates, anchorDay, copySubtasks, skipDate, kbOwner, NOTE_KEY, notes } = spvChecklist._h;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  ACT["form:spv-pk-date"] = f => { const v = f.d.value ? f.d.value + (f.tm.value ? "T" + f.tm.value : "") : null; QX().fields[f.k.value === "schedule" ? "planned" : "due"] = v; pkDone(); };
  ACT["form:spv-pk-tags"] = f => { const tags = f.v.value.split(/[,\s]+/).map(x => x.replace(/^[#+*@]/, "").trim().toLowerCase()).filter(Boolean); QX().fields.tags = tags.length ? tags : undefined; if (!tags.length) delete QX().fields.tags; pkDone(); };
  ACT["form:spv-pk-est"] = f => { const v = f.v.value.trim(); if (!v) { delete QX().fields.estimate; pkDone(); return; } const m = typeof SP !== "undefined" && SP.parseDuration ? SP.parseDuration(v) : parseInt(v, 10); if (!m || m < 0) { toast(T("estBad")); return; } QX().fields.estimate = Math.round(m); pkDone(); };
  ACT["form:spv-pk-rep"] = f => { const v = f.v.value; if (!v) { delete QX().fields.recurrence; pkDone(); return; } QX().fields.recurrence = Object.assign(v === "weekday" ? { freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5] } : { freq: v, interval: 1 }, { strategy: "strict", ends: { type: "never" }, occurrence: 1, resetChecklist: true }); pkDone(); };
  ACT["spv-rep-skip"] = (el, e, c) => { skipDate(c.id, c.v); toast(T("repSkipDone", { date: fmtDate(c.v) }), () => { const t = S.tasks[c.id]; if (t) updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { skipDates: skipDates(t).filter(x => x !== c.v) }) }); }); if (S.openId) renderDrawer(); };
  ACT["spv-rep-unskip"] = (el, e, c) => { const t = c.task; if (!t || !t.recurrence) return; updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { skipDates: skipDates(t).filter(x => x !== c.v) }) }); if (S.openId) renderDrawer(); };
  ACT["spv-rep-sep"] = (el, e, c) => {
    const t = c.task; if (!t || !t.recurrence) return; const d = c.v; const a = anchorDay(t);
    const delta = a ? Math.round((parseYmd(d) - parseYmd(a)) / 864e5) : 0; const mv = s => (s ? addDays(String(s).slice(0, 10), delta) + String(s).slice(10) : null);
    const tpl = t.recurrence.tpl || {};
    const x = createTask({ title: t.title, notes: tpl.notes || t.notes || "", status: "next", projectId: t.projectId || null, sectionId: t.sectionId || null, areaId: t.areaId || null, tags: (tpl.tags && tpl.tags.length ? tpl.tags : t.tags || []).slice(), contexts: (t.contexts || []).slice(), priority: tpl.priority || t.priority || 0, estimate: tpl.estimate || t.estimate || null, due: t.due ? mv(t.due) : null, start: t.start ? mv(t.start) : null, end: t.end ? mv(t.end) : null, planned: t.due || t.start ? null : d, steps: (t.steps || []).map(s => ({ id: newId(), text: s.text, done: false })) }, { implicitStatus: true });
    if (t.recurrence.inheritSubs) copySubtasks(t, x);
    skipDate(t.id, d);
    toast(T("repSeparateDone", { date: fmtDate(d) }));
    if (S.openId) renderDrawer();
  };
  ACT["spv-rep-tpl"] = (el, e, c) => {
    const t = c.task; if (!t || !t.recurrence) return; const k = el.dataset.k; const tpl = Object.assign({}, t.recurrence.tpl || {});
    if (k === "tags") { const v = el.value.split(/[,\s]+/).map(x => x.replace(/^[#+*@]/, "").trim().toLowerCase()).filter(Boolean); if (v.length) { tpl.tags = v; v.forEach(ensureTag); } else delete tpl.tags; }
    else if (k === "priority") { if (+el.value) tpl.priority = +el.value; else delete tpl.priority; }
    else if (k === "estimate") { if (+el.value > 0) tpl.estimate = +el.value; else delete tpl.estimate; }
    else if (k === "notes") { if (el.value.trim()) tpl.notes = el.value; else delete tpl.notes; }
    updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { tpl }) });
  };
  ACT["spv-rep-inherit"] = (el, e, c) => { const t = c.task; if (!t || !t.recurrence) return; updateTask(t.id, { recurrence: Object.assign({}, t.recurrence, { inheritSubs: !!el.checked }) }); };
  BODY["spv-recurring"] = () => {
    const ts = all().filter(t => t.recurrence && isOpen(t) && !t.recurrence.cancelledSeries && !(t.repeatedTo && live(S.tasks[t.repeatedTo]) && isOpen(S.tasks[t.repeatedTo])));
    if (!ts.length) return emptyHTML("repeat", String(html`${T("recTitle")}`), String(html`${T("recEmpty")}`));
    const next = t => anchorDay(t) || "9999";
    ts.sort((a, b) => next(a).localeCompare(next(b)) || (a.title || "").localeCompare(b.title || ""));
    const behind = t => (typeof SP !== "undefined" && SP.behindMode ? SP.behindMode(t.recurrence) : "");
    const BL = { latest: "Only keep the latest", all: "Keep every copy", wait: "Wait until done", one: T("repKeepOne") };
    return String(html`<div class="sp-tw"><table class="sp-table spv-rec"><thead><tr><th>${T("recTask")}</th><th>${T("recRule")}</th><th>${T("recNext")}</th><th>${T("recBehind")}</th></tr></thead><tbody>${ts.map(t => { const p = S.projects[t.projectId]; return html`<tr><td><a href="#" data-act="open" data-id="${t.id}">${t.title || "Untitled"}</a>${p ? html` <span class="muted spv-small">${p.name}</span>` : ""}</td><td>${Recur.describe(t.recurrence)}${t.recurrence.paused ? html` <span class="chip">${T("recPaused")}</span>` : ""}</td><td class="mono">${anchorDay(t) ? fmtWhen(t.due || t.start || t.reviewAt) : "—"}</td><td class="muted">${BL[behind(t)] || ""}</td></tr>`; })}</tbody></table></div>`);
  };
  ACT["form:spv-bm"] = f => {
    const title = f.title.value.trim(); if (!title) { f.title.focus(); return; }
    const p = parseQuick(title); if (!p.title) p.title = title;
    const fields = fieldsFromParsed(p, { status: "inbox" });
    const notes = f.notes.value.trim(); if (notes) fields.notes = fields.notes ? fields.notes + "\n\n" + notes : notes;
    const url = f.url.value.trim(); if (url && /^https?:\/\//i.test(url)) fields.links = (fields.links || []).concat([{ title: url.replace(/^https?:\/\//i, "").slice(0, 80), url }]);
    const t = createTask(fields, { implicitStatus: !p.status });
    closeModal(); toast(T("bmAdded", { title: t.title.slice(0, 40) }), () => purgeTask(t.id));
  };
  ACT["spv-kb-mode"] = el => {
    const c = kbOwner(el); if (!c) return; const v = c.v;
    if (v.bucketMode === "filter") delete v.bucketMode;
    else {
      v.bucketMode = "filter";
      v.buckets.forEach((b, i) => { if (b.filter) return; if (v.doneBucket === b.id) b.filter = "done = true"; else if (i === 0) b.filter = "done = false"; });
    }
    if (S.ui.pj) S.ui.pj.pop = null; c.save();
  };
  ACT["form:spv-kb-filter"] = f => {
    const c = kbOwner(f); if (!c) return; const b = c.v.buckets.find(x => x.id === f.dataset.v); if (!b) return;
    const q = f.q.value.trim(); const errs = q && typeof ProjectUI !== "undefined" && ProjectUI.fValidate ? ProjectUI.fValidate(q) : [];
    if (errs.length) { const o = f.querySelector(".pj-err"); if (o) o.textContent = errs[0]; return; }
    b.filter = q; if (S.ui.pj) S.ui.pj.pop = null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); c.save();
  };
  ACT["spv-notes"] = () => {
    const list = notes(); lpSet(NOTE_KEY, list.map(x => Object.assign({}, x, { read: true }))); const b = $("#spvBell"); if (b) b.classList.remove("on");
    openModal(String(html`<h2>${T("notesTitle")}</h2><p class="sub">${T("notesSub")}</p>${list.length ? html`<ul class="spv-notes">${list.map(x => html`<li class="${x.read ? "" : "unread"}"><span class="mono spv-small">${new Date(x.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span> ${x.id && S.tasks[x.id] ? html`<a href="#" data-act="spv-note-open" data-id="${x.id}">${x.title}</a>` : html`<b>${x.title}</b>`} <span class="muted spv-small">${x.label}</span></li>`)}</ul>` : html`<p class="muted">${T("notesEmpty")}</p>`}<div class="row-btns">${list.length ? html`<button type="button" class="btn" data-act="spv-notes-clear">${T("notesClear")}</button>` : ""}<button type="button" class="btn primary" data-act="close-modal">${T("close")}</button></div>`));
  };
  ACT["spv-sidehide"] = el => { const p = S.projects[el.dataset.id]; if (!p) return; p.sideHidden = !p.sideHidden; saveProject(p); toast(T(p.sideHidden ? "sideHidden" : "sideShown", { name: p.name })); invalidateHeader(); render(); };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/tasks/repeat-options.js until 2026-12).
addStyle(`
  .spv-rec td{vertical-align:top}
`);
