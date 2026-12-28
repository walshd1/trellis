"use strict";
/* Trellis: replies on a task's comments (docs/benchmarks/GAPS-INDUSTRY.md row T13).
 *
 * What it is: each comment in the task panel gets a Reply button. A reply is a comment with the new field `re` (the id
 * of the comment it answers; a reply to a reply answers the same first comment, so threads are one level deep). Replies
 * are drawn under their comment, indented, oldest first, whichever way the list is ordered. When the comment a reply
 * answers is deleted, the reply stays and is shown as a comment of its own.
 * What loads it: the Lazy group "planepages" (js/plane/plane.js; eager "idle"), so it is no start-up code. Registers a
 * DRAWER_AFTER entry (the threads, the buttons and the reply field) and the actions cmr-open, cmr-cancel and cmr-post.
 * API: Plane.commentThreads(task) → [{c, replies: [comment]}] in the stored order; Plane.replyTo(taskId, commentId, text)
 * → the new comment, or null (no such task or comment, or no text).
 * Quote and saved replies (row T31): every comment also gets a Quote button, which opens the reply field of its thread
 * with the comment's text as quoted lines ("> …"); the reply field has a "Save as a saved reply" button and, once there
 * are saved replies, a list that inserts one and a button that removes the chosen one. Saved replies are the new
 * setting `savedReplies` = [{id, text}] (at most 20, each at most 2000 characters). Actions cmr-quote, cmr-saved,
 * cmr-save, cmr-forget. API: Plane.quoteOf(text) → the quoted lines; Plane.saveReply(text) → the saved reply, or null
 * (no text, already saved, or the list is full); Plane.forgetReply(id) → true when one was removed.
 * Tests: test/industry-gaps.smoke.js (IG-17, IG-31), test/industry-gaps.test.js (IGU-12, IGU-26).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("plx.cmr.");
  /** The id of the first comment of the thread c belongs to: c's own id, or the comment it answers when that one is still there. */
  const rootOf = (t, c) => { const p = c.re && (t.comments || []).find(x => x.id === c.re); return p && !p.re ? p.id : c.id; };
  /** The task's comments as threads; see the file header. */
  function commentThreads(t) {
    const by = new Map(), out = [];
    (t.comments || []).forEach(c => { if (rootOf(t, c) === c.id) { const th = { c, replies: [] }; by.set(c.id, th); out.push(th); } });
    (t.comments || []).forEach(c => { const r = rootOf(t, c); if (r !== c.id) by.get(r).replies.push(c); });
    out.forEach(th => th.replies.sort((a, b) => (a.at || 0) - (b.at || 0)));
    return out;
  }
  /** Add a reply to a comment of a task; see the file header. */
  function replyTo(taskId, commentId, text) {
    const t = S.tasks[taskId], c = t && !t.deletedAt && (t.comments || []).find(x => x.id === commentId), body = String(text || "").trim(); if (!c || !body) return null;
    const n = { id: newId(), text: body, at: Date.now(), re: rootOf(t, c) };
    t.comments = (t.comments || []).concat([n]); saveTask(t); return n;
  }
  const SAVED_MAX = 20, saved = () => (Array.isArray(S.settings.savedReplies) ? S.settings.savedReplies : []);
  /** A comment's text as quoted lines, ending with an empty line to write under; at most 500 characters are quoted. */
  const quoteOf = text => { const body = String(text ?? "").trim().slice(0, 500); return body ? body.split("\n").map(l => "> " + l).join("\n") + "\n\n" : ""; };
  /** Keep a reply to use again; see the file header. */
  function saveReply(text) {
    const body = String(text ?? "").trim().slice(0, 2000), list = saved(); if (!body || list.length >= SAVED_MAX || list.some(r => r.text === body)) return null;
    const r = { id: newId(), text: body }; setSetting("savedReplies", list.concat([r])); return r;
  }
  /** Remove a saved reply by its id. → true when one was removed */
  const forgetReply = id => { const list = saved(), left = list.filter(r => r.id !== id); if (left.length === list.length) return false; setSetting("savedReplies", left); return true; };
  Object.assign(Plane, { commentThreads, replyTo, quoteOf, saveReply, forgetReply });
  /** The saved-replies row of the reply field: the list (when there are any), Remove, and Save. */
  const savedRow = () => { const list = saved(); return html`<div class="hstack cmr-saved">${list.length ? html`<select class="ctl sm" id="cmr-pick" data-act-change="cmr-saved" aria-label="${T("saved", "Saved replies")}"><option value="">${T("saved", "Saved replies")}</option>${list.map(r => html`<option value="${r.id}">${r.text.length > 40 ? r.text.slice(0, 40) + "…" : r.text}</option>`)}</select><button type="button" class="btn sm" data-act="cmr-forget">${T("forget", "Remove saved reply")}</button>` : ""}<button type="button" class="btn sm" data-act="cmr-save">${T("save", "Save as a saved reply")}</button></div>`; };
  const idOf = el => { const d = el.querySelector('[data-act="cmt-del"]'); return d ? d.dataset.v : ""; };
  DRAWER_AFTER.push((t, dr) => {
    if (!t || !dr) return;
    const els = new Map(); dr.querySelectorAll(".cmt").forEach(el => { const id = idOf(el); if (id) els.set(id, el); });
    commentThreads(t).forEach(th => {
      const el = els.get(th.c.id); if (!el) return; let last = el;
      th.replies.forEach(r => { const re = els.get(r.id); if (!re) return; re.classList.add("cmt-reply"); if (last.nextElementSibling !== re) last.insertAdjacentElement("afterend", re); last = re; });
      [el].concat(th.replies.map(r => els.get(r.id))).forEach(x => { const id = x && idOf(x); if (id && !x.classList.contains("cmt-editing") && !x.querySelector(".cmq-btn")) x.insertAdjacentHTML("beforeend", String(html`<button type="button" class="btn sm cmq-btn" data-act="cmr-quote" data-v="${id}">${T("quote", "Quote")}</button>`)); });
      if (el.classList.contains("cmt-editing") || el.querySelector(".cmr-btn")) return;
      el.insertAdjacentHTML("beforeend", String(html`<button type="button" class="btn sm cmr-btn" data-act="cmr-open" data-v="${th.c.id}">${T("reply", "Reply")}</button>`));
      if (S.ui.cmtReply === th.c.id) last.insertAdjacentHTML("afterend", String(html`<div class="cmt cmt-reply cmr-form"><textarea id="cmr-text" class="ctl" rows="2" aria-label="${T("field", "Your reply")}" placeholder="${T("field", "Your reply")}">${S.ui.cmtDraft || ""}</textarea>${savedRow()}<div class="hstack"><button type="button" class="btn sm primary" data-act="cmr-post" data-v="${th.c.id}">${T("post", "Post reply")}</button><button type="button" class="btn sm" data-act="cmr-cancel">${L("common.cancel")}</button></div></div>`));
    });
  });
  const field = () => /** @type {HTMLTextAreaElement} */ (document.getElementById("cmr-text"));
  /** Draw the task panel again with the reply field under comment id (none for null), holding `draft`; the cursor goes to the end. */
  const redraw = (id, draft) => { S.ui.cmtReply = id; S.ui.cmtDraft = id ? draft || "" : ""; renderDrawer(); const ta = field(); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } };
  Object.assign(ACT, {
    "cmr-open": (el, e, c) => redraw(c.v),
    "cmr-quote": (el, e, c) => { const t = S.tasks[S.openId], cm = t && (t.comments || []).find(x => x.id === c.v), ta = field(); if (cm) redraw(rootOf(t, cm), (ta && S.ui.cmtReply === rootOf(t, cm) ? ta.value : "") + quoteOf(cm.text)); },
    "cmr-saved": el => { const r = saved().find(x => x.id === el.value), ta = field(); if (r && ta) { ta.value += (ta.value && !ta.value.endsWith("\n") ? "\n" : "") + r.text; ta.focus(); } },
    "cmr-save": () => { const ta = field(); if (!ta) return; if (saveReply(ta.value)) { toast(T("kept", "Saved reply kept.")); redraw(S.ui.cmtReply, ta.value); } else toast(T("notKept", "Nothing to save, it is already saved, or the list is full ({n}).", { n: SAVED_MAX })); },
    "cmr-forget": () => { const pick = /** @type {HTMLSelectElement} */ (document.getElementById("cmr-pick")), ta = field(); if (pick && forgetReply(pick.value)) redraw(S.ui.cmtReply, ta ? ta.value : ""); else toast(T("pick", "Choose a saved reply first.")); },
    "cmr-cancel": () => redraw(null),
    "cmr-post": (el, e, c) => { const ta = field(); if (ta && replyTo(S.openId, c.v, ta.value)) redraw(null); },
  });
  addStyle(`.cmt.cmt-reply{margin-inline-start:22px;border-inline-start:2px solid var(--line);padding-inline-start:10px}.cmt .cmr-btn,.cmt .cmq-btn{margin-top:6px;align-self:flex-start}.cmr-saved{gap:6px;flex-wrap:wrap;margin:6px 0}.cmt-body blockquote{margin:4px 0;padding-inline-start:8px;border-inline-start:3px solid var(--line);color:var(--muted)}`);
})();
