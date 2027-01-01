/* A small CSL 1.0 processor, pure: reads a CSL style and renders citations and bibliography entries (Csl; Node tests). */
"use strict";
const Csl = (() => {
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  /** Decode XML character references and the named entities a CSL file uses. */
  const ent = s => String(s).replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] !== "#") return Object.hasOwn(ENT, e) ? ENT[e] : m;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m; // no such character: left as written (it threw)
  });
  /** Minimal XML reader for CSL files: elements, attributes, text. Returns the <style> element (or the tag asked for, e.g. "locale") {name, attrs, kids} or null. */
  function parseXml(src, tag) {
    const s = String(src || "").replace(/^﻿/, "").replace(/<\?(?<!<\?(?!>)(?:(?!\?>)[\s\S])*?<\?(?!>))[\s\S]*?\?>/g, "").split(/<!--(?<!<!--(?:(?!-->)[\s\S])*?<!--)[\s\S]*?-->/).join("").replace(/<!DOCTYPE(?<!<!DOCTYPE[^>]*?<!DOCTYPE)[^>]*>/gi, "");
    const root = { name: "#root", attrs: {}, kids: [] }; const stack = [root];
    const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g; let m;
    while ((m = re.exec(s))) {
      if (m[5] != null) { if (m[5].trim()) stack[stack.length - 1].kids.push({ name: "#text", text: ent(m[5]) }); continue; }
      if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
      const el = { name: m[2].replace(/^\w+:/, ""), attrs: {}, kids: [] };
      m[3].replace(/(?<![\w:.-])([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, (x, k, a, b) => { el.attrs[k] = ent(a != null ? a : b); return x; });
      stack[stack.length - 1].kids.push(el); if (!m[4] && stack.push(el) > 200) return null; // no style is nested this deep (reading it overflowed the stack)
    }
    const want = tag || "style"; const find = n => { if (n.name === want) return n; for (const k of n.kids || []) { const r = k.name !== "#text" && find(k); if (r) return r; } return null; };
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
  /** An English ordinal ("1st", "12th", "23rd"); text that is not a number comes back as it is. */
  const ord = n => { const v = +n; if (!Number.isFinite(v)) return String(n); const s = v % 100; return v + (s >= 11 && s <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[v % 10] || "th")); };
  const isNum = v => /^\s*\d+[a-z]?(?:\s*[-–,&]\s*\d+[a-z]?)*\s*$/i.test(String(v == null ? "" : v));
  const plural = v => /[-–,&]/.test(String(v || ""));
  const escH = ((typeof SearchQuery === "object" && SearchQuery) || require("./search-query.js").SearchQuery).escH; // js/notes/search-query.js (required in Node)
  const mdEsc = s => String(s).replace(/[\\*_`[\]]/g, "\\$&");

  /** The terms of a <locale> element merged into terms ({name: {form: [singular, plural]}}). */
  const mergeTerms = (lc, terms) => kids(kid(lc, "terms"), "term").forEach(t => { const f = t.attrs.form || "long"; const sg = kid(t, "single"), mu = kid(t, "multiple"); const one = sg ? textOf(sg) : textOf(t); terms[t.attrs.name] = Object.assign(terms[t.attrs.name] || {}, { [f]: [one, mu ? textOf(mu) : one] }); });
  /** A CSL locale file (locales-xx-XX.xml) → {lang, el} or null when the text is not one. */
  const readLocale = xml => { const el = parseXml(xml, "locale"); return el && kid(el, "terms") ? { lang: el.attrs["xml:lang"] || el.attrs.lang || "", el } : null; };
  /** Compile a CSL style (XML text) → {id, title, numeric, cluster, entry, bibliography}. Throws on a file that isn't CSL.
   *  o.locale: a CSL locale file's text; its terms (and month names) replace the English ones, the style's own <locale> on top. */
  function compile(xml, fallbackId, o = {}) {
    const st = parseXml(xml); if (!st) throw new Error("not a CSL style");
    const info = kid(st, "info"); const title = textOf(kid(info, "title")) || fallbackId || "CSL style";
    const idRaw = textOf(kid(info, "id")) || fallbackId || title; const id = "csl:" + String(idRaw).replace(/^https?:\/\/www\.zotero\.org\/styles\//, "").replace(/[^\w.-]+/g, "-").slice(0, 60);
    const macros = {}; kids(st, "macro").forEach(m => { macros[m.attrs.name] = m; });
    const terms = JSON.parse(JSON.stringify(TERMS));
    const loc = o.locale ? readLocale(o.locale) : null; if (loc) mergeTerms(loc.el, terms);
    kids(st, "locale").forEach(lc => mergeTerms(lc, terms));
    /** A month's name in the locale (term month-01 … month-12), else English. */
    const month = (m, short) => { const t = terms["month-" + String(m).padStart(2, "0")]; const v = t && (short ? t.short || t.long : t.long); return v ? v[0] : (short ? MONTHS_S : MONTHS)[m - 1]; };
    const cit = kid(st, "citation"), bib = kid(st, "bibliography");
    /* year-suffix disambiguation (2020a, 2020b) when the style asks for it: items with the same authors and year, lettered in
       bibliography order; the letter goes where the style puts year-suffix, else right after the first year shown */
    const ysOn = !!cit && cit.attrs["disambiguate-add-year-suffix"] === "true";
    const ysExplicit = /"year-suffix"/.test(JSON.stringify(st));
    const YS = new WeakMap();
    /** key → letter for the cited items of cx (cx.order, cx.lib), cached per library and order. */
    function suffixes(cx) {
      if (!ysOn || !cx || !cx.lib || !cx.order) return null; const c = YS.get(cx.lib); const sig = cx.order.join(" ");
      if (c && c.sig === sig) return c.m;
      const m = new Map(); const groups = new Map();
      order(cx.order, cx.lib).forEach(k => { const it = cx.lib[k]; const who = ((it.author && it.author.length ? it.author : it.editor) || []).map(n => n.literal || n.family || "").join("|").toLowerCase(); const d = dateOf(it.issued); const g = who + "#" + (d ? d.y || d.lit || "" : ""); groups.set(g, (groups.get(g) || []).concat([k])); });
      groups.forEach(ks => { if (ks.length > 1) ks.forEach((k, i) => m.set(k, i < 26 ? String.fromCharCode(97 + i) : "z" + (i - 25))); });
      YS.set(cx.lib, { sig, m }); return m;
    }
    const ysOf = (key, cx) => { const m = suffixes(cx); return (m && m.get(key)) || ""; };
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
      if (name === "year-suffix") return cx.ys || "";
      if (name === "first-reference-note-number") return "";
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
      return String(given || "").split(/\s+/).filter(Boolean).map(part => part.split("-").map(p => (p ? p[0].toUpperCase() + w : "")).join(hyph === false ? "" : "-")).join(w.endsWith(" ") ? "" : "").trimEnd();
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
      return strs.slice(0, -1).join(delim) + (useDelim ? delim.trimEnd() + " " : " ") + andT + " " + strs[strs.length - 1];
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
        if (a.name === "year") { t = d.y < 0 ? -d.y + "BC" : String(d.y); if (cx.ys && !ysExplicit && !cx.ysDone) { t += cx.ys; cx.ysDone = true; } }
        else if (a.name === "month" && d.m) t = a.form === "numeric" ? String(d.m) : a.form === "numeric-leading-zeros" ? String(d.m).padStart(2, "0") : a.form === "short" ? month(d.m, true) : month(d.m, false);
        else if (a.name === "day" && d.d) t = a.form === "numeric-leading-zeros" ? String(d.d).padStart(2, "0") : a.form === "ordinal" ? ord(d.d) : String(d.d);
        if (t) out.push(...fmt(plainRun(t), a));
      });
      // affixes of parts that came out empty would dangle: trim a leading / trailing delimiter
      if (out.length) { out[0] = Object.assign({}, out[0], { t: out[0].t.replace(/^[-,\s]+(?=\S)/, "") }); const L = out.length - 1; out[L] = Object.assign({}, out[L], { t: out[L].t.replace(/(?<![-,\s])[-,\s]+$/, "") }); }
      return fmt(out, Object.assign({}, el.attrs, { "font-style": el.attrs["font-style"] }));
    }
    /* ---- conditions ---- */
    function test(el, it, cx) {
      const a = el.attrs; const match = a.match || "all"; const res = [];
      const each = (k, f) => { if (a[k] == null) return; String(a[k]).split(/\s+/).filter(Boolean).forEach(v => res.push(!!f(v))); };
      each("type", v => it.type === v);
      each("variable", v => (NAME_VARS.includes(v) ? Array.isArray(it[v]) && it[v].length > 0 : v === "locator" ? !!(cx.cite && cx.cite.locator) : v === "citation-number" ? !!cx.num : it[v] != null && it[v] !== "" && !(typeof it[v] === "object" && !dateOf(it[v]))));
      each("is-numeric", v => isNum(v === "locator" ? cx.cite && cx.cite.locator : it[v]));
      each("locator", v => !!(cx.cite && cx.cite.locator) && (v === "page" ? !/^(chap|ch|sec|vol|fig|n|para)/i.test(cx.cite.locator) : String(cx.cite.locator).toLowerCase().startsWith(v.slice(0, 3).toLowerCase())));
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
      const trim = s => s.trimEnd().replace(/\s{2,}/g, " ").replace(/([.,;:])\1+/g, "$1").replace(/\.\./g, ".");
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
      const ks = [...new Set(keys)].filter(k => Object.hasOwn(lib, k)); if (!bib || !kid(bib, "sort")) return ks;
      const withK = ks.map((k, i) => ({ k, i, s: sortKeys(bib, lib[k], {}) })); withK.sort((a, b) => cmpKeys(a.s, b.s) || a.i - b.i); return withK.map(x => x.k);
    }
    const numOf = (key, cx) => { const o = cx && cx.order ? order(cx.order, cx.lib || {}) : null; const i = o ? o.indexOf(key) : -1; return i >= 0 ? i + 1 : 0; };
    function citeRuns(c, it, cx) { const layout = kid(cit, "layout"); return seq(layout.kids, it, newCx({ cite: c, ys: ysOf(c.key, cx), num: numOf(c.key, cx) || cx.fallbackNum || 0, suppressAuthor: !!c.suppress, areaOpts: pickInh(cit) })); }
    /** Citation cluster → {text, miss, missing}. narrative: "Author (2017)" / "Author [1]". */
    function cluster(items, lib, narrative, cx0) {
      const cx = Object.assign({ lib }, cx0 || {}); if (!cx.order) cx.order = items.map(c => c.key);
      const layout = kid(cit, "layout"); const la = layout.attrs;
      let list = items.map((c, i) => ({ c, i, it: Object.hasOwn(lib, c.key) ? lib[c.key] : undefined }));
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
      const cx = cx0 || {}; if (!bib || !kid(bib, "layout")) { const r = cluster([{ key: it.id }], { [it.id]: it }, false, cx); return { md: mdEsc(r.text), html: escH(r.text), text: r.text }; }
      const layout = kid(bib, "layout"); const rs = seq(layout.kids, it, newCx({ ys: ysOf(it.id, cx), num: numOf(it.id, Object.assign({ lib: { [it.id]: it } }, cx, { lib: Object.assign({ [it.id]: it }, cx.lib || {}) })) || 1, areaOpts: pickInh(bib) }));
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
  <citation et-al-min="4" et-al-use-first="1" disambiguate-add-year-suffix="true">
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
  return { parseXml, compile, readLocale, BUILTIN };
})();
try { module.exports = Csl; } catch (e) { /* the page: a global */ }
