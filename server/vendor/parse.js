/* Vendored from the Trellis app (js/core/parse.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Quick-add parser and filter compiler, part 3 of 3, the filter query compiler (Filter) and the Node entry point of
 * both: js/core/parse-dates.js (ParseCore: the date grammar and the helpers both parts use), js/core/parse-quickadd.js
 * (QuickAdd) and this file were one closure until clean code audit CORE-04 step 4. The choices below cover all three.
 *
 * Clean-room implementation written from the public user documentation of
 * Mindwtr and Vikunja (behaviour only) plus Todoist conventions. No source code
 * from those projects was consulted or copied.
 *
 * Globals: Filter (QuickAdd and ParseCore come from the two files before it). Node: module.exports = { QuickAdd, Filter },
 * with the other two files required from this file's folder.
 *
 * Documented choices for ambiguous input:
 *  - "tonight" = today 20:00.
 *  - "later this week" = today + 2 days, capped at the coming Friday (today if it is Friday).
 *  - "this weekend" = the coming Saturday (today when today is Saturday).
 *  - "next week" = the next weekStart day strictly after today.
 *  - Bare weekday names ("friday", "tue") mean the next such day strictly after today.
 *    mon/wed/sat/sun abbreviations only count after "on", "by", "due", "next" or "this"; in the Todoist style they
 *    also count at the end of the text or before a time ("Dentist wed at 3pm"), not before another word ("sun cream").
 *  - "Feb 17", "17 Feb", "26.06." without a year roll over to next year when already past;
 *    "17th" means that day of this month, or of the next month that has it when past.
 *  - A time without a date means today if still ahead of "now", else tomorrow.
 *  - Mindwtr /note: takes everything after "/note:" up to the next " /word" token or end of input.
 *  - Mindwtr reminder tokens that cannot be applied are put back at the end of the title.
 *  - Filter (mindwtr dialect): relative values like 7d count forward for due/start/review and
 *    backward ("in the last N days") for created/updated. Day-valued bounds compare against whole
 *    days: due:<=D means "before the end of day D", due:>D means "from the day after D".
 *  - Filter (trellis dialect): p1 matches priority >= 4, p2 = 3, p3 = 2, p4 <= 1.
 *  - Filter (vikunja dialect): `like` follows SQL semantics (anchored, % is the wildcard),
 *    && binds tighter than ||, priority 0 counts as "not set" for includeNulls.
 *  - Tokens shared by every quick-add mode: /section:Name (or /section:"Two words"), /planned:<date>,
 *    /template:Name, and the Todoist deadline {date}. When a deadline is given, an ordinary date in the
 *    same text becomes the planned date ("I plan to do it on"; it does not hide the task) and the
 *    deadline becomes the due date. Trellis mode also takes ^<date> for the planned date.
 *  - Todoist mode: "/Section" right after "#Project" picks that project's section (other "/words" stay
 *    literal); "every!" repeats from completion; "for 45 min" sets the estimate.
 *  - Repeat modifiers (trellis, todoist, vikunja): "starting <date>" sets the first occurrence,
 *    "until|ending <date>" and "for N times|days|weeks|months" set the end. They only apply when the
 *    text also has a repeat phrase.
 *  - Vikunja mode: repeats default to strategy "exact" (Vikunja adds the interval to the current dates);
 *    "from completion" still gives "fluid".
 *  - Super Productivity mode: "!<date>" is a deadline (see above); a repeat whose start time already
 *    passed today starts a period later; "@2monday" counts today as the 1st Monday until noon;
 *    "@tomorrow @14:00" merges the time into the date.
 *  - opts.lang ("es", "de", "fr", "pt", "ar", "it", "nl", "pl", "ru", "tr", "fa", "ja", "zh", "zh-Hant", "ko", "hi", "vi", "uk",
 *    "cs", "sv", "da", "hu"; also opts.locale or
 *    settings.lang) adds that language's date words (hoy, morgen, demain, amanhã, غدا, domani, jutro, завтра, yarın,
 *    فردا, 明日/明天, 내일, weekday names, "in N days" / "3日後"…) to the English ones (LOC_WORDS).
 *  - Filter.search: Vikunja scoped prefixes (*label, +project, !3) apply when the quick-add mode is
 *    vikunja, or always when a query starts with * or !1-!5 (in other modes +word keeps its Trellis
 *    meaning, a tag).
 * Loading: a classic script tag in index.html after js/core/parse-quickadd.js, before core.js (all three are also vendored
 * by the server for its CLI and API, server/scripts/vendor.js).
 * No ACT handlers, hooks or settings of its own; the app passes its settings in opts / ctx.
 * Tests: test/parse.test.js, test/parse-golden.test.js, test/startup-split.test.js, test/taskwarrior.test.js, test/taskwarrior-r2.test.js, test/taskwarrior-r3.test.js,
 * test/calendar-display-dates.test.js, test/i18n-extra.test.js, test/todo-tt.smoke.js, test/search-citations.smoke.js. */
const Filter = (() => {
  "use strict";
  const node = typeof module !== "undefined";
  const {
    ENERGY, STATUS_TOK, TW_VT, addD, addM, escRe, hm, lc, makeCtx, norm, parseDatePhrase, resolveTimeOnly, sod,
    startOfWeek, suggest, toDate, twValue, wildcard, ymd
  } = node ? require("./parse-dates.js") : ParseCore;

  /* ================= Filter ================= */
  const isDone = t => t.status === "done" || t.status === "archived";
  const hier = (list, v) => (list || []).some(x => { x = lc(x); return x === v || x.startsWith(v + "/"); });
  // Word searches read the title, the notes and the comment texts (Taskwarrior: descriptions and annotations; gap #8).
  const textOf = t => lc((t.title || "") + " " + (t.notes || "") + ((t.comments || []).length ? " " + t.comments.map(c => (c && c.text) || "").join(" ") : ""));

  /** Round 11 (Taskwarrior bug 5): the ids of the project a dotted path names ("home.garden" = Garden under Home), as
   * Taskwarrior and the CLI read it: the first name from the top level (else any level), each next name a child of the
   * one before. Empty when nothing matches. */
  function projectPath(F, path) {
    const segs = path.split(".").map(x => x.trim()).filter(Boolean); if (segs.length < 2) return [];
    const ids = Object.keys(F.projects), named = (id, n) => { const p = F.projects[id]; return !!p && (lc(p.name) === n || norm(p.name) === norm(n)); };
    let cur = ids.filter(id => named(id, segs[0]) && !(F.projects[id].parentId && F.projects[F.projects[id].parentId]));
    if (!cur.length) cur = ids.filter(id => named(id, segs[0]));
    for (const n of segs.slice(1)) cur = ids.filter(id => named(id, n) && cur.includes(F.projects[id].parentId));
    return cur;
  }
  /** The filter context from ctx: now, today, projects, areas, sections, week start, mode, includeNulls,
   * planned-overdue, task lookups for Taskwarrior terms and the Plane context. */
  function fctx(ctx) {
    ctx = ctx || {};
    const now = ctx.now instanceof Date ? ctx.now : new Date();
    return { tasksCtx: ctx.tasks ? { byId: ctx.tasks, activeId: ctx.activeId || null, activeIds: ctx.activeIds || null, shortIds: ctx.shortIds || null } : null, now, today: sod(now), T: ymd(now), projects: ctx.projects || {}, areas: ctx.areas || {}, sections: ctx.sections || {}, includeNulls: !!ctx.includeNulls, ws: ctx.weekStart == null ? 1 : ctx.weekStart, mode: ctx.mode || "trellis", vs: ctx.vs || null, plannedOverdue: ctx.plannedOverdue == null ? ctx.mode === "todoist" : !!ctx.plannedOverdue,
      plane: ctx.plane || (planeContext ? planeContext() : null) || {} };
  }
  /* Plane fields (state, stateGroup, cycle, module, estimate, type, assignees = me): the app installs a context provider with
     Filter.setContext(fn → {stateOf(t) → {name, group} | null, cycles: [{id, name, status}], modules: [{id, name}], types: [{id, name}],
     typeOf(t) → id | null, me}); a ctx.plane passed to compile() wins (tests). */
  let planeContext = null;
  // Project ids matching a name or id, plus all their descendants.
  function projectIds(F, v) {
    const val = lc(v).trim(), ids = new Set();
    Object.keys(F.projects).forEach(id => { const p = F.projects[id]; if (lc(id) === val || lc(p.name) === val || norm(p.name) === norm(val)) ids.add(id); });
    if (!ids.size && val.includes(".")) projectPath(F, val).forEach(id => ids.add(id));
    let grew = true;
    while (grew) { grew = false; Object.keys(F.projects).forEach(id => { const p = F.projects[id]; if (!ids.has(id) && p.parentId && ids.has(p.parentId)) { ids.add(id); grew = true; } }); }
    return ids;
  }

  const VK_FIELDS = ["done", "priority", "percentDone", "dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders", "labels", "project", "assignees", "title", "description", "state", "stateGroup", "cycle", "module", "estimate", "type"];
  const VK_ALIAS = {};
  VK_FIELDS.forEach(f => { VK_ALIAS[f.toLowerCase()] = f; VK_ALIAS[f.replace(/[A-Z]/g, c => "_" + c.toLowerCase())] = f; });
  Object.assign(VK_ALIAS, { assignee: "assignees", modules: "module", label: "labels", points: "estimate", due: "dueDate", start: "startDate", state_group: "stateGroup", group: "stateGroup" });
  const STATE_GROUPS = ["backlog", "unstarted", "started", "completed", "cancelled"];
  const MW_KEYS = ["status", "context", "tag", "assigned", "person", "project", "area", "location", "where", "id", "due", "planned", "start", "created", "updated", "review"];

  // Todoist phrases ("due before: …", "date: …", "assigned to: …") would otherwise look like Mindwtr key:value terms.
  const TODOIST_PHRASE = /(?:^|[\s(!&|,])(?:(?:date|due|deadline|created)\s+(?:before|after)\s*:|date\s*:|assigned\s+(?:to|by)\s*:)[^&|()!,]*/gi;
  const TODOIST_WORD = /^(?:p[1-4]|search|energy|planned)$/i;
  /** Pick a query's filter dialect: "vikunja" for && / ||, field comparisons or any other word = value (so an unknown
   * field is reported), "mindwtr" for key: terms, %person, OR or -negation, Taskwarrior terms joined by spaces count as
   * mindwtr too; else "trellis". */
  function dialect(q) {
    q = String(q || "");
    if (/&&|\|\|/.test(q)) return "vikunja";
    q = q.replace(TODOIST_PHRASE, " ");
    const fields = Object.keys(VK_ALIAS).join("|");
    if (new RegExp(`(?:^|[\\s(])(?:${fields})\\s*(?:!=|>=|<=|=|>|<|(?<=\\s)(?:like|in|not\\s+in)\\s)`, "i").test(q)) return "vikunja";
    // near-miss field names still pick the dialect so validate() can say "Did you mean …?"
    const cmp = /(?:^|[\s(])([a-zA-Z_]+)\s*(?:!=|>=|<=|=|>|<)/g; let m;
    while ((m = cmp.exec(q))) if (!/^time$/i.test(m[1]) && suggest(m[1], VK_FIELDS)) return "vikunja";
    // any other "word = value" names a field the app doesn't have: the Vikunja parser reports "Unknown field" instead of a silent text search
    cmp.lastIndex = 0;
    while ((m = cmp.exec(q))) if (!/^time$/i.test(m[1]) && !TODOIST_WORD.test(m[1])) return "vikunja";
    const kv = /(?:^|\s)-?([a-zA-Z]+):/g;
    while ((m = kv.exec(q))) if (!/^(energy|search)$/i.test(m[1]) && suggest(m[1].toLowerCase(), MW_KEYS)) return "mindwtr";
    if (new RegExp(`(?:^|\\s)-?(?:${MW_KEYS.join("|")}):`, "i").test(q) || /(?:^|\s)-?%\S/.test(q) || /\sOR\s/.test(q) || /(?:^|\s)-[@#\w"]/.test(q)) return "mindwtr";
    // round 2: Taskwarrior terms (attr:value, attr.mod:value, +VIRTUAL) joined by spaces mean AND, as in the Mindwtr dialect
    // ("+work priority:H", a context's filter); queries with the trellis operators & | ! ( ) keep that dialect
    if (/\s/.test(q.trim()) && !/[&|!()]/.test(q.replace(/"[^"]*"?/g, "")) && (new RegExp(`(?:^|\\s)(?:${Object.keys(TW_ATTR).join("|")})(?:\\.[a-z]+)?:`, "i").test(q) || /(?:^|\s)\+[A-Z]{2,}(?=\s|$)/.test(q))) return "mindwtr";
    return "trellis";
  }

  /* ---- vikunja date math ---- */
  function dateMath(v, F) {
    const s = String(v).trim();
    let base, rest;
    if (/^now/.test(s)) { base = new Date(F.now.getTime()); rest = s.slice(3); }
    else {
      const i = s.indexOf("||");
      if (i >= 0) { base = toDate(s.slice(0, i)); rest = s.slice(i + 2); }
      else { base = toDate(s); rest = ""; }
    }
    if (!base) { const tw = twValue(s, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true })); return tw ? toDate(tw) : null; }
    const re = /([+-])(\d+)([smhdwMy])|\/([smhdwMy])/y;
    let m, pos = 0, d = new Date(base.getTime());
    while (pos < rest.length) {
      re.lastIndex = pos; m = re.exec(rest);
      if (!m) return null;
      pos = re.lastIndex;
      if (m[1]) {
        const n = (m[1] === "-" ? -1 : 1) * +m[2], u = m[3];
        if (u === "s") d = new Date(d.getTime() + n * 1000);
        else if (u === "m") d = new Date(d.getTime() + n * 60000);
        else if (u === "h") d = new Date(d.getTime() + n * 3600000);
        else if (u === "d") d = addD(d, n);
        else if (u === "w") d = addD(d, 7 * n);
        else if (u === "M") d = addM(d, n);
        else d = addM(d, 12 * n);
      } else {
        const u = m[4];
        if (u === "s") d.setMilliseconds(0);
        else if (u === "m") d.setSeconds(0, 0);
        else if (u === "h") d.setMinutes(0, 0, 0);
        else if (u === "d") d = sod(d);
        else if (u === "w") d = startOfWeek(d, F.ws);
        else if (u === "M") d = new Date(d.getFullYear(), d.getMonth(), 1);
        else d = new Date(d.getFullYear(), 0, 1);
      }
    }
    return d;
  }

  /* ---- vikunja parser ---- */
  function vkTokenize(q) {
    const toks = []; let i = 0;
    while (i < q.length) {
      const c = q[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === "(" || c === ")" || c === ",") { toks.push({ t: c }); i++; continue; }
      if (q.startsWith("&&", i)) { toks.push({ t: "&&" }); i += 2; continue; }
      if (q.startsWith("||", i)) { toks.push({ t: "||" }); i += 2; continue; }
      const op = ["!==", "==", "!=", ">=", "<=", "=", ">", "<"].find(o => q.startsWith(o, i)); // == / !== exact (round 2)
      if (op) { toks.push({ t: "op", v: op }); i += op.length; continue; }
      if (c === '"' || c === "'") {
        const j = q.indexOf(c, i + 1);
        if (j < 0) { toks.push({ t: "str", v: q.slice(i + 1), unterminated: true }); break; }
        toks.push({ t: "str", v: q.slice(i + 1, j) }); i = j + 1; continue;
      }
      let w = "";
      while (i < q.length && !/[\s(),&|=!<>"']/.test(q[i])) {
        w += q[i]; i++;
        if (q.startsWith("||", i) && /^\d{4}-\d{2}-\d{2}(?:T[\d:]+)?$/.test(w) && q[i + 2] && !/\s/.test(q[i + 2])) { w += "||"; i += 2; }
      }
      if (!w) { toks.push({ t: "bad", v: q[i] }); i++; continue; }
      toks.push({ t: "word", v: w });
    }
    return toks;
  }

  /** Compile a Vikunja-dialect query (fields, comparisons, like, in, && / || / xor and their words, parentheses, plus
   * Taskwarrior / Mindwtr terms) to {fn, errors, wantsDone}; a syntax error gives fn null with the message first. */
  function compileVikunja(q, F) {
    const errors = [];
    const toks = vkTokenize(q);
    let i = 0;
    const peek = () => toks[i];
    const fail = msg => { throw new Error(msg); };
    const isXor = tk => !!tk && tk.t === "word" && /^xor$/i.test(tk.v);
    // round 3 (bug 3): and / or in any case are operators (like xor), and two conditions side by side mean AND
    const isW = (tk, re) => !!tk && tk.t === "word" && re.test(tk.v);
    const isOr = tk => !!tk && (tk.t === "||" || isW(tk, /^(or|xor)$/i));
    const isAnd = tk => !!tk && (tk.t === "&&" || isW(tk, /^and$/i));
    const isTermTok = k => { const tk = toks[k]; return !!tk && tk.t === "word" && isTermWord(tk.v) && !(toks[k + 1] && toks[k + 1].t === "op"); };
    /* a condition starts at token k: "(", "!", not, a Taskwarrior / Mindwtr term, or a field followed by an operator */
    // red team R12 (info): a run of "not" is skipped in a loop (a long "not not …" chain overflowed the stack) and the
    // answer is remembered per token (readValue asks at every word: quadratic before)
    const condMemo = new Map();
    const condAt = k0 => {
      if (condMemo.has(k0)) return condMemo.get(k0);
      const run = []; let k = k0; while (toks[k] && toks[k].t === "word" && /^not$/i.test(toks[k].v) && !condMemo.has(k)) run.push(k++);
      if (condMemo.has(k)) { const r = condMemo.get(k); run.forEach(x => condMemo.set(x, r)); return r; }
      const tk = toks[k], nx = toks[k + 1]; let r;
      if (!tk) r = false; else if (tk.t === "(" || (tk.t === "bad" && tk.v === "!")) r = true; else if (tk.t !== "word") r = false;
      else if (isTermTok(k)) r = true;
      else { const known = !!(VK_ALIAS[tk.v.toLowerCase()] || VK_ALIAS[tk.v]); r = known && !!nx && (nx.t === "op" || (nx.t === "word" && /^(like|in|not)$/i.test(nx.v))); }
      run.forEach(x => condMemo.set(x, r)); condMemo.set(k, r); return r;
    };
    const MAX_NEST = 100; let depth = 0; // ( … ) groups nest at most this deep: a clear error, not a stack overflow
    const parseOr = () => { let n = parseAnd(); while (isOr(peek())) { const x = isXor(peek()); i++; const l = n, r = parseAnd(); n = x ? t => l(t) !== r(t) : t => l(t) || r(t); } return n; };
    const parseAnd = () => { let n = parseUnary(); while (peek() && (isAnd(peek()) || (!isOr(peek()) && condAt(i)))) { if (isAnd(peek())) i++; const l = n, r = parseUnary(); n = t => l(t) && r(t); } return n; };
    const parseUnary = () => {
      const tk = peek();
      if (!tk) fail("The filter ends too early — expected a condition.");
      if (tk.t === "(") {
        if (++depth > MAX_NEST) fail(`The filter nests groups more than ${MAX_NEST} levels deep.`);
        i++; const e = parseOr(); if (!peek() || peek().t !== ")") fail("Missing closing parenthesis."); i++; depth--; return e;
      }
      // round 2: ! and NOT negate the next condition or (group), as in Taskwarrior's ! ( … ) and "NOT project = X"; a run of
      // them is read in a loop and folds to one negation or none (R12: "not not …" recursed once per word)
      const neg = k => { const x = toks[k]; return !!x && ((x.t === "bad" && x.v === "!") || (x.t === "word" && /^not$/i.test(x.v) && !(toks[k + 1] && toks[k + 1].t === "word" && /^in$/i.test(toks[k + 1].v)))); };
      if (neg(i)) { let n = 0; while (neg(i)) { i++; n++; } const f = parseUnary(); return n % 2 ? t => !f(t) : f; }
      return parseCmp();
    };
    const readValue = () => { // consecutive words/strings until && || ) , end, or (round 3) the start of the next condition
      const parts = [];
      while (peek() && (peek().t === "word" || peek().t === "str") && !(parts.length && (isXor(peek()) || condAt(i) || ((isW(peek(), /^(and|or)$/i)) && condAt(i + 1))))) {
        if (peek().unterminated) errors.push("Missing closing quote.");
        parts.push(peek().v); i++;
      }
      return parts.length ? parts.join(" ") : null;
    };
    const parseCmp = () => {
      const ft = peek();
      if (ft.t === "word" && isTermTok(i)) { // round 3: #tag, +tag, @context, attr:value, attr.mod:value next to field conditions
        i++; let w = ft.v; if (/:$/.test(w) && peek() && peek().t === "str") { w += '"' + peek().v + '"'; i++; }
        const sub = compileMindwtr(w, F); sub.errors.forEach(e => errors.push(e)); const f = sub.fn || (() => false); return f;
      }
      if (ft.t !== "word") fail(`Expected a field name but found '${ft.v || ft.t}'.`);
      i++;
      const field = VK_ALIAS[ft.v.toLowerCase()] || VK_ALIAS[ft.v];
      if (!field) { const s = suggest(ft.v, VK_FIELDS); fail(`Unknown field '${ft.v}'.${s ? ` Did you mean ${s}?` : ` Known fields: ${VK_FIELDS.join(", ")}.`}`); }
      let op; const ot = peek();
      if (!ot) fail(`Missing operator after '${ft.v}'.`);
      if (ot.t === "op") { op = ot.v; i++; }
      else if (ot.t === "word" && /^like$/i.test(ot.v)) { op = "like"; i++; }
      else if (ot.t === "word" && /^in$/i.test(ot.v)) { op = "in"; i++; }
      else if (ot.t === "word" && /^not$/i.test(ot.v) && toks[i + 1] && toks[i + 1].t === "word" && /^in$/i.test(toks[i + 1].v)) { op = "not in"; i += 2; }
      else fail(`Unknown operator '${ot.v || ot.t}' after '${ft.v}'. Use =, ==, !=, !==, >, >=, <, <=, like, in or not in.`);
      let values;
      if (op === "in" || op === "not in") {
        values = []; let v = readValue();
        if (v == null) fail(`Missing value after '${ft.v} ${op}'.`);
        values.push(v);
        while (peek() && peek().t === ",") { i++; v = readValue(); if (v == null) fail("Missing value after ','."); values.push(v); }
      } else {
        const v = readValue();
        if (v == null) fail(`Missing value after '${ft.v} ${op}'.`);
        values = [v];
      }
      return makeCmp(field, op, values);
    };
    const likeRe = v => wildcard(v, "%", "_"); // SQL LIKE: % any run, _ one character (no RegExp from user text)
    const cmpNum = (a, op, b) => op === "=" ? a === b : op === "!=" ? a !== b : op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b;
    const makeCmp = (field, op, values) => {
      const nulls = F.includeNulls;
      // round 2, Taskwarrior's two equalities: = is the approximate match (case-insensitive; a project takes its
      // sub-projects; round 3: title / description start with the value, dates match the same day), == is exact
      // (case-sensitive text and labels, the project itself only, the exact time); !== negates ==
      const exact = op === "==" || op === "!==";
      if (exact) op = op === "==" ? "=" : "!=";
      if (field === "done") {
        if (!["=", "!="].includes(op)) fail("'done' only supports = and !=.");
        const v = lc(values[0]);
        if (!["true", "false", "1", "0"].includes(v)) fail(`'done' must be true or false, not '${values[0]}'.`);
        const want = v === "true" || v === "1";
        return t => (isDone(t) === want) === (op === "=");
      }
      if (field === "priority" || field === "percentDone") {
        const nums = values.map(Number);
        if (nums.some(isNaN)) fail(`'${field}' needs a number.`);
        if (op === "like") fail(`'like' can't be used with ${field}.`);
        return t => {
          const raw = field === "priority" ? t.priority : t.percent;
          if ((raw == null || (field === "priority" && raw === 0)) && nulls) return true;
          const a = raw || 0;
          if (op === "in") return nums.includes(a);
          if (op === "not in") return !nums.includes(a);
          return cmpNum(a, op, nums[0]);
        };
      }
      if (["dueDate", "plannedDate", "startDate", "endDate", "doneAt", "created", "updated", "reminders"].includes(field)) {
        if (op === "like") fail(`'like' can't be used with dates.`);
        const ds = values.map(v => dateMath(v, F));
        const bad = values.find((v, k) => !ds[k]);
        if (bad != null) fail(`Couldn't read the date '${bad}'. Try now, now+7d, now/d or 2024-03-11.`);
        const key = { dueDate: "due", plannedDate: "planned", startDate: "start", endDate: "end", doneAt: "completedAt", created: "createdAt", updated: "updatedAt" }[field];
        const vals = t => {
          if (field !== "reminders") { const d = toDate(t[key]); return d ? [d] : []; }
          return (t.reminders || []).map(rm => {
            if (rm.type === "abs") return toDate(rm.at);
            const a = t[rm.anchor]; if (!a || String(a).length <= 10) return null;
            return new Date(toDate(a).getTime() + (rm.offsetMin || 0) * 60000);
          }).filter(Boolean);
        };
        return t => {
          const vs = vals(t);
          if (!vs.length) return nulls;
          return vs.some(d => {
            const a = d.getTime();
            if (op === "in") return ds.some(x => x.getTime() === a);
            if (op === "not in") return !ds.some(x => x.getTime() === a);
            // round-3 row 47 (task(1)): = and != on dates compare the day (hour and minutes ignored); == / !== are exact
            if (!exact && (op === "=" || op === "!=")) return (ymd(d) === ymd(ds[0])) === (op === "=");
            return cmpNum(a, op, ds[0].getTime());
          });
        };
      }
      if (field === "estimate") { // estimate points (or category values) of the project's estimate system
        const nums = values.map(v => (lc(v).trim() === "none" || lc(v).trim() === "empty" ? null : isFinite(+v) ? +v : lc(v).trim()));
        if (op === "like") fail("'like' can't be used with estimate.");
        if (["<", "<=", ">", ">="].includes(op) && typeof nums[0] !== "number") fail(`'estimate ${op}' needs a number.`);
        return t => {
          const raw = t.points == null || t.points === "" ? null : isFinite(+t.points) ? +t.points : lc(t.points);
          if (raw == null) return nulls || (op === "=" || op === "in" ? nums.includes(null) : op === "!=" || op === "not in" ? !nums.includes(null) : false);
          if (op === "in") return nums.includes(raw); if (op === "not in") return !nums.includes(raw);
          if (typeof raw !== "number" || typeof nums[0] !== "number") return op === "=" ? raw === nums[0] : op === "!=" ? raw !== nums[0] : false;
          return cmpNum(raw, op, nums[0]);
        };
      }
      if (["<", "<=", ">", ">="].includes(op)) fail(`'${op}' can't be used with ${field}.`);
      const PL = F.plane || {};
      const pos = op === "=" || op === "in" || op === "like";
      const setCmp = (get, vs) => t => { const have = get(t); if (!have.length) return nulls || (pos ? vs.includes("") : !vs.includes("")); const hit = op === "like" ? have.some(h => vs.some(v => likeRe(v).test(h))) : have.some(h => vs.includes(h)); return pos ? hit : !hit; };
      const none = v => ["none", "empty", "null", ""].includes(v);
      if (field === "state" || field === "stateGroup") {
        const vs = values.map(v => lc(v).trim()).map(v => (none(v) ? "" : v));
        if (field === "stateGroup") { const bad = vs.find(v => v && !STATE_GROUPS.includes(v)); if (bad) fail(`Unknown state group '${bad}'. Use ${STATE_GROUPS.join(", ")}.`); }
        else if (PL.stateNames) { const known = new Set(PL.stateNames.map(lc)); const bad = values.find((v, k) => vs[k] && op !== "like" && !known.has(vs[k])); if (bad != null) errors.push(`Unknown state '${bad}'.`); }
        const of = t => { const s = PL.stateOf ? PL.stateOf(t) : null; return s ? [lc(field === "state" ? s.name : s.group)] : []; };
        return setCmp(of, vs);
      }
      if (field === "cycle" || field === "module" || field === "type") {
        const list = (field === "cycle" ? PL.cycles : field === "module" ? PL.modules : PL.types) || [];
        const vs = values.map(v => lc(v).trim()).map(v => (none(v) ? "" : v));
        const ids = vs.map(v => { if (!v) return [""]; if (op === "like") return list.filter(x => likeRe(v).test(lc(x.name))).map(x => x.id); const m = list.filter(x => lc(x.id) === v || lc(x.name) === v || (field === "cycle" && x.status === v)); if (!m.length) errors.push(`Unknown ${field} '${values[vs.indexOf(v)]}'.`); return m.map(x => x.id); });
        const want = [].concat(...ids);
        const of = t => (field === "cycle" ? (t.cycleId && list.some(x => x.id === t.cycleId) ? [t.cycleId] : []) : field === "module" ? (t.modules || []).filter(id => list.some(x => x.id === id)) : (PL.typeOf && PL.typeOf(t) ? [PL.typeOf(t)] : []));
        return t => { const have = of(t); if (!have.length) return nulls || (pos ? want.includes("") : !want.includes("")); const hit = have.some(h => want.includes(h)); return pos ? hit : !hit; };
      }
      if (field === "labels" || field === "assignees" || field === "title" || field === "description") {
        const people = t => [].concat(Array.isArray(t.assignees) ? t.assignees : [], t.assignee ? [t.assignee] : []).map(x => lc(x).trim()).filter((x, k, a) => x && a.indexOf(x) === k);
        const get = t => field === "labels" ? (t.tags || []).map(lc) : field === "assignees" ? people(t) : field === "title" ? [lc(t.title)] : (t.notes ? [lc(t.notes)] : []);
        const vs = values.map(v => (exact ? String(v).trim() : lc(v).trim())).map(v => (field === "assignees" && lc(v) === "me" && PL.me ? (exact ? String(PL.me).trim() : lc(PL.me).trim()) : v));
        const getX = exact ? t => (field === "labels" ? (t.tags || []).slice() : field === "assignees" ? people(t) : field === "title" ? [String(t.title || "")] : (t.notes ? [String(t.notes)] : [])) : get;
        return t => {
          const have = getX(t);
          if (!have.length && nulls) return true;
          if (op === "like") { const re = likeRe(vs[0]); return have.some(h => re.test(h)); }
          // round-3 row 47 (task(1)): = on a text field is approximate: the text starts with the value (any case);
          // != is its negation; == / !== stay exact (and case-sensitive)
          if (!exact && (field === "title" || field === "description") && (op === "=" || op === "!=")) { const hitSw = have.some(h => h.startsWith(vs[0])); return op === "=" ? hitSw : !hitSw; }
          const hit = have.some(h => vs.includes(h));
          return op === "=" || op === "in" ? hit : !hit;
        };
      }
      // project
      if (op === "like") fail("'like' can't be used with project.");
      const sets = values.map(v => { let s = projectIds(F, v); if (!s.size) errors.push(`Unknown project '${v}'.`); else if (exact) s = new Set([...s].filter(id => { const p = F.projects[id]; return lc(id) === lc(v).trim() || (!!p && String(p.name).trim() === String(v).trim()); })); return s; });
      return t => {
        if (!t.projectId) return nulls || op === "!=" || op === "not in";
        const hit = sets.some(s => s.has(t.projectId));
        return op === "=" || op === "in" ? hit : !hit;
      };
    };
    let fn;
    try {
      if (!toks.length) fn = () => true;
      else {
        fn = parseOr();
        if (i < toks.length) fail(toks[i].t === ")" ? "Unexpected closing parenthesis." : `Unexpected '${toks[i].v || toks[i].t}' — join conditions with && or ||.`);
      }
    } catch (e) { errors.unshift(e.message); fn = null; }
    const wantsDone = /\+COMPLETED\b|(?:^|\s)(?:end|completed)(?:\.[a-z]+)?:|(?:^|\s)status(?:\.[a-z]+)?:(?:completed|done|archived)/i.test(q) || /\bdone(?:at|_at)?\b|\bstate(?:_?group)?\s*(?:!=|=|(?<=\s)(?:in|not\s+in|like)\s)|\bgroup\s*(?:!=|=|(?<=\s)in\s)/i.test(q); // a state condition can ask for completed or cancelled items
    return { fn, errors, wantsDone };
  }

  /* ---- mindwtr dialect ---- */
  /* ---- Taskwarrior filter extras (every dialect): virtual tags, dependency words, attribute modifiers ----
   * Virtual tags, written +NAME (upper case; -NAME or !+NAME negates), each mapped onto a Trellis concept:
   *   BLOCKED / UNBLOCKED (an open "Blocked by" task, see Engine.blockedIds) · BLOCKING (blocks an open task) ·
   *   OVERDUE · DUETODAY = TODAY (due today) · TOMORROW · YESTERDAY · DUE (due within 7 days) · WEEK / MONTH / QUARTER /
   *   YEAR (due in the current one; weeks follow weekStart) · ACTIVE (the task being time-tracked) · SCHEDULED (has a
   *   planned date) · WAITING (start / defer date still ahead: Taskwarrior wait) · READY (next action, not blocked, start
   *   passed, no later planned day) · UNTIL (has an expiry date) · ANNOTATED (has comments) · TAGGED · PARENT (has
   *   subtasks) · CHILD (is a subtask) · PROJECT · PRIORITY (any priority) · LATEST (the newest task) · PENDING (open) ·
   *   COMPLETED · RECURRING (repeats) · UDA (has a property value) · TEMPLATE (holds a repeat rule) · INSTANCE (made by a
   *   repeating series: the rule's task or an occurrence ahead) · ORPHAN (a value of a property no longer defined) · DELETED (in the Trash).
   * Words: blocked, unblocked, blocking, annotated (and has:comments) mean the same as the tags above.
   * Attribute modifiers attr.mod:value — attributes description (title), notes, project, tags, priority (H/M/L or 0–5),
   * status, uuid / id, and the dates due, scheduled (planned), wait (start), until / expires, entry (created), modified,
   * end (completed), review; modifiers before / under / below, after / over / above, by (<=), is / equals, not / isnt,
   * has / contains, hasnt, startswith / left, endswith / right, word, noword, none, any. Dates take every Taskwarrior
   * date form (eom, now+2d, fri, 2026-11-20). project.is is exact and project.isnt its negation; project.not leaves out the project and its sub-projects.
   * A bare attr:value keeps the Mindwtr meaning for the keys it has (due:, project:, status: …); for the others it is
   * "is" (has for description), and attr: with no value means none. */
  let taskContext = null; // Filter.setTasks(fn → {byId, activeId}); a ctx.tasks passed to compile() wins (tests)
  /** The task lookup for Taskwarrior relation terms: ctx.tasks, else the app's taskContext provider, else empty (cached
   * on F). */
  const tctx = F => {
    if (F._tc) return F._tc;
    let c = F.tasksCtx; if (!c && taskContext) { try { c = taskContext(); } catch (e) { c = null; } }
    return (F._tc = c && c.byId ? c : { byId: {}, activeId: null, shortIds: null });
  };
  const TW_OPEN = new Set(["inbox", "next", "waiting", "someday", "reference"]);
  const twOpen = t => !!t && !t.deletedAt && TW_OPEN.has(t.status);
  const twBlocked = (t, F) => { const by = tctx(F).byId; return twOpen(t) && (t.relations || []).some(r => r.kind === "blocked" && twOpen(by[r.taskId])); };
  const twBlocking = (t, F) => { const by = tctx(F).byId; return twOpen(t) && (t.relations || []).some(r => r.kind === "blocking" && twOpen(by[r.taskId])); };
  const TW_WORDS = { blocked: "BLOCKED", unblocked: "UNBLOCKED", blocking: "BLOCKING", annotated: "ANNOTATED", "has:comments": "ANNOTATED", "has:comment": "ANNOTATED" };
  const TW_WANTS_DONE = /\b(done|archived)\b|\+COMPLETED\b|\b(?:end|completed)(?:\.[a-z]+)?:|status(?:\.[a-z]+)?:completed/i;
  // round 11 (Taskwarrior bug 1): status:deleted / +DELETED search the Trash (compileQuery lets trashed tasks through)
  const TW_WANTS_DEL = /\+DELETED\b|\bstatus(?:\.(?:is|equals))?:(?:[a-z]+,)*deleted\b/i;
  const twDay = v => (v ? String(v).slice(0, 10) : null);
  const twAhead = (v, F) => !!v && (String(v).length > 10 ? toDate(v) > F.now : twDay(v) > F.T);
  /** The test for a Taskwarrior virtual tag (BLOCKED, OVERDUE, TODAY, WEEK, TEMPLATE, ORPHAN …) by name; null for an
   * unknown one. */
  function virtualTag(name, F) {
    const T = F.T, y = F.today.getFullYear(), mo = F.today.getMonth();
    const inDue = (a, b) => t => { const d = twDay(t.due); return !!d && d >= ymd(a) && d <= ymd(b); };
    const sow = startOfWeek(F.today, F.ws);
    switch (name) {
      case "BLOCKED": return t => twBlocked(t, F);
      case "UNBLOCKED": return t => !twBlocked(t, F);
      case "BLOCKING": return t => twBlocking(t, F);
      case "OVERDUE": return t => twOpen(t) && !!t.due && (String(t.due).length > 10 ? toDate(t.due) < F.now : twDay(t.due) < T);
      case "DUETODAY": case "TODAY": return t => twDay(t.due) === T;
      case "TOMORROW": return inDue(addD(F.today, 1), addD(F.today, 1));
      case "YESTERDAY": return inDue(addD(F.today, -1), addD(F.today, -1));
      case "DUE": return inDue(F.today, addD(F.today, 7));
      case "WEEK": return inDue(sow, addD(sow, 6));
      case "MONTH": return inDue(new Date(y, mo, 1), new Date(y, mo + 1, 0));
      case "QUARTER": return inDue(new Date(y, mo - (mo % 3), 1), new Date(y, mo - (mo % 3) + 3, 0));
      case "YEAR": return inDue(new Date(y, 0, 1), new Date(y, 11, 31));
      case "ACTIVE": return t => { const c = tctx(F); return (!!c.activeId && t.id === c.activeId) || (!!c.activeIds && c.activeIds.includes(t.id)); }; // round 2: several timers
      case "SCHEDULED": return t => !!t.planned;
      case "WAITING": return t => twAhead(t.start, F);
      case "READY": return t => twOpen(t) && t.status === "next" && !t.cancelled && !twBlocked(t, F) && !twAhead(t.start, F) && !(t.planned && twDay(t.planned) > T);
      case "UNTIL": return t => !!t.expires;
      case "ANNOTATED": return t => (t.comments || []).some(c => c && (c.text || "").trim());
      case "TAGGED": return t => (t.tags || []).length > 0;
      case "PARENT": return t => (t.relations || []).some(r => r.kind === "subtask");
      case "CHILD": return t => (t.relations || []).some(r => r.kind === "parenttask");
      case "PROJECT": return t => !!t.projectId;
      case "PRIORITY": return t => (t.priority || 0) > 0;
      case "LATEST": {
        let best = null; Object.values(tctx(F).byId).forEach(t => { if (t && !t.deletedAt && (!best || (t.createdAt || 0) > (best.createdAt || 0))) best = t; });
        return t => !!best && t.id === best.id;
      }
      case "PENDING": return twOpen;
      case "COMPLETED": return t => t.status === "done" || t.status === "archived";
      case "RECURRING": return t => !!(t.recurrence || t.repeat);
      case "UDA": return t => !!t.cf && Object.keys(t.cf).some(k => t.cf[k] != null && t.cf[k] !== "");
      // round 2 (prefix tw2), onto Trellis' recurrence model: the live task holds the rule (it is the template and an
      // instance of its series); occurrences made ahead (twaSeries) are instances. ORPHAN: a property value whose
      // property is no longer defined (the app's Filter.setTasks provider answers isOrphan).
      case "TEMPLATE": return t => !!t.recurrence;
      case "INSTANCE": return t => !!(t.recurrence || t.twaSeries);
      case "ORPHAN": return t => { const c = tctx(F); return !!c.isOrphan && !!t.cf && c.isOrphan(t); };
      case "DELETED": return t => !!t.deletedAt;
      default: return null;
    }
  }
  const TW_ATTR = { description: "title", desc: "title", title: "title", notes: "notes", project: "project", proj: "project", tags: "tags", tag: "tags", priority: "priority", pri: "priority", status: "status", uuid: "id", id: "id",
    due: "due", scheduled: "planned", sched: "planned", planned: "planned", wait: "start", start: "start", until: "expires", expires: "expires", entry: "createdAt", created: "createdAt", modified: "updatedAt", updated: "updatedAt", end: "completedAt", completed: "completedAt", review: "reviewAt" };
  const TW_DATE_ATTR = new Set(["due", "planned", "start", "expires", "createdAt", "updatedAt", "completedAt", "reviewAt"]);
  const TW_MODS = { before: "lt", under: "lt", below: "lt", after: "gt", over: "gt", above: "gt", by: "le", is: "is", equals: "is", not: "not", isnt: "isnt", has: "has", contains: "has", hasnt: "hasnt", startswith: "sw", left: "sw", endswith: "ew", right: "ew", word: "word", noword: "noword", none: "none", any: "any" };
  const twStamp = v => { if (v == null || v === "") return null; if (typeof v === "number") { const d = new Date(v); return ymd(d) + "T" + hm(d); } return String(v); };
  /** Task t's project path as dot-joined names from the top project down (cycle-safe). */
  function projPath(t, F) {
    const names = []; let p = F.projects[t.projectId]; const seen = new Set();
    while (p && !seen.has(p)) { seen.add(p); names.unshift(p.name || ""); p = p.parentId ? F.projects[p.parentId] : null; }
    return names.join(".");
  }
  const never = () => false;
  /** A term that cannot be read: its message goes to the errors and it matches nothing. */
  const refuse = (errors, message) => { errors.push(message); return never; };
  const TW_CMP = { lt: (a, b) => a < b, gt: (a, b) => a > b, le: (a, b) => a <= b, is: (a, b) => a === b, not: (a, b) => a !== b };
  /** attr.mod:date: with a time in it to the minute, otherwise by day. */
  function twDateTest(attr, mod, val, term, F, errors) {
    const b = twValue(val, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true })), cmp = TW_CMP[mod];
    if (!b || !cmp) return refuse(errors, `Couldn't read the date '${val}' in ${term}. Try eom, now+2d, fri or 2026-11-20.`);
    const keyOf = s => (b.length <= 10 ? s.slice(0, 10) : s.length > 10 ? s.slice(0, 16) : s.slice(0, 10) + "T00:00");
    return t => { const s = twStamp(t[attr]); return s ? cmp(keyOf(s), b) : mod === "not"; };
  }
  /** priority.mod:H|M|L|number, by the bands import / export / urgency / contexts use too (lib/tw-prio.js): H = High and above, M = Medium, L = Low. */
  function twPriorityTest(mod, val, errors) {
    const bd = (globalThis.TwPrio || (() => { try { return require("../../lib/tw-prio.js"); } catch (e) { return require("./tw-prio.js"); } })()).band(lc(val));
    if (!bd || !TW_CMP[mod]) return refuse(errors, `Couldn't read the priority '${val}'. Use H, M, L or 0–5.`);
    const [lo, hi] = bd, inBand = p => p >= lo && p <= hi;
    const test = { is: inBand, not: p => !inBand(p), lt: p => p < lo, gt: p => p > hi, le: p => p <= hi }[mod]; return t => test(t.priority || 0);
  }
  /** status:x with Taskwarrior's words (pending, completed, deleted, waiting, recurring) or a Trellis status. */
  function twStatusTest(lv, F) {
    const ST = { pending: twOpen, completed: t => t.status === "done" || t.status === "archived", deleted: t => !!t.deletedAt, waiting: t => twAhead(t.start, F), recurring: t => !!t.recurrence };
    return ST[lv] || (t => t.status === lv);
  }
  /** project:x is that project by its name or path; not also leaves out its subprojects, isnt is the exact negation of is. */
  function twProjectTest(mod, val, F) {
    const lv = lc(val), ids = projectIds(F, val); if (mod === "not") return t => !(t.projectId && ids.has(t.projectId));
    const exact = t => { const pth = lc(projPath(t, F)); return !!t.projectId && (pth === lv || lc((F.projects[t.projectId] || {}).name) === lv); };
    return mod === "is" ? exact : t => !exact(t);
  }
  const TW_TEXT = { has: (x, v) => x.includes(v), sw: (x, v) => x.startsWith(v), ew: (x, v) => x.endsWith(v) }, TW_NOT = { not: "is", hasnt: "has", noword: "word" };
  /** attr.mod:text: one of the values (valuesOf(t)) passes; not, hasnt and noword: none does. project.before:B … compares the texts. */
  function twTextTest(valuesOf, mod, lv) {
    const neg = TW_NOT[mod], m = neg || mod, wre = new RegExp(`(^|[^\\p{L}\\p{N}_])${escRe(lv)}($|[^\\p{L}\\p{N}_])`, "u");
    const test = m === "word" ? x => wre.test(x) : TW_TEXT[m] || TW_CMP[m] || TW_CMP.is, some = t => valuesOf(t).some(x => test(x, lv));
    return neg ? t => !some(t) : some;
  }
  /** uuid:<prefix>: a Taskwarrior uuid prefix (js/taskwarrior/tw-format.js uuidAtom, loaded on first use); nothing until it is there. */
  function twUuidTest(lv, F, errors) {
    const U = typeof TWA == "object" && TWA.uuidAtom; if (U) return U(lv, tctx(F).byId, errors);
    try { lzJS("taskwarrior/tw-format").then(scheduleRender, () => {}); } catch (e) { /* Node: no loader */ }
  }
  /** The test of a known attribute with its modifier and value; term: the "attr.mod:" before the value, as typed. */
  function twAttrTest(attr, mod, val, term, F, errors) {
    const get = t => (attr === "project" ? (t.projectId ? projPath(t, F) : "") : attr === "tags" ? t.tags || [] : attr === "priority" ? t.priority || 0 : t[attr]);
    const empty = t => { const v = get(t); return v == null || v === "" || v === 0 || (Array.isArray(v) && !v.length); };
    if (mod === "none") return empty;
    if (mod === "any") return t => !empty(t);
    if (TW_DATE_ATTR.has(attr)) return twDateTest(attr, mod, val, term, F, errors);
    if (attr === "priority") return twPriorityTest(mod, val, errors);
    const exactly = mod === "is" || mod === "not", lv = lc(val);
    if (attr === "status" && exactly) { const f = twStatusTest(lv, F); return mod === "is" ? f : t => !f(t); }
    if (attr === "project" && (exactly || mod === "isnt")) return twProjectTest(mod, val, F);
    return twTextTest(t => [].concat(get(t)).map(lc), mod, lv);
  }
  /** What attr:value without a modifier asks: no value = none, texts contain it, the rest equal it. */
  const twDefaultMod = (attr, val) => (val === "" ? "none" : attr === "title" || attr === "notes" ? "has" : "is");
  /** The test for a Taskwarrior attribute term attr[.modifier]:value (project, tags, due, priority …; before, after,
   * has, startswith, word, none, any …). Null when it is not one, or a Mindwtr / trellis key keeps its own meaning; an
   * unknown attribute or modifier adds an error and never matches. */
  function twAttrAtom(raw, F, errors) {
    const m = /^([a-z]+)(?:\.([a-z]+))?:(.*)$/i.exec(raw); if (!m) return null;
    const key = m[1].toLowerCase(), attr = TW_ATTR[key], modName = m[2] ? m[2].toLowerCase() : null; let mod = modName && TW_MODS[modName];
    if (!attr) return mod && key !== "cf" ? refuse(errors, `Unknown attribute '${m[1]}' in ${m[1]}.${m[2]}:. Use a built-in attribute (project, tags, due, priority …) or a global property.`) : null;
    if (!modName && (MW_KEYS.includes(key) || key === "tag")) return null; // Mindwtr / trellis keys keep their meaning
    if (modName && !mod) return refuse(errors, `Unknown modifier '.${modName}'. Use before, after, by, is, not, has, hasnt, startswith, endswith, word, noword, none or any.`);
    const val = m[3].trim().replace(/^"(.*)"$/, "$1");
    if (key === "uuid" && !mod) { const f = twUuidTest(lc(val), F, errors); if (f) return f; }
    if (!mod) mod = twDefaultMod(attr, val);
    if (mod === "isnt" && attr !== "project") mod = "not"; // round 11 (bug 2): isnt is the exact negation of is; only projects tell them apart
    return twAttrTest(attr, mod, val, m[0].slice(0, m[0].length - m[3].length), F, errors);
  }
  /** A Taskwarrior filter term, or null when it is not one. */
  function twAtom(raw, F, errors) {
    raw = String(raw || "").trim(); let m;
    if ((m = /^\+([A-Z]{2,})$/.exec(raw)) && TW_VT.includes(m[1])) return virtualTag(m[1], F);
    const w = TW_WORDS[raw.toLowerCase()]; if (w) return virtualTag(w, F);
    // short working-set numbers (#12, 12-15, #3,#7) when the app numbers the open list (js/taskwarrior/taskwarrior.js)
    if (/^(?:#\d+(?:-\d+)?|\d+-\d+)(?:,#?\d+(?:-\d+)?)*$/.test(raw) && tctx(F).shortIds) {
      const sids = tctx(F).shortIds, ids = new Set();
      raw.replace(/#/g, "").split(",").forEach(part => { const [a, b] = part.split("-").map(Number); for (let i = Math.min(a, b || a); i <= Math.max(a, b || a) && i - Math.min(a, b || a) <= 500; i++) if (sids[i]) ids.add(sids[i]); });
      return t => ids.has(t.id);
    }
    return twAttrAtom(raw, F, errors);
  }

  /** Split a Mindwtr query into words at whitespace outside quotes ({v, quoted}; quotes removed, "" kept as an empty
   * word). */
  function mwSplit(q) {
    const out = []; let cur = "", inQ = false, quoted = false;
    for (const ch of q) {
      if (ch === '"') { inQ = !inQ; quoted = true; continue; }
      if (/\s/.test(ch) && !inQ) { if (cur || quoted) out.push({ v: cur, quoted }); cur = ""; quoted = false; continue; }
      cur += ch;
    }
    if (cur || quoted) out.push({ v: cur, quoted });
    return out;
  }
  /** Split the parentheses off Mindwtr-dialect tokens: "(#a" → "(", "#a"; "-(" opens a negated group; "b)" → "b", ")".
   *  A ")" that closes a "(" inside the same word (a regex, "due:(…)") stays in it. Quoted tokens are left alone. */
  function mwParens(toks) {
    const out = [];
    toks.forEach(tok => {
      if (tok.quoted) { out.push(tok); return; }
      let v = tok.v; const trail = [];
      while (v[0] === "(" || (v[0] === "-" && v[1] === "(")) { const neg = v[0] === "-"; out.push({ v: neg ? "-(" : "(", paren: neg ? "-(" : "(" }); v = v.slice(neg ? 2 : 1); }
      while (v.endsWith(")") && v.split("(").length < v.split(")").length) { trail.push({ v: ")", paren: ")" }); v = v.slice(0, -1); }
      if (v) out.push({ v, quoted: false });
      out.push(...trail);
    });
    return out;
  }
  /** Round 11 (Todoist bug N2): Todoist allows a space after the colon of a date filter ("created: today", "due: <=7d").
   * Join a bare date key (due:, planned:, start:, created:, updated:, review:) with the next word when that word reads as a
   * date (or none / any); otherwise leave the words alone (a bare "due:" stays Taskwarrior's "no due date"). */
  function mwDateGap(toks, dayValue) {
    const out = [];
    for (let k = 0; k < toks.length; k++) {
      const a = toks[k], b = toks[k + 1];
      if (a && !a.quoted && !a.paren && /^(due|planned|start|created|updated|review):$/i.test(a.v) && b && !b.quoted && !b.paren && !/:/.test(b.v)) {
        const v = b.v.replace(/^(<=|>=|<|>|=)/, "");
        if (/^(none|any)$/i.test(v) || dayValue(v, false)) { out.push({ v: a.v + b.v, quoted: false }); k++; continue; }
      }
      out.push(a);
    }
    return out;
  }
  /** Compile a Mindwtr-dialect query (key:value terms, @context, #tag, +project, %person, -negation, OR / XOR, relative
   * dates, Taskwarrior terms; words joined by spaces mean AND) to {fn, errors, wantsDone}. */
  function compileMindwtr(q, F) {
    const errors = [];
    // Taskwarrior status words too: pending (any open status but reference), completed (done), recurring (open and repeating)
    const STATUSES = { inbox: "inbox", next: "next", waiting: "waiting", someday: "someday", reference: "reference", ref: "reference", done: "done", archived: "archived", completed: "done", pending: "pending", recurring: "recurring", deleted: "deleted" };
    const PENDING = ["inbox", "next", "waiting", "someday"];
    const statusIs = (st, t) => (st === "deleted" ? !!t.deletedAt : t.deletedAt ? false : st === "pending" ? PENDING.includes(t.status) : st === "recurring" ? PENDING.includes(t.status) && !!(t.recurrence || t.repeat) : t.status === st);
    const dayValue = (v, past) => {
      v = lc(v); let m;
      if (v === "today") return F.today;
      if (v === "tomorrow") return addD(F.today, 1);
      if (v === "yesterday") return addD(F.today, -1);
      if ((m = /^(\d+)([dwmy])$/.exec(v))) {
        const n = (past ? -1 : 1) * +m[1];
        return m[2] === "d" ? addD(F.today, n) : m[2] === "w" ? addD(F.today, 7 * n) : m[2] === "m" ? addM(F.today, n) : addM(F.today, 12 * n);
      }
      const d = toDate(v);
      if (d && String(v).length === 10) return d;
      const tw = twValue(v, makeCtx({ now: F.now, settings: { weekStart: F.ws }, whole: true })); // eom, sow, fri-1d …
      return tw ? toDate(tw.slice(0, 10)) : null;
    };
    const dateTerm = (key, raw) => {
      const field = { due: "due", planned: "planned", start: "start", review: "reviewAt", created: "createdAt", updated: "updatedAt" }[key];
      const m = /^(<=|>=|<|>|=)?(.*)$/.exec(raw);
      const op = m[1] || "=", val = m[2];
      if (lc(val) === "none") return t => !t[field];
      if (lc(val) === "any") return t => !!t[field];
      const day = dayValue(val, key === "created" || key === "updated");
      if (!day) { errors.push(`Couldn't read the date '${val}' in ${key}:. Use today, tomorrow, 7d, 2w, 1m or 2025-01-15.`); return () => false; }
      const lo = day.getTime(), hi = addD(day, 1).getTime();
      return t => {
        const d = toDate(t[field]); if (!d) return false;
        const a = d.getTime();
        return op === "=" ? a >= lo && a < hi : op === "<" ? a < lo : op === "<=" ? a < hi : op === ">" ? a >= hi : a >= lo;
      };
    };
    const atom = tok => {
      let v = tok.v;
      if (tok.quoted && !/^[-\w]+:/.test(v) && !/^[@#%]/.test(v)) { const w = lc(v); return t => textOf(t).includes(w); }
      const tw = twAtom(v, F, errors); if (tw) return tw;
      let m;
      if ((m = /^([a-zA-Z]+):(.*)$/.exec(v))) {
        const key = m[1].toLowerCase(), val = m[2];
        const lv = lc(val);
        switch (key) {
          case "status": {
            const sts = lv.split(",").map(x => STATUSES[x]);
            if (sts.some(x => !x)) errors.push(`Unknown status '${val}'. Use inbox, next, waiting, someday, reference, done or archived (or pending, completed, recurring, deleted).`);
            return t => sts.some(st => statusIs(st, t));
          }
          case "context": { const c = lv.replace(/^@/, ""); return t => hier(t.contexts, c); }
          case "tag": { const c = lv.replace(/^#/, ""); return t => hier(t.tags, c); }
          case "assigned": { const p = lv.replace(/^%/, ""); return t => lc(t.assignee) === p; }
          // Mindwtr person view: the assignee, or an @Name context (agenda items for that person).
          case "person": { const p = lv.replace(/^[%@]/, "").trim(), dash = p.replace(/\s+/g, "-"); return t => lc(t.assignee) === p || (t.contexts || []).some(c => { c = lc(c); return c === p || c === dash; }); }
          case "project": { const ids = projectIds(F, val); if (!ids.size) errors.push(`Unknown project '${val}'.`); return t => !!t.projectId && ids.has(t.projectId); }
          case "area": return t => {
            const pa = F.projects[t.projectId], aid = t.areaId || (pa && pa.areaId);
            if (!aid) return false;
            const a = F.areas[aid];
            return lc(aid) === lv || (!!a && (lc(a.name) === lv || norm(a.name) === norm(lv)));
          };
          case "location": case "where": return t => lc(t.location).includes(lv);
          case "id": return t => String(t.id) === val;
          case "due": case "planned": case "start": case "created": case "updated": case "review": return dateTerm(key, val);
          default:
            if (!val.startsWith("//")) { const s = suggest(key, MW_KEYS); errors.push(`Unknown search operator '${key}:'.${s ? ` Did you mean ${s}:?` : ""}`); }
        }
      }
      if (v[0] === "@" && v.length > 1) { const c = lc(v.slice(1)); return F.mode === "todoist" ? t => hier(t.contexts, c) || hier(t.tags, c) : t => hier(t.contexts, c); }
      if (v[0] === "#" && v.length > 1) { const c = lc(v.slice(1)); return t => hier(t.tags, c); }
      if (v[0] === "+" && v.length > 1) return plusTerm(v.slice(1), F); // round 3: Taskwarrior +tag
      if (v[0] === "%" && v.length > 1) { const p = lc(v.slice(1)); return t => lc(t.assignee) === p; }
      const w = lc(v);
      return t => textOf(t).includes(w);
    };
    /* Terms joined by spaces (AND), or / xor (any case) between groups, as before. Round 10 (Taskwarrior bug 2): a group in
       parentheses is one term, so "(#a OR #b) status:next" and "( +a or +b )" read the same as in the trellis dialect.
       Round 10 (bug 3): in a query with a tag term (+tag, #tag), "-word" is "not tagged word" (Taskwarrior -tag); with only
       other terms ("-paint status:next") it stays a word. */
    const filterish = /(?:^|[\s(])[+#][^\s"()+#-]/.test(q.replace(/"[^"]*"?/g, " "));
    const toks = mwDateGap(mwParens(mwSplit(q)), dayValue);
    let i = 0, depth = 0;
    /** One run of groups up to the matching ")" (or the end of the query) → its predicate. */
    const seq = () => {
      const groups = [[]], ops = []; // ops[k]: the operator before groups[k + 1] ("or" / "xor": round-2 xor, same level as OR)
      let andOpen = false, andBad = false; // round 3: or / and / xor in any case; "and" is the explicit form of the space
      for (; i < toks.length; i++) {
        let tok = toks[i];
        if (tok.paren === ")") { if (depth > 0) break; errors.push("Unexpected closing parenthesis."); continue; }
        if (tok.paren) { // "(" or "-("
          i++; depth++; const inner = seq(); depth--;
          if (!(toks[i] && toks[i].paren === ")") && !errors.includes("Missing closing parenthesis.")) errors.push("Missing closing parenthesis.");
          andOpen = false; groups[groups.length - 1].push(tok.paren === "-(" ? t => !inner(t) : inner); continue;
        }
        if (/^or$/i.test(tok.v) && !tok.quoted) { if (andOpen) andBad = true; andOpen = false; groups.push([]); ops.push("or"); continue; }
        if (/^xor$/i.test(tok.v) && !tok.quoted) { if (andOpen) andBad = true; andOpen = false; groups.push([]); ops.push("xor"); continue; }
        if (/^and$/i.test(tok.v) && !tok.quoted) { if (andOpen || !groups[groups.length - 1].length) andBad = true; andOpen = true; continue; }
        andOpen = false;
        let neg = false;
        if (!tok.quoted && /^-[A-Z]{3,}$/.test(tok.v) && TW_VT.includes(tok.v.slice(1))) { neg = true; tok = { v: "+" + tok.v.slice(1), quoted: false }; } // -OVERDUE
        else if (tok.v.length > 1 && tok.v[0] === "-" && !tok.quoted) { neg = true; tok = { v: (filterish && /^[\p{L}\p{N}_][\p{L}\p{N}_./-]*$/u.test(tok.v.slice(1)) ? "#" : "") + tok.v.slice(1), quoted: tok.quoted }; }
        else if (tok.v === "-") continue;
        const f = atom(tok);
        groups[groups.length - 1].push(neg ? t => !f(t) : f);
      }
      const live = groups.filter(g => g.length);
      if (groups.length > 1 && live.length < groups.length) errors.push(ops.includes("xor") ? "OR and XOR need a condition on both sides." : "OR needs a condition on both sides.");
      if (andBad || andOpen) errors.push("AND needs a condition on both sides.");
      const every = g => t => g.every(f => f(t));
      return !live.length ? () => true : !ops.includes("xor") ? t => live.some(g => g.every(f => f(t)))
        : (() => { const fs = groups.map(every); return t => { let v = fs[0](t); for (let k = 0; k < ops.length; k++) { const r = fs[k + 1](t); v = ops[k] === "xor" ? v !== r : v || r; } return v; }; })();
    };
    const fn = seq();
    return { fn, errors, wantsDone: TW_WANTS_DONE.test(q) };
  }

  /* ---- Todoist filter extras (trellis dialect, every quick-add mode) ----
     ##Project (and its sub-projects), /Section (and /* = any section), date before:/after:/:, due before:/after:,
     deadline before:/after:, created before:/after:/:, assigned to: me|others|<name>, assigned, subtask, no time,
     no deadline, no priority, next N days, #Inbox. "*" in a name is a wildcard. Returns null for other atoms. */
  function todoistAtom(a, F, errors) {
    let m;
    const dayOf = v => (v ? String(v).slice(0, 10) : null);
    const pat = v => { const n = norm(v); if (!n.includes("*")) return x => { const y = norm(x); return y === n || y.startsWith(n); }; const re = wildcard(n, "*"); return x => re.test(norm(x)); };
    if (a.startsWith("##") && a.length > 2) {
      const v = a.slice(2).trim(), test = pat(v), ids = new Set();
      Object.keys(F.projects).forEach(id => { if (test(F.projects[id].name)) projectIds(F, id).forEach(x => ids.add(x)); });
      return t => ids.has(t.projectId);
    }
    if (a === "#inbox" && !Object.keys(F.projects).some(id => norm(F.projects[id].name) === "inbox")) return t => (!t.projectId && t.status === "inbox") || !!(F.projects[t.projectId] || {}).inbox; // a renamed Inbox project too
    if (a[0] === "/" && a.length > 1) {
      const v = a.slice(1).trim();
      if (v === "*") return t => !!(t.sectionId && F.sections[t.sectionId] != null);
      const test = pat(v); return t => !!t.sectionId && F.sections[t.sectionId] != null && test(F.sections[t.sectionId]);
    }
    const C = makeCtx({ now: F.now, settings: { weekStart: F.ws } });
    const bound = raw => {
      const v = raw.trim(); if (!v) return null;
      const k = /^([+-]?)(\d+)\s*(days?|weeks?|hours?)$/.exec(v);
      if (k) { const n = (k[1] === "-" ? -1 : 1) * +k[2]; if (/^h/.test(k[3])) { const d = new Date(F.now.getTime() + n * 3600000); return ymd(d) + "T" + hm(d); } return ymd(addD(F.today, /^w/.test(k[3]) ? 7 * n : n)); }
      if (v === "yesterday") return ymd(addD(F.today, -1));
      const p = parseDatePhrase(v, C); if (!p) return null;
      return ymd(p.date || resolveTimeOnly(p.time, C)) + (p.time ? "T" + p.time : "");
    };
    const cmp = (val, op, b) => { if (!val) return false; val = String(val); const timed = b.length > 10 && val.length > 10; const x = timed ? val.slice(0, 16) : dayOf(val), y = timed ? b : b.slice(0, 10); return op === "before" ? x < y : op === "after" ? x > y : x === y; };
    if ((m = /^(date|due|deadline|created)\s*(?:(before|after)\s*)?:(?:\s*(?!\s)|\s*(?=\s$))(.+)$/.exec(a))) {
      const field = m[1], op = m[2] || "on", b = bound(m[3]);
      if (field === "due" && op === "on") return null; // "due:" belongs to the Mindwtr dialect
      if (!b) { errors.push(`Couldn't read the date '${m[3].trim()}' in ${field} ${m[2] ? m[2] + ":" : ":"}. Try today, next monday, Nov 20 or -7 days.`); return () => false; }
      if (field === "created") return t => !!t.createdAt && cmp(ymd(new Date(t.createdAt)), op, b);
      if (field === "deadline") return t => cmp(t.due, op, b);
      return t => cmp(t.due, op, b) || cmp(t.planned, op, b);
    }
    if ((m = /^assigned\s+to\s*:(?:\s*(?!\s)|\s*(?=\s$))(.+)$/.exec(a))) {
      const who = m[1].trim();
      if (who === "me") return t => !t.assignee || lc(t.assignee) === "me";
      if (who === "others" || who === "anyone") return t => !!t.assignee && lc(t.assignee) !== "me";
      return t => !!t.assignee && lc(t.assignee).startsWith(who);
    }
    if (a === "assigned" || /^assigned\s+by\s*:/.test(a)) return t => !!t.assignee;
    if (a === "subtask" || a === "subtasks") return t => (t.relations || []).some(r => r.kind === "parenttask");
    if (a === "no time") return t => { const d = t.due || t.planned; return !!d && String(d).length <= 10; };
    if (a === "no deadline") return t => !t.due;
    if (a === "no labels" || a === "no tags") return t => !(t.tags || []).length;
    if (a === "no priority") return t => !(t.priority > 1);
    if ((m = /^next\s+(\d+)\s*days?$/.exec(a))) { const T = F.T, e = ymd(addD(F.today, +m[1])); const inR = d => !!d && d >= T && d <= e; return t => inR(dayOf(t.due)) || inR(dayOf(t.planned) && dayOf(t.planned) < T ? T : dayOf(t.planned)); }
    if (a === "all" || a === "view all") return () => true;
    return null;
  }
  /** Split a query on top-level commas (Todoist: one list per part). Commas inside quotes or parentheses don't split. */
  function splitLists(q) {
    const out = []; let cur = "", depth = 0, inQ = false;
    for (let i = 0; i < q.length; i++) { const ch = q[i]; if (ch === '"') inQ = !inQ; else if (!inQ && ch === "(") depth++; else if (!inQ && ch === ")") depth--; if (ch === "," && !inQ && depth <= 0) { out.push(cur); cur = ""; continue; } cur += ch; }
    out.push(cur); return out.map(x => x.trim());
  }

  /* ---- round 3 (bugs 3, 4 and the +tag gap): filter terms, word operators, +name ----
     A filter term is a word that can only be read as a condition: #tag, +tag, @context, -#tag, attr:value or
     attr.mod:value for a built-in attribute or a Mindwtr key. A query that holds one is a filter: in it, terms joined by
     spaces mean AND, the words and / or / xor (any case) are operators, and an operator with nothing on one side is an
     error. A query without one is a plain word search: and / or stay words, and xor is an operator only with a condition
     on both sides ("cipher xor" searches for both words). Documented in app/CONTRACT.md "Taskwarrior round-3 fixes". */
  const DANGLING = "An operator (and, or, xor, &, |, !) needs a condition on both sides.";
  /** Whether word w is a filter term rather than plain text: +tag, #tag, @context (optionally negated) or a known
   * attr[.mod]: / Mindwtr key. */
  function isTermWord(w) {
    w = String(w || "");
    if (/^-?[+#@][^\s"]/.test(w)) return true;
    const m = /^-?([a-z]+)(?:\.([a-z]+))?:/i.exec(w); if (!m) return false;
    const k = m[1].toLowerCase();
    return Object.prototype.hasOwnProperty.call(TW_ATTR, k) || MW_KEYS.includes(k) || k === "energy" || k === "planned";
  }
  function isFilterQuery(q) { return String(q || "").replace(/"[^"]*"?/g, " ").split(/[\s()&|!]+/).some(isTermWord); }
  /** Mark the operator words of a trellis-dialect query (see above); a dangling one in a plain word search becomes a word. */
  function opWords(q, filterish, XOR) {
    const masked = q.replace(/"[^"]*"?/g, m => " ".repeat(m.length));
    const cands = []; const re = /(^|[\s(])(xor|and|or)(?=[\s)]|$)/gi; let m;
    while ((m = re.exec(masked))) { const at = m.index + m[1].length; if (filterish || m[2].toLowerCase() === "xor") cands.push({ at, end: at + m[2].length, w: m[2].toLowerCase() }); re.lastIndex = at + m[2].length; }
    if (!cands.length) return q;
    let out = "", from = 0;
    cands.forEach(c => {
      const before = masked.slice(0, c.at).trimEnd(), after = masked.slice(c.end).trimStart(), afterAt = masked.length - after.length;
      const left = !!before && !/[(&|!]$/.test(before) && !cands.some(d => d.end === before.length);
      const right = !!after && !/^[)&|]/.test(after) && !cands.some(d => d.at === afterAt);
      const op = c.w === "xor" ? XOR : c.w === "and" ? "&" : "|";
      const word = q.slice(c.at, c.end);
      out += q.slice(from, c.at) + ((left && right) || filterish ? op : left ? "&" + word : right ? word + "&" : word);
      from = c.end;
    });
    return out + q.slice(from);
  }
  /** +name: a tag (Taskwarrior). In the Mindwtr and Super Productivity quick-add modes, where + names a project when you
   *  capture, it also matches tasks in a project whose name starts with name, so +project searches keep working. */
  function plusTerm(name, F) {
    const n = lc(name); if (F.mode !== "mindwtr" && F.mode !== "superprod") return t => hier(t.tags, n);
    const nn = norm(n); return t => hier(t.tags, n) || (!!F.projects[t.projectId] && norm(F.projects[t.projectId].name).startsWith(nn));
  }

  /* ---- trellis dialect (legacy app behaviour) ---- */
  /** A task's planned day; one in the past rolls to today, as in the Today view. Date words look at the deadline (due) and at
   *  this day (Todoist "date", Things When, SP planned); overdue is about deadlines only. */
  const plannedDay = (t, F) => { const d = twDay(t.planned); return d && d < F.T ? F.T : d; };
  const isPast = (v, F) => (String(v).length > 10 ? toDate(v) < F.now : twDay(v) < F.T);
  const onDay = (day, F) => t => twDay(t.due) === day || plannedDay(t, F) === day;
  const overdue = F => t => (!!t.due && isPast(t.due, F)) || (F.plannedOverdue && !t.due && !!t.planned && isPast(t.planned, F));
  const starred = () => t => !!t.starred, repeats = () => t => !!(t.recurrence || t.repeat), noTag = () => t => !(t.tags || []).length;
  const myDay = F => t => (F.vs ? F.vs(t, "myDay") : t.myDay) === F.T; // F.vs: a shared space's task as this member sees it (C68)
  const focused = F => t => !!(F.vs ? F.vs(t, "focused") : t.focused);
  /** Terms that are fixed words: the test each one makes. */
  const TERM_WORDS = {
    __proto__: null, today: F => onDay(F.T, F), tomorrow: F => onDay(ymd(addD(F.today, 1)), F), overdue, od: overdue,
    "no date": () => t => !t.due && !t.planned, "no due date": () => t => !t.due,
    starred, important: starred, star: starred, myday: myDay, "my day": myDay, focused, focus: focused, repeat: repeats, recurring: repeats,
    "no project": () => t => !t.projectId, "no context": () => t => !(t.contexts || []).length, "no tag": noTag, "no label": noTag,
  };
  /** round 3 (bug 3): in a filter, two or more filter terms joined by spaces mean AND ("#a #b", "size.is:large +work"): the
   *  terms; plain words after a term stay with it ("#Refresh the kitchen" is one name, as before). */
  function joinedTerms(text) {
    const words = /\s/.test(text) ? text.match(/"[^"]*"?|\S+/g) || [] : [], terms = []; let run = [];
    if (words.filter(isTermWord).length < 2) return [];
    const end = () => { if (run.length) terms.push(run.join(" ")); run = []; };
    words.forEach(w => { if (isTermWord(w)) end(); run.push(w); }); end();
    return terms;
  }
  /** "7 days" (due or planned within them) and p1 to p4. */
  function countTerm(a, F) {
    let m = a.match(/^(\d+)\s*days?$/);
    if (m) { const e = ymd(addD(F.today, +m[1])), inRange = d => !!d && d >= F.T && d <= e; return t => inRange(twDay(t.due)) || inRange(plannedDay(t, F)); }
    m = a.match(/^p([1-4])$/); if (!m) return null;
    const p = +m[1]; return t => { const v = t.priority || 0; return p === 1 ? v >= 4 : p === 4 ? v <= 1 : v === 5 - p; };
  }
  /** #name, ~name, @name and +name. Sigils follow the active quick-add mode, so a query reads the way capture writes: Mindwtr /
   *  Super Productivity "#tag +project", Todoist "#project @label" (a context of that name matches too), otherwise
   *  "#project +tag @context". */
  function sigilTerm(a, F) {
    const n = a.slice(1), { mode } = F; if (!n) return null;
    const inProject = () => { const nn = norm(n); return t => { const p = F.projects[t.projectId]; return !!p && norm(p.name).startsWith(nn); }; };
    if (a[0] === "#") return mode === "mindwtr" || mode === "superprod" || mode === "ticktick" ? t => hier(t.tags, n) : inProject();
    if (a[0] === "~" && mode === "ticktick") return inProject();
    if (a[0] === "@") return mode === "todoist" ? t => hier(t.tags, n) || hier(t.contexts, n) : t => hier(t.contexts, n);
    return a[0] === "+" ? plusTerm(n, F) : null; // round 3: a tag (and, in Mindwtr / SP modes, a project)
  }
  const TERM_CMP = { "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b, "=": (a, b) => a === b };
  /** energy:low|med|high. */
  function energyTerm(a, errors) {
    const m = a.match(/^energy:(\w+)$/); if (!m) return null;
    const e = ENERGY[m[1]]; if (!e) return refuse(errors, `Unknown energy '${m[1]}'. Use low, med or high.`);
    return t => t.energy === e || (e === "medium" && t.energy === "med");
  }
  /** time<=30, time>60, time=15, time:none; anything else that starts with time is an error and a text search. */
  function timeTerm(a, raw, F, errors) {
    const m = a.match(/^time\s*(<=|>=|<|>|=)\s*(\d+)$/), cmp = m && TERM_CMP[m[1]];
    // round 11 (MS To Do bug 1): "Include tasks that don't have a value set" keeps tasks without an estimate
    if (m) return t => (t.estimate ? cmp(t.estimate, +m[2]) : F.includeNulls);
    if (/^time\s*[:=]\s*none$/.test(a)) return t => !t.estimate; // no estimate yet
    if (/^time\b/.test(a)) errors.push(`Couldn't read '${raw.trim()}'. Use time<=30, time>60 or time=15.`);
    return null;
  }
  /** The day a planned: value names: today, tomorrow, 7d, 2w, 1m or a date; null when it is none of them. */
  function plannedValue(v, F) {
    if (v === "today") return F.T;
    const rel = v === "tomorrow" ? [0, 1, "d"] : /^(\d+)([dwm])$/.exec(v); if (!rel) return toDate(v) && v.length === 10 ? v : null;
    return ymd(rel[2] === "m" ? addM(F.today, +rel[1]) : addD(F.today, (rel[2] === "w" ? 7 : 1) * rel[1]));
  }
  /** planned:today · planned:tomorrow · planned:<=7d · planned:2026-11-20 · planned:none · planned:any */
  function plannedTerm(a, F, errors) {
    const m = a.match(/^planned:(<=|>=|<|>|=)?(.*)$/); if (!m) return null;
    const v = m[2].trim(); if (v === "none") return t => !t.planned; if (v === "any") return t => !!t.planned;
    const day = plannedValue(v, F), cmp = TERM_CMP[m[1] || "="]; if (!day) return refuse(errors, `Couldn't read the date '${v}' in planned:. Use today, tomorrow, 7d, 2w or 2026-01-15.`);
    return t => { const d = twDay(t.planned); return d ? cmp(d, day) : false; };
  }
  /** A single term of the trellis dialect (a: raw, trimmed and in lower case); one that is no filter term searches the text. */
  function trellisTerm(a, raw, F, errors) {
    if (TERM_WORDS[a]) return TERM_WORDS[a](F);
    if (STATUS_TOK[a]) { const st = STATUS_TOK[a]; return t => t.status === st; }
    const w = a.replace(/^search:\s*/, "").replace(/^"(.*)"$/, "$1");
    return countTerm(a, F) || sigilTerm(a, F) || energyTerm(a, errors) || timeTerm(a, raw, F, errors) || plannedTerm(a, F, errors) || (t => textOf(t).includes(w));
  }
  /** Compile a query of the trellis dialect (& | ! xor and parentheses around terms): {fn(task), errors, wantsDone}. */
  function compileTrellis(q, F) {
    const errors = [];
    const toks = []; let buf = "";
    const XOR = "\uE0F0"; // round 2: the word xor (outside quotes) is an operator at the level of |
    const filterish = isFilterQuery(q);
    // round 10 (Taskwarrior bug 2): inside a query with parentheses, and / or are operators too ("(paint or report)")
    q = opWords(q, filterish || /[()]/.test(q.replace(/"[^"]*"?/g, "")), XOR);
    for (const ch of q) { if ("()&|!".includes(ch) || ch === XOR) { if (buf.trim()) toks.push(buf.trim()); buf = ""; toks.push(ch); } else buf += ch; }
    if (buf.trim()) toks.push(buf.trim());
    let depth = 0;
    toks.forEach(t => { if (t === "(") depth++; if (t === ")") depth--; if (depth < 0) { errors.push("Unexpected closing parenthesis."); depth = 0; } });
    if (depth > 0) errors.push("Missing closing parenthesis.");
    let i = 0;
    const expr = () => { let n = term(); while (toks[i] === "|" || toks[i] === XOR) { const x = toks[i] === XOR; i++; const l = n, r = term(); n = x ? t => l(t) !== r(t) : t => l(t) || r(t); } return n; };
    const term = () => { let n = factor(); while (toks[i] === "&") { i++; const l = n, r = factor(); n = t => l(t) && r(t); } return n; };
    const factor = () => {
      const tk = toks[i];
      // round 3 (bug 4): an operator with nothing on one side is an error, not a condition that is always true
      if (tk === undefined || tk === "|" || tk === "&" || tk === XOR || tk === ")") { if (!errors.includes(DANGLING)) errors.push(DANGLING); return () => false; }
      if (tk === "!") { i++; const f = factor(); return t => !f(t); }
      if (tk === "(") { i++; const e = expr(); if (toks[i] === ")") i++; return e; }
      i++; return atom(tk || "");
    };
    const atom = raw => {
      const a = raw.trim().toLowerCase();
      if (!a || a === ")" || a === "&" || a === "|" || a === XOR) return () => true;
      const segs = filterish ? joinedTerms(raw.trim()) : [];
      if (segs.length > 1) { const fs = segs.map(x => atom(x)); return t => fs.every(f => f(t)); }
      if (/^#twbq\d+z$/.test(a)) { const ph = a.slice(1); return t => (t.tags || []).includes(ph); } // js/taskwarrior/urgency.js term placeholders, in every quick-add mode
      return twAtom(raw.trim(), F, errors) || todoistAtom(a, F, errors) || trellisTerm(a, raw, F, errors);
    };
    const fn = toks.length ? expr() : () => true;
    return { fn, errors, wantsDone: TW_WANTS_DONE.test(q) };
  }

  /* Taskwarrior / wave-11 "NOT x" (bug: it used to be read as the word "NOT"). Outside the Vikunja dialect (where
     "not in" is an operator) a bare upper-case NOT before a term becomes that dialect's negation: "!" when the query
     already uses the trellis operators & | !, otherwise "-" (Mindwtr exclude: NOT #tag, NOT project:X, NOT word). */
  function normalizeNot(q) {
    q = String(q == null ? "" : q);
    if (!/(?:^|[\s(])NOT\s+\S/.test(q) || dialect(q) === "vikunja") return q;
    const masked = q.replace(/"[^"]*"?/g, m => " ".repeat(m.length));
    const bang = /[&|!]/.test(masked.replace(/(?:^|[\s(])NOT(?=\s)/g, " "));
    let out = "", i = 0; const re = /(^|[\s(])NOT\s+(?=\S)/g; let m;
    while ((m = re.exec(masked))) {
      out += q.slice(i, m.index) + m[1] + (bang ? "!" : "-"); i = m.index + m[0].length;
      // round-2 bug 4: "-+OVERDUE" was a text search; the "-" dialect reads -OVERDUE (virtual tag) and -#tag (a tag)
      const plus = bang ? null : /^\+([\p{L}\p{N}_./-]+)/u.exec(q.slice(i));
      if (plus) { out += TW_VT.includes(plus[1]) ? "" : "#"; i += 1; }
    }
    return out + q.slice(i);
  }
  /* round 2: limit:N / limit:page caps a list after sorting (Taskwarrior's limit:); the term is taken out of the filter
     and the list views read it with Filter.limitOf (js/taskwarrior/virtual-tags-and-timers.js). */
  const LIMIT_RE = /(^|\s)limit:(\d{1,5}|page)(?=\s|$)/i;
  // round 3 (bug 12): limit:0, limit:-1 and limit:abc are errors with a message (they used to show nothing, or search the text)
  const LIMIT_BAD_RE = /(^|\s)limit:(\S*)(?=\s|$)/i;
  /** Take limit:N or limit:page out of a query: {limit, query[, error]}; limit:0 or a non-number gives an error and is
   * removed. */
  function limitOf(query) {
    const q = String(query == null ? "" : query); const m = LIMIT_RE.exec(q);
    const strip = re => q.replace(re, " ").replace(/\s+/g, " ").trim();
    if (m && +m[2] !== 0) return { limit: m[2].toLowerCase() === "page" ? "page" : +m[2], query: strip(LIMIT_RE) };
    if (m) return { limit: 0, query: strip(LIMIT_RE), error: "limit:0 would hide every row. Use limit:1 or more, or limit:page." };
    const bad = LIMIT_BAD_RE.exec(q.replace(/"[^"]*"?/g, x => " ".repeat(x.length)));
    if (bad) return { limit: null, query: strip(LIMIT_BAD_RE), error: `limit:${bad[2]} is not a number of rows. Use limit:1 or more, or limit:page.` };
    return { limit: null, query: q };
  }
  const withLimitError = (c, lim) => (lim.error ? Object.assign(c, { errors: [lim.error].concat(c.errors || []) }) : c);
  /** Filter.compile: compile a query in its dialect (limit:N applied; Todoist comma lists give one part per list) to
   * {dialect, errors, test[, parts, limit]}. test refuses deleted tasks, and done ones unless the query asks for them. */
  function compileQuery(query, ctx) {
    const lim = limitOf(query); if (lim.limit != null) return withLimitError(Object.assign(compileQuery(lim.query, ctx), { limit: lim.limit }), lim);
    if (lim.error) return withLimitError(compileQuery(lim.query, ctx), lim);
    const q = normalizeNot(query);
    const F = fctx(ctx);
    const d = dialect(q);
    // Todoist: "today, overdue" shows one list per comma-separated part (a Mindwtr "status:next,waiting" keeps its comma).
    if (d !== "vikunja" && q.includes(",")) {
      const parts = splitLists(q);
      if (parts.length > 1 && parts.every(Boolean) && (d === "trellis" || /,\s/.test(q))) {
        const cs = parts.map(p => Object.assign(compileQuery(p, ctx), { query: p }));
        return { dialect: d, errors: [].concat(...cs.map(c => c.errors)), wantsDeleted: cs.some(c => c.wantsDeleted), parts: cs.map(c => ({ query: c.query, test: c.test })), test: task => cs.some(c => c.test(task)) };
      }
    }
    const c = d === "vikunja" ? compileVikunja(q, F) : d === "mindwtr" ? compileMindwtr(q, F) : compileTrellis(q, F);
    const fn = c.fn, del = TW_WANTS_DEL.test(q);
    return {
      dialect: d,
      errors: c.errors,
      wantsDeleted: del, // callers that list tasks include the Trash when this is set
      test: task => {
        if (!task || (task.deletedAt && !del)) return false;
        if (!fn) return false;
        if (!c.wantsDone && !del && isDone(task)) return false;
        return !!fn(task);
      },
    };
  }
  const validate = (query, ctx) => compileQuery(query, ctx).errors;

  /* ---- Vikunja scoped search prefixes (search box): *label, +project, !3, plus free words ---- */
  const SCOPED_ANY = /(?:^|\s)(?:[*+](?:"[^"]+"|[^\s"])|![1-5](?=\s|$))/;
  /** Whether a trellis-dialect query uses Vikunja scoped prefixes: in vikunja mode any *label / +project / !n, else
   * only a query starting with *label or !1–!5. */
  function isScoped(q, mode) {
    q = String(q || "").trim();
    if (!q || dialect(q) !== "trellis") return false;
    if (mode === "vikunja") return SCOPED_ANY.test(q);
    return /^(?:\*(?:"[^"]+"|[^\s"])|![1-5](?=\s|$))/.test(q);
  }
  /** Compile a Vikunja scoped search (*label, +project with sub-projects or a name prefix, !priority, other words in
   * title, notes, comments or assignee) to {fn, errors}; an unknown project is an error. */
  function compileScoped(q, F) {
    const labels = [], projs = [], prios = [];
    const rest = String(q).replace(/(^|\s)([*+])(?:"([^"]+)"|(\S+))|(^|\s)!([1-5])(?=\s|$)/g, (m, s1, sig, quoted, word, s2, pr) => {
      if (pr) { prios.push(+pr); return " "; }
      const v = lc(quoted || word).trim(); if (!v) return m;
      (sig === "*" ? labels : projs).push(v); return " ";
    });
    const words = rest.toLowerCase().split(/\s+/).filter(Boolean);
    const projSets = projs.map(v => {
      let ids = projectIds(F, v);
      if (!ids.size) { const n = norm(v); Object.keys(F.projects).forEach(id => { if (norm(F.projects[id].name).startsWith(n)) projectIds(F, id).forEach(x => ids.add(x)); }); }
      return ids;
    });
    const errors = projSets.some(x => !x.size) ? [`No project matches "+${projs[projSets.findIndex(x => !x.size)]}".`] : [];
    const fn = t => labels.every(l => hier(t.tags, l) || (t.tags || []).some(x => lc(x).startsWith(l)))
      && projSets.every(ids => ids.has(t.projectId))
      && (!prios.length || prios.includes(t.priority || 0))
      && words.every(w => (textOf(t) + " " + lc(t.assignee)).includes(w));
    return { fn, errors, wantsDone: false };
  }
  /** Search-box query: Vikunja scoped prefixes when they apply (see isScoped), otherwise the filter dialects. */
  function compileSearch(query, ctx) {
    ctx = ctx || {};
    const lim = limitOf(query); if (lim.limit != null) return withLimitError(Object.assign(compileSearch(lim.query, ctx), { limit: lim.limit }), lim);
    if (lim.error) return withLimitError(compileSearch(lim.query, ctx), lim);
    query = normalizeNot(query);
    if (!isScoped(query, ctx.mode)) return compileQuery(query, ctx);
    const c = compileScoped(String(query), fctx(ctx));
    return { dialect: "vikunja-search", errors: c.errors, test: task => !!task && !task.deletedAt && !isDone(task) && !!c.fn(task) };
  }

  // Layers "filter:compile" / "filter:search" (CONTRACT.md section 5; none in Node); calls in this file use the plain functions
  const viaLayers = (n, f) => function () { const L = globalThis.Layers; return L ? L.run(n, f, arguments, this) : f.apply(this, arguments); };
  const FilterApi = { compile: viaLayers("filter:compile", compileQuery), search: viaLayers("filter:search", compileSearch), isScoped, validate, dialect, normalizeNot, limitOf, dateMath: (v, now, weekStart) => dateMath(v, fctx({ now, weekStart })), wildcard, setContext: fn => { planeContext = fn || null; }, setTasks: fn => { taskContext = fn || null; }, virtualTags: TW_VT.slice() };
  if (node) module.exports = { QuickAdd: require("./parse-quickadd.js"), Filter: FilterApi };
  return FilterApi;
})();
