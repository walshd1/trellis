/* Comments on page text, start-up part (DocsComments / DXC; prefix dxc; FULL-AFFINE 150, 151; clean-room from the auditor's
 * spec): the comment model and the notices. Comments live in page.comments (an "id" array of lib/crdt-fields.js), so they sync
 * and merge per comment; add / reply / edit / resolve / remove write them; @name mentions and comments that arrive from other
 * devices raise a "notify" event (DX.emit; the seen ids are kept per device under the docs-core storage helpers) and a toast
 * or system notification when they mention the user. The panel, the highlights, the Comment button under a selection and the
 * page's Comments button are js/notes/docs-comments-ui.js, the Lazy group "comments" registered here (Features → Comments on
 * pages, featDocComments, on by default; strings lzf.cmt*): it loads with the first page view while on; off, pages show no
 * comment UI but the comments still sync and remote ones still raise their notices. Module notes: CONTRACT.md, notes
 * chapter, "Module notes kept out of start-up files".
 * Globals: DocsComments (DXC) {add, reply, edit, resolve, remove, list, roots, repliesOf, people, mentionsIn, openPanel, test,
 * notified}; refresh, startComment, selectionAnchor, resolveAnchor and anchors once the group is loaded.
 * Registers: Store.on ×2 (remote notices; repaint while the group is loaded), AFTER (loads the group on a page and repaints).
 * Loads at start-up. Tests: test/docs-comments.smoke.js (DXC-xx), test/features.smoke.js. */
"use strict";
const DocsComments = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {}, notified: [] };
  const rid = () => { try { return TrellisIds.newId(); } catch (e) { return "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); } };
  const listOf = p => (p && Array.isArray(p.comments) ? p.comments.filter(c => c && c.id) : []);
  const list = pid => listOf(DX.page(pid));
  const roots = pid => list(pid).filter(c => !c.parent).sort((a, b) => a.at - b.at);
  const repliesOf = (pid, id) => list(pid).filter(c => c.parent === id).sort((a, b) => a.at - b.at);
  /** Names a comment can @mention: the people list, the user's own name and the members of the shared spaces. */
  const people = () => { const out = (S.settings.people || []).map(p => p && p.name).filter(Boolean); if (S.settings.myName) out.push(S.settings.myName); return [...new Set(out.concat(TrellisSpaces.mentionNames()))]; };
  const mentionsIn = text => people().filter(n => new RegExp("(^|[^\\w@])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "i").test(text));
  function save(pid, arr) { const p = DX.page(pid); if (!p) return false; DX.AFP().update(pid, { comments: arr }); return true; }
  /** Raise a "notify" event for a comment (a mention when it names people; local = written on this device) and keep it in W.notified for the tests. @param {string} pid @param {object} c @param {boolean} [local] */
  function notify(pid, c, local) {
    const detail = { kind: c.mentions && c.mentions.length ? "mention" : "comment", source: "page-comment", pageId: pid, commentId: c.id, threadId: c.parent || c.id, text: c.text, people: c.mentions || [], by: c.by, at: c.at, local: !!local };
    W.notified.push(detail); DX.emit("notify", detail);
  }
  /** Add a root comment to a page, anchored to a text range (or the whole page without one); notifies its mentions. @param {string} pid @param {{bid, start, end, quote}|null} anchor @param {string} text @returns {object|null} the comment */
  function add(pid, anchor, text) {
    const p = DX.page(pid); text = String(text || "").trim(); if (!p || !text) return null;
    const dv = DX.device();
    const c = Object.assign({ id: rid(), at: Date.now(), by: dv.name, dev: dv.id, text: text.slice(0, 10000) }, anchor ? { bid: anchor.bid || "", start: anchor.start | 0, end: anchor.end | 0, quote: String(anchor.quote || "").slice(0, 500) } : {});
    const m = mentionsIn(text); if (m.length) c.mentions = m;
    save(pid, listOf(p).concat([c])); seen(c.id); notify(pid, c, true); return c;
  }
  /** Add a reply to an existing comment thread. @param {string} pid @param {string} parent root comment id @param {string} text @returns {object|null} the reply */
  function reply(pid, parent, text) {
    const p = DX.page(pid); text = String(text || "").trim(); if (!p || !text || !listOf(p).some(c => c.id === parent)) return null;
    const dv = DX.device(); const c = { id: rid(), parent, at: Date.now(), by: dv.name, dev: dv.id, text: text.slice(0, 10000) };
    const m = mentionsIn(text); if (m.length) c.mentions = m;
    save(pid, listOf(p).concat([c])); seen(c.id); notify(pid, c, true); return c;
  }
  /** Apply f(comment) → fields to one comment of a page and save. @returns {boolean} whether the comment was found and saved */
  const patch = (pid, id, f) => { const p = DX.page(pid); if (!p) return false; let hit = false; const arr = listOf(p).map(c => (c.id === id ? (hit = true, Object.assign({}, c, f(c))) : c)); return hit && save(pid, arr); };
  /** Change a comment's text (and its mentions), stamping editedAt. */
  const edit = (pid, id, text) => patch(pid, id, c => { const t = String(text || "").trim().slice(0, 10000); const m = mentionsIn(t); return Object.assign({ text: t, editedAt: Date.now() }, m.length ? { mentions: m } : { mentions: undefined }); });
  const resolve = (pid, id, on) => patch(pid, id, () => (on ? { resolved: true, resolvedAt: Date.now() } : { resolved: false, resolvedAt: undefined }));
  const remove = (pid, id) => { const p = DX.page(pid); if (!p) return false; return save(pid, listOf(p).filter(c => c.id !== id && c.parent !== id)); };

  /* ---------- seen / notifications for comments arriving by sync ---------- */
  const SEEN = "dxc-seen-v1";
  const seenSet = () => new Set(DX.dl(SEEN, []) || []);
  function seen(id) { const s = [...seenSet()]; if (!s.includes(id)) { s.push(id); DX.sl(SEEN, s.slice(-2000)); } }
  Store.on("change", cs => {
    if (!Store.from(cs, "remote")) return;
    const s = seenSet(); const me = String(S.settings.myName || "").toLowerCase();
    cs.ops.forEach(op => {
      if (op.coll !== "pages" || op.kind !== "put" || !op.rec) return;
      listOf(op.rec).forEach(c0 => {
        if (s.has(c0.id)) return; seen(c0.id);
        if (c0.dev === DX.device().id) return;
        const c = Object.assign({}, c0, { mentions: [...new Set((c0.mentions || []).concat(mentionsIn(c0.text || "")))] }); // people this device knows count too
        notify(op.id, c, false);
        if (me && (c.mentions || []).some(n => String(n).toLowerCase() === me)) { try { sysNotify(IT("cm.mentioned", "{name} mentioned you", { name: c.by || "" }), c.text.slice(0, 140)); } catch (e) { /* no notifications */ } toast(IT("cm.mentionedIn", "{name} mentioned you in “{page}”", { name: c.by || "", page: DX.titleOf(op.rec) })); }
      });
    });
    if (S.ui.dxcOpen && Lazy.loaded("comments")) setTimeout(() => W.refresh(), 0);
  });

  /* ---------- UI (js/notes/docs-comments-ui.js, the Lazy group "comments": Features → Comments on pages) ---------- */
  Lazy.group("comments", { files: ["js/notes/docs-comments-ui.js"], key: "featDocComments", kb: 17, area: "notes", tools: ["affine"],
    label: () => LX("lzf.cmt", "Comments on pages"), help: () => LX("lzf.cmtH", "Select text on a page to comment on it, reply and resolve threads. Comments from others still sync and notify you while this is off.") });
  /** Open the comment panel of a page (loads the panel first; js/notes/docs-comments-ui.js replaces this). @param {string} pid @param {string} [id] a thread to show */
  const openPanel = (pid, id) => Lazy.use("comments", () => W.openPanel(pid, id));
  /* After each render (at this file's old place among the AFTER hooks): off a page the draft goes; on a page the panel, the
     highlights and the Comments button are drawn, loading the group the first time while it is on. */
  AFTER.push(() => {
    const pid = DX.pageIdNow(); if (!pid) { S.ui.dxcDraft = null; }
    if (Lazy.loaded("comments")) setTimeout(() => W.refresh(), 0); else if (pid && Lazy.on("comments")) Lazy.load("comments").then(() => W.refresh(), () => {});
  });
  Store.on("change", cs => { if (!Lazy.loaded("comments") || !DX.pageIdNow() || !cs.ops.some(op => op.coll === "pages" && op.id === DX.pageIdNow())) return; clearTimeout(W.t); W.t = setTimeout(() => W.refresh(), 60); });
  return Object.assign(W, { list, roots, repliesOf, people, add, reply, edit, remove, resolve, openPanel, mentionsIn });
})();
const DXC = DocsComments;
