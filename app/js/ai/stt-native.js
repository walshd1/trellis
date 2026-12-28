/* Wave H (offline speech engine): the phone's own on-device recogniser as an engine of window.TrellisSttEngines (the list
 * js/ai/stt-offline.js offers in Settings → AI → Voice capture). Loaded by stt-offline.js only inside the Android / iOS app
 * (Capacitor native), so never at start-up and never while Features → AI is off.
 * Native side: the TrellisSpeech Capacitor plugin in mobile/native (Android TrellisSpeechPlugin.java: SpeechRecognizer from
 * createOnDeviceSpeechRecognizer with EXTRA_PREFER_OFFLINE, audio fed through EXTRA_AUDIO_SOURCE, Android 13+; iOS
 * TrellisSpeechPlugin.swift: SFSpeechRecognizer with requiresOnDeviceRecognition on an SFSpeechURLRecognitionRequest).
 * Both only report available when recognition is guaranteed on the device, so the audio never leaves it.
 *   available({lang}) → {available, onDevice, reason?}    transcribe({audio: base64 16-bit PCM, sampleRate, lang}) → {text}
 *   cancel() → {}
 * Global TrellisSttNative = {engine, probe(), state}; in Node module.exports = {pcm16Base64, create} for test/speech-offline.test.js
 * (a stub plugin). Strings w13c.*. */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  /** Float32 samples (−1…1) → 16-bit little-endian PCM as base64 (what the plugins read). */
  function pcm16Base64(f32) {
    const n = f32.length; const bytes = new Uint8Array(n * 2); const dv = new DataView(bytes.buffer);
    for (let i = 0; i < n; i++) { const v = Math.max(-1, Math.min(1, f32[i] || 0)); dv.setInt16(i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
    let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return (globalThis.btoa instanceof Function ? globalThis.btoa(s) : Buffer.from(s, "binary").toString("base64"));
  }
  /** The engine for host H (window, or a stub in tests), registered in H.TrellisSttEngines.
   *  deps: {plugin() → the TrellisSpeech plugin or null, pcmOf(blob) → Float32Array 16 kHz, label() → text, cancelled() → Error}.
   *  → {engine, probe() → Promise<state>, state: {ok, reason}} */
  function create(H, deps) {
    const state = { ok: false, reason: "" };
    /** Ask the plugin whether on-device recognition can run (once per load; available() reads the answer). */
    async function probe() {
      const P = deps.plugin();
      if (!P || !(P.available instanceof Function)) { state.ok = false; state.reason = "no plugin"; return state; }
      try { const r = (await P.available({})) || {}; state.ok = !!(r.available && r.onDevice); state.reason = String(r.reason || ""); }
      catch (e) { state.ok = false; state.reason = String((e && e.message) || e); }
      return state;
    }
    const engine = {
      id: "device", available: () => state.ok, onDevice: true,
      /** Transcribe a recording on the phone: decoded to 16 kHz mono here, handed to the plugin as 16-bit PCM. */
      async transcribe(blob, o = {}) {
        const P = deps.plugin(); if (!P || !state.ok) throw new Error("on-device speech recognition isn't available");
        if (o.signal && o.signal.aborted) throw deps.cancelled();
        const audio = pcm16Base64(await deps.pcmOf(blob));
        if (o.signal && o.signal.aborted) throw deps.cancelled();
        let stop = null;
        const gone = new Promise((res, rej) => { if (o.signal) { stop = () => { Promise.resolve(P.cancel && P.cancel()).catch(() => {}); rej(deps.cancelled()); }; o.signal.addEventListener("abort", stop, { once: true }); } });
        try {
          const r = await Promise.race([P.transcribe({ audio, sampleRate: 16000, lang: String(o.lang || "") }), gone]);
          if (o.onProgress) o.onProgress(1);
          return String((r && r.text) || "").trim();
        } finally { if (stop && o.signal) o.signal.removeEventListener("abort", stop); }
      },
    };
    // a plain label string for stt-offline.js's picker (String(e.label)), refreshed from deps.label
    Object.defineProperty(engine, "label", { get: () => deps.label(), enumerable: true });
    const list = Array.isArray(H.TrellisSttEngines) ? H.TrellisSttEngines : (H.TrellisSttEngines = []);
    if (!list.some(e => e && e.id === engine.id)) list.push(engine);
    return { engine, probe, state };
  }
  if (W.document) {
    /** The TrellisSpeech plugin when the app has it (Capacitor registers plugins under Capacitor.Plugins), else null. */
    const plugin = () => { const C = W.Capacitor; const P = C && C.Plugins && C.Plugins.TrellisSpeech; return P && (!C.isPluginAvailable || C.isPluginAvailable("TrellisSpeech")) ? P : null; };
    W.TrellisSttNative = create(W, {
      plugin,
      pcmOf: async blob => (await W13CM.sttLoad()).pcmOf(blob), // js/ai/stt-local.js's decoder
      label: () => LX("w13c.sttDevice", "This phone's own recogniser (on-device)"),
      cancelled: () => Object.assign(new Error(LX("w13c.sttCancelled", "Transcription cancelled.")), { name: "AbortError" }),
    });
  }
  try { module.exports = { pcm16Base64, create }; } catch (e) { /* browser */ }
})();
