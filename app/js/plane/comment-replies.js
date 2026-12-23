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
 * Tests: test/industry-gaps.smoke.js (IG-17), test/industry-gaps.test.js (IGU-12).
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
  Object.assign(Plane, { commentThreads, replyTo });
  const idOf = el => { const d = el.querySelector('[data-act="cmt-del"]'); return d ? d.dataset.v : ""; };
  DRAWER_AFTER.push((t, dr) => {
    if (!t || !dr) return;
    const els = new Map(); dr.querySelectorAll(".cmt").forEach(el => { const id = idOf(el); if (id) els.set(id, el); });
    commentThreads(t).forEach(th => {
      const el = els.get(th.c.id); if (!el) return; let last = el;
      th.replies.forEach(r => { const re = els.get(r.id); if (!re) return; re.classList.add("cmt-reply"); if (last.nextElementSibling !== re) last.insertAdjacentElement("afterend", re); last = re; });
      if (el.classList.contains("cmt-editing") || el.querySelector(".cmr-btn")) return;
      el.insertAdjacentHTML("beforeend", String(html`<button type="button" class="btn sm cmr-btn" data-act="cmr-open" data-v="${th.c.id}">${T("reply", "Reply")}</button>`));
      if (S.ui.cmtReply === th.c.id) last.insertAdjacentHTML("afterend", String(html`<div class="cmt cmt-reply cmr-form"><textarea id="cmr-text" class="ctl" rows="2" aria-label="${T("field", "Your reply")}" placeholder="${T("field", "Your reply")}"></textarea><div class="hstack"><button type="button" class="btn sm primary" data-act="cmr-post" data-v="${th.c.id}">${T("post", "Post reply")}</button><button type="button" class="btn sm" data-act="cmr-cancel">${L("common.cancel")}</button></div></div>`));
    });
  });
  const redraw = id => { S.ui.cmtReply = id; renderDrawer(); };
  Object.assign(ACT, {
    "cmr-open": (el, e, c) => { redraw(c.v); const ta = document.getElementById("cmr-text"); if (ta) ta.focus(); },
    "cmr-cancel": () => redraw(null),
    "cmr-post": (el, e, c) => { const ta = /** @type {HTMLTextAreaElement} */ (document.getElementById("cmr-text")); if (ta && replyTo(S.openId, c.v, ta.value)) redraw(null); },
  });
  addStyle(`.cmt.cmt-reply{margin-inline-start:22px;border-inline-start:2px solid var(--line);padding-inline-start:10px}.cmt .cmr-btn{margin-top:6px;align-self:flex-start}`);
})();
