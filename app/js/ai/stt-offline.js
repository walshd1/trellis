/* Offline transcription for Ramble with js/ai/stt-local.js: its Settings rows (model, source address, download, remove) and
 * actions. Loaded on first use through W13C.call and merged into W13CM; in Node it exports splitSpoken (the pure text split).
 * Pluggable engines: window.TrellisSttEngines is a list of {id, label, available() → bool, transcribe(blob, {lang}) → text}
 * that anything may push to (a native app's on-device recogniser, a test fake). When one is available, Settings offers it
 * next to the downloaded model (device setting sttEngine) and sttTranscribe uses it; the default stays the downloaded model.
 * Prefix w13c, strings w13c.*. Tests: test/w13-cal.smoke.js, test/w13-wave-e.smoke.js, test/w13-import.test.js. */
"use strict";
(() => {
  const W = (() => { try { return window; } catch (e) { return {}; } })();
  const OT = (k, fb, v) => { try { return LX("w13c." + k, fb, v); } catch (e) { return String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); } };
  const refresh = () => { if (W.refreshSettings) W.refreshSettings(); };
  const errMsg = e => String((e && e.message) || e || "error").slice(0, 200);
  let SL = null, slP = null; const ST = { job: null, msg: "" };
  /** Load js/ai/stt-local.js once (a failed load can be retried). → Promise<TrellisSttLocal> */
  const sttLoad = () => SL ? Promise.resolve(SL) : slP || (slP = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/ai/stt-local.js"; s.onload = () => ((SL = W.TrellisSttLocal || null) ? res(SL) : rej(new Error("stt"))); s.onerror = () => { slP = null; rej(new Error("stt")); }; document.head.appendChild(s); }));
  /** Where model files come from: the address in Settings, else the sync server's /v1/models, else "". */
  const sttSource = async () => { const own = String(lpGet("sttModelSource", "") || "").trim(); if (own) return own; const srv = W.W10D && W10D.server ? await W10D.server().catch(() => null) : null; return srv ? srv.base + "/v1/models" : ""; };
  /** The registered engines that can run here (window.TrellisSttEngines, see the header). */
  const engines = () => (Array.isArray(W.TrellisSttEngines) ? W.TrellisSttEngines : []).filter(e => { try { return e && e.id && e.transcribe instanceof Function && (!e.available || e.available()); } catch (x) { return false; } });
  const engineOf = () => { const id = lpGet("sttEngine", ""); return id ? engines().find(e => e.id === id) || null : null; };
  /** The engine picker (only when a registered engine is available): the downloaded model or one of them. */
  const engineHTML = () => { const list = engines(); if (!list.length) return ""; const cur = engineOf();
    return `<div class="fl-grid"><label>${esc(OT("sttEngine", "Speech engine"))}<select class="ctl" data-act-change="w13c" data-op="sttEngine"><option value="">${esc(OT("sttEngineModel", "Downloaded model (this browser)"))}</option>${list.map(e => `<option value="${esc(e.id)}" ${cur && cur.id === e.id ? "selected" : ""}>${esc(String(e.label || e.id))}</option>`).join("")}</select></label></div>`; };
  /** The offline transcription rows of Settings → AI → Voice capture ("" while stt-local.js loads). */
  function sttHTML() {
    if (engineOf()) return engineHTML() + `<p class="muted w10a-small">${esc(OT("sttEngineNote", "Recordings are transcribed on this device by the engine above; no model download is needed."))}</p>`;
    if (!SL) { sttLoad().then(refresh, () => {}); return ""; }
    const sup = SL.support(); if (!sup.ok) return `<p class="px-msg err">${esc(OT("sttNo", "Not available on this device: {reason}", { reason: sup.reason }))}</p>`;
    const model = lpGet("sttLocalModel", "tiny"); const ready = lpGet("sttLocalReady", "") === model; const j = ST.job;
    return engineHTML() + `<div class="fl-grid"><label>${esc(OT("sttModel", "Speech model"))}<select class="ctl" data-act-change="w13c" data-op="sttModel" ${j ? "disabled" : ""}>${Object.keys(SL.MODELS).map(id => `<option value="${id}" ${id === model ? "selected" : ""}>${esc(SL.MODELS[id].label)} (≈${esc(fmtSize(SL.MODELS[id].bytes))})</option>`).join("")}</select></label>
      <label>${esc(OT("sttSrc", "Model address"))}<input class="ctl" data-act-change="w13c" data-op="sttSrc" value="${esc(lpGet("sttModelSource", "") || "")}" placeholder="https://…/models" autocomplete="off" spellcheck="false"></label></div>
      <div class="fl-inline">${j ? `<progress class="io-prog" max="1000" value="${Math.round(1000 * (j.done / Math.max(1, j.total)))}"></progress><button type="button" class="btn sm" data-act="w13c" data-op="sttCancel">${esc(LX("common.cancel", "Cancel"))}</button>`
        : ready ? `<span class="chip on">${esc(OT("sttReady", "Ready offline"))}</span><button type="button" class="btn sm" data-act="w13c" data-op="sttRm">${esc(OT("sttRm", "Remove model"))}</button>`
        : `<button type="button" class="btn sm" data-act="w13c" data-op="sttDl">${esc(LX("vx.download", "Download"))}</button>`}</div>
      ${ST.msg ? `<p class="px-msg err gx-note" role="status">${esc(ST.msg)}</p>` : ""}
      <p class="muted w10a-small">${esc(OT("sttNote", "Nothing is downloaded until you press Download. Recordings are then transcribed on this device and the audio never leaves it. Without an AI provider on this computer, tasks are split with the quick-add rules."))}</p>`;
  }
  /** Download the chosen model with progress in the Settings rows; errors and success are shown there. */
  async function sttDownload() {
    const L = await sttLoad(); const model = lpGet("sttLocalModel", "tiny"); const source = await sttSource();
    if (!source) { ST.msg = OT("sttNoSrc", "Enter the address the model files are served from (or connect a Trellis Sync server)."); refresh(); return; }
    const ctl = new AbortController(); ST.job = { done: 0, total: 1, ctl }; ST.msg = ""; refresh();
    try { await L.download(model, { source, signal: ctl.signal, onProgress: (done, total) => { if (!ST.job) return; ST.job.done = done; ST.job.total = total; const pg = document.querySelector('[data-sec="w10a-voice"] progress'); if (pg) pg.value = Math.round(1000 * done / Math.max(1, total)); } }); lpSet("sttLocalReady", model); }
    catch (e) { ST.msg = ctl.signal.aborted ? "" : errMsg(e); }
    finally { ST.job = null; refresh(); scheduleRender(); }
  }
  /** Transcribe a recording on this device with the chosen model and the AI settings' audio language. → Promise<string> */
  async function sttTranscribe(blob) {
    const c = W.AFA && AFA.cfg ? AFA.cfg() : {}; const e = engineOf();
    if (e) return String((await e.transcribe(blob, { lang: c.sttLang || "" })) || "");
    const L = await sttLoad();
    return L.transcribe(blob, { model: lpGet("sttLocalModel", "tiny"), lang: c.sttLang || "" });
  }
  /** Spoken text → [{title, due}] with the quick-add rules: one task per sentence or line ("and then" splits too). */
  function splitSpoken(text) {
    return String(text || "").split(/[\n.!?;]+|,?\s+(?:and then|then)\s+/i).map(s => s.trim()).filter(Boolean).slice(0, 30).map(s => {
      let p = null; try { p = parseQuick(s); } catch (e) { p = null; }
      return { title: String((p && p.title) || s).trim().slice(0, 200), due: p && /^\d{4}-\d{2}-\d{2}/.test(p.due || "") ? p.due.slice(0, 10) : null };
    }).filter(x => x.title);
  }
  /** Ramble's "find tasks" step with offline transcription: the quick-add rules, unless the AI provider runs on this computer. */
  function rambleSplit(text) {
    let base = ""; try { base = String(AFA.cfg().baseUrl || ""); } catch (e) { base = ""; }
    let st = null; try { st = AFA.status(); } catch (e) { st = null; }
    if (st && st.ok && /^https?:\/\/(localhost|127\.|\[::1\])/i.test(base)) return null;
    return splitSpoken(text);
  }
  const ops = {
    ramble: () => Lazy.use("ai", () => { if (W.W9A && W9A.openRamble) W9A.openRamble(); }), // js/ai/ramble.js, in the "ai" Lazy group
    sttProv: el => { lpSet("sttProvider", el.value === "local" ? "local" : null); refresh(); scheduleRender(); },
    sttModel: el => { lpSet("sttLocalModel", el.value); refresh(); },
    sttEngine: el => { lpSet("sttEngine", el.value || null); refresh(); scheduleRender(); },
    sttSrc: el => { lpSet("sttModelSource", el.value.trim() || null); },
    sttDl: () => sttDownload(),
    sttCancel: () => { if (ST.job) ST.job.ctl.abort(); },
    sttRm: async () => { const L = await sttLoad(); await L.remove(lpGet("sttLocalModel", "tiny")); lpSet("sttLocalReady", null); refresh(); scheduleRender(); },
  };

  const api = { sttHTML, sttTranscribe, sttLoad, splitSpoken, rambleSplit, sttEngines: engines, ST, ...ops };
  if (W.document) globalThis.W13CM = Object.assign(globalThis.W13CM || {}, api); // the lazy w13c modules merge into W13CM
  try { module.exports = api; } catch (e) { /* browser */ }
})();
