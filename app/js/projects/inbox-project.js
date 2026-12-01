/* Inbox as a project: TrellisInbox, prefix ibx. The write rules and convergence while a workspace's Inbox is a
   project, the Inbox route, sidebar entry and header, and the switch between the two modes with its counts and undo.
   Loaded by js/projects/inbox-sections.js (Settings → General "Inbox works as", or once a system Inbox project exists).
   Rules and decisions: CONTRACT.md "Inbox mode".
   Loads lazily (lazy, loaded by js/projects/inbox-sections.js; TrellisInbox), not at start-up.
   ACT handlers: ibx-go, ibx-no. Registers: HEAD_EXTRAS, SIDE_AFTER, NEXT_ACTION_SKIP, Store.on, Store.intercept,
     Hooks: render:before, render:after, Layers: routeMeta, engine:projectHasNextAction. Settings written:
     inboxSections. Strings: common.*, ibx.*, ix.*, nav.*.
   Tests: inbox-mode.smoke.js, inbox-sync.smoke.js. */
"use strict";
const TrellisInbox = (() => {
  const IT = (k, v) => L("ibx." + k, v), wsOf = r => (r && r.workspaceId) || "default";
  const live = w => Engine.liveInbox(Store.all("projects"), w || wsActive());
  const SKIP = ["remote", "load", "sync", "restore", "sandbox", "migrate"];
  let quiet = 0, timer = 0;
  const hush = f => { quiet++; try { return f(); } finally { quiet--; } };

  /* 1. Local writes keep "unprocessed" = status inbox = in the Inbox project (only where the Inbox is a project) */
  Store.intercept((op, os) => {
    const r = op.rec; if (op.kind !== "put" || !r || quiet || (os || []).some(o => SKIP.includes(o))) return;
    const was = () => JSON.parse(Store.committed(op.coll, r.id) || "null");
    if (op.coll === "projects") { // the Inbox project can't be deleted or archived (switch the mode instead)
      const w = r.inbox === true && (r.deletedAt || r.status === "archived") && was();
      if (w && !w.deletedAt && w.status !== "archived") { Object.assign(r, { deletedAt: null, status: "active", archivedAt: null }); delete r.trashedWith; setTimeout(() => toast(IT("keep")), 0); }
      return;
    }
    if (op.coll !== "tasks") return;
    const p = live(wsOf(r)); if (!p) return;
    if (r.trashedWith === p.id || (!r.projectId && r.prevProjectId === p.id)) { Object.assign(r, { deletedAt: null, projectId: p.id }); delete r.trashedWith; delete r.prevProjectId; } // its tasks don't follow a refused delete
    if (r.deletedAt || r.status !== "inbox" || r.projectId === p.id) return;
    const w = r.projectId && was();
    if (!r.projectId || (w && w.status !== "inbox" && w.projectId === r.projectId)) { r.projectId = p.id; r.sectionId = null; } // no project, or sent back to the Inbox
    else if (!w || w.projectId !== r.projectId) r.status = "next"; // filed in another project: processed
  }, Store.PRIO.INTERCEPT + 1);

  /* 2. Convergence after load, sync and restore: captures from older apps and servers, a switch made on another device.
        Idempotent: every device writes the same values (the Inbox project's id is the same everywhere). */
  function reconcile() {
    timer = 0; if (!S.ready) { timer = setTimeout(reconcile, 800); return 0; }
    if (!Store.records("projects").some(p => p && p.inbox === true)) return 0;
    const m = new Map(), of = w => (m.has(w) ? m.get(w) : m.set(w, live(w)).get(w)); let n = 0;
    Store.withOrigin("system", () => Store.batch(() => Store.records("tasks").forEach(t => {
      if (t.deletedAt) return; const p = of(wsOf(t)), q = !p && t.projectId && Store.get("projects", t.projectId);
      if (p ? t.status === "inbox" && !t.projectId : q && q.inbox === true && wsOf(q) === wsOf(t)) { t.projectId = p ? p.id : null; saveTask(t); n++; }
    })));
    return n;
  }
  Store.on("change", cs => { if (!timer && Store.from(cs, "remote", "load", "restore")) timer = setTimeout(reconcile, 800); });

  /* 3. The Inbox route opens the project (and a retired Inbox project's route opens the Inbox); sidebar entry; header */
  Hooks.on("render:before", () => {
    const p = live(), r = String(S.route || ""), q = !p && /^project-/.test(r) && Store.get("projects", r.slice(8));
    const to = p && r === "inbox" ? "project-" + p.id : q && q.inbox === true && q.status === "archived" ? "inbox" : null;
    if (to) { S.route = to; invalidateHeader(); try { history.replaceState(null, "", "#" + to); } catch (e) { /* file: */ } }
  });
  Hooks.on("render:after", () => { // the phone tab bar's Inbox tab
    const p = live(), b = p && document.querySelector('#tabbar .tab-b[data-route="inbox"]'); if (!b) return;
    const on = S.route === "project-" + p.id && !document.body.classList.contains("nav-open"); b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  SIDE_AFTER.push(side => {
    const p = live(); if (!p) return; const r = "project-" + p.id;
    side.querySelectorAll(`.pnav [data-route="${r}"]`).forEach(b => b.closest(".pnav").remove());
    const b = side.querySelector('.nav[data-route="inbox"]'); if (!b) return;
    b.dataset.route = r; b.querySelector(".t").textContent = p.name; b.classList.toggle("on", S.route === r);
  });
  Layers.add("routeMeta", (a, inner) => {
    const m = inner(a), p = m && m.kind === "project" && Store.get("projects", m.pid);
    if (p && p.inbox === true && p.status !== "archived") { Object.defineProperty(m, "defaults", { value: { projectId: p.id, status: "inbox" } }); m.placeholder = LX("ix.ph.inbox", "Capture a thought, task or idea…"); }
    return m;
  });
  ProjectUI.HEAD_EXTRAS.push(p => (p.inbox === true && p.status !== "archived" ? `<div class="row-btns ibx-head">${inboxActions()}${all().some(t => t.status === "inbox" && t.projectId === p.id) ? "" : `<span class="muted">${esc(I7("inboxZero", "Inbox zero"))}</span>`}</div>` : ""));
  NEXT_ACTION_SKIP.push(p => !!p && p.inbox === true); // no "What's the next action?" prompt, never "stuck" in the review
  Layers.add("engine:projectHasNextAction", (a, inner) => (a[0] && a[0].inbox === true) || inner(a));
  addStyle(".ibx-head{justify-content:flex-start;flex-wrap:wrap;align-items:center;margin:0 0 10px}");

  /* 4. The switch. status → project: unprocessed tasks with no project move into the Inbox project (they keep status
        "inbox", the unprocessed marker); Inbox sections are carried over with their ids. project → status: every task in
        the Inbox project leaves it (unprocessed ones are back in the Inbox status, processed ones keep their status, with
        no project); its sections become Inbox sections; the project is archived (kept, hidden, same id for a later switch). */
  function plan(to, w) {
    const P = Store.all("projects"), cur = Engine.inboxProject(P, w), mine = t => !t.deletedAt && wsOf(t) === w;
    const tasks = Store.records("tasks").filter(t => mine(t) && (to === "project" ? t.status === "inbox" && !t.projectId : !!cur && t.projectId === cur.id));
    return { to, w, cur, tasks, unprocessed: tasks.filter(t => t.status === "inbox").length };
  }
  const secsOf = () => (Array.isArray(S.settings.inboxSections) ? S.settings.inboxSections : []).filter(s => s && !s.deleted);
  /** Switch the workspace's Inbox to a project ("project": a real Inbox project with the inbox tasks and sections moved in) or back to the status ("status"), in one batch with an Undo. → the undo record, or null when already there */
  function run(to, w = wsActive()) {
    const P = plan(to, w); if (to === "project" ? live(w) : !live(w)) return null;
    const before = { proj: P.cur ? clone(P.cur) : null, secs: clone(S.settings.inboxSections || null), tasks: P.tasks.map(t => ({ id: t.id, projectId: t.projectId || null })) };
    let pid = null;
    hush(() => Store.batch(() => {
      if (to === "project") {
        let p = P.cur; const id = Engine.inboxId(w), old = !p && Store.get("projects", id);
        const secs = secsOf().filter(s => !s.archived).map(s => ({ id: s.id, title: s.name, name: s.name }));
        if (!p && old && wsOf(old) !== w) p = createProject({ name: L("nav.inbox"), inbox: true, order: -1, sections: secs }); // the id is taken (moved away): a fresh id
        else if (!p && !old) p = createProject({ id, name: L("nav.inbox"), inbox: true, order: -1, sections: secs });
        else { p = p || old; Object.assign(p, { inbox: true, status: "active", archivedAt: null, deletedAt: null }); p.sections = (p.sections || []).concat(secs.filter(s => !(p.sections || []).some(x => x.id === s.id))); saveProject(p); }
        pid = p.id;
        P.tasks.forEach(t => { logActivity(t, "projectId", null, p.id); t.projectId = p.id; placeInBuckets(t, "new"); saveTask(t); });
      } else {
        const p = P.cur; pid = p.id;
        Object.assign(p, { status: "archived", archivedAt: Date.now() }); saveProject(p);
        const have = secsOf(); const add = (p.sections || []).filter(s => !have.some(x => x.id === s.id)).map(s => ({ id: s.id, name: s.title || s.name || "", updatedAt: Date.now() }));
        if (add.length) { S.settings.inboxSections = have.concat(add); saveSettings(); }
        P.tasks.forEach(t => { logActivity(t, "projectId", p.id, null); t.projectId = null; t.buckets = {}; saveTask(t); });
      }
    }));
    const undo = () => hush(() => Store.batch(() => {
      const p = Store.get("projects", pid);
      if (p) { if (before.proj) Object.assign(p, { status: before.proj.status, archivedAt: before.proj.archivedAt || null, sections: before.proj.sections }); else Object.assign(p, { status: "archived", archivedAt: Date.now() }); saveProject(p); }
      if (to === "status") { S.settings.inboxSections = before.secs; saveSettings(); }
      before.tasks.forEach(b => { const t = Store.get("tasks", b.id); if (t && !t.deletedAt && (t.projectId || null) === (to === "project" ? pid : null)) { t.projectId = b.projectId; saveTask(t); } });
    }));
    toast(IT("done", { n: P.tasks.length }), undo);
    return { pid, moved: P.tasks.length, undo };
  }
  /** Ask before switching the Inbox to a project or back, saying how many tasks move and how many are unprocessed. */
  function ask(to) {
    const w = wsActive(); if ((to === "project") === !!live(w)) return;
    const P = plan(to, w);
    openModal(`<h2>${esc(IT(to === "project" ? "toProject" : "toStatus", { n: P.tasks.length, m: P.unprocessed }))}</h2><p class="muted">${esc(IT(to === "project" ? "toProjectSub" : "toStatusSub", { n: P.tasks.length, m: P.unprocessed, k: P.tasks.length - P.unprocessed }))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="ibx-no">${esc(L("common.cancel"))}</button><button type="button" class="btn primary" data-act="ibx-go" data-v="${to}">${esc(IT("go"))}</button></div>`);
  }
  ACT["ibx-go"] = el => { closeModal(); run(el.dataset.v); render(); };
  ACT["ibx-no"] = () => { closeModal(); render(); };
  setTimeout(reconcile, 0);
  return { live, mode: w => (live(w) ? "project" : "status"), plan, run, ask, reconcile };
})();
