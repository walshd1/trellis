"use strict";
/* Trellis: formula property (docs/benchmarks/GAPS-INDUSTRY.md row T20).
 *
 * What it is: a property type whose value is worked out from other fields of the same task. The formula is text kept
 * on the property (new field `formula`): {Property name} reads a value, with numbers, "text", + - * / %, & to join
 * text, = != < <= > >=, and / or / not, brackets, and the functions if, round, floor, ceil, abs, min, max, sum, len,
 * lower, upper, empty, days and today. A value that is missing gives an empty result; a division by zero gives an empty
 * result. The formula is read by a small parser written for it: nothing is ever run as code.
 * {Name} is a property of the task's project by name (without case), else one of the task's own fields: Title, Status,
 * Priority, Estimate (minutes), Time spent (minutes), Points, Assignee, Start, End, Due, Created, Completed (dates as
 * YYYY-MM-DD). A choice reads as its name, several choices as their names joined by ", ", a checkbox as true or false.
 * A formula may read another formula; one that leads back to itself is an error. A number too large to hold gives an
 * empty result; joined text is cut at MAX_TEXT characters.
 * What loads it: the Lazy group "database" (js/projects/database.js; eager "idle"), so it is no start-up code. Registers
 * the property type "formula", an AFDB.pmExtras entry (the Formulas block of the property manager) and the action afx-set.
 * API: AFDB.formula.calc(text, get) → {value, error: null | {key, vars}} (get(name) → the value, or undefined when no
 * such name); AFDB.formula.value(task, property) → the value or null; AFDB.formula.errorText(error) → the message.
 * Tests: test/industry-gaps.smoke.js (IG-20), test/industry-gaps.test.js (IGU-14).
 */
(function () {
  const { html } = HtmlTag; // js/core/html-tag.js, loaded before any Lazy group's files
  const T = LXP("afx."), H = AFDB._h;
  /** A formula error: key names the message (errorText), vars fill it in. */
  const fail = (key, vars) => { throw { fx: true, key, vars: vars || {} }; };
  const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|"((?:[^"\\]|\\.)*)"|\{([^{}]+)\}|([A-Za-z_][A-Za-z0-9_]*)|(<=|>=|!=|[-+*\/%&=<>(),]))/y;
  /** Split a formula into tokens: {t: "num" | "str" | "ref" | "id" | "op", v}. */
  function tokens(src) {
    const out = [], s = String(src || ""); let i = 0;
    while (i < s.length) {
      if (/^\s*$/.test(s.slice(i))) break;
      TOKEN.lastIndex = i; const m = TOKEN.exec(s); if (!m) fail("syntax", { at: s.slice(i).trim().slice(0, 12) });
      i = TOKEN.lastIndex;
      out.push(m[1] != null ? { t: "num", v: +m[1] } : m[2] != null ? { t: "str", v: m[2].replace(/\\(.)/g, "$1") } : m[3] != null ? { t: "ref", v: m[3].trim() } : m[4] != null ? { t: "id", v: m[4].toLowerCase() } : { t: "op", v: m[5] });
    }
    return out;
  }
  const LEVELS = [["or"], ["and"], ["=", "!=", "<", "<=", ">", ">="], ["&"], ["+", "-"], ["*", "/", "%"]];
  const MAX_DEPTH = 100, MAX_TERMS = 1500, MAX_TEXT = 10000;
  /** Read a formula into a tree (at most MAX_DEPTH brackets, signs and calls deep, so that no formula overflows the stack): ["num", n] | ["str", s] | ["ref", name] | ["call", fn, args] | ["un", op, a] | ["bin", op, a, b]. */
  function parse(src) {
    const tk = tokens(src); let i = 0, deep = 0; if (tk.length > MAX_TERMS) fail("syntax", { at: String(tk[MAX_TERMS].v).slice(0, 12) });
    const peek = () => tk[i], isOp = v => !!tk[i] && (tk[i].t === "op" || tk[i].t === "id") && tk[i].v === v;
    const want = v => { if (!isOp(v)) fail(tk[i] ? "syntax" : "end", { at: tk[i] ? String(tk[i].v) : "" }); i++; };
    const level = n => {
      if (n === LEVELS.length) return unary();
      let a = level(n + 1);
      for (;;) { const op = LEVELS[n].find(isOp); if (!op) return a; i++; a = ["bin", op, a, level(n + 1)]; if (n === 2) return a; }
    };
    const unary = () => { if (++deep > MAX_DEPTH) fail("syntax", { at: tk[i] ? String(tk[i].v).slice(0, 12) : "" }); const e = signed(); deep--; return e; };
    const signed = () => { if (isOp("-") || isOp("not")) { const op = tk[i++].v; return ["un", op, unary()]; } return primary(); };
    const primary = () => {
      const t = peek(); if (!t) fail("end");
      i++;
      if (t.t === "num" || t.t === "str" || t.t === "ref") return [t.t, t.v];
      if (t.t === "op" && t.v === "(") { const e = level(0); want(")"); return e; }
      if (t.t === "id" && (t.v === "true" || t.v === "false")) return ["bool", t.v === "true"];
      if (t.t === "id" && isOp("(")) { i++; const args = []; if (!isOp(")")) do args.push(level(0)); while (isOp(",") && ++i); want(")"); return ["call", t.v, args]; }
      return fail("syntax", { at: String(t.v) });
    };
    const tree = level(0); if (i < tk.length) fail("syntax", { at: String(tk[i].v) });
    return tree;
  }
  const none = v => v == null || v === "";
  /** A value as a number: null when it is missing; an error when it is text that is not a number. */
  const num = v => { if (none(v)) return null; if (typeof v === "boolean") return v ? 1 : 0; const n = typeof v === "number" ? v : +String(v).trim(); if (!isFinite(n)) fail("num", { v: String(v).slice(0, 20) }); return n; };
  const text = v => (v == null ? "" : typeof v === "boolean" ? (v ? "true" : "false") : String(v));
  const truthy = v => !(none(v) || v === false || v === 0);
  /** A value as a day number (days since 1970): a time in ms or a YYYY-MM-DD text; null when missing; an error when it is neither. */
  const day = v => { if (none(v)) return null; const d = typeof v === "number" && v > 1e11 ? v : Date.parse(String(v).slice(0, 10) + "T00:00:00Z"); if (!isFinite(d)) fail("date", { v: String(v).slice(0, 20) }); return Math.floor(d / 864e5); };
  const nums = a => a.map(num).filter(n => n != null);
  /** A one-number function f as a formula function; with round, a second argument gives the decimal places (0 to 10). */
  const one = (f, round) => a => { const n = num(a[0]); if (n == null) return null; const k = Math.pow(10, round ? Math.max(0, Math.min(10, num(a[1]) || 0)) : 0); return f(n * k) / k; };
  const FN = {
    round: one(Math.round, true), floor: one(Math.floor), ceil: one(Math.ceil), abs: one(Math.abs),
    min: a => { const n = nums(a); return n.length ? Math.min(...n) : null; }, max: a => { const n = nums(a); return n.length ? Math.max(...n) : null; },
    sum: a => nums(a).reduce((x, y) => x + y, 0), len: a => text(a[0]).length, lower: a => text(a[0]).toLowerCase(), upper: a => text(a[0]).toUpperCase(),
    empty: a => none(a[0]), today: () => today(), days: a => { const x = day(a[0]), y = day(a[1]); return x == null || y == null ? null : y - x; },
  };
  const CMP = { "=": (a, b) => a === b, "!=": (a, b) => a !== b, "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };
  const MATH = { "+": (a, b) => a + b, "-": (a, b) => a - b, "*": (a, b) => a * b, "/": (a, b) => (b ? a / b : null), "%": (a, b) => (b ? a % b : null) };
  /** Work out a tree; get(name) gives a {Name}'s value (undefined: no such name). */
  function run(n, get) {
    const go = x => run(x, get);
    switch (n[0]) {
      case "num": case "str": case "bool": return n[1];
      case "ref": { const v = get(n[1]); if (v === undefined) fail("name", { name: n[1] }); return v; }
      case "un": { const a = go(n[2]); if (n[1] === "not") return !truthy(a); const x = num(a); return x == null ? null : -x; }
      case "call": {
        if (n[1] === "if") return truthy(go(n[2][0] || ["bool", false])) ? (n[2][1] ? go(n[2][1]) : null) : n[2][2] ? go(n[2][2]) : null;
        if (!Object.prototype.hasOwnProperty.call(FN, n[1])) fail("fn", { name: n[1] });
        return FN[n[1]](n[2].map(go));
      }
      default: {
        const op = n[1];
        if (op === "and") return truthy(go(n[2])) && truthy(go(n[3]));
        if (op === "or") return truthy(go(n[2])) || truthy(go(n[3]));
        const a = go(n[2]), b = go(n[3]);
        if (op === "&") return (text(a) + text(b)).slice(0, MAX_TEXT);
        if (CMP[op]) { const both = typeof a === "number" || typeof b === "number"; if (none(a) || none(b)) return op === "=" ? none(a) && none(b) : op === "!=" ? none(a) !== none(b) : false; return both ? CMP[op](num(a), num(b)) : CMP[op](text(a).toLowerCase(), text(b).toLowerCase()); }
        const x = num(a), y = num(b); if (x == null || y == null) return null;
        const r = MATH[op](x, y); return r == null ? null : Math.round(r * 1e10) / 1e10;
      }
    }
  }
  const TREES = new Map();
  /** A formula's value for get, with any error instead of a throw; an empty formula is an empty value. */
  function calc(src, get) {
    const s = String(src || "").trim(); if (!s) return { value: null, error: null };
    try { let tree = TREES.get(s); if (!tree) { tree = parse(s); if (TREES.size > 500) TREES.clear(); TREES.set(s, tree); } const v = run(tree, get); return { value: v === "" || v === undefined || (typeof v === "number" && !isFinite(v)) ? null : v, error: null }; }
    catch (e) { if (e && e.fx) return { value: null, error: { key: e.key, vars: e.vars } }; throw e; }
  }
  /** A date as YYYY-MM-DD: a time in ms, or the first ten characters of a date text; null when there is none. */
  const ymd = v => (v ? (typeof v === "number" ? new Date(v).toISOString() : String(v)).slice(0, 10) : null);
  const OWN = { title: t => t.title || "", status: t => t.status || "", priority: t => t.priority || 0, estimate: t => (t.estimate ? +t.estimate : null), "time spent": t => (t.timeSpent ? Math.round(t.timeSpent / 60) : null), points: t => (t.points == null || t.points === "" ? null : +t.points),
    assignee: t => t.assignee || "", start: t => ymd(t.start), end: t => ymd(t.end), due: t => ymd(t.due), created: t => ymd(t.createdAt), completed: t => ymd(t.completedAt) };
  /** A property's value as a formula sees it: a choice by its name, several joined, a date as YYYY-MM-DD, a date range's start. */
  function plain(t, f, seen) {
    if (f.type === "formula") return valueOf(t, f, seen);
    const v = H.getV(t, f); if (H.isEmpty(v)) return f.type === "checkbox" ? false : null;
    if (typeof v === "number" || typeof v === "boolean") return v;
    if (f.type === "select") return (H.optOf(f, v) || {}).name || "";
    if (f.type === "multi") return [].concat(v).map(id => (H.optOf(f, id) || {}).name).filter(Boolean).join(", ");
    if (f.type === "date") return ymd(v);
    if (f.type === "daterange") return ymd(v.start);
    if (f.type === "created" || f.type === "modified") return ymd(v);
    try { return H.typeOf(f).text ? H.typeOf(f).text(v, f, t) : String(v); } catch (e) { return ""; }
  }
  /** The outcome of property f's formula for task t: {value, error}; seen holds the formulas being worked out (a loop is an error)
   *  and, as .done, the values already worked out for this cell: a chain of formulas that each read the one before twice took
   *  twice as long with every step. */
  function outcome(t, f, seen) {
    const fields = H.fieldsOf(H.projOf(t)), stack = /** @type {any} */ (new Set(seen)); stack.add(f.id); stack.done = (seen && seen.done) || new Map();
    return calc(f.formula, name => { const k = name.toLowerCase(), p = fields.find(x => String(x.name || "").trim().toLowerCase() === k);
      if (p) { if (stack.has(p.id)) fail("loop"); return plain(t, p, stack); }
      return Object.hasOwn(OWN, k) ? OWN[k](t) : undefined; });
  }
  /** Inside another formula an error carries on (the outer formula reports it); for a cell it is an empty value. */
  function valueOf(t, f, seen) {
    if (seen && seen.done && seen.done.has(f.id)) return seen.done.get(f.id);
    const r = outcome(t, f, seen || new Set()); if (r.error && seen) fail(r.error.key, r.error.vars);
    if (seen && seen.done) seen.done.set(f.id, r.value); return r.value;
  }
  const MSG = { syntax: ["The formula can't be read near “{at}”.", "at"], end: ["The formula ends too soon."], name: ["There is no property named “{name}”.", "name"], fn: ["There is no function named “{name}”.", "name"], num: ["“{v}” is not a number.", "v"], date: ["“{v}” is not a date.", "v"], loop: ["The formula refers to itself."] };
  const errorText = e => (e && MSG[e.key] ? T("e." + e.key, MSG[e.key][0], e.vars) : "");
  AFDB.formula = { calc, value: (t, f) => valueOf(t, f), errorText };
  AFDB.registerType("formula", { label: () => T("type", "Formula"), icon: "ƒ", computed: true, calc: "number", value: (t, f) => valueOf(t, f),
    text: (v, f) => (typeof v === "number" ? H.fmtNum(v, f) : v === true ? "✓" : v == null || v === false ? "" : String(v)),
    compare: (a, b) => (typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b))) });
  AFDB.pmExtras.push(p => {
    const list = H.fieldsOf(p).filter(f => f.type === "formula"); if (!list.length) return "";
    const sample = all().find(t => t.projectId === p.id);
    return String(html`<div class="afx-box"><div class="lbl">${T("title", "Formulas")}</div><p class="muted afx-help">${T("help", "Write {Property name} to read a value. Use + - * / and brackets, & to join text, comparisons, and functions such as if(a > b, x, y), round(x, 2), min, max, days(start, end) and today().")}</p>
      ${list.map(f => { const err = sample && f.formula ? outcome(sample, f, new Set()).error : f.formula ? calc(f.formula, () => 0).error : null;
        return html`<label class="lbl afx-row">${f.name}<input class="ctl" data-act-change="afx-set" data-v="${p.id}" data-x="${f.id}" value="${f.formula || ""}" placeholder="{Cost} * 1.2" spellcheck="false" autocomplete="off"></label>${err ? html`<p class="afx-err" role="alert" data-afx-err="${f.id}">${errorText(err)}</p>` : ""}`; })}</div>`);
  });
  ACT["afx-set"] = el => {
    const p = S.projects[el.dataset.v], f = p && H.fieldsOf(p).find(x => x.id === el.dataset.x && x.type === "formula"); if (!f) return;
    p.fields = H.fieldsOf(p).map(x => (x === f ? Object.assign({}, f, { formula: el.value.trim().slice(0, 2000) }) : x)); saveProject(p);
    el.blur(); // before the dialog is drawn again: removing the focused field would fire its blur in the middle of the redraw (as vset does)
    ACT["afd-pm-open"](el); renderBody();
  };
  addStyle(`.afx-box{margin-top:14px;border-top:1px solid var(--line);padding-top:10px}.afx-help{font-size:12.5px;margin:2px 0 8px}.afx-row{margin-top:8px}.afx-row input{font-family:var(--mono,monospace)}.afx-err{color:var(--p1);font-size:12.5px;margin:4px 0 0}`);
})();
