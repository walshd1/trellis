/* Task comments: emoji reactions, @mentions of known people, voice notes (W5B.mentionsIn: pure, Node; prefix w5b).
 * Loads at start-up (an index.html script).
 * ACT handlers: w5b-react-pick, w5b-react, w5b-cmt-voice, w5b-mention. Registers: Hooks: task:save, Layers:
 *   act:cmt-del.
 * Tests: wave5-big.smoke.js.
 */
"use strict";
(() => {
  /** "@Name" mentions of known people in a comment (longest names first, case-insensitive, whole words). */
  function mentionsIn(text, people) {
    const s = String(text || ""); const found = [];
    (people || []).slice().sort((a, b) => b.length - a.length).forEach(n => {
      const re = new RegExp("(^|[^\\w@])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "i");
      if (re.test(s) && !found.some(f => f.toLowerCase().includes(n.toLowerCase()))) found.push(n);
    });
    return found;
  }
  const api = { mentionsIn };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { $1, $all, IT, everyTask } = W._h;
  /* 4. Comments: reactions, @mentions, voice notes (Todoist 85)
     comment.reactions {emoji: ["you"]}, comment.mentions [names], comment.voice = attachment id (audio) */
  const EMOJI = ["👍", "❤️", "🎉", "😄", "👀", "✅"];
  /** Names to @mention: the people list, assignees and space members, sorted and unique. */
  const people = () => { const s = new Set(); (S.settings.people || []).forEach(p => p && p.name && s.add(p.name)); everyTask().forEach(t => { if (t.assignee) s.add(String(t.assignee)); }); TrellisSpaces.mentionNames().forEach(n => s.add(n)); return [...s].filter(Boolean).sort((a, b) => a.localeCompare(b)); };
  W.people = people;
  const pend = { mention: null, voice: null };
  /** A comment as Markdown (fallback renderer) with @mentions of known names highlighted, longest names first. */
  function mentionHTML(text, names) {
    let h = mdFallback(text); if (!names || !names.length) return h; // comments render as Markdown (Plane gap 6)
    names.slice().sort((a, b) => b.length - a.length).forEach(n => { const re = new RegExp("(^|[^\\w@&])@(" + esc(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")(?![\\w])", "gi"); h = h.replace(re, (m, a, b) => `${a}<span class="w5b-mention">@${b}</span>`); });
    return h;
  }
  Hooks.on("task:save", ({ t }) => { // before js/plane/plane.js's (0)
    try {
      if (t && pend.mention && (t.comments || []).length) { const c = t.comments[t.comments.length - 1]; if (c && c.text === pend.mention.text && !c.mentions) { c.mentions = pend.mention.names; pend.mention = null; } }
      if (t && pend.voice && t.id === pend.voice.taskId) {
        const a = (t.attachments || []).find(x => !pend.voice.before.has(x.id) && /^audio\//.test(x.type || ""));
        if (a) { a.commentVoice = true; t.comments = (t.comments || []).concat([{ id: newId(), text: "", at: Date.now(), voice: a.id }]); pend.voice = null; }
      }
    } catch (e) { console.error(e); }
  }, -10);
  document.addEventListener("keydown", e => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || !e.target || e.target.id !== "d-cmt") return;
    const text = e.target.value.trim(); if (!text) return;
    const names = W5B.mentionsIn(text, people()); pend.mention = { text, names };
  }, true);
  /** Drawer comments (DRAWER_AFTER): Markdown with mentions, reactions with counts and an emoji picker, voice note players (once per comment). */
  function decorateComments() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t) return;
    $all(".cmt", dr).forEach(el => {
      if (el.dataset.w5b) return; el.dataset.w5b = "1";
      const del = el.querySelector('[data-act="cmt-del"]'); const c = del && (t.comments || []).find(x => x.id === del.dataset.v); if (!c) return;
      const sp = [...el.children].find(x => x.tagName === "SPAN" && !x.classList.contains("when"));
      if (sp && c.text) sp.innerHTML = mentionHTML(c.text, c.mentions || W5B.mentionsIn(c.text, people()));
      if (c.voice) { const a = (t.attachments || []).find(x => x.id === c.voice); const src = a && (typeof attSrc === "function" ? attSrc(a) : ""); el.insertAdjacentHTML("beforeend", a ? `<div class="w5b-voice">${pxMicIcon()}<audio controls preload="none" src="${esc(src)}" aria-label="${esc(IT("voiceNote", "Voice note"))}"></audio></div>` : `<div class="muted w5b-small">${esc(IT("voiceGone", "The voice note's file was removed."))}</div>`); }
      const r = c.reactions || {}; const chips = Object.keys(r).filter(k => (r[k] || []).length).map(k => `<button type="button" class="chip btnchip w5b-react ${(r[k] || []).includes("you") ? "on" : ""}" data-act="w5b-react" data-id="${esc(c.id)}" data-v="${esc(k)}" aria-pressed="${(r[k] || []).includes("you")}" aria-label="${esc(IT("reactAria", "Reaction {emoji}", { emoji: k }))}">${esc(k)} ${(r[k] || []).length}</button>`).join("");
      el.insertAdjacentHTML("beforeend", `<div class="w5b-reacts">${chips}<button type="button" class="icon-btn sm w5b-react-add" data-act="w5b-react-pick" data-id="${esc(c.id)}" aria-label="${esc(IT("reactAdd", "Add a reaction"))}" title="${esc(IT("reactAdd", "Add a reaction"))}">☺+</button>${S.ui.w5bPick === c.id ? `<span class="w5b-emojis" role="group" aria-label="${esc(IT("reactAdd", "Add a reaction"))}">${EMOJI.map(x => `<button type="button" class="icon-btn sm" data-act="w5b-react" data-id="${esc(c.id)}" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</span>` : ""}</div>`);
    });
    const ta = $1("#d-cmt", dr);
    if (ta && !dr.querySelector(".w5b-cmt-tools")) {
      const rec = window.fdRecorder; const on = rec && rec.state() !== "idle" && pend.voice;
      ta.insertAdjacentHTML("afterend", `<div class="w5b-cmt-tools"><div class="w5b-msug" id="w5bMsug" role="listbox" hidden></div>${rec && rec.supported() ? `<button type="button" class="btn sm ${on ? "on" : ""}" data-act="w5b-cmt-voice" aria-pressed="${!!on}">${pxMicIcon()}${esc(on ? IT("voiceStop", "Stop and post voice note") : IT("voiceRec", "Voice note"))}</button>` : ""}<span class="muted w5b-small">${esc(IT("cmtHint", "Type @ to mention someone. Ctrl+Enter posts."))}</span></div>`);
    }
  }
  const pxMicIcon = () => (typeof pxIc === "function" && typeof PX_MIC !== "undefined" ? pxIc(PX_MIC) : "🎙");
  ACT["w5b-react-pick"] = (el, e, c) => { S.ui.w5bPick = S.ui.w5bPick === c.id ? null : c.id; renderDrawer(); };
  ACT["w5b-react"] = (el, e, c) => {
    const t = S.tasks[S.openId]; if (!t) return; const cm = (t.comments || []).find(x => x.id === c.id); if (!cm) return;
    const r = Object.assign({}, cm.reactions || {}); const l = (r[c.v] || []).slice(); const i = l.indexOf("you");
    if (i >= 0) l.splice(i, 1); else l.push("you"); if (l.length) r[c.v] = l; else delete r[c.v];
    cm.reactions = r; S.ui.w5bPick = null; saveTask(t); renderDrawer();
  };
  ACT["w5b-cmt-voice"] = () => {
    const rec = window.fdRecorder; const t = S.tasks[S.openId]; if (!rec || !t) return;
    if (rec.state() !== "idle") { rec.stop(); setTimeout(() => { if (S.openId === t.id) renderDrawer(); }, 300); return; }
    pend.voice = { taskId: t.id, before: new Set((t.attachments || []).map(a => a.id)) };
    Promise.resolve(rec.start({ kind: "task", id: t.id })).then(() => renderDrawer());
  };
  if (ACT["cmt-del"]) Layers.add("act:cmt-del", (args, inner) => { const el = args[0], e = args[1], c = args[2]; const t = S.tasks[S.openId]; const cm = t && (t.comments || []).find(x => x.id === c.v); const r = inner(args); if (cm && cm.voice && S.tasks[t.id]) { const tt = S.tasks[t.id]; tt.attachments = (tt.attachments || []).filter(a => a.id !== cm.voice); saveTask(tt); renderDrawer(); } return r; });
  // @mention suggestions while typing in the comment box.
  document.addEventListener("input", e => {
    const ta = e.target; if (!ta || ta.id !== "d-cmt") return; const box = $1("#w5bMsug"); if (!box) return;
    const before = ta.value.slice(0, ta.selectionStart); const m = /(^|\s)@([^\s@]{0,30})$/.exec(before);
    if (!m) { box.hidden = true; return; }
    const q = m[2].toLowerCase(); const list = people().filter(n => n.toLowerCase().startsWith(q) || n.toLowerCase().includes(" " + q)).slice(0, 6);
    if (!list.length) { box.hidden = true; return; }
    box.innerHTML = list.map(n => `<button type="button" role="option" class="w5b-msug-o" data-act="w5b-mention" data-v="${esc(n)}">@${esc(n)}</button>`).join(""); box.hidden = false;
  });
  ACT["w5b-mention"] = el => {
    const ta = $1("#d-cmt"); if (!ta) return; const pos = ta.selectionStart; const before = ta.value.slice(0, pos).replace(/@([^\s@]{0,30})$/, "@" + el.dataset.v + " ");
    ta.value = before + ta.value.slice(pos); ta.focus(); ta.selectionStart = ta.selectionEnd = before.length; const box = $1("#w5bMsug"); if (box) box.hidden = true;
  };
  Object.assign(W._h, { decorateComments });

  addStyle(`
    .w5b-mention{color:var(--accent);font-weight:600}
    .w5b-reacts{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:4px}
    .w5b-react{font-size:12px;padding:1px 6px}.w5b-emojis{display:inline-flex;gap:2px;flex-wrap:wrap}
    .w5b-voice{display:flex;gap:6px;align-items:center;margin-top:4px}.w5b-voice audio{max-width:100%;height:32px}
    .w5b-cmt-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;position:relative}
    .w5b-msug{display:flex;flex-direction:column;position:absolute;bottom:100%;left:0;z-index:20;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);min-width:160px}
    .w5b-msug-o{text-align:left;padding:6px 10px;background:none;border:0;color:var(--fg);cursor:pointer}.w5b-msug-o:hover,.w5b-msug-o:focus{background:var(--accent-soft)}
  `);
})();
