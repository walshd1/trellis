/* Break and completion sounds (w5u): the break reminder's own message and sound (bell, gong, soft tones, the app chime or
 * none) in Settings → Time tracking, and a completion chime that rises a semitone for each completion within two minutes
 * of the last (up to an octave).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5u-brk-sound. Registers: ALERT_AFTER, Pipes: sp:settings, SOUNDS: chime. Settings written: sp (not in
 *   SYNC_KEYS).
 * Tests: wave5-ui.smoke.js, wave7-ui.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;

  /* 6b. Break reminder: custom message and its own sound (SP-I09, SP-I10). */
  const spS = () => S.settings.sp || {};
  /** Play notes ([[freq, delay, length]]) as oscillator tones of type at volume vol on the shared audio context. → false without one */
  function tone(notes, type = "sine", vol = 0.2) {
    try {
      const ac = typeof AC !== "undefined" && AC; if (!ac) return false; const t0 = ac.currentTime;
      notes.forEach(([f, dt, len]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(vol, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + (len || 0.7)); o.connect(g); g.connect(ac.destination); o.start(t0 + dt); o.stop(t0 + dt + (len || 0.7) + 0.05); });
      return true;
    } catch (e) { return false; }
  }
  /** The break reminder sound choices (app chime, bell, gong, soft tones, none) with their labels. */
  const BREAK_SOUNDS = () => [["chime", IT("bsChime", "App chime")], ["bell", IT("bsBell", "Bell")], ["gong", IT("bsGong", "Gong")], ["soft", IT("bsSoft", "Soft tones")], ["none", IT("bsNone", "No sound")]];
  /** Play the break reminder sound kind (recorded in W.sounds for tests); none plays nothing. */
  function breakSound(kind) {
    W.sounds.push("break:" + kind);
    if (kind === "none") return;
    if (kind === "bell") return tone([[880, 0, 1.6], [1760, 0, 1.2], [2640, 0.01, 0.8]], "sine", 0.16);
    if (kind === "gong") return tone([[196, 0, 2.4], [294, 0.02, 2], [392, 0.04, 1.6]], "sine", 0.2);
    if (kind === "soft") return tone([[523, 0, 0.9], [659, 0.35, 1.1]], "sine", 0.12);
    return chime();
  }
  window.spBreakAlertFx = hm => {
    const st = spS(); breakSound(st.breakSound || "chime");
    const msg = Pipes.run("break:msg", st.breakMsg || "", hm).trim();
    sysNotify(IT("breakTitle", "Time for a break"), msg || IT("breakBody", "You've been working for {time} without a break.", { time: hm }));
  };
  ALERT_AFTER.push(() => { // the break card (js/tasks/time-tracking.js) gets the custom message
    const msg = (spS().breakMsg || "").trim();
    $$(".alert.sp-break").forEach(c => { if (!msg || c.querySelector(".w5u-brkmsg")) return; const k = c.querySelector(".a-k"); if (k) k.insertAdjacentHTML("afterend", `<div class="w5u-brkmsg">${esc(msg)}</div>`); });
  });
  Pipes.add("sp:settings", h => {
    const i = h.indexOf("<h3>Break reminder</h3>"); if (i < 0) return h; const j = h.indexOf("</section>", i); if (j < 0) return h;
    const st = spS();
    const extra = `<label class="lbl sp-fl w5u-brk">${esc(IT("breakMsgL", "Break message"))}<input class="ctl sm" maxlength="200" data-act-change="sp-set" data-k="sp.breakMsg" data-type="str" value="${esc(st.breakMsg || "")}" placeholder="${esc(IT("breakMsgPh", "Stand up, stretch, drink some water"))}"></label>
        <label class="lbl sp-fl w5u-brk">${esc(IT("breakSoundL", "Break sound"))}<select class="ctl sm" data-act-change="w5u-brk-sound">${BREAK_SOUNDS().map(([v, l]) => `<option value="${v}" ${(st.breakSound || "chime") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    return h.slice(0, j) + extra + h.slice(j);
  });
  ACT["w5u-brk-sound"] = el => { setSetting("sp", Object.assign({}, S.settings.sp || {}, { breakSound: el.value })); breakSound(el.value); };

  /* 6c. Rising pitch for completions in a row (SP-D13): each completion within two minutes of the last goes up a semitone. */
  const STREAK = { n: 0, at: 0 };
  window.w5uDonePitch = () => {
    const now = Date.now(); STREAK.n = now - STREAK.at <= 120000 ? Math.min(12, STREAK.n + 1) : 0; STREAK.at = now;
    const p = S.settings.doneSoundRise === false ? 1 : Math.pow(2, STREAK.n / 12); W.pitches.push(p); return p;
  };
  /* chime(opts): opts.pitch raises every note (consecutive completions); unchanged when called without options. */
  SOUNDS.chime = function (o) {
    o = o || {}; if (!S.settings.sound) return; const pitch = o.pitch || 1;
    tone([[784 * pitch, 0], [1175 * pitch, 0.16], [1568 * pitch, 0.32]], "sine", 0.22);
  };

  addStyle(`
  .w5u-brkmsg{font-weight:600;margin:2px 0}
  `);
})();
