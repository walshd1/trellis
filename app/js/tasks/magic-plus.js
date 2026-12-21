/* Magic Plus (w5u): a floating + button on task lists. A click adds a to-do (the quick-add field); a drag past 6 px shows
 * an insert line and drops a new to-do between rows, or a heading at the left edge of a project list (the to-dos below it
 * join the heading). Off with Settings → General → Adding and planning → Floating + button.
 * Loads at start-up (an index.html script).
 * ACT handlers: magic-plus, form:w5u-hd-ins. Registers: AFTER.
 * Tests: wave5-ui.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;
  const { isRow, depthOf } = W; // js/tasks/pinned-group.js
  const NO_PIN = /^(upcoming|calendar|forecast|history|logbook|board|boards|habits|focus-stats|settings|trash|review|daily|progress|activity|summary)/;
  /* 8a. Magic Plus: click = new to-do (quick add); drag it between rows to insert a to-do there, or to the left edge of a
     project list to insert a heading (the to-dos below it join the heading). */
  let mp = null, mpDrag = null;
  /** The Magic Plus button (made once, hidden until a list shows): click adds a to-do at the end, drag drops one at a place in the list. */
  function mpEl() {
    if (mp && mp.isConnected) return mp;
    mp = document.createElement("button"); mp.type = "button"; mp.className = "magic-plus"; mp.dataset.act = "magic-plus"; mp.hidden = true;
    mp.setAttribute("aria-label", IT("mpAria", "Add a to-do. Drag into the list to place it there.")); mp.title = IT("mpTitle", "New to-do (drag to place it; drag to the left edge of a project for a heading)");
    mp.innerHTML = ic("plus"); document.body.appendChild(mp); mp.addEventListener("pointerdown", mpDown); return mp;
  }
  const mpWanted = m => S.settings.magicPlus !== false && !!m && !m.noQuickAdd && !NO_PIN.test(String(S.route || "")) && !!$("#viewBody .list .row[data-id]");
  AFTER.push(m => { try { const b = mpEl(); b.hidden = !mpWanted(m); } catch (e) { console.error(e); } });
  ACT["magic-plus"] = () => { if (mpDrag && mpDrag.moved) return; const q = $("#qa"); if (q) { q.focus(); q.scrollIntoView({ block: "nearest" }); } else openCapture(); };
  /** Where a Magic Plus drag at (x, y) would insert: the row under it, above or below its middle, or a heading when dropped on the gap; null off the list. */
  function mpTarget(x, y) {
    const els = document.elementsFromPoint(x, y).filter(el => !el.closest || !el.closest(".magic-plus, .w5u-mp-line"));
    const el = els[0]; const row = el && el.closest && el.closest("#viewBody .row[data-id]");
    if (!row) return null;
    const r = row.getBoundingClientRect(); const after = y >= r.top + r.height / 2;
    const list = row.closest(".list"); const lr = list ? list.getBoundingClientRect() : r;
    const heading = String(S.route || "").startsWith("project-") && x <= lr.left + 36;
    return { row, after, heading, rect: r, lr };
  }
  /** Show the insert line at the Magic Plus target (labelled as a heading drop), or remove it when there is none. */
  function mpLine(tg) {
    let ln = $(".w5u-mp-line"); if (!tg) { if (ln) ln.remove(); return; }
    if (!ln) { ln = document.createElement("div"); ln.className = "w5u-mp-line"; document.body.appendChild(ln); }
    ln.classList.toggle("heading", !!tg.heading); ln.textContent = tg.heading ? IT("mpHeading", "New heading") : "";
    ln.style.left = tg.lr.left + "px"; ln.style.width = tg.lr.width + "px"; ln.style.top = (tg.after ? tg.rect.bottom : tg.rect.top) - 1 + "px";
  }
  /** Magic Plus pointer down: a drag past 6 px follows the pointer with the insert line and inserts at the drop place; a plain click adds at the end. */
  function mpDown(e) {
    if (e.button !== 0) return; mpDrag = { x: e.clientX, y: e.clientY, moved: false, tg: null };
    const move = ev => {
      if (!mpDrag) return; if (!mpDrag.moved && Math.hypot(ev.clientX - mpDrag.x, ev.clientY - mpDrag.y) < 6) return;
      mpDrag.moved = true; mp.classList.add("dragging"); mp.style.left = (ev.clientX - 24) + "px"; mp.style.top = (ev.clientY - 24) + "px"; mp.style.right = "auto"; mp.style.bottom = "auto";
      mpDrag.tg = mpTarget(ev.clientX, ev.clientY); mpLine(mpDrag.tg);
    };
    const up = () => {
      document.removeEventListener("pointermove", move, true); document.removeEventListener("pointerup", up, true);
      const d = mpDrag; mp.classList.remove("dragging"); mp.style.left = mp.style.top = mp.style.right = mp.style.bottom = ""; mpLine(null);
      if (d && d.moved) { setTimeout(() => { mpDrag = null; }, 0); if (d.tg) mpInsert(d.tg); else ACT["magic-plus"](); } else mpDrag = null;
    };
    document.addEventListener("pointermove", move, true); document.addEventListener("pointerup", up, true);
  }
  /** Open the inline add field (or a heading field) at a Magic Plus drop target, above or below its row. */
  function mpInsert(tg) {
    const ref = S.tasks[tg.row.dataset.id]; if (!ref) return; $$("#viewBody .fx-ins").forEach(x => x.remove());
    const where = tg.after ? "below" : "above";
    const html = tg.heading
      ? `<form class="fx-ins inline-add w5u-hd-ins" data-form="w5u-hd-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpHeadingPh", "Heading name, then Enter"))}" aria-label="${esc(IT("mpHeading", "New heading"))}"></form>`
      : `<form class="fx-ins inline-add" data-form="fx-ins" data-ref="${esc(ref.id)}" data-where="${where}" autocomplete="off"><input class="ctl" name="title" placeholder="${esc(IT("mpTodoPh", "New to-do here, then Enter"))}" aria-label="${esc(IT("mpTodo", "New to-do"))}"></form>`;
    tg.row.insertAdjacentHTML(tg.after ? "afterend" : "beforebegin", html);
    const inp = $("#viewBody .fx-ins input"); if (inp) inp.focus();
  }
  W.mpInsertAt = (id, where, heading) => { const row = $(`#viewBody .row[data-id="${CSS.escape(id)}"]`); if (!row) return false; mpInsert({ row, after: where !== "above", heading: !!heading }); return true; };
  ACT["form:w5u-hd-ins"] = f => {
    const ref = S.tasks[f.dataset.ref]; const name = f.title.value.trim(); const p = ref && S.projects[ref.projectId]; if (!p || !name) { f.remove(); return; }
    const row = $(`#viewBody .row[data-id="${CSS.escape(ref.id)}"]`); const list = row && row.parentElement;
    // to-dos after the drop point in the same list (and the same heading) move under the new heading
    const rows = list ? [...list.children].filter(isRow) : []; const i = rows.indexOf(row); const from = f.dataset.where === "above" ? i : i + 1;
    const min = rows.length ? Math.min(...rows.map(depthOf)) : 0;
    const moveIds = i < 0 ? [] : rows.slice(from).filter(el => depthOf(el) === min).map(el => el.dataset.id).filter(id => S.tasks[id] && (S.tasks[id].sectionId || null) === (ref.sectionId || null));
    const sec = { id: newId(), title: name.slice(0, 120) };
    const secs = (p.sections || []).slice(); const at = ref.sectionId ? secs.findIndex(s => s.id === ref.sectionId) + 1 : 0; secs.splice(Math.max(0, at), 0, sec);
    p.sections = secs; saveProject(p);
    moveIds.forEach(id => updateTask(id, { sectionId: sec.id }));
    f.remove(); toast(IT("mpHeadingMade", "Added heading “{name}”", { name: sec.title })); scheduleRender();
  };

  addStyle(`
  .magic-plus{position:fixed;right:24px;bottom:24px;z-index:60;width:48px;height:48px;border-radius:50%;border:0;background:var(--accent);color:var(--accent-ink);box-shadow:var(--shadow);display:flex;align-items:center;justify-content:center;cursor:grab;touch-action:none}
  .magic-plus[hidden]{display:none}.magic-plus svg{width:24px;height:24px}.magic-plus.dragging{cursor:grabbing;opacity:.9;transform:scale(.9)}
  #drawer:not([hidden])~.magic-plus,#modalWrap:not([hidden])~.magic-plus{display:none}
  @media (max-width:700px){.magic-plus{right:16px;bottom:calc(76px + env(safe-area-inset-bottom,0px))}}
  .w5u-mp-line{position:fixed;z-index:61;height:2px;background:var(--accent);pointer-events:none;border-radius:2px}
  .w5u-mp-line.heading{height:3px;background:var(--accent);font-size:11px;color:var(--accent);line-height:1}
  `);
})();
