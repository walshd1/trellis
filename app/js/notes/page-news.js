"use strict";
/* Trellis: dated news posts under a page, newest first (docs/benchmarks/GAPS-INDUSTRY.md row D22).
 *
 * A line `[[news]]` (this page) or `[[news:<page id>]]` (that page, so a home page can show a team page's news) draws
 * a news block: the page's sub-pages as posts, newest first, each with its date, its title (a link) and the start of
 * its text; ten at first, "Show all" for the rest; "New post" makes a sub-page dated today and opens it.
 * A post's date is the new page field `postAt` ("YYYY-MM-DD"); a sub-page without one counts from the day it was
 * made. A page that is a post (it has `postAt`, or its parent has a news block) shows "Posted <date>" under its
 * title, where the date can be changed.
 * The slash command "News" adds the block for the page it is typed in. Published pages and exports leave the line
 * out (js/notes/docs-publish.js, src/lib/docmodel.js), as they do for other live blocks.
 * What loads it: the Lazy group "editor" (js/notes/editor-core.js). No start-up code.
 * Actions: pgn-new, pgn-all, pgn-date (change). API: AFP.news = {LIMIT, newsOf(line), excerpt(md, max?), dayOf(page), postsOf(pid), isPost(page), newPost(pid)}.
 * Strings: pgn.* (lazy). Tests: test/industry-gaps.smoke.js (IG-64), test/industry-gaps.test.js (IGU-54).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("pgn."), LIMIT = 10;
  const NEWS_RE = /^\[\[news(?::([A-Za-z0-9_-]{1,64}))?\]\]$/;
  /** A news line read back: {pid} ("" for "this page"), or null. */
  const newsOf = line => { const m = NEWS_RE.exec(String(line || "").trim()); return m ? { pid: m[1] || "" } : null; };
  /** The start of a page's text as plain words: headings, code, tables, rules, images and block lines are passed over. */
  function excerpt(md, max = 220) {
    let code = false; const out = [];
    for (const ln of String(md || "").split("\n")) {
      if (/^\s*(?:```|~~~)/.test(ln)) { code = !code; continue; }
      if (code || /^\s*(?:#{1,6} |\||!\[|\[\[|<|---+\s*$|\*\*\*+\s*$)/.test(ln)) continue;
      const t = WikiLinks.inlinePlain(ln.replace(/^\s*(?:>\s?)+/, "").replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")).replace(/\s+/g, " ").trim();
      if (t) out.push(t); if (out.join(" ").length >= max) break;
    }
    const s = out.join(" "); if (s.length <= max) return s;
    const cut = s.slice(0, max), sp = cut.lastIndexOf(" "); return (sp > max * 0.6 ? cut.slice(0, sp) : cut) + "…"; // end on a whole word
  }
  const iso = ms => { const d = new Date(ms || 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  /** The day a post counts from: its `postAt`, else the day the page was made. */
  const dayOf = p => (/^\d{4}-\d{2}-\d{2}$/.test(String(p.postAt || "")) ? p.postAt : iso(p.createdAt));
  /** A page's posts (its sub-pages, not the trashed or archived ones), newest first; equal days: the later made first. */
  const postsOf = pid => AFP._h.children(pid).filter(p => !p.deletedAt).sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || (b.createdAt || 0) - (a.createdAt || 0));
  const hasNews = p => !!p && String(p.body || "").split("\n").some(l => { const n = newsOf(l); return !!n && (!n.pid || n.pid === p.id); });
  /** Whether a page is a post: it has a post date, or its parent shows its sub-pages as news. */
  const isPost = p => !!p && !p.deletedAt && (!!p.postAt || (!!p.parentId && hasNews(AFP.get(p.parentId))));
  /** A new post under a page, dated today, opened. @returns {object | null} the new page */
  function newPost(pid) { const par = AFP.get(pid); if (!par || par.deletedAt || par.noSubs) return null; /* a page that takes no sub-pages has no posts */ const p = AFP.create({ title: T("newPost", "New post"), parentId: par.id }); AFP.update(p.id, { postAt: today() }); go("page-" + p.id); return p; }
  const routePid = () => (/^page-([A-Za-z0-9_-]+)/.exec(String(S.route)) || [])[1] || "";
  const showAll = new Set(); // page ids whose block shows every post (until the app is reloaded)
  /** The inside of a news block for a page. */
  function inner(pid) {
    const par = AFP.get(pid); if (!par || par.deletedAt) return html`<p class="muted">${T("gone", "This news block's page is gone.")}</p>`;
    const all = postsOf(par.id), list = showAll.has(par.id) ? all : all.slice(0, LIMIT);
    return html`<div class="hstack pgn-head"><b>${T("title", "News")}</b>${par.id === routePid() ? "" : html`<button type="button" class="chip" data-act="nav" data-route="page-${par.id}">${AFP.titleOf(par)}</button>`}<button type="button" class="btn sm" data-act="pgn-new" data-v="${par.id}">${T("newPost", "New post")}</button></div>
      ${list.length ? list.map(p => html`<article class="pgn-post"><button type="button" class="pgn-t" data-act="nav" data-route="page-${p.id}">${AFP.titleOf(p)}</button><time class="muted" datetime="${dayOf(p)}">${fmtDate(dayOf(p))}</time><p>${excerpt(p.body)}</p></article>`) : html`<p class="muted">${T("none", "No posts yet.")}</p>`}
      ${all.length > list.length ? html`<button type="button" class="btn sm" data-act="pgn-all" data-v="${par.id}">${T("all", "Show all {n} posts", { n: all.length })}</button>` : ""}`;
  }
  AFE.registerBlock({ id: "news", line: NEWS_RE, render: md => { const n = newsOf(md) || { pid: "" }, pid = n.pid || routePid(); return String(html`<div class="pgn" data-pgn="${pid}">${inner(pid)}</div>`); } });
  AFE.registerSlash({ id: "pgn-news", label: () => T("title", "News"), keywords: "news blog posts announcements updates feed dated", icon: "📰", run: st => { const d = st.ed.closest("[data-afp-doc]"), k = d ? d.getAttribute("data-afp-doc") || "" : ""; AFE.insertHTML(st, AFE.mdToHtml(k && !k.startsWith("t:") ? `[[news:${k}]]` : "[[news]]")); } });
  Object.assign(ACT, {
    "pgn-new": (el, e, c) => { newPost(c.v); },
    "pgn-all": (el, e, c) => { showAll.add(c.v); const box = el.closest(".pgn"); if (box) box.innerHTML = String(inner(c.v)); },
    "pgn-date": (el, e, c) => { if (/^\d{4}-\d{2}-\d{2}$/.test(el.value)) AFP.update(c.v, { postAt: el.value }); },
  });
  AFP.headExtras.push((p, kind) => (kind === "pages" && isPost(p) ? html`<label class="muted pgn-date">${T("posted", "Posted")} <input type="date" class="ctl sm" value="${dayOf(p)}" data-act-change="pgn-date" data-v="${p.id}" ${p.locked ? "disabled" : ""}></label>` : ""));
  AFP.news = { LIMIT, newsOf, excerpt, dayOf, postsOf, isPost, newPost };
  addStyle(`.pgn{border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:8px 0}.pgn-head{gap:8px;align-items:center;margin-bottom:6px}.pgn-head .btn{margin-inline-start:auto}
  .pgn-post{padding:8px 0;border-top:1px solid var(--line)}.pgn-post p{margin:2px 0 0}.pgn-t{display:block;border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--accent);cursor:pointer;text-align:start}.pgn-t:hover{text-decoration:underline}
  .pgn-date{display:inline-flex;gap:6px;align-items:center}`);
})();
