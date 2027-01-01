/* Citations, pure: BibTeX and CSL JSON import, [@key] clusters, author-date and APA formatting (Citations; Node tests).
 * First file of the Lazy group "cite" (js/notes/search.js). Tests: test/search-citations.test.js, test/csl-citations.test.js, test/fuzz.test.js. */
"use strict";
const Citations = (() => {
  const Q = (typeof SearchQuery === "object" && SearchQuery) || require("./search-query.js").SearchQuery; // escH (js/notes/search-query.js; required in Node)
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  /** The library's entry for a key, or undefined (a key such as "constructor" is not one unless the library has it). */
  const own = (lib, k) => (Object.hasOwn(lib, k) ? lib[k] : undefined);
  /* ---------- LaTeX to text ---------- */
  const ACC = { '"': "̈", "'": "́", "`": "̀", "^": "̂", "~": "̃", "=": "̄", ".": "̇", u: "̆", v: "̌", H: "̋", c: "̧", k: "̨", r: "̊", d: "̣", b: "̱" };
  const SPECIAL = { ss: "ß", o: "ø", O: "Ø", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", l: "ł", L: "Ł", i: "ı", j: "ȷ" };
  /** BibTeX text with LaTeX accents, special letters, braces and simple commands turned into plain Unicode. */
  function delatex(v) {
    let s = String(v == null ? "" : v);
    s = s.replace(/\\([`'^"~=.])\s*\{?\\?([A-Za-z])\}?/g, (m, a, ch) => ch + ACC[a]);
    s = s.replace(/\\([uvHckrdb])\s*\{\\?([A-Za-z])\}/g, (m, a, ch) => ch + ACC[a]).replace(/\\([uvHckrdb]) ([A-Za-z])/g, (m, a, ch) => ch + ACC[a]);
    s = s.replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])\s?/g, (m, k) => SPECIAL[k]);
    s = s.replace(/\\url\{(?<!\\url\{[^}]*?\\url\{)([^}]*)\}/g, "$1").replace(/\\(?:textit|emph|textbf|textsc|textrm|textup|textsf|texttt|mkbibquote|enquote|mbox|text)\s*\{/g, "{");
    s = s.replace(/\\([&%$#_{}])/g, "$1").replace(/---/g, "—").replace(/--/g, "–").replace(/~/g, " ").replace(/``|''/g, "\"");
    s = s.replace(/\\[A-Za-z]+\s*/g, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
    try { s = s.normalize("NFC"); } catch (e) { /* old engines */ }
    return s;
  }
  /* ---------- BibTeX ---------- */
  function readBalanced(s, i) { // s[i] === "{": returns [inner, endIndexAfter]
    let depth = 0, j = i;
    for (; j < s.length; j++) { const c = s[j]; if (c === "\\") { j++; continue; } if (c === "{") depth++; else if (c === "}") { depth--; if (!depth) return [s.slice(i + 1, j), j + 1]; } }
    return [s.slice(i + 1), s.length];
  }
  /** Read one BibTeX field value at i: braced, quoted, a number or a @string macro, joined with #. @returns {[string, number]} the value and the index after it */
  function readValue(s, i, strings) {
    const parts = [];
    for (;;) {
      while (/\s/.test(s[i] || "")) i++;
      const c = s[i];
      if (c === "{") { const [v, e] = readBalanced(s, i); parts.push(v); i = e; }
      else if (c === '"') { let j = i + 1, depth = 0; for (; j < s.length; j++) { const ch = s[j]; if (ch === "\\") { j++; continue; } if (ch === "{") depth++; else if (ch === "}") depth--; else if (ch === '"' && depth <= 0) break; } parts.push(s.slice(i + 1, j)); i = j + 1; }
      else { const m = /^[^\s,#}]+/.exec(s.slice(i)); if (!m) break; const w = m[0]; i += w.length; parts.push(/^\d+$/.test(w) ? w : strings[w.toLowerCase()] != null ? strings[w.toLowerCase()] : w); }
      while (/\s/.test(s[i] || "")) i++;
      if (s[i] === "#") { i++; continue; }
      break;
    }
    return [parts.join(""), i];
  }
  /** BibTeX / biblatex text → [{key, type, fields: {name: raw value}}] (@string macros expanded; @comment / @preamble skipped). */
  function parseBibtex(src) {
    const s = String(src || "").replace(/\r\n?/g, "\n"); const out = [], strings = { __proto__: null, ...MONTHS };
    let i = 0;
    while ((i = s.indexOf("@", i)) >= 0) {
      const m = /^@\s*([A-Za-z]+)\s*([{(])/.exec(s.slice(i, i + 60)); if (!m) { i++; continue; }
      const type = m[1].toLowerCase(); const bodyStart = i + m[0].length;
      let body, end;
      if (m[2] === "{") { const r = readBalanced(s, bodyStart - 1); body = r[0]; end = r[1]; }
      else { let depth = 1, j = bodyStart; for (; j < s.length && depth; j++) { if (s[j] === "(") depth++; else if (s[j] === ")") depth--; } body = s.slice(bodyStart, j - 1); end = j; }
      i = end;
      if (type === "comment" || type === "preamble") continue;
      if (type === "string") { const sm = /^\s*([\w:.-]+)\s*=\s*/.exec(body); if (sm) strings[sm[1].toLowerCase()] = readValue(body, sm[0].length, strings)[0].slice(0, 1e3); continue; } // capped: a macro made of itself twice, 30 times over, filled the memory
      const comma = body.indexOf(","); const key = (comma < 0 ? body : body.slice(0, comma)).trim(); if (!key || /[\s{}]/.test(key)) continue;
      const fields = {}; let j = comma < 0 ? body.length : comma + 1;
      while (j < body.length) {
        while (/[\s,]/.test(body[j])) j++;
        const fm = /^([\w:.+-]+)\s*=\s*/.exec(body.slice(j)); if (!fm) break;
        j += fm[0].length; const [v, e] = readValue(body, j, strings); fields[fm[1].toLowerCase()] = v; j = e;
      }
      out.push({ key, type, fields });
    }
    return out;
  }
  /** Split text at brace depth 0 on a sticky regex ("and" between names, commas in a name): read once, however long the text. */
  function splitTop(s, re) {
    const out = []; let depth = 0, from = 0;
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === "{") depth++; else if (c === "}") depth--; if (!depth) { re.lastIndex = i; const m = re.exec(s); if (m) { out.push(s.slice(from, i)); from = i += m[0].length; i--; } } }
    out.push(s.slice(from)); return out.map(x => x.trim()).filter(Boolean);
  }
  /** A BibTeX name as CSL {family, given} ("Last, First", "First Last", particles), or {literal} for a braced name. */
  function nameOf(raw) {
    const r = raw.trim(); if (r[0] === "{" && readBalanced(r, 0)[1] === r.length) return { literal: delatex(r) };
    const parts = splitTop(r, /,/y);
    if (parts.length >= 2) { const family = delatex(parts[0]); const given = delatex(parts[parts.length - 1]); const suffix = parts.length > 2 ? delatex(parts[1]) : ""; return Object.assign({ family, given }, suffix ? { suffix } : {}); }
    const words = splitTop(r, / /y); if (words.length === 1) return { family: delatex(words[0]) };
    let k = words.findIndex((w, idx) => idx > 0 && idx < words.length - 1 && /^[a-z]/.test(w)); if (k < 0) k = words.length - 1;
    return { family: delatex(words.slice(k).join(" ")), given: delatex(words.slice(0, k).join(" ")) };
  }
  const names = v => splitTop(String(v || "").replace(/\s+/g, " "), / and /iy).filter(x => !/^others$/i.test(x)).map(nameOf);
  const TYPE_MAP = { article: "article-journal", book: "book", mvbook: "book", inbook: "chapter", incollection: "chapter", inproceedings: "paper-conference", conference: "paper-conference", proceedings: "book", phdthesis: "thesis", mastersthesis: "thesis", thesis: "thesis", techreport: "report", report: "report", manual: "book", unpublished: "manuscript", online: "webpage", electronic: "webpage", www: "webpage", misc: "document", booklet: "pamphlet" };
  /** One parsed BibTeX entry → a CSL-JSON item. */
  function bibToCsl(e) {
    const f = e.fields || {}; const d = k => (f[k] != null ? delatex(f[k]) : "");
    const it = { id: e.key, type: TYPE_MAP[e.type] || "document" };
    if (f.title) it.title = d("title");
    if (f.author) it.author = names(f.author);
    if (f.editor) it.editor = names(f.editor);
    let y = d("year"), mo = d("month"), dy = "";
    if (f.date) { const dm = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(d("date")); if (dm) { y = y || dm[1]; mo = mo || dm[2] || ""; dy = dm[3] || ""; } }
    const mnum = /^\d+$/.test(mo) ? +mo : MONTHS[String(mo).slice(0, 3).toLowerCase()] || 0;
    if (/^\d{4}$/.test(y)) it.issued = { "date-parts": [[+y].concat(mnum ? [mnum] : [], mnum && dy ? [+dy] : [])] }; else if (y) it.issued = { literal: y };
    const cont = d("journal") || d("journaltitle") || d("booktitle"); if (cont) it["container-title"] = cont;
    const pub = d("publisher") || d("institution") || d("school") || d("organization"); if (pub) it.publisher = pub;
    const place = d("address") || d("location"); if (place) it["publisher-place"] = place;
    if (f.volume) it.volume = d("volume"); if (f.number || f.issue) it.issue = d("number") || d("issue");
    if (f.pages) it.page = d("pages").replace(/(?:(?<!\s)\s+)?[-–]+\s*/g, "–");
    if (f.doi) it.DOI = d("doi").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    const url = d("url") || (/\\url\{/.test(f.howpublished || "") ? d("howpublished") : ""); if (url) it.URL = url;
    if (f.isbn) it.ISBN = d("isbn"); if (f.edition) it.edition = d("edition"); if (f.abstract) it.abstract = d("abstract");
    if (f.keywords) it.keyword = d("keywords");
    return it;
  }
  const KEEP = ["id", "type", "title", "author", "editor", "issued", "container-title", "publisher", "publisher-place", "volume", "issue", "page", "DOI", "URL", "ISBN", "edition", "abstract", "keyword", "title-short", "citation-key"];
  /** CSL-JSON text (an array, or {items: [...]}) → normalised items. Better BibTeX's "citation-key" wins over id. */
  function parseCslJson(text) {
    const j = SJ.or(String(text || ""), undefined, { maxDepth: 32 }); if (j === undefined) return [];
    const arr = Array.isArray(j) ? j : j && Array.isArray(j.items) ? j.items : j && j.id ? [j] : [];
    return arr.filter(x => x && typeof x === "object" && (x.id != null || x["citation-key"])).map(x => {
      const it = {}; KEEP.forEach(k => { if (x[k] != null && x[k] !== "") it[k] = x[k]; });
      it.id = String(x["citation-key"] || x.id); delete it["citation-key"];
      ["author", "editor"].forEach(k => { if (Array.isArray(it[k])) it[k] = it[k].filter(n => n && typeof n === "object").map(n => (n.literal ? { literal: String(n.literal) } : Object.assign({ family: String(n.family || "") }, n.given ? { given: String(n.given) } : {}))); else delete it[k]; });
      if (it.issued && !Array.isArray(it.issued["date-parts"]) && it.issued.raw) { const m = /(\d{4})/.exec(it.issued.raw); it.issued = m ? { "date-parts": [[+m[1]]] } : { literal: String(it.issued.raw) }; }
      ["title", "container-title", "publisher", "publisher-place", "volume", "issue", "page", "DOI", "URL", "ISBN", "edition", "abstract"].forEach(k => { if (it[k] != null && typeof it[k] !== "string") it[k] = String(it[k]); });
      if (!it.type) it.type = "document";
      return it;
    });
  }
  /** Text → items: CSL JSON when it looks like JSON, otherwise BibTeX. */
  function parseAny(text) { const t = String(text || "").trim(); return /^[[{]/.test(t) ? parseCslJson(t) : parseBibtex(t).map(bibToCsl); }

  /* ---------- formatting ---------- */
  const yearOf = it => { const i = it && it.issued; if (!i) return ""; if (Array.isArray(i["date-parts"]) && i["date-parts"][0] && i["date-parts"][0][0]) return String(i["date-parts"][0][0]); return i.literal ? String(i.literal) : ""; };
  const fam = n => n.literal || n.family || n.given || "";
  const initials = g => String(g || "").split(/[\s]+/).filter(Boolean).map(w => w.split("-").map(p => p[0] ? p[0].toUpperCase() + "." : "").join("-")).join(" ");
  /** "A", "A and B" (last2), "A, B, and C" (lastN). */
  const andList = (xs, sep, last2, lastN) => (xs.length <= 1 ? xs.join("") : xs.length === 2 ? xs[0] + last2 + xs[1] : xs.slice(0, -1).join(sep) + (lastN || last2) + xs[xs.length - 1]);
  /** A short title for author-less citations: title-short, else the first four words of the title. */
  function shortTitle(it) { const t = it["title-short"] || it.title || it.id; const w = String(t).split(/\s+/); return w.length > 4 ? w.slice(0, 4).join(" ") + "…" : String(t); }
  /** In-text author part. APA: A; A & B; A et al. Chicago: A; A and B; A, B, and C; A et al. (4+). narrative: APA uses "and". */
  function authorShort(it, style, narrative) {
    const as = (it.author && it.author.length ? it.author : it.editor) || [];
    if (!as.length) return "“" + shortTitle(it) + "”";
    const f = as.map(fam);
    if (style === "apa") return f.length === 1 ? f[0] : f.length === 2 ? f[0] + (narrative ? " and " : " & ") + f[1] : f[0] + " et al.";
    return f.length === 1 ? f[0] : f.length === 2 ? f[0] + " and " + f[1] : f.length === 3 ? f[0] + ", " + f[1] + ", and " + f[2] : f[0] + " et al.";
  }
  /** A citation's page locator in the style ("p. 12" / "pp. 3–5" in APA, bare numbers in Chicago). */
  function locatorText(loc, style) {
    if (!loc) return ""; const m = /^(pages|page|pp|p)\.?\s*(?!\s)(.+)$/i.exec(loc.trim());
    if (style === "apa") { if (m) return (/[-–,]/.test(m[2]) ? "pp. " : "p. ") + m[2].replace(/-/g, "–"); if (/^\d[\d\s–,-]*$/.test(loc)) return (/[-–,]/.test(loc) ? "pp. " : "p. ") + loc.replace(/-/g, "–"); return loc; }
    if (m) return m[2].replace(/-/g, "–"); return loc.replace(/^(\d+)-(\d+)$/, "$1–$2");
  }
  /** Citation cluster → "(Ahrens 2017, 12; Luhmann 1981)" (Chicago) / "(Ahrens, 2017, p. 12; Luhmann, 1981)" (APA). Narrative: "Ahrens (2017)". */
  /* More styles (wave 12, js/notes/citation-styles.js): EXT[id] = {label, numeric, cluster(items, lib, narrative, ctx), entry(it, ctx), bibliography(keys, lib)}
     — CSL styles (built-in IEEE / Harvard, or loaded .csl files). ctx.order: the document's cited keys in order (numeric styles). */
  const EXT = {};
  /** Year suffixes for the built-in author-date styles (Chicago, APA: "2020a", "2020b"): the cited items with the same authors
   *  and year, lettered in reference-list order. @returns {Map<string, string>} key → letter */
  function suffixMap(keys, lib) {
    const m = new Map(); const groups = new Map();
    [...new Set(keys || [])].map(k => own(lib, k)).filter(Boolean).sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || String(a.title || "").localeCompare(String(b.title || ""))).forEach(it => {
      const who = ((it.author && it.author.length ? it.author : it.editor) || []).map(fam).join("|").toLowerCase(); const g = who + "#" + yearOf(it); groups.set(g, (groups.get(g) || []).concat([it.id]));
    });
    groups.forEach(ks => { if (ks.length > 1) ks.forEach((k, i) => m.set(k, i < 26 ? String.fromCharCode(97 + i) : "z" + (i - 25))); });
    return m;
  }
  /** A citation cluster's in-text form in the style (author-date for Chicago and APA, or an imported CSL style's), narrative or parenthetical, with the keys not found. @returns {{text: string, miss: boolean, missing: string[]}} */
  function cluster(items, lib, style, narrative, ctx) {
    if (EXT[style]) return EXT[style].cluster(items, lib, narrative, ctx);
    style = style === "apa" ? "apa" : "chicago"; const sf = suffixMap(ctx && ctx.order ? ctx.order : items.map(c => c.key), lib);
    const one = c => {
      const it = own(lib, c.key); if (!it) return { text: c.key + "?", miss: true };
      const y = (yearOf(it) || "n.d.") + (sf.get(c.key) || ""); const loc = locatorText(c.locator, style);
      const au = authorShort(it, style, narrative);
      if (narrative) return { text: `${au} (${y}${loc ? ", " + loc : ""})` };
      const core = c.suppress ? y : style === "apa" ? `${au}, ${y}` : `${au} ${y}`;
      return { text: [c.prefix, core + (loc ? ", " + loc : "") + (c.suffix ? (/^[,;]/.test(c.suffix) ? "" : ", ") + c.suffix : "")].filter(Boolean).join(" ") };
    };
    const parts = items.map(one); const text = parts.map(p => p.text).join("; ");
    return { text: narrative ? text : "(" + text + ")", miss: parts.some(p => p.miss), missing: items.filter(c => !own(lib, c.key)).map(c => c.key) };
  }
  /* A bibliography entry is built as segments [[text, italic?], …]: seg(text, italic?) adds one (nothing for an empty text). */
  const dot = s => (/[.?!]$/.test(s) ? s : s + ".");
  const eds = (list, one, many) => (list.length > 1 ? many : one);
  const isArticle = it => /^article/.test(it.type);
  const isChapter = it => it.type === "chapter" || it.type === "paper-conference";
  /** "Family, G." (reversed) or "G. Family", with the given names as given() writes them. */
  const personName = (n, reversed, given) => (n.literal ? n.literal : reversed ? n.family + (n.given ? ", " + given(n.given) : "") : (n.given ? given(n.given) + " " : "") + n.family);
  const asGiven = g => g;
  /** Who an APA entry starts with: up to 20 authors, or the editors. */
  function apaWho(as, ed) {
    const names = xs => xs.map(n => personName(n, true, initials));
    if (as.length > 20) return names(as.slice(0, 19)).join(", ") + ", … " + names(as.slice(-1))[0];
    if (as.length) return andList(names(as), ", ", ", & ");
    return ed.length ? andList(names(ed), ", ", ", & ") + eds(ed, " (Ed.)", " (Eds.)") : "";
  }
  /** Where an APA article appeared: the journal, volume(issue), pages. */
  function apaJournal(seg, it, journal) {
    seg(journal, true); if (it.volume) { seg(", "); seg(it.volume, true); }
    if (it.issue) seg(`(${it.issue})`); if (it.page) seg(", " + it.page); seg(". ");
  }
  /** The book an APA chapter is in, with its editors unless the entry starts with them. */
  function apaBook(seg, it, book, as, ed) {
    seg("In "); if (ed.length && as.length) seg(andList(ed.map(n => personName(n, false, initials)), ", ", " & ") + eds(ed, " (Ed.), ", " (Eds.), "));
    seg(book, true); seg(it.page ? ` (pp. ${it.page}). ` : ". ");
  }
  /** An entry in APA style. */
  function apaEntry(seg, it, { as, ed, y, title, cont, doi }) {
    const who = apaWho(as, ed), part = isArticle(it) || isChapter(it);
    if (who) { seg(dot(who) + " "); seg(`(${y}). `); }
    if (part) seg(dot(title) + " "); else { seg(title, true); seg(who && it.edition ? ` (${it.edition} ed.). ` : ". "); }
    if (!who) seg(`(${y}). `);
    if (isArticle(it)) { if (cont) apaJournal(seg, it, cont); }
    else {
      if (isChapter(it) && cont) apaBook(seg, it, cont, as, ed);
      if (it.publisher) seg(dot(it.publisher) + " "); else if (!part && cont) { seg(cont, true); seg(". "); }
    }
    seg(doi);
  }
  /** Who a Chicago entry starts with: the authors (seven and "et al." when more than ten), or the editors. */
  function chicagoWho(as, ed) {
    const names = xs => xs.map((n, k) => personName(n, k === 0, asGiven));
    const list = xs => (xs.length > 10 ? names(xs.slice(0, 7)).join(", ") + ", et al." : andList(names(xs), ", ", ", and ", ", and "));
    return as.length ? list(as) : ed.length ? list(ed) + eds(ed, ", ed", ", eds") : "";
  }
  /** Where a Chicago article appeared: the journal, volume (issue): pages. */
  function chicagoJournal(seg, it, journal) {
    seg(journal, true); if (it.volume) seg(" " + it.volume); if (it.issue) seg(` (${it.issue})`); if (it.page) seg(": " + it.page); seg(". ");
  }
  /** The book a Chicago chapter is in, with its editors unless the entry starts with them. */
  function chicagoBook(seg, it, book, as, ed) {
    seg("In "); seg(book, true); if (ed.length && as.length) seg(", edited by " + andList(ed.map(n => personName(n, false, asGiven)), ", ", " and ", ", and "));
    seg(it.page ? ", " + it.page + ". " : ". ");
  }
  /** An entry in Chicago author-date style. */
  function chicagoEntry(seg, it, { as, ed, y, title, cont, doi }) {
    const who = chicagoWho(as, ed), isBook = /^(book|thesis|report|manuscript|pamphlet)$/.test(it.type);
    const publisher = () => { if (it.publisher) seg(dot((it["publisher-place"] ? it["publisher-place"] + ": " : "") + it.publisher) + " "); };
    if (who) { seg(dot(who) + " "); seg(y + ". "); }
    if (isArticle(it) || isChapter(it)) seg("“" + dot(title) + "” "); else { seg(title, true); seg(". "); }
    if (!who) seg(y + ". "); // the title comes first
    if (isArticle(it)) { if (cont) chicagoJournal(seg, it, cont); }
    else if (isChapter(it)) { if (cont) chicagoBook(seg, it, cont, as, ed); publisher(); }
    else if (isBook || it.publisher) { if (it.edition) seg(it.edition + " ed. "); publisher(); }
    else if (cont) { seg(cont, true); seg(". "); }
    if (doi) seg(doi + ".");
  }
  /** Bibliography entry → {md, html, text}. */
  function entry(it, style, ctx) {
    if (EXT[style]) return EXT[style].entry(it, ctx);
    const segs = [], seg = (t, i) => { if (t) segs.push([t, !!i]); };
    const suffix = (ctx && ctx.order && ctx.lib ? suffixMap(ctx.order, ctx.lib).get(it.id) : "") || "";
    (style === "apa" ? apaEntry : chicagoEntry)(seg, it, {
      as: it.author && it.author.length ? it.author : [], ed: it.editor && it.editor.length ? it.editor : [],
      y: (yearOf(it) || "n.d.") + suffix, title: it.title || it.id, cont: it["container-title"] || "", doi: it.DOI ? "https://doi.org/" + it.DOI : it.URL || "",
    });
    const escH = Q.escH;
    const mdEsc = s => String(s).replace(/[\\*_`[\]]/g, "\\$&");
    const trim = s => s.trimEnd();
    return {
      md: trim(segs.map(([t, i]) => (i ? "*" + mdEsc(t) + "*" : mdEsc(t))).join("")),
      html: trim(segs.map(([t, i]) => (i ? "<i>" + escH(t) + "</i>" : escH(t))).join("")),
      text: trim(segs.map(([t]) => t).join("")),
    };
  }
  const sortKey = it => { const a = (it.author && it.author[0]) || (it.editor && it.editor[0]); return ((a ? fam(a) : it.title || it.id) + " " + yearOf(it)).toLowerCase(); };
  /** Items for keys (unique, in the library) sorted for a reference list → [{key, md, html, text}]. */
  function bibliography(keys, lib, style) {
    if (EXT[style]) return EXT[style].bibliography(keys, lib);
    const ks = [...new Set(keys)].filter(k => own(lib, k));
    return ks.map(k => lib[k]).sort((a, b) => sortKey(a).localeCompare(sortKey(b)) || String(a.title || "").localeCompare(String(b.title || ""))).map(it => Object.assign({ key: it.id }, entry(it, style, { order: ks, lib })));
  }

  /* ---------- citations in Markdown (Pandoc syntax) ---------- */
  const KEYCH = /[\w:.#$%&+?<>~/-]/;
  const trimKey = k => { let n = k.length; while (/[.:,;?#$%&+<>~/-]/.test(k.charAt(n - 1))) n--; return k.slice(0, n); };
  function maskCode(s) { return s.replace(/```[\s\S]*?```|`[^`\n]*`/g, m => " ".repeat(m.length)); }
  /** One item of a [@key …] cluster: the key, a leading - (suppress the author), a prefix and a locator / suffix. */
  function parseItem(part) {
    let at = -1; for (let i = 0; i < part.length; i++) { if (part[i] === "@" && (i === 0 || /\s/.test(part[i - 1]) || (part[i - 1] === "-" && (i === 1 || /\s/.test(part[i - 2]))))) { at = i; break; } }
    if (at < 0) return null;
    let j = at + 1; if (!/[A-Za-z0-9_]/.test(part[j] || "")) return null; while (j < part.length && KEYCH.test(part[j])) j++;
    const rawKey = part.slice(at + 1, j); const key = trimKey(rawKey); const suppress = at > 0 && part[at - 1] === "-";
    const prefix = part.slice(0, suppress ? at - 1 : at).trim();
    let rest = (rawKey.slice(key.length) + part.slice(j)).trim().replace(/^,\s*/, "");
    let locator = "", suffix = "";
    const lm = /^((?:p|pp|page|pages|chap|chapter|ch|sec|section|vol|fig|n|para)\.?\s*(?!\s)[\w–-]+(?![\w–-])(?:\s*[-–,]\s*\w+(?!\w))*|\d[\w–-]*(?![\w–-])(?:\s*[-–,]\s*\d+(?!\d))*)(.*)$/i.exec(rest); // (?!x): runs don't give back
    if (lm) { locator = lm[1].trim(); suffix = lm[2].trim(); } else suffix = rest;
    return { key, prefix, suppress, locator, suffix };
  }
  /** Citations in Markdown: [{start, end, raw, items: [{key, prefix, suppress, locator, suffix}], narrative}]. has(key) → bool
   *  decides whether a bare @key (outside brackets) is a citation. Code spans / fences, [[links]] and @date( … ) are skipped. */
  function findCitations(md, has) {
    const s = maskCode(String(md || "")); const out = []; const taken = [];
    const BR = /\[([^[\]\n]*)\](?!\()/g; let m; // each pattern here reads the note once, whatever it holds (fuzzing: a long run of "@", "[[" or "&" took seconds)
    while ((m = BR.exec(s))) {
      if (!/@\w/.test(m[1])) continue;
      if (m.index > 0 && s[m.index - 1] === "[") continue; if (s[m.index + m[0].length] === "]") continue;
      const items = m[1].split(";").map(parseItem); if (!items.length || items.some(x => !x)) continue;
      out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], items, narrative: false }); taken.push([m.index, m.index + m[0].length]);
    }
    const NR = /(^|[^\w@[\]/.\\])@([A-Za-z0-9_][\w:.#$%&+?<>~/-]*)/g; const sn = s.replace(/\[\[[^\]\n]*(]]|)/g, (x, end) => (end ? " ".repeat(x.length) : x)); // not inside [[links]]
    while ((m = NR.exec(sn))) {
      const st = m.index + m[1].length; if (taken.some(([a, b]) => st >= a && st < b)) continue;
      const key = trimKey(m[2]); const end = st + 1 + key.length;
      if (s[end] === "(" || !has || !has(key)) continue;
      out.push({ start: st, end, raw: "@" + key, items: [{ key, prefix: "", suppress: false, locator: "", suffix: "" }], narrative: true });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  const keysIn = (md, has) => [...new Set(findCitations(md, has).flatMap(c => c.items.map(i => i.key)))];
  /** Replace citations with rendered text (export). */
  function renderText(md, lib, style) {
    const s = String(md || ""); const cs = findCitations(s, k => !!own(lib, k)); let out = "", last = 0;
    const ctx = { order: keysIn(s, k => !!own(lib, k)), lib };
    cs.forEach(c => { out += s.slice(last, c.start) + cluster(c.items, lib, style, c.narrative, ctx).text; last = c.end; });
    return out + s.slice(last);
  }
  const authorsLine = it => ((it.author && it.author.length ? it.author : it.editor) || []).map(n => n.literal || [n.given, n.family].filter(Boolean).join(" ")).join(", ");
  const styleList = () => [["chicago", "Chicago author-date"], ["apa", "APA"]].concat(Object.keys(EXT).map(k => [k, EXT[k].label || k]));
  return { ext: EXT, styleList, delatex, parseBibtex, bibToCsl, parseCslJson, parseAny, names, yearOf, authorShort, cluster, entry, bibliography, findCitations, keysIn, renderText, authorsLine, locatorText, sortKey };
})();
if (typeof module !== "undefined") module.exports = { Citations };
