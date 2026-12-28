/* Agendas: the agenda builder with templates (prefix agd, strings agd.*). One standing agenda per person (1:1s) and per
 * recurring meeting collects what to raise until the next session; a one-off meeting gets its own. Clean-room, from the
 * user's description of the need ("I must raise x with y"); the data rules are js/review/agenda-core.js (AgendaCore).
 * Loads lazily: the last file of the Lazy group "agendas" registered by js/review/flows.js (no switch; when the browser is
 * idle, or on first use). flows.js keeps the start-up stubs: the routes "agendas", "agenda-templates" and "agenda-<id>"
 * (BODY.agenda is a Lazy.body stub), the sidebar entry and the data-do prefix "agd-" of ACT fl / fl-change / form:fl (a
 * press before the load loads the group first).
 *
 * Capture: quick add "Raise the budget @Sam" (a person in People) or "@team-sync" (a meeting's handle) lands on that
 *   agenda (the @context is the link: nothing is copied); "Add to agenda…" in the task menu and the drawer's More menu adds a
 *   live reference to any task; talking points are typed on the agenda page.
 * Follow-up: tick items as discussed, note an outcome, turn an item into a task or a waiting-for on a person, Finish meeting
 *   (a dated record in the agenda's history; undiscussed items roll over, a repeating agenda's next date moves on).
 * Templates: built-ins (AgendaCore.BUILTINS) and the user's own (settings.agendaTemplates), edited as an outline; Save as
 *   template copies an agenda's sections and standing items.
 * Sharing: "Share…" opens the publish dialog of js/notes/docs-publish.js for "agenda:<id>" (DocsPublish.kinds.agenda builds
 *   a page copy: Markdown with tasks' title and status only), so the server's renderer and sanitiser are reused.
 * Globals: Agendas = {title(route), docFor(id), create(o), list(), templates(), save(a), cur(), pick(taskId)}.
 * Registers: BODY.agenda, Flows DO agd-*, TASK_MENU (Add to agenda…), DRAWER_AFTER (the More menu item), DRAWER_SECTIONS
 *   (the agendas a task is on), AFTER (the Agenda button of the People page), DocsPublish.kinds.agenda; a style sheet.
 * Minutes (optional, Features → AI): record the meeting, an audio file (AFA.transcribe: the offline engine when chosen,
 *   else the provider's speech to text) or a transcript file (.vtt / .srt / .txt, no AI needed); Draft minutes (AFA.meetingJSON
 *   with the agenda, AgendaCore.cleanMinutes on the answer); a review where everything is editable; Apply fills outcomes and
 *   discussed boxes, adds new topics, creates tasks (mine) and waiting-fors (another person's, also put on their agenda) and
 *   keeps the minutes for the meeting record. Audio is never stored unless "Keep the recording" saves it as a file.
 * Settings written: agendas, agendaTemplates, people (a new person's name, through ensurePerson).
 * Tests: test/agendas.smoke.js (AGD-xx), test/agenda-core.test.js (AGC-xx), test/features.test.js, test/html-tag.smoke.js
 * (HT-23: the same markup as the hand-escaped version before it). Markup is built with the html tag (js/core/html-tag.js). */
"use strict";
const Agendas = (() => {
  const C = AgendaCore; const T = LXP("agd."); const { DO } = Flows;
  const U = () => (S.ui.agd = S.ui.agd || { open: null, confirm: null, tpl: null, pre: null });
  const list = () => (Array.isArray(S.settings.agendas) ? S.settings.agendas : []).filter(a => a && a.id && Array.isArray(a.sections));
  const own = () => (Array.isArray(S.settings.agendaTemplates) ? S.settings.agendaTemplates : []).filter(t => t && t.id);
  const templates = () => C.BUILTINS(LX).concat(own());
  const byId = id => list().find(a => a.id === id) || null;
  const curId = () => (/^agenda-(?!templates$)(.+)$/.exec(S.route || "") || [])[1] || null;
  const cur = () => byId(curId());
  const people = () => S.settings.people || [];
  const clone = o => structuredClone(o);
  const personOf = a => (a && a.kind === "person" ? people().find(p => p.id === a.personId) : null);
  const nameOf = a => (personOf(a) || {}).name || a.name || T("untitled", "Untitled agenda");
  const ctx = () => ({ tasks: S.tasks, people: people() });
  const statusL = s => STATUS[s] || s || "";
  const KIND = { person: () => T("kPerson", "Person (1:1)"), meeting: () => T("kMeeting", "Recurring meeting"), oneoff: () => T("kOneoff", "One-off meeting") };
  /** Save an agenda (replacing the one with its id, or adding it), stamp it for sync and redraw. */
  function save(a, o = {}) {
    a.updatedAt = Date.now();
    const l = list(); const i = l.findIndex(x => x.id === a.id);
    S.settings.agendas = i < 0 ? l.concat([a]) : l.map(x => (x.id === a.id ? a : x));
    saveSettings(); if (!o.quiet) renderBody();
    return a;
  }
  const saveTpls = l => { setSetting("agendaTemplates", l); renderBody(); };
  /* Keyboard users stay where they were across redraws. A redraw that follows later (the Store's own render after a save)
     would drop the focus again, so the wish is kept for a moment and put back after each body render while nothing else
     (a dialog, another field) has taken the focus. */
  let want = null;
  /** Put the focus on the wished-for element (want.sel in the view) unless the wish expired or something else has it. */
  const focusWant = () => {
    if (!want || Date.now() > want.until) { want = null; return; }
    const ae = document.activeElement; if (ae && ae !== document.body && ae.isConnected) return; // someone has the focus: leave it
    const el = $("#viewBody " + want.sel); if (el) el.focus();
  };
  /** Focus the first element matching sel in the view once the redraw is done, and keep that wish for 1.5 s. */
  const refocus = sel => { want = { sel, until: Date.now() + 1500 }; setTimeout(focusWant, 0); };
  AFTER.push(() => setTimeout(focusWant, 0));
  document.addEventListener("pointerdown", () => { want = null; }, true);
  const q = (v) => (window.CSS && CSS.escape ? CSS.escape(v) : String(v).replace(/"/g, ""));

  /* ---------- creating ---------- */
  /** Create an agenda from a template. o: {kind, name, tpl (template id), personId?}. A person or meeting that already has
   *  an agenda gets that one back; a meeting handle already taken gets a number. → the agenda */
  function create(o) {
    const tpl = templates().find(t => t.id === o.tpl) || templates()[0];
    if (o.kind === "person") { const ex = list().find(a => a.kind === "person" && a.personId === o.personId && !a.closed); if (ex) return ex; }
    const a = C.instantiate(tpl, { id: newId, now: Date.now(), kind: o.kind, name: o.name, personId: o.personId });
    if (a.tag) { const used = new Set(list().filter(x => !x.closed).map(x => x.tag)); let t = a.tag, n = 2; while (used.has(t)) t = a.tag + "-" + n++; a.tag = t; }
    if (o.kind !== "oneoff") a.every = 7;
    a.next = today();
    return save(a, { quiet: true });
  }
  /** The person record for a typed name (added to People when new). */
  const personFor = name => { const n = ensurePerson(name); return people().find(p => p.name.toLowerCase() === n.toLowerCase()); };

  /* ---------- pages ---------- */
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic); // an icon, kept as markup in an html template
  /** A button running Flows DO[doName] (a submit button with o.submit). o: {cls, v, id, icon, attrs (safe attribute markup)}. */
  const btn = (doName, label, o = {}) => html`<button type="${o.submit ? "submit" : "button"}" class="btn ${o.cls || "sm"}"${o.submit ? "" : html` data-act="fl" data-do="${doName}"`}${o.v != null ? html` data-v="${o.v}"` : ""}${o.id ? html` data-id="${o.id}"` : ""}${raw(o.attrs || "")}>${o.icon ? icH(o.icon) : ""}${label}</button>`;
  const tplOptions = sel => templates().map(t => html`<option value="${t.id}"${t.id === sel ? " selected" : ""}>${t.name}</option>`);
  /** Open items of an agenda (talking points, references and captured tasks not yet discussed). */
  const openCount = a => C.viewItems(a, ctx()).filter(x => !x.done).length;
  /** The Agendas page: a new-agenda form (person, recurring meeting or one-off, from a template), the agendas by kind, people
   *  with captured items but no agenda yet, and finished one-off meetings. */
  function listBody() {
    const u = U(); const pre = u.pre || {}; const ls = list();
    let h = "" + html`<form class="agd-new fl-card" data-form="fl" data-do="agd-new" autocomplete="off"><h3 class="agd-h">${T("newH", "New agenda")}</h3><div class="agd-grid">
      <label class="lbl">${T("kind", "For")}<select class="ctl" name="kind">${Object.keys(KIND).map(k => html`<option value="${k}"${(pre.kind || "person") === k ? " selected" : ""}>${KIND[k]()}</option>`)}</select></label>
      <label class="lbl">${T("name", "Person or meeting name")}<input class="ctl" name="name" required maxlength="120" list="agd-people" value="${pre.name || ""}" placeholder="${T("namePh", "Sam, or Team sync")}"></label>
      <label class="lbl">${T("tpl", "Template")}<select class="ctl" name="tpl">${tplOptions(pre.tpl || (pre.kind === "meeting" ? "b:team" : "b:1on1"))}</select></label>
      </div><datalist id="agd-people">${people().map(p => html`<option value="${p.name}"></option>`)}</datalist>
      <div class="row-btns">${btn("agd-new", T("create", "Create agenda"), { submit: true, cls: "primary", icon: "plus" })}${btn("agd-go", T("tplsBtn", "Templates"), { v: "agenda-templates", icon: "list" })}</div>
      <p class="muted agd-tip">${T("tip", "Capture for an agenda from anywhere: type “Ask about the budget @Sam” in quick add, or use Add to agenda… on a task.")}</p></form>`;
    const row = a => html`<li class="agd-row"><button type="button" class="agd-link" data-act="fl" data-do="agd-go" data-v="agenda-${a.id}"><b>${nameOf(a)}</b></button><span class="muted">${a.tpl || ""}${a.tag ? html` · @${a.tag}` : ""}${a.next && !a.closed ? html` · ${T("nextOn", "next {date}", { date: fmtDate(a.next) })}` : ""}</span><span class="chip">${T("nOpen", "{n} to raise", { n: openCount(a) })}</span></li>`;
    const sec = (title, xs) => (xs.length ? html`<h3 class="agd-h">${title}</h3><ul class="agd-rows">${xs.map(row)}</ul>` : "");
    const byName = (x, y) => nameOf(x).localeCompare(nameOf(y));
    h += sec(T("hPeople", "People"), ls.filter(a => a.kind === "person" && !a.closed).sort(byName));
    h += sec(T("hMeetings", "Recurring meetings"), ls.filter(a => a.kind === "meeting" && !a.closed).sort(byName));
    h += sec(T("hOneoff", "One-off meetings"), ls.filter(a => a.kind === "oneoff" && !a.closed).sort(byName));
    // people with @Name items waiting but no agenda yet
    const has = new Set(ls.filter(a => a.kind === "person" && !a.closed).map(a => a.personId));
    const waiting = people().filter(p => !has.has(p.id)).map(p => ({ p, n: C.viewItems({ kind: "person", personId: p.id, sections: [{ id: "x" }], cap: "x", items: [] }, ctx()).length })).filter(x => x.n);
    if (waiting.length) h += html`<h3 class="agd-h">${T("hWaiting", "Captured, no agenda yet")}</h3><ul class="agd-rows">${waiting.map(x => html`<li class="agd-row"><b>${x.p.name}</b><span class="chip">${T("nOpen", "{n} to raise", { n: x.n })}</span>${btn("agd-start", T("start", "Start a 1:1 agenda"), { id: x.p.id })}</li>`)}</ul>`;
    const done = ls.filter(a => a.closed).sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0));
    if (done.length) h += html`<details class="agd-past"><summary>${T("hClosed", "Finished one-off meetings ({n})", { n: done.length })}</summary><ul class="agd-rows">${done.map(row)}</ul></details>`;
    if (!ls.length && !waiting.length) h += emptyHTML("people", T("emptyT", "No agendas yet"), T("emptyX", "Start one for a person you meet one-to-one or a meeting you run. Items you capture for them wait here until you meet."));
    return h;
  }
  /** One item of an agenda page: the Discussed box, its text (a talking point, or a live task: title, status, due), and the
   *  options panel when it is open (outcome, section, standing, make task / waiting-for, remove). */
  function itemHTML(a, x) {
    const u = U(); const open = u.open === x.key; const label = x.task ? x.task.title : x.text || T("removed", "(a removed task)");
    let main;
    if (x.kind === "text") main = html`<span class="agd-text">${x.text}</span>`;
    else if (x.task) main = html`<button type="button" class="agd-ref" data-act="fl" data-do="agd-open" data-v="${x.task.id}" title="${T("openTask", "Open the task")}">${x.task.title}</button> <span class="chip agd-st${isOpen(x.task) ? "" : " done"}">${statusL(x.task.status)}</span>${x.task.due ? html` <span class="muted agd-due">${icH("cal")}${fmtDate(String(x.task.due).slice(0, 10))}</span>` : ""}${x.kind === "cap" ? html` <span class="muted agd-cap" title="${T("capHint", "Captured with an @context")}">@</span>` : ""}`;
    else main = html`<span class="muted">${T("removed", "(a removed task)")}</span>`;
    let h = "" + html`<li class="agd-it${x.done ? " done" : ""}" data-key="${x.key}"><input type="checkbox" class="agd-done" data-act-change="fl-change" data-do="agd-done" data-v="${x.key}"${x.done ? " checked" : ""} aria-label="${T("discussed", "Discussed: {item}", { item: label })}">
      <div class="agd-main">${main}${x.standing ? html` <span class="chip">${T("standing", "Standing")}</span>` : ""}${x.note && !open ? html`<div class="agd-note">${x.note}</div>` : ""}</div>
      <button type="button" class="icon-btn agd-more" data-act="fl" data-do="agd-more" data-v="${x.key}" aria-expanded="${open}" aria-label="${T("options", "Options for {item}", { item: label })}">${icH("dots")}</button>`;
    if (open) {
      const pid = (personOf(a) || {}).id;
      h += html`<form class="agd-opts" data-form="fl" data-do="agd-note" data-v="${x.key}" autocomplete="off">
        <label class="lbl">${T("outcome", "Outcome")}<textarea class="ctl" name="note" rows="2" maxlength="2000">${x.note}</textarea></label>
        <div class="hstack agd-wrap"><label class="lbl">${T("section", "Section")}<select class="ctl sm" name="sec">${a.sections.map(s => html`<option value="${s.id}"${s.id === x.sec ? " selected" : ""}>${s.title}</option>`)}</select></label>
        ${x.kind === "text" ? html`<label class="switch"><input type="checkbox" name="standing"${x.standing ? " checked" : ""}><span>${T("standingL", "Standing item: stays after each meeting")}</span></label>` : ""}</div>
        <div class="hstack agd-wrap">${btn("agd-note", T("saveNote", "Save"), { submit: true, cls: "sm primary" })}
        ${x.kind === "text" ? btn("agd-task", T("toTask", "Make it a task"), { v: x.key, icon: "plus" }) : ""}
        <label class="lbl agd-inl">${T("waitOn", "Waiting for")}<select class="ctl sm" name="wp">${people().map(p => html`<option value="${p.name}"${p.id === pid ? " selected" : ""}>${p.name}</option>`)}</select></label>${btn("agd-wait", T("toWait", "Make it a waiting-for"), { v: x.key, icon: "wait" })}
        ${btn("agd-rm", x.kind === "cap" ? T("rmCap", "Take off this agenda") : T("rm", "Remove"), { v: x.key, icon: "trash" })}</div></form>`;
    }
    return h + "</li>";
  }
  /** An agenda page: its next session and repeat, Share / Save as template / Finish meeting / Delete, the sections with
   *  their items and an add field each, and the history of finished sessions. */
  function agendaBody(a) {
    const u = U(); const view = C.viewItems(a, ctx());
    let h = "" + html`<div class="agd-bar hstack">${btn("agd-go", T("all", "All agendas"), { v: "agendas", icon: "back" })}<span class="muted">${KIND[a.kind] ? KIND[a.kind]() : ""}${a.tpl ? html` · ${a.tpl}` : ""}</span>`;
    if (!a.closed) h += html`<label class="lbl agd-inl">${T("next", "Next session")}<input type="date" class="ctl sm" data-act-change="fl-change" data-do="agd-next" value="${a.next || ""}"></label>${a.kind !== "oneoff" ? html`<label class="lbl agd-inl">${T("every", "Repeats")}<select class="ctl sm" data-act-change="fl-change" data-do="agd-every">${[[0, T("ev0", "Not set")], [7, T("ev7", "Weekly")], [14, T("ev14", "Every 2 weeks")], [28, T("ev28", "Every 4 weeks")]].map(([v, l]) => html`<option value="${v}"${(a.every | 0) === v ? " selected" : ""}>${l}</option>`)}</select></label>` : ""}`;
    h += html`<span class="sp"></span>${Lazy.on("publish") ? btn("agd-share", T("share", "Share…"), { icon: "link" }) : ""}${btn("agd-save-tpl", T("saveTpl", "Save as template"), { icon: "copy" })}${!a.closed ? btn("agd-finish", T("finish", "Finish meeting"), { cls: "sm primary", icon: "check" }) : ""}${btn("agd-del", u.confirm === "del" ? T("delSure", "Confirm delete") : T("del", "Delete"), { cls: u.confirm === "del" ? "sm danger" : "sm", icon: "trash" })}</div>`;
    if (a.tag || a.kind === "person") h += html`<p class="muted agd-tip">${T("capTip", "Type “… @{tag}” in quick add to put something on this agenda.", { tag: C.tagsOf(a, people()).slice(-1)[0] || a.tag })}</p>`;
    if (a.closed) h += html`<p class="banner">${T("closed", "This meeting is finished. Its record is below.")}</p>`;
    a.sections.forEach(s => {
      const xs = view.filter(x => x.sec === s.id);
      h += html`<section class="agd-sec" aria-labelledby="agd-s-${s.id}"><h3 class="agd-h" id="agd-s-${s.id}">${s.title}${s.id === a.cap ? html` <span class="muted agd-capl">${T("capSec", "captured items land here")}</span>` : ""}</h3>`;
      h += xs.length ? html`<ul class="agd-list">${raw(xs.map(x => itemHTML(a, x)).join(""))}</ul>` : html`<p class="muted agd-none">${T("none", "Nothing yet.")}</p>`;
      if (!a.closed) h += html`<form class="agd-add hstack" data-form="fl" data-do="agd-add" data-sec="${s.id}" autocomplete="off"><input class="ctl" name="text" maxlength="500" placeholder="${T("addPh", "Add a talking point…")}" aria-label="${T("addL", "Add a talking point to {section}", { section: s.title })}">${btn("agd-add", T("add", "Add"), { submit: true })}</form>`;
      h += html`</section>`;
    });
    if (!a.closed) h += minutesHTML(a);
    const hist = a.history || [];
    h += html`<details class="agd-past"${a.closed ? " open" : ""}><summary>${T("history", "Past sessions ({n})", { n: hist.length })}</summary>`;
    h += hist.length ? html`${hist.map(r => html`<details class="agd-rec"><summary>${fmtDate(r.date)} · ${T("recN", "{d} of {n} discussed", { d: r.items.filter(i => i.done).length, n: r.items.length })}</summary><ul>${r.items.map(i => html`<li class="${i.done ? "done" : ""}">${i.done ? "✓ " : "○ "}${i.sec ? html`<span class="muted">${i.sec}:</span> ` : ""}${i.text}${i.status ? html` <span class="chip">${statusL(i.status)}</span>` : ""}${i.note ? html` — <i>${i.note}</i>` : ""}</li>`)}</ul>${r.minutes ? minutesView(r.minutes) : ""}</details>`)}` : html`<p class="muted">${T("noHistory", "No finished sessions yet. Finish meeting keeps a dated record here.")}</p>`;
    return h + html`</details>`;
  }
  /** The Agenda templates page: built-in templates (Duplicate to edit), the user's own (Edit, Delete) and the outline editor. */
  function tplBody() {
    const u = U(); const ed = u.tpl;
    let h = "" + html`<div class="agd-bar hstack">${btn("agd-go", T("all", "All agendas"), { v: "agendas", icon: "back" })}<span class="sp"></span>${btn("agd-tpl-new", T("tplNew", "New template"), { icon: "plus", cls: "sm primary" })}</div>`;
    if (ed) h += html`<form class="fl-card agd-tpl-ed stack" data-form="fl" data-do="agd-tpl-save" autocomplete="off"><label class="lbl">${T("tplName", "Template name")}<input class="ctl" name="name" required maxlength="120" value="${ed.name || ""}"></label>
      <label class="lbl">${T("tplOutline", "Sections and standing items")}<textarea class="ctl mono" name="outline" rows="9" aria-describedby="agd-tpl-help">${C.formatOutline(ed.sections || [])}</textarea></label>
      <p class="muted" id="agd-tpl-help">${T("tplHelp", "One section per line. Start a line with “- ” for a standing item of the section above: it is on every new agenda and stays after each meeting.")}</p>
      <div class="row-btns">${btn("agd-tpl-save", T("saveNote", "Save"), { submit: true, cls: "primary" })}${btn("agd-tpl-cancel", T("cancel", "Cancel"))}</div></form>`;
    const card = (t, mine) => html`<div class="fl-card agd-tpl"><div class="hstack"><b>${t.name}</b><span class="sp"></span>${mine ? html`${btn("agd-tpl-edit", T("edit", "Edit"), { v: t.id, icon: "edit" })}${btn("agd-tpl-del", u.confirm === "tpl-" + t.id ? T("delSure", "Confirm delete") : T("del", "Delete"), { v: t.id, cls: u.confirm === "tpl-" + t.id ? "sm danger" : "sm", icon: "trash" })}` : btn("agd-tpl-edit", T("dup", "Duplicate to edit"), { v: t.id, icon: "copy" })}</div>
      <p class="muted">${t.sections.map((s, i) => html`${i ? " · " : ""}${s.title}${s.items && s.items.length ? ` (${s.items.length})` : ""}`)}</p></div>`;
    h += html`<h3 class="agd-h">${T("tplMine", "Your templates")}</h3>${own().length ? own().map(t => card(t, true)) : html`<p class="muted">${T("tplNone", "None yet. Duplicate a built-in one, create one, or use Save as template on an agenda.")}</p>`}`;
    h += html`<h3 class="agd-h">${T("tplBuilt", "Built-in templates")}</h3>${C.BUILTINS(LX).map(t => card(t, false))}`;
    return h;
  }
  BODY.agenda = () => {
    if (S.route === "agendas") return listBody();
    if (S.route === "agenda-templates") return tplBody();
    const a = cur(); return a ? agendaBody(a) : emptyHTML("people", T("goneT", "This agenda is gone"), T("goneX", "It was deleted, maybe on another device."));
  };
  /** The view title of an agenda route. */
  const title = r => (r === "agendas" ? T("title", "Agendas") : r === "agenda-templates" ? T("tplTitle", "Agenda templates") : (a => (a ? nameOf(a) : T("title", "Agendas")))(byId(r.slice(7))));

  /* ---------- minutes (optional: Features → AI on; js/ai/ai-writer.js meetingJSON, AFA.transcribe) ----------
     Inputs: a recording made here, an audio file, or a transcript file from a meeting service (.vtt, .srt, .txt; importing
     needs no AI). Draft minutes sends the agenda and the transcript to the AI provider and shows a review; nothing changes
     until Apply. Audio is discarded after transcription unless "Keep the recording" (default: Settings → AI → Voice capture,
     keep) saves it as a file on this device. The transcript stays on this page unless "Keep the transcript" stores it with
     the minutes; the published copy shows it only when "Include the transcript when shared" is on. */
  const MU = id => { const u = U(); u.min = u.min || {}; return (u.min[id] = u.min[id] || { tx: "", review: null, busy: "", err: "", keepTx: false, keep: null }); };
  const aiReady = () => aiOn() && Lazy.loaded("ai") && !!(window.AFA && AFA.status);
  const localStt = () => LinkTitles.localStt();
  /** Who transcribes audio and who drafts minutes, for the notice under the buttons (labels of AFA.status). */
  const providers = () => { const st = AFA.status(); return { stt: st.stt ? (localStt() ? T("onDevice", "this device (offline)") : st.label) : "", ai: st.ok ? st.label : "" }; };
  const keepDefault = () => { try { return !!(lsGetJSON("w10a-voice-v1", {}) || {}).keep; } catch (e) { return false; } };
  /** The minutes' summary and actions (live title and status of the tasks they made), in the record and the panel. */
  const minutesView = m => html`<div class="agd-min"><b>${T("minutes", "Minutes")}</b>${m.summary ? html`<p class="agd-note">${m.summary}</p>` : ""}${(m.actions || []).length ? html`<ul>${m.actions.map(x => { const t = x.task && S.tasks[x.task]; return html`<li>${t ? html`<button type="button" class="agd-ref" data-act="fl" data-do="agd-open" data-v="${t.id}">${t.title}</button> <span class="chip">${statusL(t.status)}</span>` : x.title}${x.owner ? html` <span class="muted">(${x.owner})</span>` : ""}</li>`; })}</ul>` : ""}${m.transcript ? html`<details><summary>${T("txKept", "Transcript")}</summary><p class="agd-note">${m.transcript}</p></details>` : ""}</div>`;
  /** The Minutes panel of an agenda page ("" while Features → AI is off): record, audio or transcript file, the transcript, Draft minutes and the review. */
  function minutesHTML(a) {
    if (!aiOn()) return "";
    if (!aiReady()) { Lazy.use("ai", () => { if (S.route === "agenda-" + a.id) renderBody(); }); return ""; }
    const m = MU(a.id); const pr = providers(); const rec = U().rec;
    let h = "" + html`<details class="agd-mins fl-card"${m.tx || m.review || a.minutes || rec ? " open" : ""}><summary><b>${T("minH", "Minutes and actions")}</b> <span class="muted">${T("minSub", "from a recording or a meeting transcript")}</span></summary>`;
    if (a.minutes) h += html`${minutesView(a.minutes)}<p class="muted agd-tip">${T("minKept", "These minutes go into the meeting record when you finish the meeting.")}</p>`;
    if (m.review) return h + reviewHTML(a, m) + html`</details>`;
    h += html`<div class="hstack agd-wrap">`;
    if (pr.stt && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && typeof MediaRecorder === "function") h += rec && rec.id === a.id ? html`${btn("agd-rec-stop", T("recStop", "Stop and transcribe"), { cls: "sm primary", icon: "x" })}<span class="agd-live" role="status">${T("recOn", "Recording…")}</span>` : btn("agd-rec", T("rec", "Record the meeting"), { icon: "spark" });
    h += html`<label class="btn sm agd-file">${icH("plus")}${pr.stt ? T("fileAny", "Audio or transcript file…") : T("fileTx", "Transcript file…")}<input type="file" class="agd-file-in" data-act-change="fl-change" data-do="agd-file" accept="${pr.stt ? "audio/*,video/webm," : ""}.vtt,.srt,.txt,text/vtt,text/plain"></label>`;
    if (pr.stt) h += html`<label class="switch"><input type="checkbox" class="agd-keep" data-act-change="fl-change" data-do="agd-keep"${(m.keep == null ? keepDefault() : m.keep) ? " checked" : ""}><span>${T("keepRec", "Keep the recording (saved as a file on this device)")}</span></label>`;
    h += html`</div>`;
    if (m.busy) h += html`<p class="muted" role="status">${m.busy}</p>`;
    h += html`<label class="lbl">${T("txL", "Transcript")}<textarea class="ctl agd-tx" rows="5" data-act-change="fl-change" data-do="agd-tx" placeholder="${T("txPh", "Paste a transcript, import a file or record the meeting.")}">${m.tx}</textarea></label>`;
    h += html`<label class="switch"><input type="checkbox" class="agd-keeptx"${m.keepTx ? " checked" : ""} data-act-change="fl-change" data-do="agd-keeptx"><span>${T("keepTx", "Keep the transcript with the minutes")}</span></label>`;
    h += html`<div class="hstack agd-wrap">${pr.ai ? btn("agd-draft", T("draft", "Draft minutes"), { cls: "sm primary", icon: "spark" }) : html`<span class="muted">${T("noAi", "Set up an AI provider to draft minutes.")}</span><button type="button" class="btn sm" data-act="afa-settings">${T("aiSet", "AI settings")}</button>`}
      <label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="agd-pubtx"${a.pubTx ? " checked" : ""}><span>${T("pubTx", "Include the kept transcript when shared")}</span></label></div>`;
    h += html`<p class="muted agd-tip" data-agd-where>${[pr.stt ? T("whereStt", "Audio is transcribed by {name}.", { name: pr.stt }) : "", pr.ai ? T("whereAi", "Draft minutes sends this agenda and the transcript to {name}. Nothing changes until you apply the result.", { name: pr.ai }) : ""].filter(Boolean).join(" ")}</p>`;
    if (m.err) h += html`<p class="afa-err" role="alert">${m.err}</p>`;
    return h + html`</details>`;
  }
  /** The review of drafted minutes: summary, each agenda item's discussed box and outcome, new topics and actions (owner, due), all editable; Apply or Discard. */
  function reviewHTML(a, m) {
    const r = m.review; const v = C.viewItems(a, ctx()); const lab = k => { const x = v.find(y => y.key === k); return x ? (x.task ? x.task.title : x.text) : ""; };
    const own = (sel) => html`<option value="">${T("me", "Me")}</option>${people().map(p => html`<option value="${p.name}"${p.name === sel ? " selected" : ""}>${p.name}</option>`)}`;
    let h = "" + html`<form class="agd-review stack" data-form="fl" data-do="agd-apply" autocomplete="off"><h3 class="agd-h" tabindex="-1" id="agd-rev-h">${T("revH", "Review the drafted minutes")}</h3>
      <label class="lbl">${T("summary", "Summary")}<textarea class="ctl" name="summary" rows="3" maxlength="4000">${r.summary}</textarea></label>`;
    if (r.items.length) h += html`<fieldset><legend>${T("revItems", "Agenda items")}</legend>${r.items.map((x, i) => html`<div class="agd-rv"><label class="switch"><input type="checkbox" name="it-d-${i}"${x.discussed ? " checked" : ""}><span>${T("revDisc", "Discussed: {item}", { item: lab(x.key) })}</span></label><input class="ctl sm" name="it-o-${i}" maxlength="1000" value="${x.outcome}" aria-label="${T("revOut", "Outcome of {item}", { item: lab(x.key) })}"></div>`)}</fieldset>`;
    if (r.topics.length) h += html`<fieldset><legend>${T("revTopics", "New topics (added as talking points)")}</legend>${r.topics.map((t, i) => html`<label class="switch"><input type="checkbox" name="tp-${i}" checked><span>${t}</span></label>`)}</fieldset>`;
    if (r.actions.length) h += html`<fieldset><legend>${T("revActs", "Actions (a task for you, a waiting-for for anyone else)")}</legend>${r.actions.map((x, i) => html`<div class="agd-rv hstack agd-wrap"><input type="checkbox" name="ac-${i}" checked aria-label="${T("revCreate", "Create: {title}", { title: x.title })}"><input class="ctl sm agd-grow" name="ac-t-${i}" maxlength="200" value="${x.title}" aria-label="${T("revTitle", "Action")}"><select class="ctl sm" name="ac-o-${i}" aria-label="${T("revOwner", "Owner")}">${own(x.owner)}</select><input type="date" class="ctl sm" name="ac-d-${i}" value="${x.due || ""}" aria-label="${T("revDue", "Due")}">${x.said ? html`<span class="muted">${T("revSaid", "said: {name}", { name: x.said })}</span>` : ""}</div>`)}</fieldset>`;
    return h + html`<div class="row-btns"><button type="submit" class="btn primary">${T("apply", "Apply")}</button>${btn("agd-discard", T("discard", "Discard"))}</div></form>`;
  }
  /** Put text in the transcript box of the open agenda (and redraw). */
  const setTx = (id, text) => { const m = MU(id); m.tx = String(text || "").slice(0, 200000); m.busy = ""; m.err = ""; renderBody(); refocus(".agd-tx"); };
  /** Transcribe audio with the engine Settings → AI → Voice capture chose (offline engine first when chosen; AFA.transcribe), keeping the file only when asked. */
  async function transcribeAudio(a, blob, name) {
    const m = MU(a.id); const keep = m.keep == null ? keepDefault() : m.keep;
    m.busy = T("txBusy", "Transcribing…"); m.err = ""; renderBody();
    try {
      const text = await AFA.transcribe(blob, name);
      if (keep) DX.deliver(DX.safeName(nameOf(a) + " " + today()) + "." + (String(name).split(".").pop() || "webm"), blob, blob.type || "audio/webm");
      setTx(a.id, (m.tx ? m.tx + "\n\n" : "") + String(text || "").trim());
    } catch (e) { m.busy = ""; m.err = (e && e.message) || T("txFail", "The recording couldn't be transcribed."); renderBody(); }
  }
  DO["agd-file"] = el => {
    const a = cur(); const f = el.files && el.files[0]; if (!a || !f) return;
    if (/^(audio|video)\//.test(f.type) || /\.(webm|ogg|mp3|m4a|wav|mp4|aac|flac)$/i.test(f.name)) { if (!providers().stt) { MU(a.id).err = T("noStt", "Transcribing audio needs speech to text (Settings → AI → Voice capture)."); renderBody(); return; } transcribeAudio(a, f, f.name); return; }
    if (f.size > 5 * 1048576) { MU(a.id).err = T("tooBig", "That file is too big for a transcript."); renderBody(); return; }
    f.text().then(t => setTx(a.id, C.parseTranscript(t, f.name)), () => { MU(a.id).err = T("readFail", "The file couldn't be read."); renderBody(); });
  };
  DO["agd-tx"] = el => { const a = cur(); if (a) MU(a.id).tx = el.value.slice(0, 200000); };
  DO["agd-keeptx"] = el => { const a = cur(); if (a) MU(a.id).keepTx = !!el.checked; };
  DO["agd-keep"] = el => { const a = cur(); if (a) MU(a.id).keep = !!el.checked; };
  DO["agd-pubtx"] = el => { const a = edit(); if (!a) return; a.pubTx = !!el.checked; save(a); refocus('[data-do="agd-pubtx"]'); };
  DO["agd-rec"] = async () => {
    const a = cur(); if (!a) return; const u = U();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const rec = new MediaRecorder(stream); const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); const type = rec.mimeType || "audio/webm"; const blob = new Blob(chunks, { type }); u.rec = null; transcribeAudio(a, blob, "meeting." + (/ogg/.test(type) ? "ogg" : /mp4|m4a|aac/.test(type) ? "m4a" : "webm")); };
      u.rec = { id: a.id, rec }; rec.start(1000); renderBody(); refocus('[data-do="agd-rec-stop"]');
    } catch (e) { MU(a.id).err = T("micFail", "The microphone couldn't be used: {why}", { why: (e && e.message) || "" }); renderBody(); }
  };
  DO["agd-rec-stop"] = () => { const r = U().rec; if (r && r.rec.state !== "inactive") r.rec.stop(); };
  DO["agd-draft"] = async () => {
    const a = cur(); if (!a) return; const m = MU(a.id); const box = $("#viewBody .agd-tx"); if (box) m.tx = box.value.slice(0, 200000);
    if (!m.tx.trim()) { m.err = T("txNeed", "Add a transcript first."); renderBody(); return; }
    const v = C.viewItems(a, ctx()); const p = personOf(a);
    const { context, keys } = C.minutesContext(a, v, { title: nameOf(a), who: p && p.name, people: people(), status: statusL });
    m.busy = T("drafting", "Drafting minutes…"); m.err = ""; renderBody();
    try {
      const raw = await AFA.meetingJSON(m.tx, { schema: C.MINUTES_SCHEMA, context, max: 30000, rules: "Use only the agenda item keys given. Owners are \"me\" or a name from the people listed or said in the meeting." });
      m.review = C.cleanMinutes(raw, { keys, people: people() }); m.busy = "";
      renderBody(); refocus("#agd-rev-h");
    } catch (e) { m.busy = ""; m.err = e && /^minutes:/.test(e.message || "") ? T("badJson", "The AI's answer couldn't be used. Try again.") : (e && e.message) || T("badJson", "The AI's answer couldn't be used. Try again."); renderBody(); }
  };
  DO["agd-discard"] = () => { const a = cur(); if (!a) return; MU(a.id).review = null; renderBody(); refocus('[data-do="agd-draft"]'); };
  /** Apply reviewed minutes: outcomes and discussed boxes, new topics as talking points, actions as tasks (mine) or
   *  waiting-fors on their owner (also put on that person's agenda), and the minutes kept for the meeting record. */
  DO["agd-apply"] = form => {
    const a = edit(); if (!a) return; const m = MU(a.id); const r = m.review; if (!r) return;
    const f = n => form.querySelector(`[name="${n}"]`);
    r.items.forEach((x, i) => { const d = f("it-d-" + i), o = f("it-o-" + i); const p = { done: !!(d && d.checked) }; const out = o ? C.clean(o.value, 1000) : ""; if (out) p.note = out; setItem(a, x.key, p); });
    r.topics.forEach((t, i) => { const c = f("tp-" + i); if (c && c.checked) a.items = (a.items || []).concat([{ id: newId(), sec: a.cap || a.sections[0].id, text: t }]); });
    const acts = []; const others = [];
    r.actions.forEach((x, i) => {
      const c = f("ac-" + i); if (!c || !c.checked) return; const title = C.clean((f("ac-t-" + i) || {}).value, 200); if (!title) return;
      const owner = ((f("ac-o-" + i) || {}).value || ""); const due = (f("ac-d-" + i) || {}).value || "";
      const fields = { title, status: owner ? "waiting" : "next", notes: T("fromMinutes", "From the minutes of {name}, {date}.", { name: nameOf(a), date: today() }) };
      if (owner) fields.assignee = owner; if (/^\d{4}-\d{2}-\d{2}$/.test(due)) fields.due = due;
      const t = createTask(fields); acts.push({ title, owner, task: t.id });
      if (owner) others.push([owner, t.id]);
    });
    const summary = C.clean(form.summary.value, 4000, true);
    a.minutes = Object.assign({ at: Date.now(), summary, actions: (a.minutes && a.minutes.actions || []).concat(acts).slice(0, 60) }, m.keepTx && m.tx ? { transcript: m.tx.slice(0, 100000) } : {});
    save(a, { quiet: true });
    // a waiting-for on a person with an agenda goes on that agenda too, so it comes up at the next one-to-one
    others.forEach(([owner, id]) => { const pp = people().find(p => p.name === owner); const pa = pp && list().find(x => x.kind === "person" && x.personId === pp.id && !x.closed); if (!pa) return; const c = clone(pa); c.items = (c.items || []).concat([{ id: newId(), sec: c.cap || c.sections[0].id, task: id }]); save(c, { quiet: true }); });
    MU(a.id).review = null; if (!m.keepTx) m.tx = "";
    renderBody(); toast(T("applied", "Minutes applied: {n} actions created.", { n: acts.length })); refocus(".agd-mins summary");
  };

  /* ---------- item state ---------- */
  /** Change one item: a real item by id, or a captured task's marks ("t:<task id>"). */
  function setItem(a, key, patch) {
    if (key.startsWith("t:")) { const id = key.slice(2); const m = Object.assign({}, (a.marks || {})[id], patch); Object.keys(m).forEach(k => { if (m[k] === "" || m[k] === false || m[k] == null) delete m[k]; }); a.marks = Object.assign({}, a.marks); if (Object.keys(m).length) a.marks[id] = m; else delete a.marks[id]; }
    else a.items = (a.items || []).map(it => (it.id === key ? Object.assign({}, it, patch) : it));
  }
  const viewOf = (a, key) => C.viewItems(a, ctx()).find(x => x.key === key);
  /** The current agenda as an editable copy, or null. */
  const edit = () => { const a = cur(); return a ? clone(a) : null; };

  DO["agd-go"] = el => { if (el.dataset.close) closeModal(); U().confirm = null; go(el.dataset.v); };
  DO["agd-open"] = el => openDrawer(el.dataset.v);
  DO["agd-new"] = form => {
    const kind = form.kind.value, name = form.name.value.trim(); if (!name) { form.name.focus(); return; }
    const o = { kind, name, tpl: form.tpl.value };
    if (kind === "person") { const p = personFor(name); o.personId = p.id; o.name = p.name; }
    const a = create(o); U().pre = null; go("agenda-" + a.id); refocus(".agd-add input");
  };
  DO["agd-start"] = el => { const p = people().find(x => x.id === el.dataset.id); if (!p) return; const a = create({ kind: "person", name: p.name, personId: p.id, tpl: "b:1on1" }); go("agenda-" + a.id); };
  DO["agd-person"] = el => {
    const p = people().find(x => x.id === el.dataset.id); if (!p) return;
    const a = list().find(x => x.kind === "person" && x.personId === p.id && !x.closed);
    if (a) { go("agenda-" + a.id); return; }
    U().pre = { kind: "person", name: p.name, tpl: "b:1on1" }; go("agendas"); refocus('.agd-new select[name="tpl"]');
  };
  DO["agd-add"] = form => {
    const a = edit(); const text = (form.text.value || "").trim(); if (!a || !text) return;
    if ((a.items || []).length >= C.MAX_ITEMS) { toast(T("full", "This agenda is full.")); return; }
    a.items = (a.items || []).concat([{ id: newId(), sec: form.dataset.sec, text: text.slice(0, 500) }]); save(a);
    refocus(`.agd-add[data-sec="${q(form.dataset.sec)}"] input`);
  };
  DO["agd-done"] = el => { const a = edit(); if (!a) return; setItem(a, el.dataset.v, { done: !!el.checked }); save(a); refocus(`.agd-done[data-v="${q(el.dataset.v)}"]`); };
  DO["agd-more"] = el => { const u = U(); u.open = u.open === el.dataset.v ? null : el.dataset.v; renderBody(); refocus(u.open ? `.agd-it[data-key="${q(u.open)}"] textarea` : `.agd-more[data-v="${q(el.dataset.v)}"]`); };
  DO["agd-note"] = form => {
    const a = edit(); const key = form.dataset.v; if (!a) return;
    const p = { note: form.note.value.trim().slice(0, 2000), sec: form.sec.value };
    if (form.standing) p.standing = form.standing.checked;
    setItem(a, key, p); U().open = null; save(a); refocus(`.agd-more[data-v="${q(key)}"]`);
  };
  /** Replace a talking point with a live reference to task id (keeping its section, discussed state and outcome). */
  const toRef = (a, key, id) => { a.items = a.items.map(it => (it.id === key ? Object.assign({ id: it.id, sec: it.sec, task: id }, it.done ? { done: true } : {}, it.note ? { note: it.note } : {}) : it)); };
  DO["agd-task"] = el => {
    const a = edit(); const x = a && viewOf(a, el.dataset.v); if (!x || x.kind !== "text") return;
    const t = createTask({ title: x.text, notes: x.note || "", status: "next" });
    toRef(a, x.key, t.id); U().open = null; save(a); toast(T("madeTask", "Task created: {title}", { title: t.title }));
    refocus(`.agd-ref[data-v="${q(t.id)}"]`);
  };
  DO["agd-wait"] = el => {
    const a = edit(); const x = a && viewOf(a, el.dataset.v); if (!x) return;
    const sel = el.closest("form") && el.closest("form").wp; const who = sel ? sel.value : ""; if (!who) { toast(T("noPeople", "Add the person in People first.")); return; }
    let id;
    if (x.kind === "text") { const t = createTask({ title: x.text, notes: x.note || "", status: "waiting", assignee: who }); id = t.id; toRef(a, x.key, id); }
    else if (x.task) { id = x.task.id; updateTask(id, { status: "waiting", assignee: who }); }
    else return;
    U().open = null; save(a); toast(T("madeWait", "Waiting for {name}: {title}", { name: who, title: S.tasks[id].title }));
    refocus(`.agd-ref[data-v="${q(id)}"]`);
  };
  DO["agd-rm"] = el => {
    const a = edit(); const x = a && viewOf(a, el.dataset.v); if (!x) return;
    if (x.kind === "cap") { const tags = C.tagsOf(a, people()); updateTask(x.taskId, { contexts: (x.task.contexts || []).filter(c => !tags.includes(String(c).toLowerCase())) }); setItem(a, x.key, { done: false, note: "", sec: "" }); }
    else a.items = a.items.filter(it => it.id !== x.key);
    U().open = null; save(a); refocus(".agd-add input");
  };
  DO["agd-next"] = el => { const a = edit(); if (!a) return; if (el.value) a.next = el.value; else delete a.next; save(a); refocus('[data-do="agd-next"]'); };
  DO["agd-every"] = el => { const a = edit(); if (!a) return; a.every = +el.value || 0; save(a); refocus('[data-do="agd-every"]'); };
  DO["agd-del"] = () => {
    const u = U(); const a = cur(); if (!a) return;
    if (u.confirm !== "del") { u.confirm = "del"; renderBody(); refocus('[data-do="agd-del"]'); return; }
    u.confirm = null; setSetting("agendas", list().filter(x => x.id !== a.id)); toast(T("deleted", "Deleted the agenda for {name}.", { name: nameOf(a) })); go("agendas");
  };
  DO["agd-share"] = () => { const a = cur(); if (a) DocsPublish.open("agenda:" + a.id); };

  /* ---------- finish meeting ---------- */
  DO["agd-finish"] = () => {
    const a = cur(); if (!a) return; const v = C.viewItems(a, ctx()); const d = v.filter(x => x.done).length;
    openModal(String(html`<form class="agd-fin stack" data-form="fl" data-do="agd-finish-go" autocomplete="off"><h2>${T("finishT", "Finish the meeting")}</h2>
      <p>${T("finishX", "{d} of {n} items were discussed. A dated record of all of them is kept in Past sessions; the {r} not discussed roll over to the next session.", { d, n: v.length, r: v.length - d })}</p>
      ${v.some(x => x.kind === "cap") ? html`<label class="switch"><input type="checkbox" name="complete" checked><span>${T("finishDone", "Complete discussed tasks that were captured with @ for this agenda")}</span></label>` : ""}
      <div class="row-btns"><button type="submit" class="btn primary">${T("finish", "Finish meeting")}</button><button type="button" class="btn" data-act="close-modal">${T("cancel", "Cancel")}</button></div></form>`));
  };
  DO["agd-finish-go"] = form => {
    const a = cur(); if (!a) return;
    const r = C.finish(a, ctx(), { now: Date.now(), date: today(), id: newId, complete: !!(form.complete && form.complete.checked) });
    closeModal();
    r.complete.forEach(id => { if (S.tasks[id] && isOpen(S.tasks[id])) completeTask(id); });
    const tags = C.tagsOf(a, people());
    r.uncontext.forEach(id => { const t = S.tasks[id]; if (t) updateTask(id, { contexts: (t.contexts || []).filter(c => !tags.includes(String(c).toLowerCase())) }); });
    save(r.agenda); toast(T("finished", "Meeting finished. The record is in Past sessions."));
    refocus(".agd-past summary");
  };

  /* ---------- templates ---------- */
  DO["agd-save-tpl"] = () => {
    const a = cur(); if (!a) return;
    openModal(String(html`<form class="stack" data-form="fl" data-do="agd-save-tpl-go" autocomplete="off"><h2>${T("saveTplT", "Save as template")}</h2><p class="muted">${T("saveTplX", "The template keeps this agenda's sections and standing items.")}</p>
      <label class="lbl">${T("tplName", "Template name")}<input class="ctl" name="name" required maxlength="120" value="${a.tpl ? a.tpl + " (" + nameOf(a) + ")" : nameOf(a)}"></label>
      <div class="row-btns"><button type="submit" class="btn primary">${T("saveNote", "Save")}</button><button type="button" class="btn" data-act="close-modal">${T("cancel", "Cancel")}</button></div></form>`));
  };
  DO["agd-save-tpl-go"] = form => { const a = cur(); const n = form.name.value.trim(); if (!a || !n) return; closeModal(); saveTpls(own().concat([C.toTemplate(a, n, "u" + newId())])); toast(T("tplSaved", "Saved the template “{name}”.", { name: n })); };
  DO["agd-tpl-new"] = () => { U().tpl = { name: "", sections: [{ title: T("tTopics", "Topics"), items: [] }] }; renderBody(); refocus('.agd-tpl-ed input[name="name"]'); };
  DO["agd-tpl-edit"] = el => {
    const t = templates().find(x => x.id === el.dataset.v); if (!t) return;
    U().tpl = t.id.startsWith("b:") ? { name: T("copyOf", "{name} (copy)", { name: t.name }), cap: t.cap, sections: clone(t.sections) } : clone(t);
    renderBody(); refocus('.agd-tpl-ed input[name="name"]');
  };
  DO["agd-tpl-cancel"] = () => { U().tpl = null; renderBody(); refocus('[data-do="agd-tpl-new"]'); };
  DO["agd-tpl-save"] = form => {
    const u = U(); const ed = u.tpl; if (!ed) return;
    const name = form.name.value.trim(); const sections = C.parseOutline(form.outline.value);
    if (!name || !sections.length) { toast(T("tplNeed", "A template needs a name and at least one section.")); return; }
    const t = Object.assign({}, ed, { id: ed.id || "u" + newId(), name, sections, updatedAt: Date.now() }); if (!(t.cap < sections.length)) t.cap = 0;
    u.tpl = null; saveTpls(own().some(x => x.id === t.id) ? own().map(x => (x.id === t.id ? t : x)) : own().concat([t]));
    refocus('[data-do="agd-tpl-new"]');
  };
  DO["agd-tpl-del"] = el => {
    const u = U(); const id = el.dataset.v;
    if (u.confirm !== "tpl-" + id) { u.confirm = "tpl-" + id; renderBody(); refocus(`[data-do="agd-tpl-del"][data-v="${q(id)}"]`); return; }
    u.confirm = null; saveTpls(own().filter(x => x.id !== id));
  };

  /* ---------- Add to agenda… (task menu, drawer) ---------- */
  /** The "Add to agenda…" dialog for a task: one button per open agenda, and a way to the Agendas page when there is none. */
  function pick(taskId) {
    const t = S.tasks[taskId]; if (!t) return;
    const ls = list().filter(a => !a.closed).sort((x, y) => nameOf(x).localeCompare(nameOf(y)));
    openModal(String(html`<div class="agd-pick"><h2>${T("pickT", "Add “{title}” to an agenda", { title: t.title })}</h2>${ls.length ? html`<div class="stack">${ls.map(a => html`<button type="button" class="choice" data-act="fl" data-do="agd-ref" data-v="${a.id}" data-id="${taskId}"${(a.items || []).some(it => it.task === taskId) ? " disabled" : ""}><b>${nameOf(a)}</b><span class="muted">${KIND[a.kind] ? KIND[a.kind]() : ""}${(a.items || []).some(it => it.task === taskId) ? html` · ${T("already", "already on it")}` : ""}</span></button>`)}</div>` : html`<p class="muted">${T("pickNone", "No agendas yet.")}</p>`}
      <div class="row-btns">${btn("agd-go", T("pickNew", "New agenda…"), { v: "agendas", cls: "", attrs: ' data-close="1"' })}<button type="button" class="btn" data-act="close-modal">${T("cancel", "Cancel")}</button></div></div>`));
  }
  DO["agd-pick"] = el => { S.ui.drawerMenu = false; pick(el.dataset.id || S.openId); };
  DO["agd-ref"] = el => {
    const a = byId(el.dataset.v); const id = el.dataset.id; if (!a || !S.tasks[id]) return;
    const c = clone(a); if (!(c.items || []).some(it => it.task === id)) c.items = (c.items || []).concat([{ id: newId(), sec: c.cap || c.sections[0].id, task: id }]);
    closeModal(); save(c); toast(T("added", "Added to the agenda for {name}.", { name: nameOf(c) }));
  };
  TASK_MENU.push({ at: 10, html: (t, mb) => (t && !t.deletedAt ? mb("agd-pick", esc(T("addTo", "Add to agenda…")), "people") : ""), run: (cm, v, ids) => { if (cm !== "agd-pick") return false; setTimeout(() => pick(ids[0]), 0); return true; } });
  TASK_MENU.sort((a, b) => (a.at || 0) - (b.at || 0)); // lazy items keep one order whichever Lazy group loads first (CONTRACT.md TASK_MENU)
  DRAWER_AFTER.push((t, dr) => {
    const m = t && S.ui.drawerMenu && dr && dr.querySelector(".menu"); if (!m || m.querySelector('[data-do="agd-pick"]') || t.deletedAt) return;
    const hr = m.querySelector("hr"); const b = String(html`<button type="button" data-act="fl" data-do="agd-pick" data-id="${t.id}">${icH("people")}${T("addTo", "Add to agenda…")}</button>`);
    if (hr) hr.insertAdjacentHTML("beforebegin", b); else m.insertAdjacentHTML("beforeend", b);
  });
  DRAWER_SECTIONS.push(t => {
    if (!t || t.deletedAt) return "";
    const on = list().filter(a => !a.closed && C.viewItems(a, { tasks: { [t.id]: t }, people: people() }).some(x => x.taskId === t.id));
    return on.length ? String(html`<div class="agd-on"><div class="section-t">${T("onH", "On agendas")}</div><div class="hstack agd-wrap">${on.map(a => html`<button type="button" class="chip btnchip" data-act="fl" data-do="agd-go" data-v="agenda-${a.id}">${icH("people")}${nameOf(a)}</button>`)}</div></div>`) : "";
  });
  /* the People page: an Agenda button on each person */
  AFTER.push(m => {
    if (!m || m.kind !== "people") return;
    $$('#viewBody .fl-person [data-do="person-edit"]').forEach(e => { if (e.parentElement.querySelector('[data-do="agd-person"]')) return; e.insertAdjacentHTML("beforebegin", String(btn("agd-person", T("agenda", "Agenda"), { id: e.dataset.id, icon: "people", attrs: ` aria-label="${esc(T("agendaFor", "Agenda for {name}", { name: (people().find(p => p.id === e.dataset.id) || {}).name || "" }))}"` }))); });
  });

  /* ---------- published copy (js/notes/docs-publish.js: the page renderer and sanitiser of the sync server) ---------- */
  /** The copy "agenda:<id>" publishes: a page whose Markdown has tasks' title and status only; tasks of a shared space are left out. */
  function docFor(id) {
    const a = byId(id); if (!a) return null;
    const SP = typeof TrellisSpaces === "object" && TrellisSpaces.isSpaceWs ? TrellisSpaces : null;
    const md = C.markdown(a, { tasks: S.tasks, people: people(), status: statusL, skip: t => !!(SP && t.workspaceId && SP.isSpaceWs(t.workspaceId)),
      labels: { next: T("pubNext", "Next session: {date}"), removed: T("removed", "(a removed task)"), minutes: T("minutes", "Minutes"), minutesOf: T("minutesOf", "Minutes of {date}"), actions: T("actions", "Actions"), transcript: T("txKept", "Transcript") } });
    return { kind: "page", title: nameOf(a) + (a.tpl ? " · " + a.tpl : ""), doc: { md, images: {} } };
  }
  DocsPublish.kinds.agenda = docFor;

  addStyle(`
.agd-h{font-size:14px;margin:18px 0 6px}
.agd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}
.agd-tip{font-size:12px;margin:6px 0}
.agd-rows,.agd-list{list-style:none;margin:0;padding:0}
.agd-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--line)}
.agd-link,.agd-ref{background:none;border:0;padding:0;color:var(--fg);cursor:pointer;text-align:left;font:inherit}
.agd-ref{text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px}
.agd-bar{flex-wrap:wrap;gap:8px;margin-bottom:6px}
.agd-inl{display:inline-flex;align-items:center;gap:6px}
.agd-sec{margin-top:6px}
.agd-it{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;padding:7px 0;border-bottom:1px solid var(--line)}
.agd-it .agd-done{margin-top:4px}
.agd-main{flex:1;min-width:0;overflow-wrap:anywhere}
.agd-it.done .agd-text,.agd-it.done .agd-ref{color:var(--muted);text-decoration:line-through}
.agd-st.done{opacity:.75}
.agd-note{font-size:13px;color:var(--muted);margin-top:2px;white-space:pre-wrap}
.agd-opts{flex-basis:100%;display:flex;flex-direction:column;gap:8px;padding:8px 0 4px 26px}
.agd-wrap{flex-wrap:wrap;gap:8px;align-items:center}
.agd-add{margin:8px 0 4px;gap:6px}
.agd-add .ctl{flex:1;min-width:0}
.agd-past{margin-top:18px}
.agd-past summary{cursor:pointer;font-weight:600}
.agd-rec{margin:6px 0 6px 12px}
.agd-rec li.done{color:var(--fg)}
.agd-on{margin:10px 16px}
.agd-capl{font-weight:400;font-size:12px}
.agd-mins{margin-top:16px}
.agd-mins summary{cursor:pointer}
.agd-mins>*+*{margin-top:8px}
.agd-file{position:relative;overflow:hidden;cursor:pointer}
.agd-file input{position:absolute;inset:0;opacity:0;cursor:pointer}
.agd-tx{width:100%;resize:vertical}
.agd-rv{display:flex;flex-direction:column;gap:4px;margin:6px 0}
.agd-rv.hstack{flex-direction:row}
.agd-grow{flex:1;min-width:160px}
.agd-min ul{margin:4px 0;padding-left:18px}
.agd-live{color:var(--danger,#b3261e);font-weight:600}
`);
  return { title, docFor, create, list, templates, save, cur, pick };
})();
