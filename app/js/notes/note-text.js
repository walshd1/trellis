/* Pure note text helpers: date formats, template variables, fuzzy match, link targets, headings, sections, blocks (WikiLinks; Node tests). */
"use strict";
const WikiLinks = (() => {
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  /** The ISO 8601 week number of a date (weeks start on Monday; week 1 holds the first Thursday). */
  const isoWeek = d => { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / 864e5 + 1) / 7); };
  const name = (d, lang, o) => { try { return d.toLocaleDateString(lang || "en", o); } catch (e) { return d.toLocaleDateString("en", o); } };
  /** Moment-style date format: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A a ww; [text] is literal. */
  function formatDate(d, fmt, lang) {
    if (!(d instanceof Date) || isNaN(d)) return "";
    return String(fmt || "YYYY-MM-DD").replace(/\[(?<!\[[^\]]*?\[)([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A|a|ww/g, (t, lit) => {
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
    const marked = String(tpl || "").replace(/⁣/g, "").replace(/\{\{\s*(date|time|title|id|cursor)(?:\s*:([^}]*)|\s*)\}\}/gi, (m, k, f) => {
      k = k.toLowerCase(); f = (f || "").trim();
      if (k === "date") return formatDate(d, f || "YYYY-MM-DD", ctx.lang);
      if (k === "time") return formatDate(d, f || "HH:mm", ctx.lang);
      if (k === "title") return String(ctx.title || "");
      if (k === "id") return String(ctx.id || "");
      if (curDone) return ""; curDone = true; return CUR;
    });
    return { text: marked.replace(CUR, ""), marked, cursor: marked.indexOf(CUR) };
  }
  const FOLD = new Map(); // fold() runs for every title on every key of the [[ picker: memoised (w12n)
  /** Text lower-cased without accents, for matching (cached, the cache cleared past 50,000 entries). */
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
  /** Inline Markdown as plain text: comments, block ids and marks removed, links reduced to their labels. */
  const inlinePlain = s => String(s || "").split(/<!--(?<!<!--(?:(?!-->)[\s\S])*?<!--)[\s\S]*?-->/).join("").replace(/\s\^[a-z0-9]{4,12}\s*$/, "").replace(/\[\[(?<!\[\[[^\]]*?\[\[)(?:page:[^|\]]*\|)?([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m, a, b) => b || a).replace(/\[(?<!\[[^\]]*?\[)([^\]]*)\]\([^)\]]*(?:\](?!\()[^)\]]*)*\)/g, "$1").replace(/[*_`~=]|<\/?[a-z][^<>]*>/gi, "").replace(/‏|‎/g, "").trim();
  /** Comparable form of a heading (case, spacing, marks, block id and alignment comment ignored). */
  const normH = s => fold(inlinePlain(s)).replace(/\s+/g, " ").trim();
  // "## text ##" → [, "##", "text"]: (.+?)\s*#*\s*$ without the backtracking
  const HEAD = /^(#{1,6})(?:\s+(?!\s)|\s+(?=\s$))(.*?(?:[^\s#]|#(?=\s+#))|.)\s*(?:#+\s*)?$/;
  /** Headings outside code: [{level, text, line}]. */
  function headingsOf(body) {
    const out = []; let code = false;
    String(body || "").split("\n").forEach((ln, i) => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return; } if (code) return; const m = HEAD.exec(ln); if (m) out.push({ level: m[1].length, text: inlinePlain(m[2]), line: i }); });
    return out;
  }
  /** The section under a heading (the heading line included), up to the next heading of the same or a higher level; null when missing. */
  function sectionOf(body, heading) {
    const L = String(body || "").split("\n"); const want = normH(heading); let code = false, start = -1, lvl = 0;
    for (let i = 0; i < L.length; i++) {
      if (/^\s*(```|~~~)/.test(L[i])) { code = !code; continue; } if (code) continue;
      const m = HEAD.exec(L[i]); if (!m) continue;
      if (start < 0) { if (normH(m[2]) === want) { start = i; lvl = m[1].length; } }
      else if (m[1].length <= lvl) return L.slice(start, i).join("\n").replace(/(?<!\n)\n+$/, "");
    }
    return start < 0 ? null : L.slice(start).join("\n").replace(/(?<!\n)\n+$/, "");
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
  function addBid(body, line, bid) { const L = String(body || "").split("\n"); if (!L[line] || /\s\^[a-z0-9]{4,12}\s*$/.test(L[line])) return body; L[line] = L[line].trimEnd() + " ^" + bid; return L.join("\n"); }
  const cleanT = s => String(s || "").replace(/[[\]|#^\n]/g, " ").replace(/\s+/g, " ").trim();
  return { formatDate, expand, CUR, fuzzy, fold, splitTarget, normH, headingsOf, sectionOf, blocksOf, blockOf, addBid, cleanT, inlinePlain };
})();
if (typeof module !== "undefined") module.exports = WikiLinks;
