/* Trellis wave 12, builder B — notes / Zettelkasten (prefix w12n). Tests: test/wave12-notes.smoke.js (W12N-xx) and
 * test/wave12-notes.test.js (W12N-Uxx, the pure CSL engine). Round-9 Zettelkasten audit gaps (docs/benchmarks/FULL-ZETTELKASTEN.md).
 * Reference behaviour from The Archive, Zettlr and Obsidian (public documentation / product knowledge only, nothing copied).
 *
 * In js/zettel.js (surgical edits, same prefix for new strings): Omnibar (Enter in the slip-box search opens the note titled
 * with the query or creates it), list sort (modified / created / ID / title / links, reversible, kept in settings.zk.sort /
 * sortRev), paging past 200 rows ("Show more", also on scroll), graph text filter / orphans toggle / display and force settings /
 * draggable notes / local graph depth 1–5, outgoing links in the note panel, vault attachments over 2 MB into the large-file
 * store (js/wave7-data.js) as attachment:<id>, and the plug-in points ZK.headExtra / panelTop / panelEnd used below.
 * In js/wave11-notes.js: no trailing space after a picked [[link]], memoised folding. In js/appflowy-pages.js: a slip box with
 * more than 150 notes stays folded in the sidebar page tree (a 5,000-row sidebar made every edit and the first [[ slow).
 *
 * This file:
 *   1. W12Csl — a small CSL 1.0 processor (pure; Node-testable): parses a CSL style file (XML) and renders citations and
 *      bibliography entries (text / names / date / number / label / group / choose / macros, sorting, numbering, et-al, initials,
 *      text-case, quotes, affixes). Built-in IEEE and Harvard styles are our own compact CSL; APA and Chicago stay the built-in
 *      formatters of js/wave11-search.js. Loaded styles live in settings.w12nCsl (this device).
 *   2. Copy note ID / copy [[link]] buttons; Change note ID (every [[ID]] / [[ID Title]] / embed link and Folgezettel origin
 *      follows, with Undo).
 *   3. #tag autocompletion in notes.
 *   4. Warm-up of the [[ picker and the note index in idle time after a note opens.
 *   5. Outline and local graph in the right sidebar of the Obsidian- and Zettlr-style looks (js/lookfeel.js).
 *   6. Export with citations as PDF (js/wave9-pages.js writer) and DOCX (own minimal writer), besides Markdown.
 *   7. Footnotes [^1] (rendered references, hover text, definitions styled), source mode (raw Markdown) toggle,
 *      live ```query blocks, per-note word goal with progress (page.zk.goal). */
"use strict";

/* ======================================================================
   1. W12Csl — CSL processor (pure)
   ====================================================================== */
const W12Csl = (() => {
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  const ent = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] != null ? ENT[e] : m));
  /** Minimal XML reader for CSL files: elements, attributes, text. Returns the <style> element {name, attrs, kids} or null. */
  function parseXml(src) {
    const s = String(src || "").replace(/^﻿/, "").replace(/<\?[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[^>]*>/gi, "");
    const root = { name: "#root", attrs: {}, kids: [] }; const stack = [root];
    const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g; let m;
    while ((m = re.exec(s))) {
      if (m[5] != null) { if (m[5].trim()) stack[stack.length - 1].kids.push({ name: "#text", text: ent(m[5]) }); continue; }
      if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
      const el = { name: m[2].replace(/^\w+:/, ""), attrs: {}, kids: [] };
      m[3].replace(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (x, k, a, b) => { el.attrs[k] = ent(a != null ? a : b); return x; });
      stack[stack.length - 1].kids.push(el); if (!m[4]) stack.push(el);
    }
    const find = n => { if (n.name === "style") return n; for (const k of n.kids || []) { const r = k.name !== "#text" && find(k); if (r) return r; } return null; };
    return find(root);
  }
  const kid = (el, n) => (el && el.kids.find(k => k.name === n)) || null;
  const kids = (el, n) => (el ? el.kids.filter(k => k.name === n) : []);
  const textOf = el => (el ? el.kids.filter(k => k.name === "#text").map(k => k.text).join("").trim() : "");

  /* English terms (CSL locale subset): [singular, plural] per form. */
  const TERMS = {
    and: { long: ["and", "and"], symbol: ["&", "&"] }, "et-al": { long: ["et al.", "et al."] }, "and others": { long: ["and others", "and others"] },
    editor: { long: ["editor", "editors"], short: ["ed.", "eds."], verb: ["edited by", "edited by"] }, translator: { long: ["translator", "translators"], short: ["trans.", "trans."], verb: ["translated by", "translated by"] },
    page: { long: ["page", "pages"], short: ["p.", "pp."] }, chapter: { long: ["chapter", "chapters"], short: ["chap.", "chaps."] }, section: { long: ["section", "sections"], short: ["sec.", "secs."] },
    volume: { long: ["volume", "volumes"], short: ["vol.", "vols."] }, issue: { long: ["issue", "issues"], short: ["no.", "nos."] }, figure: { long: ["figure", "figures"], short: ["fig.", "figs."] },
    paragraph: { long: ["paragraph", "paragraphs"], short: ["para.", "paras."] }, edition: { long: ["edition", "editions"], short: ["ed.", "eds."] },
    in: { long: ["in", "in"] }, accessed: { long: ["accessed", "accessed"] }, retrieved: { long: ["retrieved", "retrieved"] }, from: { long: ["from", "from"] },
    "no date": { long: ["no date", "no date"], short: ["n.d.", "n.d."] }, online: { long: ["online", "online"] }, "available at": { long: ["available at", "available at"] },
    "presented at": { long: ["presented at", "presented at"] }, by: { long: ["by", "by"] }, ibid: { long: ["ibid.", "ibid."] }, at: { long: ["at", "at"] },
  };
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MONTHS_S = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.", "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec."];
  const NAME_VARS = ["author", "editor", "translator", "container-author", "collection-editor", "composer", "director", "interviewer", "recipient", "reviewed-author", "illustrator", "editorial-director", "original-author"];
  const ord = n => { const v = +n; if (!Number.isFinite(v)) return String(n); const s = v % 100; return v + (s >= 11 && s <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th")); };
  const isNum = v => /^\s*\d+[a-z]?(?:\s*[-–,&]\s*\d+[a-z]?)*\s*$/i.test(String(v == null ? "" : v));
  const plural = v => /[-–,&]/.test(String(v || ""));
  const escH = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  const mdEsc = s => String(s).replace(/([*_`[\]])/g, "\\$1");

  /** Compile a CSL style (XML text) → {id, title, numeric, cluster, entry, bibliography}. Throws on a file that isn't CSL. */
  function compile(xml, fallbackId) {
    const st = parseXml(xml); if (!st) throw new Error("not a CSL style");
    const info = kid(st, "info"); const title = textOf(kid(info, "title")) || fallbackId || "CSL style";
    const idRaw = textOf(kid(info, "id")) || fallbackId || title; const id = "csl:" + String(idRaw).replace(/^https?:\/\/www\.zotero\.org\/styles\//, "").replace(/[^\w.-]+/g, "-").slice(0, 60);
    const macros = {}; kids(st, "macro").forEach(m => { macros[m.attrs.name] = m; });
    const terms = JSON.parse(JSON.stringify(TERMS));
    kids(st, "locale").forEach(lc => kids(kid(lc, "terms"), "term").forEach(t => { const f = t.attrs.form || "long"; const sg = kid(t, "single"), mu = kid(t, "multiple"); const one = sg ? textOf(sg) : textOf(t); terms[t.attrs.name] = Object.assign(terms[t.attrs.name] || {}, { [f]: [one, mu ? textOf(mu) : one] }); }));
    const cit = kid(st, "citation"), bib = kid(st, "bibliography");
    if (!cit || !kid(cit, "layout")) throw new Error("no citation layout");
    const numeric = /citation-number/.test(JSON.stringify(cit));
    const term = (name, form, pl) => { const t = terms[name]; if (!t) return ""; const v = t[form] || (form === "verb-short" ? t.verb : null) || (form === "symbol" ? t.short : null) || t.short && form === "short" && t.short || t.long; if (!v) return ""; return v[pl ? 1 : 0] || ""; };
    const INH = ["and", "delimiter-precedes-last", "delimiter-precedes-et-al", "et-al-min", "et-al-use-first", "initialize-with", "initialize", "name-as-sort-order", "sort-separator", "name-form", "name-delimiter", "names-delimiter"];
    const pickInh = el => { const o = {}; INH.forEach(k => { if (el && el.attrs[k] != null) o[k] = el.attrs[k]; }); return o; };
    const styleOpts = pickInh(st);

    /* ---- values ---- */
    const dateOf = v => { if (!v) return null; if (v["date-parts"] && v["date-parts"][0]) { const [y, mo, d] = v["date-parts"][0]; return y ? { y: +y, m: mo ? +mo : 0, d: d ? +d : 0 } : null; } if (v.literal) return { lit: String(v.literal) }; if (v.raw) { const m = /(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(v.raw); if (m) return { y: +m[1], m: +(m[2] || 0), d: +(m[3] || 0) }; } return null; };
    function varText(it, name, form, cx) {
      if (name === "citation-number") return cx.num ? String(cx.num) : "";
      if (name === "locator") return cx.cite && cx.cite.locator ? String(cx.cite.locator).replace(/^(?:p|pp|page|pages)\.?\s*/i, "").replace(/(\d)-(\d)/g, "$1–$2") : "";
      if (name === "year-suffix" || name === "first-reference-note-number") return "";
      let v = form === "short" ? it[name + "-short"] || (name === "title" ? it["title-short"] : "") || it[name] : it[name];
      if (v == null || v === "") return "";
      if (typeof v === "object") return "";
      v = String(v);
      if (name === "page" || name === "page-first") v = name === "page-first" ? v.split(/[-–]/)[0] : v.replace(/(\d)\s*-+\s*(\d)/g, "$1–$2");
      if (name === "DOI") v = v.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
      return v;
    }
    /* ---- output runs: [{t, i, b}] ---- */
    const runsText = rs => rs.map(r => r.t).join("");
    const plainRun = t => (t ? [{ t, i: false, b: false }] : []);
    function caseIt(t, c) {
      if (!c || !t) return t;
      if (c === "lowercase") return t.toLowerCase(); if (c === "uppercase") return t.toUpperCase();
      if (c === "capitalize-first") return t.charAt(0).toUpperCase() + t.slice(1);
      if (c === "capitalize-all") return t.replace(/(^|\s)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
      if (c === "title") { const small = /^(a|an|and|as|at|but|by|for|from|in|into|nor|of|on|or|over|the|to|up|with)$/i; return t.split(/(\s+)/).map((w, i, arr) => (/\s/.test(w) || (i > 0 && i < arr.length - 1 && small.test(w)) || /[A-Z]/.test(w.slice(1)) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(""); }
      if (c === "sentence") return t.charAt(0).toUpperCase() + t.slice(1);
      return t;
    }
    /** Formatting of an element: text-case, strip-periods, quotes, font-style / font-weight, then prefix / suffix (outside). */
    function fmt(rs, a) {
      if (!rs.length) return rs;
      let out = rs.map(r => Object.assign({}, r));
      if (a["text-case"]) { let first = true; out.forEach(r => { r.t = a["text-case"] === "capitalize-first" && !first ? r.t : caseIt(r.t, a["text-case"]); first = false; }); }
      if (a["strip-periods"] === "true") out.forEach(r => { r.t = r.t.replace(/\./g, ""); });
      if (a["font-style"] === "italic" || a["font-style"] === "oblique") out.forEach(r => { r.i = !r.i; });
      if (a["font-style"] === "normal") out.forEach(r => { r.i = false; });
      if (a["font-weight"] === "bold") out.forEach(r => { r.b = true; });
      let suffix = a.suffix || "";
      if (a.quotes === "true") { const m = /^[.,]/.exec(suffix); out = [{ t: "“", i: false, b: false }].concat(out, [{ t: (m ? m[0] : "") + "”", i: false, b: false }]); if (m) suffix = suffix.slice(1); }
      if (a.prefix) out = plainRun(a.prefix).concat(out);
      if (suffix) out = out.concat(plainRun(suffix));
      return out;
    }
    /* ---- names ---- */
    function initials(given, w, hyph) {
      if (w == null) return given;
      return String(given || "").split(/\s+/).filter(Boolean).map(part => part.split("-").map(p => (p ? p[0].toUpperCase() + w : "")).join(hyph === false ? "" : "-")).join(w.endsWith(" ") ? "" : "").replace(/\s+$/, "");
    }
    function oneName(n, i, o) {
      if (n.literal) return n.literal;
      const fam = [n["non-dropping-particle"], n.family].filter(Boolean).join(" "); if (o.form === "short") return fam || n.given || "";
      let given = n.given || ""; if (o.iw != null && o.initialize !== "false") given = initials(given, o.iw);
      given = [given, n["dropping-particle"]].filter(Boolean).join(" ");
      const inv = o.nso === "all" || (o.nso === "first" && i === 0);
      if (!given) return fam; if (!fam) return given;
      return inv ? fam + (o.sep != null ? o.sep : ", ") + given + (n.suffix ? ", " + n.suffix : "") : given + " " + fam + (n.suffix ? " " + n.suffix : "");
    }
    function nameList(list, o) {
      const min = +o["et-al-min"] || 0, use = +o["et-al-use-first"] || 1; let etal = false; let ns = list;
      if (min && list.length >= min) { ns = list.slice(0, use); etal = true; }
      const strs = ns.map((n, i) => oneName(n, i, o)); const delim = o.delimiter != null ? o.delimiter : ", ";
      const andT = o.and === "symbol" ? "&" : o.and === "text" ? term("and", "long") : "";
      if (etal) { const precede = o["delimiter-precedes-et-al"] === "always" || ((!o["delimiter-precedes-et-al"] || o["delimiter-precedes-et-al"] === "contextual") && strs.length > 1); return strs.join(delim) + (precede ? delim : " ") + (o.etal != null ? o.etal : term("et-al", "long")); }
      if (strs.length === 1 || !andT) return strs.join(delim);
      const dpl = o["delimiter-precedes-last"] || "contextual"; const lastInv = o.nso === "all" || (o.nso === "first" && strs.length - 2 === 0);
      const useDelim = dpl === "always" || (dpl === "contextual" && strs.length > 2) || (dpl === "after-inverted-name" && lastInv);
      return strs.slice(0, -1).join(delim) + (useDelim ? delim.replace(/\s+$/, "") + " " : " ") + andT + " " + strs[strs.length - 1];
    }
    function renderNames(el, it, cx) {
      const vars = String(el.attrs.variable || "").split(/\s+/).filter(Boolean);
      const nameEl = kid(el, "name"), etEl = kid(el, "et-al"), labEl = kid(el, "label"), subEl = kid(el, "substitute");
      const inh = Object.assign({}, styleOpts, cx.areaOpts || {}, pickInh(el), nameEl ? nameEl.attrs : {});
      const o = { form: inh.form || inh["name-form"], iw: inh["initialize-with"], initialize: inh.initialize, nso: inh["name-as-sort-order"], sep: inh["sort-separator"], delimiter: inh.delimiter != null && nameEl && nameEl.attrs.delimiter != null ? nameEl.attrs.delimiter : inh["name-delimiter"] != null ? inh["name-delimiter"] : nameEl && nameEl.attrs.delimiter != null ? nameEl.attrs.delimiter : ", ", and: inh.and, "et-al-min": inh["et-al-min"], "et-al-use-first": inh["et-al-use-first"], "delimiter-precedes-last": inh["delimiter-precedes-last"], "delimiter-precedes-et-al": inh["delimiter-precedes-et-al"] };
      if (cx.sortKey) { o.nso = "all"; o.form = o.form === "short" ? "short" : "long"; }
      if (etEl && etEl.attrs.term) o.etal = term(etEl.attrs.term, "long");
      const parts = []; let any = false;
      vars.forEach(v => {
        if (cx.suppressAuthor && v === "author") return;
        const list = Array.isArray(it[v]) ? it[v] : []; cx.vc++; if (!list.length || cx.used.has(v)) return; cx.vn++; any = true; if (cx.subst) cx.used.add(v);
        let rs = fmt(plainRun(nameList(list, o)), nameEl ? { "font-style": nameEl.attrs["font-style"], "font-weight": nameEl.attrs["font-weight"], "text-case": nameEl.attrs["text-case"] } : {});
        if (labEl) { const lt = term(v, labEl.attrs.form || "long", list.length > 1); if (lt) { const before = el.kids.indexOf(labEl) < el.kids.indexOf(nameEl); const lr = fmt(plainRun(lt), labEl.attrs); rs = before ? lr.concat(rs) : rs.concat(lr); } }
        parts.push(rs);
      });
      if (!any && subEl && !(cx.suppressAuthor && vars.includes("author"))) {
        for (const s of subEl.kids) { const c0 = cx.vn; const prev = cx.subst; cx.subst = true; const r = s.name === "names" && !s.kids.length ? renderNames(Object.assign({}, s, { kids: el.kids.filter(k => k.name !== "substitute") }), it, cx) : renderEl(s, it, cx); cx.subst = prev; if (r.length && cx.vn > c0) return fmt(r, el.attrs); }
        return [];
      }
      if (!parts.length) return [];
      const d = el.attrs.delimiter != null ? el.attrs.delimiter : inh["names-delimiter"] != null ? inh["names-delimiter"] : ", ";
      return fmt(parts.reduce((a, r, i) => (i ? a.concat(plainRun(d), r) : r), []), el.attrs);
    }
    /* ---- dates ---- */
    function renderDate(el, it, cx) {
      const v = el.attrs.variable; cx.vc++; const d = dateOf(it[v]); if (!d) return [];
      cx.vn++; if (d.lit) return fmt(plainRun(d.lit), el.attrs);
      if (cx.sortKey) return plainRun(String(d.y).padStart(4, "0") + String(d.m || 0).padStart(2, "0") + String(d.d || 0).padStart(2, "0"));
      let dps = kids(el, "date-part"); const which = el.attrs["date-parts"] || "year-month-day";
      if (!dps.length) { const f = el.attrs.form; dps = f === "numeric" ? [{ attrs: { name: "year" } }, { attrs: { name: "month", form: "numeric-leading-zeros", prefix: "-" } }, { attrs: { name: "day", form: "numeric-leading-zeros", prefix: "-" } }] : [{ attrs: { name: "month", suffix: " " } }, { attrs: { name: "day", suffix: ", " } }, { attrs: { name: "year" } }]; dps = dps.filter(p => which.includes(p.attrs.name)); }
      const out = [];
      dps.forEach(p => {
        const a = p.attrs; let t = "";
        if (a.name === "year") t = d.y < 0 ? -d.y + "BC" : String(d.y);
        else if (a.name === "month" && d.m) t = a.form === "numeric" ? String(d.m) : a.form === "numeric-leading-zeros" ? String(d.m).padStart(2, "0") : a.form === "short" ? MONTHS_S[d.m - 1] : MONTHS[d.m - 1];
        else if (a.name === "day" && d.d) t = a.form === "numeric-leading-zeros" ? String(d.d).padStart(2, "0") : a.form === "ordinal" ? ord(d.d) : String(d.d);
        if (t) out.push(...fmt(plainRun(t), a));
      });
      // affixes of parts that came out empty would dangle: trim a leading / trailing delimiter
      if (out.length) { out[0] = Object.assign({}, out[0], { t: out[0].t.replace(/^[-,\s]+(?=\S)/, "") }); const L = out.length - 1; out[L] = Object.assign({}, out[L], { t: out[L].t.replace(/[-,\s]+$/, "") }); }
      return fmt(out, Object.assign({}, el.attrs, { "font-style": el.attrs["font-style"] }));
    }
    /* ---- conditions ---- */
    function test(el, it, cx) {
      const a = el.attrs; const match = a.match || "all"; const res = [];
      const each = (k, f) => { if (a[k] == null) return; String(a[k]).split(/\s+/).filter(Boolean).forEach(v => res.push(!!f(v))); };
      each("type", v => it.type === v);
      each("variable", v => (NAME_VARS.includes(v) ? Array.isArray(it[v]) && it[v].length > 0 : v === "locator" ? !!(cx.cite && cx.cite.locator) : v === "citation-number" ? !!cx.num : it[v] != null && it[v] !== "" && !(typeof it[v] === "object" && !dateOf(it[v]))));
      each("is-numeric", v => isNum(v === "locator" ? cx.cite && cx.cite.locator : it[v]));
      each("locator", v => !!(cx.cite && cx.cite.locator) && (v === "page" ? !/^(chap|ch|sec|vol|fig|n|para)/i.test(cx.cite.locator) : new RegExp("^" + v.slice(0, 3), "i").test(cx.cite.locator)));
      each("position", v => (v === "first" ? !cx.subsequent : v === "subsequent" ? !!cx.subsequent : false));
      each("is-uncertain-date", () => false); each("disambiguate", () => false);
      if (!res.length) return false;
      return match === "any" ? res.some(Boolean) : match === "none" ? !res.some(Boolean) : res.every(Boolean);
    }
    /* ---- element dispatch ---- */
    function seq(list, it, cx, delim) { const out = []; list.forEach(k => { const r = renderEl(k, it, cx); if (r.length) { if (out.length && delim) out.push(...plainRun(delim)); out.push(...r); } }); return out; }
    function renderEl(el, it, cx) {
      const a = el.attrs || {};
      switch (el.name) {
        case "text": {
          if (a.variable) { cx.vc++; if (cx.used.has(a.variable) && !cx.subst) return []; const t = varText(it, a.variable, a.form, cx); if (!t) return []; cx.vn++; if (cx.subst) cx.used.add(a.variable); return fmt(plainRun(t), a); } // a variable used as a substitute for names is not repeated
          if (a.macro) { const m = macros[a.macro]; if (!m || cx.depth > 30) return []; cx.depth++; const r = seq(m.kids, it, cx); cx.depth--; return fmt(r, a); }
          if (a.term) return fmt(plainRun(term(a.term, a.form || "long", a.plural === "true")), a);
          if (a.value != null) return fmt(plainRun(a.value), a);
          return [];
        }
        case "number": { cx.vc++; let t = varText(it, a.variable, "", cx); if (!t) return []; cx.vn++; if (a.form === "ordinal" && /^\d+$/.test(t)) t = ord(t); return fmt(plainRun(t), a); }
        case "label": {
          const v = a.variable; let val = v === "locator" ? cx.cite && cx.cite.locator : it[v]; if (!val) return [];
          let tn = v; if (v === "locator") { const m = /^(chap|chapter|ch|sec|section|vol|fig|n|para)/i.exec(val); tn = m ? { chap: "chapter", chapter: "chapter", ch: "chapter", sec: "section", section: "section", vol: "volume", fig: "figure", para: "paragraph" }[m[1].toLowerCase()] || "page" : "page"; val = String(val).replace(/^[a-z]+\.?\s*/i, ""); }
          const pl = a.plural === "always" ? true : a.plural === "never" ? false : plural(val);
          return fmt(plainRun(term(tn, a.form || "long", pl)), a);
        }
        case "names": return renderNames(el, it, cx);
        case "date": return renderDate(el, it, cx);
        case "group": { const c0 = cx.vc, n0 = cx.vn; const r = seq(el.kids, it, cx, a.delimiter); const called = cx.vc - c0, ok = cx.vn - n0; cx.vc = c0 + (called ? 1 : 0); cx.vn = n0 + (called && ok ? 1 : 0); if (called && !ok) return []; return fmt(r, a); }
        case "choose": { for (const b of el.kids) { if (b.name === "else" || ((b.name === "if" || b.name === "else-if") && test(b, it, cx))) return seq(b.kids, it, cx); } return []; }
        default: return [];
      }
    }
    const newCx = o => Object.assign({ vc: 0, vn: 0, depth: 0, used: new Set() }, o);
    const out3 = rs => {
      const trim = s => s.replace(/\s+$/, "").replace(/\s{2,}/g, " ").replace(/([.,;:])\1+/g, "$1").replace(/\.\./g, ".");
      // merge neighbouring runs with the same formatting
      const m = []; rs.forEach(r => { const l = m[m.length - 1]; if (l && l.i === r.i && l.b === r.b) l.t += r.t; else m.push(Object.assign({}, r)); });
      const md = m.map(r => (r.b ? "**" : "") + (r.i ? "*" : "") + mdEsc(r.t) + (r.i ? "*" : "") + (r.b ? "**" : "")).join("");
      const html = m.map(r => (r.b ? "<b>" : "") + (r.i ? "<i>" : "") + escH(r.t) + (r.i ? "</i>" : "") + (r.b ? "</b>" : "")).join("");
      return { md: trim(md), html: trim(html), text: trim(m.map(r => r.t).join("")) };
    };
    function sortKeys(area, it, cx) { const s = kid(area, "sort"); if (!s) return null; return kids(s, "key").map(k => { const c = newCx(Object.assign({}, cx, { sortKey: true, areaOpts: pickInh(area) })); const t = k.attrs.variable ? (NAME_VARS.includes(k.attrs.variable) ? runsText(renderNames({ name: "names", attrs: { variable: k.attrs.variable }, kids: [{ name: "name", attrs: {}, kids: [] }] }, it, c)) : k.attrs.variable === "issued" || k.attrs.variable === "accessed" ? runsText(renderDate({ name: "date", attrs: { variable: k.attrs.variable }, kids: [] }, it, c)) : varText(it, k.attrs.variable, "", c)) : k.attrs.macro && macros[k.attrs.macro] ? runsText(seq(macros[k.attrs.macro].kids, it, c)) : ""; return { t: t.toLowerCase(), desc: k.attrs.sort === "descending" }; }); }
    const cmpKeys = (x, y) => { for (let i = 0; i < x.length; i++) { const a = x[i].t, b = y[i].t; if (a === b) continue; if (!a) return 1; if (!b) return -1; const r = /^\d+$/.test(a) && /^\d+$/.test(b) ? +a - +b : a.localeCompare(b); return x[i].desc ? -r : r; } return 0; };
    /** Bibliography order (the numbers of a numeric style follow it): sorted by the bibliography's <sort>, else citation order. */
    function order(keys, lib) {
      const ks = [...new Set(keys)].filter(k => lib[k]); if (!bib || !kid(bib, "sort")) return ks;
      const withK = ks.map((k, i) => ({ k, i, s: sortKeys(bib, lib[k], {}) })); withK.sort((a, b) => cmpKeys(a.s, b.s) || a.i - b.i); return withK.map(x => x.k);
    }
    const numOf = (key, cx) => { const o = cx && cx.order ? order(cx.order, cx.lib || {}) : null; const i = o ? o.indexOf(key) : -1; return i >= 0 ? i + 1 : 0; };
    function citeRuns(c, it, cx) { const layout = kid(cit, "layout"); return seq(layout.kids, it, newCx({ cite: c, num: numOf(c.key, cx) || cx.fallbackNum || 0, suppressAuthor: !!c.suppress, areaOpts: pickInh(cit) })); }
    /** Citation cluster → {text, miss, missing}. narrative: "Author (2017)" / "Author [1]". */
    function cluster(items, lib, narrative, cx0) {
      const cx = Object.assign({ lib }, cx0 || {}); if (!cx.order) cx.order = items.map(c => c.key);
      const layout = kid(cit, "layout"); const la = layout.attrs;
      let list = items.map((c, i) => ({ c, i, it: lib[c.key] }));
      const miss = list.filter(x => !x.it).map(x => x.c.key);
      const csort = kid(cit, "sort"); if (csort) list.sort((a, b) => (!a.it || !b.it ? a.i - b.i : cmpKeys(sortKeys(cit, a.it, { num: numOf(a.c.key, cx) }), sortKeys(cit, b.it, { num: numOf(b.c.key, cx) })) || a.i - b.i));
      const one = x => {
        if (!x.it) return x.c.key + "?";
        const inner = runsText(fmt(citeRuns(x.c, x.it, cx), {}));
        const core = [x.c.prefix, inner + (x.c.suffix ? (/^[,;]/.test(x.c.suffix) ? "" : ", ") + x.c.suffix : "")].filter(Boolean).join(" ");
        return core;
      };
      if (narrative) {
        const x = list[0]; if (!x || !x.it) return { text: (x ? x.c.key : "") + "?", miss: true, missing: miss };
        const as = (x.it.author && x.it.author.length ? x.it.author : x.it.editor) || []; const fam = as.map(n => n.literal || n.family || n.given || "");
        const who = !fam.length ? "“" + String(x.it.title || x.it.id) + "”" : fam.length === 1 ? fam[0] : fam.length === 2 ? fam[0] + " and " + fam[1] : fam[0] + " et al.";
        const rest = runsText(fmt(citeRuns(Object.assign({}, x.c, { suppress: true }), x.it, cx), {}));
        const bare = rest.replace(/^[([]|[)\]]$/g, "");
        return { text: numeric ? `${who} ${runsText(fmt(plainRun(one(x)), la))}` : `${who} (${bare || rest})`, miss: false, missing: miss };
      }
      const parts = list.map(one);
      return { text: runsText(fmt(plainRun(parts.join(la.delimiter != null ? la.delimiter : "; ")), la)), miss: miss.length > 0, missing: miss };
    }
    /** One bibliography entry → {md, html, text}. cx.order: keys in citation order (numbers). */
    function entry(it, cx0) {
      const cx = cx0 || {}; if (!bib) { const r = cluster([{ key: it.id }], { [it.id]: it }, false, cx); return { md: mdEsc(r.text), html: escH(r.text), text: r.text }; }
      const layout = kid(bib, "layout"); const rs = seq(layout.kids, it, newCx({ num: numOf(it.id, Object.assign({ lib: { [it.id]: it } }, cx, { lib: Object.assign({ [it.id]: it }, cx.lib || {}) })) || 1, areaOpts: pickInh(bib) }));
      return out3(fmt(rs, layout.attrs));
    }
    function bibliography(keys, lib) { const ks = order(keys, lib); return ks.map((k, i) => Object.assign({ key: k }, entry(lib[k], { order: keys, lib, fallbackNum: i + 1 }))); }
    return { id, title, numeric, cluster, entry, bibliography, order };
  }

  /* Built-in styles: our own compact CSL (not copies of the official repository's files). */
  const IEEE = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0" demote-non-dropping-particle="sort-only">
  <info><title>IEEE</title><id>ieee</id></info>
  <macro name="author"><names variable="author"><name initialize-with=". " and="text" delimiter=", " et-al-min="7" et-al-use-first="1"/><label form="short" prefix=", "/><substitute><names variable="editor"/></substitute></names></macro>
  <macro name="editor"><names variable="editor"><name initialize-with=". " and="text" delimiter=", "/><label form="short" prefix=", " text-case="capitalize-first"/></names></macro>
  <macro name="year"><choose><if variable="issued"><date variable="issued"><date-part name="year"/></date></if><else><text term="no date" form="short"/></else></choose></macro>
  <macro name="link"><choose><if variable="DOI"><text variable="DOI" prefix="doi: "/></if><else-if variable="URL"><group delimiter=" "><text term="online" text-case="capitalize-first" prefix="[" suffix="]."/><text value="Available:"/><text variable="URL"/></group></else-if></choose></macro>
  <macro name="pub"><group delimiter=": "><text variable="publisher-place"/><text variable="publisher"/></group></macro>
  <citation et-al-min="3" et-al-use-first="1">
    <sort><key variable="citation-number"/></sort>
    <layout delimiter=", "><group prefix="[" suffix="]" delimiter=", "><text variable="citation-number"/><group delimiter=" "><label variable="locator" form="short"/><text variable="locator"/></group></group></layout>
  </citation>
  <bibliography entry-spacing="0" second-field-align="flush">
    <layout>
      <text variable="citation-number" prefix="[" suffix="] "/>
      <text macro="author" suffix=", "/>
      <choose>
        <if type="book report thesis manuscript" match="any">
          <text variable="title" font-style="italic"/>
          <group prefix=", "><number variable="edition" form="ordinal" suffix=" ed."/></group>
          <group prefix=". " delimiter=", "><text macro="pub"/><text macro="year"/></group>
          <text value="."/>
        </if>
        <else-if type="chapter paper-conference" match="any">
          <text variable="title" quotes="true" suffix=","/>
          <group prefix=" " delimiter=" "><text term="in"/><text variable="container-title" font-style="italic"/></group>
          <group prefix=", "><text macro="editor"/></group>
          <group prefix=". " delimiter=", "><text macro="pub"/><text macro="year"/><group delimiter=" "><label variable="page" form="short"/><text variable="page"/></group></group>
          <text value="."/>
        </else-if>
        <else-if type="article-journal article-magazine article-newspaper" match="any">
          <text variable="title" quotes="true" suffix=","/>
          <group prefix=" " delimiter=", "><text variable="container-title" font-style="italic"/><group delimiter=" "><text term="volume" form="short"/><text variable="volume"/></group><group delimiter=" "><text term="issue" form="short"/><text variable="issue"/></group><group delimiter=" "><label variable="page" form="short"/><text variable="page"/></group><text macro="year"/></group>
          <text value="."/>
        </else-if>
        <else>
          <text variable="title" quotes="true" suffix=","/>
          <group prefix=" " delimiter=", "><text variable="container-title"/><text macro="year"/></group>
          <text value="."/>
        </else>
      </choose>
      <text macro="link" prefix=" "/>
    </layout>
  </bibliography>
</style>`;
  const HARVARD = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Harvard</title><id>harvard</id></info>
  <macro name="author-short"><names variable="author"><name form="short" and="text" delimiter=", " delimiter-precedes-last="never" et-al-min="4" et-al-use-first="1"/><substitute><names variable="editor"/><text variable="title" font-style="italic"/></substitute></names></macro>
  <macro name="author"><names variable="author"><name name-as-sort-order="all" initialize-with="." and="text" delimiter=", " delimiter-precedes-last="never" sort-separator=", "/><label form="short" prefix=" (" suffix=")"/><substitute><names variable="editor"/><text variable="title" font-style="italic"/></substitute></names></macro>
  <macro name="year"><choose><if variable="issued"><date variable="issued"><date-part name="year"/></date></if><else><text term="no date" form="short"/></else></choose></macro>
  <macro name="eds"><names variable="editor"><name initialize-with="." and="text" delimiter=", " delimiter-precedes-last="never"/><label form="short" prefix=" (" suffix=")"/></names></macro>
  <citation et-al-min="4" et-al-use-first="1">
    <sort><key macro="author-short"/><key variable="issued"/></sort>
    <layout prefix="(" suffix=")" delimiter="; "><group delimiter=", "><group delimiter=" "><text macro="author-short"/><text macro="year"/></group><group delimiter=" "><label variable="locator" form="short"/><text variable="locator"/></group></group></layout>
  </citation>
  <bibliography hanging-indent="true">
    <sort><key macro="author"/><key variable="issued"/></sort>
    <layout>
      <text macro="author" suffix=" "/>
      <text macro="year" prefix="(" suffix=") "/>
      <choose>
        <if type="book report thesis manuscript" match="any">
          <text variable="title" font-style="italic" suffix=". "/>
          <number variable="edition" form="ordinal" suffix=" edn. "/>
          <group delimiter=": " suffix="."><text variable="publisher-place"/><text variable="publisher"/></group>
        </if>
        <else-if type="chapter paper-conference" match="any">
          <text variable="title" quotes="true" suffix=", "/>
          <group delimiter=" " suffix=". "><text term="in" text-case="capitalize-first" suffix=":"/><text macro="eds" suffix=","/><text variable="container-title" font-style="italic"/></group>
          <group delimiter=": " suffix=", "><text variable="publisher-place"/><text variable="publisher"/></group>
          <group delimiter=" " suffix="."><label variable="page" form="short"/><text variable="page"/></group>
        </else-if>
        <else-if type="article-journal article-magazine article-newspaper" match="any">
          <text variable="title" quotes="true" suffix=", "/>
          <text variable="container-title" font-style="italic"/>
          <group prefix=", "><text variable="volume"/><text variable="issue" prefix="(" suffix=")"/></group>
          <group prefix=", " delimiter=" "><label variable="page" form="short"/><text variable="page"/></group>
          <text value="."/>
        </else-if>
        <else>
          <text variable="title" font-style="italic" suffix=". "/>
          <text variable="container-title" suffix=". "/>
        </else>
      </choose>
      <choose><if variable="DOI"><text variable="DOI" prefix=" doi:"/></if><else-if variable="URL"><group prefix=" "><text term="available at" text-case="capitalize-first" suffix=": "/><text variable="URL"/></group></else-if></choose>
    </layout>
  </bibliography>
</style>`;
  const BUILTIN = { ieee: IEEE, harvard: HARVARD };
  return { parseXml, compile, BUILTIN };
})();
try { module.exports = W12Csl; } catch (e) { /* the page: a global */ }

/* ======================================================================
   App integration
   ====================================================================== */
const W12N = (() => {
  if (!globalThis.document || !globalThis.ZK || !ZK.createNote || !globalThis.AFP) return null;
  const W = { csl: W12Csl, perf: {}, test: {}, files: [], lastCopy: "" };
  const IT = (k, fb, v) => LX("w12n." + k, fb, v);
  const $q = (s, r) => (r || document).querySelector(s);
  const $qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const zkOn = () => !!(ZK.on && ZK.on());
  const isNote = p => !!(p && p.zk && !p.zk.box && p.zk.id && !p.deletedAt);
  const titleOf = p => AFP.titleOf(p);
  const curPid = () => (/^page-(.+)$/.exec(String(S.route || "")) || [])[1] || null;
  const flush = () => { try { if (window.W9P && W9P.flush) W9P.flush(); } catch (e) { /* next flush */ } };
  Object.assign(ICONS, {
    w12nhash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
    w12nsrc: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    w12ngoal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  });

  /* ======================================================================
     2. COPY NOTE ID / LINK, CHANGE NOTE ID
     ====================================================================== */
  const cleanT = s => String(s || "").replace(/[[\]|\n]/g, " ").replace(/\s+/g, " ").trim();
  const linkOf = p => `[[${p.zk.id} ${cleanT(titleOf(p))}]]`;
  async function copyText(text) {
    W.lastCopy = text;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* fall back */ }
    try { const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  }
  W.copyText = copyText; W.linkOf = linkOf;
  ACT["w12n-copy-id"] = (el, e, c) => { const p = AFP.get(c.v); if (!isNote(p)) return; copyText(String(p.zk.id)).then(() => toast(IT("copiedId", "Copied the note ID {id}.", { id: p.zk.id }))); };
  ACT["w12n-copy-link"] = (el, e, c) => { const p = AFP.get(c.v); if (!isNote(p)) return; const l = linkOf(p); copyText(l).then(() => toast(IT("copiedLink", "Copied {link}.", { link: l }))); };
  const ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,39}$/u;
  const allRecs = () => Object.values(S.pages || {}).filter(Boolean);
  /** Change a note's ID. Links by ID ([[old]], [[old Title]], [[old|alias]], [[old#Heading]], ![[old …]]) in every page and the
   * Folgezettel origin (zk.up) of other notes follow. Returns {count, undo} or {error}. */
  function changeId(pid, raw) {
    const p = AFP.get(pid); if (!isNote(p)) return { error: "note" };
    const nid = String(raw || "").trim(); const old = String(p.zk.id);
    if (nid === old) return { count: 0, undo: () => {} };
    if (!ID_RE.test(nid)) return { error: "format" };
    if (allRecs().some(g => g.zk && String(g.zk.id) === nid)) return { error: "taken" };
    const changes = []; let count = 0;
    allRecs().forEach(g => {
      if (typeof g.body !== "string" || !g.body.includes(old)) return;
      const nb = ZK.core.mapLinks(g.body, inner => {
        const bar = inner.indexOf("|"); const tgt = bar < 0 ? inner : inner.slice(0, bar); const hash = tgt.indexOf("#"); const base = (hash < 0 ? tgt : tgt.slice(0, hash)).trim();
        if (base !== old && !base.startsWith(old + " ")) return null;
        count++; return nid + inner.slice(inner.indexOf(old) + old.length);
      });
      if (nb !== g.body) changes.push({ id: g.id, before: g.body, after: nb });
    });
    const ups = allRecs().filter(g => g.zk && g.id !== pid && (String(g.zk.up || "") === old || String(g.zk.mergedInto || "") === old));
    changes.forEach(c => AFP.update(c.id, { body: c.after }, true));
    ups.forEach(g => ZK.setZk(g.id, Object.assign({}, String(g.zk.up || "") === old ? { up: nid } : {}, String(g.zk.mergedInto || "") === old ? { mergedInto: nid } : {})));
    ZK.setZk(pid, { id: nid }); flush();
    const undo = () => {
      const q = AFP.get(pid); if (!q || !q.zk || String(q.zk.id) !== nid) return;
      changes.forEach(c => { const g = AFP.get(c.id); if (g && g.body === c.after) AFP.update(c.id, { body: c.before }, true); });
      ups.forEach(g => { const x = AFP.get(g.id); if (!x || !x.zk) return; ZK.setZk(g.id, Object.assign({}, String(x.zk.up || "") === nid ? { up: old } : {}, String(x.zk.mergedInto || "") === nid ? { mergedInto: old } : {})); });
      ZK.setZk(pid, { id: old }); flush(); scheduleRender();
    };
    return { count, changes: changes.length, undo };
  }
  W.changeId = changeId;
  ACT["w12n-edit-id"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return;
    openModal(`<h2>${esc(IT("idTitle", "Change the note ID"))}</h2><p class="sub">${esc(IT("idSub", "Links that use the ID, like [[{id}]] or [[{id} Title]], change with it in every note.", { id: p.zk.id }))}</p><form data-form="w12n-id" data-v="${esc(p.id)}" autocomplete="off"><label class="lbl">${esc(IT("idNew", "New ID"))}<input class="ctl mono" name="id" value="${esc(p.zk.id)}" maxlength="40" spellcheck="false" aria-describedby="w12n-id-err"></label><p id="w12n-id-err" class="w12n-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("idSave", "Change ID"))}</button></div></form>`);
    setTimeout(() => { const i = $q('#modalWrap input[name="id"]'); if (i) { i.focus(); i.select(); } }, 30);
  };
  ACT["form:w12n-id"] = f => {
    const pid = f.dataset.v; const r = changeId(pid, f.id.value); const err = $q("#w12n-id-err");
    if (r.error) { if (err) err.textContent = r.error === "taken" ? IT("idTaken", "Another note already has this ID.") : IT("idFormat", "Use letters, digits, dots, dashes or underscores (no spaces), up to 40 characters."); return; }
    closeModal(); toast(IT("idDone", "{count, plural, =0 {Changed the ID.} one {Changed the ID and # link.} other {Changed the ID and # links.}}", { count: r.count }), r.undo); renderBody();
  };

  /* ======================================================================
     3. #TAG AUTOCOMPLETE (Obsidian, Zettlr, The Archive)
     ====================================================================== */
  const TAC = { el: null, items: [], i: 0, cx: null };
  const TAG_BEFORE = /(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)$/u;
  function tagMatches(part) {
    const all = ZK.tagTree ? ZK.tagTree() : {}; const q = String(part || "").toLowerCase();
    return Object.keys(all).map(t => ({ t, n: all[t], s: t.startsWith(q) ? 3 : t.split("/").some(x => x.startsWith(q)) ? 2 : t.includes(q) ? 1 : 0 }))
      .filter(x => x.s && x.t !== q).sort((a, b) => b.s - a.s || b.n - a.n || a.t.localeCompare(b.t)).slice(0, 8);
  }
  W.tagMatches = part => tagMatches(part).map(x => x.t);
  function tacClose() { if (TAC.el) TAC.el.remove(); TAC.el = null; TAC.items = []; TAC.cx = null; W.tagPop = { open: false }; }
  function tacRender() {
    if (!TAC.el) {
      TAC.el = document.createElement("div"); TAC.el.className = "w12n-tac afe-pop"; TAC.el.id = "w12n-tac"; TAC.el.setAttribute("role", "listbox"); TAC.el.setAttribute("aria-label", IT("tagsAria", "Tags"));
      TAC.el.addEventListener("mousedown", e => { const b = e.target.closest("[data-k]"); e.preventDefault(); if (b) tacPick(+b.dataset.k); }); document.body.appendChild(TAC.el);
    }
    TAC.el.innerHTML = TAC.items.map((x, k) => `<button type="button" role="option" class="w12n-tac-i${k === TAC.i ? " on" : ""}" aria-selected="${k === TAC.i}" data-k="${k}"><span>#${esc(x.t)}</span><span class="muted">${x.n}</span></button>`).join("") + `<div class="w12n-tac-f">${esc(IT("tagsHint", "↑ ↓ choose · Enter or Tab insert · Esc close"))}</div>`;
    const r = TAC.cx.rect; const w = Math.min(280, window.innerWidth - 16); TAC.el.style.width = w + "px"; TAC.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
    const h = TAC.el.offsetHeight; TAC.el.style.top = (r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
    W.tagPop = { open: true, items: TAC.items.map(x => x.t), i: TAC.i };
  }
  function tacUpdate(ed) {
    if (!zkOn()) return tacClose();
    if (window.W11N && W11N.picker && W11N.picker.open) return tacClose();
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return tacClose();
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node) || (node.parentElement && node.parentElement.closest("code,pre,.afe-atom,a"))) return tacClose();
    const before = node.nodeValue.slice(0, sel.anchorOffset); if (before.lastIndexOf("[[") > before.lastIndexOf("]]")) return tacClose();
    const m = TAG_BEFORE.exec(before); if (!m) return tacClose();
    const items = tagMatches(m[2]); if (!items.length) return tacClose();
    const rr = sel.getRangeAt(0).cloneRange(); const rect = rr.getClientRects()[0] || (node.parentElement && node.parentElement.getBoundingClientRect()) || { left: 8, top: 8, bottom: 24 };
    if (!TAC.cx || TAC.cx.part !== m[2]) TAC.i = 0;
    TAC.cx = { node, start: sel.anchorOffset - m[2].length - 1, end: sel.anchorOffset, ed, rect, part: m[2] }; TAC.items = items; TAC.i = Math.min(TAC.i, items.length - 1); tacRender();
  }
  function tacPick(k) {
    const x = TAC.items[k], cx = TAC.cx; if (!x || !cx || !cx.node.isConnected) return tacClose();
    const after = cx.node.nodeValue.slice(cx.end); const text = "#" + x.t + (/^[\s ]/.test(after) ? "" : " ");
    const r = document.createRange(); r.setStart(cx.node, cx.start); r.setEnd(cx.node, cx.end); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); cx.ed.focus();
    let ok = false; try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
    if (!ok) { r.deleteContents(); const tn = document.createTextNode(text); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); cx.ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })); }
    W.lastTag = x.t; tacClose();
  }
  document.addEventListener("input", e => { const ed = e.target && e.target.closest && e.target.closest('[contenteditable="true"]'); if (!ed || !ed.closest(".afp-doc[data-afp-page] .afp-seg")) { if (TAC.el) tacClose(); return; } setTimeout(() => tacUpdate(ed), 0); }, true);
  window.addEventListener("keydown", e => {
    if (!TAC.el || e.isComposing) return; const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") { TAC.i = (TAC.i + (k === "ArrowDown" ? 1 : -1) + TAC.items.length) % TAC.items.length; tacRender(); }
    else if (k === "Enter" || k === "Tab") tacPick(TAC.i);
    else if (k === "Escape") tacClose();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener("mousedown", e => { if (TAC.el && !TAC.el.contains(e.target)) tacClose(); }, true);
  document.addEventListener("focusout", () => setTimeout(() => { if (TAC.el && !(document.activeElement && document.activeElement.isContentEditable)) tacClose(); }, 0));

  /* ======================================================================
     4. WARM-UP: the [[ picker's page index and folded titles, and the note index, in idle time
     ====================================================================== */
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
  let warmKey = "";
  function warm(pid) {
    const key = pid + ":" + Object.keys(S.pages || {}).length; if (warmKey === key || !window.W11N || !W11N.items) return; warmKey = key;
    idle(() => { const t0 = performance.now(); try { ZK.index(); W11N.items("", pid); W11N.items("e", pid); } catch (e) { /* picker builds it on first use */ } W.perf.warm = Math.round(performance.now() - t0); W.perf.warmed = (W.perf.warmed || 0) + 1; });
  }
  W.warm = warm;

  /* ======================================================================
     5. NOTE HEAD: copy / change ID, source mode, word goal
     ====================================================================== */
  const wordsOf = md => (window.AFE && AFE.stats ? AFE.stats(md).words : (String(md || "").match(/\S+/g) || []).length);
  const goalText = (n, g) => IT("goalProg", "{n} / {goal} words", { n, goal: g });
  const goalHTML = p => {
    const g = +p.zk.goal || 0; if (!g) return `<button type="button" class="btn sm w12n-goalb" data-act="w12n-goal" data-v="${esc(p.id)}" title="${esc(IT("goalSetTip", "Set a writing target (word goal) for this note"))}">${ic("w12ngoal")}<span>${esc(IT("goalSet", "Word goal"))}</span></button>`;
    const n = wordsOf(p.body); const pc = Math.min(100, Math.round((n / g) * 100));
    return `<button type="button" class="w12n-goal${n >= g ? " done" : ""}" data-act="w12n-goal" data-v="${esc(p.id)}" data-w12n-goal="${esc(p.id)}" title="${esc(IT("goalTip", "Writing target: {goal} words. Click to change.", { goal: g }))}"><progress max="100" value="${pc}" aria-label="${esc(IT("goalAria", "Word goal progress"))}"></progress><span>${esc(goalText(n, g))}</span></button>`;
  };
  ZK.headExtra.push(p => `<span class="w12n-idtools"><button type="button" class="icon-btn sm" data-act="w12n-copy-id" data-v="${esc(p.id)}" aria-label="${esc(IT("copyId", "Copy note ID"))}" title="${esc(IT("copyId", "Copy note ID"))}">${ic("copy")}</button><button type="button" class="icon-btn sm" data-act="w12n-copy-link" data-v="${esc(p.id)}" aria-label="${esc(IT("copyLink", "Copy [[link]] to this note"))}" title="${esc(IT("copyLink", "Copy [[link]] to this note"))}">${ic("link")}</button><button type="button" class="icon-btn sm" data-act="w12n-edit-id" data-v="${esc(p.id)}" aria-label="${esc(IT("editId", "Change note ID"))}" title="${esc(IT("editId", "Change note ID"))}">${ic("edit")}</button></span>`
    + goalHTML(p)
    + `<button type="button" class="btn sm w12n-srcb${S.ui.w12nSrc === p.id ? " on" : ""}" data-act="w12n-src" data-v="${esc(p.id)}" aria-pressed="${S.ui.w12nSrc === p.id}" title="${esc(IT("srcTip", "Show the note as plain Markdown text"))}">${ic("w12nsrc")}<span>${esc(IT("src", "Source"))}</span></button>`);
  ACT["w12n-goal"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return;
    openModal(`<h2>${esc(IT("goalTitle", "Word goal"))}</h2><p class="sub">${esc(IT("goalSub", "A writing target for this note. The note head shows your progress. 0 removes it."))}</p><form data-form="w12n-goal" data-v="${esc(p.id)}"><label class="lbl">${esc(IT("goalWords", "Words"))}<input class="ctl" type="number" name="goal" min="0" max="100000" step="50" value="${esc(String(+p.zk.goal || ""))}" style="max-width:160px"></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("save", "Save"))}</button></div></form>`);
  };
  ACT["form:w12n-goal"] = f => { const v = Math.max(0, Math.min(100000, Math.round(+f.goal.value) || 0)); ZK.setZk(f.dataset.v, { goal: v || undefined }); flush(); closeModal(); renderBody(); };
  let goalT = null;
  document.addEventListener("input", e => {
    const doc = e.target && e.target.closest && e.target.closest(".afp-doc[data-afp-page]"); if (!doc) return; clearTimeout(goalT);
    goalT = setTimeout(() => { const p = AFP.get(doc.dataset.afpPage); const el = $q(`[data-w12n-goal="${CSS.escape(doc.dataset.afpPage)}"]`); if (!p || !el || !(+(p.zk || {}).goal)) return; const g = +p.zk.goal, n = wordsOf(p.body); el.querySelector("progress").value = Math.min(100, Math.round((n / g) * 100)); el.querySelector("span").textContent = goalText(n, g); el.classList.toggle("done", n >= g); }, 300);
  });

  /* ---------- source mode: the whole note as raw Markdown in a text area ---------- */
  ACT["w12n-src"] = (el, e, c) => {
    const pid = c.v; const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`);
    if (document.activeElement && doc && doc.contains(document.activeElement)) document.activeElement.blur(); flush();
    S.ui.w12nSrc = S.ui.w12nSrc === pid ? null : pid; renderBody();
    if (S.ui.w12nSrc) setTimeout(() => { const ta = $q(`textarea[data-w12n-src="${CSS.escape(pid)}"]`); if (ta) ta.focus(); }, 30);
  };
  W.srcMode = pid => S.ui.w12nSrc === pid;
  function mountSource(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); const body = doc && $q(".afp-body", doc); const p = AFP.get(pid); if (!body || !p) return false;
    body.innerHTML = `<textarea class="ctl w12n-srcta mono" data-w12n-src="${esc(pid)}" spellcheck="true" dir="auto" aria-label="${esc(IT("srcAria", "Note text as Markdown"))}"></textarea><p class="muted w12n-small">${esc(IT("srcHelp", "Source mode: you are editing the Markdown itself. Press Source again to see it formatted."))}</p>`;
    const ta = $q("textarea", body); ta.value = String(p.body || ""); const fit = () => { ta.style.height = "auto"; ta.style.height = Math.max(240, ta.scrollHeight + 4) + "px"; }; fit();
    ta.addEventListener("input", () => { AFP.update(pid, { body: ta.value }, true); fit(); });
    return true;
  }
  ZK.panelEnd.push(() => ""); // keeps the hook list shape stable for other modules

  /* ======================================================================
     6. OUTLINE AND LOCAL GRAPH IN THE OBSIDIAN- / ZETTLR-STYLE SIDEBAR
     ====================================================================== */
  const lookSide = () => ["obsidian", "zettlr"].includes(String((window.LF && LF.notesLook ? LF.notesLook() : S.settings.notesLook) || ""));
  function headings(md) {
    const out = []; let code = false;
    String(md || "").split("\n").forEach(ln => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return; } if (code) return; const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(ln); if (m) out.push({ level: m[1].length, text: m[2].replace(/\s\^[a-z0-9]{4,12}$/, "").replace(/[*_`]/g, "").trim() }); });
    return out;
  }
  W.headings = headings;
  ZK.panelTop.push(p => {
    if (!lookSide()) return "";
    const hs = headings(p.body); const min = hs.length ? Math.min(...hs.map(h => h.level)) : 1;
    const outline = `<div class="zk-sub w12n-outline"><h3>${esc(IT("outline", "Outline"))} <span class="muted">${hs.length}</span></h3>${hs.length ? `<nav aria-label="${esc(IT("outline", "Outline"))}">${hs.map(h => `<button type="button" class="w12n-oh" style="--l:${h.level - min}" data-act="w12n-jump" data-v="${esc(p.id)}" data-h="${esc(h.text)}">${esc(h.text)}</button>`).join("")}</nav>` : `<p class="muted zk-small">${esc(IT("noHeadings", "No headings in this note."))}</p>`}</div>`;
    const lg = `<div class="zk-sub w12n-lgs"><h3>${esc(IT("localGraph", "Local graph"))}</h3><canvas class="w12n-lg" data-w12n-lg="${esc(p.id)}" role="img" tabindex="0" aria-label="${esc(IT("lgAria", "Notes linked to this note. Click one to open it."))}"></canvas><button type="button" class="btn sm" data-act="zk-local" data-v="${esc(p.id)}">${esc(IT("lgOpen", "Open in the graph"))}</button></div>`;
    return outline + lg;
  });
  ACT["w12n-jump"] = (el, e, c) => { if (window.W11N && W11N.jump) W11N.jump(c.v, el.dataset.h, ""); };
  const LG = new WeakMap();
  function drawLocal(cv) {
    const pid = cv.dataset.w12nLg; const ix = ZK.index(); const me = ix.byPid.get(pid); if (!me) return;
    const ids = [pid]; [...(ix.out.get(pid) || []), ...(ix.inn.get(pid) || [])].forEach(id => { if (!ids.includes(id) && ids.length < 60) ids.push(id); });
    const at = new Map(ids.map((id, i) => [id, i])); const edges = [];
    ids.forEach((id, i) => (ix.out.get(id) || new Set()).forEach(q => { const j = at.get(q); if (j != null && j !== i) edges.push([i, j]); }));
    const L = ZK.core.layout(ids.length, edges, { iterations: 120, seed: 3 });
    const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth || 240, h = cv.clientHeight || 180; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < ids.length; i++) { a = Math.min(a, L.x[i]); b = Math.min(b, L.y[i]); c = Math.max(c, L.x[i]); d = Math.max(d, L.y[i]); }
    const s = Math.min(3, Math.min((w - 30) / Math.max(1, c - a), (h - 30) / Math.max(1, d - b))); const tx = w / 2 - ((a + c) / 2) * s, ty = h / 2 - ((b + d) / 2) * s;
    const pos = ids.map((id, i) => [L.x[i] * s + tx, L.y[i] * s + ty]);
    const x = cv.getContext("2d"); if (!x) return; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    const css = (n, fb) => { try { return getComputedStyle(document.body).getPropertyValue(n).trim() || fb; } catch (e) { return fb; } };
    x.strokeStyle = css("--muted", "#888"); x.globalAlpha = 0.5; x.beginPath(); edges.forEach(([i, j]) => { x.moveTo(pos[i][0], pos[i][1]); x.lineTo(pos[j][0], pos[j][1]); }); x.stroke(); x.globalAlpha = 1;
    x.font = "10px " + (css("--f-body", "sans-serif") || "sans-serif"); x.textAlign = "center";
    ids.forEach((id, i) => { const q = ix.byPid.get(id); x.beginPath(); x.arc(pos[i][0], pos[i][1], i === 0 ? 6 : 4, 0, Math.PI * 2); x.fillStyle = i === 0 ? css("--accent", "#2C6A55") : css("--muted", "#888"); x.fill(); if (ids.length <= 14 || i === 0) { x.fillStyle = css("--fg", "#222"); const t = String(titleOf(q)); x.fillText(t.length > 22 ? t.slice(0, 21) + "…" : t, pos[i][0], pos[i][1] + 15); } });
    LG.set(cv, { ids, pos }); W.lastLocal = { pid, nodes: ids.length, edges: edges.length };
  }
  document.addEventListener("click", e => {
    const cv = e.target && e.target.closest && e.target.closest("canvas.w12n-lg"); if (!cv) return; const g = LG.get(cv); if (!g) return;
    const r = cv.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top; let best = -1, bd = 144;
    g.pos.forEach(([x, y], i) => { const dd = (x - px) ** 2 + (y - py) ** 2; if (dd < bd) { bd = dd; best = i; } });
    if (best > 0) go("page-" + g.ids[best]);
  });
  W.localPos = pid => { const cv = $q(`canvas[data-w12n-lg="${CSS.escape(pid)}"]`); const g = cv && LG.get(cv); if (!g) return null; const r = cv.getBoundingClientRect(); return g.ids.map((id, i) => ({ id, x: r.left + g.pos[i][0], y: r.top + g.pos[i][1] })); };

  /* ======================================================================
     7. FOOTNOTES AND LIVE QUERY BLOCKS (in the page editor, after each render)
     ====================================================================== */
  const FN_REF = /\[\^([\p{L}\p{N}_-]{1,40})\](?!:)/gu;
  function footDefs(md) { const m = new Map(); String(md || "").split("\n").forEach(ln => { const x = /^\[\^([\p{L}\p{N}_-]{1,40})\]:\s*(.*)$/u.exec(ln); if (x && !m.has(x[1])) m.set(x[1], x[2].trim()); }); return m; }
  W.footDefs = footDefs;
  function footnotes(root, md) {
    if (!root || !/\[\^/.test(md || "")) return 0; const defs = footDefs(md); const order = []; let n = 0;
    String(md).replace(/```[\s\S]*?```/g, "").replace(FN_REF, (m, id) => { if (!order.includes(id)) order.push(id); return m; });
    const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,a,textarea,.afe-ui,.w11n-embed")) continue; if (/\[\^[^\]]+\](?!:)/.test(nd.nodeValue)) nodes.push(nd); }
    nodes.forEach(t => {
      const v = t.nodeValue; let h = "", last = 0, hit = false; FN_REF.lastIndex = 0; let m;
      while ((m = FN_REF.exec(v))) { const id = m[1]; const num = order.indexOf(id) + 1 || order.push(id); const def = defs.get(id); hit = true; n++; h += esc(v.slice(last, m.index)) + `<sup class="afe-atom w12n-fn${def ? "" : " w12n-fn-miss"}" contenteditable="false" data-md="${esc(m[0])}" data-fn="${esc(id)}" data-act="w12n-fn" title="${esc(def || IT("fnMissing", "No footnote text yet: add a line “[^{id}]: …”", { id }))}">${num}</sup>`; last = m.index + m[0].length; }
      if (!hit) return; h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    // definition lines get their own look
    $qa("p", root).forEach(pp => { const x = /^\[\^([\p{L}\p{N}_-]{1,40})\]:/u.exec(pp.textContent || ""); pp.classList.toggle("w12n-fndef", !!x); if (x) pp.dataset.fnDef = x[1]; else delete pp.dataset.fnDef; });
    return n;
  }
  W.footnotes = footnotes;
  ACT["w12n-fn"] = (el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } const doc = el.closest(".afp-doc"); const d = doc && $q(`p[data-fn-def="${CSS.escape(el.dataset.fn)}"]`, doc); if (d) { d.scrollIntoView({ block: "center" }); d.classList.remove("w12n-flash"); void d.offsetWidth; d.classList.add("w12n-flash"); } };
  /** Results of a ```query block: notes matching the slip-box search language (js/wave11-search.js), else titles / text. */
  function queryHits(q) {
    q = String(q || "").trim(); if (!q) return [];
    if (zkOn()) { try { return ZK.search(q).slice(0, 50); } catch (e) { return []; } }
    const ws = q.toLowerCase().split(/\s+/); return AFP.pages().filter(p => { const h = (titleOf(p) + " " + (p.body || "")).toLowerCase(); return ws.every(w => h.includes(w)); }).slice(0, 50);
  }
  W.queryHits = q => queryHits(q).map(p => p.id);
  function queries(root, pid) {
    let n = 0;
    $qa('.afe-code[data-lang="query"]', root).forEach(box => {
      if (box.closest(".w11n-embed")) return; const pre = $q(":scope > pre", box); const q = pre ? pre.textContent.replace(/​/g, "").trim() : ""; let res = $q(":scope > .w12n-qres", box);
      if (res && res.dataset.q === q) return; const hits = queryHits(q).filter(p => p.id !== pid);
      const html = `<div class="w12n-qh">${esc(IT("qResults", "{count, plural, =0 {No notes match} one {# note matches} other {# notes match}}", { count: hits.length }))}</div>${hits.slice(0, 20).map(p => `<button type="button" class="w12n-qi" data-act="nav" data-route="page-${esc(p.id)}" data-zk-prev="${esc(p.id)}">${p.zk && p.zk.id ? `<span class="zk-id mono">${esc(p.zk.id)}</span> ` : ""}${esc(titleOf(p))}</button>`).join("")}${hits.length > 20 ? `<div class="muted w12n-small">${esc(IT("qMore", "and {n} more", { n: hits.length - 20 }))}</div>` : ""}`;
      if (!res) { res = document.createElement("div"); res.className = "w12n-qres afe-ui"; res.contentEditable = "false"; res.setAttribute("role", "region"); res.setAttribute("aria-label", IT("qAria", "Search results")); box.appendChild(res); }
      res.dataset.q = q; res.innerHTML = html; n++;
    });
    return n;
  }
  W.queries = queries;
  function decorate(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); const p = AFP.get(pid); if (!doc || !p) return;
    $qa(".afp-seg", doc).forEach(seg => { footnotes(seg, p.body); queries(seg, pid); });
  }
  W.decorate = decorate;
  /* Large files of an imported vault (page.attachments, js/zettel.js importFiles) live in this device's file store: load them
     the first time their note is shown, then draw the note again. */
  const attBusy = new Set();
  /** Images and file links of the open note whose file just became available (the editor keeps its DOM between renders). */
  function fillAtts() {
    const F = window.W7D && W7D.files; if (!F || !F.urls) return 0; let n = 0;
    $qa("#viewBody img[data-att]").forEach(im => { const u = F.urls.get(im.dataset.att); if (u && im.getAttribute("src") !== u) { im.setAttribute("src", u); n++; } });
    $qa("#viewBody a[data-href^=\"attachment:\"]").forEach(a => { const u = F.urls.get(a.dataset.href.slice(11)); if (u && a.getAttribute("href") !== u) { a.setAttribute("href", u); a.setAttribute("download", a.textContent || "file"); n++; } });
    return n;
  }
  W.fillAtts = fillAtts;
  function loadAtts(p) {
    const F = window.W7D && W7D.files; if (!F || !F.urls || !Array.isArray(p.attachments) || attBusy.has(p.id)) return; fillAtts();
    const me = window.TrellisStorage && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser";
    const todo = p.attachments.filter(a => a && a.local === "idb" && a.device === me && !F.urls.has(a.id)); if (!todo.length) return;
    attBusy.add(p.id);
    Promise.all(todo.map(a => F.getFile(a.id).then(b => { if (b && !F.urls.has(a.id)) { F.urls.set(a.id, URL.createObjectURL(b)); return 1; } return 0; }, () => 0))).then(r => {
      attBusy.delete(p.id); void r; fillAtts();
    });
  }
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page") return; const pid = m.pageId; const p = AFP.get(pid); if (!p || p.deletedAt) return;
    if (S.ui.w12nSrc && S.ui.w12nSrc !== pid) S.ui.w12nSrc = null;
    if (S.ui.w12nSrc === pid) { mountSource(pid); return; }
    decorate(pid); loadAtts(p);
    if (zkOn() && isNote(p)) { warm(pid); $qa("canvas.w12n-lg").forEach(cv => { try { drawLocal(cv); } catch (e) { console.error(e); } }); }
  });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); const doc = seg && seg.closest(".afp-doc[data-afp-page]"); if (!doc) return; setTimeout(() => { if (!seg.contains(document.activeElement)) { const p = AFP.get(doc.dataset.afpPage); if (p) { footnotes(seg, p.body); queries(seg, p.id); } } }, 0); });

  /* ======================================================================
     8. CITATION STYLES (CSL) AND EXPORT WITH CITATIONS AS PDF / DOCX
     ====================================================================== */
  const B = () => (window.W11S && W11S.B) || null;
  const userStyles = () => (S.settings.w12nCsl && typeof S.settings.w12nCsl === "object" && !Array.isArray(S.settings.w12nCsl) ? S.settings.w12nCsl : {});
  const compiled = new Map();
  function register(id, xml, label) {
    const b = B(); if (!b || !b.ext) return null; const st = W12Csl.compile(xml, id); const key = id.startsWith("csl:") || BUILT[id] ? id : st.id;
    b.ext[key] = { label: label || st.title, numeric: st.numeric, cluster: st.cluster, entry: st.entry, bibliography: st.bibliography }; compiled.set(key, st); return key;
  }
  const BUILT = { ieee: "IEEE", harvard: "Harvard" };
  function registerAll() {
    const b = B(); if (!b || !b.ext) return; Object.keys(b.ext).forEach(k => { if (!BUILT[k] && !userStyles()[k]) delete b.ext[k]; });
    Object.keys(BUILT).forEach(k => { try { register(k, W12Csl.BUILTIN[k], BUILT[k]); } catch (e) { console.error(e); } });
    Object.entries(userStyles()).forEach(([k, v]) => { try { register(k, v.xml, v.title); } catch (e) { console.error(e); } });
  }
  registerAll(); whenReady(registerAll);
  /** Load a CSL style file (text). Returns the style id (and makes it the citation style) or throws. */
  function loadStyle(xml, name) {
    const st = W12Csl.compile(xml, name); const all = Object.assign({}, userStyles()); const keep = Object.keys(all).length >= 20 ? null : st.id;
    if (!keep && !all[st.id]) throw new Error("too many");
    all[st.id] = { title: st.title, xml: String(xml).slice(0, 400000), updatedAt: Date.now() }; S.settings.w12nCsl = all; register(st.id, xml, st.title);
    S.settings.w11sStyle = st.id; saveSettings(); return st.id;
  }
  W.loadStyle = loadStyle;
  ACT["w12n-csl-file"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    try { if (f.size > 400000) throw new Error("big"); const id = loadStyle(await f.text(), f.name.replace(/\.(csl|xml)$/i, "")); toast(IT("cslLoaded", "Loaded the citation style “{name}”.", { name: (B().ext[id] || {}).label || id })); renderBody(); }
    catch (e) { toast(IT("cslBad", "That file isn't a CSL citation style Trellis can read.")); }
  };
  ACT["w12n-csl-del"] = (el, e, c) => { const all = Object.assign({}, userStyles()); delete all[c.v]; S.settings.w12nCsl = all; if (S.settings.w11sStyle === c.v) S.settings.w11sStyle = "chicago"; saveSettings(); registerAll(); renderBody(); };
  {
    SETTINGS_SECTIONS.push({ id: "w12n-csl", title: () => IT("cslTitle", "Citation styles"), html: () => {
      const b = B(); const cur = S.settings.w11sStyle || "chicago"; const us = userStyles();
      const opts = [["chicago", IT("chicago", "Chicago author-date")], ["apa", IT("apa", "APA")]].concat(b && b.ext ? Object.keys(b.ext).map(k => [k, b.ext[k].label]) : []);
      return `<p class="muted w12n-small">${esc(IT("cslSub", "How citations like [@ahrens2017] look in notes and in exports (Markdown, PDF, Word). APA, Chicago, IEEE and Harvard are built in; load any CSL style file (.csl) for others."))}</p>
        <label class="lbl">${esc(IT("cslStyle", "Citation style"))}<select class="ctl" data-act-change="w11s-style" style="max-width:320px">${opts.map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? "selected" : ""}${k === "chicago" || k === "apa" ? "" : " data-ix-skip"}>${esc(l)}</option>`).join("")}</select></label>
        <label class="btn sm">${esc(IT("cslLoad", "Load a CSL style file"))}<input type="file" accept=".csl,.xml,application/xml,text/xml" hidden data-act-change="w12n-csl-file"></label>
        ${Object.keys(us).length ? `<ul class="w12n-csl-list">${Object.entries(us).map(([k, v]) => `<li><span>${esc(v.title || k)}</span><button type="button" class="btn sm" data-act="w12n-csl-del" data-v="${esc(k)}">${esc(IT("remove", "Remove"))}</button></li>`).join("")}</ul>` : ""}`;
    } });
    if (window.SETTINGS_CATEGORY_OF && typeof window.SETTINGS_CATEGORY_OF === "object") window.SETTINGS_CATEGORY_OF["w12n-csl"] = "general";
  }

  /* ---------- export with citations ---------- */
  const REFS_RE = /(^|\n)#{2,3} (References|Bibliography)\n[\s\S]*?(?=\n#{1,3} |$)/;
  const htmlToMdLite = h => String(h || "").replace(/<b>([\s\S]*?)<\/b>/g, "**$1**").replace(/<i>([\s\S]*?)<\/i>/g, "*$1*").replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot|#39);/g, (m, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" }[e]));
  /** {title, body (citations as text), refs: [{md, text}], heading} for page pid in the current citation style. */
  function citedDoc(pid) {
    const p = AFP.get(pid); const b = B(); if (!p || !b) return null; const lib = S.settings.w11sBib && typeof S.settings.w11sBib === "object" ? S.settings.w11sBib : {};
    const style = S.settings.w11sStyle === "apa" || (b.ext && b.ext[S.settings.w11sStyle]) ? S.settings.w11sStyle : "chicago";
    const md = String(p.body || "").replace(REFS_RE, "$1").replace(/\s+$/, ""); const keys = b.keysIn(md, k => !!lib[k]);
    const body = b.renderText(md, lib, style).replace(/\[\[page:[^|\]]*\|?([^\]]*)\]\]/g, "$1").replace(/\[\[([^\]\n]+)\]\]/g, (m, inner) => { const bar = inner.indexOf("|"); if (bar >= 0) return inner.slice(bar + 1); const ix = zkOn() ? ZK.index() : null; const l = ZK.core.parseLinks(m)[0]; const q = ix && l ? ix.resolve(l) : null; return q ? (l.rest || titleOf(q)) : inner; });
    const refs = b.bibliography(keys, lib, style).map(e => ({ md: htmlToMdLite(e.html), text: e.text }));
    return { title: titleOf(p), body, refs, heading: IT("refs", "References") };
  }
  W.citedDoc = citedDoc;
  const safeName = s => String(s || "note").replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "note";
  function deliver(filename, bytes, type) {
    W.files.push({ filename, type, bytes }); if (W.test.noDownload) return;
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes], { type })); a.download = filename; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(IT("saved", "Saved {name}", { name: filename })); } catch (e) { toast(IT("notSaved", "The file wasn't saved.")); }
  }
  function exportPdf(pid) {
    const d = citedDoc(pid); if (!d) return null; const P = window.W9P && W9P.PDF; if (!P) { toast(IT("pdfOff", "PDF export isn't available here.")); return null; }
    const md = d.body + (d.refs.length ? `\n\n## ${d.heading}\n\n` + d.refs.map(r => r.md).join("\n\n") : "") + "\n";
    const now = new Date(); const pad = n => String(n).padStart(2, "0");
    const r = P.build(d.title, md, { titleOf: id => { const x = AFP.get(id); return x ? titleOf(x) : ""; }, date: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}` });
    if (r.bad && r.bad.length) toast(IT("pdfChars", "Some characters can't be drawn by the built-in PDF fonts and show as “?”: {chars}", { chars: r.bad.slice(0, 6).join(" ") }));
    deliver(safeName(d.title) + ".pdf", r.bytes, "application/pdf"); return { md, bytes: r.bytes };
  }
  /* Minimal Word document (Office Open XML): headings, paragraphs, lists, quotes, code; bold / italic / code runs. */
  const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  function inlineRuns(t) {
    const out = []; const s = String(t).replace(/\\([*_`[\]\\])/g, "\u0001$1"); const re = /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*]+)\*|(^|[^\w])_([^_]+)_(?!\w)|\[([^\]]+)\]\([^)]+\)/g; let last = 0, m;
    const push = (x, f) => { x = x.replace(/\u0001/g, ""); if (x) out.push({ t: x, f }); };
    while ((m = re.exec(s))) { const pre = m[5] || ""; push(s.slice(last, m.index) + pre, ""); if (m[1] != null) push(m[1], "c"); else if (m[2] != null || m[3] != null) push(m[2] || m[3], "b"); else if (m[4] != null || m[6] != null) push(m[4] != null ? m[4] : m[6], "i"); else push(m[7], ""); last = m.index + m[0].length; }
    push(s.slice(last), ""); return out;
  }
  const runXml = r => `<w:r>${r.f ? `<w:rPr>${r.f === "b" ? "<w:b/>" : r.f === "i" ? "<w:i/>" : '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>'}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEsc(r.t)}</w:t></w:r>`;
  const para = (style, text, raw) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}${(raw ? [{ t: text, f: style === "Code" ? "c" : "" }] : inlineRuns(text)).map(runXml).join("")}</w:p>`;
  function docxXml(title, md) {
    const ps = [para("Title", title)]; let buf = [], code = null;
    const flushP = () => { if (buf.length) { ps.push(para("", buf.join(" "))); buf = []; } };
    String(md || "").split("\n").forEach(ln => {
      if (code) { if (/^\s*```/.test(ln)) { code.forEach(c => ps.push(para("Code", c, true))); code = null; } else code.push(ln); return; }
      if (/^\s*```/.test(ln)) { flushP(); code = []; return; }
      let m;
      if (!ln.trim()) { flushP(); return; }
      if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { flushP(); ps.push(para("Heading" + Math.min(3, m[1].length), m[2].replace(/\s\^[a-z0-9]{4,12}$/, ""))); return; }
      if ((m = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/.exec(ln))) { flushP(); ps.push(para("ListParagraph", "• " + m[1])); return; }
      if ((m = /^>\s?(.*)$/.exec(ln))) { flushP(); ps.push(para("Quote", m[1])); return; }
      buf.push(ln.trim());
    });
    flushP(); if (code) code.forEach(c => ps.push(para("Code", c, true)));
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${ps.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  }
  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>`
    + [1, 2, 3].map(n => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${[32, 28, 24][n - 1]}"/></w:rPr></w:style>`).join("")
    + `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/></w:pPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Code"><w:name w:val="Code"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Bibliography"><w:name w:val="Bibliography"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr></w:style></w:styles>`;
  /** A .docx file (Uint8Array) for a title and Markdown; refs become hanging-indent Bibliography paragraphs. */
  function docxBytes(title, md, refs, heading) {
    let doc = docxXml(title, md);
    if (refs && refs.length) doc = doc.replace("<w:sectPr>", para("Heading2", heading || "References") + refs.map(r => para("Bibliography", r)).join("") + "<w:sectPr>");
    const files = [
      { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>` },
      { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>` },
      { name: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: "word/document.xml", data: doc },
      { name: "word/styles.xml", data: STYLES_XML },
    ];
    return Zip.write(files);
  }
  W.docxBytes = docxBytes;
  function exportDocx(pid) {
    const d = citedDoc(pid); if (!d) return null; const bytes = docxBytes(d.title, d.body, d.refs.map(r => r.md), d.heading);
    deliver(safeName(d.title) + ".docx", bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"); return { bytes };
  }
  W.exportPdf = exportPdf; W.exportDocx = exportDocx;
  ACT["w12n-exp-pdf"] = (el, e, c) => exportPdf(c.v);
  ACT["w12n-exp-docx"] = (el, e, c) => exportDocx(c.v);

  /* ======================================================================
     STYLES
     ====================================================================== */
  addStyle(`
  .w12n-idtools{display:inline-flex;gap:2px}
  .w12n-goal{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);padding:2px 6px;border-radius:6px}
  .w12n-goal:hover{background:var(--surface-2)}
  .w12n-goal progress{width:70px;height:6px;accent-color:var(--accent)}
  .w12n-goal.done{color:var(--accent);font-weight:600}
  .w12n-srcb.on{background:var(--accent-soft);color:var(--accent)}
  .w12n-srcta{width:100%;min-height:240px;font-size:14px;line-height:1.55;white-space:pre-wrap;resize:vertical;tab-size:4}
  .w12n-small{font-size:12px}
  .w12n-err{color:var(--danger,#c0392b);font-size:13px;min-height:1em;margin:4px 0}
  .w12n-tac{position:fixed;z-index:85;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;max-height:260px;overflow-y:auto}
  .w12n-tac-i{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:start;padding:5px 8px;border-radius:6px;color:var(--accent)}
  .w12n-tac-i.on,.w12n-tac-i:hover{background:var(--accent-soft)}
  .w12n-tac-f{font-size:11px;color:var(--muted);padding:4px 8px 2px;border-top:1px solid var(--line);margin-top:2px}
  .w12n-outline nav{display:flex;flex-direction:column}
  .w12n-oh{display:block;width:100%;text-align:start;padding:3px 6px;padding-inline-start:calc(6px + var(--l) * 12px);border-radius:6px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w12n-oh:hover{background:var(--surface-2)}
  .w12n-lg{display:block;width:100%;height:180px;border:1px solid var(--line);border-radius:8px;background:var(--bg);margin-bottom:6px;cursor:pointer}
  .w12n-fn{color:var(--accent);cursor:pointer;font-size:.75em;padding:0 1px;font-weight:600}
  .w12n-fn-miss{color:var(--warn)}
  .w12n-fndef{font-size:.9em;color:var(--muted);border-inline-start:2px solid var(--line);padding-inline-start:8px}
  .w12n-flash{animation:w12nflash 2s ease-out}
  @keyframes w12nflash{0%{background:var(--accent-soft)}100%{background:transparent}}
  .w12n-qres{border-top:1px dashed var(--line);padding:6px 8px;display:flex;flex-direction:column;gap:2px;font-family:var(--f-body);white-space:normal;user-select:none}
  .w12n-qh{font-size:12px;color:var(--muted)}
  .w12n-qi{text-align:start;padding:3px 6px;border-radius:6px;color:var(--accent);overflow-wrap:anywhere}
  .w12n-qi:hover{background:var(--surface-2)}
  .w12n-csl-list{list-style:none;padding:0;margin:6px 0;display:flex;flex-direction:column;gap:4px}
  .w12n-csl-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  @media (max-width:520px){.w12n-srcb span,.w12n-goalb span{display:none}}
  `);

  return W;
})();
