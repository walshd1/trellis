/* Trellis wave 11 — notes (builder A, prefix w11n). Tests: test/wave11-notes.smoke.js (W11N-xx), test/wave11-notes.test.js (W11N-Uxx).
 * Reference behaviour from Obsidian (Templates, Daily notes, wikilinks, heading / block links, embeds, aliases), Zettlr and The
 * Archive, written from product knowledge in our own words. No code copied from any of them.
 *
 *   1. Templates and daily notes. A template is an ordinary page under the workspace's "Templates" page (page.tplBox = true);
 *      page.tpl = {types: ["fleeting"|"literature"|"permanent"|"structure"], daily: bool} makes it the default for new slip-box
 *      notes of those types (js/notes/zettel.js createNote calls W11N.typeBody) or for daily notes. Variables: {{date}}, {{time}},
 *      {{title}}, {{id}}, {{date:FORMAT}}, {{time:FORMAT}} (YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A a ww, [literal]),
 *      {{cursor}} (where the caret goes; stored as U+2063 until the page opens). Daily notes are pages under "Daily notes"
 *      (page.dailyBox = {fmt}) with page.daily = "YYYY-MM-DD"; they show previous / next day, a calendar picker and that
 *      day's completed and planned tasks (GTD tie-in). Route w11n-day-<date> shows a day that has no note yet.
 *      Everything lives in pages, so templates, defaults and daily notes sync, back up and follow workspaces like pages.
 *   2. Inline [[ autocomplete in pages (replaces the modal picker of js/notes/pages.js): fuzzy search of titles, note IDs and
 *      aliases; arrows + Enter pick, Tab completes to "Title#" for headings; "Create note" makes a slip-box note in
 *      Zettelkasten mode (a page otherwise). Unresolved [[links]] show as dashed chips; a click creates the note.
 *   3. [[Note#Heading]] / [[Note#^blockid]] links (scroll to and flash the target), # / #^ autocomplete, ![[Note]],
 *      ![[Note#Heading]], ![[Note#^id]] transclusion (live, read-only, "Open source", cycle and depth guard).
 *      Link forms written by the picker: [[ID Title#Heading]] for notes in Zettelkasten mode, [[page:<id>#Heading|Title]] for pages.
 *   4. Alias editor in the note panel (page.zk.aliases).
 *   5. Paragraph / heading alignment lives in js/notes/editor.js (<!-- align:x -->).
 */
"use strict";
const W11NCore = (() => {
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); };
  const name = (d, lang, o) => { try { return d.toLocaleDateString(lang || "en", o); } catch (e) { return d.toLocaleDateString("en", o); } };
  /** Moment-style date format: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A a ww; [text] is literal. */
  function formatDate(d, fmt, lang) {
    if (!(d instanceof Date) || isNaN(d)) return "";
    return String(fmt || "YYYY-MM-DD").replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A|a|ww/g, (t, lit) => {
      if (lit !== undefined) return lit;
      const h = d.getHours();
      switch (t) {
        case "YYYY": return pad(d.getFullYear(), 4); case "YY": return pad(d.getFullYear() % 100);
        case "MMMM": return name(d, lang, { month: "long" }); case "MMM": return name(d, lang, { month: "short" });
        case "MM": return pad(d.getMonth() + 1); case "M": return String(d.getMonth() + 1);
        case "DD": return pad(d.getDate()); case "D": return String(d.getDate());
        case "dddd": return name(d, lang, { weekday: "long" }); case "ddd": return name(d, lang, { weekday: "short" });
        case "HH": return pad(h); case "H": return String(h); case "hh": return pad(h % 12 || 12); case "h": return String(h % 12 || 12);
        case "mm": return pad(d.getMinutes()); case "ss": return pad(d.getSeconds());
        case "A": return h < 12 ? "AM" : "PM"; case "a": return h < 12 ? "am" : "pm"; case "ww": return pad(isoWeek(d));
      }
      return t;
    });
  }
  const CUR = "⁣";
  /** Expand template variables. ctx = {date: Date, title, id, lang}. Returns {text (without the cursor), marked (with U+2063
   * where {{cursor}} was), cursor (index in text or -1)}. Unknown {{names}} stay as they are. */
  function expand(tpl, ctx = {}) {
    const d = ctx.date instanceof Date ? ctx.date : new Date(); let curDone = false;
    const marked = String(tpl || "").replace(/⁣/g, "").replace(/\{\{\s*(date|time|title|id|cursor)(?:\s*:\s*([^}]*?))?\s*\}\}/gi, (m, k, f) => {
      k = k.toLowerCase();
      if (k === "date") return formatDate(d, f || "YYYY-MM-DD", ctx.lang);
      if (k === "time") return formatDate(d, f || "HH:mm", ctx.lang);
      if (k === "title") return String(ctx.title || "");
      if (k === "id") return String(ctx.id || "");
      if (curDone) return ""; curDone = true; return CUR;
    });
    return { text: marked.replace(CUR, ""), marked, cursor: marked.indexOf(CUR) };
  }
  const FOLD = new Map(); // fold() runs for every title on every key of the [[ picker: memoised (w12n)
  const fold = s => { s = String(s || ""); let v = FOLD.get(s); if (v === undefined) { v = s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); if (FOLD.size > 50000) FOLD.clear(); FOLD.set(s, v); } return v; };
  /** Fuzzy score of query q against s (higher is better; -1 = no match): prefix > word start > substring > subsequence. */
  function fuzzy(q, s) {
    q = fold(q).trim(); s = fold(s); if (!q) return 1; if (!s) return -1;
    const i = s.indexOf(q);
    if (i === 0) return 1000 - Math.min(200, s.length);
    if (i > 0) return (/[\s\-_/.(]/.test(s[i - 1]) ? 850 : 700) - Math.min(100, i) - Math.min(100, s.length) / 4;
    let si = 0, last = -1, score = 400;
    for (const ch of q) {
      if (ch === " ") continue; const j = s.indexOf(ch, si); if (j < 0) return -1;
      if (last >= 0) score -= Math.min(15, j - last - 1) * 4; if (j === 0 || /[\s\-_/.(]/.test(s[j - 1])) score += 10;
      last = j; si = j + 1;
    }
    score -= Math.min(200, s.length) / 4; return score >= 120 ? score : -1; // scattered letters are no match
  }
  /** "Note#Heading|alias" → {base, heading, block, alias, frag}. "Note#^ab12" → block "ab12". Nested #a#b keeps the last part. */
  function splitTarget(inner) {
    const s = String(inner || ""); const bar = s.indexOf("|"); const tgt = (bar < 0 ? s : s.slice(0, bar)).trim(); const alias = bar < 0 ? "" : s.slice(bar + 1).trim();
    const hash = tgt.indexOf("#"); const base = (hash < 0 ? tgt : tgt.slice(0, hash)).trim(); const frag = hash < 0 ? "" : tgt.slice(hash + 1).trim();
    const block = /^\^([A-Za-z0-9-]+)$/.test(frag) ? frag.slice(1) : ""; const heading = block ? "" : frag.split("#").pop().trim();
    return { base, heading, block, alias, frag };
  }
  const inlinePlain = s => String(s || "").replace(/<!--[\s\S]*?-->/g, "").replace(/\s\^[a-z0-9]{4,12}\s*$/, "").replace(/\[\[(?:page:[^|\]]*\|)?([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m, a, b) => b || a).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~=]|<\/?[a-z][^>]*>/gi, "").replace(/‏|‎/g, "").trim();
  /** Comparable form of a heading (case, spacing, marks, block id and alignment comment ignored). */
  const normH = s => fold(inlinePlain(s)).replace(/\s+/g, " ").trim();
  /** Headings outside code: [{level, text, line}]. */
  function headingsOf(body) {
    const out = []; let code = false;
    String(body || "").split("\n").forEach((ln, i) => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return; } if (code) return; const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(ln); if (m) out.push({ level: m[1].length, text: inlinePlain(m[2]), line: i }); });
    return out;
  }
  /** The section under a heading (the heading line included), up to the next heading of the same or a higher level; null when missing. */
  function sectionOf(body, heading) {
    const L = String(body || "").split("\n"); const want = normH(heading); let code = false, start = -1, lvl = 0;
    for (let i = 0; i < L.length; i++) {
      if (/^\s*(```|~~~)/.test(L[i])) { code = !code; continue; } if (code) continue;
      const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(L[i]); if (!m) continue;
      if (start < 0) { if (normH(m[2]) === want) { start = i; lvl = m[1].length; } }
      else if (m[1].length <= lvl) return L.slice(start, i).join("\n").replace(/\n+$/, "");
    }
    return start < 0 ? null : L.slice(start).join("\n").replace(/\n+$/, "");
  }
  const LIST = /^(\s*)(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?/;
  /** Linkable blocks: paragraphs, list items and headings outside code, fences, tables and HTML: [{line, text, bid, kind}]. */
  function blocksOf(body) {
    const L = String(body || "").split("\n"); const out = []; let code = false, para = null;
    const close = () => { if (para) { out.push(para); para = null; } };
    L.forEach((ln, i) => {
      if (/^\s*(```|~~~|\$\$)/.test(ln)) { close(); code = !code; return; } if (code) return;
      if (!ln.trim() || /^\s*(\||<|:::|---\s*$|!\[\[|\[\[(page|view|toc))/.test(ln)) { close(); return; }
      const bm = /\s\^([a-z0-9]{4,12})\s*$/.exec(ln); const bid = bm ? bm[1] : "";
      if (/^#{1,6}\s/.test(ln) || LIST.test(ln)) { close(); out.push({ line: i, text: inlinePlain(ln.replace(/^#{1,6}\s+/, "").replace(LIST, "")), bid, kind: /^#/.test(ln) ? "heading" : "item" }); return; }
      const t = inlinePlain(ln.replace(/^\s*>\s?/, ""));
      if (!para) para = { line: i, text: t, bid, kind: "para" }; else { para.line = i; para.text += " " + t; para.bid = bid; }
      if (bid) close();
    });
    close(); return out.filter(b => b.text);
  }
  /** The Markdown of the block with ^bid (its ^id removed); a list item brings its nested lines. null when missing. */
  function blockOf(body, bid) {
    const L = String(body || "").split("\n"); const re = new RegExp("\\s\\^" + String(bid).replace(/[^A-Za-z0-9-]/g, "") + "\\s*$"); let code = false;
    for (let i = 0; i < L.length; i++) {
      if (/^\s*(```|~~~)/.test(L[i])) { code = !code; continue; } if (code || !re.test(L[i])) continue;
      const strip = s => s.replace(re, "");
      const lm = LIST.exec(L[i]);
      if (lm) { const ind = lm[1].length; const out = [strip(L[i]).slice(ind)]; for (let j = i + 1; j < L.length && L[j].trim() && /^\s*/.exec(L[j])[0].length > ind; j++) out.push(L[j].slice(ind)); return out.join("\n"); }
      if (/^#{1,6}\s/.test(L[i])) return strip(L[i]);
      let a = i; while (a > 0 && L[a - 1].trim() && !/^\s*(#{1,6}\s|```|~~~)/.test(L[a - 1]) && !LIST.test(L[a - 1])) a--;
      return L.slice(a, i).concat(strip(L[i])).join("\n");
    }
    return null;
  }
  /** Add " ^bid" to the line of a block (before nothing else; a block id is always last). */
  function addBid(body, line, bid) { const L = String(body || "").split("\n"); if (!L[line] || /\s\^[a-z0-9]{4,12}\s*$/.test(L[line])) return body; L[line] = L[line].replace(/\s+$/, "") + " ^" + bid; return L.join("\n"); }
  const cleanT = s => String(s || "").replace(/[[\]|#^\n]/g, " ").replace(/\s+/g, " ").trim();
  return { formatDate, expand, CUR, fuzzy, fold, splitTarget, normH, headingsOf, sectionOf, blocksOf, blockOf, addBid, cleanT, inlinePlain };
})();

const W11N = (() => {
  if (typeof window === "undefined" || typeof document === "undefined" || typeof S === "undefined" || typeof ACT === "undefined" || typeof AFP === "undefined" || !AFP.create) return { core: W11NCore };
  const C = W11NCore;
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w11n." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W11N = { core: C, test: {} };
  const $q = (s, r) => (r || document).querySelector(s);
  const $qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const ZKo = () => (window.ZK && typeof ZK.on === "function" ? ZK : null);
  const zkOn = () => { const z = ZKo(); return !!(z && z.on()); };
  const isNote = p => !!(p && p.zk && !p.zk.box && p.zk.id && !p.deletedAt);
  const titleOf = p => (AFP.titleOf ? AFP.titleOf(p) : (p && p.title) || "");
  const lang = () => { try { return (typeof I18n !== "undefined" && I18n.lang) || document.documentElement.lang || "en"; } catch (e) { return "en"; } };
  const now = () => (typeof wallNow === "function" ? wallNow() : new Date());
  const pad = n => String(n).padStart(2, "0");
  const ymdOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dateOfYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const todayYmd = () => (typeof today === "function" ? today() : ymdOf(now()));
  const shiftDay = (s, n) => { const d = dateOfYmd(s); d.setDate(d.getDate() + n); return ymdOf(d); };
  const TYPES = ["fleeting", "literature", "permanent", "structure"];
  const AT = (k, fb) => (typeof LX === "function" ? LX("afp." + k, fb) : fb); // reuse js/notes/pages.js strings
  const ZT = (k, fb) => (typeof LX === "function" ? LX("zk." + k, fb) : fb); // reuse js/notes/zettel.js strings
  const typeLabel = t => ({ fleeting: ZT("tFleeting", "Fleeting"), literature: ZT("tLiterature", "Literature"), permanent: ZT("tPermanent", "Permanent"), structure: ZT("tStructure", "Structure") }[t] || t);
  const flush = () => { if (window.W9P && W9P.flush) W9P.flush(); };
  const curPid = () => (/^page-(.+)$/.exec(String(S.route || "")) || [])[1] || null;
  if (typeof ICONS === "object") Object.assign(ICONS, { w11nday: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3v3H8z"/>' });

  /* ======================================================================
     1. TEMPLATES
     ====================================================================== */
  const pagesNow = () => AFP.pages();
  /** The open workspace's container page for templates / daily notes (made on first use, collapsed in the tree). */
  function boxOf(flag, title, icon, init) {
    let b = pagesNow().find(p => p[flag]);
    if (!b) { b = AFP.create({ title, icon }); AFP.update(b.id, { [flag]: init }); if (S.ui.expanded) S.ui.expanded["pg-" + b.id] = false; }
    return b;
  }
  const tplBox = () => boxOf("tplBox", IT("tplBox", "Templates"), "📋", true);
  const dailyBox = () => boxOf("dailyBox", IT("dailyBox", "Daily notes"), "📅", { fmt: "YYYY-MM-DD" });
  const findBox = flag => pagesNow().find(p => p[flag]) || null;
  /** Template pages: the live children of the Templates page. */
  function templates() { const b = findBox("tplBox"); if (!b) return []; return pagesNow().filter(p => p.parentId === b.id).sort((a, c) => (a.order ?? 1e15) - (c.order ?? 1e15) || (a.createdAt || 0) - (c.createdAt || 0)); }
  const isTpl = p => { const b = p && p.parentId ? AFP.get(p.parentId) : null; return !!(b && b.tplBox && !p.deletedAt); };
  const tplFor = type => templates().find(t => t.tpl && Array.isArray(t.tpl.types) && t.tpl.types.includes(type)) || null;
  const dailyTpl = () => templates().find(t => t.tpl && t.tpl.daily) || null;
  /** Make template `tid` the default for `what` ("daily" or a note type); "" clears it. Only one template holds each default. */
  function setDefault(what, tid) {
    templates().forEach(t => {
      const tp = Object.assign({ types: [], daily: false }, t.tpl || {}); let types = (tp.types || []).slice(); let daily = !!tp.daily;
      if (what === "daily") daily = t.id === tid; else { types = types.filter(x => x !== what); if (t.id === tid) types.push(what); }
      if (daily !== !!tp.daily || types.join() !== (tp.types || []).join()) AFP.update(t.id, { tpl: { types, daily } }, true);
    });
    flush();
  }
  const ctxFor = (o = {}) => ({ date: o.date || now(), title: o.title || "", id: o.id || "", lang: lang() });
  /** Body for a new slip-box note of `type` from its default template ("" when there is none). Called by js/notes/zettel.js. */
  function typeBody(type, o = {}) { const t = tplFor(type); return t ? C.expand(t.body || "", ctxFor(o)).marked : ""; }
  /** Create a page or slip-box note from a template and open it. o = {title, kind: "page"|"note", type}. */
  function newFromTemplate(tid, o = {}) {
    const t = AFP.get(tid); const title = String(o.title || "").trim().slice(0, 300); let p;
    if (o.kind === "note" && zkOn()) { p = ZK.createNote({ title, type: TYPES.includes(o.type) ? o.type : "permanent", body: "" }); }
    else p = AFP.create({ title, parentId: o.parentId || null });
    const body = t ? C.expand(t.body || "", ctxFor({ title, id: p.zk && p.zk.id ? p.zk.id : p.id })).marked : "";
    AFP.update(p.id, { body }); flush();
    go("page-" + p.id); return p;
  }
  const STARTERS = () => [
    { name: IT("stFleeting", "Fleeting note"), types: ["fleeting"], body: "{{date}} {{time}}\n\n{{cursor}}" },
    { name: IT("stLiterature", "Literature note"), types: ["literature"], body: `## ${IT("stSource", "Source")}\n\n- ${IT("stAuthor", "Author")}: \n- ${IT("stTitle", "Title")}: \n\n## ${IT("stOwnWords", "In my own words")}\n\n{{cursor}}` },
    { name: IT("stPermanent", "Permanent note"), types: ["permanent"], body: `{{cursor}}\n\n## ${IT("stRelated", "Related notes")}\n\n- ` },
    { name: IT("stStructure", "Structure note"), types: ["structure"], body: `## ${IT("stOverview", "Overview")}\n\n{{cursor}}\n\n## ${IT("stEntries", "Entry points")}\n\n- ` },
    { name: IT("stDaily", "Daily note"), daily: true, body: `## ${IT("stPlan", "Plan")}\n\n{{cursor}}\n\n## ${IT("stLog", "Log")}\n\n` },
    { name: IT("stMeeting", "Meeting"), body: `{{date:dddd D MMMM YYYY}}, {{time}}\n\n## ${IT("stNotes", "Notes")}\n\n{{cursor}}\n\n## ${IT("stActions", "Actions")}\n\n- [ ] ` },
  ];
  /** Add the starter templates (names that already exist are skipped); defaults go to types / daily notes that have none. */
  function addStarters() {
    const box = tplBox(); const have = new Set(templates().map(t => titleOf(t).toLowerCase())); let n = 0;
    STARTERS().forEach(s => {
      if (have.has(s.name.toLowerCase())) return;
      const types = (s.types || []).filter(x => !tplFor(x)); const daily = !!s.daily && !dailyTpl();
      const p = AFP.create({ title: s.name, body: s.body, parentId: box.id, soon: true }); AFP.update(p.id, { tpl: { types, daily } }, true); n++;
    });
    flush(); return n;
  }
  W.templates = templates; W.tplBox = tplBox; W.typeBody = typeBody; W.setDefault = setDefault; W.newFromTemplate = newFromTemplate; W.addStarters = addStarters; W.tplFor = tplFor; W.dailyTpl = dailyTpl;

  /* ---------- {{cursor}}: put the caret where the template asked, then drop the marker ---------- */
  let pendCaret = null; // {pid, si, bi, off} when the title still needs a name first (a path, so editor re-mounts don't lose it)
  /** Caret position as {si: segment index, bi: top-level block index, off: characters before it in that block}. */
  function caretPath(r) {
    const c = r.startContainer; const el = c.nodeType === 1 ? c : c.parentElement; const ed = el && el.closest("[contenteditable=true]"); const seg = ed && ed.closest(".afp-seg"); if (!seg) return null;
    let blk = el; while (blk && blk.parentElement !== ed) blk = blk.parentElement; if (!blk) return null;
    const pre = document.createRange(); pre.setStart(blk, 0); pre.setEnd(c, r.startOffset);
    return { si: seg.dataset.afpI, bi: [...ed.children].indexOf(blk), off: pre.toString().length, empty: !blk.textContent.replace(/[\s\u200b]/g, "") };
  }
  function rangeAt(pid, path) {
    const ed = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg[data-afp-i="${CSS.escape(String(path.si))}"] [contenteditable=true]`); let blk = ed && ed.children[path.bi]; if (!ed) return null;
    if (path.empty && !(blk && blk.tagName === "P" && !blk.textContent.replace(/[\s\u200b]/g, ""))) { const p = document.createElement("p"); p.dir = "auto"; p.innerHTML = "<br>"; if (blk) blk.before(p); else ed.appendChild(p); blk = p; } // the empty line went away when the editor re-mounted
    if (!blk) return null;
    const r = document.createRange(); const w = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT); let t, pos = 0;
    while ((t = w.nextNode())) { if (pos + t.nodeValue.length >= path.off) { r.setStart(t, path.off - pos); r.collapse(true); return { ed, r }; } pos += t.nodeValue.length; }
    r.setStart(blk, 0); r.collapse(true); return { ed, r };
  }
  function placeCursor(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); if (!doc) return false;
    const eds = $qa(".afp-seg [contenteditable=true]", doc); let hit = null;
    for (const ed of eds) { const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let t; while ((t = w.nextNode())) { const i = t.nodeValue.indexOf(C.CUR); if (i >= 0) { hit = { ed, t, i }; break; } } if (hit) break; }
    if (!hit) { const p = AFP.get(pid); if (p && String(p.body || "").includes(C.CUR) && !eds.length) AFP.update(pid, { body: p.body.split(C.CUR).join("") }, true); return false; }
    hit.t.deleteData(hit.i, 1); const r = document.createRange(); r.setStart(hit.t, hit.i); r.collapse(true);
    const blk = hit.t.parentElement && hit.t.parentElement.closest("p,li,h1,h2,h3,h4,h5,h6,td,th,summary");
    if (blk && !blk.textContent.replace(/[\s​]/g, "") && !blk.querySelector("br,img,.afe-atom")) { hit.t.remove(); blk.appendChild(document.createElement("br")); r.setStart(blk, 0); r.collapse(true); } // an empty line needs a <br> to hold the caret
    const st = window.AFE && AFE.state ? AFE.state(hit.ed) : null; if (st && AFE.commit) AFE.commit(st); else hit.ed.dispatchEvent(new Event("input", { bubbles: true }));
    const p = AFP.get(pid); const ttl = $q(`[data-afp-title="${CSS.escape(pid)}"]`);
    if (p && !String(p.title || "").trim() && ttl) { pendCaret = Object.assign({ pid }, caretPath(r) || {}); setTimeout(() => ttl.focus(), 90); }
    else { setTimeout(() => { hit.ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, 90); }
    W.lastCursor = { pid, ok: true }; return true;
  }
  // Enter in the title of a page that waits for its caret: jump to the {{cursor}} place (js/notes/pages.js focuses the body first)
  document.addEventListener("keydown", e => {
    const el = e.target; if (!pendCaret || !el || !el.dataset || el.dataset.afpTitle !== pendCaret.pid || e.key !== "Enter") return;
    const pc = pendCaret; pendCaret = null; if (pc.bi == null) return; let typed = false;
    const mark = ev => { if (ev.target && ev.target.isContentEditable) typed = true; }; document.addEventListener("beforeinput", mark, true);
    const put = () => { if (typed) return; const x = rangeAt(pc.pid, pc); if (!x) return; if (document.activeElement !== x.ed) x.ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(x.r); };
    [0, 40, 120].forEach(ms => setTimeout(put, ms)); setTimeout(() => document.removeEventListener("beforeinput", mark, true), 400); // the editor may restore or re-mount first
  });

  /* ======================================================================
     2. DAILY NOTES
     ====================================================================== */
  const dayFmt = () => { const b = findBox("dailyBox"); return (b && b.dailyBox && b.dailyBox.fmt) || "YYYY-MM-DD"; };
  const dailyOf = date => pagesNow().find(p => p.daily === date) || null;
  function createDaily(date) {
    const box = dailyBox(); const d = dateOfYmd(date); const t = now(); d.setHours(t.getHours(), t.getMinutes(), 0, 0);
    const title = C.formatDate(d, dayFmt(), lang()) || date; const tp = dailyTpl();
    const p = AFP.create({ title, parentId: box.id }); const body = tp ? C.expand(tp.body || "", ctxFor({ date: d, title, id: p.id })).marked : "";
    AFP.update(p.id, { daily: date, body }); flush(); return p;
  }
  /** Open the daily note of `date` (create it with o.create); a day without a note opens the w11n-day view. */
  function openDay(date, o = {}) {
    if (!dateOfYmd(date)) return null; if (typeof closeModal === "function") closeModal();
    let p = dailyOf(date); if (!p && o.create) p = createDaily(date);
    go(p ? "page-" + p.id : "w11n-day-" + date); return p;
  }
  const openToday = () => openDay(todayYmd(), { create: true });
  /** That day's completed tasks and open tasks planned or due on it. */
  function dayTasks(date) {
    const ts = typeof all === "function" ? all() : Object.values(S.tasks).filter(t => !t.deletedAt);
    const open = t => (typeof isOpen === "function" ? isOpen(t) : t.status !== "done");
    const done = ts.filter(t => t.completedAt && !open(t) && ymdOf(new Date(t.completedAt)) === date).sort((a, b) => a.completedAt - b.completedAt);
    const planned = ts.filter(t => open(t) && (String(t.planned || "").slice(0, 10) === date || String(t.due || "").slice(0, 10) === date));
    return { done, planned };
  }
  const rowOf = t => (typeof rowHTML === "function" ? rowHTML(t) : `<div class="row" data-act="open" data-id="${esc(t.id)}">${esc(t.title)}</div>`);
  function dayTasksHTML(date) {
    const { done, planned } = dayTasks(date);
    const part = (h, ts, empty, k) => `<div class="w11n-dt-part" data-w11n-part="${k}"><h3>${esc(h)} <span class="muted">${ts.length}</span></h3>${ts.length ? `<div class="list">${ts.map(rowOf).join("")}</div>` : `<p class="muted w11n-small">${esc(empty)}</p>`}</div>`;
    return `<section class="w11n-daytasks" data-w11n-day="${esc(date)}">${part(IT("planned", "Planned for this day"), planned, IT("noPlanned", "No tasks planned or due on this day."), "planned")}${part(IT("completed", "Completed this day"), done, IT("noDone", "No tasks completed on this day."), "done")}</section>`;
  }
  function dayLabel(date) { const d = dateOfYmd(date); return d ? C.formatDate(d, "dddd D MMMM YYYY", lang()) : date; }
  function dayBarHTML(date) {
    const b = (act, v, label, inner, cls = "") => `<button type="button" class="btn sm ${cls}" data-act="${act}" data-v="${esc(v)}" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
    return `<div class="w11n-daybar" role="toolbar" aria-label="${esc(IT("dailyBox", "Daily notes"))}">${b("w11n-day", shiftDay(date, -1), IT("prevDay", "Previous day"), "‹", "w11n-prev")}<span class="w11n-daylbl">${esc(dayLabel(date))}</span>${b("w11n-day", shiftDay(date, 1), IT("nextDay", "Next day"), "›", "w11n-next")}${date !== todayYmd() ? b("w11n-today", "", IT("today", "Today's note"), esc(IT("todayShort", "Today"))) : ""}${b("w11n-cal", date.slice(0, 7), IT("calendar", "Pick a day"), ic("w11nday"))}</div>`;
  }
  /** Month grid: days with a daily note are marked; a click opens that day. */
  function calHTML(ym) {
    const first = dateOfYmd(ym + "-01"); const ws = S.settings.weekStart ?? 1; const lead = (first.getDay() - ws + 7) % 7; const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const have = new Set(pagesNow().filter(p => p.daily && String(p.daily).slice(0, 7) === ym).map(p => p.daily)); const T = todayYmd();
    const wd = [...Array(7)].map((_, k) => C.formatDate(new Date(2024, 0, 7 + ((k + ws) % 7)), "ddd", lang()));
    let cells = ""; for (let k = 0; k < lead; k++) cells += `<span class="w11n-cd out"></span>`;
    for (let d = 1; d <= days; d++) { const k = ym + "-" + pad(d); cells += `<button type="button" class="w11n-cd ${have.has(k) ? "has" : ""} ${k === T ? "now" : ""}" data-act="w11n-day" data-v="${k}" aria-label="${esc(dayLabel(k) + (have.has(k) ? " · " + IT("hasNote", "has a note") : ""))}">${d}</button>`; }
    const prev = ymdOf(new Date(first.getFullYear(), first.getMonth() - 1, 1)).slice(0, 7), next = ymdOf(new Date(first.getFullYear(), first.getMonth() + 1, 1)).slice(0, 7);
    return `<div class="w11n-cal" id="w11n-cal" data-ym="${ym}"><div class="w11n-cal-h"><button type="button" class="icon-btn sm" data-act="w11n-cal" data-v="${prev}" aria-label="${esc(AT("prevMonth", "Previous month"))}">‹</button><b>${esc(C.formatDate(first, "MMMM YYYY", lang()))}</b><button type="button" class="icon-btn sm" data-act="w11n-cal" data-v="${next}" aria-label="${esc(AT("nextMonth", "Next month"))}">›</button></div><div class="w11n-cal-g">${wd.map(x => `<span class="w11n-cw">${esc(x)}</span>`).join("")}${cells}</div></div>`;
  }
  function openCal(ym) {
    ym = /^\d{4}-\d{2}$/.test(ym || "") ? ym : todayYmd().slice(0, 7);
    const box = $q("#w11n-cal"); if (box && $q("#modalWrap") && !$q("#modalWrap").hidden) { box.outerHTML = calHTML(ym); return; }
    openModal(`<h2>${esc(IT("dailyBox", "Daily notes"))}</h2><p class="sub">${esc(IT("calSub", "Pick a day to open its note. Marked days already have one."))}</p>${calHTML(ym)}<div class="row-btns"><button class="btn" data-act="w11n-today">${esc(IT("today", "Today's note"))}</button><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  }
  ACT["w11n-day"] = (el, e, c) => openDay(c.v);
  ACT["w11n-day-new"] = (el, e, c) => openDay(c.v, { create: true });
  ACT["w11n-today"] = () => openToday();
  ACT["w11n-cal"] = (el, e, c) => openCal(c.v);
  ROUTES.push(route => { const m = /^w11n-day-(\d{4}-\d{2}-\d{2})$/.exec(String(route || "")); if (!m || !dateOfYmd(m[1])) return null; return { kind: "w11n-day", day: m[1], title: dayLabel(m[1]), noQuickAdd: true, headKey: "w11n" + m[1] }; });
  BODY["w11n-day"] = m => `<div class="w11n-dayv">${dayBarHTML(m.day)}<div class="card w11n-nonote"><p>${esc(IT("noNote", "There is no note for this day yet."))}</p><button type="button" class="btn primary" data-act="w11n-day-new" data-v="${esc(m.day)}">${ic("plus")}<span>${esc(IT("createDay", "Create the note"))}</span></button></div>${dayTasksHTML(m.day)}</div>`;
  W.openDay = openDay; W.openToday = openToday; W.dailyOf = dailyOf; W.dayTasks = dayTasks; W.openCal = openCal; W.dailyBox = dailyBox;

  /* ======================================================================
     3. LINK RESOLUTION, CHIPS, EMBEDS
     ====================================================================== */
  let PIX = null, PIXK = "";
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
  const SKIP = /^(view:|task:|project:|toc$)/i;
  const FILE_RE = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico|pdf|mp3|wav|ogg|m4a|flac|mp4|webm|mov|ogv|zip|docx?|xlsx?|pptx?|csv|txt|canvas)$/i;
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
  function linkifyDoc(doc) {
    if (!doc) return; const pid = doc.dataset.afpPage;
    $qa(".afp-seg", doc).forEach(seg => { const ed = $q(".afe-ed", seg) || seg; linkify(ed, { pid, chain: [pid + "#^"], depth: 0, editor: true }); refreshEmbeds(ed, pid); });
  }
  W.linkify = linkify; W.linkifyDoc = linkifyDoc; W.embedEl = embedEl;

  /* ---------- following a heading / block link ---------- */
  let pendJump = null;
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
    pendJump = h || b ? { pid, h, b } : null; go("page-" + pid);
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
     4. THE INLINE [[ PICKER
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
  const pidOf = ed => { const d = ed.closest(".afp-doc[data-afp-page]"); return d ? d.dataset.afpPage : null; };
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
  function subOf(p, via) {
    const bits = []; if (p.zk && p.zk.id && !p.zk.box) bits.push(String(p.zk.id)); if (via) bits.push(IT("viaAlias", "alias: {alias}", { alias: via }));
    if (!bits.length && p.parentId && AFP.get(p.parentId)) bits.push(titleOf(AFP.get(p.parentId)));
    return bits.join(" · ");
  }
  W.items = (q, pid) => items(q, pid).map(x => ({ kind: x.kind, label: x.label, sub: x.sub || "", id: x.p ? x.p.id : x.rw ? x.rw.id : null }));
  W.rankPages = rankPages;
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
  function pick() {
    if (!PK) return; const it = PK.items[PK.i]; if (!it || it.kind === "none") return; const st = PK;
    const c0 = caretCtx(); st.rr = c0 && c0.ed === st.ed ? rangeBack(c0.blk, c0.r, c0.q.length + 2) : null; // before anything else can move the caret
    let text = "";
    if (it.kind === "page") text = linkFor(it.p, "", st.pid);
    else if (it.kind === "heading") text = linkFor(it.p, it.heading, st.pid);
    else if (it.kind === "block") text = linkFor(it.p, "^" + ensureBid(it.p, it), st.pid);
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
    const lab = /\|([^\]]*)\]\]$/.exec(text); const chip = document.createElement("span"); chip.className = "afe-atom afe-tlink"; chip.contentEditable = "false"; chip.dataset.md = text; chip.textContent = lab ? lab[1] : text;
    const at = cr.cloneRange(); at.setStart(cr.startContainer, Math.max(0, cr.startOffset - 1)); at.collapse(true); at.insertNode(chip);
    const st2 = window.AFE && AFE.state ? AFE.state(ed) : null; if (st2) AFE.commit(st2); else ed.dispatchEvent(new Event("input", { bubbles: true }));
  }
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
  document.addEventListener("keydown", e => {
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
  }, true);
  document.addEventListener("input", e => { if (PK && e.target && e.target.closest && e.target.closest("[contenteditable=true]") === PK.ed) setTimeout(refresh, 0); });
  document.addEventListener("selectionchange", () => { if (PK) setTimeout(() => { if (PK) refresh(); }, 0); });
  document.addEventListener("focusout", e => { if (PK && e.target === PK.ed) setTimeout(() => { if (PK && document.activeElement !== PK.ed) close(); }, 0); }, true);

  /* ======================================================================
     5. PAGE CHROME: daily bar, day tasks, template panels, alias editor
     ====================================================================== */
  function aliasHTML(p) {
    const al = Array.isArray(p.zk.aliases) ? p.zk.aliases : [];
    return `<div class="w11n-alias" data-w11n-alias="${esc(p.id)}"><span class="w11n-al-l">${esc(IT("aliases", "Aliases"))}</span>${al.map(a => `<span class="chip w11n-al-chip">${esc(a)}<button type="button" class="w11n-al-x" data-act="w11n-alias-del" data-v="${esc(p.id)}" data-a="${esc(a)}" aria-label="${esc(IT("aliasDel", "Remove the alias {alias}", { alias: a }))}" title="${esc(IT("aliasDel", "Remove the alias {alias}", { alias: a }))}">×</button></span>`).join("")}<input class="ctl sm w11n-al-in" data-w11n-alias-in="${esc(p.id)}" placeholder="${esc(IT("aliasPh", "Add an alias"))}" aria-label="${esc(IT("aliasAdd", "Add an alias, then press Enter"))}" maxlength="120"></div>`;
  }
  function addAlias(pid, raw) {
    const p = AFP.get(pid); if (!isNote(p) || !ZKo()) return false; const a = C.cleanT(raw).slice(0, 120); if (!a) return false;
    const al = Array.isArray(p.zk.aliases) ? p.zk.aliases.slice() : [];
    if (al.some(x => String(x).toLowerCase() === a.toLowerCase()) || a.toLowerCase() === titleOf(p).trim().toLowerCase()) { toast(IT("aliasHave", "“{alias}” is already a name of this note.", { alias: a })); return false; }
    const other = resolveBase(a); if (other && other !== p) toast(IT("aliasClash", "“{alias}” already names another note; links keep going there first.", { alias: a }));
    al.push(a); ZK.setZk(pid, { aliases: al }); PIXK = ""; return true;
  }
  function delAlias(pid, a) { const p = AFP.get(pid); if (!isNote(p) || !ZKo()) return false; const al = (p.zk.aliases || []).filter(x => x !== a); ZK.setZk(pid, { aliases: al.length ? al : undefined }); PIXK = ""; return true; }
  W.addAlias = addAlias; W.delAlias = delAlias;
  ACT["w11n-alias-del"] = (el, e, c) => { delAlias(c.v, el.dataset.a); renderBody(); };
  const aliasCommit = el => { const pid = el.dataset.w11nAliasIn; if (!el.value.trim()) return; if (addAlias(pid, el.value)) { el.value = ""; renderBody(); setTimeout(() => { const n = $q(`[data-w11n-alias-in="${CSS.escape(pid)}"]`); if (n) n.focus(); }, 30); } };
  document.addEventListener("keydown", e => { const el = e.target; if (!el || !el.dataset || !el.dataset.w11nAliasIn || e.key !== "Enter" || e.isComposing) return; e.preventDefault(); aliasCommit(el); });
  document.addEventListener("change", e => { const el = e.target; if (el && el.dataset && el.dataset.w11nAliasIn) aliasCommit(el); });

  const VARS_HELP = () => IT("varsHelp", "Variables: {list}. {cursor} marks where the caret goes.", { list: "{{date}}, {{time}}, {{title}}, {{id}}, {{date:dddd D MMMM YYYY}}, {{time:HH:mm}}", cursor: "{{cursor}}" });
  function tplPanelHTML(p) {
    const tp = Object.assign({ types: [], daily: false }, p.tpl || {});
    const cb = (what, label, on) => `<label class="w11n-tpl-o"><input type="checkbox" data-act-change="w11n-tpl-def" data-v="${esc(p.id)}" data-what="${esc(what)}" ${on ? "checked" : ""}><span>${esc(label)}</span></label>`;
    return `<div class="card w11n-tplpanel" data-w11n-tpl="${esc(p.id)}"><b>${esc(IT("isTpl", "This page is a template"))}</b><p class="muted w11n-small">${esc(VARS_HELP())}</p><div class="w11n-tpl-opts"><span class="w11n-small muted">${esc(IT("useFor", "Use it for new:"))}</span>${zkOn() ? TYPES.map(t => cb(t, IT("typeNotes", "{type} notes", { type: typeLabel(t) }), (tp.types || []).includes(t))).join("") : ""}${cb("daily", IT("dailyBox", "Daily notes"), tp.daily)}</div><div class="hstack w11n-wrap"><button type="button" class="btn sm" data-act="w11n-tpl-use" data-v="${esc(p.id)}">${ic("plus")}<span>${esc(IT("newFromThis", "New page from this template"))}</span></button>${zkOn() ? `<button type="button" class="btn sm" data-act="w11n-tpl-use" data-v="${esc(p.id)}" data-kind="note">${ic("plus")}<span>${esc(IT("newNoteFromThis", "New note from this template"))}</span></button>` : ""}</div></div>`;
  }
  function tplBoxHTML() {
    const ts = templates();
    return `<div class="card w11n-tplpanel w11n-tplbox"><b>${esc(IT("tplBoxHead", "Templates for pages and notes"))}</b><p class="muted w11n-small">${esc(IT("tplBoxSub", "Each sub-page of this page is a template. Open one to choose what it is the default for."))} ${esc(VARS_HELP())}</p><div class="hstack w11n-wrap"><button type="button" class="btn sm" data-act="w11n-starters">${esc(IT("starters", "Add starter templates"))}</button><button type="button" class="btn sm" data-act="w11n-tpl-add">${ic("plus")}<span>${esc(IT("tplAdd", "New template"))}</span></button></div>${ts.length ? "" : `<p class="muted w11n-small">${esc(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page."))}</p>`}</div>`;
  }
  ACT["w11n-tpl-def"] = el => {
    const what = el.dataset.what; const holder = what === "daily" ? dailyTpl() : tplFor(what);
    setDefault(what, el.checked ? el.dataset.v : holder && holder.id !== el.dataset.v ? holder.id : ""); renderBody();
  };
  ACT["w11n-starters"] = () => { const n = addStarters(); toast(n ? IT("startersDone", "{count, plural, one {Added # template} other {Added # templates}}.", { count: n }) : IT("startersHave", "The starter templates are already there.")); renderBody(); };
  ACT["w11n-tpl-add"] = () => { const p = AFP.create({ title: IT("tplAdd", "New template"), parentId: tplBox().id }); go("page-" + p.id); };
  ACT["w11n-tpl-use"] = (el, e, c) => tplModal({ kind: el.dataset.kind === "note" ? "note" : "page", tid: c.v });
  ACT["w11n-tpl-open"] = () => { go("page-" + tplBox().id); };

  if (BODY["afp-page"]) BODY["afp-page"] = (orig => function (m) {
    let h = orig.apply(this, arguments);
    try {
      const p = AFP.get(m.pageId); if (!p || p.deletedAt) return h;
      let top = "", bottom = "";
      if (p.daily) { top += dayBarHTML(p.daily); bottom += dayTasksHTML(p.daily); }
      if (p.tplBox) top += tplBoxHTML(); else if (isTpl(p)) top += tplPanelHTML(p);
      if (top) h = h.replace(/<div class="afp-tools"/, m0 => top + m0);
      if (isNote(p) && zkOn() && h.includes('<div class="zk-tools"')) h = h.replace('<div class="zk-tools"', aliasHTML(p) + '<div class="zk-tools"');
      if (bottom) { const k = h.lastIndexOf("</article>"); if (k >= 0) h = h.slice(0, k) + bottom + h.slice(k); }
    } catch (e) { console.error(e); }
    return h;
  })(BODY["afp-page"]);
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page") return; const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(m.pageId)}"]`); if (!doc) return;
    try { linkifyDoc(doc); } catch (e) { console.error(e); }
    const p = AFP.get(m.pageId); if (p && String(p.body || "").includes(C.CUR)) setTimeout(() => placeCursor(m.pageId), 30);
    if (pendJump && pendJump.pid === m.pageId) { const j = pendJump; pendJump = null; setTimeout(() => jump(j.pid, j.h, j.b), 60); }
  });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (!seg) return; setTimeout(() => { const doc = seg.closest(".afp-doc[data-afp-page]"); if (doc && seg.isConnected && !seg.contains(document.activeElement)) { const ed = $q(".afe-ed", seg) || seg; linkify(ed, { pid: doc.dataset.afpPage, chain: [doc.dataset.afpPage + "#^"], depth: 0, editor: true }); } }, 0); });

  /* ======================================================================
     6. COMMANDS: new from template, insert template, palette, keys, sidebar, settings
     ====================================================================== */
  function tplModal(o = {}) {
    const ts = templates(); const zk = zkOn(); const kind = o.kind === "note" && zk ? "note" : "page";
    const kinds = [["page", IT("kindPage", "Page")]].concat(zk ? TYPES.map(t => ["note:" + t, IT("kindNote", "Slip-box note: {type}", { type: typeLabel(t) })]) : []);
    const sel = kind === "note" ? "note:" + ((o.tid && AFP.get(o.tid) && AFP.get(o.tid).tpl && (AFP.get(o.tid).tpl.types || [])[0]) || "permanent") : "page";
    openModal(`<h2>${esc(kind === "note" ? IT("newNoteTpl", "New note from a template") : IT("newPageTpl", "New page from a template"))}</h2><p class="sub">${esc(IT("tplSub", "Variables in the template are filled in: date, time, title and ID."))}</p>`
      + `<label>${esc(IT("titleLbl", "Title"))}<input class="ctl" id="w11n-tpl-title" autocomplete="off"></label>`
      + (zk ? `<label>${esc(IT("kindLbl", "Make a"))}<select class="ctl" id="w11n-tpl-kind">${kinds.map(([v, l]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` : "")
      + `<div class="stack w11n-tpl-list">${ts.length ? ts.map(t => `<button type="button" class="choice ${t.id === o.tid ? "on" : ""}" data-act="w11n-tpl-make" data-v="${esc(t.id)}"><b>${esc(titleOf(t))}</b><span>${esc(C.inlinePlain(String(t.body || "").split("\n").find(l => l.trim()) || "").slice(0, 80))}</span></button>`).join("") : `<p class="muted">${esc(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page."))}</p><button type="button" class="btn" data-act="w11n-starters-m">${esc(IT("starters", "Add starter templates"))}</button>`}</div>`
      + `<div class="row-btns"><button class="btn" data-act="close-modal">${esc(ZT("cancel", "Cancel"))}</button></div>`);
    setTimeout(() => { const t = $q("#w11n-tpl-title"); if (t) t.focus(); }, 30);
  }
  ACT["w11n-tpl-make"] = (el, e, c) => { const title = ($q("#w11n-tpl-title") || {}).value || ""; const k = ($q("#w11n-tpl-kind") || {}).value || "page"; closeModal(); newFromTemplate(c.v, k.startsWith("note:") ? { title, kind: "note", type: k.slice(5) } : { title, kind: "page" }); };
  ACT["w11n-starters-m"] = () => { addStarters(); tplModal({}); };
  W.tplModal = tplModal;
  /* "Template" in the editor's slash menu: insert a template at the caret (variables filled with this page's title / ID). */
  function insertTemplate(st, tid) {
    const t = AFP.get(tid); if (!t || !st || !st.ed || !window.AFE || !AFE.insertHTML) return false; const pid = pidOf(st.ed); const p = pid ? AFP.get(pid) : null;
    const md = C.expand(t.body || "", ctxFor({ title: p ? titleOf(p) : "", id: p ? (p.zk && p.zk.id ? p.zk.id : p.id) : "" })).marked;
    st.ed.focus(); if (slashR && document.contains(slashR.startContainer) && st.ed.contains(slashR.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(slashR); } slashR = null;
    AFE.insertHTML(st, AFE.mdToHtml(md)); AFE.commit(st);
    if (pid) setTimeout(() => placeCursor(pid), 0); else { const w = document.createTreeWalker(st.ed, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.nodeValue.indexOf(C.CUR); if (i >= 0) { n.deleteData(i, 1); AFE.commit(st); break; } } }
    return true;
  }
  W.insertTemplate = insertTemplate;
  let slashSt = null, slashR = null;
  function regSlash() {
    if (!window.AFE || typeof AFE.registerSlash !== "function" || W.slashDone) return; W.slashDone = true;
    AFE.registerSlash({ id: "w11n-template", label: () => IT("slashTpl", "Template"), keywords: "template snippet insert boilerplate", icon: "📋", run: st => {
      const ts = templates(); if (!ts.length) { toast(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page.")); return; }
      slashSt = st; const sl = getSelection(); slashR = sl && sl.rangeCount && st.ed.contains(sl.getRangeAt(0).startContainer) ? sl.getRangeAt(0).cloneRange() : null; openModal(`<h2>${esc(IT("insTpl", "Insert a template"))}</h2><div class="stack w11n-tpl-list">${ts.map(t => `<button type="button" class="choice" data-act="w11n-tpl-ins" data-v="${esc(t.id)}"><b>${esc(titleOf(t))}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(ZT("cancel", "Cancel"))}</button></div>`);
    } });
  }
  ACT["w11n-tpl-ins"] = (el, e, c) => { closeModal(); const st = slashSt; slashSt = null; if (st && st.ed && st.ed.isConnected) setTimeout(() => insertTemplate(st, c.v), 0); };
  regSlash(); document.addEventListener("DOMContentLoaded", regSlash);

  const RUN = { w11nToday: () => openToday(), w11nCal: () => openCal(todayYmd().slice(0, 7)), w11nTplPage: () => tplModal({ kind: "page" }), w11nTplNote: () => tplModal({ kind: "note" }) };
  const LBL = { w11nToday: () => IT("today", "Today's note"), w11nCal: () => IT("kCal", "Daily notes: pick a day"), w11nTplPage: () => IT("newPageTpl", "New page from a template"), w11nTplNote: () => IT("kTplNote", "Slip box: New note from template") };
  const KEYS = { w11nToday: "Alt+Shift+j" };
  window.PAL_EXTRA = (window.PAL_EXTRA || []).concat(Object.keys(RUN).map(k => ({ group: "Commands", label: () => { if (k === "w11nTplNote" && !zkOn()) throw new Error("off"); return LBL[k](); }, hint: () => (window.UX && UX.effKey ? UX.effKey(k) : KEYS[k] || ""), run: () => setTimeout(RUN[k], 0) })));
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(Object.keys(RUN).map(k => [k, LBL[k](), () => RUN[k](), LBL[k]]), { standard: Object.assign({}, KEYS) });
  window.addEventListener("keydown", e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return; if ($q("#modalWrap") && !$q("#modalWrap").hidden) return;
    const nm = typeof KP !== "undefined" && KP.keyName ? KP.keyName(e) : ""; if (!nm) return;
    const k = Object.keys(RUN).find(id => (window.UX && UX.effKey ? UX.effKey(id) : KEYS[id]) === nm); if (!k) return;
    e.preventDefault(); e.stopPropagation(); RUN[k]();
  }, true);
  if (typeof renderSide === "function") renderSide = (orig => function () { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments);
    try { const g = document.querySelector('#side [data-nav-group="afp-pages"]'); const nb = g && g.querySelector('[data-act="afp-new"]'); if (nb && !g.querySelector('[data-act="w11n-today"]')) nb.insertAdjacentHTML("beforebegin", `<button data-act="w11n-today" aria-label="${esc(IT("today", "Today's note"))}" title="${esc(IT("today", "Today's note"))}">${ic("w11nday")}</button>`); } catch (e) { console.error(e); }
    return r;
  })(renderSide);
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w11n", title: () => IT("setTitle", "Templates and daily notes"), html: () => {
      const ts = templates(); const opt = (cur, sel) => `<option value="" ${!sel ? "selected" : ""}>${esc(IT("none", "None"))}</option>` + ts.map(t => `<option value="${esc(t.id)}" ${sel && sel.id === t.id ? "selected" : ""}>${esc(titleOf(t))}</option>`).join("");
      return `<p class="muted">${esc(IT("setSub", "Templates are pages under the Templates page. New slip-box notes of a type and new daily notes start from the template chosen here."))}</p>`
        + `<div class="hstack w11n-wrap"><button type="button" class="btn" data-act="w11n-tpl-open">${esc(IT("openTpl", "Open the Templates page"))}</button><button type="button" class="btn" data-act="w11n-starters">${esc(IT("starters", "Add starter templates"))}</button><button type="button" class="btn" data-act="w11n-today">${esc(IT("today", "Today's note"))}</button></div>`
        + (zkOn() ? TYPES.map(t => `<label>${esc(IT("defFor", "Template for new {type} notes", { type: typeLabel(t) }))}<select class="ctl" data-act-change="w11n-set-def" data-what="${t}">${opt(t, tplFor(t))}</select></label>`).join("") : "")
        + `<label>${esc(IT("defDaily", "Template for daily notes"))}<select class="ctl" data-act-change="w11n-set-def" data-what="daily">${opt("daily", dailyTpl())}</select></label>`
        + `<label>${esc(IT("dayFmt", "Daily note title format"))}<input class="ctl" data-act-change="w11n-set-fmt" value="${esc(dayFmt())}" style="max-width:220px"><span class="muted w11n-small">${esc(IT("dayFmtSub", "For example YYYY-MM-DD or dddd D MMMM YYYY. Today: {ex}", { ex: C.formatDate(now(), dayFmt(), lang()) }))}</span></label>`;
    } });
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF.w11n = "general";
  }
  ACT["w11n-set-def"] = el => { setDefault(el.dataset.what, el.value); if (/^settings/.test(String(S.route || ""))) renderBody(); };
  ACT["w11n-set-fmt"] = el => { const f = String(el.value || "").trim().slice(0, 60) || "YYYY-MM-DD"; const b = dailyBox(); AFP.update(b.id, { dailyBox: Object.assign({}, b.dailyBox || {}, { fmt: f }) }); flush(); if (/^settings/.test(String(S.route || ""))) renderBody(); };

  /* ======================================================================
     7. STYLES (logical properties for right-to-left layouts)
     ====================================================================== */
  addStyle(`
  .w11n-small{font-size:12px}
  .w11n-wrap{flex-wrap:wrap;gap:6px}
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
  .w11n-daybar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:6px 0}
  .w11n-daylbl{font-weight:600;padding:0 4px}
  .w11n-daytasks{margin-top:22px;border-top:1px solid var(--line);padding-top:8px;display:grid;gap:12px}
  .w11n-daytasks h3{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:0 0 4px}
  .w11n-dayv{max-width:760px} .w11n-nonote{padding:14px;margin:10px 0;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
  .w11n-cal-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0}
  .w11n-cal-g{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:3px}
  .w11n-cw{text-align:center;font-size:11px;color:var(--muted)}
  .w11n-cd{min-height:34px;border-radius:7px;border:1px solid var(--line);background:var(--surface);color:var(--fg);font:inherit;cursor:pointer;position:relative}
  .w11n-cd.out{border:0;background:none;cursor:default}
  .w11n-cd.has::after{content:"";position:absolute;bottom:4px;inset-inline-start:calc(50% - 3px);width:6px;height:6px;border-radius:50%;background:var(--accent)}
  .w11n-cd.now{outline:2px solid var(--accent)}
  .w11n-tplpanel{padding:10px 12px;margin:8px 0;display:grid;gap:6px}
  .w11n-tpl-opts{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
  .w11n-tpl-o{display:inline-flex;align-items:center;gap:4px;font-size:13px}
  .w11n-alias{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:4px 0}
  .w11n-al-l{font-size:12px;color:var(--muted);margin-inline-end:4px}
  .w11n-al-chip{display:inline-flex;align-items:center;gap:2px}
  .w11n-al-x{background:none;border:0;color:var(--muted);cursor:pointer;font:inherit;padding:0 2px}
  .w11n-al-in{max-width:180px;min-width:0}
  @media (max-width:520px){.w11n-lp{max-height:240px}.w11n-al-in{max-width:140px}}
  `);
  return W;
})();
if (typeof module !== "undefined") module.exports = W11NCore;
