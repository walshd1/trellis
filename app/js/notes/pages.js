/* AppFlowy parity, package B (prefix afp): document pages and the page tree. Tests: test/appflowy-pages.smoke.js (AFP-xx ids
 * cited in docs/benchmarks/FULL-APPFLOWY.md). AppFlowy is AGPL-3.0: behaviour only, nothing copied.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, notes chapter, "Module notes kept out of start-up files". */
"use strict";
const AppflowyPages = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = LXP("afp.");
  const W = window.AFP = { saved: [], test: {}, editors: new Map(), moreItems: [], pageExtras: [], headExtras: [], importers: [] }; // headExtras: (record, coll "pages" | "tasks") => html under the title of a page or task page (js/objects/objects.js: type and properties) // importers: [{match(file) → bool | Promise<bool>, run(file, parentId) → {pages, projects}} | {prepZip(entries) → entries}] (docs-io.js) // moreItems: (page, btn) => html for the More dialog; pageExtras: page => html after the backlinks (js/docs-*.js)
  const $q = $; // core.js
  const $qa = $$;
  const DEF = "default";
  const newPid = () => "pg" + (typeof newId === "function" ? newId() : Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
  const lsGet = lsGetJSON; // core.js
  const lsSet = lsSetJSON; // core.js (null removes the key)
  Object.assign(ICONS, {
    afpage: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
    afpcover: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/>',
    afpwide: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
    afpout: '<path d="M5 6h14M8 12h11M11 18h8"/>',
  });

  /* ======================================================================
     1. DATA
     ====================================================================== */
  const w9p = () => (window.W9P && typeof W9P.flush === "function" ? W9P : null);
  const map = () => { if (w9p()) W9P.migrateIfNeeded(); return Store.all("pages"); }; // wave 9: every workspace's pages (js/core/store.js canonical map; S.pages is the open workspace's view)
  const ensureMap = map;
  const vals = () => Object.values(map()); // every workspace
  const get = id => (id && Object.prototype.hasOwnProperty.call(map(), id) ? map()[id] : null);
  const OW = () => (typeof OrgWs !== "undefined" && OrgWs && typeof OrgWs.active === "function" ? OrgWs : null);
  const multiWs = () => { const o = OW(); return !!(o && o.multi()); };
  const activeWs = () => { const o = OW(); return o ? o.active() : DEF; };
  const wsOf = p => { const w = (p && p.workspaceId) || DEF; const o = OW(); return w !== DEF && o && !o.list().some(x => x.id === w) ? DEF : w; };
  const visible = p => !multiWs() || wsOf(p) === activeWs();
  const searchAllWs = () => multiWs() && typeof lpGet === "function" && lpGet("oxSearchAllWs", false) === true;
  /** Live pages of the open workspace (or every workspace with {all: true}). */
  const pages = (o = {}) => vals().filter(p => p && p.id && !p.deletedAt && !p.otype && (o.all || visible(p))); // otype: a non-document object kept in the pages collection (collections, folders: docs-org.js)
  const titleOf = p => (p && String(p.title || "").trim()) || IT("untitled", "Untitled");
  const byOrder = (a, b) => (a.order ?? 1e15) - (b.order ?? 1e15) || (a.createdAt || 0) - (b.createdAt || 0);
  const parentOk = p => p.parentId && get(p.parentId) && !get(p.parentId).deletedAt;
  const children = (id, o) => pages(o).filter(p => (id ? p.parentId === id : !parentOk(p))).sort(byOrder);
  /** Every page under a page (children, their children, …). */
  const descendants = id => { const out = []; const walk = pid => vals().forEach(p => { if (p && p.parentId === pid && !out.includes(p)) { out.push(p); walk(p.id); } }); walk(id); return out; };
  /** A page's ancestors, outermost first (cycles stopped). */
  const ancestors = p => { const out = []; let c = p; const seen = new Set(); while (c && c.parentId && !seen.has(c.parentId)) { seen.add(c.parentId); c = get(c.parentId); if (c) out.unshift(c); } return out; };

  let saveTimer = null;
  /** Save the pages now (the pages store flush, or the settings for the old pages map) and schedule a render. */
  function persistNow() { clearTimeout(saveTimer); saveTimer = null; if (w9p()) { W9P.flush(); if (typeof scheduleRender === "function") scheduleRender(); } else if (typeof saveSettings === "function") saveSettings(); }
  const persistSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 400); };
  const touch = p => { p.updatedAt = Math.max(Date.now(), (p.updatedAt || 0) + 1); };
  /** Copy-on-write so the settings map always holds fresh objects (sync hashes compare JSON, so in place would also work). */
  /** Write a page now through the Store (js/notes/pages-store.js W9P.save: block stamps, Store.put), or place it and write it
   *  400 ms later (soon: typing); without W9P (test harnesses) the page is placed and the settings are saved. */
  function put(p, soon) { ensureMap(); touch(p); Store.place("pages", p); if (soon) { persistSoon(); if (typeof renderSide === "function") sideSoon(); } else { if (w9p()) W9P.save(p); persistNow(); } return p; }
  /** A page changed together with another one (a trashed child, a re-ordered sibling): written now through the Store. */
  const putAlso = k => { if (w9p()) W9P.save(k); };
  const sideSoon = (() => { let t = null; return () => { clearTimeout(t); t = setTimeout(() => { try { renderSide(); } catch (e) {} }, 250); }; })();

  /** Create a page (title, body, parent, icon, …) at the end of its siblings, stamped and saved. @returns {object} the page */
  function create(f = {}) {
    const parent = f.parentId ? get(f.parentId) : null;
    const sibs = children(parent ? parent.id : null);
    const p = { id: newPid(), title: String(f.title || "").slice(0, 300), body: String(f.body || ""), parentId: parent ? parent.id : null, order: f.order != null ? f.order : (sibs.length ? (sibs[sibs.length - 1].order || 0) + 1 : 1),
      icon: f.icon || "", cover: f.cover || null, full: S.settings.pageFull === true /* Settings → Editor: default width of new pages */, locked: false, favorite: false, createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null };
    const ws = parent ? wsOf(parent) : f.workspaceId || activeWs(); if (ws && ws !== DEF) p.workspaceId = ws;
    return put(p, !!f.soon);
  }
  function update(id, patch, soon) { const p = get(id); if (!p) return null; Object.assign(p, patch); return put(p, soon); }
  /** Move a page and its sub-pages to the Trash (the sub-pages remember they went with it). @returns {number} pages trashed */
  function trash(id) {
    const p = get(id); if (!p || p.deletedAt) return 0; const now = Date.now();
    const kids = descendants(id).filter(k => !k.deletedAt);
    kids.forEach(k => { k.deletedAt = now; k.trashedWith = id; touch(k); putAlso(k); });
    p.deletedAt = now; delete p.trashedWith; put(p);
    return 1 + kids.length;
  }
  /** Bring a page back from the Trash with the sub-pages trashed with it (under its parent, or at the top when that is gone). @returns {number} pages restored */
  function restore(id) {
    const p = get(id); if (!p || !p.deletedAt) return 0;
    vals().forEach(k => { if (k && k.trashedWith === id) { k.deletedAt = null; delete k.trashedWith; touch(k); putAlso(k); } });
    p.deletedAt = null; delete p.trashedWith;
    if (p.parentId && (!get(p.parentId) || get(p.parentId).deletedAt)) p.parentId = null; // its parent is gone: back to the top level
    put(p); return 1;
  }
  /** Delete a trashed page and its trashed sub-pages for good, leaving tombstones stamped past the merge's delete window so a sync cannot bring them back. @returns {number} pages removed */
  function purge(id) {
    const m = ensureMap(); const p = m[id]; if (!p) return 0; let n = 0;
    // every purge (wave 11; the "resurrect" bug): the tombstone is stamped past the merge's delete window, like core.js
    // purgeTask, so it beats every copy this device has seen (a server copy synced less than 30 s before the trash too)
    const ps = typeof purgeStamp === "function" ? purgeStamp : null;
    if (!p.deletedAt && ps) { try { const TS = typeof TrellisStorage !== "undefined" ? TrellisStorage : null; const tb = TS && TS.meta.get("tombstones", {}); if (TS) TS.meta.set("tombstones", Object.assign({}, tb, { [id]: Math.max((tb && tb[id]) || 0, ps(p)) })); } catch (e) { /* storage unavailable */ } }
    const gone = k => { if (w9p()) W9P.remove(k.id, ps ? ps(k) : now); else delete m[k.id]; }; const now = Date.now(); // js/core/store.js drops it (+ tombstone)
    vals().forEach(k => { if (k && (k.trashedWith === id || (k.parentId === id && k.deletedAt))) { gone(k); n++; } });
    vals().forEach(k => { if (k && k.parentId === id) { k.parentId = null; touch(k); putAlso(k); } });
    gone(p); persistNow(); return n + 1;
  }
  /** Move a page under another page (null = top level) at index; refuses cycles. */
  function move(id, parentId, index) {
    const p = get(id); if (!p) return false; parentId = parentId || null;
    if (parentId === id || (parentId && descendants(id).some(d => d.id === parentId))) return false;
    const par = parentId ? get(parentId) : null; if (parentId && !par) return false;
    const sibs = children(parentId).filter(s => s.id !== id); const at = Math.max(0, Math.min(sibs.length, index == null ? sibs.length : index));
    const moved = [];
    sibs.splice(at, 0, p); sibs.forEach((s, i) => { if (s.order !== i + 1 || s === p) { s.order = i + 1; if (s !== p) { touch(s); moved.push(s); } } });
    p.parentId = parentId; if (par) { const w = wsOf(par); if (w === DEF) delete p.workspaceId; else p.workspaceId = w; descendants(id).forEach(d => { if (w === DEF) delete d.workspaceId; else d.workspaceId = w; touch(d); moved.push(d); }); }
    moved.forEach(putAlso);
    put(p); return true;
  }
  /** Move a page and its sub-pages to another workspace. */
  function moveWs(id, ws) {
    const p = get(id); if (!p) return; const set = x => { if (!ws || ws === DEF) delete x.workspaceId; else x.workspaceId = ws; touch(x); };
    descendants(id).forEach(d => { set(d); putAlso(d); }); set(p); if (p.parentId && get(p.parentId) && wsOf(get(p.parentId)) !== (ws || DEF)) p.parentId = null; put(p);
  }
  /** Copy a page (title "… (copy)", body, icon, cover, properties) next to it, with copies of its sub-pages. @returns {object|null} the copy */
  function duplicate(id) {
    const p = get(id); if (!p) return null;
    const c = create({ title: IT("copyOf", "{title} (copy)", { title: titleOf(p) }), body: p.body, parentId: p.parentId, icon: p.icon, cover: p.cover ? Object.assign({}, p.cover) : null, order: (p.order || 0) + 0.5 });
    c.full = !!p.full;
    // the object's type, property values and local properties come along (a copy is the same kind of object)
    const clone = v => JSON.parse(JSON.stringify(v));
    ["typeId", "cf", "lprops", "desc", "showDesc", "tags", "layout", "featured"].forEach(k => { if (p[k] != null) c[k] = clone(p[k]); });
    put(c); return c;
  }
  /* Trash retention: pages deleted more than settings.trashDays ago are purged (like tasks). */
  if (typeof SWEEP_HOOKS !== "undefined") SWEEP_HOOKS.push(() => {
    const days = S.settings.trashDays || 90; const now = Date.now(); let n = 0;
    vals().forEach(p => { if (p && p.deletedAt && !p.trashedWith && now - p.deletedAt > days * 864e5) n += purge(p.id); });
    return n;
  });
  // Unsaved page edits are written when the page is hidden or closed (js/core/flush-pending-writes.js then flushes the storage backend).
  const flushPending = () => { if (saveTimer) { persistNow(); try { const st = typeof TrellisStorage !== "undefined" && TrellisStorage.current; if (st && st.flush) st.flush(); } catch (e) {} } };
  window.addEventListener("pagehide", flushPending, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushPending(); }, true);

  /* ======================================================================
     2. BODY TOKENS AND SEGMENTS
     ====================================================================== */
  const ID = "[A-Za-z0-9_-]+";
  const BLOCK_RE = new RegExp(`^\\s*\\[\\[(?:page:(${ID})(?:\\|([^\\]\\n]*))?|view:(project|filter):(${ID}):(${ID})|(toc))\\]\\]\\s*$`);
  const MENTION_RE = new RegExp(`\\[\\[page:(${ID})(?:\\|([^\\]\\n]*))?\\]\\]`, "g");
  const cleanLabel = s => String(s || "").replace(/[\]|\n]/g, "").trim();
  const pageToken = p => (S.settings.linkStyle === "title" ? `[[${cleanLabel(titleOf(p))}]]` : `[[page:${p.id}|${cleanLabel(titleOf(p))}]]`);
  /** Body → [{t: "text", md} | {t: "page", id, label} | {t: "view", ok, oid, vid} | {t: "toc"}]; text segments wrap every block. */
  function segments(body) {
    const out = []; let buf = []; let code = false;
    const flush = () => { out.push({ t: "text", md: buf.join("\n").replace(/^\n+|\n+$/g, "") }); buf = []; };
    String(body || "").replace(/\r\n?/g, "\n").split("\n").forEach(ln => {
      if (/^\s*```/.test(ln)) code = !code;
      const m = !code && BLOCK_RE.exec(ln);
      if (!m) { buf.push(ln); return; }
      flush();
      out.push(m[1] ? { t: "page", id: m[1], label: m[2] || "" } : m[3] ? { t: "view", ok: m[3], oid: m[4], vid: m[5] } : { t: "toc" });
    });
    flush(); return out;
  }
  /** A page's segment back as its Markdown token (page link, linked view, table of contents) or text. */
  const blockToken = s => (s.t === "page" ? `[[page:${s.id}${s.label ? "|" + cleanLabel(s.label) : ""}]]` : s.t === "view" ? `[[view:${s.ok}:${s.oid}:${s.vid}]]` : s.t === "toc" ? "[[toc]]" : s.md);
  const joinSegs = segs => segs.map(s => (s.t === "text" ? String(s.md || "").replace(/^\n+|\n+$/g, "") : blockToken(s))).filter(x => x && x.trim()).join("\n\n");
  /** The headings of a page's text segments (outside code fences) → [{level, text, slug}]. */
  const headingsOf = body => segments(body).filter(s => s.t === "text").flatMap(s => { let code = false; return s.md.split("\n").filter(l => { if (/^\s*```/.test(l)) code = !code; return !code; }).map(l => /^(#{1,6})(?:\s+(?!\s)|\s+(?=\s$))(.+)$/.exec(l)).filter(Boolean).map(m => ({ level: m[1].length, text: m[2].replace(/[*_`~]|\[\[page:[^|\]]*\|?|\]\]/g, "").trim() })); });
  /** A page body as plain text (mentions as their labels, views and markup removed) for excerpts and search. */
  const plain = md => String(md || "").replace(/<!--[\s\S]*?-->/g, "").replace(MENTION_RE, (m, id, l) => l || (get(id) ? titleOf(get(id)) : "")).replace(/\[\[(view:[^\]]+|toc)\]\]/g, "").replace(/[#>*_`~]|\[([^\]]*)\]\([^)]*\)/g, (m, t) => t || "");

  /* ======================================================================
     3. DOCUMENTS: a page, or a task opened as a full page (same editor and blocks)
     ====================================================================== */
  function docOf(key) {
    if (!key) return null;
    if (key.startsWith("t:")) {
      const t = S.tasks[key.slice(2)]; if (!t) return null;
      return { key, kind: "task", id: t.id, title: t.title || "", body: t.notes || "", locked: false, obj: t,
        setBody: md => { if (md === (t.notes || "")) return; t.notes = md; if (typeof saveTaskSoon === "function") saveTaskSoon(t); else saveTask(t); } };
    }
    const p = get(key); if (!p) return null;
    return { key, kind: "page", id: p.id, title: p.title || "", body: p.body || "", locked: !!p.locked || !!p.deletedAt, obj: p,
      setBody: md => { if (md === (p.body || "")) return; p.body = md; put(p, true); } };
  }
  const docSegs = {}; // key → current segments while the document is shown
  /** Write the Markdown of one text segment of a doc (page or task notes) back into its body, unless it is locked. */
  function setSeg(key, i, md) {
    const d = docOf(key); if (!d || d.locked) return;
    const segs = docSegs[key] || segments(d.body); if (!segs[i] || segs[i].t !== "text") return;
    segs[i].md = md; docSegs[key] = segs; d.setBody(joinSegs(segs));
  }
  /** Change a doc's segments with fn(segs), write the body back and re-render. */
  function setBlocks(key, fn) {
    const d = docOf(key); if (!d || d.locked) return; const segs = segments(d.body); fn(segs); d.setBody(joinSegs(segs)); delete docSegs[key];
    if (d.kind === "page") persistNow(); scheduleRender();
  }
  /** Append a block (or text) to a document's body. */
  function appendToDoc(key, text) { const d = docOf(key); if (!d) return; const b = String(d.body || "").replace(/\s+$/, ""); d.setBody((b ? b + "\n\n" : "") + text); delete docSegs[key]; if (d.kind === "page") persistNow(); scheduleRender(); }

  /* ---------- the editor ---------- */
  const hasAFE = () => typeof AFE === "object" && AFE && typeof AFE.mount === "function";
  const UXc = () => (window.UX && typeof UX.mdToHtml === "function" && typeof UX.htmlToMd === "function" ? UX : null);
  const purifyHTML = h => (window.DOMPurify && DOMPurify.sanitize ? DOMPurify.sanitize(h, { ALLOWED_TAGS: ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "s", "del", "code", "pre", "a", "ul", "ol", "li", "blockquote", "hr", "input", "span", "table", "thead", "tbody", "tr", "th", "td", "img"], ALLOWED_ATTR: ["href", "type", "checked", "class", "src", "alt", "data-att", "data-act", "data-route", "data-afp-tok", "contenteditable"] }) : window.TrellisSanitize ? TrellisSanitize.html(h, { data: { "data-att": /^[\w-]{1,80}$/, "data-act": /^[\w-]{1,60}$/, "data-route": /^[\w-]{1,120}$/, "data-afp-tok": /^[\w:-]{1,120}$/ } }) : h); // no DOMPurify: the allow-list sanitiser (js/security/sanitizer.js, wave 11)
  /** Markdown → fallback editor HTML: js/tasks/rich-text-editor.js's escape-based renderer; page mentions become non-editable links. */
  /** A page mention inside an editor: a non-editable chip that keeps its token (data-md for builder A's editor, data-afp-tok for the fallback). */
  function atomHTML(tok, id, l) { const p = get(id); return `<span class="afe-atom afp-mention${p && !p.deletedAt ? "" : " gone"}" contenteditable="false" data-md="${esc(tok)}" data-afp-tok="${esc(tok)}" data-act="nav" data-route="page-${esc(id)}">${esc(p ? titleOf(p) : l || IT("missing", "Missing page"))}</span>`; }
  /** Turn [[page:…]] text inside an editor into mention chips (skips code and existing chips). */
  function atomize(root) {
    if (!root) return 0; const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,[data-afp-tok],textarea")) continue; MENTION_RE.lastIndex = 0; if (MENTION_RE.test(nd.nodeValue)) nodes.push(nd); }
    nodes.forEach(t => { const tpl = document.createElement("template"); let last = 0, h = ""; const v = t.nodeValue; MENTION_RE.lastIndex = 0; let m; while ((m = MENTION_RE.exec(v))) { h += esc(v.slice(last, m.index)) + atomHTML(m[0], m[1], m[2]); last = m.index + m[0].length; } h += esc(v.slice(last)); tpl.innerHTML = h; t.replaceWith(tpl.content); });
    MENTION_RE.lastIndex = 0; return nodes.length;
  }
  W.atomize = atomize;
  function fbHTML(md) { return purifyHTML(UXc().mdToHtml(md || "")); }
  /** The fallback editor's DOM → Markdown (mention tokens restored first). */
  function fbMd(root) { const c = root.cloneNode(true); c.querySelectorAll("[data-afp-tok]").forEach(a => a.replaceWith(document.createTextNode(a.getAttribute("data-afp-tok")))); return UXc().htmlToMd(c); }
  const FB_BTNS = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["strike", "S", "Strikethrough"], ["h1", "H1", "Heading 1"], ["h2", "H2", "Heading 2"], ["h3", "H3", "Heading 3"], ["ul", "•", "Bulleted list"], ["ol", "1.", "Numbered list"], ["quote", "❝", "Quote"]];
  /** Mount the fallback editor where the block editor is missing: the rich-text editor of js/core with a small toolbar, or a plain Markdown textarea. */
  function fallbackMount(host, o) {
    if (!UXc()) { // plain Markdown textarea
      const ta = document.createElement("textarea"); ta.className = "ctl afp-ta"; ta.value = o.value || ""; ta.readOnly = !!o.readOnly; ta.rows = Math.max(4, String(o.value || "").split("\n").length + 1);
      ta.setAttribute("aria-label", IT("bodyAria", "Page text")); ta.addEventListener("input", () => o.onChange(ta.value)); host.appendChild(ta);
      return { kind: "textarea", getValue: () => ta.value, destroy: () => ta.remove(), el: ta };
    }
    const wrap = document.createElement("div"); wrap.className = "afp-fb";
    wrap.innerHTML = (o.readOnly ? "" : `<div class="afp-fb-bar" role="toolbar" aria-label="${esc(IT("fmt", "Formatting"))}">${FB_BTNS.map(([v, l, n]) => `<button type="button" class="afp-fb-b" data-afp-cmd="${v}" title="${esc(IT("fb." + v, n))}" aria-label="${esc(IT("fb." + v, n))}">${esc(l)}</button>`).join("")}</div>`)
      + `<div class="afp-rich md-notes" ${o.readOnly ? "" : 'contenteditable="true"'} role="textbox" aria-multiline="true" aria-label="${esc(IT("bodyAria", "Page text"))}" data-ph="${esc(o.placeholder || IT("bodyPh", "Write something, or type [[ to link a page"))}"></div>`;
    const ed = wrap.querySelector(".afp-rich"); ed.innerHTML = fbHTML(o.value || ""); atomize(ed);
    let last = o.value || "";
    const changed = () => { const md = fbMd(ed); if (md !== last) { last = md; o.onChange(md); } };
    ed.addEventListener("input", changed);
    ed.addEventListener("click", e => { const cb = e.target; if (cb && cb.tagName === "INPUT" && cb.type === "checkbox") setTimeout(changed, 0); });
    wrap.addEventListener("mousedown", e => { if (e.target.closest(".afp-fb-bar")) e.preventDefault(); });
    wrap.addEventListener("click", e => {
      const b = e.target.closest("[data-afp-cmd]"); if (!b) return; ed.focus(); const v = b.dataset.afpCmd;
      const blk = tag => document.execCommand("formatBlock", false, `<${tag}>`);
      if (v === "bold") document.execCommand("bold"); else if (v === "italic") document.execCommand("italic"); else if (v === "strike") document.execCommand("strikeThrough");
      else if (/^h[1-3]$/.test(v)) blk(v); else if (v === "ul") document.execCommand("insertUnorderedList"); else if (v === "ol") document.execCommand("insertOrderedList"); else if (v === "quote") blk("blockquote");
      changed();
    });
    host.appendChild(wrap);
    return { kind: "fallback", getValue: () => fbMd(ed), destroy: () => wrap.remove(), el: ed };
  }
  /** Mount an editor for a text segment: the block editor (AFE) when loaded, else the fallback; returns {getValue, setValue, destroy}. */
  function mountEditor(host, o) {
    if (hasAFE()) { try { const api = AFE.mount(host, { value: o.value, onChange: o.onChange, readOnly: !!o.readOnly, placeholder: o.placeholder, hold: o.hold }); if (api && typeof api.getValue === "function") { atomize(api.el || host); return Object.assign({ kind: "afe" }, api); } } catch (e) { console.error(e); } }
    return fallbackMount(host, o);
  }
  /* Editors survive body re-renders: each slot gets its previous host node back while the text is unchanged. */
  const norm = s => String(s || "").replace(/^\n+|\n+$/g, "");
  /** Mount an editor in every text slot of a doc on screen (reusing the ones already mounted for the same segment and lock state) and destroy the rest. */
  function mountSlots(key) {
    const d = docOf(key); const used = new Set();
    $qa(`#viewBody [data-afp-slot][data-afp-doc="${CSS.escape(key)}"]`).forEach(slot => {
      const i = +slot.dataset.afpSlot; const segs = docSegs[key] || []; const seg = segs[i]; if (!seg || seg.t !== "text") return;
      const ek = `${key}|${i}|${d && d.locked ? "ro" : "rw"}`; used.add(ek);
      let e = W.editors.get(ek);
      if (e && norm(e.value) !== norm(seg.md)) { try { e.api.destroy(); } catch (x) {} W.editors.delete(ek); e = null; }
      if (!e) {
        const host = document.createElement("div"); host.className = "afp-seg";
        e = { host, value: seg.md, api: null }; W.editors.set(ek, e);
        e.api = mountEditor(host, { hold: () => (docOf(key) || {}).obj, value: seg.md, readOnly: !!(d && d.locked), placeholder: i === 0 ? undefined : IT("segPh", "Write here"), onChange: md => { e.value = md; setSeg(key, i, md); } });
      }
      e.host.dataset.afpI = i; e.host.dataset.afpDoc = key; slot.replaceWith(e.host);
    });
    [...W.editors.keys()].forEach(k => { if (!used.has(k)) { const e = W.editors.get(k); try { e.api.destroy(); } catch (x) {} W.editors.delete(k); } });
    trackDoc(key, d);
  }
  /* An open document and synced changes (round-3 audit fix, FULL-PLANE bug 2; js/sync/edit-merge.js): the document's body is
     registered while its editors are shown, so a sync that merges another device's edit is taken in block by block (each
     text segment's editor patched in place, keeping the caret), and a save from an editor that still showed the old body
     writes only the blocks the user changed over the stored body. */
  W.tracks = new Map();
  /** Track the open doc for live merging of edits from other devices (js/sync EditMerge), closing the tracks of other docs. */
  function trackDoc(key, d) {
    [...W.tracks.keys()].forEach(k => { if (k !== key) { W.tracks.get(k).close(); W.tracks.delete(k); } });
    if (!d || d.locked || typeof EditMerge !== "object" || !EditMerge.track || W.tracks.has(key)) return;
    const coll = d.kind === "task" ? "tasks" : "pages", field = d.kind === "task" ? "notes" : "body";
    const mine = () => joinSegs(docSegs[key] || segments((docOf(key) || {}).body || ""));
    const h = EditMerge.track(coll, d.id, field, {
      value: d.body || "", get: mine,
      set: text => showBody(key, text),
      write: text => { const x = docOf(key); if (!x || x.locked) return; docSegs[key] = segments(text); x.setBody(joinSegs(docSegs[key])); },
      alive: () => [...W.editors.keys()].some(k => k.startsWith(key + "|") && W.editors.get(k).host.isConnected)
    });
    const close = h.close; h.close = () => { close(); if (W.tracks.get(key) === h) W.tracks.delete(key); };
    W.tracks.set(key, h);
  }
  /** Show a body in the open document: when its segments line up with the shown ones, each changed text segment's editor
      takes the new text block by block (the caret stays); otherwise the document is drawn again. */
  function showBody(key, text) {
    const old = docSegs[key]; const nw = segments(text);
    const same = old && old.length === nw.length && old.every((s, i) => s.t === nw[i].t && (s.t === "text" || blockToken(s) === blockToken(nw[i])));
    if (same) {
      const d = docOf(key); const rw = d && d.locked ? "ro" : "rw";
      const ok = nw.every((s, i) => { if (s.t !== "text" || norm(s.md) === norm(old[i].md)) return true; const e = W.editors.get(`${key}|${i}|${rw}`); if (!e || !e.api || !e.api.patch) return false; e.api.patch(s.md); atomize(e.api.el || e.host); e.value = s.md; return true; });
      if (ok) { docSegs[key] = nw; return; }
    }
    delete docSegs[key];
    renderBody();
  }

  /* ======================================================================
     4. RENDERING
     ====================================================================== */
  const COLORS = ["#E8D5C4", "#F2C4C4", "#C9DFC4", "#C4D7EA", "#DCCDEB", "#F3E3A8", "#B9D8D2", "#3E4B45"];
  const GRADS = ["linear-gradient(120deg,#f6d365,#fda085)", "linear-gradient(120deg,#84fab0,#8fd3f4)", "linear-gradient(120deg,#a18cd1,#fbc2eb)", "linear-gradient(120deg,#30cfd0,#330867)", "linear-gradient(120deg,#43e97b,#38f9d7)", "linear-gradient(120deg,#fa709a,#fee140)"];
  /** Whether a cover or icon image is allowed: a data: image or an Unsplash address. */
  const IMG_SAFE = u => /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || "")) || /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/.test(String(u || ""));
  /** A page cover's CSS background (colour, gradient or allowed image), or "". */
  function coverCSS(c) {
    if (!c) return "";
    if (c.kind === "color" && /^#[0-9a-fA-F]{3,8}$/.test(c.v)) return `background:${c.v}`;
    if (c.kind === "gradient" && GRADS.includes(c.v)) return `background:${c.v}`;
    if ((c.kind === "img" || c.kind === "url") && IMG_SAFE(c.v)) return `background-image:url(&quot;${esc(c.v)}&quot;);background-size:cover;background-position:center ${Math.max(0, Math.min(100, +c.y || 50))}%`;
    return "";
  }
  /** A page icon as HTML (emoji, or an allowed image for img:…). */
  function iconHTML(icon, cls = "") {
    const s = String(icon || "");
    if (s.startsWith("img:")) return IMG_SAFE(s.slice(4)) ? `<img class="afp-ico-img ${cls}" src="${esc(s.slice(4))}" alt="">` : "";
    return s ? `<span class="afp-ico-emo ${cls}">${esc(s)}</span>` : "";
  }
  const navIcon = p => iconHTML(p.icon) || ic("afpage");

  /** One non-text block of a page (page link card, linked view, table of contents) with its remove button. */
  function blockHTML(key, s, i, locked) {
    const del = locked ? "" : `<button type="button" class="icon-btn sm afp-bdel" data-act="afp-block-del" data-v="${i}" data-doc="${esc(key)}" aria-label="${esc(IT("blockDel", "Remove this block"))}" title="${esc(IT("blockDel", "Remove this block"))}">${ic("x")}</button>`;
    if (s.t === "page") {
      const p = get(s.id);
      if (!p) return `<div class="afp-card gone">${ic("afpage")}<span>${esc(s.label || IT("missing", "Missing page"))}</span><span class="muted afp-small">${esc(IT("pageGone", "This page no longer exists"))}</span>${del}</div>`;
      const n = children(p.id, { all: true }).length; const ex = plain(p.body).replace(/\s+/g, " ").trim().slice(0, 140);
      return `<div class="afp-card ${p.deletedAt ? "gone" : ""}"><button type="button" class="afp-card-main" data-act="nav" data-route="page-${esc(p.id)}">${navIcon(p)}<span class="afp-card-t"><b>${esc(titleOf(p))}</b>${ex ? `<span class="muted afp-small">${esc(ex)}</span>` : ""}</span>${n ? `<span class="chip">${esc(IT("subN", "{count, plural, one {# sub-page} other {# sub-pages}}", { count: n }))}</span>` : ""}${p.deletedAt ? `<span class="chip">${esc(IT("inTrash", "In the Trash"))}</span>` : ""}</button>${del}</div>`;
    }
    if (s.t === "toc") {
      const hs = headingsOf(docOf(key).body);
      return `<details class="afp-toc" open><summary>${ic("afpout")}${esc(IT("outline", "Outline"))}</summary>${hs.length ? `<ol>${hs.map((h, j) => `<li class="afp-toc-l${h.level}"><button type="button" class="afp-toc-go" data-act="afp-toc-go" data-v="${j}">${esc(h.text)}</button></li>`).join("")}</ol>` : `<p class="muted afp-small">${esc(IT("tocEmpty", "Add headings to the page to build its outline."))}</p>`}${del}</details>`;
    }
    if (s.t === "view") return embedHTML(key, s, i, del, locked);
    return "";
  }
  /** The project or saved filter a linked view shows, or null when it is gone. */
  const ownerOf = (ok, id) => (ok === "project" ? (S.projects[id] && !S.projects[id].deletedAt ? S.projects[id] : null) : (S.settings.filters || []).find(f => f.id === id) || null);
  /** The tasks of a linked view's owner (a project's tasks, or a saved filter's matches). */
  const ownerTasksOf = (ok, o) => {
    if (ok === "project") return all().filter(t => t.projectId === o.id);
    try { return all().filter(compileFilter(o.query || "").test); } catch (e) { return []; }
  };
  const viewLabel = v => (v.id === "cal" ? IT("calView", "Calendar") : v.title || v.name || v.kind);
  /** A linked view block: the project's or saved filter's tasks in the chosen view (list, board, table) with its tabs, or a notice when the owner is gone. */
  function embedHTML(key, s, i, del, locked) {
    const o = ownerOf(s.ok, s.oid);
    if (!o) return `<div class="afp-embed gone card"><div class="afp-embed-h">${ic(s.ok === "project" ? "folder" : "filter")}<span class="muted">${esc(IT("viewGone", "The project or filter of this linked view no longer exists."))}</span>${del}</div></div>`;
    const views = (o.views || []).slice(); const v = views.find(x => x.id === s.vid) || (s.vid === "cal" ? { id: "cal", kind: "cal" } : views[0]);
    const route = (s.ok === "project" ? "project-" : "filter-") + o.id;
    const sel = locked ? `<span class="chip">${esc(v ? viewLabel(v) : "")}</span>` : `<select class="ctl sm afp-embed-v" data-act-change="afp-embed-view" data-v="${i}" data-doc="${esc(key)}" aria-label="${esc(IT("layout", "Layout"))}">${views.concat([{ id: "cal", kind: "cal" }]).map(x => `<option value="${esc(x.id)}" ${v && x.id === v.id ? "selected" : ""}>${esc(viewLabel(x))}</option>`).join("")}</select>`;
    const tasks = ownerTasksOf(s.ok, o); let inner;
    if (!v) inner = `<p class="muted">${esc(IT("noViews", "No views yet."))}</p>`;
    else if (v.kind === "cal") inner = calHTML(tasks);
    else if (typeof window.projectViewHTML === "function") { try { inner = window.projectViewHTML(Object.assign({}, o, { kind: s.ok }), v, tasks); } catch (e) { inner = typeof listHTML === "function" ? listHTML(tasks.filter(isOpen)) : ""; } }
    else inner = typeof listHTML === "function" ? listHTML(tasks.filter(isOpen)) : "";
    return `<div class="afp-embed card" data-afp-embed="${esc(s.ok)}:${esc(o.id)}"><div class="afp-embed-h">${ic(s.ok === "project" ? "folder" : "filter")}<button type="button" class="afp-embed-name" data-act="nav" data-route="${esc(route)}" title="${esc(IT("openOwner", "Open"))}">${esc(o.name || "")}</button><span class="muted afp-small">${esc(IT("linkedView", "Linked view"))}</span><span class="sp"></span>${sel}${del}</div><div class="afp-embed-b">${inner}</div></div>`;
  }
  /** Month calendar of the tasks' due / planned dates (the "Calendar" layout of a linked view). */
  function calHTML(tasks) {
    const T = today(); const ym = S.ui.afpCal || T.slice(0, 7); const first = parseYmd(ym + "-01"); const ws = S.settings.weekStart ?? 1;
    const lead = (first.getDay() - ws + 7) % 7; const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const by = {}; tasks.forEach(t => { const d = t.due || t.planned; if (d && String(d).slice(0, 7) === ym) (by[String(d).slice(0, 10)] = by[String(d).slice(0, 10)] || []).push(t); });
    const wd = [...Array(7)].map((_, k) => new Date(2024, 0, 7 + ((k + ws) % 7)).toLocaleDateString(undefined, { weekday: "short" }));
    let cells = ""; for (let k = 0; k < lead; k++) cells += `<div class="afp-cal-d out"></div>`;
    for (let d = 1; d <= days; d++) { const k = ym + "-" + String(d).padStart(2, "0"); const ts = by[k] || []; cells += `<div class="afp-cal-d ${k === T ? "now" : ""}"><span class="afp-cal-n">${d}</span>${ts.slice(0, 3).map(t => `<button type="button" class="afp-cal-t ${isOpen(t) ? "" : "done"}" data-act="open" data-id="${esc(t.id)}">${esc(t.title)}</button>`).join("")}${ts.length > 3 ? `<span class="muted afp-small">+${ts.length - 3}</span>` : ""}</div>`; }
    return `<div class="afp-cal"><div class="afp-cal-h"><button type="button" class="icon-btn sm" data-act="afp-cal" data-v="-1" aria-label="${esc(IT("prevMonth", "Previous month"))}">‹</button><b>${esc(first.toLocaleDateString(undefined, { month: "long", year: "numeric" }))}</b><button type="button" class="icon-btn sm" data-act="afp-cal" data-v="1" aria-label="${esc(IT("nextMonth", "Next month"))}">›</button></div><div class="afp-cal-g">${wd.map(x => `<div class="afp-cal-w">${esc(x)}</div>`).join("")}${cells}</div></div>`;
  }
  ACT["afp-cal"] = (el, e, c) => { const cur = S.ui.afpCal || today().slice(0, 7); const d = parseYmd(cur + "-01"); d.setMonth(d.getMonth() + +c.v); S.ui.afpCal = ymd(d).slice(0, 7); renderBody(); };

  /** A doc's body as segments: editor slots for text, block HTML for the others. */
  function docBodyHTML(key) {
    const d = docOf(key); const segs = segments(d.body); docSegs[key] = segs;
    return `<div class="afp-body${hasAFE() ? " afp-afe" : ""}" data-afp-doc="${esc(key)}">${segs.map((s, i) => (s.t === "text" ? ((d.locked && !s.md.trim()) ? "" : `<div data-afp-slot="${i}" data-afp-doc="${esc(key)}"></div>`) : blockHTML(key, s, i, d.locked))).join("")}</div>`;
  }
  /** The pages that link to a page (#heading links count too), each with the line around the link. */
  function backlinks(id) {
    const re = new RegExp(`\\[\\[page:${String(id).replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}(?:\\||\\]\\]|#)`); // #heading links count too (wave 11)
    const ps = pages().filter(p => p.id !== id && re.test(p.body || "")).map(p => ({ route: "page-" + p.id, label: titleOf(p), icon: navIcon(p) }));
    const ts = all().filter(t => re.test(t.notes || "")).map(t => ({ route: "taskpage-" + t.id, label: t.title, icon: ic("done") }));
    return ps.concat(ts);
  }
  /** A page: breadcrumbs, cover, icon, title, properties, head extras (registered), tools, the body and the page extras (backlinks, sub-pages). */
  function pageHTML(p) {
    const key = p.id; const locked = !!p.locked || !!p.deletedAt; const cov = coverCSS(p.cover);
    const crumbs = ancestors(p).map(a => `<button type="button" class="afp-crumb" data-act="nav" data-route="page-${esc(a.id)}">${navIcon(a)}<span>${esc(titleOf(a))}</span></button>`).join(`<span class="muted">/</span>`);
    const tb = (act, icon, label, on, extra = "") => `<button type="button" class="btn sm ${on ? "on" : ""}" data-act="${act}" data-v="${esc(p.id)}" aria-pressed="${!!on}" ${extra}>${ic(icon)}<span>${esc(label)}</span></button>`;
    let h = p.deletedAt ? `<div class="banner afp-trash-banner">${ic("trash")}<span>${esc(IT("trashBanner", "This page is in the Trash."))}</span><button type="button" class="btn sm" data-act="afp-restore" data-v="${esc(p.id)}">${esc(IT("restore", "Restore"))}</button></div>` : "";
    h += `<article class="afp-doc ${p.full ? "afp-full" : ""} ${locked ? "afp-locked" : ""} ${hasAFE() ? "afp-afe-doc" : ""}" data-afp-page="${esc(p.id)}">`;
    if (cov) h += `<div class="afp-cover" style="${cov}" role="img" aria-label="${esc(IT("cover", "Cover"))}">${locked ? "" : `<span class="afp-cover-acts"><button type="button" class="btn sm" data-act="afp-cover" data-v="${esc(p.id)}">${esc(IT("changeCover", "Change cover"))}</button>${p.cover && (p.cover.kind === "img" || p.cover.kind === "url") ? `<button type="button" class="btn sm" data-act="afp-cover-pos" data-v="${esc(p.id)}">${esc(IT("reposition", "Reposition"))}</button>` : ""}</span>`}</div>`;
    if (p.cover && p.cover.credit && p.cover.kind === "url") h += `<p class="muted afp-small afp-credit">${IT("photoBy", "Photo by {name} on Unsplash", { name: `<a href="${esc(String(p.cover.credit.authorUrl || "https://unsplash.com"))}?utm_source=trellis&amp;utm_medium=referral" target="_blank" rel="noopener">${esc(p.cover.credit.author || "")}</a>` })}</p>`;
    h += `<div class="afp-head">${crumbs ? `<nav class="afp-crumbs" aria-label="${esc(IT("crumbs", "Parent pages"))}">${crumbs}</nav>` : ""}`;
    h += p.icon ? `<button type="button" class="afp-icon-big" data-act="afp-icon" data-v="${esc(p.id)}" ${locked ? "disabled" : ""} aria-label="${esc(IT("changeIcon", "Change icon"))}">${iconHTML(p.icon)}</button>` : "";
    if (!locked) h += `<div class="afp-addrow">${p.icon ? "" : `<button type="button" class="btn sm afp-ghost" data-act="afp-icon" data-v="${esc(p.id)}">${esc(IT("addIcon", "Add icon"))}</button>`}${cov ? "" : `<button type="button" class="btn sm afp-ghost" data-act="afp-cover" data-v="${esc(p.id)}">${ic("afpcover")}${esc(IT("addCover", "Add cover"))}</button>`}</div>`;
    h += `<textarea class="afp-title" rows="1" data-afp-title="${esc(p.id)}" placeholder="${esc(IT("untitled", "Untitled"))}" aria-label="${esc(IT("titleAria", "Page title"))}" ${locked ? "readonly" : ""} maxlength="300">${esc(p.title || "")}</textarea>`;
    h += `<div class="afp-tools" role="toolbar" aria-label="${esc(IT("pageTools", "Page tools"))}">`
      + tb("afp-fav", "star", IT("fav", "Favourite"), p.favorite)
      + tb("afp-full", "afpwide", IT("fullWidth", "Full width"), p.full)
      + (p.deletedAt ? "" : tb("afp-lock", "lock", p.locked ? IT("locked", "Locked") : IT("lock", "Lock page"), p.locked))
      + (locked ? "" : tb("afp-sub", "plus", IT("addSub", "Add a sub-page"), false) + tb("afp-view", "table", IT("insView", "Linked view"), false) + tb("afp-link", "link", IT("linkPage", "Link to page"), false) + tb("afp-toc", "afpout", IT("outline", "Outline"), false))
      + tb("afp-more", "dots", IT("more", "More"), false, `aria-haspopup="dialog"`) + `</div>`;
    W.headExtras.forEach(f => { try { h += f(p, "pages") || ""; } catch (e) { console.error(e); } });
    h += `</div>`;
    h += docBodyHTML(key);
    const kids = children(p.id);
    if (kids.length) h += `<section class="afp-kids"><h3>${esc(IT("subPages", "Sub-pages"))}</h3>${kids.map(k => `<button type="button" class="afp-kid" data-act="nav" data-route="page-${esc(k.id)}">${navIcon(k)}<span>${esc(titleOf(k))}</span></button>`).join("")}</section>`;
    const bl = backlinks(p.id);
    if (bl.length) h += `<section class="afp-back"><h3>${esc(IT("backlinks", "Linked from"))}</h3>${bl.map(b => `<button type="button" class="afp-kid" data-act="nav" data-route="${esc(b.route)}">${b.icon}<span>${esc(b.label)}</span></button>`).join("")}</section>`;
    W.pageExtras.forEach(f => { try { h += f(p) || ""; } catch (e) { console.error(e); } });
    return h + `</article>`;
  }
  /** A task opened as a page: status, project and dates chips, title, its notes as an editable doc, and the page extras. */
  function taskPageHTML(t) {
    const key = "t:" + t.id; const pj = S.projects[t.projectId];
    const chips = [STATUS && STATUS[t.status] ? `<span class="chip">${esc(STATUS[t.status])}</span>` : "", pj ? `<button type="button" class="chip" data-act="nav" data-route="project-${esc(pj.id)}">${ic("folder")}${esc(pj.name)}</button>` : "", t.due ? `<span class="chip">${ic("today")}${esc(fmtWhen(t.due))}</span>` : ""].join("");
    let h = `<article class="afp-doc afp-taskdoc" data-afp-task="${esc(t.id)}"><div class="afp-head"><div class="afp-tools" role="toolbar">`
      + `<button type="button" class="btn sm ${t.pageFav ? "on" : ""}" data-act="afp-tfav" data-id="${esc(t.id)}" aria-pressed="${!!t.pageFav}">${ic("star")}<span>${esc(IT("fav", "Favourite"))}</span></button>`
      + `<button type="button" class="btn sm" data-act="open" data-id="${esc(t.id)}">${ic("edit")}<span>${esc(IT("details", "Task details"))}</span></button><button type="button" class="btn sm" data-act="xo-open-task" data-id="${esc(t.id)}">${ic("archive")}<span>${esc(LX("xo.export", "Export…"))}</span></button></div>`
      + `<div class="afp-taskline"><button type="button" class="afp-check ${isOpen(t) ? "" : "on"}" data-act="toggle" data-id="${esc(t.id)}" aria-label="${esc(IT("doneAria", "Done"))}" aria-pressed="${!isOpen(t)}">${ic("done")}</button><textarea class="afp-title" rows="1" data-afp-ttitle="${esc(t.id)}" aria-label="${esc(IT("taskTitle", "Task name"))}" maxlength="500">${esc(t.title || "")}</textarea></div><div class="afp-chips">${chips}</div></div>`;
    W.headExtras.forEach(f => { try { h += f(t, "tasks") || ""; } catch (e) { console.error(e); } });
    h += docBodyHTML(key);
    return h + `</article>`;
  }

  /* ---------- routes ---------- */
  ROUTES.push(route => {
    let m = /^page-(.+)$/.exec(String(route || ""));
    if (m) { const p = get(m[1]); if (!p) return null; return { kind: "afp-page", pageId: p.id, title: titleOf(p), noHead: true, noQuickAdd: true, wide: !!p.full, headKey: p.id + ":" + (p.full ? "w" : "n") }; }
    m = /^taskpage-(.+)$/.exec(String(route || ""));
    if (m) { const t = S.tasks[m[1]]; if (!t || t.deletedAt) return null; return { kind: "afp-task", taskId: t.id, title: t.title, noHead: true, noQuickAdd: true, headKey: "t" + t.id }; }
    if (route === "pages") return { kind: "afp-index", title: IT("nav", "Pages"), noQuickAdd: true, get actions() { return `<button type="button" class="btn sm" data-act="afp-import">${ic("copy")}${esc(IT("import", "Import"))}</button><button type="button" class="btn sm primary" data-act="afp-new">${ic("plus")}${esc(IT("newPage", "New page"))}</button>`; } };
    return null;
  });
  /** Whether the block editor's editing part (js/notes/editor.js, Lazy group "editor" of js/notes/editor-core.js) is there; if
   *  not, it loads now and the view renders again (a page opened before the idle prefetch shows "Loading…" until then). */
  const edReady = () => { if (hasAFE()) return true; Lazy.use("editor", () => renderBody()); return false; };
  const edWait = () => `<p class="muted afp-wait" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  BODY["afp-page"] = m => { const p = get(m.pageId); return !p ? "" : edReady() ? pageHTML(p) : edWait(); }; bodyLayers("afp-page");
  BODY["afp-task"] = m => { const t = S.tasks[m.taskId]; return !t ? "" : edReady() ? taskPageHTML(t) : edWait(); };
  BODY["afp-index"] = () => {
    const rows = (id, depth) => children(id).map(p => `<div class="afp-ix" style="--depth:${depth}"><button type="button" class="afp-kid" data-act="nav" data-route="page-${esc(p.id)}">${navIcon(p)}<span>${esc(titleOf(p))}</span></button><span class="muted afp-small">${esc(typeof fmtAgo === "function" ? fmtAgo(p.updatedAt || p.createdAt) : "")}</span></div>` + rows(p.id, depth + 1)).join("");
    const h = rows(null, 0);
    return h ? `<div class="afp-index">${h}</div>` : (typeof emptyHTML === "function" ? emptyHTML("note", IT("noPages", "No pages yet"), IT("noPagesSub", "Pages hold notes, plans and documents. Nest them, link them and embed project views in them.")) : "");
  };
  /* Board cards in an embedded kanban drag between columns like on the project page (SortableJS when it loaded; otherwise
     js/projects/project-pages.js's document-level HTML5 drag and drop already finds the view through its [data-pv] root). */
  let sortables = [];
  /** Make the board columns of linked views draggable (Sortable), moving tasks between them. */
  function bindEmbeds() {
    sortables.forEach(x => { try { x.destroy(); } catch (e) {} }); sortables = [];
    if (!window.Sortable || typeof ProjectUI === "undefined" || !ProjectUI.kanbanMove) return;
    $qa("#viewBody .afp-embed [data-pv].pv-kanban:not(.ro)").forEach(root => {
      const kind = root.dataset.ok, oid = root.dataset.oid, vid = root.dataset.vid;
      $qa(".kb-body", root).forEach(el => sortables.push(window.Sortable.create(el, { group: "afp-kb-" + vid, animation: 150, draggable: ".kb-card",
        onStart: () => { S.dragging = true; }, onEnd: ev => { S.dragging = false; ProjectUI.kanbanMove(kind, oid, vid, ev.item.dataset.kbCard, ev.to.dataset.bucket, ev.newDraggableIndex ?? ev.newIndex); renderBody(); } })));
    });
  }
  AFTER.push(m => {
    if (!m) return;
    if (m.kind === "afp-page" || m.kind === "afp-task") { try { bindEmbeds(); } catch (e) {} }
    if (m.kind === "afp-page") mountSlots(m.pageId);
    else if (m.kind === "afp-task") mountSlots("t:" + m.taskId);
    else if (W.editors.size) mountSlots("__none__");
    rememberRecent();
  });
  /** Grow a title textarea to its content where CSS field-sizing is not supported. */
  const fitTitle = el => { if (!el || (window.CSS && CSS.supports && CSS.supports("field-sizing", "content"))) return; el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; };
  AFTER.push(() => { $qa("#viewBody textarea.afp-title").forEach(fitTitle); });
  // Live title edits
  document.addEventListener("input", e => {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.classList && el.classList.contains("afp-title")) { if (/\n/.test(el.value)) el.value = el.value.replace(/\n+/g, " "); fitTitle(el); }
    if (el.dataset.afpTitle) { const p = get(el.dataset.afpTitle); if (p && !p.locked) { p.title = el.value.slice(0, 300); put(p, true); const tt = $q("#topTitle"); if (tt) tt.textContent = titleOf(p); } }
    else if (el.dataset.afpTtitle) { const t = S.tasks[el.dataset.afpTtitle]; if (t) { t.title = el.value; if (typeof saveTaskSoon === "function") saveTaskSoon(t); } }
  });
  document.addEventListener("keydown", e => {
    const el = e.target; if (!el || !el.classList || !el.classList.contains("afp-title") || e.key !== "Enter") return;
    e.preventDefault(); const f = $q("#viewBody .afp-body [contenteditable=true], #viewBody .afp-body textarea"); if (f) f.focus(); else el.blur();
  });

  /* ======================================================================
     5. PAGE ACTIONS
     ====================================================================== */
  const go2 = route => { S.search = ""; go(route); };
  /** Create a page (under a parent, which opens in the sidebar) and open it with its title focused. */
  function newPage(parentId, title) {
    const p = create({ parentId: parentId || null, title: title || "" });
    if (parentId) { S.ui.expanded["pg-" + parentId] = true; }
    go2("page-" + p.id); setTimeout(() => { const t = $q(`[data-afp-title="${CSS.escape(p.id)}"]`); if (t) t.focus(); }, 60);
    return p;
  }
  ACT["afp-new"] = (el, e, c) => { if (e) e.stopPropagation(); newPage(c.v || null); };
  ACT["afp-sub"] = (el, e, c) => { const p = get(c.v); if (!p || p.locked) return; const k = create({ parentId: p.id }); appendToDoc(p.id, pageToken(k)); S.ui.expanded["pg-" + p.id] = true; go2("page-" + k.id); setTimeout(() => { const t = $q(`[data-afp-title="${CSS.escape(k.id)}"]`); if (t) t.focus(); }, 60); };
  ACT["afp-fav"] = (el, e, c) => { const p = get(c.v); if (p) { update(p.id, { favorite: !p.favorite }); } };
  ACT["afp-full"] = (el, e, c) => { const p = get(c.v); if (p) { update(p.id, { full: !p.full }); headKey = null; render(); } };
  ACT["afp-lock"] = (el, e, c) => { const p = get(c.v); if (p) { update(p.id, { locked: !p.locked }); toast(p.locked ? IT("lockedT", "Page locked. Unlock it to edit.") : IT("unlockedT", "Page unlocked.")); } };
  ACT["afp-toc"] = (el, e, c) => { const p = get(c.v); if (!p || p.locked) return; if (/\[\[toc\]\]/.test(p.body || "")) { toast(IT("tocHas", "This page already has an outline.")); return; } update(p.id, { body: "[[toc]]\n\n" + (p.body || "") }); delete docSegs[p.id]; };
  ACT["afp-toc-go"] = (el, e, c) => {
    const doc = el.closest(".afp-doc"); if (!doc) return;
    const hs = $qa(".afp-seg h1, .afp-seg h2, .afp-seg h3, .afp-seg h4, .afp-seg h5, .afp-seg h6", doc); const h = hs[+c.v]; if (h && h.scrollIntoView) { h.scrollIntoView({ behavior: "smooth", block: "start" }); h.classList.add("afp-flash"); setTimeout(() => h.classList.remove("afp-flash"), 1200); }
  };
  ACT["afp-block-del"] = (el, e, c) => { const key = el.dataset.doc; const i = +c.v; setBlocks(key, segs => { if (segs[i] && segs[i].t !== "text") segs.splice(i, 1); }); };
  ACT["afp-embed-view"] = (el) => { const key = el.dataset.doc; const i = +el.dataset.v; setBlocks(key, segs => { if (segs[i] && segs[i].t === "view") segs[i].vid = el.value; }); };
  ACT["afp-restore"] = (el, e, c) => { if (e) e.stopPropagation(); if (restore(c.v)) toast(IT("restored", "Restored the page.")); scheduleRender(); };
  ACT["afp-purge"] = (el, e, c) => { if (e) e.stopPropagation(); if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = IT("confirmDel", "Confirm delete"); setTimeout(() => { if (el.isConnected) delete el.dataset.confirm; }, 3500); return; } purge(c.v); toast(IT("purged", "Deleted the page permanently.")); scheduleRender(); };
  /** Move a page to the Trash with an Undo toast and leave it if it is open. */
  function trashPage(id) {
    const p = get(id); if (!p) return; const n = trash(id);
    if (typeof toast === "function") toast(IT("trashed", "{count, plural, one {Moved the page to the Trash} other {Moved # pages to the Trash}}", { count: n }), () => restore(id));
    if (String(S.route) === "page-" + id || descendants(id).some(d => String(S.route) === "page-" + d.id)) go2(p.parentId && get(p.parentId) && !get(p.parentId).deletedAt ? "page-" + p.parentId : "pages");
  }

  /* ---------- "More" dialog ---------- */
  ACT["afp-more"] = (el, e, c) => {
    const p = get(c.v); if (!p) return; const locked = !!p.locked || !!p.deletedAt;
    const b = (act, icon, label, cls = "") => `<button type="button" class="choice afp-mi ${cls}" data-act="${act}" data-v="${esc(p.id)}">${ic(icon)}<b>${esc(label)}</b></button>`;
    const wsSel = multiWs() ? `<label class="lbl">${esc(IT("moveWs", "Workspace"))}</label><select class="ctl" data-act-change="afp-move-ws" data-v="${esc(p.id)}">${[{ id: DEF, name: OrgWs.name(DEF) }].concat(OrgWs.list().filter(w => w.id !== DEF)).map(w => `<option value="${esc(w.id)}" ${wsOf(p) === w.id ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select>` : "";
    openModal(`<h2>${esc(titleOf(p))}</h2><div class="stack afp-menu">`
      + (locked ? "" : b("afp-turn", "afpage", IT("turnInto", "Turn a block into a sub-page")) + b("afp-move", "folder", IT("moveTo", "Move to…")) + b("afp-icon", "spark", IT("changeIcon", "Change icon")) + b("afp-cover", "afpcover", IT("changeCover", "Change cover")))
      + b("afp-exp-md", "copy", IT("expMd", "Export as Markdown")) + (children(p.id).length ? b("afp-exp-zip", "copy", IT("expZip", "Export with sub-pages (.zip)")) : "") + b("afp-print", "list", IT("print", "Print or save as PDF")) + b("xo-open-page", "archive", LX("xo.export", "Export…"))
      + b("afp-dup", "copy", IT("duplicate", "Duplicate")) + b("afp-import", "copy", IT("importHere", "Import Markdown or Notion here"))
      + W.moreItems.map(f => { try { return f(p, b) || ""; } catch (e) { console.error(e); return ""; } }).join("")
      + (p.deletedAt ? "" : b("afp-trash", "trash", IT("toTrash", "Move to Trash"), "danger"))
      + `${wsSel}</div><p class="muted afp-small">${esc(IT("edited", "Edited {ago}", { ago: typeof fmtAgo === "function" ? fmtAgo(p.updatedAt || p.createdAt) : "" }))} · ${esc(IT("words", "{count, plural, one {# word} other {# words}}", { count: (plain(p.body).match(/\S+/g) || []).length }))}</p><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  };
  actLayers("afp-more");
  ACT["afp-trash"] = (el, e, c) => { closeModal(); trashPage(c.v); };
  ACT["afp-dup"] = (el, e, c) => { closeModal(); const d = duplicate(c.v); if (d) go2("page-" + d.id); };
  ACT["afp-move-ws"] = el => { moveWs(el.dataset.v, el.value); closeModal(); toast(IT("movedWs", "Moved the page to {name}.", { name: OrgWs.name(el.value) })); if (el.value !== activeWs()) go2("pages"); };
  ACT["afp-move"] = (el, e, c) => {
    const p = get(c.v); if (!p) return; const bad = new Set([p.id].concat(descendants(p.id).map(d => d.id)));
    const opts = (id, depth) => children(id).filter(x => !bad.has(x.id)).map(x => `<button type="button" class="choice" data-act="afp-move-to" data-v="${esc(p.id)}" data-to="${esc(x.id)}" style="padding-left:${10 + depth * 16}px">${navIcon(x)}<b>${esc(titleOf(x))}</b></button>` + opts(x.id, depth + 1)).join("");
    openModal(`<h2>${esc(IT("moveTo", "Move to…"))}</h2><div class="stack afp-menu"><button type="button" class="choice" data-act="afp-move-to" data-v="${esc(p.id)}" data-to="">${ic("afpage")}<b>${esc(IT("topLevel", "Top level"))}</b></button>${opts(null, 0)}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  ACT["afp-move-to"] = el => { const ok = move(el.dataset.v, el.dataset.to || null); closeModal(); if (!ok) toast(IT("moveBad", "A page can't go inside itself.")); };

  /* ---------- turn a block into a sub-page ---------- */
  function textBlocks(body) {
    const out = []; segments(body).forEach((s, si) => { if (s.t !== "text") return; let code = false, cur = []; const push = () => { if (cur.length && cur.join("").trim()) out.push({ si, md: cur.join("\n") }); cur = []; };
      s.md.split("\n").forEach(l => { if (/^\s*```/.test(l)) code = !code; if (!code && !l.trim()) push(); else cur.push(l); }); push(); });
    return out;
  }
  ACT["afp-turn"] = (el, e, c) => {
    const p = get(c.v); if (!p || p.locked) return; const bl = textBlocks(p.body);
    openModal(`<h2>${esc(IT("turnInto", "Turn a block into a sub-page"))}</h2><p class="sub">${esc(IT("turnSub", "The block becomes a new sub-page and a link to it takes its place. Its first line becomes the title."))}</p><div class="stack afp-menu">${bl.length ? bl.map((b, i) => `<button type="button" class="choice afp-turn-b" data-act="afp-turn-do" data-v="${esc(p.id)}" data-i="${i}"><span>${esc(plain(b.md).replace(/\s+/g, " ").trim().slice(0, 120))}</span></button>`).join("") : `<p class="muted">${esc(IT("turnNone", "This page has no text blocks yet."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  /** Turn a text block of a page into a sub-page (its first line the title, the rest the body), leaving a link to it. */
  function turnIntoSubpage(pageId, idx) {
    const p = get(pageId); if (!p) return null; const bl = textBlocks(p.body)[idx]; if (!bl) return null;
    const lines = bl.md.split("\n"); const first = lines[0].replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, "").trim();
    const k = create({ parentId: p.id, title: plain(first).trim().slice(0, 300), body: lines.slice(1).map(l => l.replace(/^ {2}/, "")).join("\n").trim() });
    const segs = segments(p.body); const s = segs[bl.si]; s.md = s.md.replace(bl.md, pageToken(k));
    p.body = joinSegs(segments(joinSegs(segs))); delete docSegs[p.id]; put(p); S.ui.expanded["pg-" + p.id] = true;
    return k;
  }
  ACT["afp-turn-do"] = el => { const k = turnIntoSubpage(el.dataset.v, +el.dataset.i); closeModal(); if (k) toast(IT("turned", "Made the sub-page {title}.", { title: titleOf(k) })); scheduleRender(); };

  /* ---------- link to a page (card block, inline mention via [[) ---------- */
  function pagePicker(o) {
    S.ui.afpPick = o;
    openModal(`<h2>${esc(o.title || IT("linkPage", "Link to page"))}</h2><input class="ctl" id="afp-pq" placeholder="${esc(IT("pickPh", "Search pages"))}" aria-label="${esc(IT("pickPh", "Search pages"))}" autocomplete="off"><div id="afp-pres" class="stack afp-menu" style="margin-top:10px"></div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const draw = () => { const q = ($q("#afp-pq").value || "").toLowerCase().trim(); const ps = pages().filter(p => p.id !== o.exclude && titleOf(p).toLowerCase().includes(q)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 12);
      $q("#afp-pres").innerHTML = ps.map(p => `<button type="button" class="choice" data-act="afp-pick" data-v="${esc(p.id)}">${navIcon(p)}<b>${esc(titleOf(p))}</b>${p.parentId && get(p.parentId) ? `<span>${esc(titleOf(get(p.parentId)))}</span>` : ""}</button>`).join("") + (q ? `<button type="button" class="choice" data-act="afp-pick-new">${ic("plus")}<b>${esc(IT("newNamed", "New page “{title}”", { title: $q("#afp-pq").value.trim() }))}</b></button>` : ""); };
    $q("#afp-pq").addEventListener("input", draw); draw();
  }
  ACT["afp-pick"] = el => { const o = S.ui.afpPick; closeModal(); if (o && o.done) o.done(get(el.dataset.v)); };
  ACT["afp-pick-new"] = () => { const o = S.ui.afpPick; const t = ($q("#afp-pq") || {}).value || ""; closeModal(); if (!o) return; const p = create({ title: t.trim(), parentId: o.parentForNew || null }); if (o.done) o.done(p); };
  ACT["afp-link"] = (el, e, c) => { const p = get(c.v); if (!p) return; pagePicker({ exclude: p.id, parentForNew: p.id, done: t => { if (t) appendToDoc(p.id, pageToken(t)); } }); };
  /* Typing [[ in a page (any editor) opens the picker and inserts an inline mention at the caret. */
  let mentionRange = null;
  document.addEventListener("input", e => {
    const host = e.target && e.target.closest && e.target.closest(".afp-body .afp-seg"); if (!host || e.data !== "[") return;
    if (window.W11N && typeof W11N.onBracket === "function" && W11N.onBracket(e)) return; // wave 11: inline [[ autocomplete (js/notes/wikilinks.js)
    const ta = e.target.tagName === "TEXTAREA" ? e.target : null;
    if (ta) { if (ta.value.slice(0, ta.selectionStart).endsWith("[[")) openMention({ ta }); return; }
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return; const n = sel.anchorNode;
    if (!n || n.nodeType !== 3 || !n.nodeValue.slice(0, sel.anchorOffset).endsWith("[[")) return;
    mentionRange = sel.getRangeAt(0).cloneRange(); openMention({ node: n, off: sel.anchorOffset });
  });
  /** @ in a page: pick a page (or create one) and insert a mention of it. */
  function openMention(at) {
    const docEl = (at.ta || at.node.parentElement).closest(".afp-doc"); const pid = docEl && docEl.dataset.afpPage;
    pagePicker({ exclude: pid, parentForNew: pid || null, title: IT("mention", "Mention a page"), done: p => {
      if (!p) return; const tok = pageToken(p);
      if (at.ta) { const ta = at.ta; const i = ta.selectionStart; const v = ta.value; const s = v.slice(0, i).replace(/\[\[$/, ""); ta.value = s + tok + v.slice(i); ta.focus(); ta.setSelectionRange(s.length + tok.length, s.length + tok.length); ta.dispatchEvent(new Event("input", { bubbles: true })); return; }
      const ed = at.node.parentElement && at.node.parentElement.closest("[contenteditable=true]"); if (!ed) return; ed.focus();
      const r = document.createRange(); try { r.setStart(at.node, Math.max(0, at.off - 2)); r.setEnd(at.node, at.off); } catch (x) { if (mentionRange) r.setStart(mentionRange.startContainer, mentionRange.startOffset); }
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); document.execCommand("insertText", false, tok + " ");
      if (atomize(ed)) { const chips = $qa(`.afp-mention[data-route="page-${CSS.escape(p.id)}"]`, ed); const chip = chips[chips.length - 1]; const after = chip && chip.nextSibling; if (after) { const rr = document.createRange(); rr.setStart(after, after.nodeType === 3 ? Math.min(1, after.nodeValue.length) : 0); rr.collapse(true); sel.removeAllRanges(); sel.addRange(rr); } }
      ed.dispatchEvent(new Event("input", { bubbles: true }));
    } });
  }

  /* ---------- builder A's slash menu: Sub-page, Link to page, Linked view, Outline (inserted below the current text block) ---------- */
  function insertBlockAfter(key, i, block) {
    const d = docOf(key); if (!d || d.locked) return; const segs = docSegs[key] || segments(d.body);
    const at = Math.max(0, Math.min(segs.length, (i == null ? segs.length - 1 : i) + 1)); segs.splice(at, 0, block, { t: "text", md: "" });
    d.setBody(joinSegs(segs)); delete docSegs[key]; if (d.kind === "page") persistNow();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); renderBody();
  }
  /** The doc key and segment index of the page segment an editor belongs to, or null outside a page. */
  const slashCtx = st => { const host = st && st.ed && st.ed.closest && st.ed.closest(".afp-seg[data-afp-doc]"); return host ? { key: host.dataset.afpDoc, i: +host.dataset.afpI } : null; };
  const notHere = () => toast(IT("onlyPages", "This block works in pages. Open or create a page first."));
  /** Register the page slash items with the block editor once (sub-page, link to page, linked view, table of contents, …). */
  function regSlash() {
    if (!window.AFE || typeof AFE.registerSlash !== "function" || W.slashDone) return; W.slashDone = true;
    AFE.registerSlash({ id: "afp-subpage", label: () => IT("slashSub", "Sub-page"), keywords: "page document subpage child", icon: "📄", run: st => { const c = slashCtx(st); const d = c && docOf(c.key); if (!d || d.kind !== "page" || d.locked) return notHere(); const k = create({ parentId: d.id }); insertBlockAfter(c.key, c.i, { t: "page", id: k.id, label: "" }); S.ui.expanded["pg-" + d.id] = true; go2("page-" + k.id); setTimeout(() => { const t = $q(`[data-afp-title="${CSS.escape(k.id)}"]`); if (t) t.focus(); }, 60); } });
    AFE.registerSlash({ id: "afp-linkpage", label: () => IT("linkPage", "Link to page"), keywords: "page link mention card", icon: "🔗", run: st => { const c = slashCtx(st); if (!c) return notHere(); const d = docOf(c.key); pagePicker({ exclude: d && d.id, parentForNew: d && d.kind === "page" ? d.id : null, done: p => { if (p) insertBlockAfter(c.key, c.i, { t: "page", id: p.id, label: titleOf(p) }); } }); } });
    AFE.registerSlash({ id: "afp-view", label: () => IT("insView", "Linked view"), keywords: "database grid board calendar table kanban view project filter", icon: "▦", run: st => { const c = slashCtx(st); if (!c) return notHere(); S.ui.afpInsAt = c; ACT["afp-view"](document.createElement("button"), null, { v: c.key }); } });
    AFE.registerSlash({ id: "afp-toc", label: () => IT("outline", "Outline"), keywords: "toc table of contents outline headings", icon: "☰", run: st => { const c = slashCtx(st); if (!c) return notHere(); insertBlockAfter(c.key, c.i, { t: "toc" }); } });
  }
  regSlash(); document.addEventListener("DOMContentLoaded", regSlash);

  /* ---------- linked views ---------- */
  ACT["afp-view"] = (el, e, c) => {
    const key = c.v; if (e) S.ui.afpInsAt = null; const d = docOf(key) || docOf(el.dataset.doc); if (!d) return;
    const projs = activeProjects().sort((a, b) => a.name.localeCompare(b.name)); const fs = S.settings.filters || [];
    openModal(`<h2>${esc(IT("insView", "Linked view"))}</h2><p class="sub">${esc(IT("viewSub", "Show a project or saved filter inside this page. It stays live: changes there show here."))}</p>
      <button type="button" class="choice" data-act="afp-view-new" data-v="${esc(d.key)}">${ic("plus")}<b>${esc(IT("viewNew", "New project for this page"))}</b><span>${esc(IT("viewNewSub", "Creates a project named after the page and shows it here"))}</span></button>
      <input class="ctl" id="afp-vq" placeholder="${esc(IT("viewPh", "Search projects and filters"))}" aria-label="${esc(IT("viewPh", "Search projects and filters"))}" style="margin-top:8px">
      <div class="stack afp-menu" id="afp-vres" style="margin-top:8px">${projs.map(p => `<button type="button" class="choice" data-act="afp-view-own" data-doc="${esc(d.key)}" data-ok="project" data-v="${esc(p.id)}" data-name="${esc(p.name.toLowerCase())}">${ic("folder")}<b>${esc(p.name)}</b><span>${esc(IT("project", "Project"))}</span></button>`).join("")}${fs.map(f => `<button type="button" class="choice" data-act="afp-view-own" data-doc="${esc(d.key)}" data-ok="filter" data-v="${esc(f.id)}" data-name="${esc(String(f.name || "").toLowerCase())}">${ic("filter")}<b>${esc(f.name)}</b><span>${esc(IT("filter", "Saved filter"))}</span></button>`).join("")}</div>
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const q = $q("#afp-vq"); q.addEventListener("input", () => { const v = q.value.toLowerCase().trim(); $qa("#afp-vres [data-name]").forEach(b => { b.hidden = !!v && !b.dataset.name.includes(v); }); });
  };
  /** A linked view owner's views (the defaults made and saved when it has none). */
  const ensureOwnerViews = (ok, o) => { if (!Array.isArray(o.views) || !o.views.length) { o.views = defaultViews(); o.viewId = o.views[0].id; ok === "project" ? saveProject(o) : saveSettings(); } return o.views; };
  ACT["afp-view-own"] = el => {
    const ok = el.dataset.ok, o = ownerOf(ok, el.dataset.v); if (!o) return; const views = ensureOwnerViews(ok, o);
    openModal(`<h2>${esc(o.name)}</h2><p class="sub">${esc(IT("pickLayout", "Pick the layout to show in the page."))}</p><div class="choice-grid">${views.concat([{ id: "cal", kind: "cal" }]).map(v => `<button type="button" class="choice" data-act="afp-view-add" data-doc="${esc(el.dataset.doc)}" data-ok="${esc(ok)}" data-o="${esc(o.id)}" data-v="${esc(v.id)}">${ic({ list: "list", kanban: "kanban", table: "table", gantt: "gantt", cal: "cal" }[v.kind] || "list")}<b>${esc(viewLabel(v))}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  ACT["afp-view-add"] = el => {
    closeModal(); const at = S.ui.afpInsAt; S.ui.afpInsAt = null;
    if (at && at.key === el.dataset.doc) insertBlockAfter(at.key, at.i, { t: "view", ok: el.dataset.ok, oid: el.dataset.o, vid: el.dataset.v });
    else appendToDoc(el.dataset.doc, `[[view:${el.dataset.ok}:${el.dataset.o}:${el.dataset.v}]]`);
  };
  ACT["afp-view-new"] = (el, e, c) => {
    const d = docOf(c.v); if (!d) return; closeModal();
    const pj = createProject({ name: d.title.trim() || IT("untitled", "Untitled") }); const views = ensureOwnerViews("project", pj); const v = views.find(x => x.kind === "table") || views[0];
    appendToDoc(d.key, `[[view:project:${pj.id}:${v.id}]]`); toast(IT("viewMade", "Made the project {name} and linked it here.", { name: pj.name }));
  };

  /* ---------- icons ---------- */
  const EMOJI = "📄 📝 📌 📎 📚 📖 🗂️ 🗒️ 📅 ✅ ⭐ 💡 🎯 🚀 🔥 🌱 🌿 🌍 🏠 🏡 🛠️ 🔧 💼 💰 📈 📊 🧪 🎨 🎵 🎬 📷 ✈️ 🧭 🍳 🍎 ☕ 🏃 🧘 ❤️ 😀 🤝 🧠 🔒 🗝️ ⚙️ 🐛 🧩 🏷️ 📣 🗓️".split(" ");
  ACT["afp-icon"] = (el, e, c) => {
    const p = get(c.v); if (!p || p.locked) return;
    openModal(`<h2>${esc(IT("pageIcon", "Page icon"))}</h2><div class="afp-emoji" role="listbox" aria-label="${esc(IT("emoji", "Emoji"))}">${EMOJI.map(x => `<button type="button" class="afp-emo" data-act="afp-icon-set" data-v="${esc(p.id)}" data-i="${esc(x)}" aria-label="${esc(x)}">${esc(x)}</button>`).join("")}</div>
      <form class="hstack" data-form="afp-icon-own" style="margin-top:10px"><input type="hidden" name="id" value="${esc(p.id)}"><input class="ctl" name="emo" maxlength="16" placeholder="${esc(IT("anyEmoji", "Any emoji"))}" aria-label="${esc(IT("anyEmoji", "Any emoji"))}"><button class="btn sm">${esc(IT("use", "Use"))}</button></form>
      <label class="btn sm" style="margin-top:10px">${esc(IT("uploadIcon", "Upload an image or SVG"))}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml" hidden data-act-change="afp-icon-file" data-v="${esc(p.id)}"></label>
      <div class="row-btns">${p.icon ? `<button type="button" class="btn" data-act="afp-icon-set" data-v="${esc(p.id)}" data-i="">${esc(IT("remove", "Remove"))}</button>` : ""}<button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  };
  ACT["afp-icon-set"] = el => { update(el.dataset.v, { icon: el.dataset.i || "" }); closeModal(); };
  ACT["form:afp-icon-own"] = f => { const v = f.emo.value.trim(); if (!v) return; update(f.id.value, { icon: [...v].slice(0, 4).join("") }); closeModal(); };
  /** Resize an image file to a data URL (canvas; SVG is rasterised so no script can ride along). */
  function shrink(file, max, type, quality) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => { try { const s = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max)); const w = Math.max(1, Math.round((img.naturalWidth || max) * s)), h = Math.max(1, Math.round((img.naturalHeight || max) * s)); const cv = document.createElement("canvas"); cv.width = w; cv.height = h; cv.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url); res(cv.toDataURL(type, quality)); } catch (e) { rej(e); } };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bad image")); }; img.src = url;
    });
  }
  W.shrink = shrink;
  ACT["afp-icon-file"] = async el => { const f = el.files && el.files[0]; const id = el.dataset.v; if (!f) return; try { const d = await shrink(f, 96, "image/png"); update(id, { icon: "img:" + d }); closeModal(); } catch (e) { toast(IT("imgBad", "That image couldn't be read.")); } };

  /* ---------- covers ---------- */
  ACT["afp-cover"] = (el, e, c) => {
    const p = get(c.v); if (!p || p.locked) return;
    S.ui.uxThemeRoute = "afpcover-" + p.id; // js/settings/list-backgrounds.js renders its Unsplash search into .ux-theme-modal for this "route"
    openModal(`<div class="ux-theme-modal afp-cover-modal"><h2>${esc(IT("cover", "Cover"))}</h2><div class="lbl">${esc(IT("colors", "Colours"))}</div><div class="afp-sw">${COLORS.map(x => `<button type="button" class="afp-swb" style="background:${x}" data-act="afp-cover-set" data-v="${esc(p.id)}" data-k="color" data-c="${esc(x)}" aria-label="${esc(x)}"></button>`).join("")}</div>
      <div class="lbl">${esc(IT("gradients", "Gradients"))}</div><div class="afp-sw">${GRADS.map((x, i) => `<button type="button" class="afp-swb" style="background:${x}" data-act="afp-cover-set" data-v="${esc(p.id)}" data-k="gradient" data-c="${i}" aria-label="${esc(IT("gradientN", "Gradient {n}", { n: i + 1 }))}"></button>`).join("")}</div>
      <div class="lbl">${esc(IT("image", "Image"))}</div><label class="btn sm">${esc(IT("upload", "Upload an image"))}<input type="file" accept="image/*" hidden data-act-change="afp-cover-file" data-v="${esc(p.id)}"></label>
      <div class="ux-dimrow"></div>
      <div class="row-btns">${p.cover ? `<button type="button" class="btn" data-act="afp-cover-set" data-v="${esc(p.id)}" data-k="">${esc(IT("remove", "Remove"))}</button>` : ""}<button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
    if (window.W7D && typeof W7D.reUns === "function") { try { W7D.reUns(); } catch (x) {} }
  };
  ACT["afp-cover-set"] = el => { const k = el.dataset.k; const v = k === "gradient" ? GRADS[+el.dataset.c] : el.dataset.c; update(el.dataset.v, { cover: k ? { kind: k, v, y: 50 } : null }); closeModal(); };
  ACT["afp-cover-file"] = async el => { const f = el.files && el.files[0]; const id = el.dataset.v; if (!f) return; try { const d = await shrink(f, 1400, "image/jpeg", 0.72); update(id, { cover: { kind: "img", v: d, y: 50 } }); closeModal(); } catch (e) { toast(IT("imgBad", "That image couldn't be read.")); } };
  ACT["afp-cover-pos"] = (el, e, c) => {
    const p = get(c.v); if (!p || !p.cover) return;
    openModal(`<h2>${esc(IT("reposition", "Reposition"))}</h2><div class="afp-cover afp-cover-prev" id="afp-cprev" style="${coverCSS(p.cover)}"></div><label class="lbl" for="afp-cy">${esc(IT("vpos", "Vertical position"))}</label><input type="range" id="afp-cy" min="0" max="100" value="${esc(String(p.cover.y ?? 50))}" data-v="${esc(p.id)}" style="width:100%"><div class="row-btns"><button class="btn primary" data-act="afp-cover-pos-ok" data-v="${esc(p.id)}">${esc(IT("save", "Save"))}</button><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const r = $q("#afp-cy"); r.addEventListener("input", () => { const pv = $q("#afp-cprev"); if (pv) pv.style.backgroundPosition = `center ${r.value}%`; });
  };
  ACT["afp-cover-pos-ok"] = (el, e, c) => { const p = get(c.v); const r = $q("#afp-cy"); if (p && p.cover && r) update(p.id, { cover: Object.assign({}, p.cover, { y: +r.value }) }); closeModal(); };
  // Unsplash (wave-7 helper): its "use" button carries our pseudo route; we keep the photo URL + credit on the page.
  let unsOn = false; // Layers "act:w7d-uns-use" (js/settings/list-backgrounds.js), added once the entry exists
  /** Layer the Unsplash picker's "use" action so a pick for a page cover (route afpcover-…) sets the cover instead. */
  const wrapUns = () => {
    if (!ACT["w7d-uns-use"] || unsOn) return; unsOn = true;
    Layers.add("act:w7d-uns-use", (args, inner) => {
      const el = args[0]; const route = el && el.dataset && el.dataset.route || "";
      if (!route.startsWith("afpcover-")) return inner(args);
      const id = route.slice(9); const ph = ((window.W7D && W7D.uns && W7D.uns.results) || []).find(x => x.id === el.dataset.v); if (!ph || !IMG_SAFE(ph.url)) return;
      update(id, { cover: { kind: "url", v: ph.url, y: 50, credit: { author: ph.author, authorUrl: /^https:\/\/unsplash\.com\//.test(ph.authorUrl || "") ? ph.authorUrl : "https://unsplash.com", id: ph.id } } });
      try { const key = ((TrellisStorage.meta.get("w7dUnsplash", {}) || {}).key); if (ph.dl && key && /^https:\/\/api\.unsplash\.com\//.test(ph.dl)) Promise.resolve(((window.W7D && W7D.test && W7D.test.fetch) || fetch)(ph.dl, { headers: { Authorization: "Client-ID " + key, "Accept-Version": "v1" } })).catch(() => {}); else if (ph.dl && !key && window.W9P && W9P.unsplashPing) W9P.unsplashPing(ph.dl); } catch (x) {} // wave 9: through the sync server's Unsplash proxy
      closeModal();
    });
  };
  wrapUns(); document.addEventListener("DOMContentLoaded", wrapUns);

  /* ======================================================================
     6. SIDEBAR: Pages tree (drag to nest / reorder), favourites, Recent
     ====================================================================== */
  function treeHTML(id, depth, ix) {
    if (!ix) { // wave 11: one pass over the pages, not children() / descendants() per node (O(n²): 25 s with 5,000 notes)
      const by = new Map(); pages().forEach(p => { const k = parentOk(p) ? p.parentId : null; if (!by.has(k)) by.set(k, []); by.get(k).push(p); });
      by.forEach(l => l.sort(byOrder));
      const up = new Set(); const m = /^page-(.+)$/.exec(String(S.route || "")); const cur = m ? get(m[1]) : null; if (cur) ancestors(cur).forEach(a => up.add(a.id));
      ix = { kids: k => by.get(k) || [], up };
    }
    const item = p => {
      const kids = ix.kids(p.id); const open = S.ui.expanded["pg-" + p.id] === true || (S.ui.expanded["pg-" + p.id] === undefined && ix.up.has(p.id) && !(p.zk && p.zk.box && kids.length > 150)); // w12n: a big slip box stays folded (thousands of rows in the sidebar made every edit re-lay out the page)
      return `<div class="afp-pnav" style="--depth:${depth}" draggable="true" data-afp-drag="${esc(p.id)}">${kids.length ? `<button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="pg-${esc(p.id)}" data-default="closed" aria-expanded="${open}" aria-label="${esc(IT("showSub", "Show sub-pages"))}">${ic("arrowr")}</button>` : `<span class="twisty"></span>`}<button class="nav ${S.route === "page-" + p.id ? "on" : ""}" data-act="nav" data-route="page-${esc(p.id)}" ${S.route === "page-" + p.id ? 'aria-current="page"' : ""}><span class="afp-nic">${navIcon(p)}</span><span class="t">${esc(titleOf(p))}</span></button><button type="button" class="afp-nadd" data-act="afp-new" data-v="${esc(p.id)}" aria-label="${esc(IT("addSubOf", "Add a sub-page to {title}", { title: titleOf(p) }))}" title="${esc(IT("addSub", "Add a sub-page"))}">${ic("plus")}</button></div>`
        + (open ? treeHTML(p.id, depth + 1, ix) : "");
    };
    const list = ix.kids(id); // thousands of slip-box notes under one page: the rest come in as they scroll near (js/core/render-perf.js)
    return typeof W11P !== "undefined" && W11P.win ? W11P.win(list, item, { kind: "nav", depth, keep: p => ix.up.has(p.id) || S.route === "page-" + p.id }) : list.map(item).join("");
  }
  const RKEY = "afp-recent-v1";
  const recentList = () => { const v = lsGet(RKEY, []); return Array.isArray(v) ? v : []; };
  let lastRoute = null;
  /** Remember the page, task page, project or filter just opened in the recent list. */
  function rememberRecent() {
    const r = String(S.route || ""); if (r === lastRoute || S.search) return; lastRoute = r;
    if (!/^(page-|taskpage-|project-|filter-)/.test(r)) return;
    lsSet(RKEY, [r].concat(recentList().filter(x => x !== r)).slice(0, 12)); sideSoon();
  }
  /** A recent route as {label, icon}, or null when it is gone or hidden. */
  function routeItem(r) {
    let m;
    if ((m = /^page-(.+)$/.exec(r))) { const p = get(m[1]); return p && !p.deletedAt && visible(p) ? { label: titleOf(p), icon: navIcon(p) } : null; }
    if ((m = /^taskpage-(.+)$/.exec(r))) { const t = S.tasks[m[1]]; return t && !t.deletedAt ? { label: t.title, icon: ic("done") } : null; }
    if ((m = /^project-(.+)$/.exec(r))) { const p = Object.prototype.propertyIsEnumerable.call(S.projects, m[1]) ? S.projects[m[1]] : null; return p && !p.deletedAt && p.status !== "archived" && !p.sideHidden ? { label: p.name, icon: p.icon ? iconHTML(p.icon) : ic("folder") } : null; } // wave 9: archived and hidden projects stay out of Recent (TickTick #15, SP-A15)
    if ((m = /^filter-(.+)$/.exec(r))) { const f = (S.settings.filters || []).find(x => x.id === m[1]); return f ? { label: f.name, icon: f.icon ? iconHTML(f.icon) : ic("filter") } : null; }
    return null;
  }
  /* Shortcut rows (Recent, Favourites) carry data-v, not data-route, so `.nav[data-route=…]` keeps finding the one main entry. */
  const navRow = (route, label, icon) => `<button class="nav afp-short ${S.route === route ? "on" : ""}" data-act="afp-go" data-v="${esc(route)}"><span class="afp-nic">${icon}</span><span class="t">${esc(label)}</span></button>`;
  ACT["afp-go"] = (el, e, c) => { closeModal(); go2(c.v); };
  /** The sidebar's Pages group: favourites, recent, the page tree and the Trash entry. */
  function sideHTML() {
    const favP = pages().filter(p => p.favorite).sort(byOrder), favT = all().filter(t => t.pageFav);
    let inner = "";
    if (favP.length || favT.length) inner += `<div class="area-name">${ic("star", "i mini")} ${esc(IT("favs", "Favourites"))}</div>` + favP.map(p => navRow("page-" + p.id, titleOf(p), navIcon(p))).join("") + favT.map(t => navRow("taskpage-" + t.id, t.title, ic("done"))).join("") + `<div class="area-name">${esc(IT("allPages", "All pages"))}</div>`;
    const tree = treeHTML(null, 0);
    inner += tree || `<div class="area-name afp-none">${esc(IT("noPages", "No pages yet"))}</div>`;
    const tools = `<button data-act="afp-import" aria-label="${esc(IT("import", "Import"))}" title="${esc(IT("importT", "Import Markdown or a Notion export"))}">${ic("copy")}</button><button data-act="afp-new" aria-label="${esc(IT("newPage", "New page"))}" title="${esc(IT("newPage", "New page"))}">${ic("plus")}</button>`;
    const rec = recentList().map(r => [r, routeItem(r)]).filter(x => x[1]).slice(0, 6);
    const recH = rec.length && typeof navGroupHTML === "function" ? navGroupHTML("afp-recent", IT("recent", "Recent"), rec.map(([r, x]) => navRow(r, x.label, x.icon)).join("")) : "";
    return recH + (typeof navGroupHTML === "function" ? navGroupHTML("afp-pages", IT("nav", "Pages"), inner, tools) : "");
  }
  SIDE_AFTER.push(side => {
    $qa('[data-nav-group="afp-pages"], [data-nav-group="afp-recent"]', side).forEach(x => x.remove());
    const anchor = side.querySelector('[data-nav-group="projects"]') || side.querySelector('[data-nav-group="lists"]');
    const h = sideHTML(); if (anchor) anchor.insertAdjacentHTML("afterend", h); else side.insertAdjacentHTML("beforeend", h);
  });
  // Drag pages in the sidebar: top / bottom third of a row = before / after it; the middle = inside it.
  let dragId = null;
  document.addEventListener("dragstart", e => { const el = e.target && e.target.closest && e.target.closest("[data-afp-drag]"); if (!el) return; dragId = el.dataset.afpDrag; try { e.dataTransfer.setData("text/plain", "afp:" + dragId); e.dataTransfer.effectAllowed = "move"; } catch (x) {} e.stopPropagation(); }, true);
  /** Where a drag is over a page in the tree: before, inside or after it. */
  const zoneOf = (el, e) => { const r = el.getBoundingClientRect(); const y = (e.clientY - r.top) / Math.max(1, r.height); return y < 0.3 ? "before" : y > 0.7 ? "after" : "inside"; };
  document.addEventListener("dragover", e => { if (!dragId) return; const el = e.target && e.target.closest && e.target.closest("[data-afp-drag]"); if (!el || el.dataset.afpDrag === dragId) return; e.preventDefault(); e.stopPropagation(); $qa(".afp-drop-before,.afp-drop-after,.afp-drop-inside").forEach(x => x.classList.remove("afp-drop-before", "afp-drop-after", "afp-drop-inside")); el.classList.add("afp-drop-" + zoneOf(el, e)); }, true);
  document.addEventListener("drop", e => {
    if (!dragId) return; const el = e.target && e.target.closest && e.target.closest("[data-afp-drag]"); const id = dragId; dragId = null;
    $qa(".afp-drop-before,.afp-drop-after,.afp-drop-inside").forEach(x => x.classList.remove("afp-drop-before", "afp-drop-after", "afp-drop-inside"));
    if (!el || el.dataset.afpDrag === id) return; e.preventDefault(); e.stopPropagation();
    W.dropOn(id, el.dataset.afpDrag, zoneOf(el, e));
  }, true);
  /* a long page tree: while a page is dragged near the top or bottom edge of the sidebar, the sidebar scrolls, so a page
     below the fold can be reached (FULL-APPFLOWY gap 9) */
  const scroller = el => { for (let x = el; x && x !== document.body; x = x.parentElement) { const oy = getComputedStyle(x).overflowY; if ((oy === "auto" || oy === "scroll") && x.scrollHeight > x.clientHeight + 2) return x; } return null; };
  document.addEventListener("dragover", e => {
    if (!dragId) return; const side = document.getElementById("side"); const t = e.target && e.target.closest ? e.target.closest("#side") : null; if (!side || !t) return;
    const sc = scroller(e.target.nodeType === 1 ? e.target : e.target.parentElement) || document.scrollingElement || document.documentElement;
    const r = sc === document.scrollingElement || sc === document.documentElement ? { top: 0, bottom: window.innerHeight, height: window.innerHeight } : sc.getBoundingClientRect(); const edge = Math.min(48, r.height / 4);
    if (e.clientY < r.top + edge) sc.scrollTop -= 12; else if (e.clientY > r.bottom - edge) sc.scrollTop += 12;
  }, true);
  document.addEventListener("dragend", () => { dragId = null; $qa(".afp-drop-before,.afp-drop-after,.afp-drop-inside").forEach(x => x.classList.remove("afp-drop-before", "afp-drop-after", "afp-drop-inside")); }, true);
  W.dropOn = (id, targetId, zone) => {
    const t = get(targetId); if (!t) return false;
    if (zone === "inside") { const ok = move(id, t.id, null); if (ok) S.ui.expanded["pg-" + t.id] = true; else toast(IT("moveBad", "A page can't go inside itself.")); return ok; }
    const par = parentOk(t) ? t.parentId : null; const sibs = children(par).filter(s => s.id !== id); const i = sibs.findIndex(s => s.id === t.id);
    const ok = move(id, par, zone === "before" ? i : i + 1); if (!ok) toast(IT("moveBad", "A page can't go inside itself.")); return ok;
  };

  /* ======================================================================
     7. TASKS AS FULL PAGES, PAGE LINKS IN TASK NOTES
     ====================================================================== */
  if (typeof DRAWER_SECTIONS !== "undefined") DRAWER_SECTIONS.push(t => (t && !t.deletedAt ? `<div class="afp-dsec"><button type="button" class="btn sm" data-act="afp-task-page" data-id="${esc(t.id)}">${ic("afpage")}${esc(IT("asPage", "Open as full page"))}</button></div>` : ""));
  ACT["afp-task-page"] = (el, e, c) => { if (typeof closeDrawer === "function") closeDrawer(); go2("taskpage-" + c.id); };
  ACT["afp-tfav"] = (el, e, c) => { const t = S.tasks[c.id]; if (!t) return; t.pageFav = !t.pageFav; if (!t.pageFav) delete t.pageFav; saveTask(t); };
  // Notes previews: [[page:id|Title]] becomes an in-app link (struck through when the page is gone).
  // Each call's placeholders carry that call's own number: a callout, toggle or column body is rendered by a nested
  // notesMarkdownHTML call (js/notes/editor.js previewWrap), which runs this layer again on text still holding the outer
  // call's placeholders; it must leave those alone, not swap them for its own (empty) token list.
  let mdCall = 0;
  MD_LAYERS.push((src, inner) => {
    const c = mdCall = (mdCall + 1) % 1e9;
    const toks = []; const s = String(src || "").replace(MENTION_RE, (m, id, l) => { toks.push({ id, l }); return `AFPLINK${c}N${toks.length - 1}X`; });
    if (!toks.length) return inner(s);
    let h = inner(s);
    h = h.replace(new RegExp(`AFPLINK${c}N(\\d+)X`, "g"), (m, i) => { const t = toks[+i]; if (!t) return ""; const p = get(t.id); const label = esc(p ? titleOf(p) : t.l || IT("missing", "Missing page")); return p && !p.deletedAt ? `<a href="#" class="md-link afp-mention" data-act="nav" data-route="page-${esc(t.id)}">${label}</a>` : `<span class="md-link gone afp-mention gone">${label}</span>`; });
    return h;
  });
  // "Link a task" in the task drawer also lists pages.
  Hooks.on("linkpicker:open", () => {
    const q = document.getElementById("lp-q"), res = document.getElementById("lp-res"); if (!q || !res) return;
    const add = () => { $qa(".afp-lp", res).forEach(x => x.remove()); const v = q.value.toLowerCase(); res.insertAdjacentHTML("beforeend", pages().filter(p => titleOf(p).toLowerCase().includes(v)).slice(0, 5).map(p => `<button class="choice afp-lp" data-act="lp-pick" data-k="page" data-v="${esc(p.id)}"><b>${esc(titleOf(p))}</b><span>${esc(IT("page", "Page"))}</span></button>`).join("")); };
    q.addEventListener("input", () => setTimeout(add, 0)); add();
  });
  if (ACT["lp-pick"]) Layers.add("act:lp-pick", (args, inner) => { const el = args[0]; if (!el || el.dataset.k !== "page") return inner(args); const t = S.tasks[S.openId]; const p = get(el.dataset.v); if (!t || !p) { closeModal(); return; } const n = t.notes || ""; t.notes = n.replace(/\[\[$/, "") + (n.endsWith("[[") || !n ? "" : " ") + pageToken(p); saveTask(t); closeModal(); if (typeof renderDrawer === "function") renderDrawer(); });

  /* ======================================================================
     8. SEARCH, COMMAND PALETTE, TRASH
     ====================================================================== */
  function pageHits(q, o = {}) {
    const ws = String(q || "").toLowerCase().split(/\s+/).filter(w => w && !/[:<>=]/.test(w)); if (!ws.length) return [];
    return pages({ all: o.all }).map(p => { const t = titleOf(p).toLowerCase(), b = plain(p.body).toLowerCase(); return { p, ok: ws.every(w => t.includes(w) || b.includes(w)), s: ws.filter(w => t.includes(w)).length }; }).filter(x => x.ok).sort((a, b) => b.s - a.s || (b.p.updatedAt || 0) - (a.p.updatedAt || 0)).map(x => x.p);
  }
  W.search = pageHits;
  /** A search excerpt of a page around the first matched word. */
  const snippet = (p, q) => { const b = plain(p.body).replace(/\s+/g, " "); const w = String(q || "").toLowerCase().split(/\s+/).find(x => x && b.toLowerCase().includes(x)); if (!w) return b.slice(0, 100); const i = b.toLowerCase().indexOf(w); return (i > 40 ? "…" : "") + b.slice(Math.max(0, i - 40), i + 80); };
  Layers.add("body:search", (a, inner) => {
    const html = inner(a);
    try {
      const hits = pageHits(S.search, { all: searchAllWs() }).slice(0, 20); if (!hits.length) return html;
      const g = `<div class="group afp-search"><div class="group-h">${esc(IT("nav", "Pages"))}<span class="n">${hits.length}</span></div><div class="list">${hits.map(p => `<div class="row afp-srow" data-act="afp-open-hit" data-v="${esc(p.id)}" role="button" tabindex="0"><span class="afp-nic">${navIcon(p)}</span><div class="row-main"><div class="row-title">${esc(titleOf(p))}</div><div class="row-meta"><span>${esc(snippet(p, S.search))}</span>${multiWs() && wsOf(p) !== activeWs() ? `<span class="ox-ws-chip">${ic("folder")}${esc(OrgWs.name(wsOf(p)))}</span>` : ""}</div></div></div>`).join("")}</div></div>`;
      return g + html;
    } catch (e) { return html; }
  });
  ACT["afp-open-hit"] = (el, e, c) => { const p = get(c.v); if (!p) return; if (multiWs() && wsOf(p) !== activeWs()) OrgWs.switchTo(wsOf(p)); closeModal(); go2("page-" + p.id); };
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "pl-pal-q") return; const q = e.target.value;
    setTimeout(() => {
      const box = document.getElementById("pl-pal-list"); if (!box) return; $qa(".afp-pal", box).forEach(x => x.remove());
      const hits = pageHits(q, { all: searchAllWs() }).slice(0, 6); if (!hits.length) return;
      if (box.querySelector(".pad")) box.innerHTML = "";
      box.insertAdjacentHTML("beforeend", `<div class="pl-pal-g afp-pal">${esc(IT("nav", "Pages"))}</div>` + hits.map(p => `<button class="pl-pal-item afp-pal" role="option" data-act="afp-open-hit" data-v="${esc(p.id)}"><span>${esc(titleOf(p))}</span><span class="muted">${esc(IT("page", "Page"))}</span></button>`).join(""));
    }, 0);
  });
  if (BODY.trash) Layers.add("body:trash", (args, inner) => {
    const tab = S.ui.trashTab || "tasks"; const tp = vals().filter(p => p && p.deletedAt && !p.trashedWith && visible(p)).sort((a, b) => b.deletedAt - a.deletedAt);
    if (tab !== "pages") {
      const html = inner(args);
      return html.replace(/(<div class="tabbar trash-bar">(?:<button[^>]*>[^<]*<\/button>)+)/, `$1<button class="" data-act="trash-tab" data-v="pages">${esc(IT("trashPages", "Pages ({n})", { n: tp.length }))}</button>`);
    }
    S.ui.trashTab = "tasks"; let html; try { html = inner(args); } finally { S.ui.trashTab = "pages"; }
    const tpl = document.createElement("template"); tpl.innerHTML = html; const bar = tpl.content.querySelector(".trash-bar"); if (!bar) return html;
    $qa("button", bar).forEach(b => { if (b.dataset.act === "trash-tab") b.className = ""; else if (b.dataset.act === "trash-selall") b.remove(); });
    const sp = bar.querySelector("span"); const btn = `<button class="on" data-act="trash-tab" data-v="pages">${esc(IT("trashPages", "Pages ({n})", { n: tp.length }))}</button>`; if (sp) sp.insertAdjacentHTML("beforebegin", btn); else bar.insertAdjacentHTML("beforeend", btn);
    const keep = [bar, tpl.content.querySelector("p.muted")].filter(Boolean); [...tpl.content.childNodes].forEach(n => { if (!keep.includes(n)) n.remove(); });
    const left = d => { const n = Engine.trashDaysLeft(d, new Date(), S.settings); return IT("daysLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }); };
    const list = tp.length ? `<div class="list afp-trash">${tp.map(p => `<div class="row is-done"><span class="afp-nic">${navIcon(p)}</span><div class="row-main"><div class="row-title" style="text-decoration:none">${esc(titleOf(p))}</div><div class="row-meta"><span>${esc(typeof fmtAgo === "function" ? fmtAgo(p.deletedAt) : "")}</span><span class="days-left">${esc(left(p.deletedAt))}</span>${descendants(p.id).filter(d => d.trashedWith === p.id).length ? `<span>${esc(IT("subN", "{count, plural, one {# sub-page} other {# sub-pages}}", { count: descendants(p.id).filter(d => d.trashedWith === p.id).length }))}</span>` : ""}</div></div><button class="btn sm" data-act="afp-restore" data-v="${esc(p.id)}">${esc(IT("restore", "Restore"))}</button><button class="btn sm danger" data-act="afp-purge" data-v="${esc(p.id)}">${esc(IT("deleteNow", "Delete"))}</button></div>`).join("")}</div>`
      : (typeof emptyHTML === "function" ? emptyHTML("trash", IT("trashNone", "No pages in the Trash"), "") : "");
    const d = document.createElement("div"); d.appendChild(tpl.content.cloneNode(true)); return d.innerHTML + list;
  });

  /* ======================================================================
     9. IMPORT (Markdown files, Notion export ZIP) AND EXPORT (Markdown, ZIP, print / PDF)
     ====================================================================== */
  const utf8 = b => new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
  const stripHex = s => String(s).replace(/\s+[0-9a-f]{32}$/i, "").trim();
  const { decodePath, normPath } = Zip; // js/io/zip.js
  const dirOf = p => p.split("/").slice(0, -1).join("/");
  /** Title from a leading "# " heading (removed from the body), else from the file name. */
  function splitTitle(text, fallback) {
    const lines = String(text).replace(/\r\n?/g, "\n").split("\n"); let i = 0; while (i < lines.length && !lines[i].trim()) i++;
    const m = i < lines.length && /^#(?:\s+(?!\s)|\s+(?=\s$))(.+)$/.exec(lines[i]);
    return m ? { title: m[1].trim(), body: lines.slice(i + 1).join("\n").replace(/^\n+/, "") } : { title: fallback, body: lines.join("\n") };
  }
  /** files: [{name, text}] → pages (under parentId). [[Wiki links]] between the files become page links. */
  function importMarkdown(files, parentId) {
    const made = [];
    files.forEach(f => { const base = stripHex(f.name.split("/").pop().replace(/\.(md|markdown|txt)$/i, "")); const st = splitTitle(f.text, base); made.push(create({ title: st.title, body: st.body, parentId: parentId || null, soon: true })); });
    const byTitle = {}; made.forEach(p => { byTitle[titleOf(p).toLowerCase()] = p; });
    made.forEach(p => { p.body = String(p.body).replace(/\[\[([^\]|:\n]+)(?:\|([^\]\n]+))?\]\]/g, (m, t, l) => { const q = byTitle[t.trim().toLowerCase()]; return q ? `[[page:${q.id}|${cleanLabel(l || titleOf(q))}]]` : m; }); });
    persistNow(); return made;
  }
  /** Notion "Markdown & CSV" export: nested pages (folders named like their page), links between pages, CSV databases as projects. */
  function importNotion(files, parentId) {
    const md = files.filter(f => /\.md$/i.test(f.name) && !/(^|\/)__MACOSX\//.test(f.name)), csv = files.filter(f => /\.csv$/i.test(f.name) && !/(^|\/)__MACOSX\//.test(f.name));
    const csvBase = n => n.replace(/(_all)?\.csv$/i, "");
    const dbs = {}; csv.forEach(f => { const b = csvBase(f.name); if (!dbs[b] || /_all\.csv$/i.test(f.name)) dbs[b] = f; });
    const dbDirs = new Set(Object.keys(dbs)); // a database's row pages live in a folder named like the CSV
    const rowFiles = {}, pageFiles = [];
    md.forEach(f => { const d = dirOf(f.name); if (dbDirs.has(d)) (rowFiles[d] = rowFiles[d] || []).push(f); else pageFiles.push(f); });
    const pathToPage = {}, pathToView = {}; const made = [], projects = [];
    // pages: parents first (shorter paths)
    pageFiles.sort((a, b) => a.name.split("/").length - b.name.split("/").length).forEach(f => {
      const key = f.name.replace(/\.md$/i, ""); const parentKey = dirOf(f.name); const par = pathToPage[parentKey];
      const st = splitTitle(f.text, stripHex(key.split("/").pop()));
      const p = create({ title: st.title, body: st.body, parentId: par ? par.id : parentId || null, soon: true }); pathToPage[key] = p; p._src = f.name; made.push(p);
    });
    Object.keys(dbs).forEach(b => {
      const f = dbs[b]; const rows = typeof Importers !== "undefined" && Importers.parseCSV ? Importers.parseCSV(f.text, ",") : f.text.split("\n").map(l => l.split(","));
      const head = (rows[0] || []).map(x => String(x || "").trim()); if (!head.length) return;
      const pj = createProject({ name: stripHex(b.split("/").pop()) }); projects.push(pj);
      const doneCol = head.findIndex(x => /^(done|completed|status|complete)$/i.test(x));
      const rowNotes = {}; (rowFiles[b] || []).forEach(rf => { const st = splitTitle(rf.text, stripHex(rf.name.split("/").pop().replace(/\.md$/i, ""))); rowNotes[st.title.toLowerCase()] = st.body.replace(/^(\w[\w ]*:.*\n)+\n?/, "").trim(); });
      rows.slice(1).filter(r => r.some(x => String(x || "").trim())).forEach(r => {
        const title = String(r[0] || "").trim() || IT("untitled", "Untitled");
        const props = head.slice(1).map((h, i) => [h, String(r[i + 1] || "").trim()]).filter(([h, v]) => v && head.indexOf(h) !== doneCol).map(([h, v]) => `- **${h.replace(/[*\n]/g, "")}:** ${v.replace(/\n/g, " ")}`);
        const notes = [props.join("\n"), rowNotes[title.toLowerCase()] || ""].filter(Boolean).join("\n\n");
        const done = doneCol >= 0 && /^(yes|true|done|completed|complete|✓|x)$/i.test(String(r[doneCol] || "").trim());
        createTask({ title, notes, status: done ? "done" : "next", completedAt: done ? Date.now() : null, projectId: pj.id });
      });
      const views = ensureOwnerViews("project", pj); const v = views.find(x => x.kind === "table") || views[0]; pathToView[b] = `[[view:project:${pj.id}:${v.id}]]`;
    });
    // links between exported files
    made.forEach(p => {
      const here = dirOf(p._src); delete p._src;
      p.body = String(p.body).replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, u) => (/^(https:\/\/|data:image\/(png|jpe?g|gif|webp);)/.test(u) ? m : alt ? `*${alt}*` : "")) // images inlined from the ZIP (docs-io.js) stay
        .replace(/^[ \t]*\[([^\]]*)\]\(([^)\s]+\.csv)\)[ \t]*$/gim, (m, t, u) => { const k = csvBase(normPath((here ? here + "/" : "") + decodePath(u))); return pathToView[k] || m; })
        .replace(/\[([^\]]*)\]\(([^)\s]+\.md)\)/gi, (m, t, u) => { if (/^[a-z]+:/i.test(u)) return m; const k = normPath((here ? here + "/" : "") + decodePath(u)).replace(/\.md$/i, ""); const q = pathToPage[k]; return q ? `[[page:${q.id}|${cleanLabel(t || titleOf(q))}]]` : t; });
    });
    persistNow(); return { pages: made, projects };
  }
  W.importMarkdown = importMarkdown; W.importNotion = importNotion;
  ACT["afp-import"] = (el, e, c) => {
    if (e) e.stopPropagation(); const parent = c && c.v && get(c.v) ? c.v : "";
    openModal(`<h2>${esc(IT("importTitle", "Import pages"))}</h2><p class="sub">${esc(IT("importSub", "Markdown or text files become pages (a leading # heading becomes the title). A Notion export (.zip, “Markdown & CSV”) keeps its page tree and links; its databases become projects."))}</p><label class="btn primary">${esc(IT("pickFiles", "Choose files"))}<input type="file" multiple accept=".md,.markdown,.txt,.zip,.html,.htm,.docx,text/markdown,text/plain,text/html,application/zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden data-act-change="afp-import-files" data-v="${esc(parent)}"></label><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  /** Import files as pages: Markdown and Notion exports (with sub-folders as parents), CSV as databases, and the registered importers (AFP.importers); toasts what was made. */
  async function importFiles(fileList, parentId) {
    const mdFiles = []; let res = { pages: [], projects: [] };
    for (const f of fileList) {
      let hook = null; for (const x of W.importers) { try { if (x.match && await x.match(f)) { hook = x; break; } } catch (e) { /* not this one */ } }
      if (hook) { const r = await hook.run(f, parentId) || {}; res.pages.push(...(r.pages || [])); res.projects.push(...(r.projects || [])); continue; }
      if (/\.zip$/i.test(f.name)) {
        if (typeof Zip === "undefined") throw new Error("zip");
        const ents = await Zip.read(f); const inner = []; let left = Zip.LIMITS.maxTotal; for (const x of ents) { if (/\.zip$/i.test(x.name)) { const sub = await Zip.read(x.data, { maxTotal: Math.max(1, left) }); sub.forEach(y => { left -= y.data.length; }); inner.push(...sub); } else inner.push(x); } // Notion nests a ZIP in the ZIP for large exports (the nested ones share one budget: NAT-02)
        let all = inner; for (const x of W.importers) if (x.prepZip) all = await x.prepZip(all); // e.g. images next to the Markdown become data: images
        await Lazy.load("importers").catch(() => {}); // Importers.parseCSV for the databases (js/io/importers.js)
        const r = importNotion(all.filter(x => /\.(md|csv)$/i.test(x.name)).map(x => ({ name: x.name, text: x.text != null ? x.text : utf8(x.data) })), parentId); res.pages.push(...r.pages); res.projects.push(...r.projects);
      } else mdFiles.push({ name: f.name, text: await f.text() });
    }
    if (mdFiles.length) res.pages.push(...importMarkdown(mdFiles, parentId));
    return res;
  }
  W.importFiles = importFiles;
  ACT["afp-import-files"] = async el => {
    const fs = [...(el.files || [])]; const parent = el.dataset.v || null; el.value = ""; if (!fs.length) return; closeModal();
    try { const r = await importFiles(fs, parent); toast(IT("imported", "Imported {pages, plural, one {# page} other {# pages}} and {projects, plural, one {# project} other {# projects}}.", { pages: r.pages.length, projects: r.projects.length })); if (r.pages[0]) go2("page-" + (parent || (r.pages.find(p => !p.parentId || p.parentId === parent) || r.pages[0]).id)); }
    catch (e) { console.error(e); toast(IT("importErr", "Those files couldn't be imported.")); }
  };
  /* ---------- export ---------- */
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|#]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).replace(/^\.+$/, "_") || "Untitled"; // R19-10
  /** A page body as portable Markdown: mentions as links (linkFor) or titles, linked views as task lists. */
  function exportBody(body, linkFor) {
    return segments(body).map(s => {
      if (s.t === "text") return s.md.replace(MENTION_RE, (m, id, l) => { const p = get(id); const t = p ? titleOf(p) : l || ""; const u = linkFor && p ? linkFor(p) : ""; return u ? `[${t}](${encodeURI(u)})` : t; });
      if (s.t === "page") { const p = get(s.id); const t = p ? titleOf(p) : s.label; const u = linkFor && p ? linkFor(p) : ""; return u ? `[${t}](${encodeURI(u)})` : `**${t}**`; }
      if (s.t === "toc") return "";
      if (s.t === "view") { const o = ownerOf(s.ok, s.oid); if (!o) return ""; const ts = ownerTasksOf(s.ok, o); return `> ${IT("linkedView", "Linked view")}: ${o.name}\n\n` + ts.slice(0, 200).map(t => `- [${isOpen(t) ? " " : "x"}] ${t.title}`).join("\n"); }
      return "";
    }).filter(x => x && x.trim()).join("\n\n");
  }
  const pageMd = (p, linkFor) => `# ${titleOf(p)}\n\n${exportBody(p.body, linkFor)}\n`;
  /** Save an exported page file (W.saved keeps text or bytes for the tests; W.test.noDownload skips the download) through core.js saveDownload, toasting saved or not saved. @param {string} filename @param {string|Uint8Array} data @param {string} type */
  function deliver(filename, data, type) {
    W.saved.push({ filename, type, text: typeof data === "string" ? data : null, bytes: typeof data === "string" ? null : data });
    if (W.test.noDownload) return;
    saveDownload(filename, data, type).then(ok => toast(ok ? IT("savedF", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }
  W.pageMd = pageMd;
  ACT["afp-exp-md"] = (el, e, c) => { const p = get(c.v); if (!p) return; closeModal(); deliver(safeName(titleOf(p)) + ".md", pageMd(p), "text/markdown"); };
  ACT["afp-exp-zip"] = (el, e, c) => {
    const root = get(c.v); if (!root || typeof Zip === "undefined") return; closeModal();
    const paths = {}; const walk = (p, dir) => { const n = safeName(titleOf(p)); paths[p.id] = (dir ? dir + "/" : "") + n; children(p.id, { all: true }).forEach(k => walk(k, paths[p.id])); }; walk(root, "");
    const rel = (from, to) => { const a = dirOf(paths[from.id]).split("/").filter(Boolean), b = paths[to.id].split("/"); let i = 0; while (i < a.length && a[i] === b[i]) i++; return "../".repeat(a.length - i) + b.slice(i).join("/") + ".md"; };
    const files = Object.keys(paths).map(id => { const p = get(id); return { name: paths[id] + ".md", data: pageMd(p, q => (paths[q.id] ? rel(p, q) : "")) }; });
    deliver(safeName(titleOf(root)) + ".zip", Zip.write(files), "application/zip");
  };
  ACT["afp-print"] = (el, e, c) => { closeModal(); W.printed = (W.printed || 0) + 1; document.body.classList.add("afp-printing"); try { if (!W.test.noPrint) window.print(); } finally { setTimeout(() => document.body.classList.remove("afp-printing"), 600); } };
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "afp-io", title: () => IT("ioTitle", "Pages: import and export"), html: () => `<p class="muted">${esc(IT("ioSub", "Import Markdown files or a Notion export as pages. Export a page from its More menu."))}</p><div class="hstack"><button type="button" class="btn" data-act="afp-import">${ic("copy")}${esc(IT("import", "Import"))}</button></div>` });
    if (typeof SETTINGS_CATEGORY_OF !== "undefined" && SETTINGS_CATEGORY_OF) SETTINGS_CATEGORY_OF["afp-io"] = "data";
  }

  /* ======================================================================
     10. STYLES
     ====================================================================== */
  addStyle(`
  .afp-doc{max-width:780px;margin:0 auto;padding-bottom:40px;min-width:0}
  .afp-doc.afp-full{max-width:none}
  .afp-cover{height:180px;border-radius:10px;margin:0 0 6px;position:relative;background:var(--surface-2)}
  .afp-cover-acts{position:absolute;right:10px;bottom:10px;display:flex;gap:6px;opacity:0;transition:opacity .15s}
  .afp-cover:hover .afp-cover-acts,.afp-cover:focus-within .afp-cover-acts{opacity:1}
  @media (hover:none){.afp-cover-acts{opacity:1}}
  .afp-cover-prev{height:140px}
  .afp-credit{margin:0 0 6px;text-align:right}
  .afp-head{display:flex;flex-direction:column;gap:6px;margin:8px 0 10px}
  .afp-crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:12px}
  .afp-crumb{display:inline-flex;align-items:center;gap:4px;color:var(--muted);padding:2px 4px;border-radius:5px;max-width:200px}
  .afp-crumb span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afp-crumb:hover{background:var(--surface-2);color:var(--fg)}
  .afp-icon-big{font-size:48px;line-height:1;align-self:flex-start;padding:4px;border-radius:8px}
  .afp-icon-big:hover:not([disabled]){background:var(--surface-2)}
  .afp-icon-big .afp-ico-img{width:64px;height:64px}
  .afp-ico-img{width:18px;height:18px;object-fit:cover;border-radius:4px;flex:none;vertical-align:middle}
  .afp-ico-emo{display:inline-block;width:18px;text-align:center;flex:none;line-height:1}
  .afp-icon-big .afp-ico-emo{width:auto}
  .afp-addrow{display:flex;gap:6px;flex-wrap:wrap}
  .afp-ghost{opacity:.75}
  .afp-title{font-family:var(--f-display);font-size:30px;font-weight:700;line-height:1.2;border:0;background:transparent;padding:2px 0;width:100%;min-width:0;outline:0;resize:none;overflow:hidden;field-sizing:content;display:block}
  .afp-seg:not(:last-child) .afp-rich:empty:not(:focus){min-height:8px;padding:0}
  .afp-title::placeholder{color:var(--muted);opacity:.6}
  .afp-tools{display:flex;flex-wrap:wrap;gap:6px}
  .afp-tools .btn.on{background:var(--accent-soft);color:var(--accent)}
  .afp-body{display:flex;flex-direction:column;gap:8px;min-width:0}
  .afp-seg{min-width:0}
  .afp-seg .afe-mounted .afe-ed,.afp-seg .afe-mounted .afe-ed.md-notes{min-height:1.6em;border:0;background:none;border-radius:0;padding-top:2px;padding-bottom:2px;overflow:visible}
  .afp-seg:last-child .afe-mounted .afe-ed{min-height:96px}
  .afp-seg .afe-count{display:none}
  .afp-body.afp-afe>.afp-card,.afp-body.afp-afe>.afp-embed,.afp-body.afp-afe>.afp-toc{margin-left:46px}
  @media (min-width:521px){.afp-afe-doc .afp-head,.afp-afe-doc .afp-kids,.afp-afe-doc .afp-back{padding-left:46px}}
  @media (max-width:520px){.afp-body.afp-afe>.afp-card,.afp-body.afp-afe>.afp-embed,.afp-body.afp-afe>.afp-toc{margin-left:0}}
  .afp-seg .afp-rich,.afp-seg .afp-rich.md-notes{min-height:1.6em;padding:4px 2px;outline:0;overflow-wrap:anywhere;border:0;background:none;box-shadow:none;border-radius:6px}
  .afp-seg:last-child .afp-rich{min-height:96px}
  .afp-seg .afp-rich:focus{background:color-mix(in srgb,var(--surface) 60%,transparent)}
  .afp-seg:last-child .afp-rich:empty::before,.afp-rich:empty:focus::before{content:attr(data-ph);color:var(--muted)}
  .afp-rich h1{font-size:24px;margin:10px 0 4px} .afp-rich h2{font-size:19px;margin:10px 0 4px} .afp-rich h3{font-size:16px;margin:8px 0 4px}
  .afp-rich p{margin:0 0 6px} .afp-rich blockquote{margin:4px 0;padding-left:10px;border-left:3px solid var(--line);color:var(--muted)}
  .afp-rich ul,.afp-rich ol{padding-left:24px;margin:2px 0 6px}
  .afp-seg .afp-rich li.ux-task{list-style:none;margin-left:0} .afp-rich li.ux-task input{margin:0 6px 0 0;accent-color:var(--accent);vertical-align:-2px}
  .afp-seg .afp-rich{overflow:visible}
  .afp-fb{position:relative}
  .afp-fb-bar{display:flex;flex-wrap:wrap;gap:2px;position:absolute;left:0;bottom:100%;z-index:3;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:2px;box-shadow:var(--shadow);visibility:hidden;opacity:0;transition:opacity .12s}
  .afp-fb:focus-within .afp-fb-bar{visibility:visible;opacity:1}
  .afp-fb-b{min-width:28px;height:26px;border-radius:6px;font-size:12px;font-weight:600;color:var(--muted)}
  .afp-fb-b:hover{background:var(--surface-2);color:var(--fg)}
  .afp-ta{width:100%;min-height:120px;font-family:var(--f-mono);font-size:13px}
  .afp-locked .afp-fb-bar{display:none}
  .afp-mention{color:var(--accent);text-decoration:none;border-bottom:1px solid var(--accent-soft);cursor:pointer}
  .afp-mention::before{content:"📄 ";font-size:.9em}
  .afp-mention.gone{color:var(--muted);text-decoration:line-through}
  .afp-card{display:flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:8px;background:var(--surface);padding:2px 4px 2px 0;min-width:0}
  .afp-card.gone{opacity:.7;padding:8px 10px}
  .afp-card-main{display:flex;align-items:center;gap:10px;flex:1;min-width:0;padding:8px 10px;text-align:left}
  .afp-card-main:hover{background:var(--surface-2);border-radius:8px}
  .afp-card-t{display:flex;flex-direction:column;min-width:0;flex:1}
  .afp-card-t b,.afp-card-t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afp-bdel{opacity:.5;flex:none} .afp-bdel:hover{opacity:1;color:var(--p1)}
  .afp-toc{border:1px solid var(--line);border-radius:8px;padding:8px 12px;background:var(--surface);position:relative}
  .afp-toc summary{cursor:pointer;font-weight:600;display:flex;align-items:center;gap:6px}
  .afp-toc ol{list-style:none;margin:6px 0 0;padding:0}
  .afp-toc .afp-bdel{position:absolute;right:6px;top:6px}
  .afp-toc-l2{padding-left:16px} .afp-toc-l3{padding-left:32px} .afp-toc-l4{padding-left:44px} .afp-toc-l5{padding-left:56px} .afp-toc-l6{padding-left:68px}
  .afp-toc-go{color:var(--accent);text-align:left;padding:2px 0}
  .afp-flash{background:var(--accent-soft);transition:background .3s}
  .afp-embed{padding:0;overflow:hidden;min-width:0}
  .afp-embed-h{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid var(--line);flex-wrap:wrap;background:var(--surface-2)}
  .afp-embed-h .sp{flex:1}
  .afp-embed-name{font-weight:600}
  .afp-embed-name:hover{text-decoration:underline}
  .afp-embed-b{padding:6px 8px;overflow-x:auto;max-height:520px;overflow-y:auto}
  .afp-embed.gone .afp-embed-h{border:0}
  .afp-cal-h{display:flex;align-items:center;gap:8px;margin-bottom:6px}
  .afp-cal-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:2px}
  .afp-cal-w{font-size:11px;color:var(--muted);text-align:center}
  .afp-cal-d{min-height:64px;border:1px solid var(--line);border-radius:4px;padding:2px;display:flex;flex-direction:column;gap:1px;min-width:0}
  .afp-cal-d.out{border-color:transparent}
  .afp-cal-d.now{border-color:var(--accent)}
  .afp-cal-n{font-size:11px;color:var(--muted)}
  .afp-cal-t{font-size:11px;text-align:left;background:var(--accent-soft);border-radius:3px;padding:0 3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
  .afp-cal-t.done{text-decoration:line-through;opacity:.6}
  .afp-kids,.afp-back{margin-top:22px;border-top:1px solid var(--line);padding-top:8px}
  .afp-kids h3,.afp-back h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 0 4px}
  .afp-kid{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:6px;width:100%;text-align:left;min-width:0}
  .afp-kid span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afp-kid:hover{background:var(--surface-2)}
  .afp-index .afp-ix{display:flex;align-items:center;gap:8px;padding-left:calc(var(--depth) * 18px)}
  .afp-index .afp-kid{flex:1}
  .afp-pnav{display:flex;align-items:center;padding-left:calc(var(--depth) * 14px);position:relative;border-radius:6px}
  .afp-pnav .nav{flex:1;min-width:0}
  .afp-pnav .twisty{flex:none}
  .afp-nic{display:inline-flex;width:18px;justify-content:center;flex:none}
  .afp-nadd{opacity:0;flex:none;padding:3px;border-radius:5px;color:var(--muted)}
  .afp-pnav:hover .afp-nadd,.afp-nadd:focus-visible{opacity:1}
  @media (hover:none){.afp-nadd{opacity:.6}}
  .afp-nadd svg{width:14px;height:14px}
  .afp-drop-before{box-shadow:inset 0 2px 0 var(--accent)} .afp-drop-after{box-shadow:inset 0 -2px 0 var(--accent)} .afp-drop-inside{background:var(--accent-soft)}
  .afp-dsec{margin-top:6px}
  .afp-taskline{display:flex;align-items:center;gap:8px}
  .afp-check{width:26px;height:26px;border:2px solid var(--line);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:transparent;flex:none}
  .afp-check.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
  .afp-chips{display:flex;gap:6px;flex-wrap:wrap}
  .afp-menu{gap:4px}
  .afp-mi{display:flex;align-items:center;gap:8px;text-align:left}
  .afp-mi.danger{color:var(--p1)}
  .afp-emoji{display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:4px;max-height:220px;overflow-y:auto}
  .afp-emo{font-size:20px;height:36px;border-radius:6px} .afp-emo:hover{background:var(--surface-2)}
  .afp-sw{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
  .afp-swb{width:44px;height:28px;border-radius:6px;border:1px solid var(--line)}
  .afp-small{font-size:12px}
  .afp-search .afp-srow{cursor:pointer}
  .afp-turn-b span{white-space:normal;text-align:left}
  @media (max-width:520px){.afp-title{font-size:24px}.afp-cover{height:120px}.afp-cal-d{min-height:44px}.afp-tools .btn span{display:none}}
  @media print{body.afp-printing #side,body.afp-printing .top,body.afp-printing #tabbar,body.afp-printing #drawer,body.afp-printing #viewHead,body.afp-printing .afp-tools,body.afp-printing .afp-addrow,body.afp-printing .afp-cover-acts,body.afp-printing .afp-fb-bar,body.afp-printing .afp-bdel,body.afp-printing #alerts,body.afp-printing #toasts,body.afp-printing .local-banner,body.afp-printing .afp-crumbs{display:none!important}
    body.afp-printing,body.afp-printing #view{background:#fff!important;color:#000!important}body.afp-printing .app{display:block}body.afp-printing #view{margin:0!important;max-width:none!important}body.afp-printing .afp-embed-b{max-height:none;overflow:visible}}
  `);

  const api = { pages, get, create, update, trash, restore, purge, move, moveWs, duplicate, segments, joinSegs, headingsOf, backlinks, turnIntoSubpage, importMarkdown, importNotion, pageMd, search: pageHits, titleOf, children, iconHTML, coverCSS };
  // Layers "afp:write" on window.AFP's writes (js/core/render-perf.js); AppflowyPages and this file use the plain functions
  const afpWrite = f => function () { return Layers.run("afp:write", f, arguments, this); };
  Object.assign(W, api, { create: afpWrite(create), update: afpWrite(update), trash: afpWrite(trash), restore: afpWrite(restore), purge: afpWrite(purge), move: afpWrite(move), duplicate: afpWrite(duplicate) });
  return api;
})();
if (typeof module !== "undefined") module.exports = AppflowyPages;
