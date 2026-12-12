/* Voice dictation outside claude.ai (prefix w5u, strings w5u.*): fills DICT (js/ai/speech-and-suggestions.js) with an
 * engine so the microphone buttons in quick add and the notes work in browsers that have one; inside claude.ai the host's
 * dictation is used instead. Loads lazily (the "ai" Lazy group, js/settings/ai-switch.js). Registers: AFTER (sets the
 * engine up once). Tests: test/dictation.test.js (stubbed recognisers), test/wave5-ui.smoke.js W5U-14.
 *
 * Where the speech is recognised (research suggestion 20; MDN "Using the Web Speech API", on-device speech recognition).
 * Each dictation picks one of three modes, and the microphone button's title names it (data-mode on the button):
 *   "app"     the in-app speech model: the microphone is recorded, then transcribed on this device by the offline model or
 *             engine of Settings → AI → Voice capture (W13C.stt, js/ai/stt-offline.js); no audio leaves the device
 *   "device"  on-device recognition by the browser: SpeechRecognition with processLocally = true, used once
 *             SpeechRecognition.available({langs: [language], processLocally: true}) answers "available". A "downloadable"
 *             language pack is installed with SpeechRecognition.install(the same options) when the microphone is pressed,
 *             for the next dictation (the answer is cached per language and asked again at every start, so the click
 *             starts the recogniser straight away, while it still counts as a user action)
 *   "service" the browser vendor's speech service (the Web Speech API without processLocally): the audio goes to it
 * The choice, at every start: the in-app model when Voice capture is set to "On this device" and a model or engine is
 * ready; else on-device recognition when available; else, in an end-to-end encrypted space (the open workspace is a space
 * with e2e), the in-app model when ready, and never the vendor service unless this device allowed it for encrypted spaces
 * (device setting dictServiceE2e, offered by the notice that explains the refusal); elsewhere the vendor service. Without
 * a SpeechRecognition the in-app model is the only mode (no button when it is not ready either). */
"use strict";
(() => {
  const IT = LXP("w5u.");
  const W = W5U;
  const SR0 = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = () => { const l = typeof I18n !== "undefined" ? I18n.lang : ""; return l && l !== "en" ? l : (navigator.language || "en-US"); };
  /** Whether the in-app model can transcribe: a downloaded offline model or a registered engine chosen in Settings. */
  const appReady = () => typeof W13C !== "undefined" && !!W13C.stt && !!(lpGet("sttLocalReady", "") || lpGet("sttEngine", ""));
  /** Whether the open workspace is an end-to-end encrypted space. */
  const e2eSpace = () => { try { const sp = TrellisSpaces.get(OrgWs.active()); return !!(sp && sp.e2e); } catch (e) { return false; } };
  /** Whether this browser can be asked for on-device recognition (processLocally and the static available()). */
  const canLocal = SR => typeof SR === "function" && typeof SR.available === "function" && !!SR.prototype && "processLocally" in SR.prototype;
  const LABEL = { app: () => IT("dictModeApp", "in-app speech model, on this device"), device: () => IT("dictModeDevice", "on-device recognition by the browser"), service: () => IT("dictModeService", "the browser's speech service (audio is sent to it)") };

  /* ======================================================================
     9. VOICE DICTATION (outside claude.ai)
     ====================================================================== */
  function speechNs(SR) {
    const cb = { partial: [], final: [], state: [] }; let rec = null, mr = null, reason = "", mode = "";
    const dev = {}; // language → SpeechRecognition.available() answer
    const emit = (k, e) => cb[k].forEach(f => { try { f(e); } catch (x) { console.error(x); } });
    const opts = l => ({ langs: [l], processLocally: true });
    /** Ask (again) whether on-device recognition is available for the language (cached for the next start). */
    const probe = l => { if (!canLocal(SR)) return Promise.resolve(); try { return Promise.resolve(SR.available(opts(l))).then(s => { dev[l] = String(s || ""); }, () => { dev[l] = "unavailable"; }); } catch (e) { dev[l] = "unavailable"; return Promise.resolve(); } };
    /** The mode the next start uses (see the header): "app" | "device" | "service" | "blocked" (encrypted space, nothing local) | "none". */
    function pick() {
      const app = appReady(), e2e = e2eSpace();
      if (app && lpGet("sttProvider", "") === "local") return "app";
      if (SR && dev[lang()] === "available") return "device";
      if (e2e && app) return "app";
      if (typeof SR !== "function") return app ? "app" : "none";
      return e2e && lpGet("dictServiceE2e", null) !== true ? "blocked" : "service";
    }
    /** Web Speech recognition, on this device (processLocally) or by the vendor's service. */
    function startSR(local) {
      return new Promise((resolve, reject) => {
        try {
          reason = ""; rec = new SR(); rec.lang = lang(); rec.interimResults = true; rec.continuous = true;
          if (local) rec.processLocally = true;
          rec.onstart = () => { emit("state", { state: "listening", mode }); resolve(); };
          rec.onresult = e => { let interim = ""; for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; const txt = (r[0] && r[0].transcript || "").trim(); if (!txt) continue; if (r.isFinal) emit("final", { text: " " + txt }); else interim += (interim ? " " : "") + txt; } emit("partial", { text: interim }); };
          rec.onerror = e => { const c = e && e.error; reason = c === "not-allowed" || c === "service-not-allowed" ? "not_granted" : c === "audio-capture" ? "unavailable" : c === "no-speech" || c === "aborted" ? "" : "upstream_error"; if (reason === "not_granted" || reason === "unavailable") reject({ code: reason }); };
          rec.onend = () => { rec = null; mode = ""; emit("state", { state: "idle", reason }); };
          rec.start();
        } catch (e) { rec = null; reject({ code: "unavailable" }); }
      });
    }
    /** The in-app model: record until stop, then transcribe the recording on this device (W13C.stt). */
    function startApp() {
      reason = "";
      const md = navigator.mediaDevices;
      if (!md || typeof md.getUserMedia !== "function" || typeof MediaRecorder !== "function") return Promise.reject({ code: "unavailable" });
      return md.getUserMedia({ audio: true }).then(stream => {
        const chunks = []; mr = new MediaRecorder(stream);
        mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = () => {
          const type = (mr && mr.mimeType) || "audio/webm"; mr = null;
          try { stream.getTracks().forEach(t => t.stop()); } catch (e) { /* already stopped */ }
          emit("partial", { text: IT("dictTx", "Transcribing on this device…") });
          Promise.resolve(W13C.stt(new Blob(chunks, { type }))).then(t => { t = String(t || "").trim(); if (t) emit("final", { text: " " + t }); }, () => { reason = "upstream_error"; })
            .then(() => { mode = ""; emit("partial", { text: "" }); emit("state", { state: "idle", reason }); });
        };
        mr.start(); emit("state", { state: "listening", mode });
      }, e => { throw { code: e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? "not_granted" : "unavailable" }; });
    }
    /** An encrypted space with no local recogniser: explain, and offer to allow the vendor's service for encrypted spaces. */
    function refuse() {
      const msg = IT("dictE2e", "This space is end-to-end encrypted, so dictation stays on this device. Download the offline speech model in Settings → AI → Voice capture, or allow the browser's speech service for encrypted spaces.");
      const tgt = DICT.target;
      if (typeof toastActions === "function") toastActions(msg, [{ label: IT("dictE2eAllow", "Allow the speech service"), fn: () => { lpSet("dictServiceE2e", true); if (tgt && ACT["px-dict"]) ACT["px-dict"](null, null, { v: tgt }); } }]);
      else toast(msg);
    }
    probe(lang());
    return {
      onPartial: f => cb.partial.push(f), onFinal: f => cb.final.push(f), onState: f => cb.state.push(f),
      /** The mode of the running (or last) dictation, else the one the next start would use. */
      mode: () => mode || pick(),
      /** The words for a mode (default: mode()), "" for none. */
      label: m => { const f = LABEL[m || mode || pick()]; return f ? f() : ""; },
      probe: () => probe(lang()),
      start() {
        const l = lang(); mode = pick();
        if (dev[l] === "downloadable" && typeof SR.install === "function") { // from the click: install the language pack for next time
          try { Promise.resolve(SR.install(opts(l))).then(ok => { if (ok) { dev[l] = "available"; toast(IT("dictPackOk", "Dictation can now run on this device.")); } }, () => {}); } catch (e) { /* refused */ }
          dev[l] = "downloading"; toast(IT("dictPack", "Downloading the speech language pack, so dictation can run on this device next time."));
        } else if (canLocal(SR)) probe(l);
        if (mode === "blocked") { refuse(); mode = ""; return Promise.reject({ code: "e2e_local" }); }
        if (mode === "none") { mode = ""; return Promise.reject({ code: "unavailable" }); }
        return mode === "app" ? startApp() : startSR(mode === "device");
      },
      stop() { try { if (mr && mr.state !== "inactive") mr.stop(); else if (rec) rec.stop(); } catch (e) {} return Promise.resolve(); },
    };
  }
  /** Set up dictation once (not inside claude.ai; not without SpeechRecognition unless the in-app model is ready): DICT.ns
   *  gets start / stop, interim results and the mode it uses (mode(), label()). */
  function setupSpeech() {
    if (typeof DICT === "undefined" || DICT.ns || (window.claude && typeof window.claude.use === "function")) return;
    const SR = SR0(); if (typeof SR !== "function" && !appReady()) return;
    const ns = speechNs(typeof SR === "function" ? SR : null); DICT.ns = ns; W.dict = "webspeech";
    ns.onPartial(e => { DICT.partial = e.text || ""; pxDictLive(); });
    ns.onFinal(e => { DICT.partial = ""; pxDictAppend(e.text || ""); pxDictLive(); });
    ns.onState(e => {
      DICT.state = e.state;
      if (e.state === "idle") {
        if (e.reason === "not_granted" || e.reason === "unavailable") DICT.hidden = true;
        else if (e.reason === "upstream_error") toast(IT("dictFail", "Dictation stopped: the microphone or speech service failed."));
        const tgt = DICT.target; DICT.target = null; DICT.partial = ""; pxDictLive();
        if (tgt === "qa" && S.settings.dictSmart && e.reason !== "not_granted") { const inp = $("#qa"); if (inp && inp.value.trim() && typeof submitQuickAdd === "function") submitQuickAdd(); }
      }
      pxDictButtons();
    });
    if (typeof pxDictInject === "function") pxDictInject(); pxDictButtons();
  }
  try { setupSpeech(); } catch (e) { console.error(e); }
  AFTER.push(() => { if (W.dict && typeof pxDictInject === "function") pxDictInject(); });
})();
