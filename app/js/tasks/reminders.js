/* Trellis reminders: multiple absolute/relative reminders (Vikunja), automatic start/due
   reminders with per-task mode and repeat-after-due (Mindwtr), timed planned dates (settings.remindAtPlanned), digests, in-page alerts,
   optional Google Calendar mirroring through the viewer's connector.
   Loads at start-up (an index.html script).
   ACT handlers: al-done, al-snooze, al-open, al-dismiss, al-go. Registers: Layer points: renderAlerts. Settings
     written: digestFired (not in SYNC_KEYS). Strings: lock.*.
   Tests: extension-order.smoke.js. */
"use strict";
const remDate = s => Engine.toDate(s);
const toLocal = d => stamp(d);
/** All reminder moments for a task: [{key (stable per reminder), at, label}]; Pipes "reminders:claim" / "reminders:times". */
function activeReminderTimes(t) {
  const own = Pipes.run("reminders:claim", null, t);
  return Pipes.run("reminders:times", own != null ? own : remTimes(t), t);
}
/** Every reminder time of an open task, as [{key, at, label, nag?}]: its absolute and relative reminders, then the default start / due / planned reminders its mode and the settings ask for (planned only with settings.remindAtPlanned on and no other reminder at that minute). Empty for a closed or deleted task, or mode "skip". */
function remTimes(t) {
  if (!t || t.deletedAt || !isOpen(t)) return [];
  const mode = t.remindMode || "default"; const st = S.settings; const out = [];
  if (mode === "skip") return out;
  (t.reminders || []).forEach(r => {
    if (r.type === "abs" && r.at) out.push({ key: r.id, at: r.at, label: "Reminder" });
    else if (r.type === "rel") {
      const base = t[r.anchor]; if (!base || !hasTime(base)) return;
      out.push({ key: r.id, at: toLocal(new Date(remDate(base).getTime() + (r.offsetMin || 0) * 60000)), label: relLabel(r) });
    }
  });
  const wantStart = mode === "send" || mode === "start" || (mode === "default" && st.remindAtStart !== false);
  const wantDue = mode === "send" || mode === "due" || (mode === "default" && st.remindAtDue !== false);
  if (wantStart && hasTime(t.start)) out.push({ key: "start", at: t.start, label: "Starts now" });
  if (wantDue && hasTime(t.due)) out.push({ key: "due", at: t.due, label: "Due now" });
  // a timed planned date (Todoist's date, OmniFocus' planned date): settings.remindAtPlanned, on in those tools' presets (C75d)
  const wantPlanned = (mode === "default" || mode === "send") && st.remindAtPlanned === true;
  if (wantPlanned && hasTime(t.planned) && !out.some(x => x.at === t.planned)) out.push({ key: "planned", at: t.planned, label: "Planned now" });
  if (t.nagMin && hasTime(t.due) && t.due <= nowStr()) {
    const step = t.nagMin * 60000; const dueMs = remDate(t.due).getTime();
    const k = Math.floor((wallNow().getTime() - dueMs) / step);
    if (k >= 1) out.push({ key: "nag", at: toLocal(new Date(dueMs + k * step)), label: "Still due" });
    out.push({ key: "nag-next", at: toLocal(new Date(dueMs + (k + 1) * step)), label: "Still due", nag: true });
  }
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
/** The alert label of a relative reminder ("30 min before due", "At start time"). */
function relLabel(r) {
  const m = Math.abs(r.offsetMin || 0); const unit = m % 1440 === 0 && m ? `${m / 1440} day${m === 1440 ? "" : "s"}` : m % 60 === 0 && m ? `${m / 60} hour${m === 60 ? "" : "s"}` : `${m} min`;
  return r.offsetMin === 0 ? `At ${r.anchor} time` : `${unit} ${r.offsetMin < 0 ? "before" : "after"} ${r.anchor === "due" ? "due" : r.anchor}`;
}
/** Live tasks of every workspace (js/projects/workspaces.js): reminders and digests fire whichever workspace is open. */
const remTasks = () => (typeof allWorkspacesData === "function" ? allWorkspacesData().tasks : Object.values(S.tasks)).filter(t => !t.deletedAt);
function remindersChanged(t) { if (S.settings.gcal) calSync(t); scheduleRender(); }

/* ---------- alert engine ---------- */
/** Fires due reminders and digests. Nothing in the sandbox: the check is in checkRemindersNow itself, so every caller (js/core/main.js's
 *  timers hold checkRemindersNow, visibilitychange and js/tasks/date-only-reminders.js call checkReminders) stops there. */
function checkReminders() { checkRemindersNow(); }
/** The reminder tick: fires each reminder that came due in the last week and has not fired yet (marks it in t.firedKeys, saves the task, shows the alert), then the daily digests. Nothing before the app is ready or in the sandbox. */
function checkRemindersNow() {
  if (!S.ready || Sandbox.active) return;
  const now = nowStr(); const weekAgo = toLocal(new Date(wallNow().getTime() - 7 * 864e5));
  remTasks().forEach(t => {
    const due = activeReminderTimes(t).filter(x => !x.nag && x.at <= now && x.at >= weekAgo && !(t.firedKeys || {})[`${x.key}@${x.at}`]);
    if (!due.length) return;
    t.firedKeys = t.firedKeys || {}; due.forEach(x => { t.firedKeys[`${x.key}@${x.at}`] = true; });
    saveTask(t); fireReminder(t, due[due.length - 1]);
  });
  checkDigests();
}
/** Show one reminder: replaces the task's alert card, chimes and sends a system notification (with the task's workspace when it is not the current one). */
function fireReminder(t, x) {
  S.alerts = S.alerts.filter(a => a.id !== t.id);
  S.alerts.push({ type: "task", id: t.id, at: x.at, label: x.label });
  renderAlerts(); chime(); const ws = typeof wsTaskHint === "function" ? wsTaskHint(t) : "";
  sysNotify(`${x.label}: ${t.title}`, (t.due ? "Due " + fmtWhen(t.due) : "Trellis Tasks") + (ws ? " · " + ws : ""), t.id);
}
/** Fire today's morning / evening / weekly digests whose time has come, once each per day (settings.digestFired, pruned after a week): an alert card, a chime and a system notification. */
function checkDigests() {
  const d = S.settings.digests || {}; const T = today(); const hm = nowStr().slice(11, 16);
  S.settings.digestFired = S.settings.digestFired || {};
  const fire = (kind, title, body) => { const k = `${T}:${kind}`; if (S.settings.digestFired[k]) return; S.settings.digestFired[k] = true; Object.keys(S.settings.digestFired).forEach(x => { if (x < addDays(T, -7)) delete S.settings.digestFired[x]; }); saveSettings(); S.alerts.push({ type: "digest", kind, title, body }); renderAlerts(); chime(); sysNotify(title, body); };
  const c = ctx(); const ts = remTasks();
  if (d.morning && hm >= d.morning) {
    const dueToday = ts.filter(t => isOpen(t) && t.due && dateOf(t.due) === T).length, overdue = ts.filter(t => isOpen(t) && t.due && dateOf(t.due) < T).length, foc = ts.filter(t => VS(t, "focused") && isOpen(t)).length;
    fire("morning", "Morning briefing", `${dueToday} due today · ${overdue} overdue · ${foc} in Today's Focus`);
  }
  if (d.evening && hm >= d.evening) { const doneToday = (S.settings.log || {})[T] || 0; const inbox = ts.filter(t => t.status === "inbox").length; fire("evening", "Evening review", `${doneToday} completed today · ${inbox} in your inbox to clarify`); }
  if (d.weeklyDay !== "" && d.weeklyDay != null && +d.weeklyDay === wallNow().getDay() && hm >= (d.weeklyTime || "17:00") && S.settings.lastReview !== T) fire("weekly", "Time for your weekly review", "Clear your inbox, check your projects and plan the week ahead.");
}
/** Snooze a task's reminder for v minutes, or until 09:00 tomorrow (v "tomorrow"): adds a snooze reminder, drops past ones, saves, clears the alert and toasts. */
function snooze(t, v) {
  const at = v === "tomorrow" ? `${addDays(today(), 1)}T09:00` : toLocal(new Date(wallNow().getTime() + (+v) * 60000));
  t.reminders = (t.reminders || []).concat([{ id: newId(), type: "abs", at, snooze: true }]);
  t.reminders = t.reminders.filter(r => !(r.snooze && r.at < nowStr()));
  saveTask(t); remindersChanged(t); S.alerts = S.alerts.filter(a => a.id !== t.id); renderAlerts(); toast(I7("t.Snoozeduntil", "Snoozed until {v}", { v: fmtWhen(at) }));
}
function renderAlerts() { return Layers.run("renderAlerts", renderAlertsBase, arguments, this); }
RENDER_PARTS.push(renderAlerts); // drawn in every render (js/core/ui-render.js renderNow)
/** Draw #alerts from S.alerts (digest and task cards with Done / Snooze / Open buttons), dropping alerts of tasks that are closed or gone. renderAlerts adds the ALERT_AFTER entries on top. */
function renderAlertsBase() {
  const el = $("#alerts"); if (!el) return;
  S.alerts = S.alerts.filter(a => a.type !== "task" || (S.tasks[a.id] && isOpen(S.tasks[a.id])));
  el.innerHTML = S.alerts.map((a, i) => {
    if (a.type === "digest") return `<div class="alert" role="alert"><div class="a-k">${ic("bell")}${esc(a.title)}</div><div>${esc(a.body)}</div><div class="a-btns">${a.kind === "weekly" ? `<button class="btn sm primary" data-act="al-go" data-v="review" data-i="${i}">Start review</button>` : a.kind === "evening" ? `<button class="btn sm primary" data-act="al-go" data-v="daily" data-i="${i}">Daily review</button>` : `<button class="btn sm primary" data-act="al-go" data-v="focus" data-i="${i}">Open Focus</button>`}<span style="flex:1"></span><button class="icon-btn" data-act="al-dismiss" data-i="${i}" aria-label="Dismiss">${ic("x")}</button></div></div>`;
    const t = S.tasks[a.id]; const wsN = typeof wsTaskHint === "function" ? wsTaskHint(t) : ""; const missed = wallNow().getTime() - remDate(a.at).getTime() > 30 * 60000;
    return `<div class="alert ${missed ? "missed" : ""}" role="alert"><div class="a-k">${ic("bell")}${missed ? "Missed · " + esc(fmtWhen(a.at)) : esc(a.label)}</div><div class="a-t">${esc(t.title)}</div>${wsN ? `<div class="row-meta a-ws"><span>${ic("folder")}${esc(wsN)}</span></div>` : ""}${t.due ? `<div class="row-meta"><span>${ic("today")}Due ${fmtWhen(t.due)}</span></div>` : ""}
      <div class="a-btns"><button class="btn sm primary" data-act="al-done" data-id="${t.id}">${ic("check")}Done</button><button class="btn sm" data-act="al-snooze" data-id="${t.id}" data-v="10">10 min</button><button class="btn sm" data-act="al-snooze" data-id="${t.id}" data-v="60">1 hour</button><button class="btn sm" data-act="al-snooze" data-id="${t.id}" data-v="tomorrow">Tomorrow</button><button class="btn sm" data-act="al-open" data-id="${t.id}">Open</button><span style="flex:1"></span><button class="icon-btn" data-act="al-dismiss" data-i="${i}" aria-label="Dismiss reminder">${ic("x")}</button></div></div>`;
  }).join("");
  const n = S.alerts.length; const want = n ? `(${n}) Trellis Tasks` : "Trellis Tasks"; if (document.title !== want) document.title = want;
  ALERT_AFTER.forEach(f => { try { f(el); } catch (e) { console.error(e); } });
}
ACT["al-done"] = (el, e, c) => { S.alerts = S.alerts.filter(a => a.id !== c.id); completeTask(c.id); renderAlerts(); };
ACT["al-snooze"] = (el, e, c) => c.task && snooze(c.task, c.v);
ACT["al-open"] = (el, e, c) => { S.alerts = S.alerts.filter(a => a.id !== c.id); renderAlerts(); openDrawer(c.id); };
ACT["al-dismiss"] = el => { S.alerts.splice(+el.dataset.i, 1); renderAlerts(); };
ACT["al-go"] = el => { S.alerts.splice(+el.dataset.i, 1); renderAlerts(); go(el.dataset.v); };

let AC = null;
document.addEventListener("pointerdown", () => { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); else if (AC.state === "suspended") AC.resume(); } catch (e) { /* no sound here */ } }, { capture: true });
/* Sounds by kind: Sound.play(kind, opts); js/tasks/break-and-done-sounds.js sets SOUNDS.chime (a rising pitch). */
const SOUNDS = {
  chime() {
    if (!S.settings.sound || !AC) return;
    try { const t0 = AC.currentTime; [[784, 0], [1175, 0.16], [1568, 0.32]].forEach(([f, dt]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.22, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.7); o.connect(g); g.connect(AC.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.75); }); } catch (e) { /* no sound here */ }
  },
};
const Sound = { play: (kind, o) => (SOUNDS[kind] ? SOUNDS[kind](o) : undefined) };
function chime(o) { return Sound.play("chime", o); /* o.pitch raises every note (SOUNDS.chime of js/tasks/break-and-done-sounds.js) */ }
/** taskId: clicking the notification opens the task (switching workspace if needed, js/integrations/plugins.js wraps openDrawer).
 *  Hooks "notify:show" ({title, body, taskId}) may show it another way and return false (the installed app shows it through
 *  its service worker with Done / Snooze, js/platform/pwa-plus.js). */
function sysNotify(title, body, taskId) { ({ title, body } = Pipes.run("notify:text", { title, body }, taskId)); if (isLocked()) { title = "Trellis"; body = L("lock.notif"); taskId = null; } if (!Hooks.ask("notify:show", { title, body, taskId })) return; try { if (window.Notification && Notification.permission === "granted") { const n = new Notification(title, { body }); if (taskId) n.onclick = () => { try { window.focus(); } catch (e) { /* the browser refused the window */ } if (S.tasks[taskId]) openDrawer(taskId); }; } } catch (e) { /* no system notifications */ } }

/* ---------- Google Calendar mirroring ---------- */
const GCAL = "Google Calendar"; let MCP; const calBusy = {}, calAgain = {};
/** claude.ai's MCP capability (window.claude.use("mcp")), asked once; null outside claude.ai or when refused. */
async function getMcp() { if (MCP !== undefined) return MCP; try { MCP = window.claude && window.claude.use ? await window.claude.use("mcp") : null; } catch (e) { MCP = null; } return MCP; }
function setCalStatus(s) { S.calStatus = s; const el = $("#gcalStatus"); if (el) el.textContent = s; }
/** Show a Google Calendar sync failure in plain words (reconnect, add the connector, allow it, blocked by the organization, or the raw message) in the calendar status line. */
function calError(e) {
  const c = e && e.code;
  const msg = c === "needs_reauth" ? "Reconnect Google Calendar in claude.ai Settings → Connectors to keep syncing reminders."
    : c === "server_not_connected" ? "Add the Google Calendar connector in claude.ai Settings → Connectors to sync reminders."
    : (c === "not_in_manifest" || c === "approval_required") ? "Google Calendar isn't allowed for this page yet. Allow it when claude.ai asks, or from the page's permissions."
    : c === "blocked_by_policy" ? "Your organization blocks Google Calendar here. Reminders still show in this page."
    : c === "selection_required" ? "Choose which Google Calendar connector to use when claude.ai asks."
    : "Couldn't reach Google Calendar just now. Reminders still work in this page.";
  setCalStatus(msg); if (S._lastCalErr !== msg) toast(msg); S._lastCalErr = msg;
}
/** The event id in a Google Calendar connector reply, whatever its shape (payload object, nested event, or text), or null. */
function extractEventId(r) {
  const p = r && r.payload !== undefined ? r.payload : r;
  const pick = o => o && typeof o === "object" ? (o.eventId || o.id || (o.event && (o.event.id || o.event.eventId)) || null) : null;
  const id = pick(p); if (id && typeof id === "string") return id;
  let s = typeof p === "string" ? p : ""; try { if (!s) s = JSON.stringify(r); } catch (e) { /* not plain data: no id in it */ }
  const mm = s.match(/"eventId"\s*:\s*"([^"]+)"/) || s.match(/"id"\s*:\s*"([A-Za-z0-9_]{6,})"/) || s.match(/event ?id[=: ]+([A-Za-z0-9_]{6,})/i);
  return mm ? mm[1] : null;
}
/** Delete every calendar event of a task's reminders (t.calEvents) and forget them. */
function calDeleteAll(t) { const ev = t.calEvents || {}; Object.values(ev).forEach(v => { const id = typeof v === "string" ? v : v && v.id; if (id) calDelete(id); }); t.calEvents = {}; }
/** Delete one Google Calendar event by id through the connector (only while Google Calendar sync is on); a failure is shown, because nothing tries again. */
async function calDelete(eid) { if (!S.settings.gcal) return; const m = await getMcp(); if (!m) return; try { await m.callTool(GCAL, "delete_event", { eventId: eid, notificationLevel: "NONE" }); } catch (e) { toast(LX("rem.calLeft", "A reminder couldn't be removed from Google Calendar. If it is still there, delete it there.")); } }
/** Reconcile a task's future reminder moments with Google Calendar events (one event per reminder). */
async function calSync(task) {
  if (!S.settings.gcal || !task) return;
  const id = task.id;
  if (calBusy[id]) { calAgain[id] = true; return; }
  calBusy[id] = true;
  try {
    const m = await getMcp();
    if (!m) { setCalStatus("Google Calendar can't be reached from this view. Open the page on claude.ai to sync reminders."); return; }
    const t = S.tasks[id] || task;
    const want = {}; activeReminderTimes(S.tasks[id]).filter(x => !x.nag && x.key !== "nag" && x.at > nowStr()).forEach(x => { want[x.key] = x; });
    const have = Object.assign({}, t.calEvents || {});
    let changed = false;
    for (const [k, v] of Object.entries(have)) {
      const evId = typeof v === "string" ? v : v && v.id;
      if (!want[k]) { if (evId) { try { await m.callTool(GCAL, "delete_event", { eventId: evId, notificationLevel: "NONE" }); } catch (e) { if (!(e && e.code === "tool_error")) throw e; } } delete have[k]; changed = true; }
    }
    for (const [k, x] of Object.entries(want)) {
      const cur = have[k]; const evId = typeof cur === "string" ? cur : cur && cur.id;
      if (cur && typeof cur === "object" && cur.at === x.at) continue;
      const st = remDate(x.at);
      const body = { summary: `${x.label === "Reminder" ? "Reminder" : x.label}: ${t.title}`.slice(0, 250), startTime: toLocal(st) + ":00", endTime: toLocal(new Date(st.getTime() + 15 * 60000)) + ":00",
        description: `From Trellis Tasks.${t.due ? ` Due ${fmtWhen(t.due)}.` : ""}${t.notes ? "\n\n" + t.notes.slice(0, 1500) : ""}`, overrideReminders: [{ method: "popup", minutes: 0 }], availability: "AVAILABILITY_FREE", notificationLevel: "NONE" };
      let done = false;
      if (evId) { try { await m.callTool(GCAL, "update_event", Object.assign({ eventId: evId }, body)); have[k] = { id: evId, at: x.at }; done = true; } catch (e) { if (!(e && e.code === "tool_error")) throw e; } }
      if (!done) { const r = await m.callTool(GCAL, "create_event", body); const eid = extractEventId(r); if (eid) have[k] = { id: eid, at: x.at }; else setCalStatus("Added to Google Calendar, but Trellis couldn't read the event back, so later changes may add a second event."); }
      changed = true;
    }
    const live = S.tasks[id];
    if (changed && live) { live.calEvents = have; saveTask(live); }
    setCalStatus("Synced with Google Calendar.");
  } catch (e) { calError(e); }
  finally { calBusy[id] = false; if (calAgain[id]) { delete calAgain[id]; calSync(S.tasks[id] || task); } }
}
/** Settings → Sync all now: puts the upcoming reminders of every task on Google Calendar one task at a time, with progress in the status line. */
async function gcalSyncAll(btn) {
  if (!S.settings.gcal) { setCalStatus("Turn on Google Calendar first."); return; }
  const list = remTasks().filter(t => activeReminderTimes(t).some(x => !x.nag && x.at > nowStr()));
  if (!list.length) { setCalStatus("No upcoming reminders to sync."); return; }
  if (btn) btn.disabled = true; let n = 0;
  for (const t of list) { setCalStatus(`Syncing ${++n} of ${list.length}…`); await calSync(t); }
  if (btn) btn.disabled = false; setCalStatus(`Synced reminders for ${list.length} task${list.length > 1 ? "s" : ""}.`);
}
