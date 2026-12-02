/* @person mentions, the page and the picker (AppFlowy parity package D, prefix afa; moved out of js/ai/ai-writer.js so they
 * stay at start-up while Features → AI is off): the Mentions route and sidebar entry, AFA.mentionsIn / AFA.allMentions (used by
 * js/notes/mentions.js for the unread state), and "@" in the open task's notes suggesting known people.
 * Registers: ROUTES mentions, BODY afa-mentions, NAV_EXTRA, ACT afa-men, afa-mention; input and keydown listeners.
 * Tests: test/appflowy-ai.smoke.js (AFA-xx), test/wave9-ai.smoke.js, test/d-ai.smoke.js. */
"use strict";
(() => {
  const IT = AFA.it; // js/settings/ai-switch.js
  const $1 = $; // js/core/core.js
  /** The tasks not in the Trash (AFA.liveTasks; js/ai/ai-writer.js uses it too). */
  const liveAll = () => Object.values(S.tasks).filter(t => !t.deletedAt);

  /* ===
     8. @PERSON MENTIONS
     === */
  const people = () => [...new Set((S.settings.people || []).map(p => p.name).filter(Boolean).concat(TrellisSpaces.mentionNames()))];
  /** The people @mentioned in text (W5B.mentionsIn, else a Unicode-aware match on the known names). */
  const mentionsIn = text => (typeof W5B !== "undefined" && W5B.mentionsIn ? W5B.mentionsIn(text || "", people()) : people().filter(n => new RegExp("(^|[^\\p{L}\\p{N}])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}])", "iu").test(text || "")));
  /** [{task, person, where: "notes"|"comment", at}] newest first. */
  function allMentions() {
    const out = [];
    liveAll().forEach(t => {
      mentionsIn(t.notes).forEach(p => out.push({ task: t, person: p, where: "notes", at: t.updatedAt || t.createdAt || 0 }));
      (t.comments || []).forEach(c => (c.mentions || mentionsIn(c.text)).forEach(p => out.push({ task: t, person: p, where: "comment", at: c.at || 0, text: c.text })));
    });
    return out.sort((a, b) => b.at - a.at);
  }
  ROUTES.push(r => r === "mentions" ? { kind: "afa-mentions", title: IT("menTitle"), sub: IT("menSub"), noQuickAdd: true } : null);
  BODY["afa-mentions"] = () => {
    const sel = S.ui.afaMen || ""; const list = allMentions().filter(m => !sel || m.person === sel);
    const ps = [...new Set(allMentions().map(m => m.person))];
    return `<div class="filters"><button type="button" class="chip btnchip ${sel ? "" : "on"}" data-act="afa-men" data-v="">${esc(IT("menAll"))}</button>${ps.map(p => `<button type="button" class="chip btnchip ${sel === p ? "on" : ""}" data-act="afa-men" data-v="${esc(p)}">@${esc(p)}</button>`).join("")}</div>
      ${list.length ? `<div class="list afa-men-list">${list.map(m => `<div class="row" data-act="open" data-id="${esc(m.task.id)}"><span class="chip">@${esc(m.person)}</span><span class="row-title">${esc(m.task.title)}</span><span class="muted afa-small">${esc(m.where === "comment" ? IT("inComment") : IT("inNotes"))} · ${esc(new Date(m.at).toLocaleDateString())}</span></div>`).join("")}</div>` : (typeof emptyHTML === "function" ? emptyHTML("people", IT("menNone"), IT("menNoneSub")) : "")}`;
  };
  ACT["afa-men"] = (el, e, c) => { S.ui.afaMen = c.v; renderBody(); };
  NAV_EXTRA.push({ group: "extras", route: "mentions", label: IT("menTitle"), icon: "people", count: () => "" });
  /* "@" in the notes suggests known people */
  const MP = { el: null, q: "", names: [] };
  const closePick = () => { const p = $1("#afaMenPick"); if (p) p.remove(); MP.names = []; };
  /** The @name being typed before the caret in a text area, or null. */
  function mentionQuery(ta) { const m = /(^|[\s(])@([\p{L}\p{N}][\p{L}\p{N} .'-]{0,24})?$/u.exec(ta.value.slice(0, ta.selectionStart)); return m ? (m[2] || "") : null; }
  document.addEventListener("input", e => {
    const ta = e.target; if (!ta || ta.id !== "d-notes") return;
    const q = mentionQuery(ta); if (q == null) return closePick();
    const names = people().filter(n => n.toLowerCase().startsWith(q.toLowerCase()) && n.toLowerCase() !== q.toLowerCase()).slice(0, 6);
    if (!names.length) return closePick();
    MP.el = ta; MP.q = q; MP.names = names; let p = $1("#afaMenPick");
    if (!p) { p = document.createElement("div"); p.id = "afaMenPick"; p.className = "afa-pick"; p.setAttribute("role", "listbox"); ta.insertAdjacentElement("afterend", p); }
    p.innerHTML = names.map((n, i) => `<button type="button" role="option" class="${i ? "" : "on"}" data-act="afa-mention" data-v="${esc(n)}">@${esc(n)}</button>`).join("");
  });
  /** Complete the @mention being typed with name and close the picker. */
  function pickMention(name) {
    const ta = MP.el || $1("#d-notes"); if (!ta) return; const c = ta.selectionStart; const start = c - MP.q.length;
    ta.value = ta.value.slice(0, start) + name + " " + ta.value.slice(c); ta.selectionStart = ta.selectionEnd = start + name.length + 1; closePick();
    const t = S.tasks[S.openId]; if (t) { t.notes = ta.value; saveTaskSoon(t); } ta.focus();
  }
  ACT["afa-mention"] = (el, e, c) => pickMention(c.v);
  document.addEventListener("keydown", e => {
    if (!MP.names.length || !e.target || e.target.id !== "d-notes" || !$1("#afaMenPick")) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closePick(); }
    else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); pickMention(MP.names[0]); }
  }, true);


  addStyle(`
.afa-pick{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0}.afa-pick button{border:1px solid var(--line);background:var(--surface);color:var(--fg);border-radius:999px;padding:2px 10px;font-size:12px;cursor:pointer}.afa-pick button.on{border-color:var(--accent);color:var(--accent)}
.afa-men-list .row{gap:8px;flex-wrap:wrap}
`);
  Object.assign(AFA, { mentionsIn, allMentions, liveTasks: liveAll });
})();
