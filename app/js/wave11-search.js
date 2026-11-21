/* Wave 11, builder B: advanced search, saved searches and citations (prefix w11s).
 *
 * 1. Query language (pure W11Query, Node-testable) used by the app-wide search box (notes and pages, plus tasks when a
 *    query needs it), the Ctrl+K palette's page hits, the slip-box search (js/zettel.js hook `window.zkResultsHTML`) and
 *    saved searches:
 *      words (all must appear) · "exact phrase" · -exclude (also -"phrase", -tag:x, -(group)) · NOT x · a OR b ·
 *      ( grouping ) · #tag / tag:a/b (nested tags match) · type:fleeting|literature|permanent|structure|note|page|task ·
 *      title:word / title:"two words" / title:/re/ · in:notes (notes and pages) | in:zk (slip-box notes) | in:pages | in:tasks ·
 *      created:/modified: (alias updated:) = 2026-11-17 | 2026-11 | 2026 | today | yesterday | 7d (= in the last 7 days) |
 *      >=2026-01-01 | <30d | 2026-01-01..2026-03-31 (open ends allowed) · id:2026 (ID prefix) · /regex/flags
 *      (case-insensitive; patterns with nested repeats or back-references are refused; a 250 ms budget per search stops
 *      a slow regex and the results say so).
 *    Task filter syntaxes are untouched: Mindwtr key:value (status:, @context, project:, due: …), the trellis
 *    operators (& | !), Vikunja conditions (&&, ||, field op value) and cf.<Field> go to js/parse.js exactly as before
 *    (bench.js compileSearchQuery). Only queries that use something those dialects lack — parentheses, /regex/, title:,
 *    type:, in:, modified:, or a created:/updated: range with ".." — are compiled here for tasks; then every task-only
 *    term (status:, @ctx, project:, %person …) is delegated to js/parse.js one term at a time. Queries with && || cf. or
 *    & | ! search tasks only (no notes).
 *    Results show snippets with <mark class="w11s-hl"> highlights (search page, palette, slip box, saved searches).
 * 2. Saved searches: settings.w11sSaved = [{id, name, q, where: "all"|"zk", pinned, updatedAt}] (synced, SYNC_KEYS).
 *    Route w11s-s-<id> shows the results; pinned ones get a "Saved searches" sidebar group; palette Navigate entries.
 * 3. Citations: settings.w11sBib = {citekey: CSL-JSON item + updatedAt} (synced, merged per key), settings.w11sStyle =
 *    "chicago" (author-date, default) | "apa". Pure W11Bib: parseBibtex (BibTeX / biblatex / Better BibTeX: @string,
 *    braces, quotes, #, LaTeX accents), bibToCsl, parseCslJson, findCitations (Pandoc: [@key], [see @a, p. 3; -@b],
 *    bare @key when the key is known), cluster (in-text "(Author Year)"), entry (bibliography line), bibliography.
 *    Editor: typing [@ or @ offers matching keys (↑ ↓ Enter/Tab, Esc); citations in page/note bodies render as
 *    .w11s-cite chips "(Ahrens 2017, 12)" that keep their Markdown (data-md), with hover details; each page lists its
 *    References (Insert into note, Copy, Export with citations). Route w11s-bib = the bibliography (import a .bib /
 *    CSL JSON file or pasted text, filter, literature notes). ZK.importFiles and the slip-box import also take .bib /
 *    .json bibliographies; ZK.noteMd (zip export) appends a References section via the zettel.js hook W.noteMdExt.
 * No CSL engine is loaded (APA-like and Chicago author-date are built in), so it works offline and in the artifact.
 * Tests: test/wave11-search.smoke.js (W11S-xx). */
"use strict";

const W11Query = (() => {
  const lc = s => String(s == null ? "" : s).toLowerCase();
  const FIELDS = ["tag", "type", "title", "in", "created", "modified", "updated", "id"];
  // Task-only terms: evaluated by js/parse.js (tasks) and false for notes and pages.
  const TASK_KEYS = ["status", "context", "assigned", "person", "project", "area", "location", "where", "due", "planned", "start", "review", "energy", "search", "priority"];
  const MSG = {
    paren: "Missing closing parenthesis.", unparen: "Unexpected closing parenthesis.", orSide: "OR needs a term on both sides.",
    scope: "Unknown scope “{v}”. Use in:notes, in:pages, in:zk or in:tasks.",
    date: "Couldn't read the date “{v}”. Use 2026-11-17, 2026-11, 2026, today, 7d or a range like 2026-01-01..2026-03-31.",
    regex: "That regular expression isn't valid: {v}", unsafe: "That regular expression could take too long. Avoid nested repeats like (a+)+ and back-references.",
  };
  const err = (code, v) => ({ code, v: v == null ? "" : String(v), msg: MSG[code].replace("{v}", v == null ? "" : String(v)) });

  /* ---------- regular expressions: a static guard plus a time budget ---------- */
  const QUANT = "(?:[*+]|\\{\\d+,\\d*\\})";
  const GROUP_BODY = "(?:[^()\\\\]|\\\\.)*";
  const NESTED = new RegExp(`\\(${GROUP_BODY}${QUANT}${GROUP_BODY}\\)${QUANT}`);
  const ALT_Q = new RegExp(`\\((${GROUP_BODY}\\|${GROUP_BODY})\\)${QUANT}`);
  /** Alternatives that are plain literals starting with different characters cannot backtrack into each other. */
  const safeAlt = body => { const alts = body.replace(/^\?:/, "").split("|"); if (alts.some(a => !a || /[\\[\].*+?{}()^$]/.test(a))) return false; const f = alts.map(a => a[0].toLowerCase()); return new Set(f).size === f.length; };
  function safeRegex(src, flags) {
    src = String(src || "");
    if (!src) return { error: err("regex", "empty") };
    if (src.length > 200) return { error: err("unsafe") };
    if (/\\[1-9]|\\k</.test(src)) return { error: err("unsafe") };
    if (NESTED.test(src)) return { error: err("unsafe") };
    const am = ALT_Q.exec(src); if (am && !safeAlt(am[1])) return { error: err("unsafe") };
    if ((src.replace(/\\./g, "").match(/[*+]|\{\d+,\}/g) || []).length > 4) return { error: err("unsafe") };
    const f = "i" + String(flags || "").replace(/[^msu]/g, "").split("").filter((c, i, a) => a.indexOf(c) === i).join("");
    try { return { re: new RegExp(src, f) }; } catch (e) { return { error: err("regex", e.message.replace(/^Invalid regular expression: /, "")) }; }
  }
  /** Read /…/flags starting at s[i] === "/"; must end before whitespace, ")" or the end. */
  function readRegex(s, i) {
    let j = i + 1, cls = false;
    for (; j < s.length; j++) { const c = s[j]; if (c === "\\") { j++; continue; } if (cls) { if (c === "]") cls = false; continue; } if (c === "[") { cls = true; continue; } if (c === "/") break; }
    if (j >= s.length || j === i + 1) return null;
    let k = j + 1; while (k < s.length && /[a-z]/i.test(s[k])) k++;
    if (k < s.length && !/[\s)]/.test(s[k])) return null;
    return { src: s.slice(i + 1, j), flags: s.slice(j + 1, k), end: k };
  }

  /* ---------- dates ---------- */
  const DAY = 864e5;
  const sod = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const back = (now, n, u) => { const t = sod(now); return u === "d" ? addDays(t, -n) : u === "w" ? addDays(t, -7 * n) : u === "m" ? new Date(t.getFullYear(), t.getMonth() - n, t.getDate()) : new Date(t.getFullYear() - n, t.getMonth(), t.getDate()); };
  /** The period a single value names: [lo, hi) in epoch ms, or null. */
  function period(v, now) {
    v = lc(v).trim(); let m;
    if (v === "today") { const t = sod(now); return [t.getTime(), addDays(t, 1).getTime()]; }
    if (v === "yesterday") { const t = addDays(sod(now), -1); return [t.getTime(), t.getTime() + DAY]; }
    if ((m = /^(\d+)([dwmy])$/.exec(v))) { const t = back(now, +m[1], m[2]); return [t.getTime(), addDays(t, 1).getTime()]; }
    if ((m = /^(\d{4})$/.exec(v))) return [new Date(+m[1], 0, 1).getTime(), new Date(+m[1] + 1, 0, 1).getTime()];
    if ((m = /^(\d{4})-(\d{1,2})$/.exec(v)) && +m[2] >= 1 && +m[2] <= 12) return [new Date(+m[1], +m[2] - 1, 1).getTime(), new Date(+m[1], +m[2], 1).getTime()];
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (d.getMonth() !== +m[2] - 1) return null; return [d.getTime(), addDays(d, 1).getTime()]; }
    return null;
  }
  /** created:/modified: value → [lo, hi) or null. "7d" alone = since the start of the day 7 days ago. */
  function dateRange(v, now) {
    v = String(v || "").trim(); let m;
    if ((m = /^(.*)\.\.(.*)$/.exec(v))) {
      const a = m[1].trim() ? period(m[1], now) : [-Infinity, -Infinity], b = m[2].trim() ? period(m[2], now) : [Infinity, Infinity];
      if (!a || !b || (!m[1].trim() && !m[2].trim())) return null; return [a[0], b[1]];
    }
    if ((m = /^(<=|>=|<|>|=)(.+)$/.exec(v))) {
      const p = period(m[2], now); if (!p) return null;
      return { "=": p, ">=": [p[0], Infinity], ">": [p[1], Infinity], "<": [-Infinity, p[0]], "<=": [-Infinity, p[1]] }[m[1]];
    }
    if ((m = /^(\d+)([dwmy])$/i.exec(v))) return [back(now, +m[1], m[2].toLowerCase()).getTime(), Infinity];
    return period(v, now);
  }

  /* ---------- tokenizer and parser ---------- */
  function atomOf(w) {
    if (w.length > 1 && w[0] === "#") return { k: "tag", v: lc(w.slice(1)).replace(/\/+$/, "") };
    const fm = /^([A-Za-z]+):(.*)$/.exec(w);
    if (fm) {
      const key = fm[1].toLowerCase();
      if (FIELDS.includes(key)) return field(key, fm[2]);
      if (TASK_KEYS.includes(key)) return { k: "ext", raw: w };
    }
    if (/^cf[."]/i.test(w)) return { k: "ext", raw: w };
    if (w.length > 1 && /^[@%+*]/.test(w)) return { k: "ext", raw: w };
    if (/^![1-5]$/.test(w)) return { k: "ext", raw: w };
    return { k: "word", v: lc(w) };
  }
  function field(key, val, quoted) {
    if (key === "tag") return { k: "tag", v: lc(val).replace(/^#/, "").replace(/\/+$/, "") };
    if (key === "type") return { k: "type", v: lc(val) };
    if (key === "title") { if (!quoted && val[0] === "/") { const r = readRegex(val + " ", 0); if (r && r.end === val.length) return { k: "titleRe", src: r.src, flags: r.flags }; } return { k: "title", v: lc(val) }; }
    if (key === "in") { const v = lc(val); const sc = { notes: "notes", note: "notes", docs: "notes", pages: "pages", page: "pages", zk: "zk", slipbox: "zk", box: "zk", zettel: "zk", tasks: "tasks", task: "tasks" }[v]; return sc ? { k: "in", v: sc } : { k: "bad", e: err("scope", val) }; }
    if (key === "created" || key === "modified" || key === "updated") return { k: "date", f: key === "created" ? "created" : "modified", v: val, key };
    if (key === "id") return { k: "id", v: lc(val) };
    return { k: "word", v: lc(key + ":" + val) };
  }
  function tokenize(q) {
    const s = String(q || ""); const out = []; let i = 0, depth = 0;
    while (i < s.length) {
      const c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "(") { out.push({ t: "(" }); depth++; i++; continue; }
      if (c === ")") { out.push({ t: ")" }); depth = Math.max(0, depth - 1); i++; continue; }
      let neg = false;
      if (c === "-" && i + 1 < s.length && !/\s/.test(s[i + 1])) { neg = true; i++; if (s[i] === "(") { out.push({ t: "-" }); continue; } }
      if (s[i] === '"') { const j = s.indexOf('"', i + 1); const v = j < 0 ? s.slice(i + 1) : s.slice(i + 1, j); i = j < 0 ? s.length : j + 1; out.push({ t: "a", a: { k: "phrase", v }, neg }); continue; }
      if (s[i] === "/") { const r = readRegex(s, i); if (r) { i = r.end; out.push({ t: "a", a: { k: "regex", src: r.src, flags: r.flags }, neg }); continue; } }
      const fq = /^([A-Za-z]+):(?=["/])/.exec(s.slice(i, i + 20));
      if (fq && FIELDS.includes(fq[1].toLowerCase())) {
        const key = fq[1].toLowerCase(); const vs = i + fq[0].length;
        if (s[vs] === '"') { const k = s.indexOf('"', vs + 1); const v = k < 0 ? s.slice(vs + 1) : s.slice(vs + 1, k); i = k < 0 ? s.length : k + 1; out.push({ t: "a", a: field(key, v, true), neg }); continue; }
        if (key === "title") { const r = readRegex(s, vs); if (r) { i = r.end; out.push({ t: "a", a: { k: "titleRe", src: r.src, flags: r.flags }, neg }); continue; } }
      }
      let j = i; while (j < s.length && !/\s/.test(s[j]) && !(s[j] === ")" && depth > 0)) j++;
      let w = s.slice(i, j); i = j; if (!w) continue;
      let close = 0; if (!w.includes("(")) while (w.length > 1 && w.endsWith(")")) { w = w.slice(0, -1); close++; } // "memory)": a stray closing parenthesis
      if (!neg && w === "OR") { out.push({ t: "OR" }); continue; }
      if (!neg && w === "AND") continue;
      if (!neg && w === "NOT") { out.push({ t: "-" }); continue; }
      out.push({ t: "a", a: atomOf(w), neg });
      for (; close > 0; close--) out.push({ t: ")" });
    }
    return out;
  }
  function parse(q) {
    const toks = tokenize(q); let i = 0; const errors = [];
    const has = { paren: toks.some(t => t.t === "(") };
    const unary = () => {
      const tk = toks[i];
      if (tk.t === "-") { i++; if (!toks[i] || toks[i].t === "OR" || toks[i].t === ")") return null; const u = unary(); return u ? { k: "not", c: u } : null; }
      if (tk.t === "(") { i++; const e = orExpr(); if (toks[i] && toks[i].t === ")") i++; else errors.push(err("paren")); return e; }
      i++; return tk.neg ? { k: "not", c: tk.a } : tk.a;
    };
    const andExpr = () => { const parts = []; while (i < toks.length && toks[i].t !== "OR" && toks[i].t !== ")") { const u = unary(); if (u) parts.push(u); } return !parts.length ? null : parts.length === 1 ? parts[0] : { k: "and", c: parts }; };
    function orExpr() {
      const parts = [andExpr()];
      while (toks[i] && toks[i].t === "OR") { i++; parts.push(andExpr()); }
      const live = parts.filter(Boolean);
      if (parts.length > 1 && live.length < parts.length) errors.push(err("orSide"));
      return !live.length ? null : live.length === 1 ? live[0] : { k: "or", c: live };
    }
    let ast = orExpr();
    while (i < toks.length) {
      if (toks[i].t === ")") { errors.push(err("unparen")); i++; const more = orExpr(); if (more) ast = ast ? { k: "and", c: [ast, more] } : more; }
      else i++;
    }
    return { ast, errors, has };
  }
  const walk = (n, f) => { if (!n) return; f(n); (n.c ? (Array.isArray(n.c) ? n.c : [n.c]) : []).forEach(x => walk(x, f)); };
  /** Kinds a query can match ("note", "page", "task"), from positive in: terms ANDed at the top level. */
  function scopeOf(ast) {
    const all = new Set(["note", "page", "task"]); if (!ast) return all;
    const top = ast.k === "and" ? ast.c : [ast]; let s = new Set(all);
    top.forEach(n => {
      if (n.k === "in") { const k = { notes: ["note", "page"], pages: ["page"], zk: ["note"], tasks: ["task"] }[n.v]; s = new Set([...s].filter(x => k.includes(x))); }
      if (n.k === "or" && n.c.every(x => x.k === "in")) { const k = new Set(n.c.flatMap(x => ({ notes: ["note", "page"], pages: ["page"], zk: ["note"], tasks: ["task"] }[x.v]))); s = new Set([...s].filter(x => k.has(x))); }
    });
    return s;
  }

  /* ---------- compile ---------- */
  const hier = (list, v) => (list || []).some(x => { x = lc(x); return x === v || x.startsWith(v + "/"); });
  const TYPE_ALIAS = { lit: "literature", perm: "permanent", fleet: "fleeting", struct: "structure", hub: "structure" };
  const hay = d => d._h || (d._h = lc([d.title, d.id, d.text, (d.tags || []).map(t => "#" + t).join(" "), d.extra].filter(Boolean).join(" \n ")));
  const hayP = d => d._hp || (d._hp = hay(d).replace(/\s+/g, " "));
  /** q → {ast, errors, test(doc), hl, scope, needsAdvanced, begin(), timedOut}. doc = {kind: "note"|"page"|"task", title, text, id,
   *  tags[], type, created, modified (epoch ms), extra}. o: {now: Date, ext(raw, doc) → bool, budget ms (250), clock()}. */
  function compile(q, o = {}) {
    const P = parse(q); const errors = P.errors.slice(); const now = o.now || new Date(); const clock = o.clock || (() => Date.now());
    const st = { deadline: Infinity, timedOut: false, budget: o.budget == null ? 250 : o.budget };
    const hl = []; let adv = P.has.paren;
    const runRe = (re, s) => { if (clock() > st.deadline) { st.timedOut = true; return false; } re.lastIndex = 0; return re.test(s.length > 60000 ? s.slice(0, 60000) : s); };
    const build = (n, neg) => {
      switch (n.k) {
        case "and": { const fs = n.c.map(x => build(x, neg)); return d => fs.every(f => f(d)); }
        case "or": { const fs = n.c.map(x => build(x, neg)); return d => fs.some(f => f(d)); }
        case "not": { const f = build(n.c, !neg); return d => !f(d); }
        case "word": if (!neg) hl.push({ k: "word", v: n.v }); return d => hay(d).includes(n.v);
        case "phrase": { const v = lc(n.v).replace(/\s+/g, " ").trim(); if (!v) return () => true; if (!neg) hl.push({ k: "word", v }); return d => hayP(d).includes(v); }
        case "regex": case "titleRe": {
          adv = true; const r = safeRegex(n.src, n.flags); if (r.error) { errors.push(r.error); return () => false; }
          if (!neg) hl.push({ k: "re", re: r.re });
          return n.k === "regex" ? d => runRe(r.re, (d.title || "") + "\n" + (d.text || "")) : d => runRe(r.re, d.title || "");
        }
        case "tag": if (!n.v) return () => true; if (!neg) hl.push({ k: "word", v: "#" + n.v }); return d => hier(d.tags, n.v);
        case "type": { adv = true; const v = TYPE_ALIAS[n.v] || n.v; return d => (/^notes?$|^zettel$/.test(v) ? d.kind === "note" : /^pages?$/.test(v) ? d.kind === "page" : /^tasks?$/.test(v) ? d.kind === "task" : d.type === v); }
        case "title": adv = true; if (!neg && n.v) hl.push({ k: "word", v: n.v }); return d => lc(d.title).includes(n.v);
        case "in": { adv = true; const k = { notes: ["note", "page"], pages: ["page"], zk: ["note"], tasks: ["task"] }[n.v]; return d => k.includes(d.kind); }
        case "date": {
          if (n.key === "modified" || /\.\./.test(n.v)) adv = true;
          const r = dateRange(n.v, now); if (!r) { errors.push(err("date", n.v)); return () => false; }
          return d => { const t = d[n.f]; return typeof t === "number" && t > 0 && t >= r[0] && t < r[1]; };
        }
        case "id": return d => lc(d.id).startsWith(n.v);
        case "ext": return d => (o.ext ? !!o.ext(n.raw, d) : false);
        case "bad": errors.push(n.e); return () => false;
        default: return () => false;
      }
    };
    const fn = P.ast ? build(P.ast, false) : () => true;
    const c = {
      ast: P.ast, errors, hl, scope: scopeOf(P.ast), empty: !P.ast, needsAdvanced: adv,
      begin() { st.deadline = clock() + st.budget; st.timedOut = false; return c; },
      get timedOut() { return st.timedOut; },
      test: d => !!fn(d),
    };
    return c.begin();
  }

  /* ---------- snippets ---------- */
  const escH = s => String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  function ranges(s, hl) {
    const low = lc(s); const out = [];
    hl.forEach(h => {
      if (h.k === "word") { if (!h.v) return; let i = 0, n = 0; while ((i = low.indexOf(h.v, i)) >= 0 && n++ < 60) { out.push([i, i + h.v.length]); i += h.v.length; } }
      else if (h.k === "re") { const re = new RegExp(h.re.source, h.re.flags.replace(/g/g, "") + "g"); let m, n = 0; const t = s.length > 60000 ? s.slice(0, 60000) : s; while ((m = re.exec(t)) && n++ < 60) { if (!m[0].length) { re.lastIndex++; continue; } out.push([m.index, m.index + m[0].length]); } }
    });
    out.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = []; out.forEach(r => { const l = merged[merged.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else merged.push(r.slice()); });
    return merged;
  }
  /** Highlight matches in a short string (titles): HTML. */
  function mark(s, hl) { s = String(s || ""); const rs = ranges(s, hl || []); let h = "", last = 0; rs.forEach(([a, b]) => { h += escH(s.slice(last, a)) + `<mark class="w11s-hl">${escH(s.slice(a, b))}</mark>`; last = b; }); return h + escH(s.slice(last)); }
  /** A window of `text` around the first match with every match marked: {html, hit}. */
  function snippet(text, hl, o = {}) {
    const s = String(text || "").replace(/\s+/g, " ").trim(); const len = o.len || 180;
    const rs = ranges(s, hl || []);
    if (!rs.length) return { html: escH(s.slice(0, len)) + (s.length > len ? "…" : ""), hit: false };
    const first = rs[0][0]; let a = Math.max(0, first - Math.floor(len / 3));
    if (a > 0) { const sp = s.indexOf(" ", a); if (sp >= 0 && sp < first) a = sp + 1; }
    let b = Math.min(s.length, a + len); if (b < s.length) { const sp = s.lastIndexOf(" ", b); if (sp > rs[0][1]) b = sp; }
    let h = a > 0 ? "…" : "", last = a;
    rs.forEach(([x, y]) => { if (y <= a || x >= b) return; x = Math.max(x, a); y = Math.min(y, b); h += escH(s.slice(last, x)) + `<mark class="w11s-hl">${escH(s.slice(x, y))}</mark>`; last = y; });
    h += escH(s.slice(last, b)) + (b < s.length ? "…" : "");
    return { html: h, hit: true };
  }
  return { tokenize, parse, compile, scopeOf, dateRange, safeRegex, snippet, mark, ranges, MSG, FIELDS, TASK_KEYS };
})();

const W11Bib = (() => {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  /* ---------- LaTeX to text ---------- */
  const ACC = { '"': "̈", "'": "́", "`": "̀", "^": "̂", "~": "̃", "=": "̄", ".": "̇", u: "̆", v: "̌", H: "̋", c: "̧", k: "̨", r: "̊", d: "̣", b: "̱" };
  const SPECIAL = { ss: "ß", o: "ø", O: "Ø", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", aa: "å", AA: "Å", l: "ł", L: "Ł", i: "ı", j: "ȷ" };
  function delatex(v) {
    let s = String(v == null ? "" : v);
    s = s.replace(/\\([`'^"~=.])\s*\{?\\?([A-Za-z])\}?/g, (m, a, ch) => ch + ACC[a]);
    s = s.replace(/\\([uvHckrdb])\s*\{\\?([A-Za-z])\}/g, (m, a, ch) => ch + ACC[a]).replace(/\\([uvHckrdb]) ([A-Za-z])/g, (m, a, ch) => ch + ACC[a]);
    s = s.replace(/\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])\s?/g, (m, k) => SPECIAL[k]);
    s = s.replace(/\\url\{([^}]*)\}/g, "$1").replace(/\\(?:textit|emph|textbf|textsc|textrm|textup|textsf|texttt|mkbibquote|enquote|mbox|text)\s*\{/g, "{");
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
    const s = String(src || "").replace(/\r\n?/g, "\n"); const out = []; const strings = {};
    Object.keys(MONTHS).forEach(k => { strings[k] = String(MONTHS[k]); });
    let i = 0;
    while ((i = s.indexOf("@", i)) >= 0) {
      const m = /^@\s*([A-Za-z]+)\s*([{(])/.exec(s.slice(i, i + 60)); if (!m) { i++; continue; }
      const type = m[1].toLowerCase(); const bodyStart = i + m[0].length;
      let body, end;
      if (m[2] === "{") { const r = readBalanced(s, bodyStart - 1); body = r[0]; end = r[1]; }
      else { let depth = 1, j = bodyStart; for (; j < s.length && depth; j++) { if (s[j] === "(") depth++; else if (s[j] === ")") depth--; } body = s.slice(bodyStart, j - 1); end = j; }
      i = end;
      if (type === "comment" || type === "preamble") continue;
      if (type === "string") { const sm = /^\s*([\w:.-]+)\s*=\s*/.exec(body); if (sm) strings[sm[1].toLowerCase()] = readValue(body, sm[0].length, strings)[0]; continue; }
      const comma = body.indexOf(","); const key = (comma < 0 ? body : body.slice(0, comma)).trim(); if (!key || /[\s{}]/.test(key)) continue;
      const fields = {}; let j = comma < 0 ? body.length : comma + 1;
      while (j < body.length) {
        while (j < body.length && /[\s,]/.test(body[j])) j++;
        const fm = /^([\w:.+-]+)\s*=\s*/.exec(body.slice(j)); if (!fm) break;
        j += fm[0].length; const [v, e] = readValue(body, j, strings); fields[fm[1].toLowerCase()] = v; j = e;
      }
      out.push({ key, type, fields });
    }
    return out;
  }
  function splitTop(s, re) { // split on a regex at brace depth 0
    const out = []; let depth = 0, cur = "";
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === "{") depth++; else if (c === "}") depth--; if (!depth) { const m = re.exec(s.slice(i)); if (m && m.index === 0) { out.push(cur); cur = ""; i += m[0].length - 1; continue; } } cur += c; }
    out.push(cur); return out.map(x => x.trim()).filter(Boolean);
  }
  function nameOf(raw) {
    const r = raw.trim(); if (r[0] === "{" && readBalanced(r, 0)[1] === r.length) return { literal: delatex(r) };
    const parts = splitTop(r, /,/);
    if (parts.length >= 2) { const family = delatex(parts[0]); const given = delatex(parts[parts.length - 1]); const suffix = parts.length > 2 ? delatex(parts[1]) : ""; return Object.assign({ family, given }, suffix ? { suffix } : {}); }
    const words = splitTop(r, /\s+/); if (words.length === 1) return { family: delatex(words[0]) };
    let k = words.findIndex((w, idx) => idx > 0 && idx < words.length - 1 && /^[a-z]/.test(w)); if (k < 0) k = words.length - 1;
    return { family: delatex(words.slice(k).join(" ")), given: delatex(words.slice(0, k).join(" ")) };
  }
  const names = v => splitTop(String(v || ""), /\s+and\s+/i).filter(x => x.toLowerCase() !== "others").map(nameOf);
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
    if (f.pages) it.page = d("pages").replace(/\s*[-–]+\s*/g, "–");
    if (f.doi) it.DOI = d("doi").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    const url = d("url") || (/\\url\{/.test(f.howpublished || "") ? d("howpublished") : ""); if (url) it.URL = url;
    if (f.isbn) it.ISBN = d("isbn"); if (f.edition) it.edition = d("edition"); if (f.abstract) it.abstract = d("abstract");
    if (f.keywords) it.keyword = d("keywords");
    return it;
  }
  const KEEP = ["id", "type", "title", "author", "editor", "issued", "container-title", "publisher", "publisher-place", "volume", "issue", "page", "DOI", "URL", "ISBN", "edition", "abstract", "keyword", "title-short", "citation-key"];
  /** CSL-JSON text (an array, or {items: [...]}) → normalised items. Better BibTeX's "citation-key" wins over id. */
  function parseCslJson(text) {
    let j; try { j = JSON.parse(String(text || "")); } catch (e) { return []; }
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
  function shortTitle(it) { const t = it["title-short"] || it.title || it.id; const w = String(t).split(/\s+/); return w.length > 4 ? w.slice(0, 4).join(" ") + "…" : String(t); }
  /** In-text author part. APA: A; A & B; A et al. Chicago: A; A and B; A, B, and C; A et al. (4+). narrative: APA uses "and". */
  function authorShort(it, style, narrative) {
    const as = (it.author && it.author.length ? it.author : it.editor) || [];
    if (!as.length) return "“" + shortTitle(it) + "”";
    const f = as.map(fam);
    if (style === "apa") return f.length === 1 ? f[0] : f.length === 2 ? f[0] + (narrative ? " and " : " & ") + f[1] : f[0] + " et al.";
    return f.length === 1 ? f[0] : f.length === 2 ? f[0] + " and " + f[1] : f.length === 3 ? f[0] + ", " + f[1] + ", and " + f[2] : f[0] + " et al.";
  }
  function locatorText(loc, style) {
    if (!loc) return ""; const m = /^(pages|page|pp|p)\.?\s*(.+)$/i.exec(loc.trim());
    if (style === "apa") { if (m) return (/[-–,]/.test(m[2]) ? "pp. " : "p. ") + m[2].replace(/-/g, "–"); if (/^\d[\d\s–,-]*$/.test(loc)) return (/[-–,]/.test(loc) ? "pp. " : "p. ") + loc.replace(/-/g, "–"); return loc; }
    if (m) return m[2].replace(/-/g, "–"); return loc.replace(/^(\d+)-(\d+)$/, "$1–$2");
  }
  /** Citation cluster → "(Ahrens 2017, 12; Luhmann 1981)" (Chicago) / "(Ahrens, 2017, p. 12; Luhmann, 1981)" (APA). Narrative: "Ahrens (2017)". */
  /* More styles (wave 12, js/wave12-notes.js): EXT[id] = {label, numeric, cluster(items, lib, narrative, ctx), entry(it, ctx), bibliography(keys, lib)}
     — CSL styles (built-in IEEE / Harvard, or loaded .csl files). ctx.order: the document's cited keys in order (numeric styles). */
  const EXT = {};
  function cluster(items, lib, style, narrative, ctx) {
    if (EXT[style]) return EXT[style].cluster(items, lib, narrative, ctx);
    style = style === "apa" ? "apa" : "chicago";
    const one = c => {
      const it = lib[c.key]; if (!it) return { text: c.key + "?", miss: true };
      const y = yearOf(it) || "n.d."; const loc = locatorText(c.locator, style);
      const au = authorShort(it, style, narrative);
      if (narrative) return { text: `${au} (${y}${loc ? ", " + loc : ""})` };
      const core = c.suppress ? y : style === "apa" ? `${au}, ${y}` : `${au} ${y}`;
      return { text: [c.prefix, core + (loc ? ", " + loc : "") + (c.suffix ? (/^[,;]/.test(c.suffix) ? "" : ", ") + c.suffix : "")].filter(Boolean).join(" ") };
    };
    const parts = items.map(one); const text = parts.map(p => p.text).join("; ");
    return { text: narrative ? text : "(" + text + ")", miss: parts.some(p => p.miss), missing: items.filter(c => !lib[c.key]).map(c => c.key) };
  }
  /** Bibliography entry as segments [[text, italic?], …] → {md, html, text}. */
  function entry(it, style, ctx) {
    if (EXT[style]) return EXT[style].entry(it, ctx);
    style = style === "apa" ? "apa" : "chicago"; const seg = []; const add = (t, i) => { if (t) seg.push([t, !!i]); };
    const as = it.author && it.author.length ? it.author : [];
    const eds = it.editor && it.editor.length ? it.editor : [];
    const y = yearOf(it) || "n.d."; const title = it.title || it.id; const cont = it["container-title"] || "";
    const doi = it.DOI ? "https://doi.org/" + it.DOI : it.URL || "";
    const dot = s => (/[.?!]$/.test(s) ? s : s + ".");
    const isArticle = /^article/.test(it.type), isChapter = it.type === "chapter" || it.type === "paper-conference", isBook = /^(book|thesis|report|manuscript|pamphlet)$/.test(it.type);
    if (style === "apa") {
      const nm = n => (n.literal ? n.literal : n.family + (n.given ? ", " + initials(n.given) : ""));
      const who = as.length ? as.length > 20 ? as.slice(0, 19).map(nm).join(", ") + ", … " + nm(as[as.length - 1]) : andList(as.map(nm), ", ", ", & ") : eds.length ? andList(eds.map(nm), ", ", ", & ") + (eds.length > 1 ? " (Eds.)" : " (Ed.)") : "";
      if (who) { add(dot(who) + " "); add(`(${y}). `); if (isArticle || isChapter) add(dot(title) + " "); else { add(title, true); add(it.edition ? ` (${it.edition} ed.). ` : ". "); } }
      else { if (isArticle || isChapter) add(dot(title) + " "); else { add(title, true); add(". "); } add(`(${y}). `); }
      if (isArticle) { if (cont) { add(cont, true); if (it.volume) { add(", "); add(it.volume, true); } if (it.issue) add(`(${it.issue})`); if (it.page) add(", " + it.page); add(". "); } }
      else if (isChapter) { if (cont) { add("In "); if (eds.length && as.length) add(andList(eds.map(n => (n.literal ? n.literal : (n.given ? initials(n.given) + " " : "") + n.family)), ", ", " & ") + (eds.length > 1 ? " (Eds.), " : " (Ed.), ")); add(cont, true); add(it.page ? ` (pp. ${it.page}). ` : ". "); } if (it.publisher) add(dot(it.publisher) + " "); }
      else if (it.publisher) add(dot(it.publisher) + " ");
      else if (cont) { add(cont, true); add(". "); }
      if (doi) add(doi);
    } else {
      const nm = (n, k) => (n.literal ? n.literal : k === 0 ? n.family + (n.given ? ", " + n.given : "") : (n.given ? n.given + " " : "") + n.family);
      const list = xs => (xs.length > 10 ? xs.slice(0, 7).map(nm).join(", ") + ", et al." : andList(xs.map(nm), ", ", ", and ", ", and "));
      const who = as.length ? list(as) : eds.length ? list(eds) + (eds.length > 1 ? ", eds" : ", ed") : "";
      if (who) { add(dot(who) + " "); add(y + ". "); } else { /* title first */ }
      if (isArticle || isChapter) add("“" + dot(title) + "” "); else { add(title, true); add(". "); }
      if (!who) add(y + ". ");
      if (isArticle) { if (cont) { add(cont, true); if (it.volume) add(" " + it.volume); if (it.issue) add(` (${it.issue})`); if (it.page) add(": " + it.page); add(". "); } }
      else if (isChapter) { if (cont) { add("In "); add(cont, true); if (eds.length && as.length) add(", edited by " + andList(eds.map(n => (n.literal ? n.literal : (n.given ? n.given + " " : "") + n.family)), ", ", " and ", ", and ")); add(it.page ? ", " + it.page + ". " : ". "); } if (it.publisher) add(dot((it["publisher-place"] ? it["publisher-place"] + ": " : "") + it.publisher) + " "); }
      else if (isBook || it.publisher) { if (it.edition) add(it.edition + " ed. "); if (it.publisher) add(dot((it["publisher-place"] ? it["publisher-place"] + ": " : "") + it.publisher) + " "); }
      else if (cont) { add(cont, true); add(". "); }
      if (doi) add(doi + ".");
    }
    const escH = s => String(s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
    const mdEsc = s => String(s).replace(/([*_`[\]])/g, "\\$1");
    const trim = s => s.replace(/\s+$/, "");
    return {
      md: trim(seg.map(([t, i]) => (i ? "*" + mdEsc(t) + "*" : mdEsc(t))).join("")),
      html: trim(seg.map(([t, i]) => (i ? "<i>" + escH(t) + "</i>" : escH(t))).join("")),
      text: trim(seg.map(([t]) => t).join("")),
    };
  }
  const sortKey = it => { const a = (it.author && it.author[0]) || (it.editor && it.editor[0]); return ((a ? fam(a) : it.title || it.id) + " " + yearOf(it)).toLowerCase(); };
  /** Items for keys (unique, in the library) sorted for a reference list → [{key, md, html, text}]. */
  function bibliography(keys, lib, style) {
    if (EXT[style]) return EXT[style].bibliography(keys, lib);
    const ks = [...new Set(keys)].filter(k => lib[k]);
    return ks.map(k => lib[k]).sort((a, b) => sortKey(a).localeCompare(sortKey(b))).map(it => Object.assign({ key: it.id }, entry(it, style)));
  }

  /* ---------- citations in Markdown (Pandoc syntax) ---------- */
  const KEYCH = /[\w:.#$%&+?<>~/-]/;
  const trimKey = k => k.replace(/[.:,;?#$%&+<>~/-]+$/, "");
  function maskCode(s) { return s.replace(/```[\s\S]*?```|`[^`\n]*`/g, m => " ".repeat(m.length)); }
  function parseItem(part) {
    let at = -1; for (let i = 0; i < part.length; i++) { if (part[i] === "@" && (i === 0 || /\s/.test(part[i - 1]) || (part[i - 1] === "-" && (i === 1 || /\s/.test(part[i - 2]))))) { at = i; break; } }
    if (at < 0) return null;
    let j = at + 1; if (!/[A-Za-z0-9_]/.test(part[j] || "")) return null; while (j < part.length && KEYCH.test(part[j])) j++;
    const rawKey = part.slice(at + 1, j); const key = trimKey(rawKey); const suppress = at > 0 && part[at - 1] === "-";
    const prefix = part.slice(0, suppress ? at - 1 : at).trim();
    let rest = (rawKey.slice(key.length) + part.slice(j)).trim().replace(/^,\s*/, "");
    let locator = "", suffix = "";
    const lm = /^((?:p|pp|page|pages|chap|chapter|ch|sec|section|vol|fig|n|para)\.?\s*[\w–-]+(?:\s*[-–,]\s*\w+)*|\d[\w–-]*(?:\s*[-–,]\s*\d+)*)(.*)$/i.exec(rest);
    if (lm) { locator = lm[1].trim(); suffix = lm[2].trim(); } else suffix = rest;
    return { key, prefix, suppress, locator, suffix };
  }
  /** Citations in Markdown: [{start, end, raw, items: [{key, prefix, suppress, locator, suffix}], narrative}]. has(key) → bool
   *  decides whether a bare @key (outside brackets) is a citation. Code spans / fences, [[links]] and @date( … ) are skipped. */
  function findCitations(md, has) {
    const s = maskCode(String(md || "")); const out = []; const taken = [];
    const BR = /\[([^[\]\n]*@[A-Za-z0-9_][^[\]\n]*)\](?!\()/g; let m;
    while ((m = BR.exec(s))) {
      if (m.index > 0 && s[m.index - 1] === "[") continue; if (s[m.index + m[0].length] === "]") continue;
      const items = m[1].split(";").map(parseItem); if (!items.length || items.some(x => !x)) continue;
      out.push({ start: m.index, end: m.index + m[0].length, raw: m[0], items, narrative: false }); taken.push([m.index, m.index + m[0].length]);
    }
    const NR = /(^|[^\w@[\]/.\\])@([A-Za-z0-9_][\w:.#$%&+?<>~/-]*)/g; const sn = s.replace(/\[\[[^\]\n]*\]\]/g, x => " ".repeat(x.length)); // not inside [[links]]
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
    const s = String(md || ""); const cs = findCitations(s, k => !!lib[k]); let out = "", last = 0;
    const ctx = { order: keysIn(s, k => !!lib[k]), lib };
    cs.forEach(c => { out += s.slice(last, c.start) + cluster(c.items, lib, style, c.narrative, ctx).text; last = c.end; });
    return out + s.slice(last);
  }
  const authorsLine = it => ((it.author && it.author.length ? it.author : it.editor) || []).map(n => n.literal || [n.given, n.family].filter(Boolean).join(" ")).join(", ");
  const styleList = () => [["chicago", "Chicago author-date"], ["apa", "APA"]].concat(Object.keys(EXT).map(k => [k, EXT[k].label || k]));
  return { ext: EXT, styleList, delatex, parseBibtex, bibToCsl, parseCslJson, parseAny, names, yearOf, authorShort, cluster, entry, bibliography, findCitations, keysIn, renderText, authorsLine, locatorText, sortKey };
})();
if (typeof module !== "undefined") module.exports = { W11Query, W11Bib };

/* ======================================================================
   App integration
   ====================================================================== */
const W11S = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return null;
  const W = window.W11S = { Q: W11Query, B: W11Bib, test: {}, files: [], perf: {} };
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w11s." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $q = (s, r) => (r || document).querySelector(s);
  const $qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const now = () => (typeof wallNow === "function" ? wallNow() : new Date());
  const AF = () => (window.AFP && typeof AFP.pages === "function" ? AFP : null);
  const ZKon = () => !!(window.ZK && typeof ZK.on === "function" && ZK.on());
  const errText = e => ({ paren: IT("errParen", "Missing closing parenthesis."), unparen: IT("errUnparen", "Unexpected closing parenthesis."), orSide: IT("errOr", "OR needs a term on both sides."), scope: IT("errScope", "Unknown scope “{v}”. Use in:notes, in:pages, in:zk or in:tasks.", { v: e.v }), date: IT("errDate", "Couldn't read the date “{v}”. Use 2026-11-17, 2026-11, 2026, today, 7d or a range like 2026-01-01..2026-03-31.", { v: e.v }), regex: IT("errRegex", "That regular expression isn't valid: {v}", { v: e.v }), unsafe: IT("errUnsafe", "That regular expression could take too long. Avoid nested repeats like (a+)+ and back-references.") }[e.code] || e.msg);
  Object.assign(ICONS, {
    w11sbook: '<path d="M5 4.5h9a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h9M9 8h5"/>',
    w11spin: '<path d="M9 4h6l-1 6 3 3H7l3-3zM12 13v7"/>',
  });

  /* ---------- documents: notes and pages ---------- */
  const DOCS = new Map();
  function plainText(md) {
    let s = String(md || "");
    const ix = ZKon() && ZK.index ? ZK.index() : null;
    s = s.replace(/\[\[page:[^|\]]*\|?([^\]]*)\]\]/g, "$1");
    s = s.replace(/\[\[([^\]\n]+)\]\]/g, (m, inner) => { if (ix && ZK.core && ZK.core.parseLinks) { const l = ZK.core.parseLinks(m)[0]; const q = l && l.kind === "wiki" ? ix.resolve(l) : null; if (q) return l.alias || l.rest || AFP.titleOf(q); } const bar = inner.indexOf("|"); return bar >= 0 ? inner.slice(bar + 1) : inner; });
    s = s.replace(/```[^\n]*\n?/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)/gm, "").replace(/\s\^[a-z0-9]{4,12}$/gm, "").replace(/(\*\*|__|~~|==|`)/g, "").replace(/(^|\s)[*_](\S)/g, "$1$2").replace(/(\S)[*_](?=\s|$|[.,;:!?])/g, "$1");
    return s;
  }
  const tagRe = /(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)/gu;
  function tagsOf(p) {
    const z = p.zk || {}; const set = new Set((Array.isArray(z.tags) ? z.tags : []).map(t => String(t).toLowerCase().replace(/^#/, "")));
    if (window.ZK && ZK.core && ZK.core.hashtags) ZK.core.hashtags(p.body).forEach(t => set.add(t));
    else { let m; tagRe.lastIndex = 0; while ((m = tagRe.exec(String(p.body || "")))) set.add(m[2].toLowerCase()); }
    return [...set].filter(Boolean);
  }
  function pageDoc(p) {
    const key = p.id + ":" + (p.updatedAt || 0) + ":" + (p.title || "");
    const c = DOCS.get(p.id); if (c && c.key === key) { delete c.d._h; delete c.d._hp; return c.d; }
    const z = p.zk && !p.zk.box && p.zk.id ? p.zk : null;
    const d = { kind: z ? "note" : "page", p, title: AFP.titleOf(p), id: z ? String(z.id) : p.id, text: plainText(p.body), tags: tagsOf(p), type: z ? (["fleeting", "literature", "permanent", "structure"].includes(z.type) ? z.type : "permanent") : "page", created: p.createdAt || 0, modified: p.updatedAt || 0, extra: z && z.src ? Object.values(z.src).filter(x => typeof x === "string").join(" ") : "" };
    DOCS.set(p.id, { key, d }); return d;
  }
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
  function hitRow(h, c, cls) {
    const p = h.p, d = h.d; const sn = W11Query.snippet(docText(d), c.hl, { len: 170 });
    const icon = d.kind === "note" ? ic("w11sbook") : (typeof navIcon === "function" ? navIcon(p) : ic("afpage"));
    return `<div class="row w11s-hit ${cls || ""}" data-act="afp-open-hit" data-v="${esc(p.id)}" role="button" tabindex="0"><span class="w11s-hic">${icon}</span><div class="row-main"><div class="row-title">${d.kind === "note" ? `<span class="zk-id mono">${esc(d.id)}</span> ` : ""}${W11Query.mark(d.title || IT("untitled", "Untitled"), c.hl)}</div><div class="w11s-snip">${sn.html}</div>${d.tags.length ? `<div class="row-meta">${d.tags.slice(0, 4).map(t => `<span class="zk-tag">#${esc(t)}</span>`).join("")}</div>` : ""}</div></div>`;
  }
  const errHTML = c => (c.errors.length ? `<p class="w11s-err" role="status">${esc(errText(c.errors[0]))}</p>` : "") + (c.timedOut ? `<p class="w11s-err" role="status">${esc(IT("timeout", "The regular expression took too long, so only part of your notes was searched."))}</p>` : "");
  const moreHTML = n => (n > 0 ? `<p class="muted w11s-small">${esc(IT("moreN", "{count, plural, one {# more result} other {# more results}}. Narrow the search to see them.", { count: n }))}</p>` : "");

  /* ---------- tasks: keep the task filter dialects, delegate task-only terms ---------- */
  const isDoneT = t => t.status === "done" || t.status === "archived";
  const origCSQ = typeof compileSearchQuery === "function" ? compileSearchQuery : null;
  const leafCache = new Map();
  function leafTest(raw) {
    if (leafCache.has(raw)) return leafCache.get(raw);
    let c = null; try { c = origCSQ ? origCSQ(raw) : compileFilter(raw); } catch (e) { c = null; }
    const statusy = /status|\b(inbox|next|waiting|someday|reference|ref|done|archived)\b/i.test(raw);
    const f = t => { if (!c) return false; if (c.test(t)) return true; return isDoneT(t) && !statusy ? !!c.test(Object.assign({}, t, { status: "next", completedAt: null, archivedAt: null })) : false; };
    if (leafCache.size > 200) leafCache.clear(); leafCache.set(raw, f); return f;
  }
  const taskDoc = t => ({ kind: "task", raw: t, title: t.title || "", text: (t.notes || "") + (t.assignee ? " " + t.assignee : "") + ((t.comments || []).length ? " " + t.comments.map(c => (c && c.text) || "").join(" ") : ""), id: t.id, tags: t.tags || [], type: "task", created: t.createdAt || 0, modified: t.updatedAt || 0 });
  const extTask = (raw, d) => (d.kind === "task" ? leafTest(raw)(d.raw) : false);
  /** How a query runs: {tasks: "orig"|"w11"|"none", rest, notes: bool, c}. */
  function plan(q) {
    const s = String(q || "").trim(); if (!s) return { tasks: "orig", rest: s, notes: false, c: null };
    const masked = s.replace(/"[^"]*"?/g, '""').replace(/(^|[\s(:-])\/(?:\\.|\[[^\]]*\]|[^/\\\s])(?:\\.|\[[^\]]*\]|[^/\\])*\/[a-z]*(?=\s|\)|$)/gi, "$1R");
    const vik = /&&|\|\|/.test(s) || (typeof Filter !== "undefined" && Filter.dialect && Filter.dialect(s) === "vikunja") || /(^|[\s(!-])cf[."]/i.test(s);
    if (vik) return { tasks: "orig", rest: s, notes: false, c: null };
    const c = compileQ(s, extTask); const sc = c.scope;
    // trellis operators (& | !) and Vikunja search prefixes (!3) stay with js/parse.js for tasks; notes still get a word search
    if (/[&|]/.test(masked) || /(^|[\s(])!\S/.test(masked)) return { tasks: "orig", rest: s, notes: sc.has("note") || sc.has("page"), c };
    const notes = sc.has("note") || sc.has("page");
    if (!sc.has("task")) return { tasks: "none", rest: s, notes, c };
    const rest = s.replace(/(^|\s)in:\S+/gi, " ").replace(/\s+/g, " ").trim();
    const restC = rest === s ? c : compileQ(rest, extTask);
    return { tasks: restC.needsAdvanced ? "w11" : "orig", rest, notes, c, restC };
  }
  W.plan = plan;
  if (origCSQ) {
    compileSearchQuery = function (q) { // eslint-disable-line no-global-assign
      let P; try { P = plan(q); } catch (e) { return origCSQ.apply(this, arguments); }
      if (P.tasks === "orig") return origCSQ.call(this, P.rest);
      if (P.tasks === "none") return { dialect: "w11s", errors: [], test: () => false };
      const c = P.restC; const wantsDone = /\b(done|archived)\b/i.test(P.rest);
      return { dialect: "w11s", errors: c.errors.map(errText), test: t => !!t && !t.deletedAt && (wantsDone || !isDoneT(t)) && c.test(taskDoc(t)) };
    };
    W.compileSearchQuery = compileSearchQuery;
  }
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
  const toolBtns = (where) => `<span class="w11s-tools"><button class="btn sm" data-act="w11s-save" data-v="${where}">${ic("w11spin")}${esc(IT("save", "Save search"))}</button><button class="btn sm" data-act="w11s-syntax">${ic("search")}${esc(IT("syntax", "Search syntax"))}</button></span>`;
  if (BODY.search) BODY.search = (orig => function () {
    const html = orig.apply(this, arguments);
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
  })(BODY.search);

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

  /* ---------- slip-box search (hook called by js/zettel.js resultsHTML) ---------- */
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
    const zs = ZK.search;
    ZK.search = (q, o = {}) => { if (!q || !String(q).trim()) return zs(q, o); const c = compileQ(q, null); const ix = ZK.index(); let ns = ix.ns.slice(); if (o.type) ns = ns.filter(p => (p.zk.type || "permanent") === o.type); if (o.tag) ns = ns.filter(p => (ix.tags.get(p.id) || []).some(t => t === o.tag || t.startsWith(o.tag + "/"))); return searchDocs(c, ns, null).map(h => h.p); };
  }

  /* ---------- saved searches ---------- */
  const saved = () => (Array.isArray(S.settings.w11sSaved) ? S.settings.w11sSaved : []);
  const savedById = id => saved().find(x => x.id === id) || null;
  function putSaved(list) { S.settings.w11sSaved = list; saveSettings(); if (typeof renderSide === "function") renderSide(); }
  function addSaved(f) { const x = { id: typeof newId === "function" ? newId() : "s" + Date.now().toString(36), name: String(f.name || f.q).slice(0, 80), q: String(f.q || ""), where: f.where === "zk" ? "zk" : "all", pinned: !!f.pinned, updatedAt: Date.now() }; putSaved(saved().concat([x])); return x; }
  function patchSaved(id, patch) { putSaved(saved().map(x => (x.id === id ? Object.assign({}, x, patch, { updatedAt: Date.now() }) : x))); }
  function delSaved(id) { putSaved(saved().filter(x => x.id !== id)); }
  W.searches = { list: saved, add: addSaved, patch: patchSaved, del: delSaved };
  ROUTES.push(route => {
    const m = /^w11s-s-(.+)$/.exec(String(route || "")); if (!m) return null; const x = savedById(m[1]); if (!x) return null;
    return { kind: "w11s-saved", sid: x.id, title: x.name, noQuickAdd: true, headKey: x.updatedAt + ":" + x.pinned, get actions() { return `<button class="btn sm" data-act="w11s-pin" data-v="${esc(x.id)}" aria-pressed="${!!x.pinned}">${ic("w11spin")}${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}</button><button class="btn sm" data-act="w11s-del" data-v="${esc(x.id)}">${ic("x")}<span>${esc(IT("del", "Delete"))}</span></button>`; } };
  });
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
  function manageModal() {
    const l = saved();
    openModal(`<div class="w11s-manage"><h2>${esc(IT("savedTitle", "Saved searches"))}</h2>${l.length ? `<div class="stack">${l.map(x => `<div class="w11s-mrow"><button class="btn sm w11s-mrun" data-act="w11s-run" data-v="${esc(x.id)}"><b>${esc(x.name)}</b><span class="muted mono">${esc(x.q)}</span></button><button class="icon-btn sm ${x.pinned ? "on" : ""}" data-act="w11s-pin" data-v="${esc(x.id)}" aria-pressed="${!!x.pinned}" aria-label="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}" title="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}">${ic("w11spin")}</button><button class="btn sm" data-act="w11s-del" data-v="${esc(x.id)}"><span>${esc(IT("del", "Delete"))}</span></button></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noSaved", "No saved searches yet. Search, then choose Save search."))}</p>`}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  }
  ACT["w11s-manage"] = () => manageModal();
  if (typeof renderSide === "function") renderSide = (orig => function () { // eslint-disable-line no-global-assign
    const r = orig.apply(this, arguments);
    try {
      const side = document.getElementById("side"); if (!side) return r; $qa('[data-nav-group="w11s"]', side).forEach(x => x.remove());
      const pins = saved().filter(x => x.pinned); if (!pins.length) return r;
      const items = pins.map(x => (x.where === "zk" ? `<button class="nav" data-act="w11s-run" data-v="${esc(x.id)}">${ic("search")}<span class="t">${esc(x.name)}</span></button>` : navBtn("w11s-s-" + x.id, x.name, "search"))).join("");
      const h = navGroupHTML("w11s", IT("savedTitle", "Saved searches"), items, `<button data-act="w11s-manage" aria-label="${esc(IT("manage", "Manage saved searches"))}" title="${esc(IT("manage", "Manage saved searches"))}">${ic("sliders")}</button>`);
      const anchor = side.querySelector('[data-nav-group="filters"]') || side.querySelector('[data-nav-group="projects"]');
      if (anchor) anchor.insertAdjacentHTML("afterend", h); else side.insertAdjacentHTML("beforeend", h);
    } catch (e) { console.error(e); }
    return r;
  })(renderSide);
  // Palette: every saved search is a Navigate entry (window.PAL_EXTRA is read each time the palette opens).
  (() => {
    let base = Array.isArray(window.PAL_EXTRA) ? window.PAL_EXTRA.filter(x => !x.w11s) : [];
    const mine = () => saved().map(x => ({ w11s: true, group: "Navigate", label: x.name, hint: IT("savedOne", "Saved search"), run: () => ACT["w11s-run"](null, null, { v: x.id }) }))
      .concat([{ w11s: true, group: "Navigate", label: () => IT("bibTitle", "Bibliography"), hint: IT("setTitle", "Citations"), run: () => go("w11s-bib") }]);
    try { Object.defineProperty(window, "PAL_EXTRA", { configurable: true, get: () => base.concat(mine()), set: v => { base = (Array.isArray(v) ? v : []).filter(x => !x.w11s); } }); } catch (e) { /* keep the plain array */ }
  })();
  // The slip box: Save search, syntax help and saved-search chips in the search bar.
  if (BODY.zk) BODY.zk = (orig => function (m) {
    const h = orig.apply(this, arguments);
    try {
      if (!m || m.zk !== "zk") return h;
      const chips = saved().filter(x => x.where === "zk").map(x => `<button type="button" class="chip btnchip w11s-zchip" data-act="w11s-run" data-v="${esc(x.id)}" title="${esc(x.q)}">${ic("search")}${esc(x.name)}</button>`).join("");
      const tools = `<button type="button" class="btn sm" data-act="w11s-save" data-v="zk">${ic("w11spin")}<span>${esc(IT("save", "Save search"))}</span></button><button type="button" class="icon-btn sm" data-act="w11s-syntax" aria-label="${esc(IT("syntax", "Search syntax"))}" title="${esc(IT("syntax", "Search syntax"))}">?</button><button type="button" class="btn sm" data-act="nav" data-route="w11s-bib">${ic("w11sbook")}<span>${esc(IT("bibTitle", "Bibliography"))}</span></button>`;
      return h.replace(/(<div class="zk-bar">[\s\S]*?)(<\/div><div class="seg zk-seg")/, (m0, a, b) => a + tools + b.replace("</div>", "</div>" + (chips ? `<div class="w11s-zchips">${chips}</div>` : "")));
    } catch (e) { console.error(e); return h; }
  })(BODY.zk);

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

  /* ======================================================================
     Citations
     ====================================================================== */
  const lib = () => (S.settings.w11sBib && typeof S.settings.w11sBib === "object" && !Array.isArray(S.settings.w11sBib) ? S.settings.w11sBib : {});
  const style = () => (S.settings.w11sStyle === "apa" || W11Bib.ext[S.settings.w11sStyle] ? S.settings.w11sStyle : "chicago");
  const hasKey = k => !!lib()[k];
  function addItems(items) {
    const cur = Object.assign({}, lib()); let added = 0, updated = 0; const t = Date.now();
    items.forEach(it => { if (!it || !it.id) return; const k = String(it.id); const prev = cur[k]; const nx = Object.assign({}, it, { id: k, updatedAt: t }); if (prev) { const a = Object.assign({}, prev), b = Object.assign({}, nx); delete a.updatedAt; delete b.updatedAt; if (JSON.stringify(a) === JSON.stringify(b)) return; updated++; } else added++; cur[k] = nx; });
    if (added || updated) { S.settings.w11sBib = cur; saveSettings(); }
    return { added, updated, total: Object.keys(cur).length };
  }
  function importText(text) { const items = W11Bib.parseAny(text); const r = addItems(items); r.found = items.length; return r; }
  const isBibFile = n => /\.(bib|bibtex|biblatex)$/i.test(n) || /\.json$/i.test(n);
  W.lib = lib; W.style = style; W.importText = importText; W.addItems = addItems;
  function importToast(r) { toast(r.found ? IT("imported", "{count, plural, one {Imported # reference} other {Imported # references}}.", { count: r.found }) : IT("importNone", "No references found in that file.")); }
  // ZK.importFiles([{name, text}]) and the slip-box import modal take .bib / CSL JSON files too.
  if (window.ZK && typeof ZK.importFiles === "function") {
    const zi = ZK.importFiles;
    ZK.importFiles = function (files) { const bibs = (files || []).filter(f => f && f.name && f.text != null && isBibFile(f.name)); let r = null; if (bibs.length) { r = { found: 0, added: 0, updated: 0 }; bibs.forEach(f => { const x = importText(f.text); r.found += x.found; r.added += x.added; r.updated += x.updated; }); } W.lastBibImport = r; const rest = (files || []).filter(f => !bibs.includes(f)); return rest.length ? zi.call(this, rest) : []; };
  }
  if (ACT["zk-import"]) { const o = ACT["zk-import"]; ACT["zk-import"] = function () { const r = o.apply(this, arguments); $qa('#modalWrap input[type=file][data-act-change="zk-import-files"]:not([webkitdirectory])').forEach(i => { i.accept = (i.accept ? i.accept + "," : "") + ".bib,.json"; }); return r; }; }
  if (ACT["zk-import-files"]) {
    const o = ACT["zk-import-files"];
    ACT["zk-import-files"] = async function (el) {
      const fs = [...((el && el.files) || [])]; const bibs = fs.filter(f => isBibFile(f.name)); if (!bibs.length) return o.apply(this, arguments);
      const r = { found: 0, added: 0, updated: 0 }; for (const f of bibs) { const x = importText(await f.text()); r.found += x.found; } importToast(r);
      const rest = fs.filter(f => !bibs.includes(f)); if (rest.length) return o.call(this, { files: rest, value: "" }); if (el) el.value = ""; if (typeof closeModal === "function") closeModal();
    };
  }

  /* ---------- literature notes ---------- */
  function findLit(key) { const A = AF(); if (!A) return null; return A.pages().find(p => p && !p.deletedAt && ((p.zk && p.zk.src && p.zk.src.key === key) || (p.w11sKey === key))) || null; }
  function litNote(key, open) {
    const it = lib()[key]; if (!it) return null; const ex = findLit(key); if (ex) { if (open) go("page-" + ex.id); return ex; }
    const src = { author: W11Bib.authorsLine(it), title: it.title || "", year: W11Bib.yearOf(it), url: it.URL || (it.DOI ? "https://doi.org/" + it.DOI : ""), page: it.page || "", key };
    const body = `[@${key}]\n\n` + (it.abstract ? "> " + String(it.abstract).replace(/\s+/g, " ") + "\n\n" : "");
    let p;
    if (window.ZK && ZK.createNote && ZKon()) p = ZK.createNote({ title: it.title || key, type: "literature", src, body });
    else { const A = AF(); if (!A) return null; p = A.create({ title: it.title || key, body: body + [[IT("fAuthor", "Author"), src.author], [IT("fYear", "Year"), src.year], [IT("fUrl", "Link"), src.url]].filter(x => x[1]).map(x => `- ${x[0]}: ${x[1]}`).join("\n") }); A.update(p.id, { w11sKey: key }); }
    if (open) go("page-" + p.id); return p;
  }
  W.litNote = litNote; W.findLit = findLit;

  /* ---------- citations in pages: chips, hover, references ---------- */
  /** Cited keys of the page around a node, in order (numbers of numeric styles). */
  const docCtx = root => { const d = root && root.closest && root.closest(".afp-doc[data-afp-page]"); const p = d && AF() ? AFP.get(d.dataset.afpPage) : null; return p ? { order: W11Bib.keysIn(stripRefs(p.body), hasKey), lib: lib() } : null; };
  function chipHTML(c, ctx) {
    const r = W11Bib.cluster(c.items, lib(), style(), c.narrative, ctx || undefined); const keys = c.items.map(i => i.key);
    const tip = keys.map(k => { const it = lib()[k]; return it ? W11Bib.entry(it, style()).text : k + " — " + IT("notFound", "Not in your bibliography"); }).join("\n");
    return `<span class="afe-atom w11s-cite${r.miss ? " w11s-cite-miss" : ""}" contenteditable="false" data-md="${esc(c.raw)}" data-w11s-keys="${esc(keys.join(" "))}" data-act="w11s-cite-pop" title="${esc(tip)}">${esc(r.text)}</span>`;
  }
  function citeAtomize(root) {
    if (!root) return 0; const cx = docCtx(root); const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,textarea,a,.w11s-ac")) continue; if (/@[A-Za-z0-9_]/.test(nd.nodeValue)) nodes.push(nd); }
    let n = 0;
    nodes.forEach(t => {
      const v = t.nodeValue; const cs = W11Bib.findCitations(v, hasKey).filter(c => !c.narrative || hasKey(c.items[0].key)); if (!cs.length) return;
      // bracketed citations with no known key stay plain text unless the library is empty (then nothing renders)
      const use = cs.filter(c => c.items.some(i => hasKey(i.key))); if (!use.length) return;
      let h = "", last = 0; use.forEach(c => { h += esc(v.slice(last, c.start)) + chipHTML(c, cx); last = c.end; n++; });
      h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    return n;
  }
  W.atomize = citeAtomize;
  const pageCites = p => W11Bib.keysIn(stripRefs(p.body), hasKey);
  const REFS_RE = /(^|\n)#{2,3} (References|Bibliography)\n[\s\S]*?(?=\n#{1,3} |$)/;
  const stripRefs = md => String(md || "").replace(REFS_RE, "$1");
  function refsHTML(p) {
    const keys = pageCites(p); if (!keys.length) return "";
    const L = lib(); const items = W11Bib.bibliography(keys, L, style()); const miss = keys.filter(k => !L[k]);
    return `<section class="w11s-refs" aria-label="${esc(IT("refs", "References"))}"><div class="w11s-refs-h"><h3>${esc(IT("refs", "References"))}</h3><select class="ctl sm" data-act-change="w11s-style" aria-label="${esc(IT("style", "Citation style"))}"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option>${Object.keys(W11Bib.ext).map(k => `<option value="${esc(k)}" ${style() === k ? "selected" : ""} data-ix-skip>${esc(W11Bib.ext[k].label || k)}</option>`).join("")}</select></div>`
      + (items.length ? `<ul class="w11s-reflist">${items.map(e => `<li data-key="${esc(e.key)}">${e.html}</li>`).join("")}</ul>` : "")
      + (miss.length ? `<p class="w11s-err">${esc(IT("missing", "Not in your bibliography: {keys}", { keys: miss.join(", ") }))}</p>` : "")
      + `<div class="w11s-refbtns"><button type="button" class="btn sm" data-act="w11s-refs-insert" data-v="${esc(p.id)}">${esc(IT("insert", "Insert into note"))}</button><button type="button" class="btn sm" data-act="w11s-refs-copy" data-v="${esc(p.id)}">${ic("copy")}${esc(IT("copy", "Copy"))}</button><button type="button" class="btn sm" data-act="w11s-refs-export" data-v="${esc(p.id)}">${esc(IT("export", "Export with citations"))}</button><button type="button" class="btn sm" data-act="w12n-exp-pdf" data-v="${esc(p.id)}">${esc(LX("w12n.expPdf", "PDF with citations"))}</button><button type="button" class="btn sm" data-act="w12n-exp-docx" data-v="${esc(p.id)}">${esc(LX("w12n.expDocx", "Word with citations"))}</button><button type="button" class="btn sm" data-act="xo-cited-odt" data-v="${esc(p.id)}">${esc(LX("xo.citedOdt", "OpenDocument with citations"))}</button></div></section>`;
  }
  function refsMd(md) { const items = W11Bib.bibliography(W11Bib.keysIn(stripRefs(md), hasKey), lib(), style()); return items.length ? `## ${IT("refs", "References")}\n\n` + items.map(e => "- " + e.md).join("\n") + "\n" : ""; }
  /** Markdown with citations rendered as text and a References section at the end (export). */
  function renderMd(md) { const body = stripRefs(md).replace(/\s+$/, ""); const refs = refsMd(body); return W11Bib.renderText(body, lib(), style()) + (refs ? "\n\n" + refs : "\n"); }
  W.renderMd = renderMd; W.refsMd = refsMd;
  function insertRefs(pid) {
    const A = AF(); const p = A && A.get(pid); if (!p) return false; const refs = refsMd(p.body); if (!refs) return false;
    const body = REFS_RE.test(p.body) ? String(p.body).replace(REFS_RE, (m, a) => a + refs.replace(/\n$/, "")) : String(p.body || "").replace(/\s+$/, "") + "\n\n" + refs;
    A.update(pid, { body }); if (window.W9P && W9P.flush) try { W9P.flush(); } catch (e) { /* saved by the next flush */ } return true;
  }
  W.insertRefs = insertRefs;
  ACT["w11s-refs-insert"] = (el, e, c) => { if (insertRefs(c.v)) { toast(IT("inserted", "Added a References section to the note.")); if (typeof renderBody === "function") renderBody(); } };
  ACT["w11s-refs-copy"] = (el, e, c) => { const p = AF() && AFP.get(c.v); if (!p) return; const t = refsMd(p.body); W.lastCopy = t; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(t)).then(() => toast(IT("copied", "Copied the references.")), () => toast(IT("copied", "Copied the references."))); };
  function deliver(name, text) {
    W.files.push({ filename: name, text }); if (W.test.noDownload) return;
    try { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast(IT("savedFile", "Saved {name}", { name })); } catch (x) { /* blocked download */ }
  }
  ACT["w11s-refs-export"] = (el, e, c) => { const p = AF() && AFP.get(c.v); if (!p) return; const name = String(AFP.titleOf(p) || "note").replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim().slice(0, 100) + ".md"; deliver(name, `# ${AFP.titleOf(p)}\n\n` + renderMd(p.body)); };
  ACT["w11s-style"] = el => { S.settings.w11sStyle = el.value === "apa" || W11Bib.ext[el.value] ? el.value : "chicago"; saveSettings(); if (typeof renderBody === "function") renderBody(); };
  if (BODY["afp-page"]) BODY["afp-page"] = (orig => function (m) {
    let h = orig.apply(this, arguments);
    try { const p = AF() && AFP.get(m.pageId); if (!p || p.deletedAt || !Object.keys(lib()).length) return h; const r = refsHTML(p); if (!r) return h; const k = h.lastIndexOf("</article>"); h = k >= 0 ? h.slice(0, k) + r + h.slice(k) : h + r; } catch (e) { console.error(e); }
    return h;
  })(BODY["afp-page"]);
  /** Re-render existing chips (style or library changed while the editor stayed mounted). */
  function refreshChips(root) { $qa(".w11s-cite", root).forEach(el => { const c = W11Bib.findCitations(el.dataset.md || "", () => true)[0]; if (!c) return; const t = document.createElement("template"); t.innerHTML = chipHTML(c, docCtx(el)); const nw = t.content.firstChild; if (nw.textContent !== el.textContent || nw.className !== el.className || nw.title !== el.title) { el.textContent = nw.textContent; el.className = nw.className; el.title = nw.title; } }); }
  AFTER.push(m => { if (!m || m.kind !== "afp-page" || !Object.keys(lib()).length) return; const vb = $q("#viewBody"); refreshChips(vb); $qa("#viewBody .afp-seg").forEach(citeAtomize); });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (seg && Object.keys(lib()).length) setTimeout(() => { if (!seg.contains(document.activeElement)) citeAtomize(seg); }, 0); });
  // zip export (js/zettel.js noteMd): a References section after the body; [@key] stays as written (Pandoc).
  if (window.ZK) {
    ZK.noteMdExt = (p, md) => { if (!Object.keys(lib()).length || REFS_RE.test(p.body || "")) return md; const refs = refsMd(p.body); return refs ? md.replace(/\s+$/, "") + "\n\n" + refs : md; };
  }

  /* hover / click details */
  let popT = null;
  function popHTML(keys) {
    const L = lib();
    return keys.map(k => { const it = L[k]; if (!it) return `<div class="w11s-pop-e"><b class="mono">@${esc(k)}</b> <span class="w11s-err">${esc(IT("notFound", "Not in your bibliography"))}</span></div>`; const ex = findLit(k); return `<div class="w11s-pop-e"><div>${W11Bib.entry(it, style()).html}</div><div class="w11s-pop-b"><span class="mono muted">@${esc(k)}</span><button type="button" class="btn sm" data-act="w11s-lit" data-v="${esc(k)}">${esc(ex ? IT("litNote", "Literature note") : IT("newLit", "New literature note"))}</button></div></div>`; }).join("");
  }
  function showPop(chip) {
    hidePop(); const keys = String(chip.dataset.w11sKeys || "").split(/\s+/).filter(Boolean); if (!keys.length) return;
    const el = document.createElement("div"); el.className = "w11s-pop"; el.setAttribute("role", "tooltip"); el.innerHTML = popHTML(keys); document.body.appendChild(el);
    const r = chip.getBoundingClientRect(); const w = Math.min(360, window.innerWidth - 24); el.style.width = w + "px";
    el.style.left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) + "px";
    const top = r.bottom + 6; el.style.top = (top + el.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - el.offsetHeight - 6) : top) + "px";
    W.pop = { keys, el };
  }
  function hidePop() { $qa(".w11s-pop").forEach(x => x.remove()); W.pop = null; }
  document.addEventListener("mouseover", e => {
    const chip = e.target && e.target.closest && e.target.closest(".w11s-cite"); const inPop = e.target && e.target.closest && e.target.closest(".w11s-pop");
    clearTimeout(popT);
    if (chip) { popT = setTimeout(() => showPop(chip), W.test.popDelay == null ? 300 : W.test.popDelay); return; }
    if (!inPop && W.pop) popT = setTimeout(hidePop, 400);
  });
  ACT["w11s-cite-pop"] = el => { if (W.pop && W.pop.chip === el) { hidePop(); return; } showPop(el); if (W.pop) W.pop.chip = el; };
  ACT["w11s-lit"] = (el, e, c) => { hidePop(); litNote(c.v, true); };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && W.pop) hidePop(); });

  /* ---------- @citekey autocomplete in the editor ---------- */
  const AC = { el: null, items: [], i: 0, ctx: null };
  function acMatches(part) {
    const L = lib(); const p = part.toLowerCase(); const out = [];
    Object.values(L).forEach(it => {
      const k = String(it.id); const kl = k.toLowerCase(); const au = W11Bib.authorsLine(it).toLowerCase(); const ti = String(it.title || "").toLowerCase(); const y = W11Bib.yearOf(it);
      const s = !p ? 1 : kl.startsWith(p) ? 4 : kl.includes(p) ? 3 : au.split(/[\s,]+/).some(w => w.startsWith(p)) ? 2 : ti.includes(p) || y.startsWith(p) ? 1 : 0;
      if (s) out.push({ it, s });
    });
    return out.sort((a, b) => b.s - a.s || String(a.it.id).localeCompare(String(b.it.id))).slice(0, 8).map(x => x.it);
  }
  function acClose() { if (AC.el) AC.el.remove(); AC.el = null; AC.ctx = null; AC.items = []; AC.part = null; $qa(".afe-m-date.w11s-hid").forEach(x => { x.style.display = ""; x.classList.remove("w11s-hid"); }); }
  function acRender() {
    if (!AC.el) { AC.el = document.createElement("div"); AC.el.className = "w11s-ac afe-pop"; AC.el.setAttribute("role", "listbox"); AC.el.setAttribute("aria-label", IT("acLabel", "Citation keys")); document.body.appendChild(AC.el); AC.el.addEventListener("mousedown", e => { const b = e.target.closest("[data-k]"); if (!b) return; e.preventDefault(); acPick(+b.dataset.k); }); }
    const st = style();
    AC.el.innerHTML = AC.items.map((it, k) => `<button type="button" class="w11s-aci${k === AC.i ? " on" : ""}" role="option" aria-selected="${k === AC.i}" data-k="${k}"><span class="mono">@${esc(it.id)}</span><span class="muted">${esc(W11Bib.cluster([{ key: it.id }], lib(), st, true).text)} · ${esc(String(it.title || "").slice(0, 60))}</span></button>`).join("");
    const r = AC.ctx && AC.ctx.rect; if (r) { const w = Math.min(380, window.innerWidth - 16); AC.el.style.width = w + "px"; AC.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px"; AC.el.style.top = (r.bottom + 4 + AC.el.offsetHeight > window.innerHeight ? Math.max(8, r.top - AC.el.offsetHeight - 4) : r.bottom + 4) + "px"; }
  }
  function acUpdate(ed) {
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return acClose();
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node) || (node.parentElement && node.parentElement.closest("code,pre"))) return acClose();
    const before = node.nodeValue.slice(0, sel.anchorOffset); const m = /(^|[\s[;( ])(-?)@([\w:.#$%&+?<>~/-]*)$/.exec(before);
    if (!m || !Object.keys(lib()).length) return acClose();
    const items = acMatches(m[3]); if (!items.length) return acClose();
    const start = m.index + m[1].length + m[2].length; const bracketed = before.lastIndexOf("[") > before.lastIndexOf("]");
    const rr = sel.getRangeAt(0).cloneRange(); let rect = rr.getClientRects()[0] || (node.parentElement && node.parentElement.getBoundingClientRect());
    if (AC.part !== m[3]) AC.i = 0; AC.part = m[3];
    AC.ctx = { node, start, end: sel.anchorOffset, bracketed, ed, rect }; AC.items = items; AC.i = Math.max(0, Math.min(AC.i, items.length - 1));
    const wrap = ed.closest(".afe-wrap") || ed.parentElement; if (wrap) $qa(".afe-m-date", wrap).forEach(x => { x.style.display = "none"; x.classList.add("w11s-hid"); });
    acRender();
  }
  function acPick(k) {
    const it = AC.items[k], cx = AC.ctx; if (!it || !cx || !cx.node.isConnected) return acClose();
    const after = cx.node.nodeValue.slice(cx.end); const text = cx.bracketed ? "@" + it.id + (/^\s*[\]\s;,]/.test(after) && after.trim()[0] === "]" ? "" : "]") : "[@" + it.id + "]";
    const r = document.createRange(); r.setStart(cx.node, cx.start); r.setEnd(cx.node, cx.end); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    cx.ed.focus(); let ok = false; try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
    if (!ok) { r.deleteContents(); const tn = document.createTextNode(text); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); cx.ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })); }
    W.lastPick = it.id; acClose();
  }
  document.addEventListener("input", e => { const ed = e.target && e.target.closest && e.target.closest('[contenteditable="true"]'); if (!ed || !ed.closest(".afp-seg, .afe-wrap")) { if (AC.el) acClose(); return; } setTimeout(() => acUpdate(ed), 0); }, true);
  window.addEventListener("keydown", e => {
    if (!AC.el) return; const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") { AC.i = (AC.i + (k === "ArrowDown" ? 1 : -1) + AC.items.length) % AC.items.length; acRender(); }
    else if (k === "Enter" || k === "Tab") acPick(AC.i);
    else if (k === "Escape") acClose();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener("mousedown", e => { if (AC.el && !AC.el.contains(e.target)) acClose(); }, true);
  document.addEventListener("focusout", () => setTimeout(() => { if (AC.el && !(document.activeElement && document.activeElement.isContentEditable)) acClose(); }, 0));

  /* ---------- bibliography page and settings ---------- */
  ROUTES.push(route => (route === "w11s-bib" ? { kind: "w11s-bib", title: IT("bibTitle", "Bibliography"), noQuickAdd: true } : null));
  function bibListHTML() {
    const L = lib(); const f = String(S.ui.w11sBibQ || "").toLowerCase().trim(); const st = style();
    const items = Object.values(L).filter(it => !f || (it.id + " " + W11Bib.authorsLine(it) + " " + (it.title || "") + " " + W11Bib.yearOf(it)).toLowerCase().includes(f)).sort((a, b) => W11Bib.sortKey(a).localeCompare(W11Bib.sortKey(b)));
    if (!items.length) return `<p class="muted">${esc(Object.keys(L).length ? IT("noResults", "No results") : IT("empty", "No references yet. Import a .bib or CSL JSON file."))}</p>`;
    return `<ul class="w11s-biblist">${items.slice(0, 500).map(it => { const ex = findLit(it.id); return `<li class="w11s-bibitem"><div class="w11s-bibref">${W11Bib.entry(it, st).html}</div><div class="w11s-pop-b"><span class="mono muted">@${esc(it.id)}</span><button type="button" class="btn sm" data-act="w11s-lit" data-v="${esc(it.id)}">${esc(ex ? IT("litNote", "Literature note") : IT("newLit", "New literature note"))}</button><button type="button" class="btn sm" data-act="w11s-bibdel" data-v="${esc(it.id)}"><span>${esc(IT("del", "Delete"))}</span></button></div></li>`; }).join("")}</ul>`;
  }
  const importHTML = () => `<div class="card w11s-imp"><b>${esc(IT("import", "Import BibTeX or CSL JSON"))}</b><p class="muted w11s-small">${esc(IT("importSub", "A .bib file, a Zotero Better BibTeX export or CSL JSON. References sync with your settings."))}</p><label class="btn sm primary">${esc(IT("pickFile", "Choose a file"))}<input type="file" accept=".bib,.bibtex,.json,application/json" hidden multiple data-act-change="w11s-bibfile"></label><details class="w11s-paste"><summary>${esc(IT("paste", "Or paste BibTeX or CSL JSON"))}</summary><textarea id="w11s-bibtext" class="ctl mono" rows="5" aria-label="${esc(IT("paste", "Or paste BibTeX or CSL JSON"))}"></textarea><button type="button" class="btn sm" data-act="w11s-bibpaste">${esc(IT("importBtn", "Import"))}</button></details></div>`;
  BODY["w11s-bib"] = () => {
    const n = Object.keys(lib()).length;
    return `<p class="muted">${esc(IT("howto", "Type [@ in a note to cite a reference; citations show as (Author Year) and the note lists its references."))}</p>${importHTML()}<div class="filters w11s-bibbar"><input id="w11s-bibq" class="ctl" type="search" value="${esc(S.ui.w11sBibQ || "")}" placeholder="${esc(IT("filterPh", "Filter references"))}" aria-label="${esc(IT("filterPh", "Filter references"))}"><span class="muted">${esc(IT("count", "{count, plural, one {# reference} other {# references}}", { count: n }))}</span><select class="ctl sm" data-act-change="w11s-style" aria-label="${esc(IT("style", "Citation style"))}"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option></select></div><div id="w11s-biblist">${bibListHTML()}</div>`;
  };
  document.addEventListener("input", e => { if (!e.target || e.target.id !== "w11s-bibq") return; S.ui.w11sBibQ = e.target.value; const b = $q("#w11s-biblist"); if (b) b.innerHTML = bibListHTML(); });
  ACT["w11s-bibfile"] = async el => { const fs = [...(el.files || [])]; el.value = ""; const r = { found: 0 }; for (const f of fs) { try { r.found += importText(await f.text()).found; } catch (x) { console.error(x); } } importToast(r); if (typeof renderBody === "function") renderBody(); };
  ACT["w11s-bibpaste"] = () => { const t = $q("#w11s-bibtext"); if (!t || !t.value.trim()) return; const r = importText(t.value); importToast(r); if (r.found && typeof renderBody === "function") renderBody(); };
  ACT["w11s-bibdel"] = (el, e, c) => {
    if (el && el.dataset.armed !== "1") { el.dataset.armed = "1"; el.classList.add("danger"); const s = el.querySelector("span"); if (s) s.textContent = IT("delConfirm", "Confirm delete"); return; }
    const cur = Object.assign({}, lib()); delete cur[c.v]; S.settings.w11sBib = cur; saveSettings(); if (typeof renderBody === "function") renderBody();
  };
  if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.push({ id: "w11s", title: () => IT("setTitle", "Citations"), html: () => `<label>${esc(IT("style", "Citation style"))}<select class="ctl" data-act-change="w11s-style"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option></select></label><p class="muted">${esc(IT("count", "{count, plural, one {# reference} other {# references}}", { count: Object.keys(lib()).length }))}</p><div class="row-btns"><button type="button" class="btn sm" data-act="nav" data-route="w11s-bib">${ic("w11sbook")}${esc(IT("open", "Open bibliography"))}</button></div>` });

  addStyle(`
  mark.w11s-hl{background:var(--accent-soft);color:inherit;border-radius:2px;padding:0 1px}
  .w11s-snip{font-size:12px;color:var(--muted);line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .w11s-hit{cursor:pointer;align-items:flex-start}.w11s-hic{display:inline-flex;margin:2px 8px 0 0;color:var(--muted)}
  .w11s-err{font-size:12px;color:var(--warn);margin:4px 0}.w11s-small{font-size:12px}
  .w11s-tools{display:inline-flex;gap:6px;flex-wrap:wrap}.search-sub .w11s-tools{margin-inline-start:6px}
  .w11s-psnip{font-size:11px;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11s-zchips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.w11s-zchip .i{width:12px;height:12px}
  .w11s-sbar{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin-bottom:10px}.w11s-qlbl{flex:1 1 240px;min-width:0}.w11s-qlbl input{width:100%}
  .w11s-manage .w11s-mrow{display:flex;gap:6px;align-items:center}.w11s-mrun{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;text-align:start}.w11s-mrun span{font-size:11px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11s-tw{overflow-x:auto;max-width:100%}.w11s-table{border-collapse:collapse;font-size:13px;width:100%}.w11s-table td,.w11s-table th{border-bottom:1px solid var(--line);padding:5px 6px;text-align:start;vertical-align:top}.w11s-table code{font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
  .w11s-cite{color:var(--accent);cursor:pointer;border-bottom:1px dotted var(--accent)}.w11s-cite-miss{color:var(--warn);border-bottom-color:var(--warn)}
  .w11s-pop{position:fixed;z-index:90;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:8px 10px;font-size:13px;max-height:60vh;overflow:auto}
  .w11s-pop-e+.w11s-pop-e{border-top:1px solid var(--line);margin-top:6px;padding-top:6px}.w11s-pop-b{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px}
  .w11s-ac{position:fixed;z-index:95;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:4px;max-height:280px;overflow:auto}
  .w11s-aci{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:start;background:none;border:0;border-radius:6px;padding:5px 8px;color:var(--fg);font:inherit;font-size:13px;cursor:pointer}.w11s-aci span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.w11s-aci .muted{font-size:11px}
  .w11s-aci.on,.w11s-aci:hover{background:var(--accent-soft)}
  .w11s-refs{margin-top:18px;border-top:1px solid var(--line);padding-top:10px}.w11s-refs-h{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}.w11s-refs h3{margin:0;font-size:15px}
  .w11s-reflist,.w11s-biblist{list-style:none;padding:0;margin:8px 0}.w11s-reflist li{padding-inline-start:1.6em;text-indent:-1.6em;margin:4px 0;font-size:13px;overflow-wrap:anywhere}
  .w11s-bibitem{border-bottom:1px solid var(--line);padding:8px 0}.w11s-bibref{font-size:13px;overflow-wrap:anywhere}.w11s-refbtns{display:flex;gap:6px;flex-wrap:wrap}
  .w11s-imp{margin:8px 0;display:flex;flex-direction:column;gap:6px;align-items:flex-start}.w11s-imp textarea{width:100%;max-width:100%}.w11s-paste{width:100%}.w11s-bibbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.w11s-bibbar input{flex:1 1 200px;min-width:0}
  `);
  return W;
})();
