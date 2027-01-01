/* "What was that?" (strings ckw.*): check-ins for work outside Trellis, in the desktop app. Off by default, chosen per kind of
 * work: mail answered, documents, calls. The desktop app (desktop/src-tauri/src/activity.rs) sends {kind, title, reply, mins} when
 * such a piece of work is over; a card then asks what it was:
 *   - an update to a task (the one that matches best is offered by name; else a list with a search): a dated line in its notes;
 *   - a new task in the Inbox, named by the person in a field that suggests the title;
 *   - a two-minute task that is already done: recorded as done (estimate 2), so the day's record is complete;
 *   - not a task.
 * What was seen stays on this computer and is forgotten with the answer: a title is held in memory only (never in settings,
 * storage, a log, a notification or the live region), and leaves the queue with any answer. The lines and tasks written say what
 * kind of work it was, not its title; only a name the person saves is kept. Unanswered ones go when the day ends, when
 * check-ins are switched off and with the page; at most QUEUE wait. To ask once a day about the same title, a salted number
 * made from it is kept in memory, not the title.
 * The questions wait until Trellis is in front, so an answer to an e-mail is not followed by an interruption; "Tell me right
 * away" adds a notification. Titles are untrusted text (an e-mail's subject is written by someone else): drawn through html``,
 * one line, never parsed for dates, tags or links.
 * Settings written: checkins.desk {mail, docs, calls, now} (not in SYNC_KEYS). Loads lazily: the last file of the Lazy group
 * "checkins" (js/review/flows.js), after js/review/checkins.js, whose Settings section draws deskHTML. ACT ckw-*.
 * Tests: test/checkin-desktop.smoke.js (CKW-xx); the ranking: test/checkin-core.test.js (CKC-16); the watcher: activity.rs. */
"use strict";
const CheckinDesktop = (() => {
  const C = CheckinCore, { html } = HtmlTag, IT = LXP("ckw."), CARD = "desk", QUEUE = 20, KINDS = ["mail", "docs", "calls"];
  const there = () => !!window.__TAURI__; // the desktop app, where js/platform/platform.js is always loaded
  const call = (cmd, a) => TrellisPlatform.invoke(cmd, a);
  const EVENT = { type: "object", extra: "drop", keys: { kind: { type: "text", max: 10 }, title: { type: "text", max: 1000 }, reply: { type: "boolean" }, mins: { type: "number" } } }; // the inbound boundary (lib/inbound.js)
  let listening = false;
  /** @type {{kind: string, title: string, reply: boolean, mins: number}[]} */ const queue = [];
  const SALT = crypto.getRandomValues(new Int32Array(1))[0];
  let seen = new Set(), seenDay = "", support = "", picking = false;
  const cfg = () => (S.settings.checkins || {}).desk || {}, chosen = () => KINDS.filter(k => cfg()[k]);
  const on = () => there() && S.settings.checkinMode === true && chosen().length > 0;

  /** Start or stop the watcher so that it follows the settings. A No in the system's dialog switches the kinds off again. */
  async function follow() {
    if (!there()) return;
    try {
      if (on() && !listening) { listening = true; await TrellisPlatform.listen("trellis://activity", TrellisInbound.guard("native.activity", EVENT, saw, x => x)); }
      if (on()) support = await call("activity_start", { kinds: chosen() });
      else { queue.length = 0; CueCard.close(CARD); await call("activity_stop"); }
    } catch (e) { setDesk({ mail: false, docs: false, calls: false }); toast(IT("denied", "Trellis will not look at other windows.")); }
    refreshSettingsPage();
  }
  const setDesk = d => setSetting("checkins", Object.assign({}, S.settings.checkins, { desk: Object.assign({}, cfg(), d) }));

  /** A piece of work ended outside Trellis: put it in the queue. */
  function saw(w) {
    if (!on() || !w || !KINDS.includes(w.kind) || !cfg()[w.kind]) return;
    const title = oneLine(w.title), key = mark(w.kind + "|" + title.toLowerCase()); if (!title) return; newDay(); if (seen.has(key)) return; seen.add(key);
    queue.push({ kind: w.kind, title, reply: w.reply === true, mins: Math.max(1, Math.min(1440, Math.round(+w.mins) || 1)) }); if (queue.length > QUEUE) queue.shift();
    if (cfg().now && !document.hasFocus()) call("notify", { title: IT("noteT", "What was that?"), body: IT("noteP", "Trellis has a short question about what you just did.") }).catch(() => {});
    next();
  }
  /** A new day: forget what was not answered, and what was asked. */
  function newDay() { if (seenDay === today()) return; seenDay = today(); seen = new Set(); queue.length = 0; picking = false; CueCard.close(CARD); }
  /** A number for text, different after every start, from which the text cannot be read back. */
  const mark = text => { let h = SALT; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h; };
  /** One line of at most 200 characters, without control or direction characters. */
  const oneLine = s => [...String(s == null ? "" : s)].filter(c => !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(c)).join("").replace(/\s+/g, " ").trim().slice(0, 200);

  /** Ask about the first in the queue, once Trellis is in front and free. */
  function next() { newDay(); if (!queue.length) { CueCard.close(CARD); return; } if (!picking && on() && S.ready && !isLocked() && document.hasFocus() && !document.hidden && mw.hidden) draw(); }
  const answered = () => { const q = queue.shift(); picking = false; next(); return q; };
  const btn = (a, label, primary, v) => html`<button type="button" class="btn ${primary ? "primary" : ""}" data-act="${a}" data-v="${v || ""}">${label}</button>`;
  const open = () => Object.values(S.tasks).filter(t => isOpen(t) && !t.deletedAt);
  const TITLE = { mail: q => (q.reply ? IT("mailT", "You answered an e-mail. What was it?") : IT("readT", "You spent time on an e-mail. What was it?")), docs: () => IT("docsT", "You worked on a document. What was it?"), calls: () => IT("callsT", "You were in a call. What was it?") };
  /** The card for the first piece of work in the queue. */
  function draw() {
    const q = queue[0], like = C.rank(q.title, open(), 1, 0.5)[0], left = queue.length - 1;
    CueCard.show({ id: CARD, tone: "ask", title: TITLE[q.kind](q), onClose: () => { queue.length = 0; picking = false; }, body: html`<p class="ckw-what">“${q.title}”</p><div class="cue-acts">${like ? btn("ckw-into", IT("updateOf", "An update to “{title}”", { title: like.title }), true, like.id) : ""}${btn("ckw-which", like ? IT("other", "An update to another task") : IT("update", "An update to a task"), !like)}${btn("ckw-new", IT("new", "A new task"))}${btn("ckw-two", IT("two", "A two-minute task, done"))}${btn("ckw-none", IT("none", "Not a task"))}</div>
      ${left ? html`<p class="muted">${left === 1 ? IT("oneMore", "One more after this.") : IT("more", "{n} more after this.", { n: left })} <button type="button" class="cue-link" data-act="cue-close">${IT("skipAll", "Skip them all")}</button></p>` : ""}` });
  }

  /* ----- the answers ----- */
  /** What kind of work it was, in words: all that is kept of it. */
  const HOW = { mail: q => (q.reply ? IT("lineMail", "answered an e-mail") : IT("lineRead", "e-mail ({mins} min)", { mins: q.mins })), docs: q => IT("lineDocs", "worked on a document ({mins} min)", { mins: q.mins }), calls: q => IT("lineCalls", "call ({mins} min)", { mins: q.mins }) };
  const focusCard = sel => { const f = /** @type {HTMLElement|null} */ (document.querySelector("#cues " + sel)); if (f) f.focus(); };
  /** The open tasks most like text, as buttons. */
  const listHTML = text => { const l = C.rank(text, open(), 6, 0); return l.length ? html`${l.map(t => html`<button type="button" class="btn ckw-pick" data-act="ckw-into" data-v="${t.id}">${t.title || IT("untitled", "Untitled")}</button>`)}` : html`<p class="muted">${IT("noTasks", "There are no open tasks.")}</p>`; };
  ACT["ckw-which"] = () => {
    const q = queue[0]; if (!q) return; picking = true;
    CueCard.show({ id: CARD, tone: "ask", title: IT("whichT", "Which task?"), onClose: () => { picking = false; queue.length = 0; }, body: html`<p class="ckw-what">“${q.title}”</p><label class="lbl">${IT("search", "Search your open tasks")}<input class="ctl" id="ckwSearch" type="search" autocomplete="off"></label><div class="ckw-list" id="ckwList" role="group" aria-label="${IT("matches", "Matching tasks")}">${listHTML(q.title)}</div><div class="cue-acts">${btn("ckw-back", IT("back", "Back"))}</div>` }); focusCard("#ckwSearch");
  };
  ACT["ckw-back"] = () => { picking = false; next(); focusCard(".btn"); };
  document.addEventListener("input", e => { const el = /** @type {any} */ (e.target); if (el && el.id === "ckwSearch" && queue[0]) { const l = document.getElementById("ckwList"); if (l) l.innerHTML = String(listHTML(el.value.trim() || queue[0].title)); } });
  ACT["ckw-into"] = (el, e, c) => {
    const t = S.tasks[c.v], q = answered(); if (!q || !t) return; const before = t.notes || "";
    updateTask(t.id, { notes: (before ? before.trimEnd() + "\n" : "") + today() + ": " + HOW[q.kind](q) });
    toast(IT("added", "Added to “{title}”.", { title: t.title }), () => { if (S.tasks[t.id]) updateTask(t.id, { notes: before }); render(); }); render();
  };
  /** Make a task, with Undo. */
  const make = (f, msg) => { const t = createTask(f); toast(msg, () => { trashTask(t.id, { silent: true }); render(); }); render(); };
  ACT["ckw-new"] = () => {
    const q = queue[0]; if (!q) return; picking = true;
    CueCard.show({ id: CARD, tone: "ask", title: IT("nameT", "Name the new task"), onClose: () => { picking = false; queue.length = 0; }, body: html`<form class="stack" data-form="ckw-new"><label class="lbl">${IT("name", "Task")}<input class="ctl" name="title" maxlength="500" required autocomplete="off" value="${q.title}"></label><p class="muted">${IT("nameP", "Only what you save here is kept.")}</p><div class="cue-acts"><button type="submit" class="btn primary">${IT("save", "Save")}</button>${btn("ckw-back", IT("back", "Back"))}</div></form>` }); focusCard("input");
  };
  ACT["form:ckw-new"] = f => { const title = f.title.value.trim(); if (!title) return; answered(); make({ title, status: "inbox" }, IT("made", "Added to your Inbox.")); };
  ACT["ckw-two"] = () => { const q = answered(); if (q) make({ title: IT("twoTitle", "Two-minute task: {what}", { what: HOW[q.kind](q) }), status: "done", estimate: 2 }, IT("logged", "Recorded as done.")); };
  ACT["ckw-none"] = () => { answered(); };

  /* ----- Settings ----- */
  const sw = (k, label) => html`<label class="switch"><input type="checkbox" data-act-change="ckw-kind" data-v="${k}" ${cfg()[k] ? "checked" : ""}><span>${label}</span></label>`;
  const WHY = { permission: () => IT("whyMac", "macOS has not allowed it yet: open System Settings → Privacy & Security → Screen Recording, switch Trellis on, then start Trellis again. macOS keeps window titles under that permission; Trellis reads only the titles."), wayland: () => IT("whyWayland", "This desktop uses Wayland, which shows no program the windows of others. Most windows will not be noticed."), none: () => IT("whyNone", "Window titles cannot be read on this computer.") };
  /** The part of the check-ins section about work outside Trellis (html``). */
  const deskHTML = () => html`<fieldset class="ckn-kinds"><legend>${IT("deskT", "Work outside Trellis")}</legend>${there() ? html`<p class="muted">${IT("deskP", "After each of these, Trellis asks: an update to a task (which one), a new task, or a two-minute task? It reads window titles of these programs only. They stay on this computer and are forgotten as soon as you answer. Private browser windows are ignored.")}</p>
    ${sw("mail", IT("mail", "E-mails I answer"))}${sw("docs", IT("docs", "Documents I work on"))}${sw("calls", IT("calls", "Calls"))}${chosen().length ? sw("now", IT("now", "Tell me right away, not when I come back to Trellis")) : ""}${chosen().length && WHY[support] ? html`<p role="status">${WHY[support]()}</p>` : ""}` : html`<p class="muted">${IT("deskOnly", "The desktop app can also ask about e-mails you answer, documents and calls. A browser cannot see other programs.")}</p>`}</fieldset>`;
  ACT["ckw-kind"] = el => { const k = el.dataset.v; setDesk({ [k]: !!el.checked }); if (k !== "now") follow(); };

  /* platform.js is the last script of the packaged app: this file can be there first. */
  const start = () => { if (!there()) return; window.addEventListener("focus", () => setTimeout(next, 300)); window.setInterval(newDay, 6e4); if (on()) follow(); };
  if (document.readyState === "complete") start(); else window.addEventListener("load", start);
  addStyle(".ckw-what{font-weight:600;overflow-wrap:anywhere}.ckw-list{display:flex;flex-direction:column;gap:6px;margin-top:8px}.ckw-pick{justify-content:flex-start;text-align:left;white-space:normal;overflow-wrap:anywhere}.cue .btn{white-space:normal;text-align:left;overflow-wrap:anywhere}");
  return Object.freeze({ deskHTML, follow, saw, waiting: () => queue.length });
})();
