"use strict";
/* Trellis: graph time-lapse (docs/benchmarks/GAPS-INDUSTRY.md row D20). The graph (the slip box's and the graph of
 * every object) plays back how it grew: nodes appear in the order they were made, one after another at an even pace,
 * each link once both its ends are there. A bar under the graph has Play / Pause, a slider to move through time by
 * hand, the date reached and how many nodes are shown, and Close (Esc while the bar has the focus).
 *
 * How: the layout is not changed. js/notes/zettel-views.js draws and hit-tests only the nodes made at or before
 * ZK.graph().lapse.t while that is set; this file sets it for each frame and clears it on Close or when the graph
 * goes away. Nothing is stored. With "reduce motion" set in the system the time-lapse opens paused at the start
 * and moves only with the slider or by pressing Play.
 * What loads it: the "Time-lapse" button on the graph (.zk-lapse, added by js/notes/zettel-views.js) with
 * lzJS("notes/graph-timelapse"), on first use. No start-up code.
 * API: ZK.lapse = {at(times, frac) (pure), duration(n) (pure), toggle(), open(), close(), play(), pause(), seek(frac), state()}.
 * Actions: zkl-play, zkl-close; the slider (.zkl-range) is read on input. Strings: zkl.* (lazy), common.close.
 * Tests: test/industry-gaps.smoke.js (IG-63), test/industry-gaps.test.js (IGU-53).
 */
(function () {
  const T = LXP("zkl.");
  /** When a node's object was made (0: not known, shown from the start). */
  const born = n => +(n.p && (n.p.createdAt || n.p.created)) || 0;
  /** The moment reached at a fraction (0 to 1) of the playback over the sorted times: the nodes appear at an even pace, whatever the gaps between them. */
  function at(times, frac) { if (!times.length) return Infinity; const f = Math.max(0, Math.min(1, +frac || 0)); return times[Math.min(times.length - 1, Math.floor(f * (times.length - 1) + 1e-9))]; }
  /** How long a playback of n nodes takes, in milliseconds (4 to 30 seconds). */
  const duration = n => Math.min(30000, Math.max(4000, n * 60));
  let st = null, raf = 0; // st: {times, frac, playing, last}
  const canvas = () => document.getElementById("zk-canvas");
  const barEl = () => document.querySelector(".zk-gwrap + .zkl-bar");
  const still = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  /** Show the graph as it was at a fraction of the playback and bring the bar up to date. */
  function seek(frac) {
    if (!st) return; st.frac = Math.max(0, Math.min(1, +frac || 0)); const t = at(st.times, st.frac), g = ZK.graph(); g.lapse = { t };
    const cv = canvas(); if (cv) ZK.drawGraph(cv);
    const bar = barEl(); if (!bar) return; const n = st.times.filter(x => x <= t).length;
    const r = bar.querySelector("input"); if (r && document.activeElement !== r) r.value = String(Math.round(st.frac * 1000));
    bar.querySelector("output").textContent = (t > 0 && isFinite(t) ? new Intl.DateTimeFormat(document.documentElement.lang || undefined, { dateStyle: "medium" }).format(t) + " · " : "") + LX("i7.nOfM", "{n} of {total}", { n, total: st.times.length });
    const b = bar.querySelector('[data-act="zkl-play"]'); b.textContent = st.playing ? "❚❚" : "▶"; b.setAttribute("aria-label", st.playing ? LX("i7.s.Pause", "Pause") : T("play", "Play")); b.setAttribute("aria-pressed", String(!!st.playing));
  }
  /** One frame of the playback: move on by the time passed; stop at the end, or when the graph is gone. */
  function tick(now) {
    raf = 0; if (!st || !st.playing) return; if (!canvas()) { close(); return; }
    const f = st.frac + (now - st.last) / duration(st.times.length); st.last = now;
    if (f >= 1) { st.playing = false; seek(1); return; }
    seek(f); raf = requestAnimationFrame(tick);
  }
  /** Play from where the time-lapse stands (from the start when it stands at the end). */
  function play() { if (!st) return; if (st.frac >= 1) st.frac = 0; st.playing = true; st.last = performance.now(); seek(st.frac); if (!raf) raf = requestAnimationFrame(tick); }
  function pause() { if (!st) return; st.playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; seek(st.frac); }
  /** Put the bar under the graph (again, after a redraw) and read the nodes' times from the graph now on screen. */
  function mount() {
    const cv = canvas(), g = ZK.graph().cache; if (!cv || !g) return false;
    st.times = g.nodes.filter(n => !n.hub).map(born).sort((a, b) => a - b);
    if (!barEl()) cv.parentElement.insertAdjacentHTML("afterend", `<div class="zkl-bar hstack" role="group" aria-label="${esc(T("open", "Time-lapse"))}"><button type="button" class="icon-btn sm" data-act="zkl-play"></button><input type="range" min="0" max="1000" step="1" value="0" class="zkl-range" aria-label="${esc(T("time", "Position in time"))}"><output class="muted"></output><button type="button" class="btn sm" data-act="zkl-close">${esc(LX("common.close", "Close"))}</button></div>`);
    return true;
  }
  /** Start a time-lapse on the graph on screen: playing, or paused at the start with reduced motion. */
  function open() {
    st = { times: [], frac: 0, playing: false, last: 0 }; if (!mount()) { st = null; return; }
    if (!st.times.length) { close(); toast(T("none", "The graph has nothing to play.")); return; }
    if (still()) seek(0); else play();
    const b = barEl().querySelector("button"); if (b) b.focus();
  }
  /** End the time-lapse: the bar goes and the whole graph is drawn again. */
  function close() { if (raf) cancelAnimationFrame(raf); raf = 0; st = null; const g = ZK.graph(); g.lapse = null; const bar = barEl(); if (bar) bar.remove(); const cv = canvas(); if (cv) ZK.drawGraph(cv); }
  ACT["zkl-play"] = () => { if (st && st.playing) pause(); else play(); };
  ACT["zkl-close"] = () => { close(); const b = document.querySelector(".zk-gwrap .zk-lapse"); if (b instanceof HTMLElement) b.focus(); };
  // the slider moves the graph while it is dragged (the app's own delegation only knows "change", which comes on release)
  document.addEventListener("input", e => { const el = e.target; if (!st || !(el instanceof HTMLInputElement) || !el.classList.contains("zkl-range")) return; if (st.playing) pause(); seek(+el.value / 1000); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && st && e.target instanceof Element && e.target.closest(".zkl-bar")) { e.preventDefault(); e.stopPropagation(); ACT["zkl-close"](); } }, true);
  // after a redraw: the graph is still there → the bar comes back at the same place in time; it is gone → the time-lapse ends
  AFTER_LAST.push(() => { if (!st) return; if (!canvas()) { close(); return; } const f = st.frac; mount(); seek(f); });
  addStyle(`.zkl-bar{gap:8px;align-items:center;margin-top:6px}.zkl-bar input[type=range]{flex:1;min-width:80px}.zkl-bar output{font-variant-numeric:tabular-nums;white-space:nowrap}`);
  ZK.lapse = { at, duration, open, close, play, pause, seek, toggle: () => (st ? close() : open()), state: () => (st ? { frac: st.frac, playing: st.playing, total: st.times.length, t: at(st.times, st.frac) } : null) };
})();
