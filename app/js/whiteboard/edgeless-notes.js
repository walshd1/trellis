/* Edgeless whiteboards: notes and the doc ↔ edgeless switch (prefix edg) — edgeless-notes.js. CONTRACT.md "Edgeless
 * whiteboards"; tests EDG-3x. Clean-room (AFFiNE behaviour only).
 *   - note elements: rich text cards in the HTML layer, edited in place with the app's own block editor (AFE.mount):
 *     {md} is the note's own Markdown; {doc: pageId} shows and edits that page's body (the page itself after a switch to
 *     edgeless, or another page embedded as a note).
 *   - embed elements: linked-doc cards ({doc}): icon, title and the first lines; double-click or "Open" opens the page.
 *   - the first switch of a page with text to edgeless puts its body on the canvas as a note; Page mode shows the same body.
 *   - links from a doc to a board element: the token [[edgeless:<pageId>~<elementId>|Label]] (context menu "Copy link to
 *     element", slash item "Link to whiteboard") renders as a chip that opens the board focused on that element.
 * Rendered note HTML comes from AFE.renderHTML (escaped by the editor's own renderer) and then DOMPurify when it loaded. */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);
  /** Sanitise a note's rendered HTML (AFE.renderHTML: remote images already held in a space, js/security/client-hardening.js
   *  RTC.holdHTML) with DOMPurify when it is there: the notes profile (js/tasks/markdown-notes.js MD_PURIFY: no data-*
   *  attributes but the renderer's own, no styles) and no forms, frames, inputs or buttons. */
  const MP = typeof MD_PURIFY === "object" ? MD_PURIFY : { FORBID_TAGS: [], FORBID_ATTR: [] };
  const CFG = Object.assign({}, MP, { USE_PROFILES: { html: true, mathMl: true }, ALLOW_DATA_ATTR: false,
    ADD_ATTR: ["referrerpolicy", "data-act", "data-src", "data-alt", "data-id", "data-route", "data-kind", "data-emoji", "data-align", "data-n", "data-h", "data-lang", "data-tex"],
    FORBID_TAGS: MP.FORBID_TAGS.concat(["form", "iframe", "object", "embed", "input", "button"]), FORBID_ATTR: MP.FORBID_ATTR.concat(["style", "srcset"]) });
  const purify = h => (window.DOMPurify && DOMPurify.sanitize ? DOMPurify.sanitize(h, CFG) : h);
  const mdHTML = md => { try { return purify(AFE.renderHTML(String(md || ""))); } catch (e) { return `<p>${E(md)}</p>`; } };
  const plain = md => String(md || "").replace(/\[\[(?:page|edgeless):[^|\]]+(?:\|([^\]]*))?\]\]/g, "$1").replace(/[#>*_`~=[\]()!|-]+/g, " ").replace(/\s+/g, " ").trim();
  /** The Markdown a note shows: its own, or its page's body. */
  const noteMd = e => { if (e.doc) { const p = AFP.get(e.doc); return p && !p.deletedAt ? p.body || "" : ""; } return e.md || ""; };
  const noteDocGone = e => !!e.doc && !(AFP.get(e.doc) && !AFP.get(e.doc).deletedAt);
  R.DEF_STYLE.note = { fill: "white" };

  /* ---------- note ---------- */
  const measured = new Map(); // id → rendered height (world units)
  R.types.note = {
    label: e => (e.doc && e.doc !== (st() && st().pid) ? IT("t.noteDoc", "Page note") : IT("t.note", "Note")), edit: { field: "md" },
    html(e, g) {
      const s = Object.assign({ fill: "white" }, e.style || {}); const head = e.doc && e.doc !== st().pid && !noteDocGone(e) ? `<div class="edg-note-h">${ic("edgPage")}<span>${E(AFP.titleOf(AFP.get(e.doc)))}</span></div>` : "";
      const body = noteDocGone(e) ? `<p class="edg-muted">${E(IT("noteGone", "The page this note shows was deleted."))}</p>` : noteMd(e).trim() ? mdHTML(noteMd(e)) : `<p class="edg-muted">${E(IT("notePh", "Double-click to write"))}</p>`;
      return `<div class="edg-note" style="background:${R.colour(s.fill, "fill")}">${head}<div class="edg-note-b afe-ed">${body}</div></div>`;
    },
    render: (e, g, c) => (c.resolved ? exportNote(e, g, c) : ""), // drawn in the HTML layer; exports get a plain-text version
    startEdit(e) {
      const s = st(); const hn = s.hnodes.get(e.id); if (!hn || noteDocGone(e)) return;
      const box = hn.el.querySelector(".edg-note-b"); if (!box) return;
      box.innerHTML = ""; hn.el.classList.add("edg-note-ed");
      const docId = e.doc || null; let md = noteMd(e);
      let api = null;
      try { api = AFE.mount(box, { value: md, label: IT("noteAria", "Note text"), track: docId ? { coll: "pages", id: docId, field: "body" } : null, onChange: v => { md = v; if (docId) AFP.update(docId, { body: v }, true); else e.md = v.slice(0, M.MAX_MD); } }); } catch (x) { console.error(x); }
      const onKey = ev => { if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); R.endEdit(true); s.host.focus({ preventScroll: true }); } };
      hn.el.addEventListener("keydown", onKey, true);
      s.edit = { id: e.id, html: true, end: save => {
        hn.el.removeEventListener("keydown", onKey, true); hn.el.classList.remove("edg-note-ed");
        try { if (api) { if (docId) AFP.update(docId, { body: api.getValue() }); else e.md = String(api.getValue()).slice(0, M.MAX_MD); api.destroy(); } } catch (x) { console.error(x); }
        hn.sig = null; void save; R.commit("note"); R.drawSoon();
      } };
      setTimeout(() => { try { if (api && api.focus) api.focus(); else { const ce = box.querySelector("[contenteditable=true]"); if (ce) ce.focus(); } } catch (x) { /* */ } }, 0);
    },
  };
  /** A note in an export: its page title and text as wrapped lines on a card. */
  function exportNote(e, g, c) {
    const s = Object.assign({ fill: "white" }, e.style || {}); const txt = noteMd(e).split(/\n+/).map(plain).filter(Boolean).join("\n");
    return `<rect x="${R.f2(g.x)}" y="${R.f2(g.y)}" width="${R.f2(g.w)}" height="${R.f2(g.h)}" rx="8" fill="${R.colour(s.fill, "fill", true)}" stroke="${R.colour("grey", "stroke", true)}" stroke-opacity=".4"/>` + R.textSvg(txt, g, { fs: 15, align: "left", color: "black" }, { valign: "top", pad: 16, resolved: c.resolved });
  }
  // a note grows with its text: the rendered height counts for hit tests and selection
  R.hooks.afterDraw.push(() => {
    const s = st(); let again = false;
    s.hnodes.forEach((hn, id) => { const e = s.els.get(id); if (!e || (e.type !== "note" && e.type !== "embed")) return; const c = hn.el.firstElementChild; if (!c) return; const h = Math.ceil(c.scrollHeight); if (h && Math.abs((measured.get(id) || 0) - h) > 2) { measured.set(id, h); again = true; } });
    if (again) R.drawSoon();
  });
  R.hooks.resolve.push(geo => { geo.forEach((g, id) => { const m = measured.get(id); const e = st().els.get(id); if (m && e && (e.type === "note" || e.type === "embed") && m > g.h) geo.set(id, Object.assign({}, g, { h: m })); }); });
  R.hooks.normalize.push(() => { st().els.forEach((e, id) => { const m = measured.get(id); if (m && (e.type === "note" || e.type === "embed") && Math.abs((e.h || 0) - m) > 2) e.h = m; }); });
  R.tools.note = R.boxTool({
    name: "note", key: "N", icon: "edgNote", label: () => IT("tNote", "Note"), size: [420, 160], edit: true,
    make: b => ({ id: R.newId(), type: "note", x: b.x, y: b.y, w: Math.max(200, b.w), h: Math.max(80, b.h), md: "" }),
  });
  /** The first switch of a page to edgeless: its body as a note at the origin (nothing for an empty page). */
  R.onFirstEdgeless = p => (String(p.body || "").trim() ? [{ id: TrellisIds.newId(), type: "note", doc: p.id, x: 0, y: 0, w: 680, h: 400, z: "V" }] : []);

  /* ---------- linked-doc cards ---------- */
  R.types.embed = {
    label: () => IT("t.embed", "Linked page"), noRotate: true,
    html(e) {
      const p = AFP.get(e.doc); const gone = !p || p.deletedAt;
      const icon = p && p.icon && !/^img:/.test(p.icon) ? E(p.icon) : ic("edgPage");
      return `<div class="edg-card${gone ? " gone" : ""}"><div class="edg-card-h"><span class="edg-card-i">${icon}</span><b>${E(gone ? IT("noteGone", "The page this note shows was deleted.") : AFP.titleOf(p))}</b></div>${gone ? "" : `<p class="edg-card-x">${E(plain(p.body).slice(0, 220))}</p><button type="button" class="btn sm edg-card-o" data-act="nav" data-route="page-${E(p.id)}">${E(IT("open", "Open"))}</button>`}</div>`;
    },
    render(e, g, c) { if (!c.resolved) return ""; const p = AFP.get(e.doc); return `<rect x="${R.f2(g.x)}" y="${R.f2(g.y)}" width="${R.f2(g.w)}" height="${R.f2(g.h)}" rx="10" fill="${R.colour("white", "fill", true)}" stroke="${R.colour("grey", "stroke", true)}" stroke-opacity=".5"/>` + R.textSvg((p ? AFP.titleOf(p) : "") + "\n" + plain(p && p.body).slice(0, 160), g, { fs: 14, align: "left" }, { valign: "top", pad: 14, resolved: true }); },
  };
  entryLayers(R.types.embed, "edg:embed.")("html", "render");
  R.hooks.dblclick.push(id => { const e = st().els.get(id); if (e && e.type === "embed" && AFP.get(e.doc)) { go("page-" + e.doc); return true; } return false; });
  /** Pick a page (a small searchable list) and put it on the board as a card or as a note. */
  function linkPage() {
    if (R.ro()) return;
    const list = q => AFP.pages().filter(p => p.id !== st().pid && (!q || AFP.titleOf(p).toLowerCase().includes(q.toLowerCase()))).slice(0, 60);
    const rows = q => list(q).map(p => `<div class="edg-pp"><span>${E(AFP.titleOf(p))}</span><button type="button" class="btn sm" data-act="edg-link-add" data-v="${E(p.id)}" data-k="embed">${E(IT("asCard", "As card"))}</button><button type="button" class="btn sm" data-act="edg-link-add" data-v="${E(p.id)}" data-k="note">${E(IT("asNote", "As note"))}</button></div>`).join("") || `<p class="muted">${E(IT("noPages", "No other pages yet."))}</p>`;
    openModal(`<h2>${E(IT("linkPage", "Add a page to the board"))}</h2><input class="ctl" id="edg-pq" placeholder="${E(IT("findPage", "Find a page"))}" aria-label="${E(IT("findPage", "Find a page"))}"><div class="stack" id="edg-pres" style="margin-top:8px;max-height:50vh;overflow:auto">${rows("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(IT("cancel", "Cancel"))}</button></div>`);
    const q = document.getElementById("edg-pq"); q.focus(); q.addEventListener("input", () => { document.getElementById("edg-pres").innerHTML = rows(q.value); });
  }
  ACT["edg-link"] = () => linkPage();
  ACT["edg-link-add"] = el => {
    closeModal(); const s = st(); if (!s) return; const c = R.viewCentre();
    const e = el.dataset.k === "note" ? { id: R.newId(), type: "note", doc: el.dataset.v, x: c.x - 260, y: c.y - 150, w: 520, h: 300 } : { id: R.newId(), type: "embed", doc: el.dataset.v, x: c.x - 160, y: c.y - 70, w: 320, h: 140 };
    R.add([e], { label: "link page" }); s.host.focus({ preventScroll: true });
  };
  R.hooks.topbar.push(() => (R.ro() ? "" : R.btn("edg-link", "edgPage", IT("linkPage", "Add a page to the board"), {})));

  /* ---------- links from docs to board elements ---------- */
  const TOK_RE = /\[\[edgeless:([A-Za-z0-9_-]+)~([A-Za-z0-9_-]{1,40})(?:\|([^\]\n]*))?\]\]/g;
  const tokenFor = (pid, e) => `[[edgeless:${pid}~${e.id}|${String(e.title || e.text || R.typeLabel(e)).replace(/[\]|\n]/g, " ").trim().slice(0, 80)}]]`;
  R.linkToken = tokenFor;
  R.hooks.menu.push(sel => sel.length === 1 ? [[IT("copyLink", "Copy link to element"), "edg-copylink"]] : []);
  ACT["edg-copylink"] = () => {
    R.closeMenus(); const s = st(); const e = s.els.get([...s.sel][0]); if (!e) return;
    const tok = tokenFor(s.pid, e); s.lastLink = tok;
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(tok)).catch(() => {});
    toast(IT("linkCopied", "Link copied. Paste it into a page to jump to this element."));
  };
  /** Chips for edgeless tokens in a doc page's editors (non-editable, keep their token as Markdown, open the board). */
  function chips(root) {
    const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,textarea")) continue; TOK_RE.lastIndex = 0; if (TOK_RE.test(nd.nodeValue)) nodes.push(nd); }
    nodes.forEach(t => {
      const tpl = document.createElement("template"); let last = 0, h = ""; const v = t.nodeValue; TOK_RE.lastIndex = 0; let m;
      while ((m = TOK_RE.exec(v))) { const p = AFP.get(m[1]); h += E(v.slice(last, m.index)) + `<span class="afe-atom afp-mention edg-chip${p && !p.deletedAt ? "" : " gone"}" contenteditable="false" data-md="${E(m[0])}" data-act="nav" data-route="page-${E(m[1])}~${E(m[2])}">${E(m[3] || IT("boardLink", "Whiteboard"))}</span>`; last = m.index + m[0].length; }
      h += E(v.slice(last)); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    // js/notes/wikilinks.js reads any [[…]] as a wiki link first: take its chip over
    let n = nodes.length;
    root.querySelectorAll(".afe-atom[data-md^='[[edgeless:']:not(.edg-chip)").forEach(a => {
      TOK_RE.lastIndex = 0; const m = TOK_RE.exec(a.getAttribute("data-md") || ""); if (!m) return; const p = AFP.get(m[1]);
      const c = document.createElement("span"); c.className = "afe-atom afp-mention edg-chip" + (p && !p.deletedAt ? "" : " gone"); c.contentEditable = "false";
      c.setAttribute("data-md", m[0]); c.dataset.act = "nav"; c.dataset.route = "page-" + m[1] + "~" + m[2]; c.textContent = m[3] || IT("boardLink", "Whiteboard"); a.replaceWith(c); n++;
    });
    return n;
  }
  R.chips = chips;
  AFTER.push(m => { if (m && (m.kind === "afp-page" || m.kind === "afp-task")) document.querySelectorAll("#viewBody .afp-seg").forEach(chips); });
  document.addEventListener("focusout", ev => { const seg = ev.target && ev.target.closest && ev.target.closest(".afp-seg"); if (seg) setTimeout(() => chips(seg), 0); });
  // a pasted board link becomes a chip at once (not only when the editor loses focus or the page reopens)
  document.addEventListener("paste", ev => { const seg = ev.target && ev.target.closest && ev.target.closest(".afp-seg"); const txt = TrellisInbound.pasteText(ev) || ""; /* inbound boundary (lib/inbound.js) */ if (seg && txt.includes("[[edgeless:")) setTimeout(() => { seg.normalize(); if (chips(seg)) { const ed = seg.querySelector("[contenteditable=true]"); const st2 = ed && window.AFE && AFE.state && AFE.state(ed); if (st2) AFE.commit(st2); } }, 60); }, true); // capture: the editor handles (and stops) the paste itself
  // slash item: link to a frame (or any element) of a board
  function boardTargets() {
    const out = [];
    AFP.pages().forEach(p => { if (!Array.isArray(p.edgeless) || !p.edgeless.length) return; const els = M.usable(p.edgeless); M.frames(els).forEach((f, i) => out.push({ p, e: f, label: AFP.titleOf(p) + " › " + (f.title || IT("frameN", "Frame {n}", { n: i + 1 })) })); });
    return out.slice(0, 200);
  }
  if (window.AFE && AFE.registerSlash) AFE.registerSlash({ id: "edg-link", label: () => IT("slashLink", "Link to whiteboard frame"), keywords: "whiteboard edgeless frame canvas board link", icon: "▣", run: est => {
    const ed = est && est.ed; const sel = getSelection(); const range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    // the block the slash command was typed in: the slash text is removed after this runs, so the range alone can go stale
    let blk = range && ed && ed.contains(range.startContainer) ? range.startContainer : null; while (blk && blk.parentNode !== ed) blk = blk.parentNode;
    const ts = boardTargets();
    openModal(`<h2>${E(IT("slashLink", "Link to whiteboard frame"))}</h2><div class="stack">${ts.length ? ts.map((t, i) => `<button type="button" class="choice" data-act="edg-slash-pick" data-v="${i}"><b>${E(t.label)}</b></button>`).join("") : `<p class="muted">${E(IT("noBoardFrames", "No whiteboard has frames yet."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(IT("cancel", "Cancel"))}</button></div>`);
    ACT["edg-slash-pick"] = el => {
      const t = ts[+el.dataset.v]; closeModal(); if (!t || !ed) return;
      ed.focus();
      let r = range && range.startContainer.isConnected && ed.contains(range.startContainer) ? range : null;
      if (!r) { const b = blk && blk.isConnected && ed.contains(blk) ? blk : ed.lastElementChild || ed; r = document.createRange(); r.selectNodeContents(b); r.collapse(false); }
      const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
      const tok = tokenFor(t.p.id, t.e) + " ";
      if (!document.execCommand("insertText", false, tok)) { r.insertNode(document.createTextNode(tok)); ed.dispatchEvent(new Event("input", { bubbles: true })); }
      const st2 = window.AFE && AFE.state && AFE.state(ed); if (st2) AFE.commit(st2); // saved at once, not only on the next keystroke
      setTimeout(() => { const seg = ed.closest(".afp-seg") || ed; chips(seg); }, 30);
    };
  } });

  addStyle(`
.edg-note{box-sizing:border-box;min-height:100%;border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:14px 18px;color:var(--fg);font:15px/1.5 var(--f-body);overflow:hidden;user-select:text}
.edg-note .edg-note-b>*:first-child{margin-top:0}.edg-note .edg-note-b>*:last-child{margin-bottom:0}
.edg-note-h{display:flex;gap:6px;align-items:center;color:var(--muted);font-size:12px;margin-bottom:6px}.edg-note-h .i{width:14px;height:14px}
.edg-note-ed{pointer-events:auto}.edg-note-ed .edg-note{outline:2px solid var(--accent);cursor:text}
.edg-muted{color:var(--muted)}
.edg-card{box-sizing:border-box;height:100%;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);padding:12px 14px;display:flex;flex-direction:column;gap:6px;overflow:hidden;font:14px var(--f-body);color:var(--fg)}
.edg-card-h{display:flex;gap:8px;align-items:center}.edg-card-i{font-size:18px;display:inline-flex}.edg-card-i .i{width:18px;height:18px}
.edg-card-x{margin:0;color:var(--muted);font-size:13px;line-height:1.4;overflow:hidden;flex:1}
.edg-card-o{align-self:flex-start;pointer-events:auto}.edg-h .rtc-img-ph{pointer-events:auto;cursor:pointer}.edg-card.gone{opacity:.6}
.edg-pp{display:flex;gap:6px;align-items:center}.edg-pp span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.edg-chip::before{content:"▣ "}
`);
  R.toolbar.splice(R.toolbar.indexOf("text"), 0, "note");
})();
