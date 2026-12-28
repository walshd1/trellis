"use strict";
/* Trellis: merge one task into another (docs/benchmarks/GAPS-INDUSTRY.md row T11).
 *
 * What it is: "Merge into…" in the task menu (one task). You pick the task to keep; it takes the merged task's notes
 * (appended under its title), checklist steps, comments, attachments, links, tags, contexts, tracked time and relations
 * (subtasks included), and any date, priority, estimate, points or assignee it lacks. The merged task goes to Trash marked
 * "Duplicate of" the kept one. The toast's Undo puts every touched task back.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * TASK_MENU entry and the actions mg-pick (ACT) and mg-open.
 * API: Plane.mergeTasks(fromId, intoId) → true when merged.
 * Tests: test/industry-gaps.smoke.js (IG-10).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.mg.");
  /** a's list with b's entries added that it does not have yet (compared as JSON, or by key(x) when given). */
  const union = (a, b, key = x => JSON.stringify(x)) => { const seen = new Set((a || []).map(key)); return (a || []).concat((b || []).filter(x => !seen.has(key(x)) && seen.add(key(x)))); };
  /** Merge task fromId into intoId (both live, different); the merged one is trashed. Returns true when done. */
  function mergeTasks(fromId, intoId) {
    const a = S.tasks[fromId], b = S.tasks[intoId]; if (!a || !b || a.id === b.id || a.deletedAt || b.deletedAt) return false;
    const before = [clone(a), clone(b)]; const others = [];
    Store.batch(() => {
      if ((a.notes || "").trim() && !(b.notes || "").includes(a.notes.trim())) b.notes = ((b.notes || "").trim() ? b.notes.trim() + "\n\n" : "") + T("from", "Merged from “{title}”:", { title: a.title || T("untitled", "Untitled") }) + "\n" + a.notes.trim();
      b.steps = union(b.steps, a.steps, s => s.id || s.text); b.comments = union(b.comments, a.comments, c => c.id || c.at + ":" + c.text).sort((x, y) => (x.at || 0) - (y.at || 0));
      b.attachments = union(b.attachments, a.attachments, f => f.id || f.name); b.links = union(b.links, a.links);
      b.tags = union(b.tags, a.tags); b.contexts = union(b.contexts, a.contexts);
      b.timeSpent = (b.timeSpent || 0) + (a.timeSpent || 0);
      ["start", "due", "end", "estimate", "points", "assignee", "priority", "energy", "location"].forEach(f => { if ((b[f] == null || b[f] === "" || b[f] === 0) && a[f] != null && a[f] !== "" && a[f] !== 0) b[f] = a[f]; });
      // the merged task's relations move to the kept one (its subtasks become the kept task's); a relation between the two is dropped
      (a.relations || []).slice().forEach(r => {
        const o = S.tasks[r.taskId]; if (!o) return;
        if (o.id === b.id) { const [x, y] = Engine.unrelate(a, b, r.kind); Object.assign(a, x); Object.assign(b, y); return; }
        if (!others.some(c => c.id === o.id)) others.push(clone(o));
        const [x, y] = Engine.unrelate(a, o, r.kind); Object.assign(a, x); Object.assign(o, y);
        const [nb, no] = Engine.relate(b, o, r.kind); Object.assign(b, nb); Object.assign(o, no); saveTask(o);
      });
      const [x, y] = Engine.relate(a, b, "duplicateof"); Object.assign(a, x); Object.assign(b, y);
      saveTask(b); saveTask(a); trashTask(a.id, { silent: true });
    });
    toast(T("done", "Merged into “{title}”", { title: b.title || T("untitled", "Untitled") }), () => Store.batch(() => before.concat(others).forEach(o => { const t = S.tasks[o.id]; if (!t) return; Object.keys(t).forEach(k => { if (!(k in o)) delete t[k]; }); Object.assign(t, o); saveTask(t); })));
    return true;
  }
  Plane.mergeTasks = mergeTasks;

  /** The picker: a search field over the live tasks other than the one being merged; choosing one merges. */
  function openPicker(id) {
    const a = S.tasks[id]; if (!a || a.deletedAt) return;
    openModal(String(html`<h2>${T("title", "Merge into…")}</h2><p class="sub">${T("sub", "“{title}” moves to Trash. The task you pick keeps its notes, checklist, comments, files, tags and relations.", { title: a.title || T("untitled", "Untitled") })}</p><input class="ctl" id="mg-q" placeholder="${T("search", "Search tasks")}" aria-label="${T("search", "Search tasks")}"><div id="mg-res" class="stack" style="gap:4px;margin-top:10px"></div><div class="row-btns"><button class="btn" data-act="close-modal">${L("common.cancel")}</button></div>`));
    const draw = () => { const v = $("#mg-q").value.toLowerCase(); $("#mg-res").innerHTML = String(html`${all().filter(x => x.id !== id && !x.deletedAt && (x.title || "").toLowerCase().includes(v)).slice(0, 8).map(x => html`<button class="choice" data-act="mg-pick" data-id="${id}" data-v="${x.id}"><b>${x.title || T("untitled", "Untitled")}</b><span>${(S.projects[x.projectId] || {}).name || ""}</span></button>`)}`); };
    $("#mg-q").addEventListener("input", draw); draw();
  }
  Object.assign(ACT, {
    "mg-open": (el, e, c) => openPicker(c.id || S.openId),
    "mg-pick": (el, e, c) => { closeModal(); if (mergeTasks(c.id, c.v) && S.openId === c.id) openDrawer(c.v); render(); },
  });
  TASK_MENU.push({ at: 20,
    html: (one, mb) => (one && !one.deletedAt ? mb("mg-merge", esc(T("menu", "Merge into…")), "copy") : ""),
    run: (cm, v, ids) => { if (cm !== "mg-merge") return false; setTimeout(() => openPicker(ids[0]), 0); return true; },
  });
  TASK_MENU.sort((a, b) => (a.at || 0) - (b.at || 0)); // lazy items keep one order whichever Lazy group loads first (CONTRACT.md TASK_MENU)
})();
