/* Whiteboard quick connect (prefix edg; FULL-AFFINE): arrows around the selected element; a click adds a connected copy beside
 * it, a drag draws a connector to where it is dropped (onto another element: attached to it). Part of the Lazy group
 * "whiteboard" (js/whiteboard/whiteboard.js). Tests: test/r2-affine.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  const R = Edgeless._, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);
  const sel = R.selected; // js/whiteboard/edgeless.js

  /* ---------- quick connect ---------- */
  const QC_TYPES = new Set(["shape", "sticky", "note", "text"]);
  const DIRS = { r: [1, 0, [1, 0.5], [0, 0.5]], b: [0, 1, [0.5, 1], [0.5, 0]], l: [-1, 0, [0, 0.5], [1, 0.5]], t: [0, -1, [0.5, 0], [0.5, 1]] };
  /** The element the quick-connect arrows belong to: the one selected shape, sticky, note or text, unlocked, while nothing is being edited or dragged; else null. */
  function qcTarget() { const s = st(); if (!s || R.ro() || s.sel.size !== 1 || s.edit || s.drag) return null; const e = sel()[0]; return e && QC_TYPES.has(e.type) && !e.locked ? e : null; }
  /** Show the four quick-connect arrows around the target element (created once per board), or hide them. */
  function placeQc() {
    const s = st(); if (!s) return; let box = s.host.querySelector(":scope > .edg-qc"); const e = qcTarget(); const g = e && R.box(e.id);
    if (!e || !g) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement("div"); box.className = "edg-qc";
      box.innerHTML = Object.keys(DIRS).map(d => `<button type="button" class="edg-qcb" data-qc="${d}" aria-label="${E(IT("qc." + d, { r: "Add a connected copy to the right", b: "Add a connected copy below", l: "Add a connected copy to the left", t: "Add a connected copy above" }[d]))}">${({ r: "→", b: "↓", l: "←", t: "↑" })[d]}</button>`).join("");
      box.addEventListener("pointerdown", qcDown); s.host.appendChild(box);
    }
    box.hidden = false; const hr = s.host.getBoundingClientRect(); const a = R.toScreen(g.x, g.y), b = R.toScreen(g.x + g.w, g.y + g.h); const sv = s.svg.getBoundingClientRect(); const ox = sv.left - hr.left, oy = sv.top - hr.top;
    const pos = { r: [b.x + 30, (a.y + b.y) / 2], b: [(a.x + b.x) / 2, b.y + 30], l: [a.x - 30, (a.y + b.y) / 2], t: [(a.x + b.x) / 2, a.y - 48] }; // clear of the resize handles and of the rotation handle (22 px above the top)
    box.querySelectorAll(".edg-qcb").forEach(btn => { const [x, y] = pos[btn.dataset.qc]; btn.style.left = Math.round(ox + x - 11) + "px"; btn.style.top = Math.round(oy + y - 11) + "px"; });
  }
  R.hooks.afterDraw.push(placeQc); R.hooks.select.push(placeQc);
  /** Add a copy of element e on side d (80 units away) joined to it by a connector, and select it. @param {object} e @param {string} d "t" | "r" | "b" | "l" */
  function quickAdd(e, d) {
    const s = st(); const [dx, dy, aFrom, aTo] = DIRS[d]; const g = R.box(e.id) || e; const gap = 80;
    const c = R.clone(e); c.id = R.newId(); c.x = Math.round(e.x + dx * (g.w + gap)); c.y = Math.round(e.y + dy * (g.h + gap)); c.z = R.nextZ(); delete c.group; if (c.type === "note") { delete c.doc; c.md = ""; delete c.po; } if ("text" in c && c.type !== "note") c.text = "";
    const conn = { id: R.newId(), type: "connector", from: { id: e.id, a: aFrom }, to: { id: c.id, a: aTo }, mode: "elbow", sa: "none", ea: "arrow", x: 0, y: 0, w: 0, h: 0, style: R.defStyle("connector"), z: R.nextZ() };
    R.add([c, conn], { label: "quick connect" }); s.sel = new Set([c.id]); R.onSelect(); R.draw(); return c;
  }
  R.quickAdd = quickAdd;
  /** Pointer down on an arrow: a click adds a connected copy (quickAdd); a drag draws a connector to the drop point, attached to the element there if any (mouse and pen only; touch pans as usual). */
  function qcDown(ev) {
    if (ev.pointerType === "touch") return; // fingers pan and pinch the board as usual (the arrows are for mouse and pen)
    const b = ev.target.closest(".edg-qcb"); const e = qcTarget(); if (!b || !e) return; ev.preventDefault(); ev.stopPropagation(); // the board's own pointerdown (on the host) never sees it
    const s = st(); const d = b.dataset.qc; const x0 = ev.clientX, y0 = ev.clientY; let line = null;
    const move = m => {
      if (!line && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
      const p = R.toWorld(m); if (!line) { line = { id: R.newId(), type: "connector", from: { id: e.id, a: DIRS[d][2] }, to: { x: p.x, y: p.y }, mode: "elbow", sa: "none", ea: "arrow", x: 0, y: 0, w: 0, h: 0, style: R.defStyle("connector"), z: R.nextZ() }; s.els.set(line.id, line); }
      const hit = R.pick(p.x, p.y, { skip: new Set([line.id, e.id]), tol: 4 }); const he = hit && s.els.get(hit);
      line.to = he && !["connector", "stroke", "group"].includes(he.type) ? { id: hit, a: "auto" } : { x: p.x, y: p.y }; R.drawSoon();
    };
    const up = () => {
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
      if (!line) { quickAdd(e, d); return; }
      if (!line.to.id) { s.els.delete(line.id); R.draw(); return; }
      s.sel = new Set([line.id]); R.commit("connector"); R.onSelect(); R.draw();
    };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
  }

  addStyle(`
.edg-qc{position:absolute;inset:0;pointer-events:none}.edg-qc[hidden]{display:none}
.edg-qcb{position:absolute;width:22px;height:22px;border-radius:50%;border:1px solid var(--accent);background:var(--surface);color:var(--accent);font-size:13px;line-height:1;padding:0;pointer-events:auto;cursor:pointer;box-shadow:var(--shadow)}
`);
})();
