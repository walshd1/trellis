/* Edgeless whiteboards: presentation mode (prefix edg) — edgeless-present.js. CONTRACT.md "Edgeless whiteboards";
 * test EDG-50. Clean-room (AFFiNE behaviour only).
 * Plays the board's frames as full-screen slides in frame order (the navigator reorders them): → ↓ PageDown Space Enter
 * or a click go forward, ← ↑ PageUp Backspace back, Home / End, Esc or the exit button leave. The slides are
 * TrellisEdgeless.framesToSlides() (Edgeless.framesToSlides() for the open board, Edgeless.slides(pageId) for any page),
 * the model a later ODP export can consume: [{id, title, x, y, w, h, elementIds}].
 * A laser pointer (L or the bar button) draws a fading red trail at the pointer while presenting (not saved; test R10N-06). */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  ICONS.edgPresent = '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/><path d="m10 8 4 2-4 2z"/>';
  let P = null; // {el, slides, i, svg}
  /** Show slide i (clamped): fit its frame in the presentation view, update the counter and the Previous / Next buttons. */
  function show(i) {
    if (!P) return; P.i = Math.max(0, Math.min(P.slides.length - 1, i)); const s = P.slides[P.i];
    const pad = Math.max(s.w, s.h) * 0.02; P.svgEl.setAttribute("viewBox", `${s.x - pad} ${s.y - pad} ${s.w + 2 * pad} ${s.h + 2 * pad}`);
    P.el.querySelector(".edg-pc").textContent = IT("slideN", "{i} / {n}", { i: P.i + 1, n: P.slides.length });
    P.el.querySelector(".edg-pt").textContent = s.title;
    P.el.querySelector('[data-act="edg-pres-go"][data-v="-1"]').disabled = P.i === 0;
    P.el.querySelector('[data-act="edg-pres-go"][data-v="1"]').disabled = P.i === P.slides.length - 1;
    P.el.setAttribute("aria-label", IT("presAria", "Presentation: slide {i} of {n}, {t}", { i: P.i + 1, n: P.slides.length, t: s.title }));
  }
  /** Present the open board's frames as slides in presentation order, full screen where allowed, from frame fromId or the first; toasts when the board has no frame. @param {string} [fromId] */
  function present(fromId) {
    const s = st(); if (!s) return;
    R.endEdit(true);
    const slides = M.framesToSlides([...s.els.values()]);
    if (!slides.length) { toast(IT("noSlides", "Add a frame (F) first: each frame is a slide.")); return; }
    const out = R.toSvg({ pad: 0, bg: false }); if (!out) return;
    const el = document.createElement("div"); el.className = "edg-pres"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.tabIndex = -1;
    el.innerHTML = `<div class="edg-ps">${out.svg}</div><div class="edg-pbar"><span class="edg-pt"></span><span class="edg-pc" aria-live="polite"></span>`
      + `<button type="button" class="edg-b" data-act="edg-pres-go" data-v="-1" aria-label="${esc(IT("prevSlide", "Previous slide"))}" title="${esc(IT("prevSlide", "Previous slide"))} (←)">‹</button>`
      + `<button type="button" class="edg-b" data-act="edg-pres-go" data-v="1" aria-label="${esc(IT("nextSlide", "Next slide"))}" title="${esc(IT("nextSlide", "Next slide"))} (→)">›</button>`
      + `<button type="button" class="edg-b edg-plaser" data-act="edg-pres-laser" aria-pressed="false" aria-label="${esc(IT("laser", "Laser pointer"))}" title="${esc(IT("laser", "Laser pointer"))} (L)">${ic("edgLaser")}</button>`
      + `<button type="button" class="edg-b edg-pexit" data-act="edg-pres-exit" aria-label="${esc(IT("exitPres", "Exit presentation"))}" title="${esc(IT("exitPres", "Exit presentation"))} (Esc)">${ic("x")}<span>${esc(IT("exit", "Exit"))}</span></button></div>`;
    el.style.setProperty("--edg-pbg", (getComputedStyle(s.host).getPropertyValue("--edg-bg") || "").trim() || "#fff");
    document.body.appendChild(el);
    const svgEl = el.querySelector("svg"); svgEl.removeAttribute("width"); svgEl.removeAttribute("height"); svgEl.setAttribute("preserveAspectRatio", "xMidYMid meet");
    P = { el, slides, i: 0, svgEl }; s.presenting = true;
    show(Math.max(0, slides.findIndex(x => x.id === fromId)));
    el.focus();
    el.addEventListener("click", ev => { if (!ev.target.closest(".edg-pbar") && !P.laser) show(P.i + 1); });
    el.addEventListener("pointermove", ev => { if (P && P.laser && !ev.target.closest(".edg-pbar")) { P.laser.pts.push({ x: ev.clientX, y: ev.clientY, t: performance.now() }); laserTick(); } });
    if (el.requestFullscreen) el.requestFullscreen().catch(() => { /* not allowed here: the overlay still covers the window */ });
  }
  /** Leave the presentation (and full screen) and show the last slide's frame on the board. */
  function exit() {
    if (!P) return; const last = P.slides[P.i]; const el = P.el; P = null;
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    el.remove(); const s = st(); if (!s) return; s.presenting = false;
    if (last && s.els.has(last.id)) R.fitBox(R.box(last.id), 4);
    s.host.focus({ preventScroll: true });
  }
  /* ---------- laser pointer (AFFiNE row 174): a fading red trail that follows the pointer over the slide; never saved ---------- */
  const TRAIL_MS = 700;
  /** Turn the laser on or off: a canvas over the slide (pointer events pass through), clicks no longer advance while it is on. */
  function laser(on) {
    if (!P) return; if (P.laser) { P.laser.cv.remove(); P.laser = null; }
    if (on) { const cv = document.createElement("canvas"); cv.className = "edg-laser"; cv.setAttribute("aria-hidden", "true"); P.el.querySelector(".edg-ps").appendChild(cv); P.laser = { cv, pts: [], raf: 0 }; }
    const b = P.el.querySelector(".edg-plaser"); if (b) { b.setAttribute("aria-pressed", String(!!on)); b.classList.toggle("on", !!on); }
  }
  /** Draw the trail: the points of the last TRAIL_MS, older segments thinner and fainter; stops when the trail has faded. */
  function laserTick() {
    const L = P && P.laser; if (!L || L.raf) return;
    L.raf = requestAnimationFrame(() => {
      L.raf = 0; if (!P || P.laser !== L) return; const now = performance.now(); L.pts = L.pts.filter(q => now - q.t < TRAIL_MS);
      const r = L.cv.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; if (L.cv.width !== Math.round(r.width * dpr)) { L.cv.width = Math.round(r.width * dpr); L.cv.height = Math.round(r.height * dpr); }
      const c = L.cv.getContext("2d"); if (!c) return; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height); c.lineCap = "round"; c.lineJoin = "round";
      for (let i = 1; i < L.pts.length; i++) { const a = L.pts[i - 1], b = L.pts[i], k = 1 - (now - b.t) / TRAIL_MS; c.strokeStyle = `rgba(235,40,40,${(0.85 * k).toFixed(3)})`; c.lineWidth = 2 + 5 * k; c.beginPath(); c.moveTo(a.x - r.left, a.y - r.top); c.lineTo(b.x - r.left, b.y - r.top); c.stroke(); }
      const h = L.pts[L.pts.length - 1]; if (h) { c.fillStyle = "rgba(235,40,40,.9)"; c.beginPath(); c.arc(h.x - r.left, h.y - r.top, 5, 0, Math.PI * 2); c.fill(); }
      if (L.pts.length) laserTick();
    });
  }
  ICONS.edgLaser = '<circle cx="17" cy="7" r="3"/><path d="M14.5 9.5 4 20"/>';
  ACT["edg-pres-laser"] = () => laser(!(P && P.laser));
  R.laser = () => (P && P.laser ? { on: true, pts: P.laser.pts.length } : { on: false, pts: 0 });
  R.present = present; R.presentExit = exit;
  window.addEventListener("keydown", ev => {
    if (!P) return; const k = ev.key; let used = true;
    if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(k)) show(P.i + 1);
    else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) show(P.i - 1);
    else if (k === "Home") show(0); else if (k === "End") show(P.slides.length - 1);
    else if (k === "Escape") exit(); else if ((k === "l" || k === "L") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) laser(!P.laser); else used = false;
    if (used) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);
  document.addEventListener("fullscreenchange", () => { if (P && !document.fullscreenElement && P.wasFull) exit(); if (P && document.fullscreenElement) P.wasFull = true; });
  ACT["edg-present"] = (el, e, c) => { R.closeMenus(); present(c.v || null); };
  ACT["edg-pres-go"] = (el, e, c) => show(P ? P.i + +c.v : 0);
  ACT["edg-pres-exit"] = () => exit();
  R.hooks.topbar.push(() => R.btn("edg-present", "edgPresent", IT("present", "Present frames as slides"), {}));
  R.hooks.keys.push((ev, k) => { if (k === "F5" || (ev.altKey && (k === "p" || k === "P"))) { present(); return true; } return false; });
  // its palette item (Present frames as slides) is registered at start-up by js/whiteboard/whiteboard.js
  /** The slides of any page's board (the model a later ODP export can consume). */
  Edgeless.slides = pid => { const p = AFP.get(pid); return p ? M.framesToSlides(p.edgeless) : []; };

  addStyle(`
.edg-pres{position:fixed;inset:0;z-index:1000;background:var(--edg-pbg,#fff);display:flex;flex-direction:column;outline:none}
.edg-ps{flex:1;min-height:0;display:flex;position:relative}.edg-laser{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}.edg-plaser.on{color:#eb2828}.edg-ps svg{width:100%;height:100%;display:block}
.edg-pbar{display:flex;gap:6px;align-items:center;padding:8px 12px;background:var(--surface);border-top:1px solid var(--line);color:var(--fg)}
.edg-pt{flex:1;min-width:0;font:600 14px var(--f-body);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.edg-pc{font:500 13px var(--f-body);color:var(--muted);font-variant-numeric:tabular-nums}
.edg-pbar .edg-b{font-size:18px;min-width:38px;min-height:38px}.edg-pexit{font-size:13px!important}
`);
})();
