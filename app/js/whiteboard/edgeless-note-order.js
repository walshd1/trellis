/* Whiteboard notes (prefix edg; FULL-AFFINE): Split note (at the caret or by paragraphs) and the page order of a board's notes
 * (the order Page mode reads them in, shown on the board while "Page order" is on; a note can be hidden from Page mode). The
 * Page-mode reading flow itself is registered at start-up by js/whiteboard/whiteboard.js. Part of the Lazy group "whiteboard".
 * Registers: ACT edg-split, edg-split-at, edg-po-up / -down / -tg / -page, edg-pm-tg; board hooks (topbar, menu).
 * Tests: test/r2-affine.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  const R = Edgeless._, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);
  const sel = R.selected; // js/whiteboard/edgeless.js

  /* ---------- notes: split and page order ---------- */
  const blocksOf = md => String(md || "").split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  R.hooks.menu.push(s => {
    if (R.ro() || s.length !== 1 || s[0].type !== "note") return [];
    const out = [[IT("splitNote", "Split note…"), "edg-split"]];
    out.push([IT("orderUp", "Earlier in page order"), "edg-po-up"], [IT("orderDown", "Later in page order"), "edg-po-down"]);
    return out;
  });
  ACT["edg-split"] = () => {
    R.closeMenus(); const e = sel()[0]; if (!e || e.type !== "note") return;
    if (e.doc) { toast(IT("splitDoc", "This note shows a page. Split its page in Page mode, or add a note of its own.")); return; }
    const bs = blocksOf(e.md); if (bs.length < 2) { toast(IT("splitOne", "This note has one block; there is nothing to split.")); return; }
    openModal(`<h2>${E(IT("splitNote", "Split note…"))}</h2><p class="sub">${E(IT("splitSub", "The new note starts with the block you pick."))}</p><div class="stack">${bs.slice(1).map((b, i) => `<button type="button" class="choice" data-act="edg-split-at" data-v="${i + 1}"><b>${E(b.replace(/\s+/g, " ").slice(0, 90))}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button></div>`);
  };
  ACT["edg-split-at"] = el => {
    closeModal(); const s = st(); const e = sel()[0]; if (!s || !e || e.type !== "note") return;
    const bs = blocksOf(e.md); const k = Math.max(1, Math.min(bs.length - 1, +el.dataset.v));
    const g = R.box(e.id) || { x: e.x, y: e.y, w: e.w, h: e.h };
    e.md = bs.slice(0, k).join("\n\n");
    const n = { id: R.newId(), type: "note", x: e.x, y: Math.round(g.y + g.h + 40), w: e.w, h: Math.max(80, Math.round((e.h || 160) / 2)), md: bs.slice(k).join("\n\n"), z: R.nextZ() };
    if (e.style) n.style = R.clone(e.style); if (e.po) n.po = Math.min(9999, e.po + 1);
    s.els.set(n.id, n); s.sel = new Set([n.id]); R.commit("split note"); R.onSelect(); R.draw();
  };
  /** Notes in page order: numbered first (po), then the rest top to bottom. */
  const ordered = () => { const s = st(); const ns = s ? [...s.els.values()].filter(e => e.type === "note") : []; return ns.sort((a, b) => (a.po || 1e5) - (b.po || 1e5) || (a.y - b.y) || (a.x - b.x)); };
  function renumber(list) { list.forEach((n, i) => { n.po = i + 1; }); }
  /** Move the selected note d places in the page order and save. @param {number} d -1 or 1 */
  function moveOrder(d) { R.closeMenus(); const e = sel()[0]; if (!e) return; const list = ordered(); const i = list.indexOf(e), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; list.splice(i, 1); list.splice(j, 0, e); renumber(list); R.commit("page order"); R.draw(); }
  ACT["edg-po-up"] = () => moveOrder(-1); ACT["edg-po-down"] = () => moveOrder(1);
  R.showOrder = () => R.lsGet("edg-po-show", false) === true;
  ACT["edg-po-tg"] = () => { R.lsSet("edg-po-show", !R.showOrder()); R.renderChrome(); R.draw(); };
  ACT["edg-po-page"] = () => {
    R.closeMenus(); const s = st(); if (!s || R.ro()) return; const own = ordered().filter(n => !n.doc && String(n.md || "").trim());
    if (!own.length) { toast(IT("poNone", "No note of its own to add.")); return; }
    const p = AFP.get(s.pid); AFP.update(s.pid, { body: String(p.body || "").replace(/(?<!\s)\s*$/, "") + "\n\n" + own.map(n => n.md.trim()).join("\n\n") });
    toast(IT("poAdded", "Added {n} notes to the page, in page order.", { n: own.length }));
  };
  // Page mode reading flow (FULL-AFFINE 59, js/notes/pages-extras.js); note.ph hides a note there
  R.hooks.menu.push(s => (R.ro() || s.length !== 1 || s[0].type !== "note" || s[0].doc ? [] : [[IT(s[0].ph ? "pmShow" : "pmHide"), "edg-pm-tg"]]));
  ACT["edg-pm-tg"] = () => { R.closeMenus(); const e = sel()[0]; if (!e) return; if (e.ph) delete e.ph; else e.ph = true; R.commit("page mode"); R.draw(); };
  // the page-mode reading flow itself (AFP.pageExtras) is registered at start-up by js/whiteboard/whiteboard.js
  R.hooks.topbar.push(() => R.btn("edg-po-tg", null, IT("pageOrder", "Page order"), { text: IT("pageOrder", "Page order"), on: R.showOrder(), pressed: R.showOrder() }));
  R.hooks.menu.push(s => (R.ro() || s.length ? [] : [[IT("poToPage", "Add the notes to the page in page order"), "edg-po-page"]]));
  R.hooks.drawUI.push(() => {
    if (!R.showOrder()) return ""; const list = ordered(); if (!list.length) return "";
    return list.map((n, i) => { const g = R.box(n.id); if (!g) return ""; const c = R.toScreen(g.x, g.y); return `<g class="edg-po"><circle cx="${R.f2(c.x)}" cy="${R.f2(c.y)}" r="11"/><text x="${R.f2(c.x)}" y="${R.f2(c.y + 4)}" text-anchor="middle">${i + 1}</text></g>`; }).join("");
  });

  addStyle(`
.edg-po circle{fill:var(--accent);stroke:var(--surface);stroke-width:2}.edg-po text{fill:#fff;font:600 11px var(--f-body)}
`);
})();
