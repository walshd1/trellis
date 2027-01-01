/* Audio recordings and dropped files as task attachments (window.fdRecorder; prefix fd).
 * Loads at start-up (an index.html script), main global fdRecorder.
 * ACT handlers: fd-record. Registers: AFTER, DRAWER_AFTER.
 * Tests: fixes-data.smoke.js, wave5-big.smoke.js.
 */
"use strict";
(() => {
  const W = FDX;
  const FD = LXP("fd.");
  const { $1, $all } = W._h;

  /* ======================================================================
     Audio recording (MediaRecorder) kept as an attachment
     ====================================================================== */
  const REC = { rec: null, stream: null, chunks: [], target: null, started: 0, timer: null, max: null };
  const REC_MAX_MS = 10 * 60 * 1000;
  const canAttach = () => (typeof CAP !== "undefined" && CAP.assets) || typeof localAttach === "function";
  const recSupported = () => !!(typeof navigator !== "undefined" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && typeof MediaRecorder !== "undefined";
  const micIcon = () => (typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : ic("bell"));
  const recLabel = () => REC.rec ? FD("recStop", "Stop recording {time}", { time: fmtClock(Date.now() - REC.started) }) : FD("recStart", "Record audio");
  const fmtClock = ms => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  /** Update every record button: pressed state, the running time while recording, and its label and title. */
  function recButtons() {
    $all('[data-act="fd-record"]').forEach(b => {
      const on = !!REC.rec && REC.target && REC.target.kind === b.dataset.v;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
      const lbl = on ? recLabel() : b.dataset.v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio");
      b.title = lbl; b.setAttribute("aria-label", lbl); const sp = b.querySelector(".fd-rec-l"); if (sp) sp.textContent = lbl;
    });
  }
  /** The first audio type MediaRecorder supports (webm / mp4 / ogg), or "" to let it choose. */
  const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"].find(m => { try { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || "";
  /** Start recording audio for target (the drawer's task or the capture box), stopping by itself at the time limit; toasts when recording or storage isn't available. */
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
  /** Stop the recorder and attach the recording to its target (the task, or a new inbox task from capture), named by date and time. */
  async function finishRec() {
    const { chunks, target, stream, rec } = REC; clearInterval(REC.timer); clearTimeout(REC.max);
    Object.assign(REC, { rec: null, stream: null, chunks: [], target: null, timer: null, max: null });
    if (stream) stream.getTracks().forEach(x => x.stop());
    recButtons();
    const type = (rec && rec.mimeType) || (chunks[0] && chunks[0].type) || "audio/webm";
    const blob = new Blob(chunks, { type }); if (!blob.size || !target) { toast(FD("recEmpty", "Nothing was recorded.")); return; }
    const ext = /mp4/.test(type) ? "m4a" : /ogg/.test(type) ? "ogg" : "webm";
    const stamp = new Date();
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
  /** The record button for the drawer ("btn") or the capture box ("icon-btn"). */
  const recBtnHTML = v => `<button type="button" class="${v === "capture" ? "icon-btn" : "btn sm"} fd-rec" data-act="fd-record" data-v="${v}" aria-pressed="false" title="${esc(v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio"))}" aria-label="${esc(v === "capture" ? FD("recCapture", "Record a voice note") : FD("recStart", "Record audio"))}">${micIcon()}${v === "capture" ? "" : `<span class="fd-rec-l">${esc(FD("recStart", "Record audio"))}</span>`}</button>`;
  DRAWER_AFTER.push(() => {
    try { const l = $1("#d-file-l"); const lab = l && l.closest("label"); if (lab && !lab.parentNode.querySelector(".fd-rec") && recSupported()) { lab.insertAdjacentHTML("afterend", recBtnHTML("task")); recButtons(); } } catch (e) { /* an extra on the page: it works without */ }
  });
  AFTER.push(() => {
    const f = $1("#qaForm"); if (!f || f.querySelector(".fd-rec") || !recSupported() || !canAttach()) return;
    const help = f.querySelector('[data-act="qa-help"]'); const tmp = document.createElement("div"); tmp.innerHTML = recBtnHTML("capture");
    f.insertBefore(tmp.firstChild, help || null); recButtons();
  });

  /* ======================================================================
     Drop files onto a task row or the task panel to attach them
     ====================================================================== */
  const hasFiles = e => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files"));
  /** The task a file drop lands on: the drawer's task, or the row / card under the pointer; null elsewhere. */
  const dropTarget = e => {
    const el = e.target && e.target.closest ? e.target.closest('#drawer, #viewBody .row[data-id], #viewBody .kcard[data-id], #viewBody [data-card][data-id]') : null; if (!el) return null;
    const id = el.id === "drawer" ? S.openId : el.dataset.id; return S.tasks[id] && !S.tasks[id].deletedAt ? { el, id } : null;
  };
  const unmark = () => $all(".fd-filedrop").forEach(x => x.classList.remove("fd-filedrop"));
  window.addEventListener("dragover", e => {
    if (!hasFiles(e)) return; const d = dropTarget(e); if (!d || !canAttach()) return;
    e.preventDefault(); e.stopImmediatePropagation(); try { e.dataTransfer.dropEffect = "copy"; } catch (x) { /* the drag data is read-only here */ }
    if (!d.el.classList.contains("fd-filedrop")) { unmark(); d.el.classList.add("fd-filedrop"); }
  }, true);
  window.addEventListener("dragleave", e => { if (e.target && e.target.classList && e.target.classList.contains("fd-filedrop") && !e.target.contains(e.relatedTarget)) e.target.classList.remove("fd-filedrop"); }, true);
  window.addEventListener("drop", e => {
    if (!hasFiles(e)) return; const d = dropTarget(e); if (!d || !canAttach()) return;
    e.preventDefault(); e.stopImmediatePropagation(); unmark();
    const files = [...(e.dataTransfer.files || [])].filter(f => TrellisInbound.fileMeta("drop.file", f, { max: 2147483648 })); if (!files.length) return; // inbound boundary (lib/inbound.js): name and size; uploadFiles keeps its own limits
    const t = S.tasks[d.id];
    Promise.resolve(uploadFiles(t, files)).then(() => { const c = S.tasks[d.id]; toast(FD("dropped", "Attached {count, plural, one {# file} other {# files}} to “{title}”", { count: files.length, title: ((c || t).title || "").slice(0, 40) })); scheduleRender(); });
  }, true);

  addStyle(`
  .fd-filedrop{outline:2px dashed var(--accent);outline-offset:-2px;background:var(--accent-soft)}
  .fd-rec.on{color:var(--p1);border-color:var(--p1)}
  .fd-rec .fd-rec-l{margin-left:4px}
  `);
})();
