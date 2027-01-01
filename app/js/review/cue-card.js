/* The small card in the corner that check-ins and rewards speak through (global CueCard). One card at a time; the others
 * wait their turn. It never takes the focus, never covers a dialog and never disappears by itself, so nobody has to be
 * quick: it goes when it is answered or closed (its Close button, or Esc while the focus is inside). It sits right after the
 * skip link in the page, so the keyboard, a switch and voice control reach it first, and it is read out once, politely.
 * Loads lazily: the Lazy group "cues" (js/review/flows.js), which the groups "checkins" and "rewards" need. ACT: cue-close.
 * Tests: test/checkins.smoke.js (CKS-xx), test/rewards.smoke.js (RWS-xx). */
"use strict";
const CueCard = (() => {
  const { html, raw } = HtmlTag; const IT = LXP("cue.");
  const WAIT_MAX = 4; const queue = []; let now = null, back = null;
  /** The card's place in the page, made on first use. */
  function host() {
    let h = document.getElementById("cues"); if (h) return h;
    h = document.createElement("section"); h.id = "cues"; h.className = "cues"; h.hidden = true;
    const skip = $(".spv-skip"); document.body.insertBefore(h, skip ? skip.nextSibling : document.body.firstChild);
    h.addEventListener("keydown", e => { if (e.key === "Escape" && now) { e.stopPropagation(); ACT["cue-close"](); } });
    h.addEventListener("focusin", e => { if (!h.contains(/** @type {Node|null} */ (e.relatedTarget))) back = e.relatedTarget; });
    return h;
  }
  /** Draw the current card, or hide the place. When the focus was inside, it moves to the next card, else back to where it came from. */
  function draw() {
    const h = host(), inside = h.contains(document.activeElement); h.hidden = !now;
    h.setAttribute("aria-label", now ? now.title : "");
    h.innerHTML = now ? String(html`<div class="card cue cue-${now.tone || "plain"}" data-cue="${now.id}"><div class="cue-head"><h2>${now.pic ? html`<span class="cue-pic" aria-hidden="true">${now.pic}</span>` : ""}${now.title}</h2><button type="button" class="icon-btn cue-x" data-act="cue-close" aria-label="${IT("close", "Close this card")}">${raw(ic("x"))}</button></div>${now.body}</div>`) : "";
    if (inside) { const f = now ? h.querySelector("button:not(.cue-x),input") : back && back.isConnected ? back : $("#view"); if (f) { if (f.id === "view") f.setAttribute("tabindex", "-1"); f.focus(); } }
  }
  /** Show card c, or put it in the queue: {id, title (text), body (html`` markup), say (text read out after the title), pic (an
   *  emoji), tone, onClose() (closed without an answer)}. A card with the same id is replaced. */
  function show(c) {
    if (now && now.id === c.id) { now = c; draw(); return; }
    if (now) { if (queue.length < WAIT_MAX && !queue.some(x => x.id === c.id)) queue.push(c); return; }
    now = c; draw(); srSay(c.title + (c.say ? ". " + c.say : ""));
  }
  /** Take the card with this id away (shown or waiting) and show the next one. */
  function close(id) {
    const i = queue.findIndex(x => x.id === id); if (i >= 0) queue.splice(i, 1);
    if (!now || now.id !== id) return;
    const next = queue.shift() || null; now = next; draw(); if (next) srSay(next.title + (next.say ? ". " + next.say : ""));
  }
  ACT["cue-close"] = () => { const c = now; if (!c) return; if (c.onClose) c.onClose(); close(c.id); };
  addStyle(`
  .cues{position:fixed;top:calc(64px + env(safe-area-inset-top,0px));right:16px;z-index:25;width:min(380px,calc(100vw - 32px));max-height:calc(100vh - 160px);overflow:auto;border-radius:12px}
  .cue{box-shadow:var(--shadow);border:1px solid var(--line);border-left:4px solid var(--accent);background:var(--surface);margin:0;padding:14px;font-size:15px;line-height:1.5}
  .cue-head{display:flex;gap:8px;align-items:flex-start;justify-content:space-between}.cue h2{font-size:16px;margin:0;overflow-wrap:anywhere}.cue p{margin:6px 0;overflow-wrap:anywhere}
  .cue-pic{font-size:30px;line-height:1;margin-right:8px;vertical-align:middle}.cue .btn,.cue .icon-btn,.cue .ctl{min-height:44px}.cue .icon-btn{min-width:44px}
  .cue-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.cue-list{display:flex;flex-direction:column;margin:8px 0}.cue-list label{display:flex;gap:12px;align-items:center;min-height:44px;overflow-wrap:anywhere;cursor:pointer}.cue-list input{width:22px;height:22px;flex:none}
  .cue-quiet{display:flex;gap:14px;flex-wrap:wrap;margin-top:8px}.cue .cue-link{background:none;border:0;color:var(--muted);text-decoration:underline;padding:0 2px;min-height:44px;font:inherit;font-size:14px;cursor:pointer}
  @media print{.cues{display:none}}`);
  return Object.freeze({ show, close, current: () => now && now.id, waiting: () => queue.length });
})();
