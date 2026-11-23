/* Wave 9, builder D (prefix w9a): AI and i18n leftovers. Test ids W9A-xx (test/wave9-ai.smoke.js), cited in docs/benchmarks/FULL-*.md.
 *   1. i18n leftovers (FULL-MINDWTR 285): the repeat summary ("Every week on Wed · until …", Recur.describe) in the UI language,
 *      quick-add preview chips ("Launch (new project)", "Planned …", "Deadline …"), the Settings → Quick add example titles
 *      (ui-flows.js reads W9A.qaExample), the repeat-unit select and "· then …" (ui-detail.js), and the activity-feed field
 *      names "state"/"snooze" (ui-plane.js now registers "State"/"Snooze", which have catalogue keys).
 *   2. Copilot in the task editor (FULL-MINDWTR 258): with "Suggest while typing" on and a model available, the task panel
 *      suggests existing contexts and tags plus a time estimate for the title (after a pause in the title, or with Suggest).
 *      Nothing changes until a suggestion is clicked.
 *   3. Ramble (FULL-TODOIST 148): live voice capture outside claude.ai. MediaRecorder records the microphone, the configured
 *      OpenAI-compatible endpoint transcribes it (AFA.transcribe), the model splits the transcript into separate tasks, and
 *      the chosen ones go to the Inbox. Inside claude.ai the existing dictation capability covers voice capture.
 *   4. Mentions (FULL-APPFLOWY 132): unread state per device, a sidebar count, Mark all as read, and a notification (toast and,
 *      when allowed, a system notification) when a mention arrives that was not typed in this device's open task.
 *   AI provider settings (timeout, effort, model list, extra parameters, Gemini; FULL-MINDWTR 259) and the per-property
 *   translation language (FULL-APPFLOWY 112) are small edits in js/ai/ai-writer.js and js/projects/database.js.
 * Every model call goes through the existing provider layer (CAP.sample / AFA); tests mock it. */
"use strict";
const W9A = (() => {
  if (typeof window === "undefined") return {};
  const W = window;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w9a." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const lang = () => { try { return (typeof I18n !== "undefined" && I18n.lang) || "en"; } catch (e) { return "en"; } };
  const isEn = () => /^en/.test(lang());
  const T = {}; // test hooks

  /* ======================================================================
     1. I18N LEFTOVERS
     ====================================================================== */
  const intlLang = () => { const l = lang(); return l === "zh-Hant" ? "zh-TW" : l; };
  const wdName = (d, style) => { try { return new Intl.DateTimeFormat(intlLang(), { weekday: style }).format(new Date(2023, 0, 1 + d)); } catch (e) { return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]; } };
  const listAnd = xs => { try { return new Intl.ListFormat(intlLang(), { type: "conjunction" }).format(xs); } catch (e) { return xs.join(", "); } };
  const longDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); if (!m) return String(s); try { return new Intl.DateTimeFormat(intlLang(), { dateStyle: "long" }).format(new Date(+m[1], +m[2] - 1, +m[3])); } catch (e) { return String(s); } };
  const ord = n => IT("r.ord", "{n}.", { n });
  /** Recur.describe in the UI language (English keeps the engine's own wording, which the server shares). */
  function describeL(rule) {
    if (!rule || !rule.freq) return "";
    const k = Math.max(1, +rule.interval || 1); const freq = ["hour", "day", "week", "month", "year"].includes(rule.freq) ? rule.freq : "day";
    let s = IT("r." + freq, { hour: "{count, plural, one {Every hour} other {Every # hours}}", day: "{count, plural, one {Every day} other {Every # days}}", week: "{count, plural, one {Every week} other {Every # weeks}}", month: "{count, plural, one {Monthly} other {Every # months}}", year: "{count, plural, one {Every year} other {Every # years}}" }[freq], { count: k });
    if (freq === "week" && (rule.byDay || []).length) {
      const ds = [...new Set(rule.byDay)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      s = k === 1 && ds.join() === "1,2,3,4,5" ? IT("r.weekday", "Every weekday") : IT("r.onDays", "{rule} on {days}", { rule: s, days: ds.map(d => wdName(d, "short")).join(", ") });
    } else if (freq === "month") {
      if ((rule.byMonthDay || []).length) {
        const ds = [...new Set(rule.byMonthDay)].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
        s = IT("r.onMonthDays", "{rule} on the {days}", { rule: s, days: listAnd(ds.map(d => (d === -1 ? IT("r.lastDay", "last day") : ord(d)))) });
      } else if (rule.nthWeekday) {
        const { n, wd } = rule.nthWeekday;
        s = IT("r.onNth", "{rule} on the {nth} {weekday}", { rule: s, nth: n === -1 ? IT("r.last", "last") : ord(n), weekday: wdName(wd, "long") });
      } else if (rule.lastWeekdayOfMonth) s = IT("r.onLastWd", "{rule} on the last weekday", { rule: s });
      else if (rule.anchorDay) s = IT("r.onMonthDays", "{rule} on the {days}", { rule: s, days: rule.anchorDay >= 31 ? IT("r.lastDay", "last day") : ord(rule.anchorDay) });
    }
    if (rule.strategy === "fluid") s = IT("r.fluid", "{rule} after completion", { rule: s });
    if (rule.strategy === "defer") s += " · " + IT("r.defer", "defer from completion");
    const e = rule.ends;
    if (e && e.type === "on" && e.date) s += " · " + IT("r.until", "until {date}", { date: longDate(e.date) });
    if (e && e.type === "after") s += " · " + IT("r.times", "{count, plural, one {once} other {# times}}", { count: +e.count || 1 });
    return s;
  }
  if (typeof Recur !== "undefined" && Recur.describe && !Recur.describe._w9a) {
    const d0 = Recur.describe;
    const d1 = function (rule) { if (isEn()) return d0.apply(this, arguments); try { return describeL(rule); } catch (e) { return d0.apply(this, arguments); } };
    d1._w9a = true; d1.english = d0; Recur.describe = d1;
  }
  /** The repeat-unit option label (ui-detail.js recurEditor): "week" / "weeks" in the UI language. */
  const unitLabel = (u, n) => IT("u." + u, { hour: "{count, plural, one {hour} other {hours}}", day: "{count, plural, one {day} other {days}}", week: "{count, plural, one {week} other {weeks}}", month: "{count, plural, one {month} other {months}}", year: "{count, plural, one {year} other {years}}" }[u] || u, { count: Math.max(1, +n || 1) });
  /** " · occurrence 3 · then Nov 20, Nov 27" after the repeat summary (ui-detail.js). */
  const recurTail = (occN, dates) => (occN ? " · " + IT("r.occurrence", "occurrence {n}", { n: occN }) : "") + (dates && dates.length ? " · " + IT("r.then", "then {dates}", { dates: dates.join(", ") }) : "");

  /* Quick-add preview chips: labels built in parse.js (vendored, English) get the UI language here. */
  const CHIP_PREFIX = [["due", /^Deadline (.+)$/, "chipDeadline", "Deadline {when}"], ["planned", /^Planned (.+)$/, "chipPlanned", "Planned {when}"], ["start", /^Start (.+)$/, "chipStart", "Start {when}"], ["review", /^Review (.+)$/, "chipReview", "Review {when}"], ["person", /^Waiting for (.+)$/, "chipWaiting", "Waiting for {when}"]];
  function chipLabel(ch) {
    const l = String(ch.label || "");
    if (ch.kind === "project") { const m = /^(.*) \(new project\)$/.exec(l); if (m) return IT("chipNewProj", "{name} (new project)", { name: m[1] }); }
    if (isEn()) return l;
    for (const [kind, re, key, fb] of CHIP_PREFIX) if (ch.kind === kind) { const m = re.exec(l); if (m) return IT(key, fb, { when: m[1] }); }
    return l;
  }
  if (typeof previewChips === "function" && !previewChips._w9a) {
    const pc0 = previewChips;
    previewChips = function (p) { // eslint-disable-line no-global-assign
      if (!p || !p.chips) return pc0.apply(this, arguments);
      return pc0.call(this, Object.assign({}, p, { chips: p.chips.map(ch => Object.assign({}, ch, { label: chipLabel(ch) })) }));
    };
    previewChips._w9a = true;
  }
  /** Settings → Quick add example line with a localised title and project name (the tokens stay as typed). */
  const qaExample = s => String(s || "").replace(/Launch/, () => IT("qaExProject", "Launch").replace(/\s+/g, "_")).replace(/^Call Ana/, () => IT("qaExTitle", "Call Ana"));

  /* ======================================================================
     2. COPILOT IN THE TASK EDITOR
     ====================================================================== */
  const COP = { id: null, sugg: null, busy: false, timer: null, seq: 0, err: "" };
  const copOn = () => !!(S.settings.aiSuggest && typeof CAP !== "undefined" && CAP.sample);
  async function copSuggest(id) {
    const t = S.tasks[id]; if (!t || !copOn()) return;
    const ctxs = allContexts(), tags = allTags(); const seq = ++COP.seq;
    COP.id = id; COP.busy = true; COP.err = ""; COP.sugg = null; copPaint();
    const prompt = `You suggest metadata for a task in a Getting Things Done app. Pick contexts and tags ONLY from the lists below (at most 2 of each; use [] when nothing clearly fits) and estimate the minutes it takes (5, 10, 15, 30, 60, 120, 180 or 240; null if unclear). Reply with only JSON: {"contexts": [], "tags": [], "estimateMinutes": null}.
Task: ${t.title.slice(0, 300)}${t.notes ? "\nNotes: " + t.notes.slice(0, 500) : ""}
Contexts: ${ctxs.join(", ") || "none"}
Tags: ${tags.join(", ") || "none"}`;
    T.lastCopPrompt = prompt;
    try {
      const r = await CAP.sample.json(prompt, { modelTier: "quick" });
      if (seq !== COP.seq) return;
      const cur = S.tasks[id] || t; const okC = new Set(ctxs), okT = new Set(tags);
      const haveC = new Set((cur.contexts || []).map(x => x.toLowerCase())), haveT = new Set((cur.tags || []).map(x => x.toLowerCase()));
      const pick = (arr, ok, have, strip) => (Array.isArray(arr) ? arr : []).map(x => String(x).replace(strip, "")).map(x => [...ok].find(o => o.toLowerCase() === x.toLowerCase())).filter(x => x && !have.has(x.toLowerCase())).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
      let est = Number(r && r.estimateMinutes); est = isFinite(est) && est > 0 && !cur.estimate ? ESTIMATES.filter(m => m !== 300).reduce((a, b) => (Math.abs(b - est) < Math.abs(a - est) ? b : a), 5) : null;
      COP.sugg = { contexts: pick(r && r.contexts, okC, haveC, /^@/), tags: pick(r && r.tags, okT, haveT, /^[#+*]/), estimate: est };
    } catch (e) { if (seq === COP.seq) COP.err = e && e.code === "rate_limited" ? IT("copRate", "Too many suggestions right now. Try again in a minute.") : IT("copErr", "No suggestions this time."); }
    if (seq === COP.seq) { COP.busy = false; copPaint(); }
  }
  function copHTML(t) {
    const s = COP.id === t.id ? COP.sugg : null;
    const chips = [];
    if (s) { s.contexts.forEach(v => chips.push(["context", v, "@" + v])); s.tags.forEach(v => chips.push(["tag", v, "#" + v])); if (s.estimate) chips.push(["estimate", s.estimate, "~" + fmtEst(s.estimate)]); }
    const busy = COP.id === t.id && COP.busy; const err = COP.id === t.id && COP.err;
    return `<span class="lbl">${ic("spark", "i mini")}${esc(IT("copTitle", "Suggestions"))}</span>${chips.map(([k, v, l]) => `<button type="button" class="chip btnchip w9a-sugg" data-act="w9a-cop" data-k="${k}" data-v="${esc(String(v))}" title="${esc(IT("copAdd", "Add {what}", { what: l }))}">${esc(l)}</button>`).join("")}${busy ? `<span class="muted w9a-small">${esc(IT("copBusy", "Thinking…"))}</span>` : err ? `<span class="muted w9a-small">${esc(err)}</span>` : s && !chips.length ? `<span class="muted w9a-small">${esc(IT("copNone", "Nothing to add"))}</span>` : ""}${busy ? "" : `<button type="button" class="btn sm w9a-cop-go" data-act="w9a-cop-go">${esc(s ? IT("copAgain", "Suggest again") : IT("copGo", "Suggest contexts, tags and time"))}</button>`}`;
  }
  function copPaint() {
    const dr = $1("#drawer"); const t = S.openId && S.tasks[S.openId];
    let box = dr && $1("#w9aCop", dr);
    if (!t || !copOn() || t.completedAt || t.deletedAt || t.status === "archived" || t.status === "reference") { if (box) box.remove(); return; }
    const anchor = dr && $1(".d-title", dr); if (!anchor) return;
    if (!box) { box = document.createElement("div"); box.id = "w9aCop"; box.className = "w9a-cop"; box.setAttribute("aria-live", "polite"); anchor.insertAdjacentElement("afterend", box); }
    box.innerHTML = copHTML(t);
  }
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { const r = rd0.apply(this, arguments); try { if (COP.id && COP.id !== S.openId) { COP.id = null; COP.sugg = null; COP.seq++; } copPaint(); } catch (e) { console.error(e); } return r; }; // eslint-disable-line no-global-assign
  }
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "d-title" || !copOn()) return;
    const id = S.openId; clearTimeout(COP.timer);
    if (String(e.target.value || "").trim().split(/\s+/).length < 2) return;
    COP.timer = setTimeout(() => { if (S.openId === id) copSuggest(id); }, 1200);
  });
  ACT["w9a-cop-go"] = () => { if (S.openId) copSuggest(S.openId); };
  ACT["w9a-cop"] = (el, e, c) => {
    const t = S.tasks[S.openId]; if (!t || !COP.sugg) return; const k = el.dataset.k, v = el.dataset.v;
    if (k === "context") { updateTask(t.id, { contexts: [...new Set([...(t.contexts || []), v])] }); COP.sugg.contexts = COP.sugg.contexts.filter(x => x !== v); }
    else if (k === "tag") { updateTask(t.id, { tags: [...new Set([...(t.tags || []), v])] }); COP.sugg.tags = COP.sugg.tags.filter(x => x !== v); }
    else if (k === "estimate") { updateTask(t.id, { estimate: +v }); COP.sugg.estimate = null; }
    if (typeof renderDrawer === "function") renderDrawer();
  };

  /* ======================================================================
     3. RAMBLE: LIVE VOICE → TRANSCRIPT → SEVERAL TASKS (outside claude.ai)
     ====================================================================== */
  const RB = { state: "idle", rec: null, stream: null, chunks: [], started: 0, tick: null, transcript: "", items: null, error: "" };
  T.RB = RB;
  const rambleOK = () => { const A = W.AFA; if (!A || !A.status) return false; const st = A.status(); return !!(st.ok && st.stt && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof W.MediaRecorder === "function"); };
  const MAX_SEC = 600;
  const mmss = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function rambleHTML() {
    const el = Math.floor((Date.now() - RB.started) / 1000);
    let h = `<h2>${esc(IT("rbTitle", "Ramble"))}</h2><p class="sub">${esc(IT("rbSub", "Talk through everything on your mind. AI turns it into separate tasks for you to check before they go to the Inbox."))}</p>`;
    if (RB.error) h += `<p class="afa-err" role="alert">${esc(RB.error)}</p>`;
    if (RB.state === "idle") h += `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("rbClose", "Close"))}</button><button type="button" class="btn primary" data-act="w9a-rb-start">${esc(IT("rbStart", "Start recording"))}</button></div>`;
    else if (RB.state === "recording") h += `<p class="w9a-rb-live" role="status"><span class="w9a-rb-dot"></span>${esc(IT("rbRec", "Recording… {time}", { time: mmss(el) }))}</p><div class="row-btns"><button type="button" class="btn" data-act="w9a-rb-cancel">${esc(IT("rbCancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w9a-rb-stop">${esc(IT("rbStop", "Stop and transcribe"))}</button></div>`;
    else if (RB.state === "transcribing" || RB.state === "extracting") h += `<p class="muted" role="status">${esc(RB.state === "transcribing" ? IT("rbTx", "Transcribing…") : IT("rbEx", "Finding tasks…"))}</p>`;
    else if (RB.state === "review") {
      h += `<label class="lbl">${esc(IT("rbTranscript", "What you said (you can edit it)"))}<textarea class="ctl w9a-rb-tx" id="w9aRbTx" rows="4">${esc(RB.transcript)}</textarea></label>`;
      if (RB.items) h += RB.items.length ? `<div class="lbl">${esc(IT("rbFound", "{count, plural, one {# task found} other {# tasks found}}", { count: RB.items.length }))}</div><div class="stack w9a-rb-items">${RB.items.map((x, i) => `<label class="switch"><input type="checkbox" checked data-w9a-rb="${i}"><span>${esc(x.title)}${x.due ? ` <span class="chip">${esc(fmtDate(x.due))}</span>` : ""}${x.projectId && S.projects[x.projectId] ? ` <span class="chip">${esc(S.projects[x.projectId].name)}</span>` : ""}</span></label>`).join("")}</div>` : `<p class="muted">${esc(IT("rbNone", "No tasks found in what you said."))}</p>`;
      h += `<div class="row-btns"><button type="button" class="btn" data-act="w9a-rb-reset">${esc(IT("rbAgain", "Record again"))}</button><button type="button" class="btn ${RB.items ? "" : "primary"}" data-act="w9a-rb-extract">${esc(RB.items ? IT("rbRefind", "Find tasks again") : IT("rbFind", "Find tasks"))}</button>${RB.items && RB.items.length ? `<button type="button" class="btn primary" data-act="w9a-rb-add">${esc(IT("rbAdd", "Add to Inbox"))}</button>` : ""}</div>`;
    }
    return h;
  }
  function rbRender() {
    const mw = $1("#modalWrap"); const m = mw && !mw.hidden && $1(".modal.w9a-rb", mw);
    if (m) { const ta = $1("#w9aRbTx"); if (ta) RB.transcript = ta.value; m.innerHTML = rambleHTML(); return; }
    if (typeof openModal === "function") { openModal(rambleHTML()); const mm = $1("#modalWrap .modal"); if (mm) mm.classList.add("w9a-rb"); }
  }
  const rbStopTracks = () => { try { (RB.stream && RB.stream.getTracks() || []).forEach(x => x.stop()); } catch (e) {} RB.stream = null; clearInterval(RB.tick); RB.tick = null; };
  function openRamble() { RB.state = "idle"; RB.transcript = ""; RB.items = null; RB.error = ""; rbRender(); }
  async function rbStart() {
    RB.error = "";
    try {
      RB.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(RB.stream); RB.rec = rec; RB.chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) RB.chunks.push(e.data); };
      rec.onstop = () => { if (RB.state === "cancelled") return; rbAfterStop(); };
      rec.start(1000); RB.state = "recording"; RB.started = Date.now();
      RB.tick = setInterval(() => { if (RB.state !== "recording") return; const p = $1(".w9a-rb-live"); if (p) p.lastChild.textContent = IT("rbRec", "Recording… {time}", { time: mmss(Math.floor((Date.now() - RB.started) / 1000)) }); if (Date.now() - RB.started > MAX_SEC * 1000) rbStop(); }, 500);
    } catch (e) { rbStopTracks(); RB.state = "idle"; RB.error = e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? IT("rbDenied", "Microphone access was blocked. Allow it in the browser's site settings and try again.") : IT("rbNoMic", "Couldn't start the microphone on this device."); }
    rbRender();
  }
  function rbStop() { if (!RB.rec || RB.state !== "recording") return; RB.state = "transcribing"; rbRender(); try { RB.rec.requestData && RB.rec.requestData(); } catch (e) {} try { RB.rec.stop(); } catch (e) { rbAfterStop(); } }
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
  async function rbExtract() {
    const ta = $1("#w9aRbTx"); if (ta) RB.transcript = ta.value; const tx = RB.transcript.trim(); if (!tx) return;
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
  function rbAdd() {
    const picks = [...document.querySelectorAll("[data-w9a-rb]:checked")].map(x => RB.items[+x.dataset.w9aRb]).filter(Boolean); if (!picks.length) return;
    /* w10d (FULL-TODOIST #148): a spoken day is the task's date — planned in Todoist style (a plain date there means "do it that day"), due otherwise */
    const dk = (S.settings.quickAddMode || "mindwtr") === "todoist" ? "planned" : "due";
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
  /* the quick-add bar gets a Ramble button when it can work */
  function rambleInject() {
    const f = $1("#qaForm"); if (!f) return; const b = $1("#w9aRambleBtn", f); const ok = rambleOK();
    if (!ok) { if (b) b.remove(); return; } if (b) return;
    const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div");
    tmp.innerHTML = `<button type="button" class="icon-btn w9a-rb-btn" id="w9aRambleBtn" data-act="w9a-ramble" aria-label="${esc(IT("rbBtn", "Ramble: speak several tasks"))}" title="${esc(IT("rbBtn", "Ramble: speak several tasks"))}">${typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : ic("spark")}<span class="w9a-rb-plus">+</span></button>`;
    f.insertBefore(tmp.firstChild, help || null);
  }

  /* ======================================================================
     4. MENTIONS: UNREAD STATE AND NOTIFICATIONS (per device)
     ====================================================================== */
  const MEN_KEY = "w9a-men-v1";
  const menLoad = () => { try { const v = JSON.parse(localStorage.getItem(MEN_KEY) || "null"); return v && v.v === 1 ? v : null; } catch (e) { return null; } };
  const menSave = st => { try { localStorage.setItem(MEN_KEY, JSON.stringify(st)); } catch (e) {} MEN.mem = st; };
  const MEN = { mem: null, at: 0 };
  const menState = () => MEN.mem || menLoad() || null;
  T.resetMentions = () => { MEN.mem = null; try { localStorage.removeItem(MEN_KEY); } catch (e) {} };
  const mKey = m => [m.task.id, m.where, m.person, m.where === "comment" ? m.at || 0 : "n"].join("|");
  const mentionsNow = () => (W.AFA && W.AFA.allMentions ? W.AFA.allMentions() : []);
  /** Compare the mentions now with the ones this device has seen; new ones typed elsewhere become unread and notify. */
  function menCheck() {
    if (!W.AFA || !W.AFA.allMentions || typeof S === "undefined" || !S.ready) return;
    const list = mentionsNow(); const keys = list.map(mKey);
    let st = menState();
    if (!st) { st = { v: 1, seen: {}, read: {} }; keys.forEach(k => { st.seen[k] = 1; st.read[k] = 1; }); menSave(st); return; }
    const fresh = []; let dirty = false;
    list.forEach((m, i) => {
      const k = keys[i]; if (st.seen[k]) return;
      st.seen[k] = 1; dirty = true;
      const local = S.openId === m.task.id && !document.hidden; // typed here, in the open task
      if (local) st.read[k] = 1; else fresh.push(m);
    });
    const live = new Set(keys); Object.keys(st.seen).forEach(k => { if (!live.has(k)) { delete st.seen[k]; delete st.read[k]; if (st.arch) delete st.arch[k]; dirty = true; } });
    if (dirty) menSave(st);
    if (fresh.length) { menNotify(fresh); sideRefresh(); }
  }
  function menNotify(fresh) {
    const m = fresh[0];
    const msg = fresh.length === 1 ? IT("menNew", "New mention: @{person} in “{title}”", { person: m.person, title: m.task.title.slice(0, 80) }) : IT("menNewN", "{count, plural, one {# new mention} other {# new mentions}}", { count: fresh.length });
    T.lastNotice = msg;
    if (typeof toast === "function") toast(msg, null);
    if (typeof sysNotify === "function" && document.hidden) try { sysNotify(IT("menTitle", "Mentions"), msg, m.task.id); } catch (e) {}
  }
  const unreadKeys = () => { const st = menState(); if (!st) return new Set(); const ar = st.arch || {}; return new Set(mentionsNow().map(mKey).filter(k => st.seen[k] && !st.read[k] && !ar[k])); };
  /* Archive (AppFlowy notificationHub.archive*, wave 12 js/wave12-ui.js): archived mentions leave the inbox for the Archived tab
     (and count as read); unarchive brings one back. Per device, like read state; entries go when the mention goes. */
  const archKeys = () => { const st = menState(); return new Set(Object.keys((st && st.arch) || {})); };
  const setArch = (keys, on) => { const st = menState() || { v: 1, seen: {}, read: {} }; st.arch = Object.assign({}, st.arch || {}); keys.forEach(k => { if (on) { st.arch[k] = 1; st.read[k] = 1; st.seen[k] = 1; } else delete st.arch[k]; }); menSave(st); sideRefresh(); };
  const sideRefresh = () => { try { if (typeof renderSide === "function") renderSide(); } catch (e) {} };
  const markRead = keys => { const st = menState(); if (!st) return; keys.forEach(k => { st.read[k] = 1; st.seen[k] = 1; }); menSave(st); sideRefresh(); };
  const navEntry = typeof NAV_EXTRA !== "undefined" && NAV_EXTRA.find(x => x.route === "mentions");
  if (navEntry) navEntry.count = () => { const n = unreadKeys().size; return n ? String(n) : ""; };
  if (typeof BODY !== "undefined" && BODY["afa-mentions"]) {
    BODY["afa-mentions"] = () => {
      const sel = S.ui.afaMen || ""; const arch = archKeys(); const every = mentionsNow(); const unread = unreadKeys();
      const archived = every.filter(m => arch.has(mKey(m))); const all = every.filter(m => !arch.has(mKey(m)));
      const list = sel === "__arch" ? archived : all.filter(m => (sel === "__unread" ? unread.has(mKey(m)) : !sel || m.person === sel));
      const A = (k, fb, v) => LX("w12u." + k, fb, v);
      const ps = [...new Set(all.map(m => m.person))];
      const L = (k, fb, v) => (typeof LX === "function" ? LX("afa." + k, fb, v) : fb);
      return `<div class="filters"><button type="button" class="chip btnchip ${sel ? "" : "on"}" data-act="afa-men" data-v="">${esc(L("menAll", "Everyone"))}</button><button type="button" class="chip btnchip ${sel === "__unread" ? "on" : ""}" data-act="afa-men" data-v="__unread">${esc(IT("menUnreadF", "Unread ({n})", { n: unread.size }))}</button>${ps.map(p => `<button type="button" class="chip btnchip ${sel === p ? "on" : ""}" data-act="afa-men" data-v="${esc(p)}">@${esc(p)}</button>`).join("")}<button type="button" class="chip btnchip ${sel === "__arch" ? "on" : ""}" data-act="afa-men" data-v="__arch">${esc(A("menArchived", "Archived ({n})", { n: archived.length }))}</button>${unread.size ? `<button type="button" class="btn sm" data-act="w9a-men-all">${esc(IT("menMarkAll", "Mark all as read"))}</button>` : ""}${sel !== "__arch" && list.length ? `<button type="button" class="btn sm" data-act="w12u-men-archall">${esc(A("menArchAll", "Archive all"))}</button>` : ""}</div>
      ${list.length ? `<div class="list afa-men-list">${list.map(m => { const k = mKey(m); const u = unread.has(k); return `<div class="row w9a-men-row ${u ? "w9a-unread" : ""}" data-act="w9a-men-open" data-id="${esc(m.task.id)}" data-k="${esc(k)}">${u ? `<span class="w9a-dot" aria-hidden="true"></span><span class="chip w9a-unread-chip">${esc(IT("menUnread", "Unread"))}</span>` : ""}<span class="chip">@${esc(m.person)}</span><span class="row-title">${esc(m.task.title)}</span><span class="muted afa-small">${esc(m.where === "comment" ? L("inComment", "in a comment") : L("inNotes", "in the notes"))} · ${esc(new Date(m.at).toLocaleDateString())}</span><button type="button" class="btn sm w9a-men-arch" data-act="${sel === "__arch" ? "w12u-men-unarch" : "w12u-men-arch"}" data-k="${esc(k)}" aria-label="${esc(sel === "__arch" ? A("menUnarchA", "Unarchive: {title}", { title: m.task.title }) : A("menArchA", "Archive: {title}", { title: m.task.title }))}">${esc(sel === "__arch" ? A("menUnarch", "Unarchive") : A("menArch", "Archive"))}</button></div>`; }).join("")}</div>` : (typeof emptyHTML === "function" ? emptyHTML("people", sel === "__arch" ? A("menNoArch", "No archived mentions") : sel === "__unread" ? IT("menNoUnread", "No unread mentions") : L("menNone", "No mentions yet"), sel === "__arch" ? A("menNoArchSub", "Archive a mention to move it here.") : L("menNoneSub", "Type @ and a name in a task's notes or comments.")) : "")}`;
    };
  }
  ACT["w12u-men-arch"] = (el, e) => { if (e) e.stopPropagation(); setArch([el.dataset.k], true); renderBody(); };
  ACT["w12u-men-unarch"] = (el, e) => { if (e) e.stopPropagation(); setArch([el.dataset.k], false); renderBody(); };
  ACT["w12u-men-archall"] = () => { const ar = archKeys(); const sel = S.ui.afaMen || ""; const un = unreadKeys(); setArch(mentionsNow().filter(m => !ar.has(mKey(m)) && (sel === "__unread" ? un.has(mKey(m)) : !sel || m.person === sel)).map(mKey), true); renderBody(); };
  ACT["w9a-men-open"] = (el) => { markRead([el.dataset.k]); openDrawer(el.dataset.id); if (typeof scheduleRender === "function") scheduleRender(); };
  ACT["w9a-men-all"] = () => { markRead([...unreadKeys()]); if (typeof headKey !== "undefined") try { headKey = null; } catch (e) {} renderBody(); if (typeof scheduleRender === "function") scheduleRender(); }; // eslint-disable-line no-global-assign

  AFTER.push(() => { try { rambleInject(); } catch (e) { console.error(e); } try { menCheck(); } catch (e) { console.error(e); } });

  addStyle(`
.w9a-cop{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 16px 0 44px;font-size:12px}
.w9a-cop .lbl{display:inline-flex;align-items:center;gap:4px;margin:0}
.w9a-sugg{border-style:dashed}
.w9a-small{font-size:12px}
.w9a-model{gap:6px}.w9a-model .ctl{flex:1;min-width:0}
.w9a-extra textarea{width:100%;font-family:var(--f-mono);font-size:12px;resize:vertical}
.w9a-rb-live{display:flex;align-items:center;gap:8px;font-weight:600}
.w9a-rb-dot{width:10px;height:10px;border-radius:50%;background:var(--p1);animation:pxPulse 1.2s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.w9a-rb-dot{animation:none}}
.w9a-rb-tx{width:100%;resize:vertical}
.w9a-rb-items{max-height:280px;overflow:auto;margin:6px 0}
.w9a-rb-btn{position:relative}.w9a-rb-plus{position:absolute;right:2px;bottom:0;font-size:10px;font-weight:700;line-height:1}
.w9a-men-row.w9a-unread .row-title{font-weight:650}
.w9a-dot{width:8px;height:8px;border-radius:50%;background:var(--accent);flex:none}
.w9a-unread-chip{color:var(--accent);border-color:var(--accent)}
.w9a-trlang{max-width:170px}
`);

  const api = { describeL, unitLabel, recurTail, chipLabel, qaExample, copSuggest, openRamble, rbAdd, menCheck, unreadKeys, markRead, archKeys, setArch, test: T };
  W.W9A = api;
  return api;
})();
if (typeof module !== "undefined") module.exports = W9A;
