/* Trellis data-safety, capture, time-tracking and task fixes from the round-2 audits (docs/benchmarks/FULL-*.md).
 * Clean-room: behaviour from the tools' public docs and general knowledge only, no code copied.
 *   1. Pending writes are flushed when the page is hidden or closed (pagehide / visibilitychange / beforeunload), so a task
 *      captured just before a reload or tab close is kept (local storage; the claude.ai db path keeps a write journal,
 *      see js/core/storage.js).
 *   2. Settings → Time tracking: "Row play button starts" plain time tracking (default, Super Productivity; idle detection
 *      works) or a Pomodoro focus session (Mindwtr). The switch is read by js/mindwtr-gaps.js (rowPlayPomodoro).
 *   3. Past planned dates as overdue (Todoist "date"): on by default in the Todoist quick-add style. Today's Overdue group,
 *      Upcoming's Overdue group, the "overdue" filter word and Reschedule overdue use it (isPlannedOverdue).
 *   4. In-app audio recording (MediaRecorder) kept as a task attachment (≤ 5 MB local store), in the task panel and the
 *      quick-add bar (new Inbox task with the recording); a clear message when recording isn't available.
 *   5. Drop files onto a task row or the task panel to attach them (Vikunja).
 *   6. Confirm before deleting (Microsoft To Do; off by default, deletes keep their Undo): delete buttons ask for a second click, delete keys for a
 *      second press.
 *   7. OmniFocus: dropped tags (hidden from pickers; a task whose tags are all dropped is unavailable — Engine.tagDropped),
 *      a due-soon threshold (row colour, Forecast, Due soon view) and "Complete when completing last action" per project.
 * Loaded after js/tasks/todoist-ticktick-extras.js; plugs in through ACT / AFTER / ROUTES / BODY / NAV_EXTRA / SETTINGS_SECTIONS /
 * COMPLETE_HOOKS and a few wrappers, so the app keeps working without this file. */
"use strict";
(function () {
  const FD = (k, fb, v) => (typeof LX === "function" ? LX("fd." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.FDX = { flushes: [], recorded: 0 }; // test hooks
  const refreshSettingsPage = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); };
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "fd-del": "general", "fd-dates": "general", "fd-proj": "general", "fd-play": "time" });
  const sw = (k, on, label, sub) => `<label class="switch"><input type="checkbox" data-act-change="fd-set" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub muted" style="font-size:12px">${esc(sub)}</div>` : ""}</span></label>`;
  ACT["fd-set"] = el => { S.settings[el.dataset.k] = el.checked; saveSettings(); scheduleRender(); };
  ACT["fd-set-sel"] = el => { const k = el.dataset.k; S.settings[k] = el.dataset.num ? +el.value : el.value; saveSettings(); scheduleRender(); };

  /* ======================================================================
     1. Flush pending writes before the page goes away
     ====================================================================== */
  function flushPending(reason) {
    W.flushes.push(reason || "manual");
    try { if (typeof debTimers !== "undefined") Object.keys(debTimers).forEach(id => { clearTimeout(debTimers[id]); delete debTimers[id]; const t = S.tasks[id]; if (t) saveTask(t); }); } catch (e) {}
    try { if (typeof store !== "undefined" && store && typeof store.flush === "function") store.flush(); } catch (e) {}
  }
  window.flushPendingWrites = flushPending;
  window.addEventListener("pagehide", () => flushPending("pagehide"));
  window.addEventListener("beforeunload", () => flushPending("beforeunload"));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPending("hidden"); });

  /* ======================================================================
     2. Row play button: plain tracking (default) or a Pomodoro focus session
     ====================================================================== */
  SETTINGS_SECTIONS.push({ id: "fd-play", title: () => FD("playTitle", "Row play button"), html: () => {
    const v = S.settings.rowPlay === "pomodoro" ? "pomodoro" : "track";
    return `<label class="lbl">${esc(FD("rowPlay", "Row play button starts"))}<select class="ctl" data-act-change="fd-set-sel" data-k="rowPlay" style="max-width:280px">${[["track", FD("rowPlayTrack", "Plain time tracking")], ["pomodoro", FD("rowPlayPomo", "Pomodoro focus session")]].map(([k, l]) => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("rowPlaySub", "Plain tracking asks about idle time after a break. A Pomodoro session also tracks the task (when the focus timer is in Pomodoro mode); idle prompts wait while it runs."))}</p>`;
  } });

  /* ======================================================================
     3. Past planned dates count as overdue (Todoist "date")
     ====================================================================== */
  const pastPlannedOverdue = () => S.settings.plannedOverdue == null ? S.settings.quickAddMode === "todoist" : !!S.settings.plannedOverdue;
  window.pastPlannedOverdue = pastPlannedOverdue;
  /** Open task whose planned day has passed (and whose deadline doesn't already put it in Today's due groups). */
  window.isPlannedOverdue = t => { if (!pastPlannedOverdue() || !t || !t.planned || !isOpen(t)) return false; const T = today(); return dateOf(t.planned) < T && (!t.due || dateOf(t.due) > T); };
  window.plannedOverdueTasks = () => heldOut(areaFiltered(all()).filter(t => isPlannedOverdue(t) && !["someday", "reference"].includes(t.status)));
  if (typeof Filter !== "undefined") ["compile", "search"].forEach(k => { const o = Filter[k]; if (typeof o === "function") Filter[k] = (q, c) => o(q, Object.assign({ plannedOverdue: pastPlannedOverdue() }, c || {})); });
  ROW_META.push(t => isPlannedOverdue(t) ? `<span class="m-over fd-pover" title="${esc(FD("pOverTip", "Planned for {date}", { date: fmtDate(dateOf(t.planned)) }))}">${ic("clock")}${esc(FD("pOver", "Overdue"))}</span>` : "");

  /* ======================================================================
     4. Audio recording (MediaRecorder) kept as an attachment
     ====================================================================== */
  const REC = { rec: null, stream: null, chunks: [], target: null, started: 0, timer: null, max: null };
  const REC_MAX_MS = 10 * 60 * 1000;
  const canAttach = () => (typeof CAP !== "undefined" && CAP.assets) || typeof localAttach === "function";
  const recSupported = () => !!(typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== "undefined";
  const micIcon = () => (typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : ic("bell"));
  const recLabel = () => REC.rec ? FD("recStop", "Stop recording {time}", { time: fmtClock(Date.now() - REC.started) }) : FD("recStart", "Record audio");
  const fmtClock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  function recButtons() {
    $all('[data-act="fd-record"]').forEach(b => {
      const on = !!REC.rec && REC.target && REC.target.kind === b.dataset.v;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      const lbl = on ? recLabel() : b.dataset.v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio");
      b.title = lbl; b.setAttribute("aria-label", lbl); const sp = b.querySelector(".fd-rec-l"); if (sp) sp.textContent = lbl;
    });
  }
  const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"].find(m => { try { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || "";
  async function startRec(target) {
    if (!recSupported()) { toast(FD("recNo", "Audio recording isn't available here. Attach an audio file instead.")); return; }
    if (!canAttach()) { toast(FD("recNoStore", "Recordings need somewhere to be kept. Sign in on claude.ai or use the local app.")); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (e) { toast(e && e.name === "NotAllowedError" ? FD("recDenied", "Microphone access was blocked. Allow it for this page, or attach an audio file instead.") : FD("recNo", "Audio recording isn't available here. Attach an audio file instead.")); return; }
    let rec; const mime = pickMime();
    try { rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); }
    catch (e) { stream.getTracks().forEach(x => x.stop()); toast(FD("recNo", "Audio recording isn't available here. Attach an audio file instead.")); return; }
    Object.assign(REC, { rec, stream, chunks: [], target, started: Date.now() });
    rec.ondataavailable = e => { if (e.data && e.data.size) REC.chunks.push(e.data); };
    rec.onstop = () => finishRec();
    rec.start(1000);
    REC.timer = setInterval(recButtons, 1000); REC.max = setTimeout(() => stopRec(), REC_MAX_MS);
    recButtons(); toast(FD("recOn", "Recording. Press the button again to stop."));
  }
  function stopRec() { if (REC.rec && REC.rec.state !== "inactive") { try { REC.rec.stop(); } catch (e) { finishRec(); } } }
  async function finishRec() {
    const { chunks, target, stream, rec } = REC; clearInterval(REC.timer); clearTimeout(REC.max);
    Object.assign(REC, { rec: null, stream: null, chunks: [], target: null, timer: null, max: null });
    if (stream) stream.getTracks().forEach(x => x.stop());
    recButtons();
    const type = (rec && rec.mimeType) || (chunks[0] && chunks[0].type) || "audio/webm";
    const blob = new Blob(chunks, { type }); if (!blob.size || !target) { toast(FD("recEmpty", "Nothing was recorded.")); return; }
    const ext = /mp4/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm";
    const stamp = new Date(); const pad = n => String(n).padStart(2, "0");
    const name = `${FD("recName", "Voice note")} ${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())} ${pad(stamp.getHours())}-${pad(stamp.getMinutes())}.${ext}`;
    const file = new File([blob], name, { type: type.split(";")[0] });
    let t = target.kind === "task" ? S.tasks[target.id] : null;
    if (target.kind === "capture") {
      const typed = ($1("#qa") || {}).value || "";
      t = typed.trim() && typeof quickAdd === "function" ? quickAdd(typed.trim(), (typeof routeMeta === "function" && (routeMeta(S.route) || {}).defaults) || { status: "inbox" }) : null;
      if (t && t.id) { const qa = $1("#qa"); if (qa) qa.value = ""; } else t = createTask({ title: FD("recTitle", "Voice note {time}", { time: `${pad(stamp.getHours())}:${pad(stamp.getMinutes())}` }), status: "inbox" });
    }
    if (!t) return;
    W.recorded++;
    await uploadFiles(t, [file]);
    const c = S.tasks[t.id];
    if (c && (c.attachments || []).some(a => a.name === name)) toast(FD("recSaved", "Recording saved to “{title}”", { title: (c.title || "").slice(0, 40) }));
    if (S.openId === t.id && typeof renderDrawer === "function") renderDrawer();
    scheduleRender();
  }
  ACT["fd-record"] = (el, e) => {
    if (e) e.preventDefault();
    if (REC.rec) { stopRec(); return; }
    const kind = el.dataset.v === "capture" ? "capture" : "task";
    if (kind === "task" && !S.tasks[S.openId]) return;
    startRec({ kind, id: kind === "task" ? S.openId : null });
  };
  window.fdRecorder = { start: startRec, stop: stopRec, state: () => (REC.rec ? REC.rec.state : "idle"), supported: recSupported };
  const recBtnHTML = v => `<button type="button" class="${v === "capture" ? "icon-btn" : "btn sm"} fd-rec" data-act="fd-record" data-v="${v}" aria-pressed="false" title="${esc(v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio"))}" aria-label="${esc(v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio"))}">${micIcon()}${v === "capture" ? "" : `<span class="fd-rec-l">${esc(FD("recStart", "Record audio"))}</span>`}</button>`;
  if (typeof renderDrawer === "function") {
    const origDrawer = renderDrawer;
    renderDrawer = function () { // eslint-disable-line no-global-assign
      const r = origDrawer.apply(this, arguments);
      try { const l = $1("#d-file-l"); const lab = l && l.closest("label"); if (lab && !lab.parentNode.querySelector(".fd-rec") && recSupported()) { lab.insertAdjacentHTML("afterend", recBtnHTML("task")); recButtons(); } } catch (e) {}
      return r;
    };
  }
  AFTER.push(() => {
    const f = $1("#qaForm"); if (!f || f.querySelector(".fd-rec") || !recSupported() || !canAttach()) return;
    const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div"); tmp.innerHTML = recBtnHTML("capture");
    f.insertBefore(tmp.firstChild, help || null); recButtons();
  });

  /* ======================================================================
     5. Drop files onto a task row or the task panel to attach them
     ====================================================================== */
  const hasFiles = e => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files"));
  const dropTarget = e => {
    const el = e.target && e.target.closest ? e.target.closest('#drawer, #viewBody .row[data-id], #viewBody .kcard[data-id], #viewBody [data-card][data-id]') : null; if (!el) return null;
    const id = el.id === "drawer" ? S.openId : el.dataset.id; return S.tasks[id] && !S.tasks[id].deletedAt ? { el, id } : null;
  };
  const unmark = () => $all(".fd-filedrop").forEach(x => x.classList.remove("fd-filedrop"));
  window.addEventListener("dragover", e => {
    if (!hasFiles(e)) return; const d = dropTarget(e); if (!d || !canAttach()) return;
    e.preventDefault(); e.stopImmediatePropagation(); try { e.dataTransfer.dropEffect = "copy"; } catch (x) {}
    if (!d.el.classList.contains("fd-filedrop")) { unmark(); d.el.classList.add("fd-filedrop"); }
  }, true);
  window.addEventListener("dragleave", e => { if (e.target && e.target.classList && e.target.classList.contains("fd-filedrop") && !e.target.contains(e.relatedTarget)) e.target.classList.remove("fd-filedrop"); }, true);
  window.addEventListener("drop", e => {
    if (!hasFiles(e)) return; const d = dropTarget(e); if (!d || !canAttach()) return;
    e.preventDefault(); e.stopImmediatePropagation(); unmark();
    const files = [...(e.dataTransfer.files || [])]; if (!files.length) return;
    const t = S.tasks[d.id];
    Promise.resolve(uploadFiles(t, files)).then(() => { const c = S.tasks[d.id]; toast(FD("dropped", "Attached {count, plural, one {# file} other {# files}} to “{title}”", { count: files.length, title: ((c || t).title || "").slice(0, 40) })); scheduleRender(); });
  }, true);

  /* ======================================================================
     6. Confirm before deleting (Microsoft To Do toggle; off by default because deletes already offer Undo)
     ====================================================================== */
  SETTINGS_SECTIONS.push({ id: "fd-del", title: () => FD("delTitle", "Deleting"), html: () => sw("confirmDelete", S.settings.confirmDelete === true, FD("confirmDel", "Confirm before deleting"), FD("confirmDelSub", "Delete buttons ask for a second click, and delete keys for a second press, before a task moves to Trash.")) });
  const confirmOn = () => S.settings.confirmDelete === true;
  const DEL_SEL = '[data-act="d-trash"], [data-act="bulk-trash"], #ctxMenu [data-cm="trash"], [data-sw-act="delete"]';
  const ARM_MS = 4000;
  function arm(el) {
    const old = el.innerHTML, hadDanger = el.classList.contains("danger"), oldLabel = el.getAttribute("aria-label");
    el.dataset.fdArmed = String(Date.now()); el.classList.add("danger", "fd-armed");
    el.innerHTML = `${ic("trash")}<span>${esc(FD("confirmBtn", "Confirm delete"))}</span>`; el.setAttribute("aria-label", FD("confirmBtn", "Confirm delete"));
    setTimeout(() => { if (el.isConnected && el.dataset.fdArmed) { delete el.dataset.fdArmed; el.innerHTML = old; el.classList.remove("fd-armed"); if (!hadDanger) el.classList.remove("danger"); if (oldLabel == null) el.removeAttribute("aria-label"); else el.setAttribute("aria-label", oldLabel); } }, ARM_MS);
  }
  window.addEventListener("click", e => {
    if (!confirmOn()) return;
    const el = e.target && e.target.closest ? e.target.closest(DEL_SEL) : null; if (!el || el.disabled) return;
    if (el.dataset.fdArmed && Date.now() - +el.dataset.fdArmed < ARM_MS) { delete el.dataset.fdArmed; return; } // second click goes through
    e.preventDefault(); e.stopImmediatePropagation(); arm(el);
  }, true);
  let keyArm = null;
  if (typeof trashTask === "function") {
    const origTrash = trashTask;
    trashTask = function (id, opts) { // eslint-disable-line no-global-assign
      const ev = typeof window !== "undefined" ? window.event : null; const t = S.tasks[id];
      if (confirmOn() && ev && ev.type === "keydown" && !(opts && opts.confirmed) && t && !t.deletedAt) {
        if (!(keyArm && keyArm.id === id && Date.now() - keyArm.at < ARM_MS)) { keyArm = { id, at: Date.now() }; toast(FD("keyConfirm", "Press the key again to move “{title}” to Trash", { title: (t.title || "").slice(0, 40) })); return; }
        keyArm = null;
      }
      return origTrash.apply(this, arguments);
    };
  }

  /* ======================================================================
     7a. OmniFocus dropped tags
     ====================================================================== */
  const droppedMap = () => S.settings.tagDropped || {};
  /** key: a tag name or "@context"; a dropped context also drops its sub-contexts. */
  const isDroppedKey = key => { const d = droppedMap(); if (key[0] !== "@") return !!d[key]; const parts = key.slice(1).split("/"); for (let i = 1; i <= parts.length; i++) if (d["@" + parts.slice(0, i).join("/")]) return true; return false; };
  window.tagIsDropped = isDroppedKey;
  if (typeof allTags === "function") { const o = allTags; allTags = function (opts) { const r = o.apply(this, arguments); return opts && opts.withDropped ? r : r.filter(x => !isDroppedKey(x)); }; } // eslint-disable-line no-global-assign
  if (typeof allContexts === "function") { const o = allContexts; allContexts = function (opts) { const r = o.apply(this, arguments); return opts && opts.withDropped ? r : r.filter(x => !isDroppedKey("@" + x)); }; } // eslint-disable-line no-global-assign
  function toggleTagDrop(key) {
    const d = Object.assign({}, droppedMap()); const was = !!d[key];
    if (was) delete d[key]; else d[key] = true;
    S.settings.tagDropped = d; saveSettings();
    const label = key[0] === "@" ? key : "#" + key;
    toast(was ? FD("tagActive", "{label} is active again", { label }) : FD("tagDroppedMsg", "{label} is dropped. It leaves the tag pickers, and tasks whose tags are all dropped leave Next, Focus and Today.", { label }), () => toggleTagDrop(key));
  }
  window.toggleTagDrop = toggleTagDrop;
  ACT["tag-drop"] = (el, e, c) => { if (e) e.stopPropagation(); toggleTagDrop(c.v); };
  AFTER.push(meta => {
    if (!meta || meta.kind !== "contexts") return;
    $all("#viewBody .fl-node").forEach(node => {
      const nm = node.querySelector("button.nm[data-v]"); if (!nm || node.querySelector(".fd-tagdrop")) return;
      const v = nm.dataset.v; if (!/^[@#]/.test(v)) return; const key = v[0] === "@" ? v : v.slice(1);
      const b = document.createElement("button"); b.type = "button"; b.className = "btn sm fd-tagdrop"; b.dataset.act = "tag-drop"; b.dataset.v = key;
      b.textContent = FD("drop", "Drop"); b.title = FD("dropHint", "Drop: hide it from tag pickers; tasks whose tags are all dropped become unavailable");
      const hold = node.querySelector(".ol-hold"); const sp = node.querySelector(".sp"); if (hold) hold.after(b); else if (sp) sp.after(b); else node.appendChild(b);
    });
    const keys = Object.keys(droppedMap()).sort(); const box = $1("#viewBody .fd-dropped");
    if (!keys.length) { if (box) box.remove(); return; }
    const count = k => all().filter(t => k[0] === "@" ? (t.contexts || []).some(c => c === k.slice(1) || c.startsWith(k.slice(1) + "/")) : (t.tags || []).includes(k)).length;
    const html = `<div class="group fd-dropped"><div class="group-h">${esc(FD("droppedH", "Dropped tags"))}<span class="n">${keys.length}</span></div><div class="list">${keys.map(k => `<div class="fl-node"><span class="nm muted" style="text-decoration:line-through">${esc(k[0] === "@" ? k : "#" + k)}</span><span class="n">${count(k)}</span><span class="sp"></span><button type="button" class="btn sm" data-act="tag-drop" data-v="${esc(k)}">${esc(FD("reactivate", "Make active"))}</button></div>`).join("")}</div></div>`;
    if (box) box.outerHTML = html; else { const vb = $1("#viewBody"); if (vb) vb.insertAdjacentHTML("beforeend", html); }
  });

  /* ======================================================================
     7b. Due soon threshold (OmniFocus): row colour, Forecast, Due soon view
     ====================================================================== */
  const SOON_OPTS = [[0, () => FD("soonToday", "Today")], [1, () => FD("soon1", "24 hours")], [2, () => FD("soonN", "{n} days", { n: 2 })], [3, () => FD("soonN", "{n} days", { n: 3 })], [4, () => FD("soonN", "{n} days", { n: 4 })], [5, () => FD("soonN", "{n} days", { n: 5 })], [7, () => FD("soonWeek", "1 week")]];
  const soonDays = () => { const n = S.settings.dueSoonDays; return Number.isFinite(+n) && n !== null && n !== "" ? Math.max(0, Math.min(14, +n)) : 2; };
  const soonEnd = () => addDays(today(), soonDays());
  window.isDueSoon = t => { if (!t || !t.due || !isOpen(t)) return false; const d = dateOf(t.due), T = today(); return d >= T && d <= soonEnd(); };
  const soonTasks = () => heldOut(areaFiltered(all()).filter(t => isDueSoon(t) && t.status !== "reference")).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
  const overdueTasks = () => heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && ((t.due && dateOf(t.due) < today()) || isPlannedOverdue(t)))).sort(byDefault);
  AFTER.push(() => {
    const T = today();
    $all("#viewBody .row[data-id]").forEach(r => { const t = S.tasks[r.dataset.id]; r.classList.toggle("fd-soon", !!t && isDueSoon(t) && dateOf(t.due) > T); });
  });
  ROUTES.push(route => route === "duesoon" ? { kind: "fd-duesoon", title: FD("soonTitle", "Due soon"), get sub() { return FD("soonSub", "Overdue tasks and tasks due within {when}. Change the window in Settings → General.", { when: (SOON_OPTS.find(o => o[0] === soonDays()) || [0, () => FD("soonN", "{n} days", { n: soonDays() })])[1]().toLowerCase() }); }, get defaults() { return { due: today(), status: "next" }; }, placeholder: FD("soonPh", "Add a task due today") } : null);
  BODY["fd-duesoon"] = () => {
    const over = overdueTasks(), soon = soonTasks();
    if (!over.length && !soon.length) return emptyHTML("clock", esc(FD("soonEmpty", "Nothing due soon")), esc(FD("soonEmptyText", "No deadlines inside the due-soon window."))) + onboarding();
    return groupHTML(esc(FD("overdueH", "Overdue")), over, { cls: "overdue", key: "fd-over" }) + groupHTML(esc(FD("soonH", "Due soon")), soon, { key: "fd-soon" }) + onboarding();
  };
  NAV_EXTRA.push({ group: "extras", route: "duesoon", label: FD("soonNav", "Due soon"), icon: "clock", count: () => soonTasks().length || "" });
  if (BODY.forecast) {
    const origFc = BODY.forecast;
    BODY.forecast = m => {
      let h = origFc(m); const T = today(); const sel = S.ui.fcDay || T;
      if (sel !== T) return h;
      const later = soonTasks().filter(t => dateOf(t.due) > T); if (!later.length) return h;
      const g = groupHTML(esc(FD("soonGroup", "Due soon (next {n} days)", { n: soonDays() })), later, { key: "fc-soon", cls: "fd-soon-g" });
      const i = h.indexOf("</h2>"); return i < 0 ? h + g : h.slice(0, i + 5) + g + h.slice(i + 5);
    };
  }
  AFTER.push(meta => {
    if (!meta || meta.kind !== "forecast") return;
    const T = today(), end = soonEnd();
    $all("#viewBody .fc-day[data-v]").forEach(b => { const d = b.dataset.v; b.classList.toggle("fc-soon", /^\d{4}-/.test(d) && d > T && d <= end); });
  });
  SETTINGS_SECTIONS.push({ id: "fd-dates", title: () => FD("datesTitle", "Overdue and due soon"), html: () =>
    sw("plannedOverdue", pastPlannedOverdue(), FD("pOverSet", "Treat past planned dates as overdue"), FD("pOverSetSub", "Like Todoist, a task whose date has passed shows under Overdue and matches the “overdue” filter. On by default in the Todoist quick-add style, which stores a task's date as its planned date."))
    + `<label class="lbl">${esc(FD("soonSet", "Due soon means due within"))}<select class="ctl" data-act-change="fd-set-sel" data-k="dueSoonDays" data-num="1" style="max-width:200px">${SOON_OPTS.map(([n, l]) => `<option value="${n}" ${soonDays() === n ? "selected" : ""}>${esc(l())}</option>`).join("")}</select></label><p class="muted" style="margin:0;font-size:12px">${esc(FD("soonSetSub", "Used by the Due soon view, the Forecast and the orange due date on task rows."))}</p>` });

  /* ======================================================================
     7c. Project: complete when completing its last action (OmniFocus)
     ====================================================================== */
  COMPLETE_HOOKS.push(t => {
    const p = t && S.projects[t.projectId]; if (!p || p.deletedAt || (p.status || "active") !== "active" || !p.autoComplete) return;
    const open = all().filter(x => x.projectId === p.id && isOpen(x) && x.status !== "reference");
    if (!open.length) completeProject(p.id);
  });
  if (typeof createProject === "function") {
    const o = createProject;
    createProject = function (fields) { // eslint-disable-line no-global-assign
      const f = fields || {}; return o.call(this, S.settings.projectAutoComplete && f.autoComplete === undefined ? Object.assign({}, f, { autoComplete: true }) : f);
    };
  }
  SETTINGS_SECTIONS.push({ id: "fd-proj", title: () => FD("projTitle", "Completing projects"), html: () => sw("projectAutoComplete", !!S.settings.projectAutoComplete, FD("projSet", "New projects complete when their last action is done"), FD("projSetSub", "Each project can change this in Edit project. When it is off, Trellis asks for the next action instead.")) });
  if (typeof openModal === "function") {
    const o = openModal;
    openModal = function () { // eslint-disable-line no-global-assign
      const r = o.apply(this, arguments);
      try {
        const f = $1('#modalWrap form[data-form="pj-project"]');
        if (f && !f.querySelector('[name="fdAuto"]')) {
          const p = S.projects[f.dataset.id]; const on = p ? !!p.autoComplete : !!S.settings.projectAutoComplete;
          const html = `<label class="pj-check fd-auto"><input type="checkbox" name="fdAuto" ${on ? "checked" : ""}> ${esc(FD("projAuto", "Complete when completing the last action"))}</label>`;
          const fav = f.querySelector(".pj-check"); if (fav) fav.insertAdjacentHTML("beforebegin", html); else { const rb = f.querySelector(".row-btns"); if (rb) rb.insertAdjacentHTML("beforebegin", html); }
        }
      } catch (e) {}
      return r;
    };
  }
  if (ACT["form:pj-project"]) {
    const o = ACT["form:pj-project"];
    ACT["form:pj-project"] = function (form) {
      const id = form.dataset.id; const box = form.querySelector('[name="fdAuto"]'); const val = box ? box.checked : undefined; const before = new Set(Object.keys(S.projects));
      const r = o.apply(this, arguments);
      const p = id ? S.projects[id] : Object.values(S.projects).find(x => !before.has(x.id));
      if (p && val !== undefined && !!p.autoComplete !== val) { p.autoComplete = val; saveProject(p); }
      return r;
    };
  }

  addStyle(`
  .fd-filedrop{outline:2px dashed var(--accent);outline-offset:-2px;background:var(--accent-soft)}
  .row.fd-soon .row-meta [title^="Due "]{color:var(--warn)}
  .fc-day.fc-soon{box-shadow:inset 0 -3px 0 var(--warn)}
  .fd-rec.on{color:var(--p1);border-color:var(--p1)}
  .fd-rec .fd-rec-l{margin-left:4px}
  .fd-armed{font-weight:600}
  .fd-auto{margin-top:-4px}
  `);
  if (S.ready) scheduleRender();
})();
