/* Voice dictation through the Web Speech API outside claude.ai (prefix w5u, strings w5u.*): fills DICT (js/ai/speech-and-
 * suggestions.js) with a SpeechRecognition engine so the microphone buttons in quick add and the notes work in browsers
 * that have one; inside claude.ai the host's dictation is used instead. Loads lazily (the "ai" Lazy group, js/settings/ai-switch.js). Registers: AFTER (sets the engine up
 * once). Tests: test/wave5-ui.smoke.js W5U-14. */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const $1 = $; // js/core/core.js
  const W = W5U;

  /* ======================================================================
     9. VOICE DICTATION THROUGH THE WEB SPEECH API (outside claude.ai)
     ====================================================================== */
  function speechNs(SR) {
    const cb = { partial: [], final: [], state: [] }; let rec = null, reason = "";
    const emit = (k, e) => cb[k].forEach(f => { try { f(e); } catch (x) { console.error(x); } });
    const lang = () => { const l = typeof I18n !== "undefined" ? I18n.lang : ""; return l && l !== "en" ? l : (navigator.language || "en-US"); };
    return {
      onPartial: f => cb.partial.push(f), onFinal: f => cb.final.push(f), onState: f => cb.state.push(f),
      start() {
        return new Promise((resolve, reject) => {
          try {
            reason = ""; rec = new SR(); rec.lang = lang(); rec.interimResults = true; rec.continuous = true;
            rec.onstart = () => { emit("state", { state: "listening" }); resolve(); };
            rec.onresult = e => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; const txt = (r[0] && r[0].transcript || "").trim(); if (!txt) continue; if (r.isFinal) emit("final", { text: " " + txt }); else interim += (interim ? " " : "") + txt; } emit("partial", { text: interim }); };
            rec.onerror = e => { const c = e && e.error; reason = c === "not-allowed" || c === "service-not-allowed" ? "not_granted" : c === "audio-capture" ? "unavailable" : c === "no-speech" || c === "aborted" ? "" : "upstream_error"; if (reason === "not_granted" || reason === "unavailable") reject({ code: reason }); };
            rec.onend = () => { rec = null; emit("state", { state: "idle", reason }); };
            rec.start();
          } catch (e) { rec = null; reject({ code: "unavailable" }); }
        });
      },
      stop() { try { if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); },
    };
  }
  /** Set up Web Speech dictation once (not inside claude.ai, not without SpeechRecognition): DICT.ns gets start / stop and interim results. */
  function setupSpeech() {
    if (typeof DICT === "undefined" || DICT.ns || (window.claude && typeof window.claude.use === "function")) return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (typeof SR !== "function") return;
    const ns = speechNs(SR); DICT.ns = ns; W.dict = "webspeech";
    ns.onPartial(e => { DICT.partial = e.text || ""; pxDictLive(); });
    ns.onFinal(e => { DICT.partial = ""; pxDictAppend(e.text || ""); pxDictLive(); });
    ns.onState(e => {
      DICT.state = e.state;
      if (e.state === "idle") {
        if (e.reason === "not_granted" || e.reason === "unavailable") DICT.hidden = true;
        else if (e.reason === "upstream_error") toast(IT("dictFail", "Dictation stopped: the microphone or speech service failed."));
        const tgt = DICT.target; DICT.target = null; DICT.partial = ""; pxDictLive();
        if (tgt === "qa" && S.settings.dictSmart && e.reason !== "not_granted") { const inp = $1("#qa"); if (inp && inp.value.trim() && typeof submitQuickAdd === "function") submitQuickAdd(); }
      }
      pxDictButtons();
    });
    if (typeof pxDictInject === "function") pxDictInject(); pxDictButtons();
  }
  try { setupSpeech(); } catch (e) { console.error(e); }
  AFTER.push(() => { if (W.dict && typeof pxDictInject === "function") pxDictInject(); });
})();
