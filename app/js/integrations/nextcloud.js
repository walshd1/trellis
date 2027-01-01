/* Nextcloud, other CalDAV accounts (Open-Xchange / OX App Suite …), Nextcloud Talk and Matrix notices, and the openDesk /
 * La Suite checklist, through the Trellis Sync server (wave Q; prefix qnc, strings qnc.*). The Lazy group "nextcloud"
 * (registered by js/integrations/automation.js; no Features switch), loaded on first use: its Settings section (qnc-nextcloud)
 * or the task menu's "Link a Nextcloud file". Everything runs on the server (server/src/int-nextcloud.js): this page never
 * sees an app password, a bot secret or an access token after it is sent once.
 *   - Connect: Nextcloud Login Flow v2. The server asks Nextcloud for a sign-in page; this page opens it; the person approves
 *     Trellis there; the server polls until Nextcloud hands it an app password.
 *   - Per calendar: Off, Tasks (two-way with a project) or Calendar events (dated tasks of chosen projects, two-way).
 *   - Files: the task menu links a Nextcloud file (a private /f/ link, or a public share link).
 *   - Backups to a Nextcloud folder, Nextcloud Deck as a task source, Talk and Matrix reminders and digest.
 * ACT handlers: qnc-load, form:qnc-login, form:qnc-caldav, qnc-mode, qnc-proj, qnc-evproj, qnc-evinbox, qnc-auto, qnc-sync,
 *   qnc-discover, qnc-deck, qnc-del, qnc-bk-on, form:qnc-bk, qnc-bk-now, form:qnc-talk, form:qnc-mx, qnc-chat-test,
 *   qnc-chat-off, qnc-pick-dir, qnc-pick-file. Globals on W10IUI: qncHTML, qncPick. Docs: docs/integrations/nextcloud.md.
 * Markup is built with the html tag (js/core/html-tag.js).
 * Tests: test/nextcloud.smoke.js, server/test/nextcloud.test.js, test/html-tag.smoke.js (HT-41). */
"use strict";
(function () {
  if (!globalThis.W10IUI || !W10IUI._h) return;
  const W = W10IUI;
  const { META, api, artifact, errMsg, msgHTML, refresh, say } = W._h;
  const L = LXP("qnc.");
  const { html, raw } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const Q = W.qnc = W.qnc || { data: null, chat: null, suites: null, busy: false, flow: null, pick: null };
  const enc = encodeURIComponent;
  /** Remember on this device whether a Nextcloud account is connected (the task menu shows "Link a Nextcloud file" only then). */
  const flag = () => { try { META().set("qncFiles", !!(Q.data && Q.data.accounts.some(a => a.files))); } catch (e) { /* no meta */ } };
  /** Fetch the accounts, chat settings and suite checklist from the server, then redraw. */
  async function reload() {
    Q.data = await api("GET", "/v1/nextcloud");
    try { Q.chat = await api("GET", "/v1/chat-notify"); Q.suites = await api("GET", "/v1/suites"); } catch (e) { /* older server parts */ }
    flag(); refresh();
  }
  const acct = id => (Q.data && Q.data.accounts.find(a => a.id === id)) || null;
  /** Project options for a select, with a blank first entry. */
  const projOpts = (sel, blank) => html`<option value="">${blank}</option>${Object.values(S.projects || {}).filter(p => !p.deletedAt && p.status !== "archived").sort((a, b) => String(a.name).localeCompare(String(b.name))).map(p => html`<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${p.name}</option>`)}`;
  const when = ms => (ms ? new Date(ms).toLocaleString() : L("never", "never"));
  /** One line saying what the last sync did (or why it failed). */
  function resultText(r) {
    if (!r) return "";
    if (r.error) return L("syncErr", "Last sync failed: {e}", { e: r.error });
    const t = (r.tasks || []).reduce((n, x) => ({ in: n.in + (x.created || 0) + (x.updated || 0), out: n.out + (x.createdRemote || 0) + (x.pushed || 0), c: n.c + (x.conflicts || 0) }), { in: 0, out: 0, c: 0 });
    const e = r.events && !r.events.error ? (r.events.created || 0) + (r.events.updatedRemote || 0) + (r.events.updatedLocal || 0) : 0;
    const waits = (r.tasks || []).filter(x => x.paused).map(x => x.calendar).join(", "), held = (r.tasks || []).reduce((n, x) => n + (x.held || 0), 0), gone = (r.events && r.events.missing) || 0;
    const notes = (waits ? " " + L("paused", "{names} waits: its project was deleted or archived. Nothing on the server was changed. Choose another project for it, or restore the old one.", { names: waits }) : "")
      + (held ? " " + L("held", "{n} tasks are missing from the server at once. They are kept here until the next sync finds the same.", { n: held }) : "")
      + (gone ? " " + L("evMissing", "{n} events are missing from the calendar at once. Their tasks keep their dates; untick their project, sync, and tick it again to add the events back.", { n: gone }) : "");
    return L("syncRes", "Tasks: {in} in, {out} out, {c} conflicts (newest kept). Calendar events: {e} changed.", Object.assign(t, { e })) + notes;
  }
  /** One account: its calendars and their modes, events, sync, Deck, backups and disconnect. */
  function acctHTML(a) {
    const evCal = a.calendars.find(c => c.mode === "events");
    const cals = a.calendars.length ? a.calendars.map(c => {
      const modes = [["off", L("mOff", "Off")]].concat(c.comps.includes("VTODO") ? [["tasks", L("mTasks", "Tasks (two-way)")]] : [], c.comps.includes("VEVENT") ? [["events", L("mEvents", "Calendar events (two-way)")]] : []);
      return html`<div class="fl-inline qnc-cal"><span class="qnc-dot" style="background:${c.color || "#888"}"></span><b>${c.name}</b>
        <select class="ctl sm" data-act-change="qnc-mode" data-v="${a.id}" data-u="${c.url}" aria-label="${L("modeFor", "What {name} does", { name: c.name })}">${modes.map(([v, t]) => html`<option value="${v}" ${c.mode === v ? "selected" : ""}>${t}</option>`)}</select>
        ${c.mode === "tasks" ? html`<select class="ctl sm" data-act-change="qnc-proj" data-v="${a.id}" data-u="${c.url}" aria-label="${L("projFor", "Project for {name}", { name: c.name })}">${projOpts(c.projectId, L("projNew", "A project named after the list"))}</select>` : ""}</div>`;
    }) : html`<p class="muted">${L("noCals", "No calendars or task lists were found.")}</p>`;
    const ev = evCal ? html`<div class="gx-projs" role="group" aria-label="${L("evProjects", "Projects whose dated tasks become events")}"><div class="lbl">${L("evProjects", "Projects whose dated tasks become events")}</div>
        <label class="switch"><input type="checkbox" data-act-change="qnc-evinbox" data-v="${a.id}" ${a.events.inbox ? "checked" : ""}><span>${L("noProject", "Tasks without a project")}</span></label>
        ${Object.values(S.projects || {}).filter(p => !p.deletedAt && p.status !== "archived").map(p => html`<label class="switch"><input type="checkbox" data-act-change="qnc-evproj" data-v="${a.id}" data-p="${p.id}" ${a.events.projects.includes(p.id) ? "checked" : ""}><span>${p.name}</span></label>`)}</div>` : "";
    const bk = a.files ? html`<form class="fl-inline" data-form="qnc-bk" data-v="${a.id}"><label class="switch"><input type="checkbox" data-act-change="qnc-bk-on" data-v="${a.id}" ${a.backup.on ? "checked" : ""}><span>${L("bkOn", "Daily backup to this Nextcloud")}</span></label>
        <label>${L("bkFolder", "Folder")} <input class="ctl sm" name="folder" value="${a.backup.folder}"></label><label>${L("bkKeep", "Keep")} <input class="ctl sm" name="keep" type="number" min="1" max="365" value="${String(a.backup.keep)}"></label>
        <button class="btn sm">${L("save", "Save")}</button><button type="button" class="btn sm" data-act="qnc-bk-now" data-v="${a.id}">${L("bkNow", "Back up now")}</button><span class="muted">${L("bkLast", "Last: {when}", { when: when(a.backup.last) })}</span></form>` : "";
    return html`<div class="card qnc-acct"><div class="fl-inline"><b>${a.label || (a.kind === "nextcloud" ? "Nextcloud" : L("caldav", "CalDAV account"))}</b><span class="muted">${a.user} · ${a.server}</span></div>
      ${cals}${ev}
      <div class="fl-inline"><label>${L("auto", "Sync automatically")} <select class="ctl sm" data-act-change="qnc-auto" data-v="${a.id}">${[0, 15, 30, 60, 240].map(n => html`<option value="${n}" ${a.auto === n ? "selected" : ""}>${n ? L("everyMin", "every {n} minutes", { n }) : L("manual", "only when I ask")}</option>`)}</select></label>
        <button type="button" class="btn sm primary" data-act="qnc-sync" data-v="${a.id}" ${Q.busy ? "disabled" : ""}>${Q.busy ? L("syncing", "Syncing…") : L("syncNow", "Sync now")}</button>
        <button type="button" class="btn sm" data-act="qnc-discover" data-v="${a.id}">${L("rediscover", "Read the calendar list again")}</button>
        ${a.files ? html`<button type="button" class="btn sm" data-act="qnc-deck" data-v="${a.id}" ${a.deckSource ? "disabled" : ""}>${a.deckSource ? L("deckOn", "Deck cards are a task source") : L("deck", "Add Nextcloud Deck cards as a task source")}</button>` : ""}
        <button type="button" class="btn sm" data-act="qnc-del" data-v="${a.id}">${L("disconnect", "Disconnect")}</button></div>
      <p class="muted">${L("lastSync", "Last sync: {when}", { when: when(a.lastSync) })}${a.lastResult ? " · " + resultText(a.lastResult) : ""}</p>${bk}</div>`;
  }
  /** The chat notifications forms: Nextcloud Talk (signed bot) and Matrix. */
  function chatHTML() {
    const t = (Q.chat && Q.chat.talk) || null, m = (Q.chat && Q.chat.matrix) || null;
    const nc = Q.data && Q.data.accounts.find(a => a.kind === "nextcloud");
    const sw = (name, on, label) => html`<label class="switch"><input type="checkbox" name="${name}" ${on ? "checked" : ""}><span>${label}</span></label>`;
    const common = x => html`${sw("reminders", x && x.reminders, L("chatRem", "Post reminders when they come due"))}${sw("digest", x && x.digest, L("chatDigest", "Post overdue and due-today tasks every day at"))}<input class="ctl sm" name="time" type="time" value="${(x && x.digestTime) || "08:00"}" aria-label="${L("chatTime", "Digest time")}">`;
    const btns = (ch, x) => x ? html`<button type="button" class="btn sm" data-act="qnc-chat-test" data-v="${ch}">${L("chatTest", "Send a test message")}</button><button type="button" class="btn sm" data-act="qnc-chat-off" data-v="${ch}">${L("chatOff", "Remove")}</button>${x.lastError ? html`<span class="muted">${x.lastError}</span>` : ""}` : "";
    return html`<h4 class="w10i-h">${L("chatTitle", "Reminders and digest in a chat room")}</h4>
      <form class="stack" data-form="qnc-talk" autocomplete="off"><div class="lbl">Nextcloud Talk</div><div class="fl-grid">
        <label>${L("talkServer", "Nextcloud address")}<input class="ctl" name="server" value="${(t && t.server) || (nc && nc.server) || ""}" placeholder="https://cloud.example.org" spellcheck="false"></label>
        <label>${L("talkConv", "Conversation token (after /call/ in its link)")}<input class="ctl" name="conversation" value="${(t && t.conversation) || ""}" spellcheck="false"></label>
        <label>${t && t.hasSecret ? L("talkSecretSet", "Bot secret (saved; paste to replace)") : L("talkSecret", "Bot secret (from the bot's installation)")}<input class="ctl" name="secret" type="password" autocomplete="off" spellcheck="false"></label></div>
        ${common(t)}<div class="fl-inline"><button class="btn sm">${L("save", "Save")}</button>${btns("talk", t)}</div></form>
      <form class="stack" data-form="qnc-mx" autocomplete="off"><div class="lbl">Matrix (Element, Tchap, BwMessenger)</div><div class="fl-grid">
        <label>${L("mxHs", "Homeserver address")}<input class="ctl" name="homeserver" value="${(m && m.homeserver) || ""}" placeholder="https://matrix.example.org" spellcheck="false"></label>
        <label>${L("mxRoom", "Room (!id:server or #alias:server)")}<input class="ctl" name="room" value="${(m && m.room) || ""}" spellcheck="false"></label>
        <label>${m && m.hasToken ? L("mxTokenSet", "Access token (saved; paste to replace)") : L("mxToken", "Access token of the account that posts")}<input class="ctl" name="token" type="password" autocomplete="off" spellcheck="false"></label></div>
        ${common(m)}<div class="fl-inline"><button class="btn sm">${L("save", "Save")}</button>${btns("matrix", m)}</div></form>`;
  }
  /** The openDesk / La Suite checklist from GET /v1/suites. */
  function suitesHTML() {
    const s = Q.suites; if (!s || !s.status) return "";
    const list = (key, title) => html`<div><div class="lbl">${title}</div><ul class="qnc-check">${s.status[key].map(p => html`<li>${p.done ? "✓" : "○"} ${p.what} <span class="muted">${p.how}</span></li>`)}</ul></div>`;
    return html`<details class="qnc-suites"><summary>${L("suites", "openDesk and La Suite numérique: what is set up")}</summary>${list("opendesk", "openDesk")}${list("lasuite", "La Suite numérique")}<p class="muted">${L("suitesDoc", "Setup steps: docs/integrations/opendesk-lasuite.md.")}</p></details>`;
  }
  /** The Settings section. */
  W.qncHTML = () => {
    const intro = html`<p class="muted w10i-small">${L("intro", "Your Trellis Sync server can sync tasks and calendars with Nextcloud or any CalDAV server (Open-Xchange, SOGo …), link Nextcloud files to tasks, keep backups in Nextcloud and post reminders to Nextcloud Talk or a Matrix room. Passwords and tokens stay on the server.")}</p>`;
    if (artifact()) return "" + intro + html`<p class="callout w10i-note">${L("artifact", "Set this up from the installed web app or the Trellis apps, connected to your Trellis Sync server. The claude.ai page can't manage it.")}</p>`;
    if (!Q.data) return "" + intro + html`<div class="fl-inline"><button type="button" class="btn" data-act="qnc-load">${L("load", "Load from the sync server")}</button></div>${raw(msgHTML("qnc"))}`;
    flag();
    const flow = Q.flow ? html`<p class="callout">${L("flowWait", "Approve Trellis in the Nextcloud window that opened. Waiting…")} <a href="${Q.flow.loginUrl}" target="_blank" rel="noopener noreferrer">${L("flowOpen", "Open the sign-in page again")}</a></p>` : "";
    return "" + intro + Q.data.accounts.map(acctHTML).join("") + html`
      <form class="fl-inline" data-form="qnc-login" autocomplete="off"><label>${L("ncAddr", "Nextcloud address")} <input class="ctl" name="server" placeholder="https://cloud.example.org" spellcheck="false"></label><button class="btn sm primary" ${Q.flow ? "disabled" : ""}>${L("connect", "Sign in with Nextcloud")}</button></form>${flow}
      <details><summary>${L("other", "Other CalDAV account (Open-Xchange / OX App Suite, SOGo …)")}</summary><form class="stack" data-form="qnc-caldav" autocomplete="off"><div class="fl-grid">
        <label>${L("cdUrl", "CalDAV address")}<input class="ctl" name="url" placeholder="https://mail.example.org/caldav/" spellcheck="false"></label>
        <label>${L("cdUser", "User name")}<input class="ctl" name="user" autocomplete="off"></label><label>${L("cdPass", "Password or app password")}<input class="ctl" name="password" type="password" autocomplete="off"></label>
        <label>${L("cdLabel", "Name (optional)")}<input class="ctl" name="label"></label></div><div class="fl-inline"><button class="btn sm">${L("cdAdd", "Add account")}</button></div></form></details>
      ${chatHTML()}${suitesHTML()}${raw(msgHTML("qnc"))}`;
  };
  const run = async (fn, okMsg) => { try { await fn(); if (okMsg) say("qnc", okMsg, "ok"); } catch (e) { say("qnc", errMsg(e), "err"); } finally { refresh(); } };
  /** Change an account's settings at the server and keep the answer. */
  const patch = (id, body) => run(async () => { const a = await api("PATCH", `/v1/nextcloud/accounts/${enc(id)}`, body); Q.data.accounts = Q.data.accounts.map(x => (x.id === id ? a : x)); });
  ACT["qnc-load"] = () => run(reload);
  ACT["form:qnc-login"] = f => run(async () => {
    const server = f.server.value.trim(); if (!server) throw { message: L("needAddr", "Type your Nextcloud address first.") };
    const win = window.open("about:blank", "_blank"); // opened inside the click, so pop-up blockers allow it
    const r = await api("POST", "/v1/nextcloud/login", { server });
    Q.flow = r; if (win) { try { win.opener = null; win.location.href = r.loginUrl; } catch (e) { /* closed */ } }
    refresh();
    const until = Date.now() + (r.expiresIn || 1200) * 1000;
    while (Q.flow === r && Date.now() < until) {
      await new Promise(res => setTimeout(res, W.qncPollMs || 2000));
      const p = await api("POST", "/v1/nextcloud/login/poll", { flowId: r.flowId });
      if (p.status === "connected") { Q.flow = null; await reload(); say("qnc", L("connected", "Connected. Choose what each calendar and task list does."), "ok"); return; }
    }
    if (Q.flow === r) { Q.flow = null; throw { message: L("flowTimeout", "The sign-in took too long. Try again.") }; }
  });
  ACT["form:qnc-caldav"] = f => run(async () => { await api("POST", "/v1/nextcloud/accounts", { url: f.url.value.trim(), user: f.user.value.trim(), password: f.password.value, label: f.label.value.trim() }); f.reset(); await reload(); }, L("added", "Account added."));
  ACT["qnc-mode"] = el => patch(el.dataset.v, { calendars: [{ url: el.dataset.u, mode: el.value }] });
  ACT["qnc-proj"] = el => patch(el.dataset.v, { calendars: [{ url: el.dataset.u, projectId: el.value || null }] });
  ACT["qnc-evproj"] = el => { const a = acct(el.dataset.v); if (!a) return; const set = new Set(a.events.projects); if (el.checked) set.add(el.dataset.p); else set.delete(el.dataset.p); patch(a.id, { events: { projects: [...set] } }); };
  ACT["qnc-evinbox"] = el => patch(el.dataset.v, { events: { inbox: !!el.checked } });
  ACT["qnc-auto"] = el => patch(el.dataset.v, { auto: Number(el.value) || 0 });
  ACT["qnc-sync"] = el => { if (Q.busy) return; Q.busy = true; refresh(); run(async () => { try { const r = await api("POST", "/v1/nextcloud/sync", { ids: [el.dataset.v] }); await reload(); say("qnc", resultText(r.results[0]), r.results[0] && r.results[0].error ? "err" : "ok"); } finally { Q.busy = false; } }); };
  ACT["qnc-discover"] = el => run(async () => { const a = await api("POST", `/v1/nextcloud/accounts/${enc(el.dataset.v)}/discover`); Q.data.accounts = Q.data.accounts.map(x => (x.id === a.id ? a : x)); });
  ACT["qnc-deck"] = el => run(async () => { await api("POST", `/v1/nextcloud/accounts/${enc(el.dataset.v)}/deck`); await reload(); }, L("deckDone", "Deck cards will come in with the other task sources (Settings → Integrations)."));
  ACT["qnc-del"] = el => { if (!confirm(L("delQ", "Disconnect this account? Trellis stops syncing with it; your tasks stay."))) return; run(async () => { const r = await api("DELETE", `/v1/nextcloud/accounts/${enc(el.dataset.v)}`); await reload(); if (r.revoked) say("qnc", L("revoked", "Disconnected. The app password was revoked in Nextcloud."), "ok"); }); };
  ACT["qnc-bk-on"] = el => patch(el.dataset.v, { backup: { on: !!el.checked } });
  ACT["form:qnc-bk"] = f => patch(f.dataset.v, { backup: { folder: f.folder.value.trim(), keep: Number(f.keep.value) || 7 } });
  ACT["qnc-bk-now"] = el => run(async () => { const r = await api("POST", `/v1/nextcloud/accounts/${enc(el.dataset.v)}/backup`); await reload(); say("qnc", L("bkDone", "Saved {name}.", { name: r.name }), "ok"); });
  /** Save a Talk or Matrix form (secrets are sent only when typed). */
  const chatForm = (ch, f, extra) => run(async () => { const body = Object.assign({ reminders: !!f.reminders.checked, digest: !!f.digest.checked, digestTime: f.time.value || "08:00" }, extra); Q.chat = await api("PATCH", "/v1/chat-notify", { [ch]: body }); f.querySelectorAll("input[type=password]").forEach(i => { i.value = ""; }); }, L("saved", "Saved."));
  ACT["form:qnc-talk"] = f => chatForm("talk", f, Object.assign({ server: f.server.value.trim(), conversation: f.conversation.value.trim() }, f.secret.value ? { secret: f.secret.value } : {}));
  ACT["form:qnc-mx"] = f => chatForm("matrix", f, Object.assign({ homeserver: f.homeserver.value.trim(), room: f.room.value.trim() }, f.token.value ? { accessToken: f.token.value } : {}));
  ACT["qnc-chat-test"] = el => run(async () => { await api("POST", "/v1/chat-notify/test", { channel: el.dataset.v }); }, L("chatSent", "Test message sent."));
  ACT["qnc-chat-off"] = el => run(async () => { Q.chat = await api("PATCH", "/v1/chat-notify", { [el.dataset.v]: null }); });

  /* ---------- Link a Nextcloud file (task menu) ---------- */
  function pickHTML() {
    const p = Q.pick; const up = p.path.split("/").filter(Boolean).slice(0, -1).join("/");
    const rows = p.items ? p.items.map(x => x.dir ? html`<li><button type="button" class="linkish" data-act="qnc-pick-dir" data-v="${x.path}">📁 ${x.name}</button></li>` : html`<li><button type="button" class="linkish" data-act="qnc-pick-file" data-v="${x.path}">${x.name}</button></li>`) : html`<li class="muted">${L("loading", "Loading…")}</li>`;
    return String(html`<h3>${L("linkFile", "Link a Nextcloud file")}</h3><p class="muted">${p.path || "/"}</p>
      <ul class="qnc-files">${p.path !== "/" ? html`<li><button type="button" class="linkish" data-act="qnc-pick-dir" data-v="/${up}">⬑ ${L("up", "Up one folder")}</button></li>` : ""}${rows}</ul>
      <label class="switch"><input type="checkbox" id="qnc-public" ${p.pub ? "checked" : ""}><span>${L("public", "Make a public share link (anyone with the link can open it)")}</span></label>
      ${p.err ? html`<p class="callout">${p.err}</p>` : ""}<div class="fl-inline"><button type="button" class="btn" data-act="close-modal">${L("cancel", "Cancel")}</button></div>`);
  }
  /** Load one folder of the file picker. */
  async function pickLoad(path) {
    const p = Q.pick; p.path = path || "/"; p.items = null; p.err = null; openModal(pickHTML());
    try { p.items = (await api("GET", `/v1/nextcloud/accounts/${enc(p.acct)}/files?path=${enc(p.path)}`)).items; } catch (e) { p.err = errMsg(e); }
    if (Q.pick === p) openModal(pickHTML());
  }
  W.qncPick = async taskId => {
    try { if (!Q.data) await reload(); } catch (e) { toast(errMsg(e)); return; }
    const a = Q.data.accounts.find(x => x.files); if (!a) { toast(L("noNc", "Connect a Nextcloud account first (Settings → Nextcloud).")); return; }
    Q.pick = { taskId, acct: a.id, path: "/", items: null, pub: false };
    pickLoad("/");
  };
  ACT["qnc-pick-dir"] = el => { if (Q.pick) pickLoad(el.dataset.v); };
  ACT["qnc-pick-file"] = async el => {
    const p = Q.pick; if (!p) return; const pubEl = document.getElementById("qnc-public"); p.pub = !!(pubEl && pubEl.checked);
    try {
      const r = await api("POST", `/v1/nextcloud/accounts/${enc(p.acct)}/files/link`, { path: el.dataset.v, public: p.pub });
      const t = S.tasks[p.taskId]; if (t) updateTask(t.id, { links: [...(t.links || []), { url: r.url, title: r.name }] }, { by: "nextcloud" });
      Q.pick = null; closeModal(); toast(L("linked", "Linked {name}.", { name: r.name }));
    } catch (e) { p.err = errMsg(e); openModal(pickHTML()); }
  };
})();
