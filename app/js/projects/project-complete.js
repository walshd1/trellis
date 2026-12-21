/* Completing a project (w5u): the confirm step asks what happens to its open tasks (complete them, move them to the Inbox
 * or to another project), and a summary of the finished project follows (tasks done, time tracked, days since it started),
 * with Reactivate project.
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-pc-open, w5u-sum-undo. Registers: AFTER, Layers: act:pj-complete.
 * Tests: wave5-ui.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");

  /* 6d. Complete project: choose what happens to the open tasks, then a summary (SP-A16). */
  const openOf = p => all().filter(t => t.projectId === p.id && isOpen(t) && t.status !== "reference");
  /** The project-complete dialog's line saying where the n open tasks go (Inbox or another project); null for other choices. */
  const choiceText = (n, v) => v === "inbox" ? IT("pcInbox", "Its {count} open tasks move to the Inbox.", { count: n }) : /^p:/.test(v || "") && S.projects[v.slice(2)] ? IT("pcProj", "Its {count} open tasks move to {name}.", { count: n, name: S.projects[v.slice(2)].name }) : null;
  AFTER.push(() => {
    const conf = $(".pj-pop .pj-confirm"); const p = curProject(); if (!conf || !p) return;
    if (!$('.pj-pop [data-act="pj-complete"]')) return;
    const open = openOf(p); if (!open.length || $(".pj-pop .w5u-pcopen")) return;
    const v = S.ui.w5uPcOpen || "done";
    const others = activeProjects().filter(x => x.id !== p.id && !x.deletedAt).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    conf.insertAdjacentHTML("afterend", `<label class="lbl w5u-pcopen">${esc(IT("pcQ", "What should happen to the open tasks?"))}<select class="ctl sm" data-act-change="w5u-pc-open"><option value="done" ${v === "done" ? "selected" : ""}>${esc(IT("pcDone", "Mark them done"))}</option><option value="inbox" ${v === "inbox" ? "selected" : ""}>${esc(IT("pcToInbox", "Move them to the Inbox"))}</option>${others.length ? `<optgroup label="${esc(IT("pcToProj", "Move them to a project"))}">${others.map(x => `<option value="p:${esc(x.id)}" ${v === "p:" + x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</optgroup>` : ""}</select></label>`);
    const txt = choiceText(open.length, v); if (txt) conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + txt;
  });
  ACT["w5u-pc-open"] = el => { S.ui.w5uPcOpen = el.value; const p = curProject(); const conf = $(".pj-pop .pj-confirm"); if (!p || !conf) return; const n = openOf(p).length; conf.textContent = IT("pcAsk", "Complete “{name}”?", { name: p.name }) + " " + (choiceText(n, el.value) || IT("pcMarked", "Its {count} open tasks will be marked done.", { count: n })); };
  /** A finished project's numbers: total tasks, done, cancelled, tracked seconds and the span from first to last activity. */
  function projStats(p) {
    const ts = all().filter(t => t.projectId === p.id && t.status !== "reference");
    const sec = t => (typeof spTotalSec === "function" ? spTotalSec(t) : (t.timeSpent || 0) * 60) || 0;
    return { total: ts.length, done: ts.filter(t => isDoneStatus(t) && !t.cancelled).length, secs: ts.reduce((a, t) => a + sec(t), 0), days: p.createdAt ? Math.max(1, Math.round((Date.now() - p.createdAt) / 864e5)) : null };
  }
  /** The "project is done" summary dialog: tiles for done, cancelled, time tracked and days, where the open tasks moved, and Close. */
  function summaryHTML(p, st, moved, dest) {
    const h = Math.floor(st.secs / 3600), m = Math.round((st.secs % 3600) / 60);
    const tile = (v, l) => `<div class="w5u-tile"><b class="mono">${esc(v)}</b><span class="muted">${esc(l)}</span></div>`;
    return `<h2>${esc(IT("sumTitle", "“{name}” is complete", { name: p.name }))}</h2><p class="sub">${esc(IT("sumSub", "Nice work. Here is what went into it."))}</p>
      <div class="w5u-tiles">${tile(String(st.done), IT("sumDone", "tasks done"))}${tile(st.secs ? (h ? `${h}h ${m}m` : `${m}m`) : "0m", IT("sumTime", "time tracked"))}${st.days != null ? tile(String(st.days), IT("sumDays", "days since it started")) : ""}</div>
      ${moved ? `<p>${esc(dest === "inbox" ? IT("sumMovedInbox", "{count} open tasks moved to the Inbox.", { count: moved }) : IT("sumMovedProj", "{count} open tasks moved to {name}.", { count: moved, name: dest }))}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="w5u-sum-undo" data-id="${esc(p.id)}">${esc(IT("sumReopen", "Reactivate project"))}</button><button type="button" class="btn" data-act="nav" data-route="projects">${esc(IT("sumProjects", "Go to Projects"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("sumClose", "Done"))}</button></div>`;
  }
  if (ACT["pj-complete"]) Layers.add("act:pj-complete", (args, inner) => {
      const el = args[0], e = args[1], c = args[2]; const p = curProject(); if (!p) return inner(args);
      const v = S.ui.w5uPcOpen || "done"; S.ui.w5uPcOpen = null; const open = openOf(p); let moved = 0, dest = null;
      if (v !== "done" && open.length) {
        const tgt = /^p:/.test(v) ? S.projects[v.slice(2)] : null;
        open.forEach(t => updateTask(t.id, tgt ? { projectId: tgt.id, sectionId: null } : { projectId: null, sectionId: null, status: "inbox" }));
        moved = open.length; dest = tgt ? tgt.name : "inbox";
      }
      const r = inner(args);
      if (S.projects[p.id] && S.projects[p.id].status === "archived") openModal(summaryHTML(p, projStats(p), moved, dest));
      return r;
  });
  ACT["w5u-sum-undo"] = (el, e, c) => { closeModal(); reactivateProject(c.id); };

  addStyle(`
  .w5u-pcopen{margin:6px 0}
  .w5u-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:10px 0}
  .w5u-tile{display:flex;flex-direction:column;gap:2px;padding:10px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)}.w5u-tile b{font-size:20px}
  `);
})();
