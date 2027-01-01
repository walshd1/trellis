/* Search query language, pure: words, phrases, NOT / OR, fields, date ranges, /regex/ with a time budget, snippets (SearchQuery; Node tests). */
"use strict";
const SearchQuery = (() => {
  const lc = s => String(s == null ? "" : s).toLowerCase();
  const FIELDS = ["tag", "type", "title", "in", "created", "modified", "updated", "id"];
  /** More field terms, added by lazy code with their key pushed to FIELDS: key → value → test of a search document (js/notes/search-scope.js: under:, line:, section:). */
  const MORE = {};
  // Task-only terms: evaluated by js/core/parse.js (tasks) and false for notes and pages.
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
  const NESTED = new RegExp(`\\((?:[^()\\\\*+{]|\\\\.|\\{(?!\\d+,\\d*\\}))*${QUANT}${GROUP_BODY}\\)${QUANT}`); // split at the first quantifier / "|"
  const ALT_Q = new RegExp(`\\(((?:[^()\\\\|]|\\\\.)*\\|${GROUP_BODY})\\)${QUANT}`);
  /** Alternatives that are plain literals starting with different characters cannot backtrack into each other. */
  const safeAlt = body => { const alts = body.replace(/^\?:/, "").split("|"); if (alts.some(a => !a || /[\\[\].*+?{}()^$]/.test(a))) return false; const f = alts.map(a => a[0].toLowerCase()); return new Set(f).size === f.length; };
  /** How many repeats with no end, or one past nine, a pattern has: each can multiply the time by the length of the text. */
  const repeatsOf = src => (src.replace(/\\./g, "").match(/[*+]|\{\d+,(?:\d{2,})?\}/g) || []).length;
  /* How far a match may reach by the number of repeats, so that no single start takes more than about a tenth of a second. */
  const REACH = [Infinity, 60000, 10000, 700, 190];
  /** re → find(text, from, late): the first match at or after from as [start, end], or null. A pattern with repeats is tried one start
   * at a time and given up (null) as soon as late() says that the time is over: one long line must not freeze the page. */
  function finder(re) {
    const n = repeatsOf(re.source), reach = REACH[Math.min(n, 4)], flags = re.flags.replace(/[gy]/g, "");
    if (!n) { const g = new RegExp(re.source, flags + "g"); return (text, from) => { g.lastIndex = from; const m = g.exec(text); return m && [m.index, m.index + m[0].length]; }; }
    const at = new RegExp(re.source, flags + "y");
    return (text, from, late) => {
      for (let i = from; i <= text.length; i++) {
        if (late()) return null;
        const cut = i + reach < text.length, part = cut ? text.slice(0, i + reach) : text;
        at.lastIndex = i; const m = at.exec(part);
        if (m && !(cut && i + m[0].length === part.length)) return [i, i + m[0].length]; // (at the cut, "$" would be wrong)
      }
      return null;
    };
  }
  /** A user /regex/ compiled only when it looks safe to run: at most 200 characters, no back-references, no nested or alternated quantifiers that can backtrack, at most four open repeats; always case-insensitive. @returns {{re: RegExp}|{error: object}} */
  function safeRegex(src, flags) {
    src = String(src || "");
    if (!src) return { error: err("regex", "empty") };
    if (src.length > 200) return { error: err("unsafe") };
    if (/\\[1-9]|\\k</.test(src)) return { error: err("unsafe") };
    if (NESTED.test(src)) return { error: err("unsafe") };
    const am = ALT_Q.exec(src); if (am && !safeAlt(am[1])) return { error: err("unsafe") };
    if (repeatsOf(src) > 4) return { error: err("unsafe") };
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
  /** The date n days, weeks, months or years before today (start of day). @param {Date} now @param {number} n @param {"d"|"w"|"m"|"y"} u */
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
    const k = /^.*$/.test(v) ? v.lastIndexOf("..") : -1; // = /^(.*)\.\.(.*)$/, no backtracking
    if (k >= 0 && (m = [v, v.slice(0, k), v.slice(k + 2)])) {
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
    if (w.length > 1 && w[0] === "#") return { k: "tag", v: lc(w.slice(1)).replace(/(?<!\/)\/+$/, "") };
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
  /** A field term (tag:, type:, title:, in:, created: / modified: / updated:, id:, or a task-only key) as a query node, or an error. @param {string} key @param {string} val @param {boolean} quoted */
  function field(key, val, quoted) {
    if (key === "tag") return { k: "tag", v: lc(val).replace(/^#/, "").replace(/(?<!\/)\/+$/, "") };
    if (key === "type") return { k: "type", v: lc(val) };
    if (key === "title") { if (!quoted && val[0] === "/") { const r = readRegex(val + " ", 0); if (r && r.end === val.length) return { k: "titleRe", src: r.src, flags: r.flags }; } return { k: "title", v: lc(val) }; }
    if (key === "in") { const v = lc(val); const sc = { notes: "notes", note: "notes", docs: "notes", pages: "pages", page: "pages", zk: "zk", slipbox: "zk", box: "zk", zettel: "zk", tasks: "tasks", task: "tasks" }[v]; return sc ? { k: "in", v: sc } : { k: "bad", e: err("scope", val) }; }
    if (key === "created" || key === "modified" || key === "updated") return { k: "date", f: key === "created" ? "created" : "modified", v: val, key };
    if (key === "id") return { k: "id", v: lc(val) };
    if (MORE[key]) return { k: "more", key, v: val };
    return { k: "word", v: lc(key + ":" + val) };
  }
  /** Split a query into tokens: words, "phrases", /regexes/, field:value pairs, parentheses, - and OR. */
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
  /** Parse a query into a tree (AND by default, OR, NOT via -, parentheses) with its scope, highlights and errors. @param {string} q */
  function parse(q) {
    const toks = tokenize(q); let i = 0; const errors = [];
    const has = { paren: toks.some(t => t.t === "(") };
    if (toks.filter(t => t.t === "(" || t.t === "-").length > 500) return { ast: { k: "bad", e: err("paren") }, errors, has }; // each may be one level of calls deeper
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
  /** What an excluded word or phrase is matched against: the raw Markdown (d.raw) where the doc has it, so a link that shows
   *  another note's title does not exclude the note that only links (FULL-ZETTELKASTEN bug 2: "zebra -stripes"). */
  const hayN = d => (d.raw == null ? hay(d) : d._hn || (d._hn = lc([d.title, d.id, d.raw, (d.tags || []).map(t => "#" + t).join(" "), d.extra].filter(Boolean).join(" \n "))));
  /** q → {ast, errors, test(doc), hl, scope, needsAdvanced, begin(), timedOut}. doc = {kind: "note"|"page"|"task", title, text, id,
   *  tags[], type, created, modified (epoch ms), extra}. o: {now: Date, ext(raw, doc) → bool, budget ms (250), clock()}. */
  function compile(q, o = {}) {
    const P = parse(q); const errors = P.errors.slice(); const now = o.now || new Date(); const clock = o.clock || (() => Date.now());
    const st = { deadline: Infinity, timedOut: false, budget: o.budget == null ? 250 : o.budget };
    const hl = []; let adv = P.has.paren;
    const late = () => (clock() > st.deadline ? (st.timedOut = true) : false);
    const runRe = (find, s) => !late() && !!find(s.length > 60000 ? s.slice(0, 60000) : s, 0, late);
    const build = (n, neg) => {
      switch (n.k) {
        case "and": { const fs = n.c.map(x => build(x, neg)); return d => fs.every(f => f(d)); }
        case "or": { const fs = n.c.map(x => build(x, neg)); return d => fs.some(f => f(d)); }
        case "not": { const f = build(n.c, !neg); return d => !f(d); }
        case "word": if (!neg) hl.push({ k: "word", v: n.v }); return neg ? d => hayN(d).includes(n.v) : d => hay(d).includes(n.v);
        case "phrase": { const v = lc(n.v).replace(/\s+/g, " ").trim(); if (!v) return () => true; if (!neg) hl.push({ k: "word", v }); return neg ? d => hayN(d).replace(/\s+/g, " ").includes(v) : d => hayP(d).includes(v); }
        case "regex": case "titleRe": {
          adv = true; const r = safeRegex(n.src, n.flags); if (r.error) { errors.push(r.error); return () => false; }
          const find = finder(r.re); if (!neg) hl.push({ k: "re", find });
          return n.k === "regex" ? d => runRe(find, (d.title || "") + "\n" + (d.text || "")) : d => runRe(find, d.title || "");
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
        case "more": adv = true; return MORE[n.key](n.v);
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
  /** HTML-escaped text (null → ""); also used by js/notes/citations-core.js and csl.js. */
  // dup-ok: Node-required pure module; its twin in lib/doc-render.js is vendored to the server
  const escH = s => String(s == null ? "" : s).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
  /** The [start, end] ranges of text to highlight for the query's highlight terms (words, phrases, regexes), merged and capped. @param {string} s @param {object[]} hl */
  function ranges(s, hl) {
    const low = lc(s.replace(/İ/g, "i")); const out = []; // İ in lower case is two characters: every later mark was one off
    hl.forEach(h => {
      if (h.k === "word") { if (!h.v) return; let i = 0, n = 0; while ((i = low.indexOf(h.v, i)) >= 0 && n++ < 60) { out.push([i, i + h.v.length]); i += h.v.length; } }
      else if (h.k === "re") {
        const t = s.slice(0, 60000), end = Date.now() + 100, late = () => Date.now() > end; let n = 0, r = h.find(t, 0, late);
        while (r && n++ < 60) { if (r[1] > r[0]) out.push(r); r = h.find(t, Math.max(r[1], r[0] + 1), late); }
      }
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
  return { tokenize, parse, compile, scopeOf, dateRange, safeRegex, snippet, mark, ranges, escH, MSG, FIELDS, TASK_KEYS, more: MORE };
})();
if (typeof module !== "undefined") module.exports = { SearchQuery };
