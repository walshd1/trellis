"use strict";
/* Trellis: comments pinned to a point on an image attachment (docs/benchmarks/GAPS-INDUSTRY.md row T45).
 *
 * What it is: each image attached to a task gets a comments button in the task panel. It opens the picture; a click
 * on the picture picks a point, a comment is written for it, and the point shows as a numbered pin. The comments are
 * listed under the picture with their numbers, who wrote them and when, and each can be deleted. They are kept on the
 * attachment itself in a new field, `pins` = [{id, x, y, text, at, by}] (x and y in percent of the picture's width and
 * height, so a pin stays on its spot at any size, placed from the picture's left edge in every writing direction; at most 50 a picture), and so sync with the task. PDFs are not
 * covered: the app has no PDF page view to pin on.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Adds a
 * DRAWER_AFTER entry (the button .plip-open on each image's row) and ACT plip-open, plip-pick, plip-del,
 * form:plip-add.
 * API: Plane.pinAt(rect, clientX, clientY) → {x, y}; Plane.addPin(attachment, {x, y, text, by, at, id}) → the pin or
 * null (no text, or the picture is full).
 * Tests: test/industry-gaps.smoke.js (IG-45), test/industry-gaps.test.js (IGU-39).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.ip."), P = Plane, MAX = 50;
  const pct = v => Math.min(100, Math.max(0, Math.round(v * 10) / 10));
  /** The point of a click on a picture, in percent of its box. */
  const pinAt = (rect, cx, cy) => ({ x: pct((cx - rect.left) / (rect.width || 1) * 100), y: pct((cy - rect.top) / (rect.height || 1) * 100) });
  /** Add a comment at a point of an attachment; returns the pin, or null when there is no text or the picture has 50. */
  function addPin(a, pin) {
    const text = String(pin.text || "").trim().slice(0, 500), pins = Array.isArray(a.pins) ? a.pins : []; if (!text || pins.length >= MAX) return null;
    const p = { id: pin.id, x: pct(+pin.x || 0), y: pct(+pin.y || 0), text, at: pin.at, by: String(pin.by || "").slice(0, 80) }; a.pins = pins.concat([p]); return p;
  }
  Object.assign(P, { pinAt, addPin });
  const open = { tid: null, aid: null, pend: null }; // the picture in the dialog and the point picked for a new comment
  const att = () => { const t = S.tasks[open.tid]; return t && (t.attachments || []).find(a => a.id === open.aid); };
  const pinsOf = a => (Array.isArray(a && a.pins) ? a.pins : []);
  /** Draw the dialog for the open picture. */
  function draw() {
    const t = S.tasks[open.tid], a = att(); if (!a) { closeModal(); return; } const pins = pinsOf(a), dot = (p, n, cls) => html`<span class="plip-pin ${cls}" style="left:${p.x}%;top:${p.y}%" data-plip-pin="${n}">${n}</span>`;
    openModal(String(html`<h2>${T("title", "Comments on {name}", { name: a.name })}</h2><p class="sub">${T("sub", "Click a point on the picture, then write a comment about it.")}</p>
      <div class="plip-wrap"><img class="plip-img" src="${attSrc(a, t)}" alt="${a.name}" data-act="plip-pick">${pins.map((p, i) => dot(p, i + 1, ""))}${open.pend ? dot(open.pend, pins.length + 1, "new") : ""}</div>
      ${open.pend ? html`<form data-form="plip-add" class="hstack plip-form"><input class="ctl" name="text" maxlength="500" required placeholder="${T("ph", "Comment on this point")}" aria-label="${T("ph", "Comment on this point")}"><button class="btn primary">${T("add", "Add")}</button></form>` : ""}
      <ol class="plip-list">${pins.map(p => html`<li data-plip="${p.id}"><span class="plip-text">${p.text}</span> <span class="muted pl-small">${p.by ? p.by + " · " : ""}${fmtDate(ymd(new Date(p.at)))}</span> <button class="icon-btn sm" data-act="plip-del" data-v="${p.id}" aria-label="${T("del", "Delete this comment")}">×</button></li>`)}</ol>
      <div class="hstack plip-acts"><button type="button" class="btn" data-act="close-modal">${L("common.close")}</button></div>`));
    const f = document.querySelector("#modalWrap .plip-form input"); if (f) f.focus();
  }
  const save = f => { const t = S.tasks[open.tid], a = att(); if (!a) return; f(a); saveTask(t); draw(); renderDrawer(); };
  Object.assign(ACT, {
    "plip-open": el => { Object.assign(open, { tid: el.dataset.id, aid: el.dataset.v, pend: null }); draw(); },
    "plip-pick": (el, e) => { if (pinsOf(att()).length >= MAX) { toast(T("full", "This picture has as many comments as it can hold.")); return; } open.pend = pinAt(el.getBoundingClientRect(), e.clientX, e.clientY); draw(); },
    "plip-del": el => save(a => { a.pins = pinsOf(a).filter(p => p.id !== el.dataset.v); if (!a.pins.length) delete a.pins; }),
    "form:plip-add": f => { const pend = open.pend; if (!pend) return; open.pend = null; save(a => { addPin(a, { id: newId(), x: pend.x, y: pend.y, text: f.text.value, at: Date.now(), by: String(S.settings.myName || "").trim() }); }); },
  });
  DRAWER_AFTER.push((t, dr) => { if (!t) return; dr.querySelectorAll('.file [data-act="d-cover"]').forEach(b => { const a = (t.attachments || []).find(x => x.id === b.dataset.v); if (!a || b.parentNode.querySelector(".plip-open")) return;
    b.insertAdjacentHTML("afterend", String(html`<button class="chip btnchip plip-open" data-act="plip-open" data-id="${t.id}" data-v="${a.id}" aria-label="${T("open", "Comments on this picture")}">💬 ${pinsOf(a).length}</button>`)); }); });
  addStyle(`.plip-wrap{position:relative;direction:ltr;display:inline-block;max-inline-size:100%;line-height:0}.plip-img{max-inline-size:100%;max-block-size:60vh;cursor:crosshair}
  .plip-pin{position:absolute;transform:translate(-50%,-50%);min-inline-size:20px;block-size:20px;border-radius:10px;background:var(--accent);color:#fff;font-size:12px;line-height:20px;text-align:center;pointer-events:none}
  .plip-pin.new{background:var(--danger)}.plip-form{margin-block:8px}.plip-form .ctl{flex:1}.plip-list{padding-inline-start:22px}.plip-acts{justify-content:flex-end}`);
})();
