/* Agendas, the pure part (prefix agd): the data rules behind the agenda builder of js/review/agendas.js. No DOM, no
 * globals besides its own name: the first file of the Lazy group "agendas" (registered by js/review/flows.js; loads when the
 * browser is idle or on first use), and a CommonJS module in Node for its unit tests.
 *
 * Data (settings keys, synced as library data through lib/sync-merge.js SYNC_KEYS, merged per item id by updatedAt; kept
 * in backups and the settings file):
 *   settings.agendas = [{id, updatedAt, createdAt, kind: "person"|"meeting"|"oneoff", name, personId?, tag, tpl,
 *     sections: [{id, title}], cap (the section id captured items land in), items: [{id, sec, text? | task?, done?, note?,
 *     standing?}], marks: {taskId: {done?, note?, sec?}} (state of tasks captured with @tag), next? ("YYYY-MM-DD"),
 *     every? (days), history: [{id, at, date, items: [{sec, text, note?, done, task?, status?}]}], closed?}]
 *   settings.agendaTemplates = [{id, updatedAt, name, cap?, sections: [{title, items: [text]}]}] (the user's own;
 *     the built-ins below are code, ids "b:…").
 * An agenda collects three kinds of items: free-text talking points (items with text), live references to tasks (items
 * with task: the task's current title, status and due date are shown) and tasks captured with an @context equal to the
 * agenda's tag (an @Name for a person, the hyphenated meeting handle for a meeting; the quick-add parser already reads
 * them as contexts, and the person: filter of js/core/parse.js treats them the same way). Captured tasks are not copied:
 * their per-agenda state lives in marks.
 *
 * API (AgendaCore): BUILTINS(T), tagOf(name), tagsOf(agenda, people), instantiate(tpl, o), viewItems(agenda, ctx),
 *   finish(agenda, ctx, o), toTemplate(agenda, name, id), parseOutline(text), formatOutline(sections), markdown(agenda,
 *   ctx), addDays(ymd, n), MAX_HISTORY; minutes: parseTranscript(text, name), minutesContext(agenda, view, o),
 *   MINUTES_SCHEMA, cleanMinutes(raw, o) (the model's answer is untrusted: checked and capped), clean(v, n, multi).
 * Minutes (optional, Features → AI): settings.agendas[].minutes = {at, summary, actions: [{title, owner, task}], transcript?}
 *   for the meeting under way; Finish meeting moves it into the session's record (history[].minutes). pubTx: the published
 *   copy includes the kept transcript (off unless the user turns it on).
 * Tests: test/agenda-core.test.js (AGC-xx), test/agendas.smoke.js (AGD-xx). */
"use strict";
const AgendaCore = (() => {
  const MAX_HISTORY = 100, MAX_ITEMS = 500;
  const str = (v, n = 2000) => (v == null ? "" : "" + v).slice(0, n);
  const lc = s => str(s).toLowerCase();
  /** The built-in templates; T(key, English) translates a name or title (the app passes LX, Node tests pass none). */
  function BUILTINS(T) {
    const t = T || ((k, fb) => fb);
    const s = (title, items) => ({ title, items: items || [] });
    return [
      { id: "b:1on1", name: t("agd.t1on1", "1:1"), cap: 1, sections: [s(t("agd.tTheir", "Their updates")), s(t("agd.tMine", "My items")), s(t("agd.tFeedback", "Feedback"), [t("agd.tFeedback1", "Anything I could do better?")]), s(t("agd.tCareer", "Career"), [t("agd.tCareer1", "Progress on growth goals")])] },
      { id: "b:team", name: t("agd.tTeam", "Team sync"), cap: 2, sections: [s(t("agd.tWins", "Wins")), s(t("agd.tBlockers", "Blockers")), s(t("agd.tDecisions", "Decisions")), s(t("agd.tActions", "Actions"), [t("agd.tActions1", "Review last time's actions")])] },
      { id: "b:board", name: t("agd.tBoard", "Board meeting"), cap: 2, sections: [s(t("agd.tOpening", "Opening"), [t("agd.tApologies", "Apologies"), t("agd.tMinutes", "Approve the minutes of the last meeting"), t("agd.tArising", "Matters arising")]), s(t("agd.tReports", "Reports"), [t("agd.tChair", "Chair's report"), t("agd.tFinance", "Finance report")]), s(t("agd.tDecisions", "Decisions")), s(t("agd.tAob", "Any other business"))] },
      { id: "b:review", name: t("agd.tReview", "Project review"), cap: 1, sections: [s(t("agd.tProgress", "Progress")), s(t("agd.tRisks", "Risks and issues")), s(t("agd.tDecisions", "Decisions")), s(t("agd.tNext", "Next steps"))] },
      { id: "b:simple", name: t("agd.tSimple", "Simple list"), cap: 0, sections: [s(t("agd.tTopics", "Topics"))] },
    ];
  }
  /** The @context word for a name: lower case, spaces as hyphens, only letters, digits, "_" and "-" (what quick add reads after @). */
  const tagOf = name => lc(name).trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 60);
  /** The contexts that capture items for an agenda: a person's name (and its hyphenated form, like the person: filter), else its tag. */
  function tagsOf(a, people) {
    if (a.kind === "person") { const p = (people || []).find(x => x && x.id === a.personId); const n = lc(p ? p.name : a.name).trim(); return [...new Set([n, n.replace(/\s+/g, "-")])].filter(Boolean); }
    return a.tag ? [lc(a.tag)] : [];
  }
  /** A new agenda from a template. o: {id(), now, kind, name, personId?, tag?}; sections and standing items get fresh ids. */
  function instantiate(tpl, o) {
    const sections = (tpl.sections && tpl.sections.length ? tpl.sections : [{ title: "Topics", items: [] }]).map(x => ({ id: o.id(), title: str(x.title, 200), items: x.items || [] }));
    const items = [];
    sections.forEach(x => x.items.forEach(text => { if (str(text).trim()) items.push({ id: o.id(), sec: x.id, text: str(text, 500), standing: true }); }));
    const capI = Math.min(Math.max(0, tpl.cap | 0), sections.length - 1);
    const a = { id: o.id(), createdAt: o.now, updatedAt: o.now, kind: o.kind, name: str(o.name, 200), tag: o.kind === "person" ? "" : tagOf(o.tag || o.name), tpl: str(tpl.name, 200),
      sections: sections.map(x => ({ id: x.id, title: x.title })), cap: sections[capI].id, items, marks: {}, history: [] };
    if (o.personId) a.personId = o.personId;
    return a;
  }
  const isLive = t => !!t && !t.deletedAt && t.status !== "done" && t.status !== "archived" && !t.cancelled;
  /** The section an item shows in: its own when the agenda still has it, else the capture section. */
  const secOf = (a, id) => (a.sections || []).some(x => x.id === id) ? id : a.cap || ((a.sections || [])[0] || {}).id;
  /** Everything an agenda shows, in section order: [{key, sec, kind: "text"|"ref"|"cap", text, task, done, note, standing}].
   *  ctx: {tasks: {id: task}, people}. A reference whose task is gone shows with task null; captured tasks are the open
   *  tasks with one of tagsOf(a) as a context that are not referenced already. */
  function viewItems(a, ctx) {
    const tasks = (ctx && ctx.tasks) || {}; const out = [];
    const refd = new Set();
    (a.items || []).forEach(it => {
      if (it.task) { refd.add(it.task); const t = tasks[it.task]; out.push({ key: it.id, sec: secOf(a, it.sec), kind: "ref", text: t && !t.deletedAt ? str(t.title) : "", task: t && !t.deletedAt ? t : null, taskId: it.task, done: !!it.done, note: str(it.note), standing: !!it.standing }); }
      else out.push({ key: it.id, sec: secOf(a, it.sec), kind: "text", text: str(it.text), task: null, done: !!it.done, note: str(it.note), standing: !!it.standing });
    });
    const tags = tagsOf(a, ctx && ctx.people);
    if (tags.length && !a.closed) {
      Object.values(tasks).filter(t => isLive(t) && !refd.has(t.id) && (t.contexts || []).some(c => tags.includes(lc(c))))
        .sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0))
        .forEach(t => { const m = (a.marks || {})[t.id] || {}; out.push({ key: "t:" + t.id, sec: secOf(a, m.sec), kind: "cap", text: str(t.title), task: t, taskId: t.id, done: !!m.done, note: str(m.note), standing: false }); });
    }
    const order = new Map((a.sections || []).map((x, i) => [x.id, i]));
    return out.map((x, i) => [x, i]).sort((p, q) => (order.get(p[0].sec) ?? 1e9) - (order.get(q[0].sec) ?? 1e9) || p[1] - q[1]).map(p => p[0]);
  }
  /** "YYYY-MM-DD" plus n days (calendar days, no time zone). */
  function addDays(d, n) { const [y, m, dd] = String(d).split("-").map(Number); const x = new Date(Date.UTC(y, m - 1, dd + n)); return x.toISOString().slice(0, 10); }
  /** Finish a meeting: a dated record of every item, then the agenda for the next session. Discussed items leave it (standing
   *  ones stay, ticked off and emptied), undiscussed ones roll over with their notes; a repeating agenda's next date moves
   *  past o.date; a one-off agenda is closed. o: {now, date, id(), complete}. → {agenda, complete: [task ids], uncontext:
   *  [task ids]}: discussed captured tasks to complete (o.complete) or to take the agenda's @context off (so they leave it). */
  function finish(a, ctx, o) {
    const view = viewItems(a, ctx); const titleOf = id => ((a.sections || []).find(x => x.id === id) || {}).title || "";
    const rec = { id: o.id(), at: o.now, date: o.date, items: view.map(x => { const r = { sec: titleOf(x.sec), text: x.task ? str(x.task.title, 500) : x.text || "", done: x.done }; if (x.note) r.note = x.note; if (x.taskId) { r.task = x.taskId; if (x.task) r.status = x.task.status; } return r; }) };
    if (a.minutes) rec.minutes = a.minutes;
    const items = [];
    (a.items || []).forEach(it => { if (!it.done) items.push(Object.assign({}, it)); else if (it.standing) { const c = Object.assign({}, it, { done: false }); delete c.note; items.push(c); } });
    const marks = {}; const complete = [], uncontext = [];
    view.filter(x => x.kind === "cap").forEach(x => {
      if (x.done) (o.complete ? complete : uncontext).push(x.taskId);
      else { const m = Object.assign({}, (a.marks || {})[x.taskId] || {}); delete m.done; if (Object.keys(m).length) marks[x.taskId] = m; }
    });
    const n = Object.assign({}, a, { items, marks, updatedAt: o.now, history: [rec].concat(a.history || []).slice(0, MAX_HISTORY) }); delete n.minutes;
    if (a.kind === "oneoff") n.closed = true;
    else if (a.every > 0) { let d = a.next || o.date; let guard = 0; while (d <= o.date && guard++ < 1000) d = addDays(d, a.every); n.next = d; }
    return { agenda: n, complete, uncontext };
  }
  /** A template from an agenda: its sections and their standing items. */
  function toTemplate(a, name, id) {
    return { id, updatedAt: Date.now(), name: str(name, 200), cap: Math.max(0, (a.sections || []).findIndex(x => x.id === a.cap)),
      sections: (a.sections || []).map(x => ({ title: x.title, items: (a.items || []).filter(it => it.standing && it.text && it.sec === x.id).map(it => it.text) })) };
  }
  /** A template outline (one section per line, "- " before a standing item of the section above) → sections. */
  function parseOutline(text) {
    const out = [];
    String(text || "").split(/\r\n?|[\n\u2028\u2029]/).forEach(raw => {
      const l = raw.trim(); if (!l) return;
      const m = /^[-*•](.*)$/.exec(l);
      if (m) { if (!m[1].trim()) return; if (!out.length) out.push({ title: "Topics", items: [] }); out[out.length - 1].items.push(str(m[1].trim(), 500).trim()); }
      else out.push({ title: str(l, 200).trim(), items: [] });
    });
    return out.slice(0, 50);
  }
  /** Sections → the outline text parseOutline reads back. */
  const formatOutline = sections => (sections || []).map(x => [x.title].concat((x.items || []).map(i => "- " + i)).join("\n")).join("\n");
  /** One line of user text for Markdown: no line breaks, no leading block marks. */
  const line = s => str(s, 1000).replace(/\s+/g, " ").trim().replace(/^[#>|]+\s*/, "");
  /** The read-only published copy (Markdown, rendered by lib/doc-render.js on the sync server): sections, talking points
   *  with their outcomes, and referenced or captured tasks with their title and status only (never their notes or other
   *  fields, and not the outcome noted against them). ctx adds status(s) → label, skip(task) → true to leave a task out
   *  (a shared space's task in this personal copy) and labels {next, removed}. */
  function markdown(a, ctx) {
    const L = Object.assign({ next: "Next session: {date}", removed: "(a removed task)", minutes: "Minutes", minutesOf: "Minutes of {date}", actions: "Actions", transcript: "Transcript" }, ctx.labels || {});
    const view = viewItems(a, ctx); let md = a.next ? `*${L.next.replace("{date}", a.next)}*\n\n` : "";
    (a.sections || []).forEach(s => {
      const xs = view.filter(x => x.sec === s.id && !(x.task && ctx.skip && ctx.skip(x.task)));
      md += `## ${line(s.title)}\n\n`;
      if (!xs.length) { md += "- …\n\n"; return; }
      md += xs.map(x => `- [${x.done ? "x" : " "}] ` + (x.kind === "text" ? line(x.text) + (x.note ? ` — *${line(x.note)}*` : "") : x.task ? `**${line(x.task.title)}** · ${line(ctx.status ? ctx.status(x.task.status) : x.task.status)}` : L.removed)).join("\n") + "\n\n";
    });
    // the minutes: the current meeting's, else the last finished one's (summary and actions' title and status; the transcript
    // only when the agenda says so, pubTx)
    const last = (a.history || [])[0]; const mn = a.minutes ? { m: a.minutes, date: "" } : last && last.minutes ? { m: last.minutes, date: last.date } : null;
    if (mn) {
      md += `## ${line(mn.date ? L.minutesOf.replace("{date}", mn.date) : L.minutes)}\n\n`;
      if (mn.m.summary) md += String(mn.m.summary).split(/\n+/).map(line).filter(Boolean).join("\n\n") + "\n\n";
      const acts = (mn.m.actions || []).map(x => { const t = x.task && (ctx.tasks || {})[x.task]; if (t && ctx.skip && ctx.skip(t)) return ""; return `- ${line(t && !t.deletedAt ? t.title : x.title)}${t && !t.deletedAt ? " · " + line(ctx.status ? ctx.status(t.status) : t.status) : ""}`; }).filter(Boolean);
      if (acts.length) md += `**${line(L.actions)}**\n\n${acts.join("\n")}\n\n`;
      if (a.pubTx && mn.m.transcript) md += `### ${line(L.transcript)}\n\n` + String(mn.m.transcript).split("\n").map(line).filter(Boolean).slice(0, 2000).map(l => "> " + l).join("\n>\n") + "\n\n";
    }
    return md;
  }
  /* ---------- minutes from a meeting transcript (optional AI; js/review/agendas.js, js/ai/ai-writer.js meetingJSON) ---------- */
  const CTRL = /[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;
  /** Untrusted text → a plain string without control or direction characters, at most n characters (one line unless multi). */
  const clean = (v, n, multi) => { let x = typeof v === "string" ? v : ""; x = x.replace(/\r\n?/g, "\n").replace(CTRL, ""); if (!multi) x = x.replace(/\s+/g, " "); return x.trim().slice(0, n); };
  const MAX_TX = 200000;
  /** A transcript file exported from a meeting service → plain text, one "Speaker: words" line per turn where the file names
   *  speakers. WebVTT (WEBVTT header, cue timings, <v Name> voices, other tags dropped), SubRip (.srt: numbered cues with
   *  timings) or plain text (kept as it is). name: the file name (its extension helps tell the format). */
  function parseTranscript(text, name) {
    let s = String(text || "").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
    const ext = (/\.(\w+)$/.exec(String(name || "")) || [])[1] || "";
    const timing = /^\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3}/;
    const isVtt = /^WEBVTT\b/.test(s) || /^vtt$/i.test(ext), isSrt = !isVtt && (/^srt$/i.test(ext) || /^\s*\d+[ \t]*\n[ \t]*\d{1,2}:\d{2}:\d{2},\d{3}[ \t]*-->/.test(s));
    if (!isVtt && !isSrt) return clean(s, MAX_TX, true).replace(/\n{3,}/g, "\n\n");
    const ent = x => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    const turns = [];
    s.split(/\n\s*\n/).forEach(block => {
      const lines = block.split("\n"); const ti = lines.findIndex(l => timing.test(l)); if (ti < 0) return; // headers, NOTE and STYLE blocks
      let who = ""; const words = [];
      lines.slice(ti + 1).forEach(l => {
        const v = /<v(?:\.[\w.-]+)?[ \t](?<!<v(?:\.[\w.-]+)?[ \t][^>]+?<v(?:\.[\w.-]+)?[ \t])([^>]+)>/.exec(l); if (v) who = v[1].trim();
        let t = ent(l.split(/<(?<!<[^>]*?<)[^>]*>/).join("")).trim(); if (!t) return;
        const sp = !who && /^([\p{L}][\p{L}\p{N} .'-]{0,40}):\s(.*)$/u.exec(t); if (sp) { who = sp[1].trim(); t = sp[2].trim(); }
        words.push(t);
      });
      if (!words.length) return;
      const last = turns[turns.length - 1]; const w = words.join(" ");
      if (last && last.who === who) last.text += " " + w; else turns.push({ who, text: w });
    });
    return clean(turns.map(t => (t.who ? clean(t.who, 60) + ": " : "") + t.text).join("\n"), MAX_TX, true);
  }
  /** What Draft minutes tells the AI about the agenda: the meeting, the people, and one line per item with a short key the
   *  answer refers to. view: viewItems(a, ctx); who: the person's name for a 1:1. → {context, keys: Map(short key → item key)} */
  function minutesContext(a, view, o) {
    const keys = new Map(); const sec = id => ((a.sections || []).find(x => x.id === id) || {}).title || "";
    const lines = view.map((x, i) => { const k = "i" + (i + 1); keys.set(k, x.key); return `${k} | ${line(sec(x.sec))} | ${x.task ? "task: " + line(x.task.title) + (o.status ? " [" + line(o.status(x.task.status)) + "]" : "") : line(x.text)}`; });
    const ppl = (o.people || []).map(p => line(p.name)).filter(Boolean).slice(0, 50);
    const context = `This is the agenda of the meeting: use its item keys.\nMeeting: ${line(o.title || a.name)}${o.who ? ` (a one-to-one between me and ${line(o.who)})` : ""}\nPeople I know: ${ppl.join(", ") || "none"}\nAgenda items (key | section | item):\n${lines.join("\n") || "(none)"}`;
    return { context, keys };
  }
  /** The JSON shape Draft minutes asks for (js/ai/ai-writer.js meetingJSON). */
  const MINUTES_SCHEMA = '{"summary": string (a few sentences), "items": [{"key": string (an agenda item key), "discussed": boolean, "outcome": string (decisions and outcome, "" when none)}], "topics": [string] (subjects raised that are not on the agenda), "actions": [{"title": string, "owner": string ("me" or the name of a person), "due": string|null, "item": string|null (the key of the agenda item it came from)}]}';
  const realDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && addDays(d, 0) === d;
  /** The model's minutes, checked: untrusted JSON → {summary, items: [{key, discussed, outcome}], topics, actions: [{title,
   *  owner ("" = me, else a known person's name), said? (an owner name that matched nobody), due, item}]}. Unknown item keys,
   *  wrong types and empty entries are dropped, texts are cleaned and capped, counts are capped (items: the agenda's,
   *  topics 20, actions 30). Throws when the answer is not an object or holds nothing usable. o: {keys, people}. */
  function cleanMinutes(raw, o) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("minutes: not an object");
    const keys = o.keys || new Map(); const people = o.people || [];
    const summary = clean(raw.summary, 4000, true);
    const seen = new Set(); const items = [];
    (Array.isArray(raw.items) ? raw.items : []).slice(0, 500).forEach(x => {
      if (!x || typeof x !== "object") return; const k = keys.get(clean(x.key, 20)); if (!k || seen.has(k)) return; seen.add(k);
      items.push({ key: k, discussed: x.discussed === true, outcome: clean(x.outcome, 1000, true) });
    });
    const topics = (Array.isArray(raw.topics) ? raw.topics : []).map(t => clean(t, 300)).filter(Boolean).slice(0, 20);
    const actions = [];
    (Array.isArray(raw.actions) ? raw.actions : []).slice(0, 100).forEach(x => {
      if (!x || typeof x !== "object" || actions.length >= 30) return; const title = clean(x.title, 200); if (!title) return;
      const ow = clean(x.owner, 80); const p = people.find(q => q && lc(q.name) === lc(ow));
      const r = { title, owner: p ? p.name : "", due: realDate(clean(x.due, 10)) ? clean(x.due, 10) : null, item: keys.get(clean(x.item, 20)) || null };
      if (!p && ow && !/^(me|i|myself|self)$/i.test(ow)) r.said = clean(ow, 60);
      actions.push(r);
    });
    if (!summary && !items.length && !topics.length && !actions.length) throw new Error("minutes: empty");
    return { summary, items, topics, actions };
  }
  return { BUILTINS, tagOf, tagsOf, instantiate, viewItems, finish, toTemplate, parseOutline, formatOutline, markdown, addDays, isLive, parseTranscript, minutesContext, cleanMinutes, MINUTES_SCHEMA, clean, MAX_HISTORY, MAX_ITEMS };
})();
if (typeof module !== "undefined") module.exports = AgendaCore;
