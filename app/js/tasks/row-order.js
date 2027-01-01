/* Drag to reorder rows and Kanban buckets, pin to top, attachment previews (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: pin-task, vx-zoom, vx-zoom-step, vx-pdf. Registers: AFTER ×2, DRAWER_SECTIONS, TASK_MENU. Strings:
 *   cho.*.
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $1, $all, VT, curRoute, icn, toNote, toTask, trackingOn } = W._h;
  /* ======================================================================
     Drag to reorder rows in every list (Todoist 125); pin to top (TickTick 39)
     ====================================================================== */
  let dragRow = null;
  document.addEventListener("dragstart", e => {
    const row = e.target.closest && e.target.closest('#viewBody .row[data-id][draggable="true"]'); dragRow = null;
    if (!row || row.dataset.dragTask || row.closest(".pj-sec-list, [data-pv]") || !row.parentElement || !row.parentElement.classList.contains("list")) return;
    dragRow = { id: row.dataset.id, list: row.parentElement, depth: +(row.dataset.depth || 0) };
  });
  /** The row under el when it is a valid drop target for the dragged row (same list, same depth, not itself); null otherwise. */
  const sameList = el => { const row = el && el.closest && el.closest("#viewBody .row[data-id]"); return dragRow && row && row.parentElement === dragRow.list && row.dataset.id !== dragRow.id && +(row.dataset.depth || 0) === dragRow.depth ? row : null; };
  document.addEventListener("dragover", e => { const row = sameList(e.target); $all(".vx-drop-b,.vx-drop-a").forEach(x => x !== row && x.classList.remove("vx-drop-b", "vx-drop-a")); if (!row) return; e.preventDefault(); const r = row.getBoundingClientRect(); row.classList.toggle("vx-drop-b", e.clientY < r.top + r.height / 2); row.classList.toggle("vx-drop-a", e.clientY >= r.top + r.height / 2); });
  document.addEventListener("drop", e => {
    const row = sameList(e.target); $all(".vx-drop-b,.vx-drop-a").forEach(x => x.classList.remove("vx-drop-b", "vx-drop-a")); if (!row) { dragRow = null; return; }
    e.preventDefault(); const r = row.getBoundingClientRect(); const after = e.clientY >= r.top + r.height / 2; reorderTo(dragRow, row.dataset.id, after); dragRow = null;
  });
  document.addEventListener("dragend", () => { dragRow = null; });
  /** Place task src.id before/after target among its siblings in the same list; stores the order the same way Ctrl+Shift+↑/↓ does. */
  function reorderTo(src, targetId, after) {
    const vk = curRoute(); const t = S.tasks[src.id]; if (!t) return false;
    const rows = [...src.list.children].filter(el => el.classList && el.classList.contains("row") && el.dataset.id);
    const idx = rows.findIndex(r => r.dataset.id === src.id); let start = 0, end = rows.length;
    if (src.depth > 0) for (let i = idx - 1; i >= 0; i--) if (+(rows[i].dataset.depth || 0) < src.depth) { start = i + 1; break; }
    for (let i = idx + 1; i < rows.length; i++) if (+(rows[i].dataset.depth || 0) < src.depth) { end = i; break; }
    const ids = rows.slice(start, end).filter(r => +(r.dataset.depth || 0) === src.depth).map(r => r.dataset.id);
    if (!ids.includes(targetId)) return false;
    ids.splice(ids.indexOf(src.id), 1); ids.splice(ids.indexOf(targetId) + (after ? 1 : 0), 0, src.id);
    const parentId = src.depth > 0 ? Engine.parentOf(t, S.tasks) : null;
    if (parentId) {
      const p = S.tasks[parentId]; const subs = (p.relations || []).filter(r => r.kind === "subtask"); const rest = (p.relations || []).filter(r => r.kind !== "subtask"); const byId = {}; subs.forEach(r => { byId[r.taskId] = r; });
      p.relations = rest.concat(ids.filter(id => byId[id]).map(id => byId[id]), subs.filter(r => !ids.includes(r.taskId))); p.subManual = true; saveTask(p);
    } else if (vk === "focus" && ids.every(id => S.tasks[id] && VS(S.tasks[id], "focused"))) ids.forEach((id, n) => { const x = S.tasks[id]; if (VS(x, "focusOrder") !== n) { x.focusOrder = n; saveTask(x); } });
    else {
      if (S.settings.listOrder === "smart") { toast(L("cho.noDrag")); return false; }
      const s = typeof viewSort === "function" ? viewSort(vk) : "default"; if (s && s !== "default") { toast(VT("sortedNoDrag", "This list is sorted by {sort}. Choose the default sort in View to order it by hand.", { sort: s })); return false; }
      const k = "r:" + vk; ids.forEach((id, n) => { const x = S.tasks[id]; if ((VS(x, "pos") || {})[k] !== n) { x.pos = Object.assign({}, x.pos, { [k]: n }); saveTask(x); } });
    }
    S.dragging = false; scheduleRender(); return true;
  }
  W.reorderTo = (id, targetId, after) => { const row = $1(`#viewBody .row[data-id="${CSS.escape(String(id))}"]`); return !!row && reorderTo({ id, list: row.parentElement, depth: +(row.dataset.depth || 0) }, targetId, after); };
  // Pinned tasks first in every plain list (after the hand-made order is applied).
  AFTER.push(() => {
    if (S.settings.floatToTop === "none" && !S.settings.starredTop) return; // C48
    $all("#viewBody .list").forEach(list => {
      const kids = [...list.children]; if (!kids.some(el => el.classList && el.classList.contains("row") && S.tasks[el.dataset.id] && VS(S.tasks[el.dataset.id], "pinned"))) return;
      if (kids.some(el => !(el.classList && el.classList.contains("row")))) return;
      const min = Math.min(...kids.map(el => +(el.dataset.depth || 0))); const blocks = [];
      kids.forEach(el => { if (+(el.dataset.depth || 0) <= min || !blocks.length) blocks.push([el]); else blocks[blocks.length - 1].push(el); });
      const pin = blocks.filter(b => { const t = S.tasks[b[0].dataset.id]; return t && VS(t, "pinned") && isOpen(t); }); if (!pin.length) return;
      pin.concat(blocks.filter(b => !pin.includes(b))).flat().forEach(el => list.appendChild(el)); // js/core/a11y.js renumbers them (its AFTER entry runs later)
    });
  });
  /** Pin or unpin task id at the top of its list, with a toast. */
  function togglePin(id) { const t = S.tasks[id]; if (!t) return; updateTask(id, { pinned: !VS(t, "pinned") }); toast(VS(t, "pinned") ? VT("pinnedT", "Pinned to the top of its list") : VT("unpinnedT", "Unpinned")); }
  ACT["pin-task"] = (el, e, c) => { if (e && e.stopPropagation) e.stopPropagation(); togglePin(c.id || S.openId); if (S.openId && typeof renderDrawer === "function") renderDrawer(); };
  W.togglePin = togglePin;
  TASK_MENU.push({
    html: (t, mb) => (t.deletedAt ? "" : mb("vx-pin", esc(VS(t, "pinned") ? VT("unpin", "Unpin") : VT("pin", "Pin to top")), ICONS.pin ? "pin" : "star") + mb("vx-note", esc(t.note ? VT("toTask", "Convert to task") : VT("toNote", "Convert to note")), "note")),
    run: (cm, v, ids) => {
      if (cm === "vx-pin") { ids.forEach(togglePin); return true; }
      if (cm === "vx-note") { ids.forEach(id => (S.tasks[id] && S.tasks[id].note ? toTask(id) : toNote(id))); return true; }
      return false;
    },
  });
  DRAWER_SECTIONS.push(t => t && !t.deletedAt ? `<div class="tpl-drawer vx-drawer"><button type="button" class="btn sm ${VS(t, "pinned") ? "on" : ""}" data-act="pin-task" data-id="${esc(t.id)}" aria-pressed="${!!VS(t, "pinned")}">${icn("pin", "star")}${esc(VS(t, "pinned") ? VT("unpin", "Unpin") : VT("pin", "Pin to top"))}</button><button type="button" class="btn sm" data-act="${t.note ? "note-to-task" : "task-to-note"}" data-id="${esc(t.id)}">${ic("note")}${esc(t.note ? VT("toTask", "Convert to task") : VT("toNote", "Convert to note"))}</button></div>` : "");

  /* ======================================================================
     Kanban: drag bucket headers to reorder (VK-V22)
     ====================================================================== */
  let dragBucket = null;
  AFTER.push(() => { $all("#viewBody .pv-kanban .kb-col[data-bucket]:not(.kb-new) > .kb-h").forEach(h => { if (h.closest(".ro")) return; h.setAttribute("draggable", "true"); h.dataset.vxBucket = h.parentElement.dataset.bucket; h.title = VT("dragCol", "Drag to move this column"); }); });
  document.addEventListener("dragstart", e => { const h = e.target.closest && e.target.closest("[data-vx-bucket]"); if (!h) return; const root = h.closest("[data-pv]"); dragBucket = { id: h.dataset.vxBucket, kind: root.dataset.ok, oid: root.dataset.oid, vid: root.dataset.vid }; try { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", "bucket:" + dragBucket.id); } catch (err) { /* the drag data is read-only here */ } h.parentElement.classList.add("vx-col-drag"); });
  document.addEventListener("dragover", e => { if (!dragBucket) return; const col = e.target.closest && e.target.closest(".kb-col[data-bucket]:not(.kb-new)"); $all(".vx-bover").forEach(x => x !== col && x.classList.remove("vx-bover")); if (!col || col.dataset.bucket === dragBucket.id) return; e.preventDefault(); col.classList.add("vx-bover"); });
  document.addEventListener("drop", e => {
    if (!dragBucket) return; const col = e.target.closest && e.target.closest(".kb-col[data-bucket]:not(.kb-new)"); const db = dragBucket; dragBucket = null; $all(".vx-bover,.vx-col-drag").forEach(x => x.classList.remove("vx-bover", "vx-col-drag"));
    if (!col || col.dataset.bucket === db.id) return; e.preventDefault(); const r = col.getBoundingClientRect(); moveBucket(db, col.dataset.bucket, e.clientX > r.left + r.width / 2);
  });
  document.addEventListener("dragend", () => { if (dragBucket) { dragBucket = null; $all(".vx-bover,.vx-col-drag").forEach(x => x.classList.remove("vx-bover", "vx-col-drag")); } });
  /** Move the dragged kanban bucket before or after targetId in its view (project or saved filter). → whether it moved */
  function moveBucket(db, targetId, after) {
    const o = db.kind === "project" ? S.projects[db.oid] : (S.settings.filters || []).find(f => f.id === db.oid); const v = o && (o.views || []).find(x => x.id === db.vid); if (!v || !v.buckets) return false;
    const b = v.buckets.find(x => x.id === db.id); if (!b) return false; const rest = v.buckets.filter(x => x !== b); const j = rest.findIndex(x => x.id === targetId); if (j < 0) return false;
    rest.splice(j + (after ? 1 : 0), 0, b); v.buckets = rest; if (db.kind === "project") saveProject(o); else saveSettings(); scheduleRender(); return true;
  }
  W.moveBucket = moveBucket;

  /* ======================================================================
     Attachment previews: video, PDF, image zoom (VK-T14)
     ====================================================================== */
  function drawerExtras() {
    const t = S.tasks[S.openId]; if (!t) return;
    if (!trackingOn()) $all('#drawer [data-act="sp-play"], #drawer [data-act="sp-dur"]').forEach(b => b.remove());
    $all("#drawer .file").forEach(f => {
      const del = f.querySelector('[data-act="del-file"]'); const a = del && (t.attachments || []).find(x => x.id === del.dataset.v); if (!a || f.dataset.vxDone) return; f.dataset.vxDone = "1";
      const src = typeof attSrc === "function" ? attSrc(a, t) : "/_blob/" + a.id; const type = a.type || "";
      const img = f.querySelector("img"); if (img) { img.dataset.act = "vx-zoom"; img.dataset.v = a.id; img.tabIndex = 0; img.setAttribute("role", "button"); img.alt = VT("zoomAlt", "Enlarge {name}", { name: a.name }); img.classList.add("vx-zoomable"); }
      if (/^video\//.test(type)) f.insertAdjacentHTML("afterend", `<div class="vx-prev"><video controls preload="metadata" src="${esc(src)}" aria-label="${esc(a.name)}"></video></div>`);
      else if (/pdf$/i.test(type) || /\.pdf$/i.test(a.name || "")) f.insertAdjacentHTML("afterend", `<div class="vx-prev"><object type="application/pdf" ${pdfData(src)} aria-label="${esc(a.name)}">${attA(a, src)}${esc(VT("openPdf", "Open the PDF"))}</a></object><button type="button" class="btn sm" data-act="vx-pdf" data-v="${esc(a.id)}">${icn("zoom")}${esc(VT("bigger", "View larger"))}</button></div>`);
    });
    pdfObjs();
  }
  const attOf = id => { const t = S.tasks[S.openId]; return t && (t.attachments || []).find(x => x.id === id); };
  ACT["vx-zoom"] = (el, e, c) => { const a = attOf(c.v); if (!a) return; S.ui.vxZoom = 1; openModal(`<h2>${esc(a.name)}</h2><div class="vx-lb" id="vxLb"><img src="${esc(attSrc(a))}" alt="${esc(a.name)}" id="vxLbImg"></div><div class="row-btns"><button class="btn" data-act="vx-zoom-step" data-v="-1">${esc(VT("zoomOut", "Zoom out"))}</button><button class="btn" data-act="vx-zoom-step" data-v="1">${esc(VT("zoomIn", "Zoom in"))}</button><button class="btn primary" data-act="close-modal">${esc(VT("close", "Close"))}</button></div>`); const m = $1("#modalWrap .modal"); if (m) m.classList.add("vx-lb-modal"); };
  ACT["vx-zoom-step"] = (el, e, c) => { S.ui.vxZoom = Math.max(0.5, Math.min(4, (S.ui.vxZoom || 1) * (+c.v > 0 ? 1.5 : 1 / 1.5))); const i = $1("#vxLbImg"); if (i) i.style.width = (S.ui.vxZoom * 100) + "%"; };
  ACT["vx-pdf"] = (el, e, c) => { const a = attOf(c.v); if (!a) return; openModal(`<h2>${esc(a.name)}</h2><object type="application/pdf" class="vx-pdf-big" ${pdfData(attSrc(a))}>${attA(a, attSrc(a))}${esc(VT("openPdf", "Open the PDF"))}</a></object><div class="row-btns"><button class="btn primary" data-act="close-modal">${esc(VT("close", "Close"))}</button></div>`); const m = $1("#modalWrap .modal"); if (m) m.classList.add("vx-lb-modal"); pdfObjs(); };
  Object.assign(W._h, { drawerExtras });

  addStyle(`
  .row.vx-drop-b{box-shadow:inset 0 2px 0 var(--accent)}.row.vx-drop-a{box-shadow:inset 0 -2px 0 var(--accent)}
  .kb-h[draggable="true"]{cursor:grab}.kb-col.vx-bover{outline:2px dashed var(--accent);outline-offset:1px}.kb-col.vx-col-drag{opacity:.6}
  .vx-prev{margin:4px 0 8px}.vx-prev video{width:100%;max-height:240px;border-radius:8px;background:var(--surface-2)}
  .vx-prev object{width:100%;height:220px;border:1px solid var(--line);border-radius:8px;display:block;margin-bottom:4px}
  .vx-zoomable{cursor:zoom-in}.vx-lb-modal{max-width:min(96vw,1100px)}
  .vx-lb{overflow:auto;max-height:70vh;text-align:center;background:var(--surface-2);border-radius:8px}.vx-lb img{width:100%;height:auto;display:inline-block}
  .vx-pdf-big{width:100%;height:70vh;border:1px solid var(--line);border-radius:8px}
  `);
})();
