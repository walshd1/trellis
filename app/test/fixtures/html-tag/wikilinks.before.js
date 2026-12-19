/* Fixture for app/test/html-tag.smoke.js (HT-63): js/notes/wikilinks.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Wiki links in pages (W11N; prefix w11n): the [[ picker (pages, slip-box notes, headings with #, blocks with ^, create a new
 * page), link chips that follow renames, heading and block links, live ![[embeds]] of a page, heading or block, and aliases
 * (a page answers to its other names). Links stay Markdown ([[page:id|Title]] or [[Title]], CONTRACT.md "Wiki links").
 * Registers: ACT w11n-go, w11n-create, w11n-alias-del (and editor hooks through AFE); adds resolve, linkify, linkifyDoc, jump,
 * items, onBracket, pickKey, aliasHTML … to W11N. Lazy: in the Lazy group "editor" of js/notes/editor-core.js (every caller is a
 * page or a page editor, which wait for that group; js/notes/templates-and-daily-ui.js keeps the picker's key listener and the
 * ACT stubs at this file's old place).
 * Tests: test/wave11-notes.smoke.js, test/wave12-notes.smoke.js, test/appflowy-pages.smoke.js, test/wave11-sec.smoke.js, test/d-notes.smoke.js. */
"use strict";
(() => {
  if (!W11N.test) return; // js/notes/templates-and-daily.js stopped early
  const C = W11NCore;
  const IT = LXP("w11n.");
  const W = W11N;
  const { $q, $qa, ZKo, zkOn, isNote, titleOf, flush, curPid, pidOf, pagesNow } = W._h;

  /* ======================================================================
     LINK RESOLUTION, CHIPS, EMBEDS
     ====================================================================== */
  let PIX = null, PIXK = "";
  /** The title / alias / id index of the pages, rebuilt when the pages change. @returns {{byTitle: Map, byAlias: Map, byId: Map}} */
  function pageIndex() {
    const ps = pagesNow(); let sum = 0; ps.forEach(p => { sum = (sum + (p.updatedAt || 0)) % 1e15; }); const key = ps.length + ":" + sum;
    if (PIX && key === PIXK) return PIX;
    const byTitle = new Map(), byZk = new Map(), byAlias = new Map();
    ps.forEach(p => { const t = titleOf(p).trim().toLowerCase(); if (t && !byTitle.has(t)) byTitle.set(t, p); if (p.zk && p.zk.id && !p.zk.box) byZk.set(String(p.zk.id), p); (p.zk && Array.isArray(p.zk.aliases) ? p.zk.aliases : []).forEach(a => { const k = String(a || "").trim().toLowerCase(); if (k && !byAlias.has(k)) byAlias.set(k, p); }); });
    PIX = { ps, byTitle, byZk, byAlias }; PIXK = key; return PIX;
  }
  /** The page a link base names: [[page:<id>]], a note ID / "ID Title", a title or an alias (notes first in Zettelkasten mode). */
  function resolveBase(base, fromPid) {
    base = String(base || "").trim(); if (!base) return fromPid ? AFP.get(fromPid) : null;
    const pm = /^page:([A-Za-z0-9_-]+)$/.exec(base); if (pm) { const p = AFP.get(pm[1]); return p && !p.deletedAt ? p : null; }
    if (zkOn()) { try { const first = base.split(/\s+/)[0]; const q = ZK.index().resolve({ kind: "wiki", inner: base, first, rest: base.slice(first.length).trim() }); if (q) return q; } catch (e) { /* fall through */ } }
    const ix = pageIndex(); const first = base.split(/\s+/)[0]; const lb = base.toLowerCase();
    return ix.byZk.get(first) || ix.byZk.get(base) || ix.byTitle.get(lb) || ix.byAlias.get(lb) || null;
  }
  function resolve(inner, fromPid) { const t = C.splitTarget(inner); return Object.assign(t, { p: resolveBase(t.base, fromPid) }); }
  W.resolve = resolve; W.resolveBase = resolveBase;
  const SKIP = /^(view:|task:|project:|file:|toc$)/i;
  const FILE_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico|pdf|mp3|wav|ogg|m4a|flac|mp4|webm|mov|ogv|zip|docx?|xlsx?|pptx?|csv|txt|canvas)$/i;
  /** The label a resolved [[link]] shows: its alias, the page title, or the heading / block it points at. */
  const labelOf = (r, inner, bang) => {
    const pageForm = /^page:/i.test(r.base);
    let l = r.p ? (r.alias && !pageForm ? r.alias : (!r.base && (r.heading || r.block) ? "" : titleOf(r.p))) : r.alias || r.base || inner;
    if (r.heading) l = (l ? l + " › " : "") + r.heading; else if (r.block) l = (l ? l + " › " : "") + "^" + r.block;
    return (bang ? "↪ " : "") + l;
  };
  /** A link chip (keeps its Markdown in data-md, like every editor atom). */
  function chipEl(md, inner, bang, fromPid) {
    const r = resolve(inner, fromPid); const sp = document.createElement("span"); sp.contentEditable = "false"; sp.dataset.md = md;
    if (r.p) {
      const plainMention = /^page:/i.test(r.base) && !r.heading && !r.block && !bang;
      sp.className = "afe-atom " + (plainMention ? "afp-mention" : "w11n-link" + (isNote(r.p) && zkOn() ? " zk-atom" : "") + (bang ? " w11n-emb-inl" : ""));
      if (plainMention) { sp.dataset.afpTok = md; sp.dataset.act = "nav"; sp.dataset.route = "page-" + r.p.id; }
      else { sp.dataset.act = "w11n-go"; sp.dataset.v = r.p.id; if (r.heading) sp.dataset.h = r.heading; if (r.block) sp.dataset.b = r.block; }
      sp.dataset.zkPrev = r.p.id; if (r.p.zk && r.p.zk.id) sp.title = String(r.p.zk.id);
    } else {
      sp.className = "afe-atom w11n-unres"; sp.dataset.act = "w11n-create"; sp.dataset.t = C.cleanT(r.base) || C.cleanT(inner);
      sp.title = IT("unresTip", "No note named “{title}” yet. Click to create it.", { title: sp.dataset.t });
    }
    sp.textContent = labelOf(r, inner, bang); return sp;
  }
  const notice = (cls, text) => { const d = document.createElement("div"); d.className = "w11n-emb-note " + cls; d.textContent = text; return d; };
  /** Live, read-only transclusion of a note, a heading section or a block. chain = keys already shown above (cycle guard). */
  function embedEl(inner, chain, depth, fromPid) {
    const md = "![[" + inner + "]]"; const r = resolve(inner, fromPid);
    const box = document.createElement("div"); box.className = "w11n-embed"; box.contentEditable = "false"; box.dataset.md = md; box.dataset.w11nInner = inner;
    if (!r.p) {
      box.classList.add("w11n-emb-miss"); const b = document.createElement("button"); b.type = "button"; b.className = "afe-atom w11n-unres"; b.dataset.act = "w11n-create"; b.dataset.t = C.cleanT(r.base) || C.cleanT(inner); b.textContent = IT("embMissing", "No note named “{title}” yet. Create it", { title: b.dataset.t });
      box.appendChild(b); box.dataset.w11nVer = "miss:" + pageIndex().ps.length; return box;
    }
    const key = r.p.id + "#" + C.normH(r.heading) + "^" + r.block; const srcs = [r.p.id];
    const head = document.createElement("div"); head.className = "w11n-emb-h";
    const lab = document.createElement("span"); lab.className = "w11n-emb-t"; lab.textContent = labelOf(Object.assign({}, r, { alias: "" }), inner, true); head.appendChild(lab);
    const open = document.createElement("button"); open.type = "button"; open.className = "btn sm w11n-emb-open"; open.dataset.act = "w11n-go"; open.dataset.v = r.p.id; if (r.heading) open.dataset.h = r.heading; if (r.block) open.dataset.b = r.block; open.textContent = IT("openSource", "Open source"); head.appendChild(open);
    box.appendChild(head); box.dataset.w11nSrc = r.p.id;
    const body = document.createElement("div"); body.className = "w11n-emb-b md-notes"; box.appendChild(body);
    if (chain.includes(key)) { box.classList.add("w11n-loop"); body.appendChild(notice("w11n-emb-loop", IT("embLoop", "“{title}” is already shown above, so it is not embedded again.", { title: titleOf(r.p) }))); }
    else if (depth >= 4) body.appendChild(notice("w11n-emb-deep", IT("embDeep", "Embedded too deeply to show here. Open the source to read it.")));
    else {
      let src = r.heading ? C.sectionOf(r.p.body, r.heading) : r.block ? C.blockOf(r.p.body, r.block) : String(r.p.body || "");
      if (src == null) body.appendChild(notice("w11n-emb-gone", r.heading ? IT("embNoHeading", "The heading “{h}” is not in “{title}”.", { h: r.heading, title: titleOf(r.p) }) : IT("embNoBlock", "The block ^{b} is not in “{title}”.", { b: r.block, title: titleOf(r.p) })));
      else {
        src = src.split(C.CUR).join("").split("\n").filter(l => !/^\s*\[\[(view:[^\]]*|toc)\]\]\s*$/.test(l)).join("\n");
        body.innerHTML = window.AFE && AFE.renderHTML ? AFE.renderHTML(src) : `<p>${esc(src)}</p>`;
        if (!src.trim()) body.appendChild(notice("w11n-emb-empty", IT("embEmpty", "This note has no text yet.")));
        const inner2 = linkify(body, { pid: r.p.id, chain: chain.concat(key), depth: depth + 1, ro: true }); inner2.srcs.forEach(x => srcs.push(x));
      }
    }
    box.dataset.w11nSrcs = [...new Set(srcs)].join(","); box.dataset.w11nVer = verOf(box.dataset.w11nSrcs); box.dataset.w11nChain = chain.join("|");
    return box;
  }
  const verOf = srcs => String(srcs || "").split(",").map(id => { const p = AFP.get(id); return p ? (p.updatedAt || 0) + (p.deletedAt ? "d" : "") : "x"; }).join(",");
  /** Turn [[links]] and ![[embeds]] in root into chips / embed blocks. ctx = {pid, chain, depth, ro, editor}. */
  function linkify(root, ctx) {
    const res = { n: 0, srcs: [] }; if (!root) return res; const own = root.closest ? root.closest(".w11n-embed") : null;
    const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { const pe = nd.parentElement; if (!pe || pe.closest("code,pre,.afe-atom,a,textarea,.afe-ui,[data-afp-tok]") || pe.closest(".w11n-embed") !== own) continue; if (/\[\[[^\]\n]+\]\]/.test(nd.nodeValue)) nodes.push(nd); }
    nodes.forEach(t => {
      if (!t.parentNode) return; const v = t.nodeValue; const re = /(!?)\[\[([^\]\n]+)\]\]/g; let m; const parts = []; let last = 0;
      while ((m = re.exec(v))) {
        const bang = m[1] === "!", inner = m[2].trim(); if (SKIP.test(inner) || FILE_RE.test(C.splitTarget(inner).base)) continue; // attachments that did not import stay as text
        parts.push([m.index, m[0].length, m[0], inner, bang]);
      }
      if (!parts.length) return;
      const p = t.parentElement;
      // an embed alone in its paragraph becomes a block (top level only in the editor, so the editor saves it by data-md)
      if (parts.length === 1 && parts[0][4] && p && p.tagName === "P" && p.textContent.trim() === parts[0][2] && p.querySelectorAll("*:not(br)").length === 0 && (!ctx.editor || p.parentElement === root)) {
        const e = embedEl(parts[0][3], ctx.chain || [], ctx.depth || 0, ctx.pid); p.replaceWith(e); res.n++; (e.dataset.w11nSrcs || "").split(",").filter(Boolean).forEach(x => res.srcs.push(x)); return;
      }
      const frag = document.createDocumentFragment();
      parts.forEach(([i, len, md, inner, bang]) => { if (i > last) frag.appendChild(document.createTextNode(v.slice(last, i))); const c = chipEl(md, inner, bang, ctx.pid); frag.appendChild(c); if (c.dataset.zkPrev) res.srcs.push(c.dataset.zkPrev); last = i + len; res.n++; });
      if (last < v.length) frag.appendChild(document.createTextNode(v.slice(last)));
      t.replaceWith(frag);
    });
    return res;
  }
  /** Re-render embeds whose sources changed (live transclusion). */
  function refreshEmbeds(root, pid) {
    $qa(".w11n-embed[data-w11n-inner]", root).forEach(e => {
      if (e.parentElement && e.parentElement.closest(".w11n-embed")) return; const srcs = e.dataset.w11nSrcs;
      const stale = e.classList.contains("w11n-emb-miss") ? !!resolve(e.dataset.w11nInner, pid).p : verOf(srcs) !== e.dataset.w11nVer;
      if (stale) { const n = embedEl(e.dataset.w11nInner, (e.dataset.w11nChain || "").split("|").filter(Boolean), 0, pid); e.replaceWith(n); W.embedRefreshes = (W.embedRefreshes || 0) + 1; }
    });
  }
  /** Turn the [[wiki links]] of every segment of a page into link chips. */
  function linkifyDoc(doc) {
    if (!doc) return; const pid = doc.dataset.afpPage;
    $qa(".afp-seg", doc).forEach(seg => { const ed = $q(".afe-ed", seg) || seg; linkify(ed, { pid, chain: [pid + "#^"], depth: 0, editor: true }); refreshEmbeds(ed, pid); });
  }
  W.linkify = linkify; W.linkifyDoc = linkifyDoc; W.embedEl = embedEl;

  /* ---------- following a heading / block link ---------- */
  function jump(pid, h, b) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); if (!doc) return false;
    const mine = el => !el.closest(".w11n-embed,.afe-ui");
    let el = null;
    if (b) el = $qa(`.afp-seg [data-bid="${CSS.escape(b)}"]`, doc).find(mine) || null;
    else if (h) { const want = C.normH(h); el = $qa(".afp-seg h1, .afp-seg h2, .afp-seg h3, .afp-seg h4, .afp-seg h5, .afp-seg h6", doc).find(x => mine(x) && C.normH(x.textContent) === want) || null; }
    W.lastJump = { pid, h: h || "", b: b || "", ok: !!el, tag: el ? el.tagName : "" };
    if (!el) { if (h || b) { const p0 = AFP.get(pid); toast(h ? IT("embNoHeading", "The heading “{h}” is not in “{title}”.", { h, title: titleOf(p0) }) : IT("embNoBlock", "The block ^{b} is not in “{title}”.", { b, title: titleOf(p0) })); }; return false; }
    el.scrollIntoView({ block: "center" }); el.classList.remove("w11n-flash"); void el.offsetWidth; el.classList.add("w11n-flash"); setTimeout(() => el.classList.remove("w11n-flash"), 2200);
    return true;
  }
  ACT["w11n-go"] = (el, e, c) => {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const pid = c.v || el.dataset.v; const h = el.dataset.h || "", b = el.dataset.b || ""; const p = AFP.get(pid); if (!p) return;
    if (S.route === "page-" + pid) { jump(pid, h, b); return; }
    W.pendJump = h || b ? { pid, h, b } : null; go("page-" + pid);
  };
  /** Create the note an unresolved link names (slip-box note in Zettelkasten mode, else a page) and open it. */
  function createFromLink(title, o = {}) {
    title = C.cleanT(title).slice(0, 300); if (!title) return null; const from = curPid();
    const p = zkOn() ? ZK.createNote({ title }) : AFP.create({ title, parentId: from && AFP.get(from) && !AFP.get(from).deletedAt ? from : null });
    PIXK = ""; flush(); if (o.open !== false) { toast(IT("created", "Created “{title}”.", { title })); go("page-" + p.id); }
    return p;
  }
  ACT["w11n-create"] = (el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } createFromLink(el.dataset.t || el.textContent); };
  W.jump = jump; W.createFromLink = createFromLink;

  /* ======================================================================
     THE INLINE [[ PICKER
     ====================================================================== */
  let PK = null;
  const BLK = "p,li,h1,h2,h3,h4,h5,h6,td,th,summary,blockquote";
  /** Caret context inside a page editor: {ed, blk, r, before (text from the block start), q (query after the last [[)} or null. */
  function caretCtx() {
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return null; const r = sel.getRangeAt(0);
    const el = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement; if (!el || !el.closest) return null;
    const ed = el.closest("[contenteditable=true]"); if (!ed || !ed.closest(".afp-body .afp-seg") || el.closest("code,pre,.afe-atom")) return null;
    const blk = (el.closest(BLK) && ed.contains(el.closest(BLK))) ? el.closest(BLK) : ed;
    const pre = document.createRange(); pre.setStart(blk, 0); pre.setEnd(r.startContainer, r.startOffset); const before = pre.toString();
    const k = before.lastIndexOf("[["); if (k < 0) return null; const q = before.slice(k + 2);
    if (/\]\]|\n/.test(q) || q.length > 120) return null;
    return { ed, blk, r, before, q, start: k };
  }
  /** Range over the last n characters before the caret inside blk. */
  function rangeBack(blk, r, n) {
    const pre = document.createRange(); pre.setStart(blk, 0); pre.setEnd(r.startContainer, r.startOffset); const end = pre.toString().length; const start = end - n;
    const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let t, pos = 0; const out = document.createRange(); let set = false;
    while ((t = w.nextNode())) { const len = t.nodeValue.length; if (!set && pos + len >= start && start >= pos) { out.setStart(t, start - pos); set = true; } pos += len; }
    out.setEnd(r.startContainer, r.startOffset); return set ? out : null;
  }
  /** Items for a query: notes and pages (fuzzy over title, ID, aliases); after "#" the target's headings; after "#^" its blocks. */
  function items(q, fromPid) {
    const out = []; const hash = q.indexOf("#");
    if (hash >= 0) {
      const part = q.slice(0, hash).trim(); const frag = q.slice(hash + 1);
      let tgt = part ? resolveBase(part, fromPid) : AFP.get(fromPid);
      if (!tgt && part) { const best = rankPages(part, fromPid)[0]; tgt = best ? best.p : null; }
      if (!tgt) return [{ kind: "none", label: IT("noTarget", "No note named “{title}”.", { title: part }) }];
      if (frag.startsWith("^")) {
        const fq = frag.slice(1); C.blocksOf(tgt.body).map(b => ({ b, s: C.fuzzy(fq, b.text + " " + b.bid) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 12)
          .forEach(({ b }) => out.push({ kind: "block", p: tgt, bid: b.bid, line: b.line, text: b.text, label: b.text.slice(0, 90), sub: b.bid ? "^" + b.bid : IT("blockNew", "new block link") }));
      } else {
        C.headingsOf(tgt.body).map(h => ({ h, s: C.fuzzy(frag, h.text) })).filter(x => x.s > 0).sort((a, b) => (frag.trim() ? b.s - a.s : a.h.line - b.h.line)).slice(0, 15)
          .forEach(({ h }) => out.push({ kind: "heading", p: tgt, heading: h.text, level: h.level, label: h.text, sub: "H" + h.level }));
      }
      if (!out.length) out.push({ kind: "none", label: frag.startsWith("^") ? IT("noBlocks", "No blocks match.") : IT("noHeadings", "No headings match in “{title}”.", { title: titleOf(tgt) }) });
      return out;
    }
    rankPages(q, fromPid).slice(0, 12).forEach(x => out.push({ kind: "page", p: x.p, label: titleOf(x.p), sub: [typeName("pages", x.p), x.sub].filter(Boolean).join(" · ") }));
    objHits(q, fromPid).forEach(x => out.push(x));
    fileHits(q).forEach(x => out.push(x));
    const qt = q.trim();
    if (qt && !pageIndex().byTitle.get(qt.toLowerCase())) out.push({ kind: "create", title: qt, label: zkOn() ? IT("createNote", "Create note “{title}”", { title: qt }) : IT("createPage", "Create page “{title}”", { title: qt }) });
    return out;
  }
  /** The object type's name for a hit (Book, Task, Query…), when the object model is there; "" for plain pages. */
  const typeName = (coll, rec) => { try { const t = OM.type(OM.typeIdOf(rec, coll)); return t && t.id !== "page" ? t.name : ""; } catch (e) { return ""; } };
  /** Tasks, projects, queries and collections whose title matches (pages come from rankPages). */
  function objHits(q, fromPid) {
    const qt = String(q || "").trim(); if (!qt) return [];
    let rows = []; try { rows = OM.objects(); } catch (e) { return []; }
    return rows.filter(rw => rw.id !== fromPid && (rw.coll === "tasks" || rw.coll === "projects" || /^(set|collection)$/.test(rw.rec.otype || "")))
      .map(rw => ({ rw, s: C.fuzzy(qt, OM.title(rw)) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 8)
      .map(({ rw }) => ({ kind: "obj", rw, label: OM.title(rw), sub: typeName(rw.coll, rw.rec) || (rw.coll === "projects" ? LX("nav.projects", "Projects") : "") }));
  }
  /** File objects whose name matches (FULL-ANYTYPE gap 3): linked as [[file:<attachment id>|name]], a chip that opens the
   *  file's page. The file index (lib/fileobj.js) loads on first use (js/objects/objects.js OM.fileList), so the files show from the next keystroke. */
  function fileHits(q) {
    const qt = String(q || "").trim(); if (!qt) return [];
    let fs = []; try { fs = OM.fileList(); } catch (e) { return []; }
    return fs.map(f => ({ f, s: C.fuzzy(qt, f.name) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6)
      .map(({ f }) => ({ kind: "file", f, label: f.name, sub: LX("om.bt.file", "File") }));
  }
  /** Pages ranked for the [[ picker's query (title and alias matches first, then recent), the page itself and template / daily boxes left out. */
  function rankPages(q, fromPid) {
    const qt = String(q || "").trim(); const zk = zkOn();
    const list = pagesNow().filter(p => p.id !== fromPid && !p.tplBox && !p.dailyBox && !(p.zk && p.zk.box));
    if (!qt) return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map(p => ({ p, s: 1, sub: subOf(p, "") }));
    return list.map(p => {
      let s = C.fuzzy(qt, titleOf(p)), via = "";
      if (p.zk && p.zk.id) { const si = C.fuzzy(qt, String(p.zk.id)); if (si > s) { s = si; via = ""; } }
      (p.zk && Array.isArray(p.zk.aliases) ? p.zk.aliases : []).forEach(a => { const sa = C.fuzzy(qt, a) - 5; if (sa > s) { s = sa; via = a; } });
      if (zk && isNote(p) && s > 0) s += 3;
      return { p, s, sub: subOf(p, via) };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s || (b.p.updatedAt || 0) - (a.p.updatedAt || 0));
  }
  /** The picker's second line for a page: its note id, the alias that matched, or its parent. */
  function subOf(p, via) {
    const bits = []; if (p.zk && p.zk.id && !p.zk.box) bits.push(String(p.zk.id)); if (via) bits.push(IT("viaAlias", "alias: {alias}", { alias: via }));
    if (!bits.length && p.parentId && AFP.get(p.parentId)) bits.push(titleOf(AFP.get(p.parentId)));
    return bits.join(" · ");
  }
  W.items = (q, pid) => items(q, pid).map(x => ({ kind: x.kind, label: x.label, sub: x.sub || "", id: x.p ? x.p.id : x.rw ? x.rw.id : null }));
  W.rankPages = rankPages;
  /** Draw the [[ picker under the caret: matching pages, headings / blocks after # / ^, and Create. */
  function render() {
    if (!PK) return; let el = $q("#w11n-lp");
    if (!el) { el = document.createElement("div"); el.id = "w11n-lp"; el.className = "w11n-lp"; el.setAttribute("role", "listbox"); el.addEventListener("mousedown", e => e.preventDefault()); el.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) { PK.i = +b.dataset.i; pick(); } }); document.body.appendChild(el); }
    el.setAttribute("aria-label", IT("pickerAria", "Link to a note"));
    el.innerHTML = PK.items.map((x, k) => `<button type="button" role="option" class="w11n-lp-i w11n-lp-${x.kind}${k === PK.i ? " on" : ""}" aria-selected="${k === PK.i}" data-i="${k}" ${x.kind === "none" ? "disabled" : ""}>${x.kind === "heading" ? `<span class="w11n-lp-hl" style="--l:${x.level}">#</span>` : x.kind === "create" ? `<span class="w11n-lp-hl">+</span>` : ""}<span class="w11n-lp-t">${esc(x.label)}</span>${x.sub ? `<span class="w11n-lp-s">${esc(x.sub)}</span>` : ""}</button>`).join("")
      + `<div class="w11n-lp-f">${esc(IT("pickerHint", "↑ ↓ choose · Enter link · Tab add #heading · Esc close"))}</div>`;
    const rr = PK.r.getBoundingClientRect(); const br = PK.blk.getBoundingClientRect(); const x = rr.left || br.left, y = (rr.bottom || br.bottom);
    const w = Math.min(340, window.innerWidth - 16); el.style.width = w + "px"; el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x)) + "px";
    const hgt = el.offsetHeight; el.style.top = (y + hgt + 8 > window.innerHeight ? Math.max(8, (rr.top || br.top) - hgt - 4) : y + 4) + "px";
    const on = el.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
  }
  /** Update the [[ picker for the text at the caret (close it when the caret left the link). */
  function refresh() {
    const c = caretCtx(); if (!c || (PK && c.ed !== PK.ed)) { close(); return; }
    const prevQ = PK ? PK.q : null; PK = Object.assign(PK || { i: 0 }, c, { pid: pidOf(c.ed) });
    if (prevQ !== c.q) { PK.items = items(c.q, PK.pid); PK.i = Math.max(0, PK.items.findIndex(x => x.kind !== "none")); }
    W.picker = { open: true, q: c.q, items: PK.items.map(x => ({ kind: x.kind, label: x.label })) }; render();
  }
  function close() { PK = null; const el = $q("#w11n-lp"); if (el) el.remove(); W.picker = { open: false }; }
  /** Called by js/notes/pages.js on "[" in a page editor: open the inline picker after "[[". */
  function onBracket(e) {
    if (e.target && e.target.tagName === "TEXTAREA") return false; const c = caretCtx(); if (!c || c.q !== "") return false;
    PK = null; refresh(); return !!PK;
  }
  W.onBracket = onBracket; W.closePicker = close;
  /** The link text for a page in the configured style (with #heading or ^block), [[#heading]] within the same page. */
  const linkFor = (p, frag, fromPid) => {
    const fr = frag ? "#" + frag.replace(/[[\]|\n]/g, " ").trim() : "";
    if (fromPid && p.id === fromPid && fr) return `[[${fr}]]`;
    if (zkOn() && isNote(p)) return `[[${p.zk.id} ${C.cleanT(titleOf(p))}${fr}]]`;
    return `[[page:${p.id}${fr}|${String(titleOf(p)).replace(/[\]|\n]/g, "").trim()}]]`;
  };
  W.linkFor = linkFor;
  function newBid() { let s = ""; while (s.length < 6) s += Math.random().toString(36).slice(2); return s.replace(/[^a-z0-9]/g, "").slice(0, 6).padEnd(6, "0"); }
  /** Give a block of page p an id (in the open editor when p is the page being edited, else in its body). */
  function ensureBid(p, it) {
    if (it.bid) return it.bid; const bid = newBid();
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(p.id)}"]`);
    if (doc) {
      const want = C.fold(it.text).replace(/\s+/g, " ").trim();
      const el = $qa(".afp-seg p, .afp-seg li, .afp-seg h1, .afp-seg h2, .afp-seg h3, .afp-seg h4, .afp-seg h5, .afp-seg h6", doc).find(x => !x.closest(".w11n-embed") && C.fold(C.inlinePlain(x.cloneNode(true).textContent)).replace(/\s+/g, " ").trim() === want);
      if (el) { el.dataset.bid = bid; const ed = el.closest("[contenteditable=true]"); const st = ed && window.AFE && AFE.state ? AFE.state(ed) : null; if (st) { AFE.commit(st); return bid; } }
    }
    AFP.update(p.id, { body: C.addBid(p.body, it.line, bid) }); return bid;
  }
  /** Pick the picker's current item: insert the link (creating the page for Create), or go on to headings. */
  function pick() {
    if (!PK) return; const it = PK.items[PK.i]; if (!it || it.kind === "none") return; const st = PK;
    const c0 = caretCtx(); st.rr = c0 && c0.ed === st.ed ? rangeBack(c0.blk, c0.r, c0.q.length + 2) : null; // before anything else can move the caret
    let text = "";
    if (it.kind === "page") text = linkFor(it.p, "", st.pid);
    else if (it.kind === "heading") text = linkFor(it.p, it.heading, st.pid);
    else if (it.kind === "block") text = linkFor(it.p, "^" + ensureBid(it.p, it), st.pid);
    else if (it.kind === "file") { close(); insertTok(st, `[[file:${it.f.id}|${String(it.f.name).replace(/[\]|\n]/g, "").trim()}]]`); return; }
    else if (it.kind === "obj") { const rw = it.rw; const lbl = String(OM.title(rw)).replace(/[\]|\n]/g, "").trim(); text = rw.coll === "tasks" ? `[[task:${rw.id}|${lbl}]]` : rw.coll === "projects" ? `[[project:${rw.id}|${lbl}]]` : `[[page:${rw.id}|${lbl}]]`; if (rw.coll !== "pages") { close(); insertTok(st, text); return; } }
    else if (it.kind === "create") { const p = createFromLink(it.title, { open: false }); if (!p) return; text = linkFor(p, "", st.pid); toast(IT("created", "Created “{title}”.", { title: it.title })); }
    close(); insertLink(st, text);
  }
  /** A task / project link: inserted as its token, then shown as the editor's chip for it (as when the page opens). */
  function insertTok(st, text) {
    const ed = st.ed; if (!ed.isConnected) return; ed.focus();
    let r = st.rr && document.contains(st.rr.startContainer) ? st.rr : null;
    if (!r) { const c = caretCtx(); if (!c || c.ed !== ed) return; r = rangeBack(c.blk, c.r, c.q.length + 2); } if (!r) return;
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("insertText", false, " ");
    const s2 = getSelection(); const cr = s2.rangeCount ? s2.getRangeAt(0) : null; if (!cr) return;
    const lab = /\|([^\]]*)\]\]$/.exec(text); const chip = document.createElement("span"); chip.className = "afe-atom afe-tlink"; chip.contentEditable = "false"; chip.dataset.md = text; chip.textContent = lab ? lab[1] : text; const fm = /^\[\[file:([A-Za-z0-9_-]+)/.exec(text); if (fm) { chip.dataset.act = "nav"; chip.dataset.route = "file-" + fm[1]; chip.textContent = "📎 " + chip.textContent; }
    const at = cr.cloneRange(); at.setStart(cr.startContainer, Math.max(0, cr.startOffset - 1)); at.collapse(true); at.insertNode(chip);
    const st2 = window.AFE && AFE.state ? AFE.state(ed) : null; if (st2) AFE.commit(st2); else ed.dispatchEvent(new Event("input", { bubbles: true }));
  }
  /** Replace the typed [[… at the caret with the link text and leave the caret after it. */
  function insertLink(st, text) {
    const ed = st.ed; if (!ed.isConnected) return; ed.focus();
    let r = st.rr && document.contains(st.rr.startContainer) ? st.rr : null;
    if (!r) { const c = caretCtx(); if (!c || c.ed !== ed) return; r = rangeBack(c.blk, c.r, c.q.length + 2); } if (!r) return;
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.execCommand("insertText", false, text + " ");
    // make the chip at once and keep the caret after it
    const s2 = getSelection(); const cr = s2.rangeCount ? s2.getRangeAt(0) : null; const tn = cr && cr.startContainer;
    if (tn && tn.nodeType === 3 && /[ \u00a0]$/.test(tn.nodeValue.slice(0, cr.startOffset)) && tn.nodeValue.slice(0, cr.startOffset - 1).endsWith(text)) { // the space may be a no-break space
      const end = cr.startOffset - 1, start = end - text.length; const after = tn.splitText(end); tn.splitText(start); const linkNode = tn.nextSibling;
      const m = /^(!?)\[\[([^\]\n]+)\]\]$/.exec(text); const chip = chipEl(text, m[2], false, st.pid); linkNode.replaceWith(chip);
      if (/^[ \u00a0]/.test(after.nodeValue)) after.nodeValue = "\u200b" + after.nodeValue.slice(1); // no trailing space in the text: an invisible caret stop after the chip (dropped on save; w12n)
      const nr = document.createRange(); nr.setStart(after, Math.min(1, after.nodeValue.length)); nr.collapse(true); s2.removeAllRanges(); s2.addRange(nr);
      // "![[" before the inserted link: an embed. Alone in a top-level paragraph it becomes the live embed block at once.
      if (tn.nodeValue.endsWith("!")) {
        tn.deleteData(tn.nodeValue.length - 1, 1); const ec = chipEl("!" + text, m[2], true, st.pid); chip.replaceWith(ec);
        const para = ec.parentElement; const stE = window.AFE && AFE.state ? AFE.state(ed) : null;
        if (para && para.tagName === "P" && para.parentElement === ed && [...para.childNodes].every(n => n === ec || (n.nodeType === 3 && !n.nodeValue.replace(/[\s\u200b]/g, "")) || n.nodeName === "BR")) {
          const emb = embedEl(m[2], [st.pid + "#^"], 0, st.pid); para.replaceWith(emb);
          let nx = emb.nextElementSibling; if (!nx || nx.contentEditable === "false") { nx = document.createElement("p"); nx.dir = "auto"; nx.innerHTML = "<br>"; emb.after(nx); }
          const r3 = document.createRange(); r3.setStart(nx, 0); r3.collapse(true); s2.removeAllRanges(); s2.addRange(r3);
        }
        if (stE) AFE.commit(stE);
      }
    } else linkify(ed, { pid: st.pid, chain: [st.pid + "#^"], depth: 0, editor: true });
    try { const stC = window.AFE && AFE.state ? AFE.state(ed) : null; if (stC) AFE.commit(stC); } catch (e) { /* saved with the next edit */ }
    W.lastInsert = text;
  }
  /** The [[ picker's keys (document keydown, capture; the listener stays at start-up in js/notes/templates-and-daily-ui.js). @param {KeyboardEvent} e */
  W.pickKey = e => {
    if (!PK || e.isComposing) return; const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const n = PK.items.length; if (!n) return; let i = PK.i; for (let g = 0; g < n; g++) { i = (i + (k === "ArrowDown" ? 1 : -1) + n) % n; if (PK.items[i].kind !== "none") break; } PK.i = i; render(); return; }
    if (k === "Enter") { e.preventDefault(); e.stopImmediatePropagation(); pick(); return; }
    if (k === "Tab") {
      const it = PK.items[PK.i]; e.preventDefault(); e.stopImmediatePropagation(); if (!it || it.kind !== "page") return;
      const c = caretCtx(); if (!c) return; const r = rangeBack(c.blk, c.r, c.q.length); if (!r) return; const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      const t0 = titleOf(it.p).trim(); const byT = C.cleanT(t0) === t0 && pageIndex().byTitle.get(t0.toLowerCase()) === it.p;
      const base = zkOn() && isNote(it.p) ? `${it.p.zk.id} ${C.cleanT(t0)}` : byT ? t0 : "page:" + it.p.id;
      document.execCommand("insertText", false, base + "#"); return;
    }
    if (k === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
  };
  document.addEventListener("input", e => { if (PK && e.target && e.target.closest && e.target.closest("[contenteditable=true]") === PK.ed) setTimeout(refresh, 0); });
  document.addEventListener("selectionchange", () => { if (PK) setTimeout(() => { if (PK) refresh(); }, 0); });
  document.addEventListener("focusout", e => { if (PK && e.target === PK.ed) setTimeout(() => { if (PK && document.activeElement !== PK.ed) close(); }, 0); }, true);

  /** The Aliases row of a note: chips with remove and an add field. */
  function aliasHTML(p) {
    const al = Array.isArray(p.zk.aliases) ? p.zk.aliases : [];
    return `<div class="w11n-alias" data-w11n-alias="${esc(p.id)}"><span class="w11n-al-l">${esc(IT("aliases", "Aliases"))}</span>${al.map(a => `<span class="chip w11n-al-chip">${esc(a)}<button type="button" class="w11n-al-x" data-act="w11n-alias-del" data-v="${esc(p.id)}" data-a="${esc(a)}" aria-label="${esc(IT("aliasDel", "Remove the alias {alias}", { alias: a }))}" title="${esc(IT("aliasDel", "Remove the alias {alias}", { alias: a }))}">×</button></span>`).join("")}<input class="ctl sm w11n-al-in" data-w11n-alias-in="${esc(p.id)}" placeholder="${esc(IT("aliasPh", "Add an alias"))}" aria-label="${esc(IT("aliasAdd", "Add an alias, then press Enter"))}" maxlength="120"></div>`;
  }
  /** Add an alias to a note (cleaned, no repeats). @returns {boolean} */
  function addAlias(pid, raw) {
    const p = AFP.get(pid); if (!isNote(p) || !ZKo()) return false; const a = C.cleanT(raw).slice(0, 120); if (!a) return false;
    const al = Array.isArray(p.zk.aliases) ? p.zk.aliases.slice() : [];
    if (al.some(x => String(x).toLowerCase() === a.toLowerCase()) || a.toLowerCase() === titleOf(p).trim().toLowerCase()) { toast(IT("aliasHave", "“{alias}” is already a name of this note.", { alias: a })); return false; }
    const other = resolveBase(a); if (other && other !== p) toast(IT("aliasClash", "“{alias}” already names another note; links keep going there first.", { alias: a }));
    al.push(a); ZK.setZk(pid, { aliases: al }); PIXK = ""; return true;
  }
  /** Remove an alias from a note. @returns {boolean} */
  function delAlias(pid, a) { const p = AFP.get(pid); if (!isNote(p) || !ZKo()) return false; const al = (p.zk.aliases || []).filter(x => x !== a); ZK.setZk(pid, { aliases: al.length ? al : undefined }); PIXK = ""; return true; }
  W.addAlias = addAlias; W.delAlias = delAlias; W.aliasHTML = aliasHTML;
  ACT["w11n-alias-del"] = (el, e, c) => { delAlias(c.v, el.dataset.a); renderBody(); };
  /** Add the alias typed in a note's alias field and keep the field focused. */
  const aliasCommit = el => { const pid = el.dataset.w11nAliasIn; if (!el.value.trim()) return; if (addAlias(pid, el.value)) { el.value = ""; renderBody(); setTimeout(() => { const n = $q(`[data-w11n-alias-in="${CSS.escape(pid)}"]`); if (n) n.focus(); }, 30); } };
  document.addEventListener("keydown", e => { const el = e.target; if (!el || !el.dataset || !el.dataset.w11nAliasIn || e.key !== "Enter" || e.isComposing) return; e.preventDefault(); aliasCommit(el); });
  document.addEventListener("change", e => { const el = e.target; if (el && el.dataset && el.dataset.w11nAliasIn) aliasCommit(el); });

  addStyle(`
  .afe-atom.w11n-link{color:var(--accent);cursor:pointer;border-bottom:1px solid var(--accent-soft);white-space:normal}
  .afe-atom.w11n-unres{font:inherit;color:var(--muted);cursor:pointer;background:none;border:0;border-bottom:1px dotted var(--muted);font-style:italic;white-space:normal;padding:0 1px;opacity:.9}
  .afe-atom.w11n-unres::after{content:" +";font-style:normal;font-size:.85em}
  .afe-atom.w11n-unres:hover,.afe-atom.w11n-link:hover{background:var(--accent-soft)}
  .w11n-embed{margin:8px 0;border:1px solid var(--line);border-inline-start:3px solid var(--accent);border-radius:8px;background:var(--surface);max-width:100%;overflow-x:auto;user-select:text}
  .w11n-emb-h{display:flex;align-items:center;gap:8px;padding:4px 8px;border-bottom:1px solid var(--line);font-size:12px;color:var(--muted)}
  .w11n-emb-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11n-emb-b{padding:6px 12px;font-size:.96em}
  .w11n-emb-b>:first-child{margin-top:0} .w11n-emb-b>:last-child{margin-bottom:0}
  .w11n-emb-note{color:var(--muted);font-size:12.5px;font-style:italic;padding:4px 0}
  .w11n-emb-miss{padding:6px 10px}
  .w11n-flash{animation:w11nFlash 2s ease} @keyframes w11nFlash{0%,60%{background:var(--accent-soft);box-shadow:0 0 0 4px var(--accent-soft)}100%{background:transparent;box-shadow:none}}
  .w11n-lp{position:fixed;z-index:80;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);max-height:300px;overflow-y:auto;padding:4px;font:13px var(--f-body)}
  .w11n-lp-i{display:flex;align-items:center;gap:6px;width:100%;text-align:start;padding:6px 8px;border-radius:6px;background:none;border:0;color:inherit;font:inherit;cursor:pointer}
  .w11n-lp-i.on,.w11n-lp-i:hover:not([disabled]){background:var(--accent-soft)}
  .w11n-lp-i[disabled]{color:var(--muted);cursor:default}
  .w11n-lp-t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11n-lp-s{color:var(--muted);font-size:11.5px;font-family:var(--f-mono);white-space:nowrap;max-width:45%;overflow:hidden;text-overflow:ellipsis}
  .w11n-lp-hl{color:var(--muted);font-family:var(--f-mono);padding-inline-start:calc((var(--l,1) - 1) * 8px)}
  .w11n-lp-f{color:var(--muted);font-size:11px;padding:4px 8px 2px;border-top:1px solid var(--line);margin-top:2px}
  .w11n-alias{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:4px 0}
  .w11n-al-l{font-size:12px;color:var(--muted);margin-inline-end:4px}
  .w11n-al-chip{display:inline-flex;align-items:center;gap:2px}
  .w11n-al-x{background:none;border:0;color:var(--muted);cursor:pointer;font:inherit;padding:0 2px}
  .w11n-al-in{max-width:180px;min-width:0}
  @media (max-width:520px){.w11n-lp{max-height:240px}.w11n-al-in{max-width:140px}}
  `);
})();
