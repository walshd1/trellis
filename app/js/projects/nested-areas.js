/* Nested project folders: an area inside another area (W9D; prefix w9d).
 * Loads at start-up (an index.html script).
 * ACT handlers: w9d-fold. Registers: AFTER, SIDE_AFTER, Pipes: areas:filter, Layers: act:new-area, act:edit-area,
 *   act:pj-area-del, act:form:pj-area. Stored: layout w9dFold.
 * Tests: wave9-data.smoke.js.
 */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { $q } = W._h;

  /* ======================================================================
     8. NESTED PROJECT FOLDERS (SP-A14): area.parentId puts an area inside another area (any depth). The sidebar and
        the Projects page list folders depth-first and indented; a folder with folders inside can be folded (per
        device, layout pref w9dFold). The Area filter on a folder includes the folders inside it. Set it in the area
        dialog ("Inside"). Deleting a folder moves the folders inside it up a level.
     ====================================================================== */
  const areasAll = () => visibleAreas().filter(Boolean);
  const parentOf = a => { const p = a && a.parentId && areasAll().find(x => x.id === a.parentId); return p || null; };
  /** The ids of every area nested (at any depth) inside area id. */
  function descendants(id) { const out = new Set(); let grew = true; while (grew) { grew = false; areasAll().forEach(a => { if (a.parentId && (a.parentId === id || out.has(a.parentId)) && !out.has(a.id) && a.id !== id) { out.add(a.id); grew = true; } }); } return out; }
  /** How deep area a is nested (0 at the top level; at most 12, cycles stop). */
  function depthOf(a) { let d = 0, cur = a; const seen = new Set(); while (cur && cur.parentId && !seen.has(cur.id) && d < 12) { seen.add(cur.id); cur = parentOf(cur); if (cur) d++; } return d; }
  /** Area ids depth-first (children right after their parent, original order among siblings). */
  function areaOrder() {
    const list = areasAll(); const ids = new Set(list.map(a => a.id)); const out = []; const seen = new Set();
    const kids = pid => list.filter(a => (a.parentId && ids.has(a.parentId) ? a.parentId : null) === pid);
    const walk = (pid, d) => kids(pid).forEach(a => { if (seen.has(a.id) || d > 12) return; seen.add(a.id); out.push(a.id); walk(a.id, d + 1); });
    walk(null, 0); list.forEach(a => { if (!seen.has(a.id)) out.push(a.id); }); // cycles: keep them listed
    return out;
  }
  W.areaOrder = areaOrder; W.descendants = descendants;
  const nested = () => areasAll().some(a => a.parentId && parentOf(a));
  const folded = () => (typeof lpGet === "function" ? lpGet("w9dFold", {}) : {}) || {};
  /** Sidebar (SIDE_AFTER): indent nested area blocks under their parent area and give each a twisty, in depth-first order; nothing while nesting is off. */
  function nestSide() {
    if (!nested()) return;
    const box = $q('#side [data-nav-group="projects"] .nav-items'); if (!box) return;
    const kids = [...box.children]; const blocks = []; let cur = null;
    kids.forEach(el => { if (el.classList.contains("area-name")) { cur = { id: el.hasAttribute("data-area-drop") ? el.getAttribute("data-area-drop") : null, els: [el] }; blocks.push(cur); } else if (cur) cur.els.push(el); else blocks.push({ id: null, els: [el] }); });
    const byId = {}; blocks.forEach(b => { if (b.id) byId[b.id] = b; });
    const first = blocks.findIndex(b => b.id); if (first < 0) return;
    const order = areaOrder().filter(id => byId[id]); const fo = folded();
    const hiddenBy = id => { let a = areasAll().find(x => x.id === id); const seen = new Set(); while (a && a.parentId && !seen.has(a.id)) { seen.add(a.id); if (fo[a.parentId]) return true; a = parentOf(a); } return false; };
    const lastArea = blocks.length - 1 - blocks.slice().reverse().findIndex(b => b.id);
    const nextEl = (blocks.slice(lastArea + 1).find(b => !b.id) || { els: [null] }).els[0];
    const frag = document.createDocumentFragment();
    order.forEach(id => {
      const b = byId[id]; const a = areasAll().find(x => x.id === id); const d = depthOf(a); const hasKids = descendants(id).size > 0;
      b.els.forEach(el => { el.style.marginInlineStart = d ? d * 12 + "px" : ""; el.classList.toggle("w9d-sub", d > 0); if (hiddenBy(id)) el.hidden = true; });
      const head = b.els[0];
      if (hasKids && !head.querySelector(".w9d-fold")) head.insertAdjacentHTML("beforeend", `<button type="button" class="w9d-fold" data-act="w9d-fold" data-v="${esc(id)}" aria-expanded="${!fo[id]}" aria-label="${esc(IT("foldFolder", "Show or hide the folders inside"))}"><svg class="i mini fold ${fo[id] ? "" : "open"}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.arrowr}</svg></button>`);
      b.els.forEach(el => frag.appendChild(el));
    });
    box.insertBefore(frag, nextEl && nextEl.parentNode === box ? nextEl : null);
  }
  W.nestSide = nestSide;
  SIDE_AFTER.push(() => nestSide());
  ACT["w9d-fold"] = (el, e) => { if (e) e.stopPropagation(); const f = Object.assign({}, folded()); if (f[el.dataset.v]) delete f[el.dataset.v]; else f[el.dataset.v] = true; lpSet("w9dFold", f); if (typeof renderSide === "function") renderSide(); };
  AFTER.push(meta => {
    if (!meta || meta.kind !== "projects" || !nested()) return;
    const root = $q("#viewBody .pjl"); if (!root) return;
    const groups = [...root.querySelectorAll(":scope > .pjl-group")]; const by = {}; groups.forEach(g => { by[g.dataset.pjlGroup] = g; });
    const none = by[""]; areaOrder().forEach(id => { const g = by[id]; if (!g) return; const d = depthOf(areasAll().find(x => x.id === id)); g.style.marginInlineStart = d ? d * 16 + "px" : ""; root.insertBefore(g, none || null); });
  });
  // a folder in the area filter also selects (or excludes) the folders inside it, unless they have their own setting
  Pipes.add("areas:filter", f => {
    if (!nested() || !Object.keys(f).length) return f;
    const x = Object.assign({}, f); Object.keys(f).forEach(id => { if (f[id]) descendants(id).forEach(k => { if (!f[k]) x[k] = f[id]; }); });
    return x;
  });
  /** The "Inside" select of the area dialog: every area except a itself and its descendants, or the top level. */
  function parentSelect(a) {
    const bad = a ? descendants(a.id) : new Set(); if (a) bad.add(a.id);
    const opts = areaOrder().map(id => areasAll().find(x => x.id === id)).filter(x => x && !bad.has(x.id));
    return `<label class="lbl w9d-parent">${esc(IT("inside", "Inside"))}<select class="ctl" name="w9dParent"><option value="">${esc(IT("insideNone", "No folder (top level)"))}</option>${opts.map(x => `<option value="${esc(x.id)}" ${a && a.parentId === x.id ? "selected" : ""}>${esc(" ".repeat(depthOf(x)) + x.name)}</option>`).join("")}</select></label>`;
  }
  /** Add the "Inside" select to the open area dialog after its name field (once; only when another area exists). */
  function injectParent(a) {
    const form = $q('#modalWrap form[data-form="pj-area"]'); if (!form || form.querySelector(".w9d-parent") || !areasAll().filter(x => !a || x.id !== a.id).length) return;
    const name = form.querySelector('label.lbl'); if (name) name.insertAdjacentHTML("afterend", parentSelect(a));
  }
  ["new-area", "edit-area", "pj-area-del"].forEach(k => {
    if (!ACT[k]) return;
    Layers.add("act:" + k, (args, inner) => {
      const el = args[0]; const r = inner(args);
      const go = () => { try { const id = el && el.dataset && el.dataset.id; const a = id ? areasAll().find(x => x.id === id) : null; if (k !== "pj-area-del" || a) injectParent(k === "new-area" ? null : a); } catch (e) { console.error(e); } };
      if (r instanceof Promise) r.then(go, () => {}); else go(); // the handler may first load the lazy project pages group
      return r;
    });
  });
  if (ACT["pj-area-del"]) {
    Layers.add("act:pj-area-del", (args, inner) => {
      const el = args[0]; const id = el && el.dataset.id; const a = areasAll().find(x => x.id === id); const up = a ? a.parentId || null : null;
      const r = inner(args);
      if (a && !areasAll().some(x => x.id === id)) { let ch = false; areasAll().forEach(x => { if (x.parentId === id) { if (up) x.parentId = up; else delete x.parentId; x.updatedAt = Date.now(); ch = true; } }); if (ch) saveSettings(); }
      return r;
    });
  }
  if (ACT["form:pj-area"]) {
    Layers.add("act:form:pj-area", (args, inner) => {
      const form = args[0]; const sel = form.querySelector('[name="w9dParent"]'); const want = sel ? sel.value || null : undefined; const id = form.dataset.id; const before = new Set(areasAll().map(a => a.id));
      const r = inner(args);
      if (want !== undefined) {
        const a = id ? areasAll().find(x => x.id === id) : areasAll().find(x => !before.has(x.id));
        if (a && (a.parentId || null) !== want && (!want || (want !== a.id && !descendants(a.id).has(want)))) { if (want) a.parentId = want; else delete a.parentId; a.updatedAt = Date.now(); saveSettings(); }
      }
      return r;
    });
  }

  addStyle(`.w9d-fold{background:none;border:0;color:var(--muted);padding:0 2px;margin-inline-start:auto;cursor:pointer;display:inline-flex}`);
})();
