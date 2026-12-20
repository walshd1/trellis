/* Fixture for app/test/html-tag.smoke.js (HT-65): js/ai/ramble.js exactly as it was before its markup moved to the html tag
 * (hand-escaped template literals); the test runs it in the same page after the current file and requires the same markup.
 * Never loaded by the app. The original header follows. */
/* Ramble (W9A; prefix w9a, strings w9a.rb*): speak several tasks at once outside claude.ai; the recording is transcribed by the
 * AI provider's speech model and split by the model into tasks (with project, dates and tags) to check before they go to the
 * Inbox. Needs an AI provider with speech to text and a microphone (rambleOK). Loads lazily, in the "ai" Lazy group
 * (js/settings/ai-switch.js).
 * Registers: ACT w9a-ramble, w9a-rb-start / -stop / -cancel / -reset / -extract / -add; AFTER (the Ramble button).
 * Tests: test/wave9-ai.smoke.js, test/wave10-ai.smoke.js. */
"use strict";
(() => {
  if (!W9A.test) return;
  const IT = LXP("w9a.");
  const W = window;
  const T = W9A.test;

  /* ======================================================================
     RAMBLE: LIVE VOICE → TRANSCRIPT → SEVERAL TASKS (outside claude.ai)
     ====================================================================== */
  const RB = { state: "idle", rec: null, stream: null, chunks: [], started: 0, tick: null, transcript: "", items: null, error: "" };
  T.RB = RB;
  /** Whether Ramble can run here: an AI provider with speech to text, a microphone and MediaRecorder. */
  const rambleOK = () => { const A = W.AFA; if (!A || !A.status) return false; const st = A.status(); return !!(st.ok && st.stt && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof W.MediaRecorder === "function"); };
  const MAX_SEC = 600;
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  /** The Ramble dialog for its state: recording timer, transcript to edit, the extracted tasks with boxes, errors. */
  function rambleHTML() {
    const el = Math.floor((Date.now() - RB.started) / 1000);
    let h = `<h2>${esc(IT("rbTitle", "Ramble"))}</h2><p class="sub">${esc(IT("rbSub", "Talk through everything on your mind. AI turns it into separate tasks for you to check before they go to the Inbox."))}</p>`;
    if (RB.error) h += `<p class="afa-err" role="alert">${esc(RB.error)}</p>`;
    if (RB.state === "idle") h += `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("rbClose", "Close"))}</button><button type="button" class="btn primary" data-act="w9a-rb-start">${esc(IT("rbStart", "Start recording"))}</button></div>`;
    else if (RB.state === "recording") h += `<p class="w9a-rb-live" role="status"><span class="w9a-rb-dot"></span>${esc(IT("rbRec", "Recording… {time}", { time: mmss(el) }))}</p><div class="row-btns"><button type="button" class="btn" data-act="w9a-rb-cancel">${esc(IT("rbCancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w9a-rb-stop">${esc(IT("rbStop", "Stop and transcribe"))}</button></div>`;
    else if (RB.state === "transcribing" || RB.state === "extracting") h += `<p class="muted" role="status">${esc(RB.state === "transcribing" ? IT("rbTx", "Transcribing…") : IT("rbEx", "Finding tasks…"))}</p>${RB.state === "transcribing" ? `<div data-w13c-tx></div>` : ""}`; // offline transcription fills in progress + Cancel (js/ai/stt-offline.js)
    else if (RB.state === "review") {
      h += `<label class="lbl">${esc(IT("rbTranscript", "What you said (you can edit it)"))}<textarea class="ctl w9a-rb-tx" id="w9aRbTx" rows="4">${esc(RB.transcript)}</textarea></label>`;
      if (RB.items) h += RB.items.length ? `<div class="lbl">${esc(IT("rbFound", "{count, plural, one {# task found} other {# tasks found}}", { count: RB.items.length }))}</div><div class="stack w9a-rb-items">${RB.items.map((x, i) => `<label class="switch"><input type="checkbox" checked data-w9a-rb="${i}"><span>${esc(x.title)}${x.due ? ` <span class="chip">${esc(fmtDate(x.due))}</span>` : ""}${x.projectId && S.projects[x.projectId] ? ` <span class="chip">${esc(S.projects[x.projectId].name)}</span>` : ""}</span></label>`).join("")}</div>` : `<p class="muted">${esc(IT("rbNone", "No tasks found in what you said."))}</p>`;
      h += `<div class="row-btns"><button type="button" class="btn" data-act="w9a-rb-reset">${esc(IT("rbAgain", "Record again"))}</button><button type="button" class="btn ${RB.items ? "" : "primary"}" data-act="w9a-rb-extract">${esc(RB.items ? IT("rbRefind", "Find tasks again") : IT("rbFind", "Find tasks"))}</button>${RB.items && RB.items.length ? `<button type="button" class="btn primary" data-act="w9a-rb-add">${esc(IT("rbAdd", "Add to Inbox"))}</button>` : ""}</div>`;
    }
    return h;
  }
  /** Redraw the Ramble dialog in place (keeping the edited transcript), or open it. */
  function rbRender() {
    const mw = $("#modalWrap"); const m = mw && !mw.hidden && $(".modal.w9a-rb", mw);
    if (m) { const ta = $("#w9aRbTx"); if (ta) RB.transcript = ta.value; m.innerHTML = rambleHTML(); return; }
    if (typeof openModal === "function") { openModal(rambleHTML()); const mm = $("#modalWrap .modal"); if (mm) mm.classList.add("w9a-rb"); }
  }
  const rbStopTracks = () => { try { (RB.stream && RB.stream.getTracks() || []).forEach(x => x.stop()); } catch (e) {} RB.stream = null; clearInterval(RB.tick); RB.tick = null; };
  function openRamble() { RB.state = "idle"; RB.transcript = ""; RB.items = null; RB.error = ""; rbRender(); }
  /** Start recording (asks for the microphone; stops by itself after MAX_SEC). */
  async function rbStart() {
    RB.error = "";
    try {
      RB.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(RB.stream); RB.rec = rec; RB.chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) RB.chunks.push(e.data); };
      rec.onstop = () => { if (RB.state === "cancelled") return; rbAfterStop(); };
      rec.start(1000); RB.state = "recording"; RB.started = Date.now();
      RB.tick = setInterval(() => { if (RB.state !== "recording") return; const p = $(".w9a-rb-live"); if (p) p.lastChild.textContent = IT("rbRec", "Recording… {time}", { time: mmss(Math.floor((Date.now() - RB.started) / 1000)) }); if (Date.now() - RB.started > MAX_SEC * 1000) rbStop(); }, 500);
    } catch (e) { rbStopTracks(); RB.state = "idle"; RB.error = e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? IT("rbDenied", "Microphone access was blocked. Allow it in the browser's site settings and try again.") : IT("rbNoMic", "Couldn't start the microphone on this device."); }
    rbRender();
  }
  /** Stop recording and move on to transcribing. */
  function rbStop() { if (!RB.rec || RB.state !== "recording") return; RB.state = "transcribing"; rbRender(); try { RB.rec.requestData && RB.rec.requestData(); } catch (e) {} try { RB.rec.stop(); } catch (e) { rbAfterStop(); } }
  /** Transcribe the recording (AFA.transcribe) into the editable transcript. */
  async function rbAfterStop() {
    const type = (RB.rec && RB.rec.mimeType) || "audio/webm"; rbStopTracks();
    const blob = new Blob(RB.chunks, { type }); RB.chunks = [];
    try {
      const text = await W.AFA.transcribe(blob, "ramble." + (/ogg/.test(type) ? "ogg" : /mp4|m4a|aac/.test(type) ? "m4a" : "webm"));
      RB.transcript = String(text || "").trim();
      if (!RB.transcript) { RB.state = "idle"; RB.error = IT("rbEmpty", "Nothing was heard. Try again a little closer to the microphone."); rbRender(); return; }
      RB.state = "review"; rbRender(); await rbExtract();
    } catch (e) { RB.state = "idle"; RB.error = (e && e.message) || IT("copErr", "No suggestions this time."); rbRender(); }
  }
  /** Ask the model to split the transcript into tasks (title, project, dates, tags) and show them to check. */
  async function rbExtract() {
    const ta = $("#w9aRbTx"); if (ta) RB.transcript = ta.value; const tx = RB.transcript.trim(); if (!tx) return;
    RB.state = "extracting"; RB.error = ""; rbRender();
    const projs = Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived" && p.status !== "completed");
    try {
      const r = await W.AFA.askJSON(`Someone spoke freely about things they need to do. Split what they said into separate, concrete tasks. Each title starts with a verb, is under 90 characters and is in the language they spoke. Add a due date only when they gave one (YYYY-MM-DD; today is ${today()}, a ${new Date().toLocaleDateString("en-US", { weekday: "long" })}). Put a task in a project only when it clearly belongs to one of these existing projects (exact name, otherwise null): ${projs.map(p => p.name).join("; ") || "none"}. Reply with only a JSON array of {"title": string, "due": string|null, "project": string|null}. Reply [] when there are no tasks.\n\nWhat they said:\n"""\n${tx.slice(0, 12000)}\n"""`);
      const arr = Array.isArray(r) ? r : (r && (r.tasks || r.items)) || [];
      RB.items = arr.map(x => (typeof x === "string" ? { title: x } : x)).filter(x => x && typeof x.title === "string" && x.title.trim()).slice(0, 30).map(x => {
        const p = x.project && projs.find(q => q.name.toLowerCase() === String(x.project).toLowerCase());
        return { title: x.title.trim().slice(0, 200), due: /^\d{4}-\d{2}-\d{2}$/.test(x.due || "") ? x.due : null, projectId: p ? p.id : null };
      });
    } catch (e) { RB.error = (e && e.message) || IT("copErr", "No suggestions this time."); }
    RB.state = "review"; rbRender();
  }
  /** Add the checked tasks to the Inbox (a spoken day becomes the planned date) and close the dialog. */
  function rbAdd() {
    const picks = [...document.querySelectorAll("[data-w9a-rb]:checked")].map(x => RB.items[+x.dataset.w9aRb]).filter(Boolean); if (!picks.length) return;
    /* w10d (FULL-TODOIST #148): a spoken day is the task's date — planned in Todoist style (a plain date there means "do it that day"), due otherwise */
    const dk = plainDateField();
    const made = picks.map(x => createTask(Object.assign({ title: x.title, status: "inbox" }, x.due ? { [dk]: x.due } : {}, x.projectId ? { projectId: x.projectId } : {}), { implicitStatus: true }));
    RB.state = "idle"; RB.items = null; RB.transcript = ""; closeModal();
    toast(IT("rbMade", "{count, plural, one {Added # task to the Inbox} other {Added # tasks to the Inbox}}", { count: made.length }));
    if (typeof scheduleRender === "function") scheduleRender();
    return made;
  }
  ACT["w9a-ramble"] = () => { if (!rambleOK()) { toast(IT("rbOff", "Ramble needs an OpenAI-compatible AI provider with speech to text (Settings → AI) and a microphone.")); return; } openRamble(); };
  ACT["w9a-rb-start"] = () => rbStart();
  ACT["w9a-rb-stop"] = () => rbStop();
  ACT["w9a-rb-cancel"] = () => { RB.state = "cancelled"; try { RB.rec && RB.rec.stop(); } catch (e) {} rbStopTracks(); RB.state = "idle"; RB.chunks = []; rbRender(); };
  ACT["w9a-rb-reset"] = () => { RB.state = "idle"; RB.items = null; RB.transcript = ""; RB.error = ""; rbRender(); };
  ACT["w9a-rb-extract"] = () => rbExtract();
  ACT["w9a-rb-add"] = () => rbAdd();
  actLayers("w9a-rb-add");
  /* the quick-add bar gets a Ramble button when it can work */
  function rambleInject() {
    const f = $("#qaForm"); if (!f) return; const b = $("#w9aRambleBtn", f); const ok = rambleOK();
    if (!ok) { if (b) b.remove(); return; } if (b) return;
    const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div");
    tmp.innerHTML = `<button type="button" class="icon-btn w9a-rb-btn" id="w9aRambleBtn" data-act="w9a-ramble" aria-label="${esc(IT("rbBtn", "Ramble: speak several tasks"))}" title="${esc(IT("rbBtn", "Ramble: speak several tasks"))}">${typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : ic("spark")}<span class="w9a-rb-plus">+</span></button>`;
    f.insertBefore(tmp.firstChild, help || null);
  }

  AFTER.push(() => { try { rambleInject(); } catch (e) { console.error(e); } }); // the mentions check that shared this entry: js/notes/mentions.js
  Object.assign(W9A, { openRamble, rbAdd, rambleInject }); // rambleInject: js/settings/ai-switch.js, once the group is in

  addStyle(`
.w9a-rb-live{display:flex;align-items:center;gap:8px;font-weight:600}
.w9a-rb-dot{width:10px;height:10px;border-radius:50%;background:var(--p1);animation:pxPulse 1.2s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.w9a-rb-dot{animation:none}}
.w9a-rb-tx{width:100%;resize:vertical}
.w9a-rb-items{max-height:280px;overflow:auto;margin:6px 0}
.w9a-rb-btn{position:relative}.w9a-rb-plus{position:absolute;right:2px;bottom:0;font-size:10px;font-weight:700;line-height:1}
`);
})();
