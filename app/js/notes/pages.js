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
  const newPid = () => "pg" + newId();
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
  function persistNow() { clearTimeout(saveTimer); saveTimer = null; if (w9p()) { W9P.flush(); scheduleRender(); } else if (typeof saveSettings === "function") saveSettings(); }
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
  const ownerOf = (ok, id) => (ok === "project" ? (S.projects[id] && !S.projects[id].deletedAt ? S.projects[id] : null) : (S.settings.filters || []).find(f => f.id === id) || null);
  /** The tasks of a linked view's owner (a project's tasks, or a saved filter's matches). */
  const ownerTasksOf = (ok, o) => {
    if (ok === "project") return all().filter(t => t.projectId === o.id);
    try { return all().filter(compileFilter(o.query || "").test); } catch (e) { return []; }
  };
  function backlinks(id) {
    const re = new RegExp(`\\[\\[page:${String(id).replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}(?:\\||\\]\\]|#)`); // #heading links count too (wave 11)
    const ps = pages().filter(p => p.id !== id && re.test(p.body || "")).map(p => ({ route: "page-" + p.id, label: titleOf(p), icon: navIcon(p) }));
    const ts = all().filter(t => re.test(t.notes || "")).map(t => ({ route: "taskpage-" + t.id, label: t.title, icon: ic("done") }));
    return ps.concat(ts);
  }
  /** A page: breadcrumbs, cover, icon, title, properties, head extras (registered), tools, the body and the page extras (backlinks, sub-pages). */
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
  /* The page bodies, the editors in them and the page actions are js/notes/pages-view.js, in the same Lazy group (AFP._v once it
     ran): a page waits for both. Its ACT handlers are stubs until then. */
  const edReady = () => { if (hasAFE() && W._v) return true; Lazy.use("editor", () => renderBody()); return false; };
  const pageHTML = p => W._v.pageHTML(p), taskPageHTML = t => W._v.taskPageHTML(t);
  const pagePicker = o => Lazy.use("editor", () => W._v.pagePicker(o)); // the [[ link slash item
  Lazy.act("editor", "afp-cal", "afp-new", "afp-sub", "afp-fav", "afp-full", "afp-lock", "afp-toc", "afp-toc-go", "afp-block-del", "afp-embed-view", "afp-restore", "afp-purge", "afp-more", "afp-trash", "afp-dup", "afp-move-ws", "afp-move", "afp-move-to", "afp-turn", "afp-turn-do", "afp-pick", "afp-pick-new", "afp-link", "afp-view", "afp-view-own", "afp-view-add", "afp-view-new", "afp-icon", "afp-icon-set", "form:afp-icon-own", "afp-icon-file", "afp-cover", "afp-cover-set", "afp-cover-file", "afp-cover-pos", "afp-cover-pos-ok");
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
  AFTER.push(m => {
    if (!m) return;
    const v = W._v; // js/notes/pages-view.js: no page body (and no editor) is on screen before it ran
    if (v) {
      if (m.kind === "afp-page" || m.kind === "afp-task") { try { v.bindEmbeds(); } catch (e) {} }
      if (m.kind === "afp-page") v.mountSlots(m.pageId);
      else if (m.kind === "afp-task") v.mountSlots("t:" + m.taskId);
      else if (W.editors.size) v.mountSlots("__none__");
    }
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
  /* ---------- turn a block into a sub-page ---------- */
  function textBlocks(body) {
    const out = []; segments(body).forEach((s, si) => { if (s.t !== "text") return; let code = false, cur = []; const push = () => { if (cur.length && cur.join("").trim()) out.push({ si, md: cur.join("\n") }); cur = []; };
      s.md.split("\n").forEach(l => { if (/^\s*```/.test(l)) code = !code; if (!code && !l.trim()) push(); else cur.push(l); }); push(); });
    return out;
  }
  function turnIntoSubpage(pageId, idx) {
    const p = get(pageId); if (!p) return null; const bl = textBlocks(p.body)[idx]; if (!bl) return null;
    const lines = bl.md.split("\n"); const first = lines[0].replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?)/, "").trim();
    const k = create({ parentId: p.id, title: plain(first).trim().slice(0, 300), body: lines.slice(1).map(l => l.replace(/^ {2}/, "")).join("\n").trim() });
    const segs = segments(p.body); const s = segs[bl.si]; s.md = s.md.replace(bl.md, pageToken(k));
    p.body = joinSegs(segments(joinSegs(segs))); delete docSegs[p.id]; put(p); S.ui.expanded["pg-" + p.id] = true;
    return k;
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

  const ensureOwnerViews = (ok, o) => { if (!Array.isArray(o.views) || !o.views.length) { o.views = defaultViews(); o.viewId = o.views[0].id; ok === "project" ? saveProject(o) : saveSettings(); } return o.views; };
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
  /** Remove the before / inside / after drop markers from the page tree. */
  const clearDropMarks = () => $qa(".afp-drop-before,.afp-drop-after,.afp-drop-inside").forEach(x => x.classList.remove("afp-drop-before", "afp-drop-after", "afp-drop-inside"));
  /** Where a drag is over a page in the tree: before, inside or after it. */
  const zoneOf = (el, e) => { const r = el.getBoundingClientRect(); const y = (e.clientY - r.top) / Math.max(1, r.height); return y < 0.3 ? "before" : y > 0.7 ? "after" : "inside"; };
  document.addEventListener("dragover", e => { if (!dragId) return; const el = e.target && e.target.closest && e.target.closest("[data-afp-drag]"); if (!el || el.dataset.afpDrag === dragId) return; e.preventDefault(); e.stopPropagation(); clearDropMarks(); el.classList.add("afp-drop-" + zoneOf(el, e)); }, true);
  document.addEventListener("drop", e => {
    if (!dragId) return; const el = e.target && e.target.closest && e.target.closest("[data-afp-drag]"); const id = dragId; dragId = null;
    clearDropMarks();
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
  document.addEventListener("dragend", () => { dragId = null; clearDropMarks(); }, true);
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
  .afp-cover:hover .afp-cover-acts,.afp-cover:focus-within .afp-cover-acts{opacity:1}
  .afp-head{display:flex;flex-direction:column;gap:6px;margin:8px 0 10px}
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
  .afp-seg .afp-rich li.ux-task{list-style:none;margin-left:0} .afp-rich li.ux-task input{margin:0 6px 0 0;accent-color:var(--accent);vertical-align:-2px}
  .afp-seg .afp-rich{overflow:visible}
  .afp-locked .afp-fb-bar{display:none}
  .afp-mention{color:var(--accent);text-decoration:none;border-bottom:1px solid var(--accent-soft);cursor:pointer}
  .afp-mention::before{content:"📄 ";font-size:.9em}
  .afp-mention.gone{color:var(--muted);text-decoration:line-through}
  .afp-card{display:flex;align-items:center;gap:6px;border:1px solid var(--line);border-radius:8px;background:var(--surface);padding:2px 4px 2px 0;min-width:0}
  .afp-card.gone{opacity:.7;padding:8px 10px}
  .afp-card-main{display:flex;align-items:center;gap:10px;flex:1;min-width:0;padding:8px 10px;text-align:left}
  .afp-card-main:hover{background:var(--surface-2);border-radius:8px}
  .afp-toc{border:1px solid var(--line);border-radius:8px;padding:8px 12px;background:var(--surface);position:relative}
  .afp-toc summary{cursor:pointer;font-weight:600;display:flex;align-items:center;gap:6px}
  .afp-toc ol{list-style:none;margin:6px 0 0;padding:0}
  .afp-toc .afp-bdel{position:absolute;right:6px;top:6px}
  .afp-toc-go{color:var(--accent);text-align:left;padding:2px 0}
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
  .afp-menu{gap:4px}
  .afp-mi{display:flex;align-items:center;gap:8px;text-align:left}
  .afp-mi.danger{color:var(--p1)}
  .afp-small{font-size:12px}
  .afp-search .afp-srow{cursor:pointer}
  @media (max-width:520px){.afp-title{font-size:24px}.afp-cover{height:120px}.afp-cal-d{min-height:44px}.afp-tools .btn span{display:none}}
  @media print{body.afp-printing #side,body.afp-printing .top,body.afp-printing #tabbar,body.afp-printing #drawer,body.afp-printing #viewHead,body.afp-printing .afp-tools,body.afp-printing .afp-addrow,body.afp-printing .afp-cover-acts,body.afp-printing .afp-fb-bar,body.afp-printing .afp-bdel,body.afp-printing #alerts,body.afp-printing #toasts,body.afp-printing .local-banner,body.afp-printing .afp-crumbs{display:none!important}
    body.afp-printing,body.afp-printing #view{background:#fff!important;color:#000!important}body.afp-printing .app{display:block}body.afp-printing #view{margin:0!important;max-width:none!important}body.afp-printing .afp-embed-b{max-height:none;overflow:visible}}
  `);

  W._h = { $q, $qa, COLORS, DEF, GRADS, IT, MENTION_RE, W, activeWs, ancestors, appendToDoc, backlinks, blockToken, children, coverCSS, create, descendants, docOf, docSegs, duplicate, ensureOwnerViews, get, go2, hasAFE, headingsOf, iconHTML, insertBlockAfter, joinSegs, move, moveWs, multiWs, navIcon, ownerOf, ownerTasksOf, pageToken, pages, plain, purge, restore, segments, setBlocks, setSeg, textBlocks, titleOf, trash, turnIntoSubpage, update, wsOf }; // for js/notes/pages-view.js
  const api = { pages, get, create, update, trash, restore, purge, move, moveWs, duplicate, segments, joinSegs, headingsOf, backlinks, turnIntoSubpage, importMarkdown, importNotion, pageMd, search: pageHits, titleOf, children, iconHTML, coverCSS };
  // Layers "afp:write" on window.AFP's writes (js/core/render-perf.js); AppflowyPages and this file use the plain functions
  const afpWrite = f => function () { return Layers.run("afp:write", f, arguments, this); };
  Object.assign(W, api, { create: afpWrite(create), update: afpWrite(update), trash: afpWrite(trash), restore: afpWrite(restore), purge: afpWrite(purge), move: afpWrite(move), duplicate: afpWrite(duplicate) });
  return api;
})();
if (typeof module !== "undefined") module.exports = AppflowyPages;
