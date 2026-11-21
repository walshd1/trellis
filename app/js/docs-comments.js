/* Comments on page text (prefix dxc; FULL-AFFINE 150, 151). Clean-room from the auditor's spec: select text → Comment; threads
 * with replies, edit, delete, resolve / reopen; a comment panel; commented text highlighted; anchors that survive edits.
 *
 * Data: `page.comments` = [{id, bid, start, end, quote, text, at, by, dev, editedAt?, resolved?, resolvedAt?, parent?, mentions?}]
 *   (root comments carry the anchor; replies carry `parent`). An "id" array merged per item (lib/crdt-fields.js), so comments
 *   added, edited or resolved on two devices at once all survive.
 * Anchor: the block's id (`bid`: the editor's ` ^id` block id, added to the paragraph / heading / list item when it has none)
 *   plus the character offsets of the selection in that block's text and the quoted text. Resolution: the occurrence of the
 *   quote in that block nearest the stored offset; else the first occurrence anywhere on the page; else the thread is shown as
 *   "detached" (its text was changed or removed). Highlights use the CSS Custom Highlight API (no change to the text or DOM).
 * Mentions: "@Name" of a person in Settings → People (or settings.myName). Every new comment, local or arriving by sync,
 *   dispatches document event "trellis:notify" with detail {kind: "comment"|"mention", source: "page-comment", pageId,
 *   commentId, threadId, text, people, by, at, local} — the hook a notifications inbox consumes (CONTRACT.md "Docs and sharing
 *   wave"). A mention of settings.myName that arrives from another device also raises a system notification once (seen ids in
 *   localStorage "dxc-seen-v1").
 * UI: a floating "Comment" button under a text selection in a page (also Ctrl+Alt+M), a "Comments" button in the page tools,
 *   the panel (right side; bottom sheet on phones) with Open / Resolved, reply, edit, delete (second click), resolve / reopen.
 * API: DXC = {list(pid), add(pid, anchor, text), reply(pid, parent, text), edit(pid, id, text), remove(pid, id),
 *   resolve(pid, id, on), resolveAnchor(pid, c), openPanel(pid, id?), refresh(), test}. Tests: test/docs-comments.smoke.js. */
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
  const people = () => { const out = (S.settings.people || []).map(p => p && p.name).filter(Boolean); if (S.settings.myName) out.push(S.settings.myName); return [...new Set(out)]; };
  const mentionsIn = text => people().filter(n => new RegExp("(^|[^\\w@])@" + n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "i").test(text));
  function save(pid, arr) { const p = DX.page(pid); if (!p) return false; DX.AFP().update(pid, { comments: arr }); return true; }
  function notify(pid, c, local) {
    const detail = { kind: c.mentions && c.mentions.length ? "mention" : "comment", source: "page-comment", pageId: pid, commentId: c.id, threadId: c.parent || c.id, text: c.text, people: c.mentions || [], by: c.by, at: c.at, local: !!local };
    W.notified.push(detail); DX.emit("notify", detail);
  }
  function add(pid, anchor, text) {
    const p = DX.page(pid); text = String(text || "").trim(); if (!p || !text) return null;
    const dv = DX.device();
    const c = Object.assign({ id: rid(), at: Date.now(), by: dv.name, dev: dv.id, text: text.slice(0, 10000) }, anchor ? { bid: anchor.bid || "", start: anchor.start | 0, end: anchor.end | 0, quote: String(anchor.quote || "").slice(0, 500) } : {});
    const m = mentionsIn(text); if (m.length) c.mentions = m;
    save(pid, listOf(p).concat([c])); seen(c.id); notify(pid, c, true); return c;
  }
  function reply(pid, parent, text) {
    const p = DX.page(pid); text = String(text || "").trim(); if (!p || !text || !listOf(p).some(c => c.id === parent)) return null;
    const dv = DX.device(); const c = { id: rid(), parent, at: Date.now(), by: dv.name, dev: dv.id, text: text.slice(0, 10000) };
    const m = mentionsIn(text); if (m.length) c.mentions = m;
    save(pid, listOf(p).concat([c])); seen(c.id); notify(pid, c, true); return c;
  }
  const patch = (pid, id, f) => { const p = DX.page(pid); if (!p) return false; let hit = false; const arr = listOf(p).map(c => (c.id === id ? (hit = true, Object.assign({}, c, f(c))) : c)); return hit && save(pid, arr); };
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
    if (S.ui.dxcOpen) setTimeout(refresh, 0);
  });

  /* ---------- anchors ---------- */
  const editorsOf = () => $all("#viewBody .afp-doc .afp-seg .afe-ed");
  function blockOf(node) {
    let el = node && (node.nodeType === 1 ? node : node.parentElement); if (!el) return null;
    const ed = el.closest(".afe-ed"); if (!ed) return null;
    const li = el.closest("li"); if (li && ed.contains(li)) return li;
    while (el && el.parentElement !== ed) el = el.parentElement;
    return el && /^(P|H[1-6])$/.test(el.tagName) ? el : el || null;
  }
  const textOf = el => el.textContent || "";
  function offsetIn(el, node, off) { const r = document.createRange(); r.setStart(el, 0); try { r.setEnd(node, off); } catch (e) { return 0; } return r.toString().length; }
  function newBid() { return Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, "x").padEnd(6, "0"); }
  /** The current selection inside a page editor → {bid, start, end, quote, el} (adds a block id when the block has none). */
  function selectionAnchor() {
    const s = getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
    const r = s.getRangeAt(0); const el = blockOf(r.startContainer); if (!el || !el.closest("#viewBody .afp-seg")) return null;
    const quote = r.toString().replace(/\s+/g, " ").trim(); if (!quote) return null;
    const start = offsetIn(el, r.startContainer, r.startOffset); const endEl = blockOf(r.endContainer);
    const end = endEl === el ? offsetIn(el, r.endContainer, r.endOffset) : textOf(el).length;
    let bid = el.dataset.bid || "";
    if (!bid && /^(P|H[1-6]|LI)$/.test(el.tagName)) {
      bid = newBid(); el.dataset.bid = bid;
      const st = window.AFE && AFE.state(el.closest(".afe-ed")); if (st) AFE.commit(st);
    }
    return { bid, start, end, quote: endEl === el ? quote : textOf(el).slice(start, end).trim() || quote };
  }
  function rangeAt(el, start, len) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n, pos = 0, sN = null, sO = 0;
    const r = document.createRange();
    while ((n = w.nextNode())) {
      const L = n.nodeValue.length;
      if (!sN && start <= pos + L) { sN = n; sO = start - pos; r.setStart(n, sO); }
      if (sN && start + len <= pos + L) { r.setEnd(n, start + len - pos); return r; }
      pos += L;
    }
    return null;
  }
  function nearest(text, quote, at) { let best = -1, i = text.indexOf(quote); while (i >= 0) { if (best < 0 || Math.abs(i - at) < Math.abs(best - at)) best = i; i = text.indexOf(quote, i + 1); } return best; }
  /** A root comment → {range, how: "block"|"page"} or null (detached). */
  function resolveAnchor(pid, c) {
    if (!c.quote) return null;
    const eds = editorsOf(); const q = c.quote;
    const blk = c.bid ? eds.map(ed => ed.querySelector(`[data-bid="${CSS.escape(c.bid)}"]`)).find(Boolean) : null;
    if (blk) { const t = textOf(blk).replace(/\s/g, " "); const i = nearest(t, q, c.start | 0); if (i >= 0) { const r = rangeAt(blk, i, q.length); if (r) return { range: r, how: "block", el: blk }; } }
    for (const ed of eds) { const t = textOf(ed).replace(/\s/g, " "); const i = t.indexOf(q); if (i >= 0) { const r = rangeAt(ed, i, q.length); if (r) return { range: r, how: "page", el: r.startContainer.parentElement }; } }
    return null;
  }

  /* ---------- highlights ---------- */
  const HL = !!(window.CSS && CSS.highlights && window.Highlight);
  let anchors = new Map(); // id → {range, how}
  function paint(pid) {
    anchors = new Map();
    if (!pid) { if (HL) { CSS.highlights.delete("dx-comment"); CSS.highlights.delete("dx-comment-on"); } return; }
    roots(pid).filter(c => !c.resolved).forEach(c => { const a = resolveAnchor(pid, c); if (a) anchors.set(c.id, a); });
    if (!HL) return;
    const all = [...anchors.entries()]; const on = S.ui.dxcSel;
    CSS.highlights.set("dx-comment", new Highlight(...all.filter(([id]) => id !== on).map(([, a]) => a.range)));
    CSS.highlights.set("dx-comment-on", new Highlight(...all.filter(([id]) => id === on).map(([, a]) => a.range)));
  }
  W.anchors = () => anchors;

  /* ---------- panel ---------- */
  const fmtText = t => esc(t).replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>').replace(/(^|[^\w@])@([\p{L}\p{N}_.-]+(?: [\p{Lu}][\p{L}\p{N}_.-]*)?)/gu, (m, a, n) => (people().some(x => x.toLowerCase() === n.toLowerCase() || n.toLowerCase().startsWith(x.toLowerCase())) ? `${a}<span class="dxc-at">@${n}</span>` : m)).replace(/\n/g, "<br>");
  function itemHTML(pid, c, root) {
    const conf = S.ui.dxcConfirm === c.id; const editing = S.ui.dxcEdit === c.id;
    return `<div class="dxc-c" data-c="${esc(c.id)}"><div class="dxc-h"><b>${esc((typeof TrellisSpaces === "object" && TrellisSpaces.memberName(c.by)) || c.by || IT("cm.someone", "Someone"))}</b><span class="muted">${esc(DX.ago(c.at))}${c.editedAt ? " · " + esc(IT("cm.edited", "edited")) : ""}</span></div>`
      + (editing ? `<textarea class="ctl dxc-ed" data-dxc-edit="${esc(c.id)}" rows="3" aria-label="${esc(IT("cm.editL", "Edit comment"))}">${esc(c.text)}</textarea><div class="hstack"><button type="button" class="btn sm primary" data-act="dxc-save" data-v="${esc(c.id)}">${esc(IT("cm.save", "Save"))}</button><button type="button" class="btn sm" data-act="dxc-cancel">${esc(IT("cm.cancel", "Cancel"))}</button></div>` : `<div class="dxc-t">${fmtText(c.text)}</div>`)
      + `<div class="dxc-acts">${root ? `<button type="button" class="btn sm" data-act="dxc-resolve" data-v="${esc(c.id)}">${esc(c.resolved ? IT("cm.reopen", "Reopen") : IT("cm.resolve", "Resolve"))}</button>` : ""}<button type="button" class="btn sm" data-act="dxc-edit" data-v="${esc(c.id)}">${esc(IT("cm.edit", "Edit"))}</button><button type="button" class="btn sm ${conf ? "danger" : ""}" data-act="dxc-del" data-v="${esc(c.id)}">${esc(conf ? IT("cm.confirmDel", "Confirm delete") : IT("cm.delete", "Delete"))}</button></div></div>`;
  }
  function threadHTML(pid, c) {
    const a = anchors.get(c.id); const det = !c.resolved && c.quote && !a;
    return `<article class="dxc-th ${S.ui.dxcSel === c.id ? "on" : ""} ${c.resolved ? "res" : ""}" data-th="${esc(c.id)}">`
      + (c.quote ? `<button type="button" class="dxc-q" data-act="dxc-go" data-v="${esc(c.id)}">“${esc(c.quote.slice(0, 160))}”</button>` : "")
      + (det ? `<p class="muted dxc-det">${esc(IT("cm.detached", "The commented text was changed or removed."))}</p>` : "")
      + itemHTML(pid, c, true) + repliesOf(pid, c.id).map(r => itemHTML(pid, r, false)).join("")
      + `<form class="dxc-reply" data-form="dxc-reply"><input type="hidden" name="parent" value="${esc(c.id)}"><textarea class="ctl" name="text" rows="1" placeholder="${esc(IT("cm.replyPh", "Reply… (@ to mention)"))}" aria-label="${esc(IT("cm.reply", "Reply"))}"></textarea><button class="btn sm">${esc(IT("cm.reply", "Reply"))}</button></form></article>`;
  }
  function panelHTML(pid) {
    const p = DX.page(pid); const all = roots(pid); const tab = S.ui.dxcTab || "open";
    const shown = all.filter(c => (tab === "open" ? !c.resolved : c.resolved));
    const draft = S.ui.dxcDraft && S.ui.dxcDraft.pid === pid ? S.ui.dxcDraft : null;
    return `<div class="dxc-top"><b>${esc(IT("cm.title", "Comments"))}</b><div class="seg" role="group"><button type="button" class="${tab === "open" ? "on" : ""}" data-act="dxc-tab" data-v="open">${esc(IT("cm.open", "Open"))} ${all.filter(c => !c.resolved).length}</button><button type="button" class="${tab === "res" ? "on" : ""}" data-act="dxc-tab" data-v="res">${esc(IT("cm.resolved", "Resolved"))} ${all.filter(c => c.resolved).length}</button></div><button type="button" class="icon-btn" data-act="dxc-close" aria-label="${esc(IT("close", "Close"))}">${ic("x")}</button></div>`
      + (draft ? `<form class="dxc-new" data-form="dxc-new"><div class="dxc-q">“${esc(draft.anchor.quote.slice(0, 160))}”</div><textarea class="ctl" name="text" id="dxc-new-t" rows="3" placeholder="${esc(IT("cm.newPh", "Add a comment… (@ to mention, Ctrl+Enter to send)"))}" aria-label="${esc(IT("cm.new", "New comment"))}"></textarea><div class="hstack"><button class="btn sm primary">${esc(IT("cm.post", "Comment"))}</button><button type="button" class="btn sm" data-act="dxc-cancel-new">${esc(IT("cm.cancel", "Cancel"))}</button></div></form>` : "")
      + (shown.length ? shown.map(c => threadHTML(pid, c)).join("") : `<p class="muted dxc-empty">${esc(tab === "open" ? IT("cm.none", "No open comments. Select text on the page and choose Comment.") : IT("cm.noneRes", "No resolved comments."))}</p>`)
      + (p && p.locked ? "" : "");
  }
  function panelEl() { let el = $1("#dxc-panel"); if (!el) { el = document.createElement("aside"); el.id = "dxc-panel"; el.setAttribute("aria-label", IT("cm.title", "Comments")); document.body.appendChild(el); } return el; }
  function refresh() {
    const pid = DX.pageIdNow();
    paint(pid);
    const el = $1("#dxc-panel");
    if (!pid || !S.ui.dxcOpen) { if (el) el.hidden = true; document.body.classList.remove("dxc-on"); toolBtn(pid); return; }
    const box = panelEl(); if (box.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName) && !W.force) { toolBtn(pid); return; }
    box.hidden = false; box.innerHTML = panelHTML(pid); document.body.classList.add("dxc-on"); toolBtn(pid);
  }
  W.refresh = refresh;
  function toolBtn(pid) {
    const tools = $1("#viewBody .afp-tools"); if (!tools || !pid) return;
    let b = tools.querySelector(".dxc-btn"); const n = roots(pid).filter(c => !c.resolved).length;
    if (!b) { tools.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm dxc-btn" data-act="dxc-toggle">${ic("note")}<span></span></button>`); b = tools.querySelector(".dxc-btn"); }
    b.querySelector("span").textContent = n ? IT("cm.btnN", "Comments ({count})", { count: n }) : IT("cm.title", "Comments");
    b.classList.toggle("on", !!S.ui.dxcOpen); b.setAttribute("aria-pressed", String(!!S.ui.dxcOpen));
  }
  function openPanel(pid, id) { S.ui.dxcOpen = true; if (id) { S.ui.dxcSel = id; const c = list(pid).find(x => x.id === id); if (c && c.resolved) S.ui.dxcTab = "res"; } W.force = true; refresh(); W.force = false; if (id) { const th = $1(`#dxc-panel [data-th="${CSS.escape(id)}"]`); if (th && th.scrollIntoView) th.scrollIntoView({ block: "nearest" }); } }
  function startComment() {
    const pid = DX.pageIdNow(); const p = DX.page(pid); if (!p || p.locked || p.deletedAt) return false;
    const a = selectionAnchor(); if (!a) { toast(IT("cm.select", "Select some text on the page first.")); return false; }
    S.ui.dxcDraft = { pid, anchor: a }; hideFab(); openPanel(pid); setTimeout(() => { const t = $1("#dxc-new-t"); if (t) t.focus(); }, 30); return true;
  }
  W.startComment = startComment;

  /* floating button under a selection in a page */
  let fab = null;
  function hideFab() { if (fab) fab.hidden = true; }
  document.addEventListener("selectionchange", () => {
    const s = getSelection(); const pid = DX.pageIdNow();
    if (!pid || !s || s.isCollapsed || !s.rangeCount) { hideFab(); return; }
    const r = s.getRangeAt(0); const host = r.startContainer.parentElement && r.startContainer.parentElement.closest("#viewBody .afp-seg .afe-ed[contenteditable=true]");
    if (!host || !r.toString().trim()) { hideFab(); return; }
    if (!fab) { fab = document.createElement("button"); fab.type = "button"; fab.className = "btn sm dxc-fab"; fab.dataset.act = "dxc-start"; fab.innerHTML = `${ic("note")}<span>${esc(IT("cm.post", "Comment"))}</span>`; fab.title = IT("cm.fabTip", "Comment on the selected text (Ctrl+Alt+M)"); fab.addEventListener("mousedown", e => e.preventDefault()); document.body.appendChild(fab); }
    const rect = r.getBoundingClientRect(); fab.hidden = false;
    fab.style.top = Math.min(innerHeight - 40, rect.bottom + 8) + "px"; fab.style.left = Math.max(8, Math.min(innerWidth - 120, rect.right - 60)) + "px";
  });
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && (e.key === "m" || e.key === "M" || e.code === "KeyM") && DX.pageIdNow()) { if (startComment()) { e.preventDefault(); e.stopPropagation(); } }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target && e.target.closest && e.target.closest("#dxc-panel form")) { e.preventDefault(); e.target.closest("form").requestSubmit(); }
  }, true);
  /* a click inside commented text selects its thread */
  document.addEventListener("click", e => {
    if (!anchors.size || !e.target.closest || !e.target.closest("#viewBody .afp-seg")) return;
    let pos = null; try { pos = document.caretPositionFromPoint ? document.caretPositionFromPoint(e.clientX, e.clientY) : null; } catch (x) { pos = null; }
    const s = getSelection(); const node = pos ? pos.offsetNode : s && s.anchorNode; const off = pos ? pos.offset : s && s.anchorOffset;
    if (!node) return;
    for (const [id, a] of anchors) { try { if (a.range.isPointInRange(node, off)) { openPanel(DX.pageIdNow(), id); return; } } catch (x) { /* detached range */ } }
  });
  // the panel lives outside #viewBody, so it handles its own clicks and forms (the app's delegated handlers do the same work)
  ACT["dxc-start"] = () => startComment();
  ACT["dxc-toggle"] = () => { S.ui.dxcOpen = !S.ui.dxcOpen; W.force = true; refresh(); W.force = false; };
  ACT["dxc-close"] = () => { S.ui.dxcOpen = false; S.ui.dxcDraft = null; refresh(); };
  ACT["dxc-tab"] = (el, e, c) => { S.ui.dxcTab = c.v; W.force = true; refresh(); W.force = false; };
  ACT["dxc-go"] = (el, e, c) => { S.ui.dxcSel = c.v; const a = anchors.get(c.v); W.force = true; refresh(); W.force = false; if (a && a.el && a.el.scrollIntoView) { a.el.scrollIntoView({ block: "center", behavior: "smooth" }); } };
  ACT["dxc-resolve"] = (el, e, c) => { const pid = DX.pageIdNow(); const x = list(pid).find(y => y.id === c.v); if (x) resolve(pid, c.v, !x.resolved); W.force = true; refresh(); W.force = false; };
  ACT["dxc-edit"] = (el, e, c) => { S.ui.dxcEdit = c.v; W.force = true; refresh(); W.force = false; const t = $1(`#dxc-panel [data-dxc-edit="${CSS.escape(c.v)}"]`); if (t) t.focus(); };
  ACT["dxc-save"] = (el, e, c) => { const t = $1(`#dxc-panel [data-dxc-edit="${CSS.escape(c.v)}"]`); if (t && t.value.trim()) edit(DX.pageIdNow(), c.v, t.value); S.ui.dxcEdit = null; W.force = true; refresh(); W.force = false; };
  ACT["dxc-cancel"] = () => { S.ui.dxcEdit = null; W.force = true; refresh(); W.force = false; };
  ACT["dxc-cancel-new"] = () => { S.ui.dxcDraft = null; W.force = true; refresh(); W.force = false; };
  ACT["dxc-del"] = (el, e, c) => { if (S.ui.dxcConfirm !== c.v) { S.ui.dxcConfirm = c.v; W.force = true; refresh(); W.force = false; setTimeout(() => { if (S.ui.dxcConfirm === c.v) S.ui.dxcConfirm = null; }, 4000); return; } S.ui.dxcConfirm = null; remove(DX.pageIdNow(), c.v); W.force = true; refresh(); W.force = false; };
  ACT["form:dxc-new"] = f => { const d = S.ui.dxcDraft; const t = f.text.value; if (!d || !t.trim()) return; const c = add(d.pid, d.anchor, t); S.ui.dxcDraft = null; if (c) S.ui.dxcSel = c.id; W.force = true; refresh(); W.force = false; };
  ACT["form:dxc-reply"] = f => { const t = f.text.value; if (!t.trim()) return; reply(DX.pageIdNow(), f.parent.value, t); W.force = true; refresh(); W.force = false; };
  document.addEventListener("click", e => {
    const el = e.target.closest && e.target.closest("#dxc-panel [data-act], .dxc-fab"); if (!el) return;
    const a = el.dataset.act; if (!ACT[a]) return; e.preventDefault(); e.stopPropagation(); ACT[a](el, e, { v: el.dataset.v });
  }, true);
  document.addEventListener("submit", e => { const f = e.target.closest && e.target.closest("#dxc-panel form[data-form]"); if (!f) return; e.preventDefault(); e.stopPropagation(); ACT["form:" + f.dataset.form](f, e); }, true);
  AFTER.push(() => { const pid = DX.pageIdNow(); if (!pid) { S.ui.dxcDraft = null; } setTimeout(refresh, 0); });
  Store.on("change", cs => { if (!DX.pageIdNow() || !cs.ops.some(op => op.coll === "pages" && op.id === DX.pageIdNow())) return; clearTimeout(W.t); W.t = setTimeout(refresh, 60); });

  addStyle(`
  ::highlight(dx-comment){background-color:color-mix(in srgb,#f2c94c 38%,transparent)}
  ::highlight(dx-comment-on){background-color:color-mix(in srgb,#f2994a 55%,transparent)}
  #dxc-panel{position:fixed;right:0;top:0;bottom:0;width:340px;max-width:100vw;background:var(--surface);border-left:1px solid var(--line);box-shadow:var(--shadow);z-index:60;overflow-y:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
  #dxc-panel[hidden]{display:none}
  @media (min-width:1100px){body.dxc-on #view{margin-right:340px}}
  .dxc-top{display:flex;align-items:center;gap:8px;position:sticky;top:-10px;background:var(--surface);padding:6px 0;z-index:1}.dxc-top .seg{margin-left:auto}
  .dxc-th{border:1px solid var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:6px;background:var(--bg)}
  .dxc-th.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent-soft)} .dxc-th.res{opacity:.8}
  .dxc-q{font-size:12.5px;color:var(--muted);border-left:3px solid #f2c94c;padding:2px 8px;text-align:left;font-style:italic;overflow-wrap:anywhere}
  .dxc-c{display:flex;flex-direction:column;gap:3px}.dxc-c+.dxc-c{border-top:1px dashed var(--line);padding-top:6px}
  .dxc-h{display:flex;gap:8px;align-items:baseline;font-size:13px}.dxc-h .muted{font-size:12px}
  .dxc-t{font-size:14px;overflow-wrap:anywhere}.dxc-at{color:var(--accent);font-weight:600}
  .dxc-acts{display:flex;gap:4px;flex-wrap:wrap}.dxc-acts .btn{padding:2px 8px;font-size:12px}
  .dxc-reply{display:flex;gap:6px;align-items:flex-end}.dxc-reply textarea{flex:1;min-width:0;resize:vertical}
  .dxc-new{display:flex;flex-direction:column;gap:6px;border:1px solid var(--accent);border-radius:10px;padding:8px}
  .dxc-det{font-size:12px;margin:0}.dxc-empty{font-size:13px}
  .dxc-fab{position:fixed;z-index:70;box-shadow:var(--shadow);background:var(--surface)}.dxc-fab[hidden]{display:none}
  @media (max-width:640px){#dxc-panel{top:auto;height:60vh;width:100vw;border-left:0;border-top:1px solid var(--line)}}
  `);
  return Object.assign(W, { list, roots, add, reply, edit, remove, resolve, resolveAnchor, openPanel, selectionAnchor, mentionsIn });
})();
const DXC = DocsComments;
