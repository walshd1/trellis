/* Settings → About → Debug log and Settings → Data → Recovery snapshots (prefix mg): the two sections' HTML and their buttons
 * (ACT dlog-toggle, dlog-view, dlog-copy, dlog-clear, rec-take, rec-del, rec-restore, att-orphans: unused attachment
 * cleanup). Recording the log, taking and restoring snapshots stay at start-up in js/io/recovery-snapshots.js, which shares
 * them through Lazy.ctx("mg-settings"). Loads lazily: the Lazy group "mg-settings" (js/io/recovery-snapshots.js), when Settings
 * first draws either section or one of their actions runs. Tests: test/mindwtr-gaps.smoke.js, test/r12.smoke.js. */
"use strict";
(function () {
  const MGX = LXP("mg.");
  const C = Lazy.ctx("mg-settings");
  const { DLOG_KEY, dlogOn, dlogRead, dlog, recList, recSave, recoverySnapshot, recRestore } = C;
  const fmtStamp = ms => new Date(ms).toISOString().replace("T", " ").slice(0, 19);
  /** The debug log as text, with the build and browser, for copying. */
  const dlogText = () => ["Trellis debug log", "Exported " + new Date().toISOString(), `Build: ${(window.TRELLIS_BUILD && window.TRELLIS_BUILD.version) || (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "page")} · ${window.TRELLIS_PLATFORM || "web page"}`, ""].concat(dlogRead().map(e => `${fmtStamp(e.at)} [${e.level}] ${e.msg}`)).join("\n");
  C["debuglog"] = () => {
    const n = dlogRead().length;
    return `<label class="switch"><input type="checkbox" data-act-change="dlog-toggle" ${dlogOn() ? "checked" : ""}><span>${esc(MGX("debugSwitch", "Record a debug log on this device"))}<div class="sub">${esc(MGX("debugSub", "Keeps the last 300 errors, warnings and sync or import events so you can attach them to a bug report. Task titles and notes are not recorded."))}</div></span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="dlog-view">${ic("list")}${esc(MGX("debugView", "View debug log"))} (${n})</button><button type="button" class="btn" data-act="dlog-copy" ${n ? "" : "disabled"}>${ic("copy")}${esc(MGX("debugCopy", "Copy log"))}</button><button type="button" class="btn" data-act="dlog-clear" ${n ? "" : "disabled"}>${ic("trash")}${esc(MGX("debugClear", "Clear log"))}</button></div>`;
  };
  ACT["dlog-toggle"] = el => { lpSet("debugLog", el.checked ? true : null); if (el.checked) dlog("info", "Debug log turned on"); refreshSettingsPage(); };
  ACT["dlog-view"] = () => openModal(`<h2>${esc(MGX("debugTitle", "Debug log"))}</h2><p class="sub">${esc(dlogOn() ? MGX("debugOnNow", "Recording on this device.") : MGX("debugOffNow", "Recording is off. Turn it on in Settings → About to collect entries."))}</p><pre class="mg-log" tabindex="0">${esc(dlogText())}</pre><div class="row-btns"><button class="btn" data-act="dlog-copy">${ic("copy")}${esc(MGX("debugCopy", "Copy log"))}</button><button class="btn" data-act="dlog-clear">${ic("trash")}${esc(MGX("debugClear", "Clear log"))}</button><button class="btn primary" data-act="close-modal">${esc(MGX("close", "Close"))}</button></div>`);
  ACT["dlog-copy"] = () => { const t = dlogText(); copyText(t, MGX("debugCopied", "Debug log copied")); };
  ACT["dlog-clear"] = () => { try { localStorage.removeItem(DLOG_KEY); } catch (e) { /* storage blocked: nothing was kept */ } toast(MGX("debugCleared", "Debug log cleared")); if (!$("#modalWrap").hidden && $("#modalWrap .mg-log")) ACT["dlog-view"](); refreshSettingsPage(); };
  C["recovery"] = () => {
    const list = recList().slice().reverse();
    const rows = list.map(s => `<div class="mg-rec"><div class="mg-rec-t"><b>${esc(s.label)}</b><span class="muted">${esc(new Date(s.at).toLocaleString())} · ${esc(I7p(s.counts.tasks, "task"))}, ${esc(I7p(s.counts.projects, "project"))}</span></div><span class="hstack"><button type="button" class="btn sm" data-act="rec-restore" data-v="${esc(s.id)}">${ic("history")}${esc(MGX("recRestore", "Restore"))}</button><button type="button" class="icon-btn sm" data-act="rec-del" data-v="${esc(s.id)}" aria-label="${esc(MGX("recDelete", "Delete snapshot"))}" title="${esc(MGX("recDelete", "Delete snapshot"))}">${ic("x")}</button></span></div>`).join("");
    return `<p class="muted" style="margin:0;font-size:12px">${esc(MGX("recSub", "Trellis saves a snapshot of your lists on this device before every import, restore, bulk delete and archive cleanup, and keeps the last 5. Restoring one first saves the current state, so you can go back again."))}</p>
      <div class="mg-recs">${rows || `<p class="muted" style="margin:0">${esc(MGX("recNone", "No snapshots yet."))}</p>`}</div>
      <div class="fl-inline"><button type="button" class="btn" data-act="rec-take">${ic("archive")}${esc(MGX("recTake", "Take a snapshot now"))}</button><button type="button" class="btn" data-act="att-orphans">${ic("clip")}${esc(MGX("orphTitle", "Clean up attachments"))}</button></div>
      ${MG.orphMsg ? `<p class="px-msg" role="status">${esc(MG.orphMsg)}</p>` : ""}`;
  };
  const MG = { orphMsg: "", evs: [] };
  ACT["rec-take"] = () => { if (Sandbox.active) { toast(MGX("recSandbox", "Snapshots are off in the sandbox.")); return; } recoverySnapshot("Manual snapshot"); toast(MGX("recSaved", "Snapshot saved")); refreshSettingsPage(); };
  ACT["rec-del"] = el => { recSave(recList().filter(s => s.id !== el.dataset.v)); refreshSettingsPage(); };
  ACT["rec-restore"] = el => twoClick(el, MGX("recConfirm", "Confirm: replace current data"), () => { recRestore(el.dataset.v); refreshSettingsPage(); });
  /* Attachment orphan cleanup: files on the self-hosted server or in the claude.ai asset store that no task references. */
  ACT["att-orphans"] = async () => {
    MG.orphMsg = MGX("orphBusy", "Looking for unused attachments…"); refreshSettingsPage();
    const refs = new Set(); /** @type {any[]} */ (Object.values(S.tasks)).concat(Object.values(S.projects)).forEach(o => (o.attachments || []).forEach(a => { refs.add(a.id); if (a.url) refs.add(a.url); }));
    try {
      const srv = emailInServer();
      if (srv) {
        const token = srv.P.secrets && srv.P.secrets.get ? await srv.P.secrets.get("selfhosted-token") : null;
        const f = srv.P.nativeFetch || fetch; const h = { Authorization: "Bearer " + token };
        const dry = await TrellisInbound.answer("server.api", await f(srv.url + "/v1/attachments/orphans", { method: "POST", headers: h }), null, { must: true });
        const n = (dry.orphans || []).length;
        if (n) await f(srv.url + "/v1/attachments/orphans", { method: "DELETE", headers: h });
        MG.orphMsg = n ? MGX("orphDone", "Removed {count} unused attachment files from your server.", { count: n }) : MGX("orphNone", "No unused attachments found.");
      } else if (CAP.assets && typeof CAP.assets.list === "function") {
        const list = await CAP.assets.list(); const items = Array.isArray(list) ? list : (list && (list.assets || list.items)) || [];
        const orphans = items.filter(a => a && a.id && !refs.has(a.id));
        for (const a of orphans) await CAP.assets.delete(a.id);
        MG.orphMsg = orphans.length ? MGX("orphDone2", "Removed {count} unused attachments.", { count: orphans.length }) : MGX("orphNone", "No unused attachments found.");
      } else MG.orphMsg = MGX("orphLocal", "Attachments on this device are stored inside their tasks, so nothing is left behind when a task is deleted.");
    } catch (e) { MG.orphMsg = MGX("orphFail", "Couldn't check attachments: {msg}", { msg: (e && e.message) || String(e) }); }
    dlog("info", "Attachment cleanup: " + MG.orphMsg); refreshSettingsPage();
  };

  addStyle(`
  .mg-log{max-height:50vh;overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;padding:10px;font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;word-break:break-word}
  .mg-recs{display:flex;flex-direction:column;gap:6px}
  .mg-rec{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--surface);flex-wrap:wrap}
  .mg-rec-t{display:flex;flex-direction:column;min-width:0} .mg-rec-t .muted{font-size:12px}
  `);
})();
