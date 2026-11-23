/* Round 10 clean-room wave E (prefix w13e, strings w13e.*), loaded on first use through js/core/ui-base.js lzJS / w13e / w13eh.
 * CONTRACT.md "Wave 13 E".
 *   E2 ctxStep(): the weekly review's optional Contexts step (S.settings.reviewContexts, step id "contexts", between
 *      "waiting" and "projects"; the step list is js/review/flows.js STEPS.weekly). Each context with open next actions, in the
 *      Contexts page order (allContexts), with its next actions; contexts in S.settings.contexts without any are listed
 *      collapsed with 0. Rows: complete / open / ⋯ as everywhere, plus Move to… (another context or a project), Someday,
 *      Trash. "Looks good" collapses a context for the rest of this review (in memory, per review start).
 *   E4 moveGuard(to) → Promise<boolean>: before sync moves to another destination (to = {provider} or {server}), the
 *      attachments whose files are neither on this device nor at the new destination are listed (task or project, file
 *      name) with "Continue without these files" / Cancel. Continue keeps every record and marks those `missing:
 *      "sync-move"` (the drawer line is js/core/ui-base.js); Cancel → false (the caller keeps the old destination). Nothing
 *      missing → true without a dialog. Nothing is ever deleted. */
"use strict";
W13E = (() => {
  const W = {};
  /* ================================================================ E2: Contexts step */
  const OK = { k: null, s: new Set() }; // contexts marked "Looks good" in the current weekly review
  function okSet() { const st = ((S.settings.reviewState || {}).weekly) || {}; if (OK.k !== st.started) { OK.k = st.started; OK.s = new Set(); } return OK.s; }
  const btn = (op, label, id, cls = "") => `<button type="button" class="btn sm ${cls}" data-act="w13e" data-op="${op}" data-id="${esc(id)}">${esc(label)}</button>`;
  function moveSel(t) {
    const cs = allContexts().filter(c => !(t.contexts || []).includes(c)), ps = activeProjects().filter(p => p.status === "active" && p.id !== t.projectId).sort((a, b) => a.name.localeCompare(b.name));
    return `<select class="ctl sm" data-act="w13e" data-op="noop" data-act-change="w13e" data-id="${esc(t.id)}" aria-label="${esc(L("afp.moveTo"))}"><option value="">${esc(L("afp.moveTo"))}</option>`
      + (cs.length ? `<optgroup label="${esc(L("filters.contexts"))}">${cs.map(c => `<option value="c:${esc(c)}">@${esc(c)}</option>`).join("")}</optgroup>` : "")
      + (ps.length ? `<optgroup label="${esc(L("nav.projects"))}">${ps.map(p => `<option value="p:${esc(p.id)}">${esc(p.name)}</option>`).join("")}</optgroup>` : "") + `</select>`;
  }
  const SEEDED = ["home", "computer", "phone", "errands", "office", "anywhere"]; // core.js defaults: not made by the user
  /** [[context, next actions]] in the Contexts page order; empty ones only when the user created them (settings.contexts
      minus the built-in defaults). */
  function ctxGroups() {
    const ts = all().filter(t => t.status === "next" && isOpen(t)); const made = (S.settings.contexts || []).filter(c => !SEEDED.includes(c));
    return allContexts().map(c => [c, ts.filter(t => (t.contexts || []).includes(c)).sort(byDefault)]).filter(([c, l]) => l.length || made.includes(c));
  }
  function ctxStep() {
    const ok = okSet(); const gs = ctxGroups();
    if (!gs.length) return `<p class="muted">${esc(I7("rv.weekly.contexts.skip", "No next actions with a context — skipped"))}</p>`;
    return `<div class="w13e-ctx">${gs.map(([c, l]) => {
      const shut = ok.has(c) || !l.length;
      return `<div class="group" data-w13e-ctx="${esc(c)}"><div class="group-h">${ok.has(c) ? ic("check", "i mini") : ""}@${esc(c)}<span class="n">${l.length}</span>${l.length ? `<span class="sp"></span>${ok.has(c) ? `<button type="button" class="twisty" data-act="w13e" data-op="open" data-id="${esc(c)}" aria-label="${esc(L("ix.toggleGroup"))}">${ic("arrowr")}</button>` : btn("ok", L("w13e.ok"), c, "primary")}` : ""}</div>`
        + (shut ? "" : `<div class="list">${l.map(t => rowHTML(t, { showStatus: false, actions: `<div class="fl-acts">${moveSel(t)}${btn("someday", L("review.someday"), t.id)}${btn("trash", L("nav.trash"), t.id)}</div>` })).join("")}</div>`) + `</div>`;
    }).join("")}</div>`;
  }
  function move(id, v) {
    const t = S.tasks[id]; if (!t || !v) return;
    if (v.startsWith("c:")) updateTask(id, { contexts: [ensureContext(v.slice(2))] });
    else if (v.startsWith("p:") && S.projects[v.slice(2)]) updateTask(id, { projectId: v.slice(2), sectionId: null });
  }
  /* ================================================================ E4: attachments that can't follow a sync move */
  const kindOf = id => { const p = SYNC_PROVIDERS.find(x => x.id === id); return p && p.kind === "server" || /selfhosted|server|connector/.test(id || "") ? "server" : id === "dropbox" ? "dropbox" : "files"; };
  const srvBase = () => String(((TrellisStorage.meta.get("w5dServer", {}) || {}).url) || "").trim().replace(/\/+$/, "");
  /** Is the destination changing at all? */
  function moving(to) {
    if (to.server !== undefined) { const old = srvBase(), nu = String(to.server || "").trim().replace(/\/+$/, ""); return !!old && !!nu && old !== nu; }
    const cur = (TrellisStorage.meta.get("sync", {}) || {}).provider || null; return !!to.provider && to.provider !== cur;
  }
  /** Would the new destination hold this file? Dropbox holds files it has (dbx), a server the files on that same server. */
  function held(a, to) {
    if (to.server !== undefined) return false; // another server: none of the old server's files are there
    const k = kindOf(to.provider); return k === "dropbox" ? !!a.dbx : k === "server" ? !!a.blob && !a.dbx : false;
  }
  async function here(a) { const F = window.W7D && W7D.files; if (!F) return false; if (F.urls && F.urls.get(a.id)) return true; try { return !!(await F.getFile(a.id)); } catch (e) { return false; } }
  /** → [{kind, o, a}] of attachments that can't come along. */
  async function missingFor(to) {
    const out = [];
    for (const [kind, coll] of [["task", S.tasks], ["project", S.projects]])
      for (const o of Object.values(coll || {})) {
        if (!o || o.deletedAt) continue;
        for (const a of o.attachments || []) if (a && a.local === "idb" && !a.missing && !held(a, to) && !(await here(a))) out.push({ kind, o, a });
      }
    return out;
  }
  function mark(list) {
    const by = new Map(); list.forEach(x => { const k = x.kind + ":" + x.o.id; if (!by.has(k)) by.set(k, { kind: x.kind, id: x.o.id, ids: new Set() }); by.get(k).ids.add(x.a.id); });
    by.forEach(g => {
      const o = (g.kind === "project" ? S.projects : S.tasks)[g.id]; if (!o) return;
      const atts = (o.attachments || []).map(a => (g.ids.has(a.id) ? Object.assign({}, a, { missing: "sync-move", missingAt: Date.now() }) : a));
      if (g.kind === "project") { o.attachments = atts; saveProject(o); } else updateTask(g.id, { attachments: atts });
    });
  }
  let pend = null;
  const mw = document.getElementById("modalWrap"); // the dialog closing (Cancel, Esc, outside click, Continue) answers moveGuard
  new MutationObserver(() => { if (mw.hidden && pend) { const p = pend; pend = null; p.res(p.go); } }).observe(mw, { attributes: true, attributeFilter: ["hidden"] });
  async function moveGuard(to) {
    to = to || {}; if (!moving(to)) return true;
    const list = await missingFor(to); W.last = list; if (!list.length) return true;
    if (pend) { pend.res(false); pend = null; }
    const name = x => (x.kind === "project" ? x.o.name : x.o.title) || I7s("Untitled");
    openModal(`<h2>${esc(L("w13e.mvTitle"))}</h2><p class="sub">${esc(L("w13e.mvSub"))}</p><ul class="w13e-mv">${list.map(x => `<li><b>${esc(name(x))}</b> · ${esc(x.a.name || "")}</li>`).join("")}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button type="button" class="btn primary" data-act="w13e" data-op="mv-go">${esc(L("w13e.mvGo"))}</button></div>`);
    return new Promise(res => { pend = { res, go: false, list }; });
  }
  /* ================================================================ actions */
  ACT.w13e = (el, e) => {
    const op = el.dataset.op, id = el.dataset.id;
    if (op === "noop") { if (e && e.type === "change") { move(id, el.value); el.value = ""; } return; }
    if (op === "ok") { okSet().add(id); renderBody(); }
    else if (op === "open") { okSet().delete(id); renderBody(); }
    else if (op === "someday") updateTask(id, { status: "someday", focused: false });
    else if (op === "trash") trashTask(id);
    else if (op === "mv-go" && pend) { mark(pend.list); pend.go = true; closeModal(); }
  };
  addStyle(`.w13e-ctx .group-h .btn{margin-inline-start:auto}.w13e-mv{max-height:40vh;overflow:auto;margin:8px 0;padding-inline-start:20px}`);
  return { ctxStep, ctxGroups, moveGuard, missingFor, W };
})();
