/* Gmail capture, the Google Calendar overlay and parity's Settings sections (globals PX helpers px*, GMAIL; strings through I7s).
 * Inside claude.ai, through the viewer's Gmail and Google Calendar connectors: e-mails with a chosen Gmail label become Inbox tasks
 * (one per thread, optionally removing the label), and calendar events show read-only in Trellis's calendar views (with other
 * overlays from TRELLIS_CALENDAR_OVERLAYS and Pipes "gcal:raw" / "px:events"). Loads at start-up.
 * Registers: ACT px-email-labels, px-email-label, px-email-remove, px-email-import, px-gcal-toggle, px-gcal-refresh, px-ai-suggest,
 * px-lang; AFTER ×2; SETTINGS_SECTIONS. Settings written: emailCapture, gcalOverlay, aiSuggest, language.
 * Tests: test/parity.smoke.js, test/bench-features.smoke.js. */
"use strict";
/* ======================================================================
   6. EMAIL CAPTURE (Gmail connector)
   ====================================================================== */
const GMAIL = "Gmail";
const pxEmailCfg = () => Object.assign({ labelId: "", labelName: "", removeLabel: false }, S.settings.emailCapture || {});
/** The Gmail capture Settings rows: the label picker (once labels are loaded), remove-the-label switch and Import now. */
function pxEmailHTML() {
  const c = pxEmailCfg(); const labels = PX.labels;
  const sel = labels ? `<select class="ctl" data-act-change="px-email-label" aria-label="${esc(I7s("Gmail label"))}"><option value="">${esc(I7s("Choose a label"))}</option>${labels.map(l => `<option value="${esc(l.labelId)}" ${l.labelId === c.labelId ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select>`
    : `<span class="mono">${c.labelName ? esc(c.labelName) : I7s("No label chosen")}</span>`;
  return `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("Label emails in Gmail (for example “Trellis”), then import them here as Inbox tasks. Each thread is imported once, with the sender, date, the start of the message and a link back to Gmail."))}</p>
    <div class="fl-inline"><label class="lbl">${esc(I7("gmailLabel", "Label"))} ${sel}</label><button type="button" class="btn sm" data-act="px-email-labels" ${PX.emailBusy ? "disabled" : ""}>${ic("tag")}${labels ? I7s("Reload labels") : I7s("Load my labels")}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="px-email-remove" ${c.removeLabel ? "checked" : ""}><span>${esc(I7s("Remove the label after importing"))}<div class="sub">${esc(I7s("Off by default. When on, Trellis takes the label off each imported thread in Gmail."))}</div></span></label>
    <div><button type="button" class="btn primary" data-act="px-email-import" ${PX.emailBusy || !c.labelId ? "disabled" : ""}>${ic("inbox")}${PX.emailBusy ? "Working…" : I7s("Import labelled emails")}</button></div>${pxMsg(PX.emailMsg, PX.emailKind)}`;
}
/** The list inside a connector answer: the answer itself when it is an array, else its first array-valued key among keys. → array */
const pxArr = (p, ...keys) => { if (Array.isArray(p)) return p; if (!p || typeof p !== "object") return []; for (const k of keys) if (Array.isArray(p[k])) return p[k]; return []; };
ACT["px-email-labels"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const p = await pxCall(GMAIL, "list_labels", {});
    PX.labels = pxArr(p, "labels").filter(l => String(l.labelType || l.type || "").toUpperCase() === "USER").map(l => ({ labelId: String(l.labelId || l.id), name: String(l.name || l.labelId) })).sort((a, b) => a.name.localeCompare(b.name));
    if (!PX.labels.length) { PX.emailMsg = I7s("No labels of your own yet. Create one in Gmail (for example “Trellis”), then reload."); PX.emailKind = ""; }
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); }
};
ACT["px-email-label"] = el => { const l = (PX.labels || []).find(x => x.labelId === el.value); S.settings.emailCapture = Object.assign(pxEmailCfg(), { labelId: l ? l.labelId : "", labelName: l ? l.name : "" }); saveSettings(); pxRefresh(); };
ACT["px-email-remove"] = el => { S.settings.emailCapture = Object.assign(pxEmailCfg(), { removeLabel: !!el.checked }); saveSettings(); };
const pxGmailQueryLabel = n => String(n).trim().toLowerCase().replace(/[\s/&()]+/g, "-");
/** Import the threads with the chosen Gmail label as Inbox tasks (threads already imported are skipped; the label is removed when asked). → {made} */
async function pxImportEmails() {
  const c = pxEmailCfg(); if (!c.labelId) return { made: [] };
  const done = new Set(Object.values(S.tasks).filter(t => t.ext && t.ext.system === "gmail" && t.ext.threadId).map(t => String(t.ext.threadId)));
  const p = await pxCall(GMAIL, "search_threads", { query: `label:${pxGmailQueryLabel(c.labelName || c.labelId)}`, pageSize: 25, view: "THREAD_VIEW_SUMMARY" });
  const threads = pxArr(p, "threads", "items");
  const made = []; let unlabelFail = 0;
  for (const th of threads) {
    const tid = String(th.id || th.threadId || ""); if (!tid || done.has(tid)) continue;
    const msgs = pxArr(th, "messages"); const first = msgs[0] || {};
    let body = "", full = null;
    try { full = await pxCall(GMAIL, "get_thread", { threadId: tid, messageFormat: "PLAIN_TEXT" }); } catch (e) { if (e && e.code && e.code !== "tool_error") throw e; }
    const fm = pxArr(full && (full.thread || full), "messages");
    const fmsg = fm[0] || {}; body = String(fmsg.plaintextBody || fmsg.body || fmsg.snippet || first.snippet || "").trim();
    const subject = String(first.subject || fmsg.subject || th.subject || "(no subject)").trim() || "(no subject)";
    const sender = String(first.sender || fmsg.sender || first.from || "").trim(); const date = String(first.date || fmsg.date || "").trim();
    const url = String(th.viewUrl || first.viewUrl || fmsg.viewUrl || `https://mail.google.com/mail/u/0/#all/${tid}`);
    const head = [sender ? `From: ${sender}` : "", date ? `Date: ${date}` : ""].filter(Boolean).join("  \n");
    const notes = [head, body ? body.slice(0, 1500) + (body.length > 1500 ? "…" : "") : "", `[Open in Gmail](${url})`].filter(Boolean).join("\n\n");
    const t = createTask({ title: subject.slice(0, 200), notes, status: "inbox", links: [{ title: "Open in Gmail", url }], ext: { system: "gmail", threadId: tid } }, { by: "email capture" });
    made.push(t); done.add(tid);
    if (c.removeLabel) { try { await pxCall(GMAIL, "unlabel_thread", { threadId: tid, labelIds: [c.labelId] }); } catch (e) { unlabelFail++; } }
  }
  return { made, unlabelFail, found: threads.length };
}
ACT["px-email-import"] = async () => {
  PX.emailBusy = true; PX.emailMsg = ""; pxRefresh();
  try {
    const r = await pxImportEmails();
    PX.emailMsg = pxT("email.imported", { count: r.made.length }) + (r.unlabelFail ? `. Couldn't remove the label from ${r.unlabelFail} thread${r.unlabelFail > 1 ? "s" : ""}.` : "."); PX.emailKind = "ok";
    if (r.made.length) toast(PX.emailMsg, () => r.made.forEach(t => purgeTask(t.id)));
  } catch (e) { PX.emailMsg = pxErr(e, GMAIL, "Email capture"); PX.emailKind = "err"; }
  finally { PX.emailBusy = false; pxRefresh(); scheduleRender(); }
};

/* ======================================================================
   7. GOOGLE CALENDAR OVERLAY (read-only)
   ====================================================================== */
const GCAL_SERVER = "Google Calendar";
const PX_CALIC = '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>';
const pxPad = n => String(n).padStart(2, "0");
const pxLocal = d => `${d.getFullYear()}-${pxPad(d.getMonth() + 1)}-${pxPad(d.getDate())}T${pxPad(d.getHours())}:${pxPad(d.getMinutes())}`;
/** Normalise a Calendar API time to a local wall-clock string: "YYYY-MM-DD" (all-day) or "YYYY-MM-DDTHH:MM". */
function pxEvTime(t) {
  if (!t) return null;
  if (t.date && !t.dateTime) return String(t.date).slice(0, 10);
  const s = String(t.dateTime || t);
  if (/[zZ]$|[+-]\d\d:?\d\d$/.test(s)) { const d = new Date(s); return isNaN(d) ? null : pxLocal(d); }
  return s.slice(0, 16);
}
/** Calendar events from the connector (after Pipes "gcal:raw") → the overlay's shape, leaving out events Trellis itself put on the calendar. */
function pxNormEvents(list) {
  list = Pipes.run("gcal:raw", list);
  const own = new Set(); Object.values(S.tasks).forEach(t => Object.values(t.calEvents || {}).forEach(v => { const id = typeof v === "string" ? v : v && v.id; if (id) own.add(id); }));
  return list.filter(e => e && e.status !== "cancelled" && !own.has(e.id) && !/^(Reminder|Due now|Starts now):/i.test(String(e.summary || "")))
    .map(e => { const start = pxEvTime(e.start), end = pxEvTime(e.end); return start ? { id: e.id, title: String(e.summary || "(no title)"), start, end, allDay: start.length === 10, url: e.htmlLink || "" } : null; }).filter(Boolean);
}
/** Overlay sources registered by native builds (ICS feeds etc.): fns(rangeStart, rangeEnd) → [{id,title,start,end,allDay,url,source}] */
window.TRELLIS_CALENDAR_OVERLAYS = window.TRELLIS_CALENDAR_OVERLAYS || []; // the one array: change it in place
function registerCalendarOverlay(fn) { const l = window.TRELLIS_CALENDAR_OVERLAYS; l.includes(fn) || l.push(fn); scheduleRender(); }
/** Every overlay event for the calendar's visible range: Google Calendar (while the overlay is on) and each TRELLIS_CALENDAR_OVERLAYS source. */
function pxAllEvents() {
  const out = S.settings.gcalOverlay ? PX.gcal.events.slice() : [];
  const { lo, hi } = pxCalRange();
  (window.TRELLIS_CALENDAR_OVERLAYS || []).forEach(fn => { try { const r = fn(lo, hi); if (Array.isArray(r)) out.push(...r.filter(e => e && e.start)); } catch (e) { console.error(e); } });
  return Pipes.run("px:events", out);
}
/** The overlay events on day d (all-day events by their end-exclusive range, timed ones by date). */
function pxEventsOn(d) {
  return pxAllEvents().filter(e => {
    if (e.allDay) { const endEx = e.end && e.end.length === 10 ? e.end : addDays(e.start, 1); return e.start <= d && d < endEx; }
    const ed = (e.end || e.start).slice(0, 10); return e.start.slice(0, 10) <= d && d <= ed;
  });
}
/** The date range the calendar views show (a week either side of the shown day or month). → {lo, hi} */
function pxCalRange() {
  const d = typeof calDay === "function" ? calDay() : today();
  const lo = typeof calMonthStart === "function" ? (calMonthStart() < addDays(d, -7) ? calMonthStart() : addDays(d, -7)) : addDays(d, -7);
  return { lo, hi: addDays(lo, 70) };
}
ACT["px-gcal-toggle"] = () => { S.settings.gcalOverlay = !S.settings.gcalOverlay; saveSettings(); if (S.settings.gcalOverlay && !PX.gcal.fetchedAt) PX.gcal.msg = I7s("Click Refresh to load your Google Calendar events."); scheduleRender(); pxRefresh(); };
ACT["px-gcal-refresh"] = async () => {
  if (PX.gcal.busy) return;
  PX.gcal.busy = true; PX.gcal.msg = ""; scheduleRender(); pxRefresh();
  const { lo, hi } = pxCalRange();
  try {
    const all = []; let token = null, pages = 0;
    do {
      const args = { startTime: `${lo}T00:00:00`, endTime: `${hi}T23:59:59`, pageSize: 250, orderBy: "startTime" }; if (token) args.pageToken = token;
      const p = await pxCall(GCAL_SERVER, "list_events", args);
      all.push(...pxArr(p, "events", "items")); token = p && p.nextPageToken; pages++;
    } while (token && pages < 4);
    PX.gcal.events = pxNormEvents(all); PX.gcal.fetchedAt = Date.now(); PX.gcal.range = { lo, hi };
    if (!S.settings.gcalOverlay) { S.settings.gcalOverlay = true; saveSettings(); }
    PX.gcal.msg = "";
  } catch (e) { PX.gcal.msg = pxErr(e, GCAL_SERVER, "The calendar overlay"); }
  finally { PX.gcal.busy = false; scheduleRender(); pxRefresh(); }
};
const pxEvLabel = e => `${e.allDay ? I7s("All day") : fmtTime(e.start.slice(11, 16))} · ${e.title} (${e.source || "Google Calendar"}, ${I7("readOnlyLc", "read-only")})`;
/** An overlay event as a chip (a link to Google Calendar when it has a safe URL). */
const pxEvChip = (e, cls = "gc-chip") => `<a class="${cls}" ${e.url && safeUrl(e.url) ? `href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer"` : ""} title="${esc(pxEvLabel(e))}" aria-label="${esc(pxEvLabel(e))}">${pxIc(PX_CALIC, "i mini")}${e.allDay ? "" : `<span class="tc-ct">${esc(typeof calShort === "function" ? calShort(calMinOf(e.start)) : e.start.slice(11, 16))}</span>`}<span class="gc-n">${esc(e.title)}</span></a>`;
/** The calendar toolbar's Google Calendar toggle and refresh buttons, with the last error. */
function pxGcalToolbar() {
  const on = !!S.settings.gcalOverlay; const g = PX.gcal;
  return `<span class="gc-tools"><button class="chip btnchip ${on ? "on" : ""}" data-act="px-gcal-toggle" aria-pressed="${on}" title="Show events from Google Calendar (read-only)">${pxIc(PX_CALIC, "i mini")}Google Calendar</button>${on ? `<button class="btn sm" data-act="px-gcal-refresh" ${g.busy ? "disabled" : ""}>${ic("review")}${g.busy ? "Loading…" : "Refresh"}</button>${g.fetchedAt ? `<span class="muted gc-when">${esc(pxT("gcal.events", { count: g.events.length }))} · fetched ${esc(new Date(g.fetchedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }))}</span>` : ""}` : ""}</span>`;
}
AFTER.push(meta => {
  if (meta.kind !== "calendar") return;
  const root = $("#viewBody .tcal"); if (!root) return;
  const tools = root.querySelector(".tc-tools"); if (tools && !tools.querySelector(".gc-tools")) tools.insertAdjacentHTML("beforeend", pxGcalToolbar());
  if (PX.gcal.msg && S.settings.gcalOverlay) root.querySelector(".tc-bar").insertAdjacentHTML("afterend", `<p class="px-msg gc-msg" role="status">${esc(PX.gcal.msg)}</p>`);
  if (!pxAllEvents().length) return;
  const mode = root.dataset.mode;
  if (mode === "month") {
    root.querySelectorAll(".tc-cell[data-cal-drop]").forEach(cell => { const evs = pxEventsOn(cell.dataset.calDrop); const box = cell.querySelector(".tc-chips"); if (!evs.length || !box) return; box.insertAdjacentHTML("beforeend", evs.slice(0, 2).map(e => pxEvChip(e)).join("") + (evs.length > 2 ? `<span class="tc-more gc-more">+${esc(pxT("gcal.events", { count: evs.length - 2 }))}</span>` : "")); });
    const dl = root.querySelector(".tc-daylist"); const evs = pxEventsOn(calDay());
    if (dl && evs.length) dl.insertAdjacentHTML("beforeend", `<div class="gc-day"><div class="lbl">${pxIc(PX_CALIC, "i mini")}Google Calendar</div>${evs.map(e => pxEvChip(e, "gc-row")).join("")}</div>`);
  } else if (mode === "schedule") {
    const missing = [];
    const start = calDay(), end = addDays(start, 59);
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const evs = pxEventsOn(d); if (!evs.length) continue;
      const sec = root.querySelector(`.tc-ag-day[data-day="${d}"] .list`);
      if (sec) sec.insertAdjacentHTML("beforeend", evs.map(e => pxEvChip(e, "gc-row")).join("")); else missing.push([d, evs]);
    }
    if (missing.length) root.querySelector(".tc-agenda").insertAdjacentHTML("beforeend", `<section class="gc-day"><div class="lbl">${pxIc(PX_CALIC, "i mini")}${esc(I7s("Other Google Calendar events"))}</div>${missing.map(([d, evs]) => evs.map(e => `<div class="gc-dated"><span class="muted mono">${esc(fmtDate(d))}</span>${pxEvChip(e, "gc-row")}</div>`).join("")).join("")}</section>`);
  } else {
    root.querySelectorAll(".tc-ad[data-cal-drop]").forEach(cell => { const evs = pxEventsOn(cell.dataset.calDrop).filter(e => e.allDay); if (evs.length) cell.insertAdjacentHTML("afterbegin", evs.map(e => pxEvChip(e)).join("")); });
    root.querySelectorAll("[data-cal-col]").forEach(col => {
      const d = col.dataset.calCol;
      pxEventsOn(d).filter(e => !e.allDay).forEach(e => {
        const sMin = e.start.slice(0, 10) < d ? 0 : calMinOf(e.start); const eMin = !e.end || e.end.slice(0, 10) > d ? 1440 : Math.max(sMin + 15, calMinOf(e.end) || sMin + 30);
        col.insertAdjacentHTML("beforeend", `<a class="gc-block" ${e.url && safeUrl(e.url) ? `href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer"` : ""} style="top:${sMin / 60 * CAL_HOUR}px;height:${Math.max(14, (eMin - sMin) / 60 * CAL_HOUR - 2)}px" title="${esc(pxEvLabel(e))}" aria-label="${esc(pxEvLabel(e))}">${pxIc(PX_CALIC, "i mini")}<span>${esc(e.title)}</span></a>`);
      });
    });
  }
});
document.addEventListener("pointerdown", e => { if (e.target.closest && e.target.closest(".gc-block,.gc-chip,.gc-row")) e.stopPropagation(); }, true);
/** The Google Calendar overlay Settings rows: what it shows, the switch and refresh. */
function pxGcalSettingsHTML() {
  const g = PX.gcal;
  return `<p class="muted" style="margin:0;font-size:12px">Show events from your Google Calendar in Trellis's calendar views. They're read-only and open in Google Calendar. Trellis's own reminder events are left out.</p>
    <div class="fl-inline"><label class="switch"><input type="checkbox" data-act-change="px-gcal-toggle" ${S.settings.gcalOverlay ? "checked" : ""}><span>Show Google Calendar</span></label><button type="button" class="btn sm" data-act="px-gcal-refresh" ${g.busy ? "disabled" : ""}>${ic("review")}${g.busy ? "Loading…" : "Refresh"}</button></div>
    ${g.fetchedAt ? `<p class="muted" style="margin:0;font-size:12px">${esc(pxT("gcal.events", { count: g.events.length }))} loaded at ${esc(pxWhen(g.fetchedAt))}.</p>` : ""}${g.msg ? pxMsg(g.msg, "err") : ""}`;
}

/* ======================================================================
   8. SETTINGS SECTIONS
   ====================================================================== */
SETTINGS_SECTIONS.push(
  { id: "sync", title: () => pxT("settings.sync"), html: pxSyncHTML },
  { id: "appearance", title: () => pxT("settings.appearance"), html: () => {
    const d = S.settings.density || "comfortable";
    return `<div class="fl-grid"><label>${esc(pxT("ix.density"))}<select class="ctl" data-act-change="px-density">${DENSITIES.map(x => `<option value="${x}" ${d === x ? "selected" : ""}>${esc(pxT("density." + x))}</option>`).join("")}</select></label>
      ${typeof ixLangPickerHTML === "function" ? ixLangPickerHTML() : `<label>Language<select class="ctl" data-act-change="px-lang">${(typeof I18n !== "undefined" ? I18n.languages() : [{ code: "en", name: "English" }]).map(l => `<option value="${esc(l.code)}" ${(S.settings.language || "en") === l.code ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label>`}</div>
      <p class="muted" style="margin:0;font-size:12px">${esc(I7("densityKeys", "Press {keys} ({mac} on a Mac) to cycle list density.", { keys: "\u0001", mac: "\u0002" })).replace("\u0001", '<span class="kbd">Ctrl+Shift+C</span>').replace("\u0002", '<span class="kbd">⌘⇧C</span>')}</p>`;
  } },
  { id: "ai", lazy: "ai", title: () => pxT("settings.ai"), html: () => `${CAP.sample ? "" : `<p class="muted" style="margin:0;font-size:12px">${esc(I7s("AI features appear when this page can ask Claude (open it in claude.ai)."))}</p>`}
    <label class="switch"><input type="checkbox" data-act-change="px-ai-suggest" ${S.settings.aiSuggest ? "checked" : ""} ${CAP.sample ? "" : "disabled"}><span>${esc(I7s("Suggest while typing"))}<div class="sub">${esc(I7s("After you pause in quick add, suggest contexts, tags and a time estimate from the ones you already use. Nothing is applied until you click a suggestion."))}</div></span></label>
    ${Lazy.loaded("ai") && DICT.ns && !DICT.hidden ? `<label class="switch"><input type="checkbox" data-act-change="px-dict-smart" ${S.settings.dictSmart ? "checked" : ""}><span>${esc(I7s("Smart parse dictation"))}<div class="sub">${esc(I7s("When you stop dictating into quick add, add the task straight away, reading dates, projects and priority from what you said."))}</div></span></label>` : ""}` },
  { id: "email", title: () => pxT("settings.email"), html: pxEmailHTML },
  { id: "gcal", title: () => pxT("settings.gcal"), html: pxGcalSettingsHTML },
);
ACT["px-ai-suggest"] = el => { S.settings.aiSuggest = !!el.checked; saveSettings(); };
ACT["px-lang"] = el => { S.settings.language = el.value; saveSettings(); if (typeof I18n !== "undefined") I18n.setLanguage(el.value); invalidateHeader(); render(); pxRefresh(); };

/* language + quick-add mic after each render */
AFTER.push(() => {
  if (typeof I18n !== "undefined" && S.settings.language && I18n.lang !== S.settings.language) { I18n.setLanguage(S.settings.language); }
  if (Lazy.loaded("ai")) { pxDictInject(); pxSuggestRender(); } // js/ai/speech-and-suggestions.js, in the "ai" Lazy group
});

addStyle(`
.gc-tools{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap}
.gc-when{font-size:12px}
.gc-msg{margin:-4px 0 10px}
.gc-chip{display:flex;align-items:center;gap:4px;width:100%;min-width:0;font-size:12px;line-height:1.3;padding:2px 5px;border-radius:5px;border:1px dashed var(--line);background:transparent;color:var(--muted);text-decoration:none}
.gc-chip .gc-n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.gc-chip:hover,.gc-row:hover,.gc-block:hover{color:var(--fg);border-color:var(--muted)}
.gc-more{font-size:11px;color:var(--muted)}
.gc-day{margin-top:10px;display:flex;flex-direction:column;gap:4px}
.gc-day .lbl{display:flex;align-items:center;gap:4px}
.gc-row{display:flex;align-items:center;gap:6px;padding:6px 8px;border:1px dashed var(--line);border-radius:8px;color:var(--muted);text-decoration:none;font-size:13px;min-width:0;overflow-wrap:anywhere}
.gc-dated{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.gc-block{position:absolute;left:1px;right:1px;z-index:0;display:flex;align-items:flex-start;gap:4px;overflow:hidden;padding:2px 5px;border-radius:6px;border:1px dashed var(--muted);background:color-mix(in srgb,var(--surface-2) 70%,transparent);color:var(--muted);font-size:11px;line-height:1.25;text-decoration:none}
.gc-block span{overflow:hidden;text-overflow:ellipsis}
@media (max-width:560px){.tc-cell .gc-chip{padding:0;height:6px;border:0;background:var(--muted);font-size:0;border-radius:3px;opacity:.5}.tc-cell .gc-chip svg{display:none}}
`);
