/* Saved perspectives: sidebar order and an availability switch; drag to reorder tags and perspectives (prefix ox).
 * Loads at start-up (an index.html script).
 * ACT handlers: ox-persp-move, ox-persp-avail. Registers: AFTER, Layers: body:savedfilter. Settings written: filters.
 * Tests: org-extra.smoke.js.
 */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, moveTag, rerender } = OrgWs._h;
  /* 5. Saved perspectives: sidebar order (drag / move) and an availability switch (OmniFocus) */
  function moveFilter(id, beforeId, dir) {
    const fs = (S.settings.filters || []).slice(); const ord = f => (typeof f.order === "number" ? f.order : 1e9);
    const list = fs.slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || ord(a) - ord(b) || a.name.localeCompare(b.name)).map(f => f.id);
    let order = list.filter(x => x !== id);
    if (dir) { const i = list.indexOf(id); const j = i + dir; if (j < 0 || j >= list.length) return; order = list.slice(); order[i] = list[j]; order[j] = id; }
    else { const j = beforeId ? order.indexOf(beforeId) : order.length; order.splice(j < 0 ? order.length : j, 0, id); }
    order.forEach((fid, i) => { const f = fs.find(x => x.id === fid); if (f) f.order = i; });
    S.settings.filters = fs; saveSettings(); renderSide();
  }
  ACT["ox-persp-move"] = (el, e, c) => moveFilter(c.v, null, +el.dataset.d);
  const AV = [["", () => IT("avAll", "Everything matching")], ["available", () => IT("avAvail", "Available")], ["remaining", () => IT("avRemaining", "Remaining")], ["first", () => IT("avFirst", "First available")]];
  ACT["ox-persp-avail"] = (el, e, c) => { const f = (S.settings.filters || []).find(x => x.id === el.dataset.id); if (!f) return; if (c.v) f.availability = c.v; else delete f.availability; saveSettings(); rerender(); };
  Layers.add("body:savedfilter", (a, inner) => {
    const m = a[0]; const f = (S.settings.filters || []).find(x => x.id === m.fid); const mode = f && f.availability;
    if (!mode) return inner(a);
    const c = ctx(); const live = all(); const later = Engine.laterMap(S.projects, live, c);
    const keep = new Set(Engine.availabilityFilter(live, mode, c, later, S.projects).map(t => t.id));
    return Store.withView({ tasks: t => keep.has(t.id) }, () => inner(a)); // js/core/store.js: S.tasks lists only these
  });
  AFTER.push(m => {
    if (!m || m.kind !== "savedfilter") return; const f = (S.settings.filters || []).find(x => x.id === m.fid); if (!f) return;
    const host = $("#viewBody .pj-actions") || $("#viewHead .pj-actions"); if (!host || host.querySelector(".ox-avail")) return;
    const cur = f.availability || "";
    host.insertAdjacentHTML("beforeend", `<span class="seg sm ox-avail" role="group" aria-label="${esc(IT("avLabel", "Availability"))}">${AV.map(([v, l]) => `<button type="button" class="${cur === v ? "on" : ""}" data-act="ox-persp-avail" data-id="${esc(f.id)}" data-v="${v}" aria-pressed="${cur === v}">${esc(l())}</button>`).join("")}</span><button type="button" class="icon-btn sm" data-act="ox-persp-move" data-v="${esc(f.id)}" data-d="-1" aria-label="${esc(IT("perspUp", "Move up in the sidebar"))}" title="${esc(IT("perspUp", "Move up in the sidebar"))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-persp-move" data-v="${esc(f.id)}" data-d="1" aria-label="${esc(IT("perspDown", "Move down in the sidebar"))}" title="${esc(IT("perspDown", "Move down in the sidebar"))}">↓</button>`);
  });

  /* 12. Drag to reorder (tags on the Tags page and in the sidebar; perspectives in the sidebar) */
  let dragKey = null;
  document.addEventListener("dragstart", e => { const el = e.target && e.target.closest && e.target.closest("[data-ox-drag]"); if (!el) return; dragKey = el.dataset.oxDrag; try { e.dataTransfer.setData("text/x-ox", dragKey); e.dataTransfer.effectAllowed = "move"; } catch (x) {} e.stopPropagation(); }, true);
  document.addEventListener("dragover", e => { if (!dragKey) return; const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); if (el && el.dataset.oxDrop.split(":")[0] === dragKey.split(":")[0]) { e.preventDefault(); el.classList.add("ox-over"); } }, true);
  document.addEventListener("dragleave", e => { const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); if (el) el.classList.remove("ox-over"); }, true);
  document.addEventListener("drop", e => {
    if (!dragKey) return; const el = e.target && e.target.closest && e.target.closest("[data-ox-drop]"); const k = dragKey; dragKey = null;
    if (!el) return; const [kind, from] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)]; const to = el.dataset.oxDrop.slice(kind.length + 1);
    if (el.dataset.oxDrop.slice(0, kind.length + 1) !== kind + ":" || from === to) return;
    e.preventDefault(); e.stopPropagation();
    if (kind === "tag") { moveTag(from, to); rerender(); } else if (kind === "filter") moveFilter(from, to);
  }, true);
  document.addEventListener("dragend", () => { dragKey = null; $$(".ox-over").forEach(x => x.classList.remove("ox-over")); }, true);

  addStyle(`
  .ox-avail{margin-left:6px;flex-wrap:wrap}
  `);
})();
