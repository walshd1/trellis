/* Trellis shared spaces, whiteboard presence (docs/P2P-MULTIUSER-PLAN.md step S9; CONTRACT.md "Live channel"). Prefix lvb.
 * Loaded by js/spaces/live.js only once a board (js/whiteboard/edgeless.js) of a page in a shared space is open, so devices outside spaces,
 * and members who never open a board, load nothing of it. It registers itself as TrellisLive.board.
 *
 * Sending, through js/spaces/live.js send() (so in an end-to-end encrypted space every message is sealed first; nothing goes in
 * the clear that a plain cursor would not carry): {kind: "cursor", rec: {coll: "pages", id}, canvas: {x, y}, sel, out?}
 *   - canvas: the pointer in board (world) coordinates, so it lands on the same spot of the board on every screen whatever
 *     each one's pan and zoom; it is worked out again from the last screen point whenever this device pans or zooms;
 *   - sel: the ids of the selected elements (at most 50); out: true while the pointer is off the board (the selection
 *     still shows); a closed board sends one last {sel: [], out: true};
 *   - at most one message per SEND_MS (trailing, so the last position always goes), only when it changed, and again every
 *     BEAT_MS while the board stays open and the tab visible (a hidden tab sends nothing: js/spaces/live.js has said it is gone),
 *     so the others can drop a cursor they heard nothing of for STALE_MS.
 * Showing, in js/spaces/live.js's layer (aria-hidden, no pointer events): the others' pointers with their names, a dashed outline
 * around each element they selected, and for a pointer outside the visible part of the board a disc with the member's
 * initials at the board's edge, pointing to it. Nothing moves on its own (no animation), so reduced motion needs no case.
 * Colours come from the member id (js/spaces/live.js palette); names are set with textContent only; ids were checked on receipt.
 * Loaded lazily (loaded by js/spaces/live.js). Tests: test/edgeless-live.smoke.js. */
"use strict";
const TrellisLiveBoard = (() => {
  const W = window, LV = typeof TrellisLive === "object" ? TrellisLive : null;
  const E = typeof Edgeless === "object" ? Edgeless : null;
  if (!LV || !LV.T || !E || !E._ || !W.document) return null;
  const R = E._, G = R.G;
  const SEND_MS = 60, BEAT_MS = 10000, STALE_MS = 15000, PAD = 14;
  let ptr = null, lastKey = "", lastAt = 0, sentTo = null, timer = null;
  const r1 = v => Math.max(-1e7, Math.min(1e7, Math.round(v * 10) / 10));

  /** The open board when it is the record on screen in a space this device is live in: {st, h}, else null. */
  function open() {
    const st = E.state; if (!st || !st.svg || !st.pid || !LV.RID_RE.test(st.pid) || !st.host.isConnected) return null;
    const h = LV.here(); return h && h.rec && h.rec.coll === "pages" && h.rec.id === st.pid && LV.isLive(h.ws) ? { st, h } : null;
  }
  /** The cursor message for open board b: the pointer in board coordinates (the view centre without a pointer), up to
   * 50 selected element ids, and out: true when the pointer is off the board. */
  function message(b) {
    const sel = [...b.st.sel].filter(x => typeof x === "string" && LV.RID_RE.test(x)).slice(0, 50).sort();
    const p = ptr ? G.toWorld(b.st.view, ptr.sx, ptr.sy) : R.viewCentre();
    return Object.assign({ kind: "cursor", rec: { coll: "pages", id: b.st.pid }, canvas: { x: r1(p.x), y: r1(p.y) }, sel }, ptr && ptr.in ? {} : { out: true });
  }
  /** Send the cursor message when it changed (or for the heartbeat); a closed board sends one last empty message to the
   * space it was open in, a hidden tab sends nothing. */
  function flush() {
    timer = null;
    // a hidden tab says nothing (js/spaces/live.js has sent presence {on: false}; a cursor now would bring the member back)
    if (W.document.visibilityState === "hidden") { lastKey = ""; return; }
    const b = open();
    if (!b) {
      if (sentTo && LV.isLive(sentTo.ws)) LV.send(sentTo.ws, { kind: "cursor", rec: { coll: "pages", id: sentTo.pid }, canvas: { x: 0, y: 0 }, sel: [], out: true });
      sentTo = null; lastKey = ""; ptr = null; return;
    }
    const msg = message(b); const k = JSON.stringify(msg) + b.h.ws;
    if (k === lastKey && Date.now() - lastAt < BEAT_MS) return;
    lastKey = k; lastAt = Date.now(); sentTo = { ws: b.h.ws, pid: b.st.pid };
    LV.send(b.h.ws, msg);
  }
  const soon = () => { if (!timer) timer = setTimeout(flush, Math.max(0, lastAt + SEND_MS - Date.now())); };

  /** Draw the other members' cursors on board lay: pointer and name, dashed outlines around their selected elements,
   * and a disc with initials at the board's edge for a pointer outside the visible part; cursors older than STALE_MS or
   * for another page are skipped. */
  function draw(lay, list) {
    const st = E.state; if (!st || !st.svg || !st.host.isConnected) return;
    const sr = st.svg.getBoundingClientRect(); if (!sr.width || !sr.height) return;
    const now = Date.now(); let clip = null;
    for (const e of list) {
      const c = e.cursor; if (!c || !c.canvas || !c.rec || c.rec.id !== st.pid || now - (c.at || 0) > STALE_MS) continue;
      if (!clip) { clip = W.document.createElement("div"); clip.className = "lvb-clip"; Object.assign(clip.style, { left: sr.left + "px", top: sr.top + "px", width: sr.width + "px", height: sr.height + "px" }); lay.appendChild(clip); }
      const colour = LV.colourOf(e.member);
      (c.sel || []).forEach(id => {
        let bx = null; try { bx = R.box(id); } catch (x) { bx = null; } if (!bx) return;
        const a = R.toScreen(bx.x, bx.y), z = R.toScreen(bx.x + bx.w, bx.y + bx.h);
        LV.box(clip, "live-esel", colour, { left: Math.min(a.x, z.x) - 3, top: Math.min(a.y, z.y) - 3, width: Math.abs(z.x - a.x) + 6, height: Math.abs(z.y - a.y) + 6 }).dataset.liveMember = e.member;
      });
      if (c.out) continue;
      const p = R.toScreen(c.canvas.x, c.canvas.y);
      if (p.x >= 0 && p.y >= 0 && p.x <= sr.width && p.y <= sr.height) {
        LV.box(clip, "live-ptr", colour, { left: p.x - 2, top: p.y - 2, width: 10, height: 10 }).dataset.liveMember = e.member;
        LV.label(clip, e, p.x + 10, p.y + 8, colour);
        continue;
      }
      // off the visible part of the board: a disc at the edge, on the line from the centre to the pointer
      const cx = sr.width / 2, cy = sr.height / 2, dx = p.x - cx, dy = p.y - cy;
      const k = Math.min((cx - PAD) / Math.max(1e-6, Math.abs(dx)), (cy - PAD) / Math.max(1e-6, Math.abs(dy)));
      const d = LV.box(clip, "lvb-edge", colour, { left: cx + dx * k - 11, top: cy + dy * k - 11, width: 22, height: 22 });
      d.dataset.liveMember = e.member; d.textContent = LV.initials(e.name); d.style.setProperty("--lvb-a", Math.atan2(dy, dx).toFixed(3) + "rad");
    }
  }

  const css = W.document.createElement("style"); css.id = "lvb-style";
  css.textContent = `.lvb-clip{position:fixed;overflow:hidden}.lvb-clip>*{position:absolute}
.live-esel{border:2px dashed var(--live-c);border-radius:4px;box-sizing:border-box}
.live-ptr{background:var(--live-c);border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 0 0 2px var(--surface,#fff)}
.lvb-edge{border-radius:50%;background:var(--live-c);color:#fff;font:700 9.5px/22px var(--f-body,system-ui);text-align:center;box-shadow:0 0 0 2px var(--surface,#fff)}
.lvb-edge::after{content:"";position:absolute;left:50%;top:50%;margin-top:-5px;border:5px solid transparent;border-left:7px solid var(--live-c);border-right:0;transform-origin:0 5px;transform:rotate(var(--lvb-a)) translateX(12px)}`;
  (W.document.head || W.document.documentElement).appendChild(css);

  W.document.addEventListener("pointermove", ev => {
    const st = E.state; const inBoard = !!(st && st.svg && ev.target && ev.target.closest && ev.target.closest(".edg") === st.host);
    if (inBoard) { const r = st.svg.getBoundingClientRect(); ptr = { sx: ev.clientX - r.left, sy: ev.clientY - r.top, in: true }; }
    else if (!ptr || !ptr.in) return;
    else ptr.in = false;
    soon();
  }, true);
  const away = () => { if (ptr && ptr.in) { ptr.in = false; soon(); } };
  W.document.addEventListener("pointerout", ev => { if (!ev.relatedTarget) away(); }, true);
  W.document.addEventListener("pointerup", ev => { if (ev.pointerType && ev.pointerType !== "mouse") away(); }, true); // a finger or pen lifted
  W.addEventListener("blur", away);
  W.document.addEventListener("visibilitychange", soon);
  // every view change (pan, zoom) and selection change of the board redraws its UI layer: send again, redraw the others
  R.hooks.drawUI.push(() => { soon(); if (LV.T.peers.size) LV.render(); return ""; });
  setInterval(() => { if (sentTo || open()) soon(); }, 2000);
  soon(); LV.render();

  const API = { draw, flush, SEND_MS, BEAT_MS, STALE_MS, test: { state: () => ({ ptr, lastKey, lastAt, sentTo }) } };
  LV.board = API;
  return API;
})();
