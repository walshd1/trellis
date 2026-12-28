/* Fixture for app/test/html-tag.smoke.js (HT-75): js/notes/pages-view.js exactly as it was before its markup moved to the html
 * tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Pages, editing part (prefix afp; the Lazy group "editor" of js/notes/editor-core.js). Tests: test/appflowy-pages.smoke.js (AFP-xx), test/link-checks.test.js.
 * Split out of js/notes/pages.js for the start-up weight: the page and task-page bodies (pageHTML, taskPageHTML, blocks,
 * linked views, the month calendar), mounting the block editor (or the fallback editor) in a document's text slots and the
 * live merge of synced edits into them, the board drag in linked views, the page actions (new page, sub-page, favourite,
 * full width, lock, outline, More, move, duplicate, turn into a sub-page, page picker and [[ mentions, linked views, icons,
 * covers). pages.js keeps the page store, routes, the page BODY entries (they show "Loading…" until this file is there),
 * the AFTER entries in their places, the sidebar tree, task pages from the drawer, search, Trash, import and export, and
 * hands this file its private helpers as AFP._h; this file hands back AFP._v. Everything here needs a page on screen, which
 * already waits for the editor group, so the file joins that group (idle after start-up, else on first use). */
"use strict";
(() => {
  const { $q, $qa, COLORS, DEF, GRADS, IT, MENTION_RE, W, activeWs, ancestors, appendToDoc, backlinks, blockToken, children, cleanLabel, coverCSS, create, descendants, dirOf, docOf, docSegs, duplicate, ensureOwnerViews, get, go2, hasAFE, headingsOf, iconHTML, insertBlockAfter, joinSegs, move, moveWs, multiWs, navIcon, ownerOf, ownerTasksOf, pageToken, pages, persistNow, plain, purge, restore, segments, setBlocks, setSeg, textBlocks, titleOf, trash, turnIntoSubpage, update, wsOf } = AFP._h;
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
    else if (typeof window.projectViewHTML === "function") { try { inner = window.projectViewHTML(Object.assign({}, o, { kind: s.ok }), v, tasks); } catch (e) { inner = listHTML(tasks.filter(isOpen)); } }
    else inner = listHTML(tasks.filter(isOpen));
    return `<div class="afp-embed card" data-afp-embed="${esc(s.ok)}:${esc(o.id)}"><div class="afp-embed-h">${ic(s.ok === "project" ? "folder" : "filter")}<button type="button" class="afp-embed-name" data-act="nav" data-route="${esc(route)}" title="${esc(IT("openOwner", "Open"))}">${esc(o.name || "")}</button><span class="muted afp-small">${esc(IT("linkedView", "Linked view"))}</span><span class="sp"></span>${sel}${del}</div><div class="afp-embed-b">${inner}</div></div>`;
  }
  /** Month calendar of the tasks' due / planned dates (the "Calendar" layout of a linked view). */
  function calHTML(tasks) {
    const T = today(); const ym = S.ui.afpCal || T.slice(0, 7); const first = parseYmd(ym + "-01"); const ws = calWeekStart();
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
  /** A page: breadcrumbs, cover, icon, title, properties, head extras (registered), tools, the body and the page extras (backlinks, sub-pages). */
  function pageHTML(p) {
    const key = p.id; const locked = !!p.locked || !!p.deletedAt; const cov = coverCSS(p.cover);
    const crumbs = ancestors(p).map(a => `<button type="button" class="afp-crumb" data-act="nav" data-route="page-${esc(a.id)}">${navIcon(a)}<span>${esc(titleOf(a))}</span></button>`).join(`<span class="muted">/</span>`);
    const tb = (act, icon, label, on, extra = "") => `<button type="button" class="btn sm ${on ? "on" : ""}" data-act="${act}" data-v="${esc(p.id)}" aria-pressed="${!!on}" ${extra}>${ic(icon)}<span>${esc(label)}</span></button>`;
    let h = p.deletedAt ? `<div class="banner afp-trash-banner">${ic("trash")}<span>${esc(IT("trashBanner", "This page is in the Trash."))}</span><button type="button" class="btn sm" data-act="afp-restore" data-v="${esc(p.id)}">${esc(IT("restore", "Restore"))}</button></div>` : "";
    h += `<article class="afp-doc ${p.full ? "afp-full" : ""} ${locked ? "afp-locked" : ""} ${hasAFE() ? "afp-afe-doc" : ""}" data-afp-page="${esc(p.id)}">`;
    if (cov) h += `<div class="afp-cover" style="${cov}" role="img" aria-label="${esc(IT("cover", "Cover"))}">${locked ? "" : `<span class="afp-cover-acts"><button type="button" class="btn sm" data-act="afp-cover" data-v="${esc(p.id)}">${esc(IT("changeCover", "Change cover"))}</button>${p.cover && (p.cover.kind === "img" || p.cover.kind === "url") ? `<button type="button" class="btn sm" data-act="afp-cover-pos" data-v="${esc(p.id)}">${esc(IT("reposition", "Reposition"))}</button>` : ""}</span>`}</div>`;
    if (p.cover && p.cover.credit && p.cover.kind === "url") h += `<p class="muted afp-small afp-credit">${IT("photoBy", "Photo by {name} on Unsplash", { name: `<a href="${esc(safeUrl(String(p.cover.credit.authorUrl || "")) || "https://unsplash.com")}?utm_source=trellis&amp;utm_medium=referral" target="_blank" rel="noopener">${esc(p.cover.credit.author || "")}</a>` })}</p>`;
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
  /** Focus a new page's title once it is drawn (a slow device draws it later than the next frame), for up to 2 s. */
  function focusTitle(id, n = 0) {
    const el = $q(`[data-afp-title="${CSS.escape(id)}"]`);
    if (el) { if (document.activeElement !== el) el.focus(); } else if (n < 40 && S.route === "page-" + id) setTimeout(() => focusTitle(id, n + 1), 50);
  }
  /** Create a page (under a parent, which opens in the sidebar) and open it with its title focused. */
  function newPage(parentId, title) {
    const p = create({ parentId: parentId || null, title: title || "" });
    if (parentId) { S.ui.expanded["pg-" + parentId] = true; }
    go2("page-" + p.id); focusTitle(p.id);
    return p;
  }
  ACT["afp-new"] = (el, e, c) => { if (e) e.stopPropagation(); newPage(c.v || null); };
  ACT["afp-sub"] = (el, e, c) => { const p = get(c.v); if (!p || p.locked) return; const k = create({ parentId: p.id }); appendToDoc(p.id, pageToken(k)); S.ui.expanded["pg-" + p.id] = true; go2("page-" + k.id); focusTitle(k.id); };
  ACT["afp-fav"] = (el, e, c) => { const p = get(c.v); if (p) { update(p.id, { favorite: !p.favorite }); } };
  ACT["afp-full"] = (el, e, c) => { const p = get(c.v); if (p) { update(p.id, { full: !p.full }); invalidateHeader(); render(); } };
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
    toast(IT("trashed", "{count, plural, one {Moved the page to the Trash} other {Moved # pages to the Trash}}", { count: n }), () => restore(id));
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

  ACT["afp-turn"] = (el, e, c) => {
    const p = get(c.v); if (!p || p.locked) return; const bl = textBlocks(p.body);
    openModal(`<h2>${esc(IT("turnInto", "Turn a block into a sub-page"))}</h2><p class="sub">${esc(IT("turnSub", "The block becomes a new sub-page and a link to it takes its place. Its first line becomes the title."))}</p><div class="stack afp-menu">${bl.length ? bl.map((b, i) => `<button type="button" class="choice afp-turn-b" data-act="afp-turn-do" data-v="${esc(p.id)}" data-i="${i}"><span>${esc(plain(b.md).replace(/\s+/g, " ").trim().slice(0, 120))}</span></button>`).join("") : `<p class="muted">${esc(IT("turnNone", "This page has no text blocks yet."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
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
  /* ---------- import (Markdown files, a Notion export ZIP) ---------- */
  const utf8 = b => new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
  const stripHex = s => String(s).replace(/\s+[0-9a-f]{32}$/i, "").trim();
  const { decodePath, normPath } = Zip; // js/io/zip.js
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
  /* the rules only these page bodies use (the sidebar tree, search, Trash, print and other files use the rest, in js/notes/pages.js) */
  addStyle(`
  .afp-cover-acts{position:absolute;right:10px;bottom:10px;display:flex;gap:6px;opacity:0;transition:opacity .15s}
  @media (hover:none){.afp-cover-acts{opacity:1}}
  .afp-cover-prev{height:140px}
  .afp-credit{margin:0 0 6px;text-align:right}
  .afp-crumbs{display:flex;flex-wrap:wrap;align-items:center;gap:4px;font-size:12px}
  .afp-crumb{display:inline-flex;align-items:center;gap:4px;color:var(--muted);padding:2px 4px;border-radius:5px;max-width:200px}
  .afp-crumb span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afp-crumb:hover{background:var(--surface-2);color:var(--fg)}
  .afp-rich h1{font-size:24px;margin:10px 0 4px} .afp-rich h2{font-size:19px;margin:10px 0 4px} .afp-rich h3{font-size:16px;margin:8px 0 4px}
  .afp-rich p{margin:0 0 6px} .afp-rich blockquote{margin:4px 0;padding-left:10px;border-left:3px solid var(--line);color:var(--muted)}
  .afp-rich ul,.afp-rich ol{padding-left:24px;margin:2px 0 6px}
  .afp-fb{position:relative}
  .afp-fb-bar{display:flex;flex-wrap:wrap;gap:2px;position:absolute;left:0;bottom:100%;z-index:3;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:2px;box-shadow:var(--shadow);visibility:hidden;opacity:0;transition:opacity .12s}
  .afp-fb:focus-within .afp-fb-bar{visibility:visible;opacity:1}
  .afp-fb-b{min-width:28px;height:26px;border-radius:6px;font-size:12px;font-weight:600;color:var(--muted)}
  .afp-fb-b:hover{background:var(--surface-2);color:var(--fg)}
  .afp-ta{width:100%;min-height:120px;font-family:var(--f-mono);font-size:13px}
  .afp-card-t{display:flex;flex-direction:column;min-width:0;flex:1}
  .afp-card-t b,.afp-card-t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .afp-bdel{opacity:.5;flex:none} .afp-bdel:hover{opacity:1;color:var(--p1)}
  .afp-toc-l2{padding-left:16px} .afp-toc-l3{padding-left:32px} .afp-toc-l4{padding-left:44px} .afp-toc-l5{padding-left:56px} .afp-toc-l6{padding-left:68px}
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
  .afp-taskline{display:flex;align-items:center;gap:8px}
  .afp-check{width:26px;height:26px;border:2px solid var(--line);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:transparent;flex:none}
  .afp-check.on{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
  .afp-chips{display:flex;gap:6px;flex-wrap:wrap}
  .afp-emoji{display:grid;grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:4px;max-height:220px;overflow-y:auto}
  .afp-emo{font-size:20px;height:36px;border-radius:6px} .afp-emo:hover{background:var(--surface-2)}
  .afp-sw{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
  .afp-swb{width:44px;height:28px;border-radius:6px;border:1px solid var(--line)}
  .afp-turn-b span{white-space:normal;text-align:left}
  `);
  W._v = { pageHTML, taskPageHTML, mountSlots, bindEmbeds, pagePicker, importMarkdown, importNotion }; // for js/notes/pages.js
})();
