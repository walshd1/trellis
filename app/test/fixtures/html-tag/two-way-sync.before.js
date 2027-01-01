/* Fixture for app/test/html-tag.smoke.js (HT-53): js/calendar/two-way-sync.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Two-way calendar sync with Google or Outlook (prefix gx).
 * Providers: Outlook (Microsoft Graph), Google Calendar through the claude.ai connector ("gcal"), or Google Calendar signed in
 * directly ("google": js/calendar/google-calendar.js, loaded first in the same group).
 * Loads lazily: the Lazy group "calsync" (registered by js/sync/auto-sync.js, featCalSync), at start-up once sync is switched on
 * (settings gxCal.on: eagerWhen), else when its Settings section (gx-cal, GXUI._h.calHTML) is drawn.
 * ACT handlers: gx-cal-on, gx-cal-provider, gx-cal-id, gx-cal-inbox, gx-cal-import, gx-cal-auto, gx-cal-proj,
 *   gx-cal-sync. Registers: Hooks: task:saved (its Pipes gcal:raw filter is in js/sync/auto-sync.js, at start-up). Settings written: gxCal (not in SYNC_KEYS). Strings:
 *   w5d.*.
 * Tests: integrations-extra.smoke.js, wave9-data.smoke.js.
 */
"use strict";
(function () {
  if (!window.GXUI) return;
  const W = GXUI;
  const { IT, accountHTML, acct, apps, authFor, direct, errText, getMcp, liveProjects, msgHTML, net, refresh, say, sw, when } = W._h;
  /* ---------------- Two-way calendar sync (Todoist 96 / 97, TickTick 68) ---------------- */
  const calCfg = () => S.settings.gxCal || {};
  const calCfgW = patch => { setSetting("gxCal", Object.assign({}, calCfg(), patch)); };
  /** The calendar adapter of the chosen provider: Outlook through Microsoft Graph, Google Calendar signed in directly, else the claude.ai connector. */
  function calAdapter() {
    const c = calCfg();
    if (c.provider === "google" && W.gcalDirect) return W.gcalDirect(c);
    if (c.provider === "outlook") return GX.cal.graphAdapter({ fetch: net(), auth: authFor("gxMs", "microsoft"), base: acct("gxMs").graphBase || undefined, calendarId: c.calendarId || "", timeZone: S.settings.timeZone || undefined });
    return GX.cal.gcalAdapter({ mcp: getMcp, calendarId: c.calendarId || "" });
  }
  let calQuiet = false;
  /** Run two-way calendar sync once through GX.cal.run (manual: report progress and errors in Settings) and record its last result. */
  async function calSyncNow(manual) {
    const c = calCfg(); if (W.busy.cal) return;
    if (!c.on) { if (manual) say("cal", IT("calOff", "Turn on two-way calendar sync first."), "err"); return; }
    W.busy.cal = true; if (manual) say("cal", IT("syncing", "Syncing…"));
    const service = c.provider === "outlook" ? "Outlook" : "Google Calendar"; // gcal (connector) and google (signed in directly)
    try {
      const r = await GX.cal.run({
        adapter: calAdapter(), tasks: Object.values(S.tasks), projects: S.projects, cfg: c, now: wallNow(),
        apply: {
          get: id => S.tasks[id],
          patch: (id, patch) => { calQuiet = true; try { updateTask(id, patch, { by: "calendar" }); } finally { calQuiet = false; } },
          setMap: (id, m) => { const t = S.tasks[id]; if (!t) return; if (m) t.gxCal = m; else delete t.gxCal; calQuiet = true; try { saveTask(t); } finally { calQuiet = false; } },
          create: f => { calQuiet = true; try { return createTask(f, { by: "calendar" }); } finally { calQuiet = false; } },
        },
      });
      W.calRuns++; W.last.cal = r; calCfgW({ lastRun: Date.now(), lastResult: r, consent: true });
      const parts = IT("calResult", "{created} added to the calendar, {updatedRemote} updated there, {updatedLocal} updated here, {deletedRemote} removed, {imported} imported", r);
      say("cal", parts + (r.conflicts ? " · " + IT("calConflicts", "{count} conflicts (newest change kept)", { count: r.conflicts }) : "") + (r.errors.length ? " · " + IT("calErrors", "{count} failed", { count: r.errors.length }) : "") + ".", r.errors.length ? "err" : "ok");
    } catch (e) { W.last.calErr = e; say("cal", errText(e, service), "err"); }
    finally { W.busy.cal = false; refresh(); scheduleRender(); }
  }
  W.calSyncNow = calSyncNow;
  let calTimer = null;
  /** A task changed: when automatic sync is on and agreed to and the task syncs, sync again after the debounce. */
  function calEdited(t) {
    if (calQuiet || !t) return; const c = calCfg(); if (!c.on || !c.auto || !c.consent) return;
    if (!(t.gxCal || GX.cal.eligible(t, c, S.projects))) return;
    clearTimeout(calTimer); calTimer = setTimeout(() => calSyncNow(false), W.calDebounceMs || 20000);
  }
  Hooks.on("task:saved", ({ t }) => { try { calEdited(t); } catch (e) {} });
  setInterval(() => { const c = calCfg(); if (c.on && c.auto && c.consent && !document.hidden && Date.now() - (c.lastRun || 0) >= 15 * 60000) calSyncNow(false); }, 60000);
  /** Settings → Two-way calendar sync: provider, calendar, projects, inbox for new events, automatic sync, Sync now and the last result. */
  function calHTML() {
    const c = calCfg(); const r = c.lastResult;
    const gcalOk = !apps() && !!(window.claude && window.claude.use);
    return `<p class="muted gx-note">${esc(IT("calSub", "Tasks with a date in the projects you choose become calendar events. Edits on either side carry over: move or rename the event and the task follows; change the task and the event follows. When both changed, the newest change wins. Completing or deleting a task removes its event; deleting the event removes the task's date."))} ${esc(IT("calOwn", "An event that was in the calendar before its task is never deleted by Trellis."))}</p>
      ${sw("gx-cal-on", !!c.on, IT("calOn", "Two-way calendar sync"), "")}
      <div class="fl-grid"><label>${esc(IT("calWith", "Calendar"))}<select class="ctl" data-act-change="gx-cal-provider"><option value="gcal" ${c.provider !== "outlook" && c.provider !== "google" ? "selected" : ""}>${esc(IT("gcalConn", "Google Calendar (claude.ai connector)"))}${gcalOk ? "" : " — " + esc(IT("claudeOnly", "claude.ai only"))}</option><option value="google" ${c.provider === "google" ? "selected" : ""}>${esc(IT("gcDirect", "Google Calendar (sign in with Google)"))}${direct() ? "" : " — " + esc(IT("gcAppsOnly", "apps and web page"))}</option><option value="outlook" ${c.provider === "outlook" ? "selected" : ""}>${esc(direct() ? LX("w5d.outlookDirect", "Outlook / Microsoft 365") : IT("outlookGraph", "Outlook / Microsoft 365 (apps)"))}</option></select></label>
        <label>${esc(IT("calId", "Calendar ID (empty = main calendar)"))}<input class="ctl" data-act-change="gx-cal-id" value="${esc(c.calendarId || "")}" placeholder="primary" spellcheck="false"></label></div>
      <div class="gx-projs" role="group" aria-label="${esc(IT("calProjects", "Projects that sync"))}"><div class="lbl">${esc(IT("calProjects", "Projects that sync"))}</div>
        <label class="switch"><input type="checkbox" data-act-change="gx-cal-inbox" ${c.inbox ? "checked" : ""}><span>${esc(IT("noProject", "Tasks without a project"))}</span></label>
        ${liveProjects().map(p => `<label class="switch"><input type="checkbox" data-act-change="gx-cal-proj" data-v="${esc(p.id)}" ${p.gxCalSync ? "checked" : ""}><span>${esc(p.name)}</span></label>`).join("")}</div>
      ${sw("gx-cal-import", !!c.importNew, IT("calImport", "Turn new events in this calendar into tasks"), IT("calImportSub", "Use a calendar of its own for this (set its ID above), or every meeting becomes a task."))}
      ${sw("gx-cal-auto", !!c.auto, IT("calAuto", "Sync automatically"), IT("calAutoSub", "Every 15 minutes and shortly after you change a synced task, while Trellis is open (on claude.ai after the first sync you start)."))}
      <div class="fl-inline"><button type="button" class="btn primary" data-act="gx-cal-sync" ${W.busy.cal || !c.on ? "disabled" : ""}>${esc(W.busy.cal ? IT("syncing", "Syncing…") : IT("syncNow", "Sync now"))}</button><span class="muted">${esc(IT("lastRun", "Last run: {when}", { when: when(c.lastRun) }))}</span></div>
      ${c.provider === "outlook" ? accountHTML("gxMs", "microsoft", "Microsoft") : c.provider === "google" && W.gcalDirectHTML ? W.gcalDirectHTML() : ""}${msgHTML("cal")}
      <p class="muted gx-note">${esc(IT("calCaldav", "Apple Calendar / Reminders, Thunderbird, DAVx5 and Tasks.org: add your Trellis Sync server as a CalDAV account (address https://your-server/dav/, your sync token as the password)."))}</p>`;
  }
  ACT["gx-cal-on"] = el => calCfgW({ on: !!el.checked });
  ACT["gx-cal-provider"] = el => { calCfgW({ provider: el.value }); refresh(); };
  ACT["gx-cal-id"] = el => calCfgW({ calendarId: el.value.trim() });
  ACT["gx-cal-inbox"] = el => calCfgW({ inbox: !!el.checked });
  ACT["gx-cal-import"] = el => calCfgW({ importNew: !!el.checked });
  ACT["gx-cal-auto"] = el => calCfgW({ auto: !!el.checked });
  ACT["gx-cal-proj"] = el => { const p = S.projects[el.dataset.v]; if (!p) return; p.gxCalSync = !!el.checked; saveProject(p); };
  ACT["gx-cal-sync"] = () => calSyncNow(true);
  Object.assign(W._h, { calHTML });
})();
