/* Focus page notes and sounds, time tracking switch, Domina mode (prefix vx).
 * Loads at start-up (an index.html script).
 * ACT handlers: vx-snd, vx-snd-open, vx-snd-play, vx-fnotes, vx-set, vx-domina. Registers: AFTER, SETTINGS_SECTIONS, DRAWER_AFTER,
 *   Hooks: tracking:start, Layers: body:focus. Settings written: dominaMode (not in SYNC_KEYS), vxSound (not in
 *   SYNC_KEYS).
 * Tests: views-extra.smoke.js.
 */
"use strict";
(function () {
  const W = VX;
  const { $all, VT, icn } = W._h;
  /* ======================================================================
     7. Focus page: editable notes, ambient sounds (SP-F10, SP-F07); tracking off (SP-TT14); Domina mode (SP-TT15)
     ====================================================================== */
  const sndCfg = () => Object.assign({ kind: "off", vol: 40, auto: true }, S.settings.vxSound || {});
  const SND = { ctx: null, gain: null, src: null, timer: null, kind: null, manual: false };
  /** Stop the focus sound and close its audio context. */
  function sndStop() { try { if (SND.timer) clearInterval(SND.timer); if (SND.src) SND.src.stop(); if (SND.ctx) SND.ctx.close(); } catch (e) {} Object.assign(SND, { ctx: null, gain: null, src: null, timer: null, kind: null }); W.sound = null; }
  /** Start a focus sound of kind (ticking clock, white / brown noise or soft rain, generated with Web Audio) at volume vol. → false when the browser can't play it or kind is off. */
  function sndStart(kind, vol) {
    sndStop(); const AC = window.AudioContext || window.webkitAudioContext; if (!AC || kind === "off") return false;
    let ctxA; try { ctxA = new AC(); } catch (e) { return false; }
    const gain = ctxA.createGain(); gain.gain.value = Math.max(0, Math.min(1, vol / 100)) * 0.6; gain.connect(ctxA.destination);
    Object.assign(SND, { ctx: ctxA, gain, kind }); W.sound = kind;
    if (kind === "tick") {
      const tick = () => { const o = ctxA.createOscillator(), e = ctxA.createGain(); o.frequency.value = 1900; e.gain.setValueAtTime(0.0001, ctxA.currentTime); e.gain.exponentialRampToValueAtTime(0.8, ctxA.currentTime + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, ctxA.currentTime + 0.04); o.connect(e); e.connect(gain); o.start(); o.stop(ctxA.currentTime + 0.05); };
      tick(); SND.timer = setInterval(tick, 1000); return true;
    }
    const len = ctxA.sampleRate * 2; const buf = ctxA.createBuffer(1, len, ctxA.sampleRate); const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (kind === "brown") { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w * 0.5; }
    const src = ctxA.createBufferSource(); src.buffer = buf; src.loop = true; let node = src;
    if (kind === "rain") { const lp = ctxA.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; const hp = ctxA.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 300; src.connect(hp); hp.connect(lp); node = lp; }
    node.connect(gain); src.start(); SND.src = src; return true;
  }
  W.sndStart = sndStart; W.sndStop = sndStop;
  const focusRunning = () => typeof POMO !== "undefined" && POMO.running && POMO.mode === "work";
  setInterval(() => { const c = sndCfg(); const want = c.kind !== "off" && (SND.manual || (c.auto && focusRunning())); if (want && SND.kind !== c.kind) sndStart(c.kind, c.vol); else if (!want && SND.kind) sndStop(); }, 1000);
  ACT["vx-snd"] = el => { const c = sndCfg(); c[el.dataset.k] = el.type === "checkbox" ? el.checked : el.dataset.k === "vol" ? +el.value : el.value; S.settings.vxSound = c; saveSettings(); if (SND.kind) { if (c.kind === "off") { SND.manual = false; sndStop(); } else sndStart(c.kind, c.vol); } };
  ACT["vx-snd-play"] = () => { const c = sndCfg(); if (SND.kind) { SND.manual = false; sndStop(); } else { if (c.kind === "off") { c.kind = "brown"; S.settings.vxSound = c; saveSettings(); } SND.manual = true; sndStart(c.kind, c.vol); } renderBody(); };
  let notesTimer = null;
  document.addEventListener("input", e => { const el = e.target; if (!el || el.id !== "vxFocusNotes") return; clearTimeout(notesTimer); const id = el.dataset.id; notesTimer = setTimeout(() => { if (S.tasks[id]) updateTask(id, { notes: el.value }); }, 600); });
  ACT["vx-fnotes"] = el => { clearTimeout(notesTimer); if (S.tasks[el.dataset.id] && S.tasks[el.dataset.id].notes !== el.value) updateTask(el.dataset.id, { notes: el.value }); };
  addStyle(".vx-snd-open{display:flex;justify-content:flex-end;margin:0 0 6px}");
  /** The focus page's companion panel: the focus sound (kind, volume, play during sessions, play / stop) and notes for the task in focus. */
  function focusCompanionHTML() {
    const t = S.tasks[S.ui.focusTask]; const c = sndCfg();
    const snd = `<div class="vx-snd"><label class="lbl">${icn("sound", "bell")}${esc(VT("focusSound", "Focus sound"))}<select class="ctl sm" data-act-change="vx-snd" data-k="kind">${[["off", VT("sndOff", "Off")], ["tick", VT("sndTick", "Ticking clock")], ["white", VT("sndWhite", "White noise")], ["brown", VT("sndBrown", "Brown noise (ambient)")], ["rain", VT("sndRain", "Soft rain")]].map(([v, l]) => `<option value="${v}" ${c.kind === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(VT("volume", "Volume"))}<input type="range" min="0" max="100" value="${c.vol}" data-act-change="vx-snd" data-k="vol" aria-label="${esc(VT("volume", "Volume"))}"></label>
      <label class="switch"><input type="checkbox" data-act-change="vx-snd" data-k="auto" ${c.auto ? "checked" : ""}><span>${esc(VT("sndAuto", "Play during focus sessions"))}</span></label>
      <button type="button" class="btn sm ${SND.kind ? "on" : ""}" data-act="vx-snd-play" aria-pressed="${!!SND.kind}">${esc(SND.kind ? VT("sndStop", "Stop sound") : VT("sndPlay", "Play now"))}</button></div>`;
    const notes = t ? `<label class="lbl vx-fn-l">${esc(VT("focusNotes", "Notes for “{title}”", { title: t.title.slice(0, 60) }))}<textarea class="notes vx-fnotes" id="vxFocusNotes" data-id="${esc(t.id)}" data-act-change="vx-fnotes" placeholder="${esc(VT("focusNotesPh", "Jot down notes while you work. They save to the task."))}">${esc(t.notes || "")}</textarea></label>` : "";
    return `<div class="card vx-focus">${notes}${snd}</div>`;
  }
  // The sound controls are always reachable (SP-F07): the full card with a task in focus, a timer, a sound playing, the Super
  // Productivity look or after "Focus sound" is pressed; otherwise that one small button above the list.
  const sndBtn = () => `<div class="vx-snd-open"><button type="button" class="btn sm" data-act="vx-snd-open" aria-expanded="false">${icn("sound", "bell")}${esc(VT("focusSound", "Focus sound"))}</button></div>`;
  Layers.add("body:focus", (args, inner) => { const h = inner(args); const show = S.tasks[S.ui.focusTask] || (typeof timerShown === "function" && timerShown()) || SND.kind || S.ui.vxSndOpen || S.settings.lookFeel === "superprod"; return (show ? focusCompanionHTML() : sndBtn()) + h; }); // js/views/views.js
  ACT["vx-snd-open"] = () => { S.ui.vxSndOpen = true; renderBody(); setTimeout(() => { const el = document.querySelector('#viewBody select[data-k="kind"]'); if (el) el.focus(); }, 0); };
  // Time tracking switch: when off, row/drawer play buttons go away and tracking can't start.
  const trackingOn = () => S.settings.timeTracking !== false;
  AFTER.push(() => { if (!trackingOn()) $all('#viewBody [data-act="sp-play"]').forEach(b => b.remove()); });
  DRAWER_AFTER.push(() => W._h.drawerExtras());
  Hooks.on("tracking:start", () => { // prio 10: after js/tasks/tracking-presence.js; a failed toast still stops it
    if (trackingOn()) return; try { toast(VT("trackingOff", "Time tracking is off. Turn it on in Settings → Time tracking.")); } catch (e) { console.error(e); } return false;
  }, 10);
  const domina = () => Object.assign({ on: false, every: 5, text: "Your current task is: ${title}" }, S.settings.dominaMode || {});
  let dominaLast = 0;
  /** The spoken tracking reminder: while time is tracked on a task and it is on, says the task's name aloud (speech synthesis) after each interval; noted in VX.spoken. → whether it spoke. */
  function dominaTick(now = Date.now()) {
    const d = domina(); const tr = S.settings.tracking; if (!d.on || !tr || !tr.taskId || !S.tasks[tr.taskId] || !trackingOn()) { dominaLast = 0; return false; }
    if (dominaLast && now - dominaLast < Math.max(1, +d.every || 5) * 60000) return false;
    dominaLast = now; const text = String(d.text || "${title}").replace(/\$\{title\}/g, S.tasks[tr.taskId].title);
    W.spoken.push(text);
    try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch (e) {}
    return true;
  }
  W.dominaTick = dominaTick;
  setInterval(() => dominaTick(), 15000);
  SETTINGS_SECTIONS.push({ id: "vx-track", title: () => VT("trackTitle", "Time tracking switch and Domina mode"), html: () => {
    const d = domina();
    return `<label class="switch"><input type="checkbox" data-act-change="vx-set" data-k="timeTracking" ${trackingOn() ? "checked" : ""}><span>${esc(VT("trackOn", "Time tracking"))}<div class="sub muted">${esc(VT("trackOnSub", "When off, play buttons are hidden and time tracking can't start."))}</div></span></label>
      <label class="switch"><input type="checkbox" data-act-change="vx-domina" data-k="on" ${d.on ? "checked" : ""}><span>${esc(VT("domina", "Domina mode: speak the tracked task out loud"))}<div class="sub muted">${esc(VT("dominaSub", "Uses your browser's speech. Write ${title} where the task title goes."))}</div></span></label>
      <div class="hstack"><label class="lbl">${esc(VT("dominaEvery", "Every (minutes)"))}<input type="number" class="ctl sm" min="1" max="120" value="${esc(d.every)}" data-act-change="vx-domina" data-k="every" style="width:80px"></label><label class="lbl" style="flex:1">${esc(VT("dominaText", "Text"))}<input class="ctl sm" value="${esc(d.text)}" data-act-change="vx-domina" data-k="text"></label></div>`;
  } });
  ACT["vx-set"] = el => { S.settings[el.dataset.k] = el.type === "checkbox" ? el.checked : el.value; if (el.dataset.k === "timeTracking" && !el.checked && S.settings.tracking && typeof spStop === "function") spStop(); saveSettings(); scheduleRender(); };
  ACT["vx-domina"] = el => { const d = domina(); const k = el.dataset.k; d[k] = el.type === "checkbox" ? el.checked : k === "every" ? Math.max(1, +el.value || 5) : el.value; S.settings.dominaMode = d; dominaLast = 0; saveSettings(); };
  Object.assign(W._h, { trackingOn });

  addStyle(`
  .vx-focus{margin:8px 0;display:flex;flex-direction:column;gap:10px}.vx-fnotes{width:100%;min-height:90px}
  .vx-snd{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.vx-snd .lbl{display:flex;align-items:center;gap:6px}
  `);
})();
