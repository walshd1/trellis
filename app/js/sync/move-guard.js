/* Before sync moves to another destination: list the attachments whose files can't follow (MoveGuard, merged into W13E;
 * strings w13e.*). Lazy: js/core/ui-base.js syncMove → w13e("moveGuard", to) → Promise<boolean>. Nothing is ever deleted.
 * Tests: test/w13-wave-e.smoke.js, test/codemap.test.js. */
"use strict";
W13E = W13E || { ops: {} }; // js/review/contexts-step.js merges into it too
const MoveGuard = (() => {
  const W = {};
  /** What kind of destination a sync provider id is: "server" (Trellis server or connector providers), "dropbox", or
   * "files" (folder-style providers), which decides whether an attachment's file can follow. */
  const kindOf = id => { const p = SYNC_PROVIDERS.find(x => x.id === id); return p && p.kind === "server" || /selfhosted|server|connector/.test(id || "") ? "server" : id === "dropbox" ? "dropbox" : "files"; };
  const srvBase = () => String(((TrellisStorage.meta.get("w5dServer", {}) || {}).url) || "").trim().replace(/(?<!\/)\/+$/, "");
  /** Is the destination changing at all? */
  function moving(to) {
    if (to.server !== undefined) { const old = srvBase(), nu = String(to.server || "").trim().replace(/(?<!\/)\/+$/, ""); return !!old && !!nu && old !== nu; }
    const cur = (TrellisStorage.meta.get("sync", {}) || {}).provider || null; return !!to.provider && to.provider !== cur;
  }
  /** Would the new destination hold this file? Dropbox holds files it has (dbx), a server the files on that same server. */
  function held(a, to) {
    if (to.server !== undefined) return false; // another server: none of the old server's files are there
    const k = kindOf(to.provider); return k === "dropbox" ? !!a.dbx : k === "server" ? !!a.blob && !a.dbx : false;
  }
  /** Whether an attachment's file is available on this device (an object URL, or in local file storage). */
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
  /** Mark the given attachments (list of {kind, o, a}) as missing because sync moved (missing: "sync-move"), saving
   * each task or project once. */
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
  /** Before sync moves to destination to: when some attachments' files cannot follow, list them in a modal and resolve
   * to the user's choice (true = move anyway, after ACT op mv-go marked them missing); true at once when nothing is
   * affected. A newer call cancels a pending one (false). */
  async function moveGuard(to) {
    to = to || {}; if (!moving(to)) return true;
    const list = await missingFor(to); W.last = list; if (!list.length) return true;
    if (pend) { pend.res(false); pend = null; }
    const name = x => (x.kind === "project" ? x.o.name : x.o.title) || I7s("Untitled");
    openModal(`<h2>${esc(LX("w13e.mvTitle", "Some files can't move with sync"))}</h2><p class="sub">${esc(LX("w13e.mvSub", "These files are neither on this device nor at the new sync destination. If you continue, their tasks keep the file entries, marked as missing. Nothing is deleted."))}</p><ul class="w13e-mv">${list.map(x => `<li><b>${esc(name(x))}</b> · ${esc(x.a.name || "")}</li>`).join("")}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button type="button" class="btn primary" data-act="w13e" data-op="mv-go">${esc(LX("w13e.mvGo", "Continue without these files"))}</button></div>`);
    return new Promise(res => { pend = { res, go: false, list }; });
  }
  W13E.ops["mv-go"] = () => { if (pend) { mark(pend.list); pend.go = true; closeModal(); } };
  addStyle(`.w13e-mv{max-height:40vh;overflow:auto;margin:8px 0;padding-inline-start:20px}`);
  return { moveGuard, missingFor, W };
})();
Object.assign(W13E, MoveGuard);
ACT.w13e = (el, e) => { const f = W13E.ops[el.dataset.op]; if (f) f(el.dataset.id, el, e); }; // the same in both W13E files: each adds its own ops
