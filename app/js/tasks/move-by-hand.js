/* Move tasks by hand (spv): Ctrl+Shift+↑/↓ (up / down), Ctrl+Alt+↑/↓ (top / bottom) in every list; subtasks reorder
 * within their parent (the parent's subtask order, which sequential groups also follow); the order is kept per list.
 * Creates spvChecklist, the namespace of the spv features (strings spv.*), and spvChecklist._h, the helpers they share
 * with each other and with the lazy js/tasks/spv-pages.js.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const T = (k, v) => L("spv." + k, v);
  const live = t => t && !t.deletedAt;
  const viewKey = () => (S.search ? null : String(S.route || ""));
  /** @type {any} open namespace: the spv files add members (window.spvChecklist is any in app/types/globals.d.ts) */ const NS = window.spvChecklist = { _h: {} };
  /* ======================================================================
     Move tasks by hand (SP moveTaskUp/Down/ToTop/ToBottom)
     ====================================================================== */
  const rowsIn = list => [...list.children].filter(el => el.classList && el.classList.contains("row") && el.dataset.id);
  const depthOf = el => +(el.dataset.depth || 0);
  /** Split a flat run of rows (with data-depth) into blocks: [{el, id, rows: [el and its descendants]}] at `depth`. */
  function blocks(rows, depth) {
    const out = [];
    rows.forEach(el => { const d = depthOf(el); if (d <= depth || !out.length) out.push({ el, id: el.dataset.id, rows: [el] }); else out[out.length - 1].rows.push(el); });
    return out;
  }
  const rankKey = () => "r:" + viewKey();
  const rankOf = (t, k) => { const p = t && VS(t, "pos"); return p && typeof p[k] === "number" ? p[k] : null; };
  /** Subtask order of a parent: the order of its "subtask" relations. */
  const kidOrder = p => (p.relations || []).filter(r => r.kind === "subtask").map(r => r.taskId);
  /** Reorder rows inside every plain list of the body: list ranks for top-level rows, parent order for subtasks. */
  function applyOrder() {
    const vk = viewKey(); if (!vk) return;
    const k = rankKey(); const projectRoute = vk.startsWith("project-");
    $$("#viewBody .list").forEach(list => {
      if ([...list.children].some(el => !(el.classList && el.classList.contains("row")))) return; // only plain row lists
      const rows = rowsIn(list); if (rows.length < 2) return;
      const sortRun = (run, depth, parentId) => {
        let bs = blocks(run, depth);
        const par = parentId ? S.tasks[parentId] : null;
        if (par && par.subManual) { const ord = kidOrder(par); bs = bs.map((b, i) => ({ b, key: ord.includes(b.id) ? ord.indexOf(b.id) : 1e6 + i })).sort((x, y) => x.key - y.key).map(x => x.b); }
        else if (!parentId && !projectRoute && S.settings.listOrder !== "smart" && bs.some(b => rankOf(S.tasks[b.id], k) != null)) bs = bs.map((b, i) => ({ b, key: rankOf(S.tasks[b.id], k) ?? i })).sort((x, y) => x.key - y.key).map(x => x.b);
        return bs.flatMap(b => [b.el].concat(b.rows.length > 1 ? sortRun(b.rows.slice(1), depth + 1, b.id) : []));
      };
      const minD = Math.min(...rows.map(depthOf));
      const sorted = sortRun(rows, minD, null);
      if (sorted.some((el, i) => el !== rows[i])) sorted.forEach(el => list.appendChild(el));
    });
    if (S._spvKeep) { const id = S._spvKeep; S._spvKeep = null; const rows = $$("#viewBody .row[data-id]"); const i = rows.findIndex(r => r.dataset.id === id); if (i >= 0) { S.kb = i; rows.forEach((r, j) => r.classList.toggle("kb", j === i)); rows[i].scrollIntoView({ block: "nearest" }); } }
  }
  AFTER.push(() => { try { applyOrder(); } catch (e) { console.error(e); } });

  /** Move task `t` within its visible list. where: "up" | "down" | "top" | "bottom". Returns true when it moved. */
  function moveTask(t, where) {
    if (!t) { toast(T("moveNone")); return false; }
    const row = $(`#viewBody .row[data-id="${CSS.escape(String(t.id))}"]`); if (!row) { toast(T("moveNone")); return false; }
    const vk = viewKey(); if (!vk) return false;
    const list = row.parentElement; const depth = depthOf(row);
    const all_ = rowsIn(list);
    // siblings: rows at the same depth under the same parent row
    const idx = all_.indexOf(row); let start = 0, end = all_.length;
    if (depth > 0) { for (let i = idx - 1; i >= 0; i--) if (depthOf(all_[i]) < depth) { start = i + 1; break; } }
    else start = 0;
    for (let i = idx + 1; i < all_.length; i++) if (depthOf(all_[i]) < depth) { end = i; break; }
    const sib = blocks(all_.slice(start, end), depth).filter(b => depthOf(b.el) === depth);
    const ids = sib.map(b => b.id); const i = ids.indexOf(t.id); if (i < 0) return false;
    const j = where === "up" ? i - 1 : where === "down" ? i + 1 : where === "top" ? 0 : ids.length - 1;
    if (j < 0 || j >= ids.length || j === i) return false;
    ids.splice(i, 1); ids.splice(j, 0, t.id);
    const parentId = depth > 0 ? Engine.parentOf(t, S.tasks) : null;
    if (parentId) {
      const p = S.tasks[parentId]; const subs = (p.relations || []).filter(r => r.kind === "subtask"); const rest = (p.relations || []).filter(r => r.kind !== "subtask");
      const byId = {}; subs.forEach(r => { byId[r.taskId] = r; });
      const ordered = ids.filter(id => byId[id]).map(id => byId[id]).concat(subs.filter(r => !ids.includes(r.taskId)));
      p.relations = rest.concat(ordered); p.subManual = true; saveTask(p);
    } else if (vk.startsWith("project-") && typeof ProjectUI !== "undefined") {
      const p = S.projects[vk.slice(8)]; const view = p && (p.views || []).find(v => v.id === p.viewId) || (p && p.views && p.views[0]);
      const sort = view && view.sort && !Array.isArray(view.sort) && view.sort.by ? view.sort.by : "manual";
      if (!view || view.kind !== "list" || sort !== "manual") { toast(T("moveSorted", { sort })); return false; }
      ProjectUI.listReorder(p.id, view.id, t.id, t.sectionId || null, j);
    } else if (vk === "focus" && VS(t, "focused") && list.closest(".group") && sib.every(b => S.tasks[b.id] && VS(S.tasks[b.id], "focused"))) {
      ids.forEach((id, n) => { const x = S.tasks[id]; if (VS(x, "focusOrder") !== n) { x.focusOrder = n; saveTask(x); } });
    } else {
      const s = typeof viewSort === "function" ? viewSort(vk) : "default";
      if (s && s !== "default") { toast(T("moveSorted", { sort: s })); return false; }
      const k = rankKey(); ids.forEach((id, n) => { const x = S.tasks[id]; if (rankOf(x, k) !== n) { x.pos = Object.assign({}, x.pos, { [k]: n }); saveTask(x); } });
    }
    S._spvKeep = t.id; render();
    if (where === "top") toast(T("moveTop")); else if (where === "bottom") toast(T("moveBottom"));
    return true;
  }
  window.spvMoveTask = moveTask;
  window.addEventListener("keydown", e => {
    if (!(e.key === "ArrowUp" || e.key === "ArrowDown") || e.metaKey || !e.ctrlKey || !(e.shiftKey || e.altKey) || (e.shiftKey && e.altKey)) return;
    const tag = (e.target && e.target.tagName) || ""; if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && /** @type {HTMLElement} */ (e.target).isContentEditable) || !$("#modalWrap").hidden) return;
    const t = typeof kbTask === "function" ? kbTask() : (S.openId ? S.tasks[S.openId] : null);
    e.preventDefault(); e.stopImmediatePropagation();
    moveTask(t, e.shiftKey ? (e.key === "ArrowUp" ? "up" : "down") : (e.key === "ArrowUp" ? "top" : "bottom"));
  }, true);
  if (typeof KP !== "undefined" && KP.P && KP.P.superprod) KP.P.superprod.help.push(["Ctrl+Shift+↑ / ↓", T("keysUpDown")], ["Ctrl+Alt+↑ / ↓", T("keysTopBottom")]);
  Object.assign(NS._h, { T, live, rankKey, rankOf, viewKey });

  addStyle(`
  .spv-small{font-size:12px}
  .spv-x{border:0;background:none;color:inherit;padding:0 0 0 4px;cursor:pointer;display:inline-flex;align-items:center}
  .spv-x .i{width:12px;height:12px}
  `);
})();
