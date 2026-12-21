/* Pomodoro options (tt): long break, interval and auto-start, ambient noise during focus, and estimated pomodoros per task.
 * Loads at start-up (an index.html script).
 * Tests: todo-tt.smoke.js, fixes-data.smoke.js, globals.smoke.js.
 */
"use strict";
(() => {
  const TT = LXP("tt.");
  const W = TTX;
  const { focusRecords } = TTX._h;
  /* ======================================================================
     Pomodoro: long break, interval, auto-start; ambient noise; estimated pomodoros
     ====================================================================== */
  const pc = () => (typeof pomoCfg === "function" ? pomoCfg() : Object.assign({ work: 25, brk: 5, long: 15, cycles: 4 }, S.settings.pomo || {}));
  Hooks.on("pomo:finish", c => { const p = c.ttCfg = pc(); c.ttWasPomoWork = POMO.kind === "pomodoro" && POMO.mode === "work" && !POMO.over && !(p.overtime && !c.skipped); c.ttWasBreak = POMO.mode !== "work"; });
  Hooks.on("pomo:finished", c => {
    const p = c.ttCfg;
    if (c.ttWasPomoWork && POMO.mode !== "work" && POMO.running && p.autoBreak === false) { POMO.running = false; POMO.remaining = null; if (typeof releaseWake === "function") releaseWake(); }
    if (c.ttWasBreak && POMO.kind === "pomodoro" && POMO.mode === "work" && !POMO.running && p.autoWork) { pomoRun("work"); toast(TT("autoNext", "Next focus session started.")); }
    if (S.route === "focus") renderBody();
  });
  /* Ambient noise generated in the browser (no files): white, pink-ish "rain" and brown noise while a focus session runs. */
  const NOISE = { ctx: null, src: null, kind: null };
  /** A two-second looping noise buffer of kind (white, brown, pink, rain…), from habits-and-focus.js's extra sounds first. */
  function noiseBuffer(ac, kind) {
    if (typeof w5uNoiseBuffer === "function") { const extra = w5uNoiseBuffer(ac, kind); if (extra) return extra; } // more ambient sounds (js/tasks/habits-and-focus.js)
    const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0); let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else if (kind === "rain") { b0 = 0.997 * b0 + 0.029 * w; b1 = 0.985 * b1 + 0.032 * w; b2 = 0.95 * b2 + 0.048 * w; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.6; } else d[i] = w * 0.5; }
    return buf;
  }
  function noiseStop() { try { if (NOISE.src) NOISE.src.stop(); } catch (e) {} NOISE.src = null; NOISE.kind = null; }
  /** Play the ambient sound kind on a loop (stopping any other), resuming a suspended audio context; nothing without Web Audio. */
  function noiseStart(kind) {
    noiseStop(); if (!kind) return;
    try { const AC2 = window.AudioContext || window.webkitAudioContext; if (!AC2) return; NOISE.ctx = NOISE.ctx || new AC2(); if (NOISE.ctx.state === "suspended") NOISE.ctx.resume(); const s = NOISE.ctx.createBufferSource(); s.buffer = noiseBuffer(NOISE.ctx, kind); s.loop = true; const g = NOISE.ctx.createGain(); g.gain.value = 0.15; s.connect(g); g.connect(NOISE.ctx.destination); s.start(); NOISE.src = s; NOISE.kind = kind; } catch (e) {}
  }
  W.noise = () => NOISE.kind;
  setInterval(() => { // follow the timer: noise only while a focus phase runs
    if (typeof POMO === "undefined") return; const want = (S.settings.pomo || {}).noise || ""; const on = want && POMO.running && POMO.mode === "work";
    if (on && NOISE.kind !== want) noiseStart(want); else if (!on && NOISE.kind) noiseStop();
  }, 1000);
  SETTINGS_SECTIONS.push({ id: "tt-pomo", title: () => TT("pomoTitle", "Pomodoro breaks and sounds"), html: () => {
    const p = pc(); const num = (k, l, min, max) => `<label class="lbl sp-fl">${esc(l)}<input type="number" class="ctl sm" min="${min}" max="${max}" value="${esc(p[k])}" data-act-change="tt-pomo-set" data-k="${k}" data-type="num" data-min="${min}" data-max="${max}" style="width:90px"></label>`;
    const sw = (k, l, def) => `<label class="switch"><input type="checkbox" data-act-change="tt-pomo-set" data-k="${k}" data-type="bool" ${(p[k] === undefined ? def : p[k]) ? "checked" : ""}><span>${esc(l)}</span></label>`;
    return `<div class="fl-grid">${num("long", TT("pomoLong", "Long break minutes"), 1, 120)}${num("cycles", TT("pomoCycles", "Focus sessions before a long break"), 1, 12)}</div>${sw("autoBreak", TT("pomoAutoBreak", "Start breaks automatically"), true)}${sw("autoWork", TT("pomoAutoWork", "Start the next focus session automatically after a break"), false)}
      <label class="lbl">${esc(TT("pomoNoise", "Ambient sound during focus"))}<select class="ctl sm" data-act-change="tt-pomo-set" data-k="noise" data-type="str">${[["", TT("noiseOff", "Off")], ["white", TT("noiseWhite", "White noise")], ["rain", TT("noiseRain", "Rain")], ["brown", TT("noiseBrown", "Brown noise")]].map(([v, l]) => `<option value="${v}" ${(p.noise || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  } });
  entryLayers(SETTINGS_SECTIONS.find(x => x.id === "tt-pomo"), "settings:tt-pomo.")("html");
  ACT["tt-pomo-set"] = el => {
    const k = el.dataset.k, t = el.dataset.type; const v = t === "bool" ? el.checked : t === "num" ? Math.max(+el.dataset.min, Math.min(+el.dataset.max, Math.round(+el.value || +el.dataset.min))) : el.value;
    setSetting("pomo", Object.assign({}, S.settings.pomo || {}, { [k]: v }));
    if (k === "noise" && !v) noiseStop();
  };
  /* Estimated pomodoros: a task's estimate shown as pomodoros, with the sessions already focused on it. */
  const pomosDone = t => focusRecords().filter(r => r.taskId === t.id && r.mode === "pomodoro").length;
  W.pomosDone = pomosDone;
  ROW_META.push(t => { if (!t || !isOpen(t)) return ""; const est = t.estimatePomos || 0; const done = est ? pomosDone(t) : 0; return est ? `<span class="chip tt-pomos" title="${esc(TT("pomosTitle", "Pomodoros done / estimated"))}">${ic("hourglass")}${done}/${est}</span>` : ""; });
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    return `<div class="tt-dpomo"><label class="lbl">${esc(TT("pomosLabel", "Estimated pomodoros"))}<input type="number" class="ctl sm" min="0" max="99" value="${esc(t.estimatePomos || "")}" data-act-change="tt-pomos" data-id="${esc(t.id)}" style="width:80px" aria-label="${esc(TT("pomosLabel", "Estimated pomodoros"))}"></label><span class="muted">${esc(TT("pomosDone", "{count} done", { count: pomosDone(t) }))}</span></div>`;
  });
  ACT["tt-pomos"] = (el, e, c) => { const t = S.tasks[c.id]; if (!t) return; const n = Math.max(0, Math.min(99, Math.round(+el.value || 0))); const patch = { estimatePomos: n || null }; if (n && !t.estimate) patch.estimate = n * (pc().work || 25); updateTask(t.id, patch); };

  Object.assign(TTX._h, { NOISE });

  addStyle(`
  .tt-dpomo{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-top:8px}
  `);
})();
