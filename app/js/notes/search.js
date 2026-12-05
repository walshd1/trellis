/* App-wide search (W11S; prefix w11s; CONTRACT.md notes chapter, "Search"): the query language of js/notes/search-query.js
 * (W11Query: words, "phrases", NOT / OR, fields such as tag: type: created:, date ranges, /regex/ with a time budget, in:notes |
 * pages | zk | tasks) over notes, pages and tasks, with snippets and highlights; the search page (BODY.search, layered); the
 * slip box's search (Layers zk:search, body:zk); saved searches (settings.w11sSaved, synced) pinned in the sidebar and in the
 * palette (route w11s-s-<id>); a syntax help modal. Task-only terms go to the task filter (js/core/parse.js compileFilter), so
 * the task filter dialects still work. Pages are indexed once per version (DOCS cache, keyed by id, updatedAt and title).
 * Globals: W11S {Q, B, test, files, perf, …} (js/notes/citations.js adds to it).
 * Registers: ACT w11s-save / -pin / -del / -run / -manage / -syntax, form:w11s-save, ROUTES w11s-s-, BODY, SIDE_AFTER,
 * PALETTE_PROVIDERS, SEARCH_DIALECTS, Layers body:search, zk:search, body:zk. Stored: layout oxSearchAllWs. Loads at start-up.
 * Tests: test/wave11-search.smoke.js (W11S-xx), test/wave11-search.test.js, test/wave12-notes.smoke.js. */
"use strict";
const W11S = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return null;
  const W = window.W11S = { Q: W11Query, B: W11Bib, test: {}, files: [], perf: {} };
  const IT = LXP("w11s.");
  const $q = $; // core.js
  const $qa = $$;
  const now = () => (typeof wallNow === "function" ? wallNow() : new Date());
  const AF = () => (window.AFP && typeof AFP.pages === "function" ? AFP : null);
  const ZKon = () => !!(window.ZK && typeof ZK.on === "function" && ZK.on());
  /** The user-facing message for a query error from W11Query.parse (missing parenthesis, OR without a side, unknown scope, bad date or regex …). */
  const errText = e => ({ paren: IT("errParen", "Missing closing parenthesis."), unparen: IT("errUnparen", "Unexpected closing parenthesis."), orSide: IT("errOr", "OR needs a term on both sides."), scope: IT("errScope", "Unknown scope “{v}”. Use in:notes, in:pages, in:zk or in:tasks.", { v: e.v }), date: IT("errDate", "Couldn't read the date “{v}”. Use 2026-11-17, 2026-11, 2026, today, 7d or a range like 2026-01-01..2026-03-31.", { v: e.v }), regex: IT("errRegex", "That regular expression isn't valid: {v}", { v: e.v }), unsafe: IT("errUnsafe", "That regular expression could take too long. Avoid nested repeats like (a+)+ and back-references.") }[e.code] || e.msg);
  Object.assign(ICONS, {
    w11sbook: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9M9 8h5"/>',
    w11spin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
  });

  /* ---------- documents: notes and pages ---------- */
  const DOCS = new Map();
  /** A page body as searchable plain text: links reduced to their labels (slip-box ids to titles), Markdown marks and code fences dropped. */
  function plainText(md) {
    let s = String(md || "");
    const ix = ZKon() && ZK.index ? ZK.index() : null;
    s = s.replace(/\[\[page:[^|\]]*(?:\|([^\]]*))?\]\]/g, "$1");
    s = s.replace(/\[\[([^\]\n]+)\]\]/g, (m, inner) => { if (ix && ZK.core && ZK.core.parseLinks) { const l = ZK.core.parseLinks(m)[0]; const q = l && l.kind === "wiki" ? ix.resolve(l) : null; if (q) return l.alias || l.rest || AFP.titleOf(q); } const bar = inner.indexOf("|"); return bar >= 0 ? inner.slice(bar + 1) : inner; });
    s = s.replace(/```[^\n]*\n?/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/gm, "").replace(/\s\^[a-z0-9]{4,12}$/gm, "").replace(/(\*\*|__|~~|==|`)/g, "").replace(/(^|\s)[*_](\S)/g, "$1$2").replace(/(\S)[*_](?=\s|$|[.,;:!?])/g, "$1");
    return s;
  }
  const tagRe = /(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;
  /** A page's tags, lower case without #: its slip-box tags and the #hashtags in its body. */
  function tagsOf(p) {
    const z = p.zk || {}; const set = new Set((Array.isArray(z.tags) ? z.tags : []).map(t => String(t).toLowerCase().replace(/^#/, "")));
    if (window.ZK && ZK.core && ZK.core.hashtags) ZK.core.hashtags(p.body).forEach(t => set.add(t));
    else { let m; tagRe.lastIndex = 0; while ((m = tagRe.exec(String(p.body || "")))) set.add(m[2].toLowerCase()); }
    return [...set].filter(Boolean);
  }
  /** The search document of a page (kind note | page, title, id, text, tags, type, dates), cached per page version. */
  function pageDoc(p) {
    const key = p.id + ":" + (p.updatedAt || 0) + ":" + (p.title || "");
    const c = DOCS.get(p.id); if (c && c.key === key) { delete c.d._h; delete c.d._hp; delete c.d._hn; return c.d; }
    const z = p.zk && !p.zk.box && p.zk.id ? p.zk : null;
    const d = { kind: z ? "note" : "page", p, title: AFP.titleOf(p), id: z ? String(z.id) : p.id, text: plainText(p.body), raw: String(p.body || ""), tags: tagsOf(p), type: z ? (["fleeting", "literature", "permanent", "structure"].includes(z.type) ? z.type : "permanent") : "page", created: p.createdAt || 0, modified: p.updatedAt || 0, extra: z && z.src ? Object.values(z.src).filter(x => typeof x === "string").join(" ") : "" };
    DOCS.set(p.id, { key, d }); return d;
  }
  /** Whether search covers every workspace (layout pref oxSearchAllWs, with more than one workspace). */
  const allWs = () => typeof lpGet === "function" && lpGet("oxSearchAllWs", false) === true && typeof OrgWs !== "undefined" && OrgWs && typeof OrgWs.list === "function" && OrgWs.list().length > 1;
  const pageList = o => { const A = AF(); if (!A) return []; return A.pages({ all: !!(o && o.all) }).filter(p => p && !p.deletedAt && !(p.zk && p.zk.box)); };
  /** Search notes and pages: [{d, p, score}] sorted (title matches first, then newest). kinds: Set of "note" | "page". */
  function searchDocs(c, list, kinds) {
    const t0 = performance.now(); c.begin(); const out = [];
    list.forEach(p => { const d = pageDoc(p); if (kinds && !kinds.has(d.kind)) return; if (!c.test(d)) return; const tl = d.title.toLowerCase(); out.push({ d, p, s: c.hl.filter(h => h.k === "word" && tl.includes(h.v)).length }); });
    out.sort((a, b) => b.s - a.s || (b.p.updatedAt || 0) - (a.p.updatedAt || 0));
    W.perf.search = performance.now() - t0; return out;
  }
  const compileQ = (q, ext) => W11Query.compile(q, { now: now(), ext: ext || null, budget: W.test.budget == null ? 250 : W.test.budget, clock: W.test.clock || undefined });
  const docText = d => d.text + (d.extra ? " · " + d.extra : "");
  /** One search result row: icon, highlighted title, snippet with highlights, type and tags. @param {{p, d}} h @param {object} c compiled query @param {string} [cls] */
  function hitRow(h, c, cls) {
    const p = h.p, d = h.d; const sn = W11Query.snippet(docText(d), c.hl, { len: 170 });
    const icon = d.kind === "note" ? ic("w11sbook") : (typeof navIcon === "function" ? navIcon(p) : ic("afpage"));
    return `<div class="row w11s-hit ${cls || ""}" data-act="afp-open-hit" data-v="${esc(p.id)}" role="button" tabindex="0"><span class="w11s-hic">${icon}</span><button type="button" class="icon-btn sm w11s-rel" data-act="om-related" data-v="${esc(p.id)}" title="${esc(LX("om.related"))}" aria-label="${esc(LX("om.related"))}">${ic("link")}</button><div class="row-main"><div class="row-title">${d.kind === "note" ? `<span class="zk-id mono">${esc(d.id)}</span> ` : ""}${W11Query.mark(d.title || IT("untitled", "Untitled"), c.hl)}</div><div class="w11s-snip">${sn.html}</div>${d.tags.length ? `<div class="row-meta">${d.tags.slice(0, 4).map(t => `<span class="zk-tag">#${esc(t)}</span>`).join("")}</div>` : ""}</div></div>`;
  }
  /** The query's first error and the regex time-out notice, if any. */
  const errHTML = c => (c.errors.length ? `<p class="w11s-err" role="status">${esc(errText(c.errors[0]))}</p>` : "") + (c.timedOut ? `<p class="w11s-err" role="status">${esc(IT("timeout", "The regular expression took too long, so only part of your notes was searched."))}</p>` : "");
  /** "{n} more results" under a capped list ("" when none). */
  const moreHTML = n => (n > 0 ? `<p class="muted w11s-small">${esc(IT("moreN", "{count, plural, one {# more result} other {# more results}}. Narrow the search to see them.", { count: n }))}</p>` : "");

  /* ---------- tasks: keep the task filter dialects, delegate task-only terms ---------- */
  const isDoneT = t => t.status === "done" || t.status === "archived";
  const origCSQ = typeof searchQueryCore === "function" ? searchQueryCore : null; // the task filter dialects (js/tasks/cross-tool-extras.js)
  const leafCache = new Map();
  /** A task predicate for one task-only query term, compiled through the task filter once and cached (status words also match done tasks). */
  function leafTest(raw) {
    if (leafCache.has(raw)) return leafCache.get(raw);
    let c = null; try { c = origCSQ ? origCSQ(raw) : compileFilter(raw); } catch (e) { c = null; }
    const statusy = /status|\b(inbox|next|waiting|someday|reference|ref|done|archived)\b/i.test(raw);
    const f = t => { if (!c) return false; if (c.test(t)) return true; return isDoneT(t) && !statusy ? !!c.test(Object.assign({}, t, { status: "next", completedAt: null, archivedAt: null })) : false; };
    if (leafCache.size > 200) leafCache.clear(); leafCache.set(raw, f); return f;
  }
  /** The search document of a task (title, notes, assignee and comments as text; tags, dates). */
  const taskDoc = t => ({ kind: "task", raw: t, title: t.title || "", text: (t.notes || "") + (t.assignee ? " " + t.assignee : "") + ((t.comments || []).length ? " " + t.comments.map(c => (c && c.text) || "").join(" ") : ""), id: t.id, tags: t.tags || [], type: "task", created: t.createdAt || 0, modified: t.updatedAt || 0 });
  const extTask = (raw, d) => (d.kind === "task" ? leafTest(raw)(d.raw) : false);
  /** How a query runs: {tasks: "orig"|"w11"|"none", rest, notes: bool, c}. */
  function plan(q) {
    const s = String(q || "").trim(); if (!s) return { tasks: "orig", rest: s, notes: false, c: null };
    const masked = s.replace(/"[^"]*"?/g, '""').replace(/(^|[\s(:-])\/(?:\\.|\[[^\]]*\]|[^/\\\s[])(?:\\.|\[[^\]]*\]|[^/\\[])*\/[a-z]*(?=\s|\)|$)/gi, "$1R"); // "[" opens a class, as in JS
    const vik = /&&|\|\|/.test(s) || (typeof Filter !== "undefined" && Filter.dialect && Filter.dialect(s) === "vikunja") || /(^|[\s(!-])cf[."]/i.test(s);
    if (vik) return { tasks: "orig", rest: s, notes: false, c: null };
    const c = compileQ(s, extTask); const sc = c.scope;
    // trellis operators (& | !) and Vikunja search prefixes (!3) stay with js/core/parse.js for tasks; notes still get a word search
    if (/[&|]/.test(masked) || /(^|[\s(])!\S/.test(masked)) return { tasks: "orig", rest: s, notes: sc.has("note") || sc.has("page"), c };
    const notes = sc.has("note") || sc.has("page");
    if (!sc.has("task")) return { tasks: "none", rest: s, notes, c };
    const rest = s.replace(/(^|\s)in:\S+/gi, " ").replace(/\s+/g, " ").trim();
    const restC = rest === s ? c : compileQ(rest, extTask);
    // round 10 (Taskwarrior bug 2): parentheses alone don't need the note query language: "( +a or +b )" and "(paint or report)"
    // go to the task filter, as a saved filter or a context does (one compiler for all three)
    const bare = rest.replace(/[()]/g, " ").trim(); const parensOnly = !!bare && restC.needsAdvanced && /[()]/.test(masked) && !compileQ(bare, extTask).needsAdvanced;
    return { tasks: restC.needsAdvanced && !parensOnly ? "w11" : "orig", rest, notes, c, restC };
  }
  W.plan = plan;
  if (origCSQ) {
    SEARCH_DIALECTS.push((q, core) => { // the first dialect: the query language claims every query it can plan
      let P; try { P = plan(q); } catch (e) { return null; }
      if (P.tasks === "orig") return core(P.rest);
      if (P.tasks === "none") return { dialect: "w11s", errors: [], test: () => false };
      const c = P.restC; const wantsDone = /\b(done|archived)\b/i.test(P.rest);
      return { dialect: "w11s", errors: c.errors.map(errText), test: t => !!t && !t.deletedAt && (wantsDone || !isDoneT(t)) && c.test(taskDoc(t)) };
    });
    W.compileSearchQuery = compileSearchQuery;
  }
  /** Tasks matching a query (the search page's Tasks group); [] when it does not compile. */
  const taskHits = q => { try { const f = compileSearchQuery(q); return (typeof all === "function" ? all() : Object.values(S.tasks).filter(t => !t.deletedAt)).filter(t => { try { return f.test(t); } catch (e) { return false; } }); } catch (e) { return []; } };

  /* ---------- the app-wide search page ---------- */
  function notesGroupHTML(q, lim) {
    const P = plan(q); if (!P.notes || !P.c) return { html: "", n: 0, c: P.c };
    const kinds = new Set([...P.c.scope].filter(k => k !== "task"));
    const hits = searchDocs(P.c, pageList({ all: allWs() }), kinds);
    if (!hits.length && !P.c.errors.length && !P.c.timedOut) return { html: "", n: 0, c: P.c };
    lim = lim || 20;
    return { n: hits.length, c: P.c, html: `<div class="group afp-search w11s-group"><div class="group-h">${esc(IT("notesPages", "Notes and pages"))}<span class="n">${hits.length}</span></div>${errHTML(P.c)}<div class="list">${hits.slice(0, lim).map(h => hitRow(h, P.c, "afp-srow")).join("")}</div>${moreHTML(hits.length - lim)}</div>` };
  }
  W.notesGroupHTML = notesGroupHTML;
  /** The Save search and Search syntax buttons of a results page. @param {string} where "all" | "zk" */
  const toolBtns = (where) => `<span class="w11s-tools"><button class="btn sm" data-act="w11s-save" data-v="${where}">${ic("w11spin")}${esc(IT("save", "Save search"))}</button><button class="btn sm" data-act="w11s-syntax">${ic("search")}${esc(IT("syntax", "Search syntax"))}</button></span>`;
  Layers.add("body:search", (a, inner) => {
    const html = inner(a);
    try {
      const q = S.search; if (!q || !String(q).trim()) return html;
      const P = plan(q); const tpl = document.createElement("template"); tpl.innerHTML = html;
      $qa(".afp-search", tpl.content).forEach(x => x.remove());
      if (P.tasks === "none") $qa(".mg-sproj", tpl.content).forEach(x => x.remove());
      const g = notesGroupHTML(q);
      const sub = tpl.content.querySelector(".search-sub") || tpl.content.querySelector(".vh-actions");
      if (sub) sub.insertAdjacentHTML("beforeend", toolBtns("all"));
      if (P.tasks === "none") { // in:notes / in:zk / in:pages: drop the task list (keep the head and the notes group)
        const keep = new Set([tpl.content.querySelector(".search-sub"), tpl.content.querySelector(".vh"), tpl.content.querySelector(".afa-ov"), tpl.content.querySelector(".afa-overview")].filter(Boolean));
        [...tpl.content.childNodes].forEach(n => { if (!keep.has(n) && !(n.nodeType === 1 && n.matches && n.matches("p.muted"))) n.remove(); });
        tpl.content.appendChild(document.createRange().createContextualFragment(g.html || (typeof emptyHTML === "function" ? emptyHTML("filter", IT("noResults", "No results"), "") : "")));
      } else if (g.html) {
        const anchor = tpl.content.querySelector("p.muted") || sub; if (anchor && anchor.parentNode === tpl.content) anchor.insertAdjacentHTML("afterend", g.html); else tpl.content.prepend(document.createRange().createContextualFragment(g.html));
      }
      return tpl.innerHTML;
    } catch (e) { console.error(e); return html; }
  });

  /* ---------- Ctrl+K palette: page hits use the query language and show a snippet ---------- */
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "pl-pal-q") return; const q = e.target.value;
    setTimeout(() => {
      const box = document.getElementById("pl-pal-list"); if (!box || !q.trim()) return;
      let P; try { P = plan(q); } catch (x) { return; }
      $qa(".afp-pal", box).forEach(x => x.remove()); if (!P.notes || !P.c) return;
      const hits = searchDocs(P.c, pageList({ all: allWs() }), new Set([...P.c.scope].filter(k => k !== "task"))).slice(0, 6); if (!hits.length) return;
      if (box.querySelector(".pad")) box.innerHTML = "";
      box.insertAdjacentHTML("beforeend", `<div class="pl-pal-g afp-pal w11s-pal">${esc(IT("notesPages", "Notes and pages"))}</div>` + hits.map(h => { const sn = W11Query.snippet(docText(h.d), P.c.hl, { len: 70 }); return `<button class="pl-pal-item afp-pal w11s-pal" role="option" data-act="afp-open-hit" data-v="${esc(h.p.id)}"><span>${W11Query.mark(h.d.title || IT("untitled", "Untitled"), P.c.hl)}</span><span class="muted w11s-psnip">${sn.hit ? sn.html : esc(h.d.kind === "note" ? h.d.id : IT("page", "Page"))}</span></button>`; }).join(""));
    }, 0);
  });

  /* ---------- slip-box search (hook called by js/notes/zettel.js resultsHTML) ---------- */
  window.zkResultsHTML = (q, o, api) => {
    if (!q || !String(q).trim() || !window.ZK || !ZK.index) return null;
    const c = compileQ(q, null); const ix = ZK.index();
    let ns = ix.ns.slice();
    if (o && o.type) ns = ns.filter(p => (["fleeting", "literature", "permanent", "structure"].includes(p.zk.type) ? p.zk.type : "permanent") === o.type);
    if (o && o.tag) ns = ns.filter(p => (ix.tags.get(p.id) || []).some(t => t === o.tag || t.startsWith(o.tag + "/")));
    const hits0 = searchDocs(c, ns, null); const hits = api && api.sort ? api.sort(hits0) : hits0; // the slip-box sort choice (w12n)
    const lim = (api && api.lim) || 200;
    const rows = hits.slice(0, lim).map(h => { const sn = W11Query.snippet(docText(h.d), c.hl, { len: 170 }); const row = api && api.noteRow ? api.noteRow(h.p) : hitRow(h, c); return api && api.noteRow ? row.replace(/<\/div><\/div>$/, `<div class="w11s-snip">${sn.html}</div></div></div>`) : row; }).join("");
    return errHTML(c) + (hits.length ? `<div class="list zk-list">${rows}</div>${api && api.moreHTML ? api.moreHTML(hits.length - lim) : moreHTML(hits.length - lim)}` : `<p class="muted zk-small">${esc(IT("noResults", "No results"))}</p>`);
  };
  if (window.ZK && typeof ZK.search === "function") {
    Layers.add("zk:search", (a, inner) => { const q = a[0], o = a[1] === undefined ? {} : a[1]; if (!q || !String(q).trim()) return inner([q, o]); const c = compileQ(q, null); const ix = ZK.index(); let ns = ix.ns.slice(); if (o.type) ns = ns.filter(p => (p.zk.type || "permanent") === o.type); if (o.tag) ns = ns.filter(p => (ix.tags.get(p.id) || []).some(t => t === o.tag || t.startsWith(o.tag + "/"))); return searchDocs(c, ns, null).map(h => h.p); });
  }

  /* ---------- saved searches ---------- */
  const saved = () => (Array.isArray(S.settings.w11sSaved) ? S.settings.w11sSaved : []);
  const savedById = id => saved().find(x => x.id === id) || null;
  function putSaved(list) { S.settings.w11sSaved = list; saveSettings(); if (typeof renderSide === "function") renderSide(); }
  /** Add a saved search ({name, q, where: all | zk, pinned}) to settings.w11sSaved. @returns {object} the saved entry */
  function addSaved(f) { const x = { id: typeof newId === "function" ? newId() : "s" + Date.now().toString(36), name: String(f.name || f.q).slice(0, 80), q: String(f.q || ""), where: f.where === "zk" ? "zk" : "all", pinned: !!f.pinned, updatedAt: Date.now() }; putSaved(saved().concat([x])); return x; }
  function patchSaved(id, patch) { putSaved(saved().map(x => (x.id === id ? Object.assign({}, x, patch, { updatedAt: Date.now() }) : x))); }
  function delSaved(id) { putSaved(saved().filter(x => x.id !== id)); }
  W.searches = { list: saved, add: addSaved, patch: patchSaved, del: delSaved };
  ROUTES.push(route => {
    const m = /^w11s-s-(.+)$/.exec(String(route || "")); if (!m) return null; const x = savedById(m[1]); if (!x) return null;
    return { kind: "w11s-saved", sid: x.id, title: x.name, noQuickAdd: true, headKey: x.updatedAt + ":" + x.pinned, get actions() { return `<button class="btn sm" data-act="w11s-pin" data-v="${esc(x.id)}" aria-pressed="${!!x.pinned}">${ic("w11spin")}${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}</button><button class="btn sm" data-act="w11s-del" data-v="${esc(x.id)}">${ic("x")}<span>${esc(IT("del", "Delete"))}</span></button>`; } };
  });
  /** The results of a saved search for its own page: slip-box results for a zk search, else notes and pages then tasks. */
  function savedResultsHTML(x) {
    const q = x.q; if (!String(q).trim()) return "";
    if (x.where === "zk" && window.ZK && ZK.index) { const h = window.zkResultsHTML(q, {}, { noteRow: ZK.noteRow }); return `<div class="group"><div class="group-h">${esc(IT("slipBox", "Slip box"))}</div>${h || ""}</div>`; }
    const g = notesGroupHTML(q, 50); const P = plan(q); let th = "";
    if (P.tasks !== "none") { const ts = taskHits(q); th = `<div class="group w11s-tasks"><div class="group-h">${esc(IT("tasks", "Tasks"))}<span class="n">${ts.length}</span></div>${ts.length ? (typeof listHTML === "function" ? listHTML(ts, { showStatus: true }) : "") : `<p class="muted w11s-small">${esc(IT("noResults", "No results"))}</p>`}</div>`; }
    return (g.html || (P.c ? errHTML(P.c) : "")) + th;
  }
  BODY["w11s-saved"] = m => {
    const x = savedById(m.sid); if (!x) return "";
    return `<div class="w11s-sbar"><label class="lbl w11s-qlbl">${esc(IT("query", "Query"))}<input id="w11s-sq" class="ctl mono" value="${esc(x.q)}" data-v="${esc(x.id)}" aria-label="${esc(IT("query", "Query"))}"></label><button class="btn sm" data-act="w11s-syntax">${ic("search")}${esc(IT("syntax", "Search syntax"))}</button></div><div id="w11s-sres">${savedResultsHTML(x)}</div>`;
  };
  let sqT = null;
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "w11s-sq") return; const el = e.target; clearTimeout(sqT);
    sqT = setTimeout(() => { const x = savedById(el.dataset.v); if (!x) return; const box = $q("#w11s-sres"); const tmp = Object.assign({}, x, { q: el.value }); if (box) box.innerHTML = savedResultsHTML(tmp); }, 120);
  });
  document.addEventListener("change", e => { if (!e.target || e.target.id !== "w11s-sq") return; const x = savedById(e.target.dataset.v); if (x && e.target.value.trim() && e.target.value !== x.q) patchSaved(x.id, { q: e.target.value.trim() }); });
  /** The Save search dialog for the current query (the search page's, or the slip box's); toasts when there is no query. */
  function saveModal(where) {
    const q = where === "zk" ? String(S.ui.zkQ || "") : String(S.search || ""); if (!q.trim()) { toast(IT("nothingToSave", "Type a search first.")); return; }
    openModal(`<h2>${esc(IT("save", "Save search"))}</h2><form data-form="w11s-save" class="stack"><input type="hidden" name="where" value="${where === "zk" ? "zk" : "all"}"><label class="lbl">${esc(IT("name", "Name"))}<input class="ctl" name="name" value="${esc(q.slice(0, 60))}" required></label><label class="lbl">${esc(IT("query", "Query"))}<input class="ctl mono" name="q" value="${esc(q)}" required></label><label class="switch"><input type="checkbox" name="pinned" checked><span>${esc(IT("pin", "Pin to the sidebar"))}</span></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("saveBtn", "Save"))}</button></div></form>`);
  }
  ACT["w11s-save"] = (el, e, c) => saveModal(c.v);
  ACT["form:w11s-save"] = f => { const fd = new FormData(f); const q = String(fd.get("q") || "").trim(); if (!q) return; const x = addSaved({ name: String(fd.get("name") || "").trim() || q, q, where: fd.get("where"), pinned: !!fd.get("pinned") }); closeModal(); toast(IT("savedOk", "Saved the search “{name}”.", { name: x.name })); };
  ACT["w11s-pin"] = (el, e, c) => { const x = savedById(c.v); if (!x) return; patchSaved(x.id, { pinned: !x.pinned }); if (typeof headKey !== "undefined") headKey = null; if (typeof render === "function") render(); if ($q(".w11s-manage")) manageModal(); };
  ACT["w11s-del"] = (el, e, c) => {
    if (el && el.dataset && el.dataset.armed !== "1") { el.dataset.armed = "1"; el.classList.add("danger"); const t = el.querySelector("span"); if (t) t.textContent = IT("delConfirm", "Confirm delete"); return; }
    const onIt = S.route === "w11s-s-" + c.v; delSaved(c.v); if (onIt) go(ZKon() ? "zk" : "inbox"); else if ($q(".w11s-manage")) manageModal();
  };
  ACT["w11s-run"] = (el, e, c) => { const x = savedById(c.v); if (!x) return; closeModal(); if (x.where === "zk" && ZKon()) { S.ui.zkQ = x.q; S.search = ""; go("zk"); return; } go("w11s-s-" + x.id); };
  /** The Saved searches dialog: run, pin / unpin and delete each. */
  function manageModal() {
    const l = saved();
    openModal(`<div class="w11s-manage"><h2>${esc(IT("savedTitle", "Saved searches"))}</h2>${l.length ? `<div class="stack">${l.map(x => `<div class="w11s-mrow"><button class="btn sm w11s-mrun" data-act="w11s-run" data-v="${esc(x.id)}"><b>${esc(x.name)}</b><span class="muted mono">${esc(x.q)}</span></button><button class="icon-btn sm ${x.pinned ? "on" : ""}" data-act="w11s-pin" data-v="${esc(x.id)}" aria-pressed="${!!x.pinned}" aria-label="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}" title="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}">${ic("w11spin")}</button><button class="btn sm" data-act="w11s-del" data-v="${esc(x.id)}"><span>${esc(IT("del", "Delete"))}</span></button></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noSaved", "No saved searches yet. Search, then choose Save search."))}</p>`}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  }
  ACT["w11s-manage"] = () => manageModal();
  SIDE_AFTER.push(side => {
    $qa('[data-nav-group="w11s"]', side).forEach(x => x.remove());
    const pins = saved().filter(x => x.pinned); if (!pins.length) return;
    const items = pins.map(x => (x.where === "zk" ? `<button class="nav" data-act="w11s-run" data-v="${esc(x.id)}">${ic("search")}<span class="t">${esc(x.name)}</span></button>` : navBtn("w11s-s-" + x.id, x.name, "search"))).join("");
    const h = navGroupHTML("w11s", IT("savedTitle", "Saved searches"), items, `<button data-act="w11s-manage" aria-label="${esc(IT("manage", "Manage saved searches"))}" title="${esc(IT("manage", "Manage saved searches"))}">${ic("sliders")}</button>`);
    const anchor = side.querySelector('[data-nav-group="filters"]') || side.querySelector('[data-nav-group="projects"]');
    if (anchor) anchor.insertAdjacentHTML("afterend", h); else side.insertAdjacentHTML("beforeend", h);
  });
  // Palette: every saved search is a Navigate entry, and the bibliography; after every other entry.
  PALETTE_PROVIDERS.push(Object.assign(() => saved().map(x => ({ w11s: true, group: "Navigate", label: x.name, hint: IT("savedOne", "Saved search"), run: () => ACT["w11s-run"](null, null, { v: x.id }) }))
    .concat([{ w11s: true, group: "Navigate", label: () => IT("bibTitle", "Bibliography"), hint: IT("setTitle", "Citations"), run: () => go("w11s-bib") }]), { order: 3 }));
  // The slip box: Save search, syntax help and saved-search chips in the search bar.
  if (BODY.zk) Layers.add("body:zk", (args, inner) => {
    const m = args[0]; const h = inner(args);
    try {
      if (!m || m.zk !== "zk") return h;
      const chips = saved().filter(x => x.where === "zk").map(x => `<button type="button" class="chip btnchip w11s-zchip" data-act="w11s-run" data-v="${esc(x.id)}" title="${esc(x.q)}">${ic("search")}${esc(x.name)}</button>`).join("");
      const tools = `<button type="button" class="btn sm" data-act="w11s-save" data-v="zk">${ic("w11spin")}<span>${esc(IT("save", "Save search"))}</span></button><button type="button" class="icon-btn sm" data-act="w11s-syntax" aria-label="${esc(IT("syntax", "Search syntax"))}" title="${esc(IT("syntax", "Search syntax"))}">?</button><button type="button" class="btn sm" data-act="nav" data-route="w11s-bib">${ic("w11sbook")}<span>${esc(IT("bibTitle", "Bibliography"))}</span></button>`;
      return h.replace(/(<div class="zk-bar">[\s\S]*?)(<\/div><div class="seg zk-seg")/, (m0, a, b) => a + tools + b.replace("</div>", "</div>" + (chips ? `<div class="w11s-zchips">${chips}</div>` : "")));
    } catch (e) { console.error(e); return h; }
  });

  /* ---------- syntax help ---------- */
  ACT["w11s-syntax"] = () => {
    const B = IT("hBoth", "Notes and tasks");
    const rows = [
      ["memory chunks", IT("hWord", "Every word must appear"), B], ['"working memory"', IT("hPhrase", "Exact phrase"), B], ["memory -roses", IT("hNot", "Leave out results with this word"), B],
      ["gardening OR expertise", IT("hOr", "Either term"), B], ["(a OR b) -c", IT("hGroup", "Group terms with parentheses"), B], ["#reading  tag:reading/books", IT("hTag", "Tag, nested tags included"), B],
      ["type:literature", IT("hType", "Note type: fleeting, literature, permanent, structure, note, page or task"), B], ['title:"smart notes"', IT("hTitle", "Words in the title"), B],
      ["in:notes  in:zk  in:pages  in:tasks", IT("hIn", "Where to search: notes and pages, slip-box notes, pages or tasks"), B],
      ["created:2026-11  modified:7d  created:2026-01-01..2026-03-31", IT("hDate", "Created or modified on a day, in a month or year, in the last 7 days, or in a range"), B],
      ["/chunk(s|ing)/", IT("hRegex", "Regular expression, case-insensitive; a slow pattern stops after a short time limit"), B],
      ["status:next  @phone  project:Home  due:<=7d", IT("hMw", "Mindwtr task terms"), IT("hTasks", "Tasks only")], ["priority >= 3 && dueDate < now+7d", IT("hVik", "Vikunja conditions"), IT("hTasks", "Tasks only")], ["cf.Stage = Done", IT("hCf", "Task properties"), IT("hTasks", "Tasks only")],
    ];
    openModal(`<div class="w11s-help"><h2>${esc(IT("syntax", "Search syntax"))}</h2><div class="w11s-tw"><table class="w11s-table"><thead><tr><th>${esc(IT("hCol1", "Type"))}</th><th>${esc(IT("hCol2", "Finds"))}</th><th>${esc(IT("hCol3", "Searches"))}</th></tr></thead><tbody>${rows.map(r => `<tr><td><code>${esc(r[0])}</code></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table></div><p class="muted w11s-small">${esc(IT("hWhere", "The search box, the Ctrl+K palette, the slip-box search and saved searches use this language. Saved filters keep the task filter syntax. A query with && or || or cf. searches tasks only; with parentheses, /regex/, title:, type:, in: or modified: it uses this language for tasks too, and task terms such as status: still work inside it."))}</p><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  };
  W._h = { $q, $qa, AF, ZKon }; // shared with js/notes/citations.js

  addStyle(`
  mark.w11s-hl{background:var(--accent-soft);color:inherit;border-radius:2px;padding:0 1px}
  .w11s-snip{font-size:12px;color:var(--muted);line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .w11s-hit{cursor:pointer;align-items:flex-start}.w11s-rel{order:9}.w11s-hic{display:inline-flex;margin:2px 8px 0 0;color:var(--muted)}
  .w11s-err{font-size:12px;color:var(--warn);margin:4px 0}.w11s-small{font-size:12px}
  .w11s-tools{display:inline-flex;gap:6px;flex-wrap:wrap}.search-sub .w11s-tools{margin-inline-start:6px}
  .w11s-psnip{font-size:11px;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11s-zchips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.w11s-zchip .i{width:12px;height:12px}
  .w11s-sbar{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin-bottom:10px}.w11s-qlbl{flex:1 1 240px;min-width:0}.w11s-qlbl input{width:100%}
  .w11s-manage .w11s-mrow{display:flex;gap:6px;align-items:center}.w11s-mrun{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;text-align:start}.w11s-mrun span{font-size:11px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11s-tw{overflow-x:auto;max-width:100%}.w11s-table{border-collapse:collapse;font-size:13px;width:100%}.w11s-table td,.w11s-table th{border-bottom:1px solid var(--line);padding:5px 6px;text-align:start;vertical-align:top}.w11s-table code{font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
  `);
  return W;
})();

/* ======================================================================
   Citations, start-up part (d-notes split). The Lazy group "cite" (js/notes/citations.js, js/notes/csl.js and
   js/notes/citation-styles.js; a core feature, no switch) loads when the browser is idle, at boot once the bibliography
   (settings.w11sBib) has references, and on first use. What stays here keeps its place in the registries: the bibliography
   model (lib, addItems, importText: the slip-box import takes .bib / CSL JSON synchronously), the slip-box import layers, the
   route and its BODY stub, Settings → Citations with its style picker, and stubs at the places of the group's page layer,
   AFTER entry and editor key handler (W11S.refsLayer / citeAfter / acKey once loaded).
   ====================================================================== */
(() => {
  if (!W11S) return;
  const W = W11S, IT = LXP("w11s.");
  const lib = () => (S.settings.w11sBib && typeof S.settings.w11sBib === "object" && !Array.isArray(S.settings.w11sBib) ? S.settings.w11sBib : {});
  const style = () => (S.settings.w11sStyle === "apa" || W11Bib.ext[S.settings.w11sStyle] ? S.settings.w11sStyle : "chicago");
  /** Merge references into the bibliography by id (an unchanged entry is skipped) and save the settings. @param {object[]} items CSL JSON items @returns {{found: number, added: number, updated: number}} */
  function addItems(items) {
    const cur = Object.assign({}, lib()); let added = 0, updated = 0; const t = Date.now();
    items.forEach(it => { if (!it || !it.id) return; const k = String(it.id); const prev = cur[k]; const nx = Object.assign({}, it, { id: k, updatedAt: t }); if (prev) { const a = Object.assign({}, prev), b = Object.assign({}, nx); delete a.updatedAt; delete b.updatedAt; if (JSON.stringify(a) === JSON.stringify(b)) return; updated++; } else added++; cur[k] = nx; });
    if (added || updated) { S.settings.w11sBib = cur; saveSettings(); }
    return { added, updated, total: Object.keys(cur).length };
  }
  /** Import BibTeX / CSL JSON text into the bibliography. @param {string} text @returns {{found: number, added: number, updated: number}} */
  function importText(text) { const items = W11Bib.parseAny(text); const r = addItems(items); r.found = items.length; return r; }
  const isBibFile = n => /\.(bib|bibtex|biblatex)$/i.test(n) || /\.json$/i.test(n);
  /** Toast the result of an import (how many references, or none found). @param {{found: number}} r */
  function importToast(r) { toast(r.found ? IT("imported", "{count, plural, one {Imported # reference} other {Imported # references}}.", { count: r.found }) : IT("importNone", "No references found in that file.")); }
  W.lib = lib; W.style = style; W.importText = importText; W.addItems = addItems; W.importToast = importToast;
  // ZK.importFiles([{name, text}]) and the slip-box import modal take .bib / CSL JSON files too.
  if (window.ZK && typeof ZK.importFiles === "function") {
    Layers.add("zk:importFiles", (args, inner) => { const files = args[0]; const bibs = (files || []).filter(f => f && f.name && f.text != null && isBibFile(f.name)); let r = null; if (bibs.length) { r = { found: 0, added: 0, updated: 0 }; bibs.forEach(f => { const x = importText(f.text); r.found += x.found; r.added += x.added; r.updated += x.updated; }); } W.lastBibImport = r; const rest = (files || []).filter(f => !bibs.includes(f)); return rest.length ? inner([rest]) : []; });
  }
  if (ACT["zk-import"]) Layers.add("act:zk-import", (args, inner) => { const r = inner(args); $$('#modalWrap input[type=file][data-act-change="zk-import-files"]:not([webkitdirectory])').forEach(i => { i.accept = (i.accept ? i.accept + "," : "") + ".bib,.json"; }); return r; });
  if (ACT["zk-import-files"]) Layers.add("act:zk-import-files", async (args, inner) => {
    const el = args[0]; const fs = [...((el && el.files) || [])]; const bibs = fs.filter(f => isBibFile(f.name)); if (!bibs.length) return inner(args);
    const r = { found: 0, added: 0, updated: 0 }; for (const f of bibs) { const x = importText(await f.text()); r.found += x.found; } importToast(r);
    const rest = fs.filter(f => !bibs.includes(f)); if (rest.length) return inner([{ files: rest, value: "" }]); if (el) el.value = ""; if (typeof closeModal === "function") closeModal();
  });
  const has = () => Object.keys(lib()).length > 0;
  Lazy.group("cite", { files: ["js/notes/citations.js", "js/notes/csl.js", "js/notes/citation-styles.js"], eager: "idle", eagerWhen: s => !!(s.w11sBib && Object.keys(s.w11sBib).length), kb: 63, area: "notes" });
  // with references the group loads at boot: an open page then draws its chips and References section
  whenReady(() => { if (has()) Lazy.load("cite").then(() => { if (/^page-/.test(S.route || "")) renderBody(); }, () => {}); });
  Lazy.act("cite", "w11s-refs-insert", "w11s-refs-copy", "w11s-refs-export", "w11s-cite-pop", "w11s-lit", "w11s-bibfile", "w11s-bibpaste", "w11s-bibdel",
    "w12n-csl-file", "w12n-csl-del", "w12n-csl-loc-del", "w12n-exp-pdf", "w12n-exp-docx");
  if (BODY["afp-page"]) Layers.add("body:afp-page", (args, inner) => (W.refsLayer && has() ? W.refsLayer(args, inner) : inner(args)));
  AFTER.push(m => { if (W.citeAfter) W.citeAfter(m); });
  window.addEventListener("keydown", e => { if (W.acKey) W.acKey(e); }, true);
  ACT["w11s-style"] = el => { S.settings.w11sStyle = el.value === "apa" || W11Bib.ext[el.value] ? el.value : "chicago"; saveSettings(); if (typeof renderBody === "function") renderBody(); };
  ROUTES.push(route => (route === "w11s-bib" ? { kind: "w11s-bib", title: IT("bibTitle", "Bibliography"), noQuickAdd: true } : null));
  Lazy.body("cite", "w11s-bib");
  if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.push({ id: "w11s", title: () => IT("setTitle", "Citations"), html: () => `<label>${esc(IT("style", "Citation style"))}<select class="ctl" data-act-change="w11s-style"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option></select></label><p class="muted">${esc(IT("count", "{count, plural, one {# reference} other {# references}}", { count: Object.keys(lib()).length }))}</p><div class="row-btns"><button type="button" class="btn sm" data-act="nav" data-route="w11s-bib">${ic("w11sbook")}${esc(IT("open", "Open bibliography"))}</button></div>` });
})();
