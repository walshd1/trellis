/* Vendored from the Trellis app (js/core/parse-quickadd.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Quick-add parser and filter compiler, part 2 of 3, the quick-add parser (QuickAdd): one line or a pasted list in one
 * of six token styles (trellis, mindwtr, vikunja, todoist, superprod, ticktick) to task fields, chips and warnings;
 * parseDate, help, describeRule and the language words (addLangs). Clean-room implementation from public user
 * documentation only; the documented choices for ambiguous input are in js/core/parse.js's header.
 * Globals: QuickAdd. Node: module.exports = QuickAdd (js/core/parse.js exports it with Filter).
 * Loading: a classic script tag in index.html after js/core/parse-dates.js (also vendored by the server).
 * Tests: test/parse.test.js, test/parse-golden.test.js, test/startup-split.test.js, test/taskwarrior.test.js,
 * test/calendar-display-dates.test.js, test/todo-tt.smoke.js. */
const QuickAdd = (() => {
  "use strict";
  const node = typeof module !== "undefined";
  const {
    DPof, ENERGY, LOC_PATS, LOC_TPATS, LOC_WORDS, NUMW, PRIO, REP_END, REP_START, SP_HTIME, SP_TIME_RE, STATUS_LABEL,
    STATUS_TOK, TIME_WORDS, TPof, TW_BARE_REP, TW_VT, addD, addM, describeRule, escRe, firstOcc, fmtDur, fmtOffset,
    fmtWhen, hm, lc, makeCtx, matchEnd, matchStart, norm, pad, parseDatePhrase, resolveTimeOnly, ruleFromPhrase, sod,
    spDue, spLeadTime, toDate, toNum, twDur, twValue, ymd
  } = node ? require("./parse-dates.js") : ParseCore;

  /* ================= QuickAdd ================= */
  const TODOIST_P = { 1: 4, 2: 3, 3: 2, 4: 0 };
  const MW_PRIO = { low: 1, medium: 2, med: 2, high: 3, urgent: 4 };
  const UNIT_MIN = { m: 1, h: 60, d: 1440, w: 10080 };
  let ridN = 0;
  const rid = () => "rm" + Math.random().toString(36).slice(2, 8) + (ridN++).toString(36);
  const TOKCH = "/@#+!%*~^{";

  /** A duration ("1h30m", "1.5 hours", "45 min"; a bare number of minutes with allowBare) in whole minutes; null when
   * it does not parse or is not positive. */
  function parseDur(s, allowBare) {
    s = String(s).trim().toLowerCase();
    if (allowBare && /^\d+$/.test(s)) return +s || null;
    const m = /^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:in(?:ute)?s?)?)?$/.exec(s);
    if (!m || (!m[1] && !m[2])) return null;
    const v = Math.round((m[1] ? parseFloat(m[1]) * 60 : 0) + (m[2] ? +m[2] : 0));
    return v > 0 ? v : null;
  }


  /** A new rule with the personal defaults (parse options or S.settings): the strategy replaces "strict", the mode fills an unset one */
  function repeatDefaults(rule, opts) {
    opts = opts || {}; const s = opts.repeatStrategy || opts.defaultRepeatStrategy, m = opts.repeatMode || opts.defaultRepeatMode, o = Object.assign({}, rule);
    if (/^(strict|exact|fluid|defer)$/.test(s) && (o.strategy || "strict") === "strict") o.strategy = s;
    if (!o.mode && (m === "inPlace" || (m === "byDate" && o.strategy === "strict"))) o.mode = m;
    return o;
  }
  /** QuickAdd.parse: parse a quick-add line in the token style opts.mode (trellis, mindwtr, vikunja, todoist,
   * superprod, ticktick; see the header) against opts.projects, areas, people and settings. Returns {title, contexts,
   * tags, due, start, projectId or newProjectName, sectionId, areaId, priority, status, recurrence, reminders,
   * estimate, assignee, links, chips, warnings …}; tokens it uses leave the title. */
  function parse(text, opts) {
    opts = opts || {};
    const mode = ["trellis", "mindwtr", "vikunja", "todoist", "superprod", "ticktick"].includes(opts.mode) ? opts.mode : "trellis";
    const C = makeCtx(opts);
    // Sections store their heading as `title` (older data: `name`); read either.
    const projects = (opts.projects || []).map(p => (p && (p.sections || []).length ? Object.assign({}, p, { sections: p.sections.filter(Boolean).map(x => Object.assign({}, x, { name: x.title || x.name || "" })) }) : p));
    const areas = opts.areas || [], people = opts.people || [];
    const r = { title: "", contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] };
    text = String(text == null ? "" : text);

    // Vikunja: wrapping the whole input in quotes disables parsing.
    if (mode === "vikunja") {
      const q = /^\s*"([\s\S]*)"\s*$/.exec(text);
      if (q) { r.title = q[1].trim(); return r; }
    }

    // Escapes: \@ \# \+ \! \% \/ (and \* \~ \^ \{) keep the literal character.
    const esc = [];
    let s = " " + text.replace(/\\([@#+!%/*~^{])/g, (m, ch) => { esc.push(ch); return String.fromCharCode(0xe000 + esc.length - 1); }).replace(/[\r\n\t]+/g, " ") + " ";
    const restore = str => str.replace(/[-]/g, c => esc[c.charCodeAt(0) - 0xe000]);
    const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/; // Japanese/Chinese: cutting a word out of "牛乳を明日買う" leaves no gap
    const splice = (a, b) => { s = s.slice(0, a) + (C.cjk && CJK.test(s[a - 1] || "") && CJK.test(s[b] || "") ? "" : " ") + s.slice(b); };
    const warn = w => r.warnings.push(w);
    const take = (re, fn) => { s = s.replace(re, (...m) => (fn(m) === false ? m[0] : " ")); };
    const addCtx = c => { c = c.toLowerCase().replace(/^@/, "").replace(/(?<![./])[./]+$/, ""); if (c && !r.contexts.includes(c)) r.contexts.push(c); };
    const addTag = c => { if (TW_VT.includes(String(c).replace(/^[#+]/, ""))) { warn(`+${String(c).replace(/^[#+]/, "")} is a virtual tag; it is computed, not set`); return; } c = c.toLowerCase().replace(/^#/, "").replace(/(?<![./])[./]+$/, ""); if (c && !r.tags.includes(c)) r.tags.push(c); };
    const findBy = (list, name) => {
      const n = norm(name); if (!n) return null;
      return list.find(x => norm(x.name) === n) || null;
    };
    const findProjectPrefix = name => { const n = norm(name); if (!n) return null; return projects.find(p => norm(p.name) === n) || projects.find(p => norm(p.name).startsWith(n)) || null; };
    // round 3 (bug 8): a virtual-tag name after # or + (#OVERDUE, +OVERDUE) is refused with the same warning in every
    // quick-add mode, before any mode reads # or + as a tag or a project: it never becomes a tag or a new project
    take(/(?<=\s)[#+]([A-Z]{2,})(?=\s)/g, mm => { if (!TW_VT.includes(mm[1])) return false; warn(`+${mm[1]} is a virtual tag; it is computed, not set`); });
    let explicitDue = false, dueVal = null, repeatRule = null, pendingRem = [];
    const setDue = v => { dueVal = v; explicitDue = true; };

    // Greedy sigil names: "+Multi Word Project" matches the longest existing name.
    const takeGreedy = (sigil, names, onMatch, onSingle) => {
      const re = new RegExp(`(?<=\\s)${escRe(sigil)}(?=[^\\s"])`, "g");
      let m;
      while ((m = re.exec(s))) {
        const at = m.index, rest = s.slice(at + 1), low = rest.toLowerCase();
        let best = null;
        names.forEach(n => { const nl = n.toLowerCase(); if (low.startsWith(nl) && /^(?:$|[\s,;:!?)]|\.(?:\s|$))/.test(rest.slice(nl.length)) && (!best || n.length > best.length)) best = n; });
        const word = (rest.match(/^\S+/) || [""])[0].replace(/(?<![,;:!?.)])[,;:!?.)]+$/, "");
        let len = best ? best.length : 0;
        if (!best) { best = names.find(n => norm(n) === norm(word)) || null; len = word.length; }
        if (best) { onMatch(best); splice(at, at + 1 + len); re.lastIndex = at; continue; }
        if (word && onSingle(word) !== false) { splice(at, at + 1 + word.length); re.lastIndex = at; continue; }
        re.lastIndex = at + 1;
      }
    };

    // Round 10 (Todoist bug 2): "#Launch the club newsletter" names that whole project when it exists (longest name wins),
    // so its words don't stay in the title; a single word after # still matches a name by its start, below.
    const hashProject = () => takeGreedy("#", projects.filter(p => /\s/.test(p.name)).map(p => p.name), n => { r.projectId = findBy(projects, n).id; delete r.newProjectName; }, () => false);
    // Round 10 (Todoist bug 3): "+Ann" assigns "Ann Lee" when exactly one person's first name is Ann.
    const byFirstName = w => { const hits = people.filter(n => norm(String(n).split(/\s+/)[0]) === norm(w)); return hits.length === 1 ? hits[0] : null; };

    // ---- shared helpers for date-valued tokens ----
    // Longest run of up to 6 words right at the start of `after` that reads as a date phrase.
    const readDate = after => {
      const words = []; const wr = /\S+/g; let w;
      while ((w = wr.exec(after)) && words.length < 6) {
        if (words.length && TOKCH.includes(w[0][0])) break;
        if (!words.length && w.index > 0) break; // value must follow directly
        words.push({ end: w.index + w[0].length, text: w[0] });
      }
      for (let k = words.length; k >= 1; k--) {
        const v = parseDatePhrase(after.slice(0, words[k - 1].end).replace(/[,;]$/, ""), C);
        if (v) return { v, end: words[k - 1].end, first: words[0].text };
      }
      return { v: null, end: 0, first: words.length ? words[0].text : "" };
    };
    // "/key:" token followed by a quoted value, a name from `names` (longest wins) or one word (underscores = spaces).
    const takeNamed = (key, names, onValue) => {
      const re = new RegExp(`(?<=\\s)/${key}:`, "gi"); let m;
      while ((m = re.exec(s))) {
        const at = m.index, vStart = at + m[0].length, rest = s.slice(vStart);
        let val = null, len = 0;
        const q = /^"([^"]+)"/.exec(rest);
        if (q) { val = q[1].trim(); len = q[0].length; }
        else {
          const low = rest.toLowerCase(); let best = null;
          (names || []).forEach(n => { const nl = String(n).toLowerCase(); if (nl && low.startsWith(nl) && /^(?:$|[\s,;:!?)])/.test(rest.slice(nl.length)) && (!best || n.length > best.length)) best = n; });
          if (best) { val = best; len = best.length; }
          else { const w = (rest.match(/^\S+/) || [""])[0]; val = w.replace(/_/g, " "); len = w.length; }
        }
        if (!val) { re.lastIndex = vStart; continue; }
        const raw = s.slice(at, vStart + len);
        splice(at, vStart + len); re.lastIndex = at;
        onValue(val, raw);
      }
    };
    let sectionReq = null, plannedVal = null, deadlineVal = null;
    const repMods = { start: null, until: null, count: null, period: null };
    // Tokens shared by every mode: /section:Name, /planned:<date>, /template:Name, {deadline}.
    const commonTokens = () => {
      takeNamed("section", [].concat(...projects.map(p => (p.sections || []).map(x => x.name))), (val, raw) => { sectionReq = { name: val, raw }; });
      takeNamed("template", (opts.templates || []).map(x => x.name), (val, raw) => {
        const list = opts.templates;
        if (list) { const t = list.find(x => norm(x.name) === norm(val)) || list.find(x => norm(x.name).startsWith(norm(val))); if (t) { r.templateId = t.id; r.templateName = t.name; } else { warn(`Unknown template "${val}"`); r.__putBack = (r.__putBack || []).concat([raw]); } }
        else r.templateName = val;
      });
      let m;
      const plRe = /(?<=\s)\/planned:/gi;
      while ((m = plRe.exec(s))) {
        const at = m.index, vStart = at + m[0].length, got = readDate(s.slice(vStart));
        if (!got.v) { warn(`Couldn't read the planned date "${got.first}"`); plRe.lastIndex = vStart; continue; }
        plannedVal = got.v; splice(at, vStart + got.end); plRe.lastIndex = at;
      }
      // Todoist deadline: {march 30}
      take(/(?<=\s)\{([^{}]+)\}/g, mm => { const v = parseDatePhrase(mm[1].trim(), C); if (!v) { warn(`Couldn't read the deadline "${mm[1].trim()}"`); return false; } deadlineVal = v; });
    };
    // Trellis mode: ^<date> = planned date ("I plan to do it on", does not hide the task).
    const caretPlanned = () => {
      let m; const re = /(?<=\s)\^(?=\S)/g;
      while ((m = re.exec(s))) {
        const at = m.index, got = readDate(s.slice(at + 1));
        if (!got.v) { re.lastIndex = at + 1; continue; }
        plannedVal = got.v; splice(at, at + 1 + got.end); re.lastIndex = at;
      }
    };
    // Repeat modifiers (Todoist): "starting <date>", "until/ending <date>", "for N times", "for N weeks".
    const repeatModifiers = () => {
      if (!repeatRule) return;
      let m;
      const dRe = /(?<=\s)(starting|starts|beginning|until|till|ending|ends)\s+(?:(?:on|from)\s+)?(?=\S)/gi;
      while ((m = dRe.exec(s))) {
        const at = m.index, vStart = at + m[0].length, got = readDate(s.slice(vStart));
        if (!got.v || !got.v.date && !/^start|^begin/i.test(m[1])) { dRe.lastIndex = vStart; continue; }
        if (/^(start|begin)/i.test(m[1])) repMods.start = got.v; else repMods.until = ymd(got.v.date);
        splice(at, vStart + got.end); dRe.lastIndex = at;
      }
      take(new RegExp(`(?<=\\s)for\\s+(${NUMW})\\s+(?:times|occurrences|x)(?=[\\s,.;]|$)`, "gi"), mm => { const n = toNum(mm[1]); if (!n) return false; repMods.count = n; });
      take(new RegExp(`(?<=\\s)for\\s+(${NUMW})\\s+(days?|weeks?|months?|years?)(?=[\\s,.;]|$)`, "gi"), mm => { const n = toNum(mm[1]); if (!n) return false; repMods.period = { n, unit: mm[2].toLowerCase().replace(/s$/, "") }; });
    };

    // ---- Mindwtr /key:value commands (native in mindwtr, aliases in trellis) ----
    const mindwtrCommands = () => {
      // /note: rest up to next " /word" token or end
      let m;
      const noteRe = /(?<=\s)\/note:/i;
      while ((m = noteRe.exec(s))) {
        const start = m.index, after = s.slice(start + m[0].length);
        const nx = after.search(/\s\/[a-z]/i);
        const val = (nx < 0 ? after : after.slice(0, nx)).trim();
        r.notes = r.notes ? r.notes + "\n" + val : val;
        splice(start, start + m[0].length + (nx < 0 ? after.length : nx));
      }
      take(/(?<=\s)\/link:(\S+)(?=\s)/gi, mm => { r.links.push({ title: mm[1].replace(/^https?:\/\//i, "").replace(/\/$/, ""), url: mm[1] }); });
      const keyRe = /(?<=\s)\/(due|start|review|area|energy|priority|estimate|duration|remind-due|remind-start):/gi;
      while ((m = keyRe.exec(s))) {
        const key = m[1].toLowerCase(), start = m.index, vStart = start + m[0].length, after = s.slice(vStart);
        if (key === "due" || key === "start" || key === "review") {
          const got = readDate(after); // as /planned: reads it, so "/due:friday, then" works too
          if (!got.v) { warn(`Couldn't read the ${key} date "${got.first}"`); keyRe.lastIndex = vStart; continue; }
          if (key === "due") setDue(got.v);
          else if (key === "start") r.start = valStr(got.v, false, C);
          else r.reviewAt = valStr(got.v, false, C);
          splice(start, vStart + got.end); keyRe.lastIndex = start; continue;
        }
        const val = (after.match(/^\S+/) || [""])[0];
        let ok = true;
        if (key === "area") { const a = findBy(areas, val.replace(/_/g, " ")); if (a) r.areaId = a.id; else { warn(`Unknown area "${val}"`); ok = false; } }
        else if (key === "energy") { const e = ENERGY[val.toLowerCase()]; if (e) r.energy = e; else { warn(`Unknown energy "${val}" (use low, medium, high)`); ok = false; } }
        else if (key === "priority") { const p = MW_PRIO[val.toLowerCase()]; if (p) r.priority = p; else { warn(`Unknown priority "${val}" (use low, medium, high, urgent)`); ok = false; } }
        else if (key === "estimate" || key === "duration") { const d = parseDur(val, false); if (d) r.estimate = d; else { warn(`Couldn't read the estimate "${val}"`); ok = false; } }
        else { pendingRem.push({ kind: key, val, raw: m[0] + val }); }
        if (ok) { splice(start, vStart + val.length); keyRe.lastIndex = start; } else keyRe.lastIndex = vStart;
      }
    };
    const statusTokens = extra => {
      const words = Object.keys(STATUS_TOK).concat(extra || []).join("|");
      take(new RegExp(`(?<=\\s)\\/(${words})(?=\\s)`, "gi"), mm => {
        const v = mm[1].toLowerCase();
        if (v === "myday") r.myDay = ymd(C.today);
        else if (v === "focus") r.focused = true;
        else r.status = STATUS_TOK[v];
      });
    };
    // Repeat phrases anywhere ("every week", "daily", ...).
    const scanRepeat = () => {
      for (let i = 1; i < s.length; i++) {
        if (!/\s/.test(s[i - 1]) || /\s/.test(s[i])) continue;
        const m = REP_START.exec(s.slice(i));
        if (!m) continue;
        // the Taskwarrior frequency words count only at the end ("Pay rent quarterly", not "the quarterly report")
        if (TW_BARE_REP.test(m[0].trim()) && s.slice(i + m[0].length).trim()) continue;
        const rule = ruleFromPhrase(m[0]);
        if (rule) { repeatRule = rule; splice(i, i + m[0].length); return; }
      }
    };
    // Date and time phrases anywhere in the title.
    const scanDates = () => {
      if (!C.settings.detectDates) return;
      let date = null, time = null; const cuts = [];
      for (let i = 1; i < s.length; i++) {
        // Japanese/Chinese write no spaces, so date words may start anywhere (but not inside a Latin word or number).
        if (/\s/.test(s[i]) || (!/\s/.test(s[i - 1]) && (!C.cjk || /[A-Za-z0-9]/.test(s[i - 1])))) continue;
        const sub = s.slice(i);
        if (!date) { const d = matchStart(DPof(C), sub, C); if (d) { date = d.val; cuts.push([i, i + d.len]); i += d.len - 1; continue; } }
        if (!time) { const t = matchStart(TPof(C), sub, C); if (t) { time = t.val; cuts.push([i, i + t.len]); i += t.len - 1; continue; } }
      }
      // TickTick "Clean up date text" off: the recognised date words stay in the title (they still set the date).
      if (C.settings.cleanDates !== false || mode !== "ticktick") for (const [a, b] of cuts.reverse()) splice(a, b);
      if (!date && !time) return;
      if (explicitDue) return;
      setDue({ date: date ? date.date : null, time: time || (date && date.time) || null });
    };
    // Mindwtr: only a phrase at the very end of the text counts.
    const trailing = () => {
      if (!C.settings.detectDates || explicitDue) return;
      let work = s.trimEnd();
      let date = null, time = null, rep = null, cut = work.length;
      for (let k = 0; k < 4; k++) {
        if (!rep) {
          const m = REP_END.exec(work);
          if (m) { const rule = ruleFromPhrase(m[1]); if (rule) { rep = rule; work = work.slice(0, m.index + m[0].length - m[1].length).trimEnd(); cut = work.length; continue; } }
        }
        if (!time) { const t = matchEnd(TPof(C), work, C); if (t) { time = t.val; work = work.slice(0, t.start).trimEnd(); cut = work.length; continue; } }
        if (!date) { const d = matchEnd(DPof(C), work, C); if (d && !(d.val.time && time)) { date = d.val; work = work.slice(0, d.start).trimEnd(); cut = work.length; continue; } }
        break;
      }
      if (!date && !time && !rep) return;
      if (rep) repeatRule = rep;
      if (date || time) setDue({ date: date ? date.date : null, time: time || (date && date.time) || null });
      if (C.settings.cleanDates) s = s.slice(0, cut) + " ";
    };

    // ---- Super Productivity short syntax ----
    // Behaviour follows Super Productivity's short syntax (MIT, © Johannes Millan):
    // src/app/features/tasks/short-syntax.ts. Order: priority, time, due, project, tags.
    const superprod = () => {
      // p1/p2/p3 (lowercase, whole word, last wins) → priority 3/2/1
      take(/(?<=\s)p([1-3])(?=\s)/g, mm => { r.priority = { 1: 3, 2: 2, 3: 1 }[mm[1]]; });
      // time: "10m", "1h 30m" = estimate; "1h/2h" = spent today / estimate; "30m/" = spent today
      const tm = SP_TIME_RE.exec(s);
      if (tm) {
        const sum = str => Math.round(str.trim().split(/\s+/).filter(Boolean).reduce((a, x) => a + parseFloat(x) * (/h$/i.test(x) ? 60 : 1), 0));
        const slash = tm[0].includes("/");
        if (slash) { const v = sum(tm[1]); if (v > 0) r.timeSpentToday = v; if (tm[2]) { const e = sum(tm[2]); if (e > 0) r.estimate = e; } }
        else { const e = sum(tm[1]); if (e > 0) r.estimate = e; }
        splice(tm.index, tm.index + tm[0].length);
      }
      // due: "@…" up to the next + # @ ! ; an @ glued to a word (email) is ignored
      const dueRe = /(?<=\s)@([^+#@!]+)/g;
      let dm, dueTimeOnly = false;
      // A time-only token: "14:00", "2pm", "14h30" with nothing else
      const timeOnly = c => { const t = c.trim(); const h = SP_HTIME.exec(t); if (h && h[0].length === t.length) return `${pad(+h[1])}:${pad(+(h[2] || 0))}`; const lt = spLeadTime(t, C); return lt && lt.len === t.length ? lt.time : null; };
      while ((dm = dueRe.exec(s))) {
        const at = dm.index, content = dm[1];
        const got = spDue(content.trimEnd(), C);
        if (!got) { dueRe.lastIndex = at + 1; continue; }
        if (r.due) {
          // Second @ token (SP wiki: "@tomorrow @14:00"): merge a time into a date-only due date, or a date into a time-only one.
          const tOnly = timeOnly(content.slice(0, got.len));
          if (tOnly && r.due.length === 10) { r.due = r.due + "T" + tOnly; splice(at, at + 1 + got.len); }
          else if (dueTimeOnly && got.due && !tOnly) { r.due = got.due.slice(0, 10) + r.due.slice(10); dueTimeOnly = false; splice(at, at + 1 + got.len); }
          else dueRe.lastIndex = at + 1;
          continue;
        }
        if (got.rule) r.recurrence = got.rule;
        if (got.due) { r.due = got.due; dueTimeOnly = !!timeOnly(content.slice(0, got.len)); }
        splice(at, at + 1 + got.len);
        dueRe.lastIndex = at;
      }
      // +Project: existing projects only, at least 3 characters, shortest matching title wins
      const pm = /(?<=\s)\+(?!\s)((?:(?!(?<!\s)\s+(?:#|@|t?\d+[mh]\b)).)+)/.exec(s); // (?<!\s): the run of spaces is looked at once, from its start (fuzzing: seconds on long runs)
      if (pm) {
        const typed = pm[1].trimEnd();
        const list = projects.map(p => ({ p, words: p.name.trim().toLowerCase().split(/\s+/), sq: p.name.replace(/\s+/g, "").toLowerCase() })).sort((a, b) => a.p.name.length - b.p.name.length);
        const ends = [...typed.matchAll(/\S+/g)].map(x => x.index + x[0].length);
        const maxW = list.reduce((m, x) => Math.max(m, x.words.length), 0);
        const full = (x, w) => x.words.length === w.length && x.words.every((y, i) => y === w[i]);
        const part = (x, w) => w.length === 1 ? x.sq.startsWith(w[0]) : w.length <= x.words.length && w.every((y, i) => i === w.length - 1 ? x.words[i].startsWith(y) : x.words[i] === y);
        const find = fn => { for (let n = Math.min(ends.length, maxW); n > 0; n--) { const t = typed.slice(0, ends[n - 1]); if (t.replace(/\s+/g, "").length < 3) continue; const w = t.toLowerCase().split(/\s+/); const x = list.find(y => fn(y, w)); if (x) return { x, t }; } return null; };
        const hit = find(full) || find(part);
        if (hit) { r.projectId = hit.x.p.id; splice(pm.index, pm.index + 1 + hit.t.length); }
      }
      // #tag (no spaces, not glued to a word, not numeric-only)
      take(/(?<=\s)#([^+#@!\s]+)/g, mm => { if (/^\d+$/.test(mm[1])) return false; addTag(mm[1]); });
    };

    /* Round 10 (Taskwarrior gap 8): Taskwarrior attribute syntax in every quick-add mode, as `trellis add` reads it:
       project:Name (underscores = spaces; "Home.Garden" = Garden under Home), due:<date> (a deadline: the due date in every
       mode), priority:H|M|L (pri: too). A line that uses one of them is a Taskwarrior line, so "+word" is a tag there in
       every mode; without them, + keeps its meaning in the mode (project in Mindwtr, assignee in Todoist …). TickTick has
       no other use for +, so +word is a tag there always. */
    const twAttrTokens = () => {
      let tw = false;
      take(/(?<=\s)(?:project|proj):("[^"]+"|\S+)(?=\s)/gi, mm => {
        const v = mm[1].replace(/^"|"$/g, "").replace(/_/g, " ").trim(); if (!v) return false;
        const segs = v.split("."); const leaf = segs[segs.length - 1];
        const chain = segs.length > 1 ? projects.find(x => norm(x.name) === norm(leaf) && (!segs[segs.length - 2] || norm((projects.find(y => y.id === x.parentId) || {}).name || "") === norm(segs[segs.length - 2]))) : null;
        const pj = findBy(projects, v) || chain;
        if (pj) { r.projectId = pj.id; delete r.newProjectName; } else r.newProjectName = segs.length > 1 ? leaf : v;
        tw = true;
      });
      take(/(?<=\s)due:(\S+)(?=\s)/gi, mm => { const got = readDate(mm[1].replace(/_/g, " ")); if (!got.v) { warn(`Couldn't read the due date "${mm[1]}"`); return false; } deadlineVal = got.v; tw = true; });
      take(/(?<=\s)(?:priority|pri):(h|m|l|high|medium|med|low|none)?(?=\s)/gi, mm => { r.priority = { h: 3, high: 3, m: 2, med: 2, medium: 2, l: 1, low: 1, none: 0 }[lc(mm[1] || "none")]; tw = true; });
      if (tw || mode === "ticktick") take(/(?<=\s)\+([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
    };
    twAttrTokens();
    commonTokens();
    /* One function per dialect: its own tokens after the shared ones above (CORE-04 step 5). */
    const DIALECT = {
      /** Mindwtr: /key:value commands, status words, quoted names, +Project (a new one when unknown), !Area, %person,
       *  @context, #tag, and a date only at the very end. */
      mindwtr() {
        mindwtrCommands();
        statusTokens();
        // Quoted names: +"X" !"X" @"x" #"x" %"X"
        take(/(?<=\s)([+!@#%])"([^"]+)"(?=[\s,;:!?.)]|$)/g, mm => {
          const v = mm[2].trim();
          if (mm[1] === "+") { const p = findBy(projects, v); if (p) r.projectId = p.id; else r.newProjectName = v; }
          else if (mm[1] === "!") { const a = findBy(areas, v); if (a) r.areaId = a.id; else { warn(`Unknown area "${v}"`); return false; } }
          else if (mm[1] === "@") addCtx(v);
          else if (mm[1] === "#") addTag(v);
          else r.assignee = v;
        });
        // A +Name that matches no project names a new one (Mindwtr capture creates it on save); a single word unless quoted.
        takeGreedy("+", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; delete r.newProjectName; }, w => { if (!/^\p{L}/u.test(w) || r.projectId || r.newProjectName) return false; r.newProjectName = w; });
        takeGreedy("!", areas.map(a => a.name), n => { r.areaId = findBy(areas, n).id; }, w => { if (!/^\p{L}/u.test(w)) return false; warn(`Unknown area "${w}"`); return false; });
        takeGreedy("%", people, n => { r.assignee = n; }, w => { r.assignee = w; });
        take(/(?<=\s)@([\p{L}\p{N}_\-/.]+)/gu, mm => addCtx(mm[1]));
        take(/(?<=\s)#([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
        trailing();
      },
      /** Trellis: the Mindwtr commands as aliases, #Project, @context, +tag, p1-p4, * starred, ~estimate, w:person
       *  (waiting), status words, !energy, r: reminders, ^planned, repeats and dates anywhere. */
      trellis() {
        mindwtrCommands();
        hashProject();
        if (!r.projectId) take(/(?<=\s)#([^\s#@+]+)/, mm => { const p = findProjectPrefix(mm[1]); if (p) r.projectId = p.id; else r.newProjectName = mm[1].replace(/_/g, " "); });
        take(/(?<=\s)@([\p{L}\p{N}_\-/]+)/gu, mm => addCtx(mm[1]));
        take(/(?<=\s)\+([\p{L}\p{N}_\-/]+)/gu, mm => addTag(mm[1]));
        take(/(?<=\s)[pP]([1-4])(?=\s)/, mm => { r.priority = TODOIST_P[mm[1]]; });
        take(/(?<=\s)\*(?=\s)/, () => { r.starred = true; });
        take(/(?<=\s)~(\S+)(?=\s)/g, mm => { const d = parseDur(mm[1], true); if (d) { r.estimate = d; return; } warn(`Couldn't read the estimate "~${mm[1]}"`); return false; });
        take(/(?<=\s)w(?:aiting)?:(\S+)(?=\s)/i, mm => { r.assignee = mm[1].replace(/_/g, " "); r.status = "waiting"; });
        statusTokens(["myday", "focus"]);
        take(/(?<=\s)!(low|med|medium|high)(?=\s)/i, mm => { r.energy = ENERGY[mm[1].toLowerCase()]; });
        take(/(?<=\s)r:(\S+)(?=\s)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1], raw: mm[0] }); });
        caretPlanned();
        scanRepeat();
        repeatModifiers();
        scanDates();
      },
      /** Vikunja: *label, +project (known ones only), @assignee (one), !1-!5, repeats ("exact" by default) and dates. */
      vikunja() {
        take(/(?<=\s)\*"([^"]+)"/g, mm => addTag(mm[1].trim()));
        take(/(?<=\s)\*([^\s"*]+)/g, mm => addTag(mm[1]));
        take(/(?<=\s)\+"([^"]+)"/g, mm => { const p = findBy(projects, mm[1]); if (p) r.projectId = p.id; else { warn(`Unknown project "${mm[1]}"`); return false; } });
        takeGreedy("+", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; }, w => { warn(`Unknown project "${w}"`); return false; });
        take(/(?<=\s)@([^\s@]+)/g, mm => { if (r.assignee) { warn(`Only one assignee is supported; ignored "${mm[1]}"`); return; } r.assignee = mm[1]; });
        take(/(?<=\s)!([1-5])(?=\s)/, mm => { r.priority = +mm[1]; });
        scanRepeat();
        // Vikunja's default repeat mode adds the interval to the task's current dates ("exact").
        if (repeatRule && repeatRule.strategy !== "fluid" && !/^(strict|exact|fluid|defer)$/.test(opts.repeatStrategy)) repeatRule = Object.assign({}, repeatRule, { strategy: "exact" });
        repeatModifiers();
        scanDates();
      },
      /** Super Productivity: !deadline, then its short syntax (superprod above). */
      superprod() {
        // SP "!deadline" (opt-in in SP): "!friday" sets a hard deadline separate from the @ date.
        { let m; const re = /(?<=\s)!(?=\S)/g; while ((m = re.exec(s))) { const at = m.index, got = readDate(s.slice(at + 1)); if (!got.v) { re.lastIndex = at + 1; continue; } deadlineVal = got.v; splice(at, at + 1 + got.end); re.lastIndex = at; } }
        superprod();
      },
      /** TickTick: ~List, ^Section, !priority, #tag, a time range, repeats and dates. */
      ticktick() {
        // TickTick smart recognition (behaviour from TickTick's help): ~List, ^Section, #tag, !high/!medium/!low/!none,
        // natural dates and times, and a time range ("3pm-4pm", "15:00-16:30") that blocks the time on the calendar.
        take(/(?<=\s)~"([^"]+)"/g, mm => { const p = findBy(projects, mm[1]); if (p) r.projectId = p.id; else { warn(`Unknown list "${mm[1]}"`); return false; } });
        takeGreedy("~", projects.map(p => p.name), n => { r.projectId = findBy(projects, n).id; }, w => { warn(`Unknown list "${w}"`); return false; });
        {
          const secs = r.projectId ? ((projects.find(x => x.id === r.projectId) || {}).sections || []).map(x => Object.assign({ pid: r.projectId }, x)) : [].concat(...projects.map(p => (p.sections || []).map(x => Object.assign({ pid: p.id }, x))));
          takeGreedy("^", secs.map(x => x.name), n => { const hits = secs.filter(x => x.name === n); if (hits.length === 1 || r.projectId) { r.sectionId = hits[0].id; r.projectId = hits[0].pid; } else warn(`Section "${n}" exists in several lists; add the list too`); }, w => { warn(`Unknown section "${w}"`); return false; });
        }
        take(/(?<=\s)!(high|medium|med|low|none)(?=\s)/gi, mm => { r.priority = { high: 3, medium: 2, med: 2, low: 1, none: 0 }[mm[1].toLowerCase()]; });
        take(/(?<=\s)#([\p{L}\p{N}_\-/.]+)/gu, mm => addTag(mm[1]));
        const TM = "(\\d{1,2})(?:[:.](\\d{2}))?\\s*(am|pm|a|p)?", TM1 = "(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s*(am|pm|a|p))?";
        take(new RegExp(`(?<=\\s)(?:from\\s+)?${TM1}\\s*(?:-|–|to|until)\\s*${TM}(?=[\\s,.;]|$)`, "gi"), mm => {
          const [, h1, m1, a1, h2, m2, a2] = mm;
          if (!a1 && !a2 && !m1 && !m2) return false; // "2-3" stays text
          const to24 = (h, ap) => { h = +h; if (!ap) return h; ap = ap[0].toLowerCase(); return ap === "p" ? (h % 12) + 12 : h % 12; };
          let s1 = to24(h1, a1 || a2) * 60 + +(m1 || 0); const s2 = to24(h2, a2 || a1) * 60 + +(m2 || 0);
          if (!a1 && a2 && s1 >= s2) s1 -= 12 * 60; // "11-1pm" → 11am to 1pm
          if (s1 < 0 || s2 > 24 * 60 || s2 <= s1 || +h1 > 24 || +h2 > 24) return false;
          r.__range = [s1, s2];
        });
        scanRepeat();
        repeatModifiers();
        scanDates();
      },
      /** Todoist: #Project and /Section, @label, +person, p1-p4, ! reminders, "for 45 min", repeats and dates. */
      todoist() {
        hashProject();
        if (!r.projectId) take(/(?<=\s)#([^\s#@+]+)/, mm => { const p = findProjectPrefix(mm[1]); if (p) r.projectId = p.id; else r.newProjectName = mm[1].replace(/_/g, " "); });
        // "/Section" after "#Project": only names of that project's sections count (other "/words" stay in the title).
        if (r.projectId) { const pj = projects.find(x => x.id === r.projectId); const secs = (pj && pj.sections) || []; if (secs.length) takeGreedy("/", secs.map(x => x.name), n => { r.sectionId = (secs.find(x => x.name === n) || {}).id; }, () => false); }
        take(/(?<=\s)@([\p{L}\p{N}_\-/]+)/gu, mm => addTag(mm[1]));
        takeGreedy("+", people, n => { r.assignee = n; }, w => { r.assignee = byFirstName(w) || w.replace(/_/g, " "); });
        take(/(?<=\s)[pP]([1-4])(?=\s)/, mm => { r.priority = TODOIST_P[mm[1]]; });
        // Reminders: "!3pm", "!15:30", "!30 min before", "!1h before" (before the task's time)
        take(/(?<=\s)!(\d+)\s*(m|mins?|minutes?|h|hrs?|hours?|d|days?)(\s+before)?(?=[\s,.;]|$)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1] + mm[2][0].toLowerCase(), raw: mm[0], before: true }); });
        take(/(?<=\s)!(\d{1,2}(?::\d{2})?\s*(?:am|pm)|\d{1,2}:\d{2})(?=[\s,.;]|$)/gi, mm => { pendingRem.push({ kind: "r", val: mm[1].replace(/\s+/g, "").toLowerCase(), raw: mm[0] }); });
        // Duration: "for 45 min", "for 1h", "for 1h 30m" (sets the estimate)
        take(/(?<=\s)for\s+(\d+(?:\.\d+)?\s*(?:h|hrs?|hours?|m|mins?|minutes?)(?:\s*\d+\s*(?:m|mins?|minutes?))?)(?=[\s,.;]|$)/gi, mm => { const d = parseDur(mm[1].replace(/(?<!\s)\s+(?=[a-z])/gi, ""), false); if (!d) return false; r.estimate = d; });
        scanRepeat();
        repeatModifiers();
        scanDates();
      },
    };
    DIALECT[mode]();

    // ---- what the tokens say together ----
    if (repeatRule) r.recurrence = repeatRule;
    if (r.recurrence) r.recurrence = repeatDefaults(r.recurrence, opts);
    const dates = { dueVal, repeatRule, repMods, deadlineVal, plannedVal };
    setDueDate(r, dates, C);
    if (repeatRule) setRepeatEnd(r, repMods, C);
    setPlannedDate(r, dates, mode, opts, C);
    if (sectionReq) resolveSection(r, sectionReq, projects);
    if (r.__range) blockTime(r, C);
    const putBack = remindersOf(r, pendingRem, C);
    if (r.__putBack) { putBack.push(...r.__putBack); delete r.__putBack; }
    r.title = restore((s + " " + putBack.join(" ")).replace(/\s+/g, " ").trim());
    if (r.notes != null) r.notes = restore(r.notes);
    r.links.forEach(l => { l.url = restore(l.url); l.title = restore(l.title); });
    r.contexts = r.contexts.map(restore); r.tags = r.tags.map(restore);
    if (r.assignee) r.assignee = restore(r.assignee);

    r.chips = chipsOf(r, projects, areas, deadlineVal, C).concat(r.chips);
    return r;
  }

  /** A typed date and time ({date, time}) as a field value; withDefault: with the default due time when it has none. */
  function valStr(v, withDefault, C) {
    const date = v.date || resolveTimeOnly(v.time, C), time = v.time || (withDefault && C.settings.defaultDueTime) || null;
    return ymd(date) + (time ? "T" + time : "");
  }
  /** A field value as {date, time}. */
  const whenOf = s => ({ date: sod(toDate(s)), time: s.length > 10 ? s.slice(11, 16) : null });
  /** The due date: the typed one, or the first day of the repeat. */
  function setDueDate(r, { dueVal, repeatRule: rule, repMods: { start } }, C) {
    if (dueVal && rule && !dueVal.date && dueVal.time) { // a time only: the first occurrence at that time that is still ahead
      let d = firstOcc(rule, C.today);
      if (ymd(d) === ymd(C.today) && dueVal.time <= hm(C.now)) d = firstOcc(rule, addD(C.today, 1));
      r.due = ymd(d) + "T" + dueVal.time;
    } else if (dueVal) r.due = valStr(dueVal, true, C);
    else if (rule && start) { // "every monday starting dec 1": the first occurrence on or after the start date
      const sd = start.date || resolveTimeOnly(start.time, C);
      r.due = valStr({ date: rule.freq === "hour" ? sd : firstOcc(rule, sd), time: start.time || null }, true, C);
    } else if (rule) {
      let d = firstOcc(rule, C.today), time = null;
      if (rule.freq === "hour") { const h = C.now.getHours() + 1; if (h > 23) d = addD(C.today, 1); time = `${pad(h % 24)}:00`; }
      r.due = valStr({ date: d, time }, true, C);
    }
  }
  /** When a repeat ends: "for 5 times", "until mar 1" or "for 2 weeks" (counted from the due date). */
  function setRepeatEnd(r, { until, count, period }, C) {
    if (!until && !count && !period) return;
    const rr = r.recurrence = Object.assign({}, r.recurrence);
    if (count) { rr.ends = { type: "after", count }; rr.occurrence = 1; return; }
    if (until) { rr.ends = { type: "on", date: until }; return; }
    const base = toDate((r.due || ymd(C.today)).slice(0, 10)), { n, unit } = period;
    const end = unit === "day" ? addD(base, n) : unit === "week" ? addD(base, 7 * n) : addM(base, unit === "month" ? n : 12 * n);
    rr.ends = { type: "on", date: ymd(addD(end, -1)) };
  }
  /** The planned date. A deadline token ({date} in every mode, !date in superprod) is the due date, and an ordinary date then
   *  becomes the planned one. Todoist's ordinary date and Super Productivity's @date are "do dates" (or as opts.plainDate
   *  says): planned too, unless the task repeats, because repeats advance the due date. */
  function setPlannedDate(r, { dueVal, deadlineVal, plannedVal }, mode, opts, C) {
    const todoist = mode === "todoist", isDoDate = /^(due|planned)$/.test(opts.plainDate) ? opts.plainDate === "planned" : todoist || mode === "superprod";
    if (deadlineVal) {
      if (r.due && !plannedVal) plannedVal = toDate(r.due) && whenOf(r.due);
      r.due = valStr(deadlineVal, true, C);
    } else if (isDoDate && !plannedVal && r.due && !r.recurrence) { plannedVal = todoist && dueVal ? dueVal : whenOf(r.due); delete r.due; }
    if (plannedVal) r.planned = valStr(plannedVal, todoist, C);
  }
  /** TickTick's time range (r.__range: minutes of the day): start and end on the typed day (today if none); the task is due that day. */
  function blockTime(r, C) {
    const [a, b] = r.__range, day = r.due ? r.due.slice(0, 10) : ymd(C.today), at = m => `${day}T${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    delete r.__range; r.start = at(a); r.end = at(b); r.estimate = b - a; r.due = day;
  }

  /** The section a /section: token names (req {name, raw}): within r's project, or the one project that has a section of
   *  that name (the name in full first, then by its start). Sets r.sectionId (and r.projectId); otherwise a warning and
   *  the token goes back into the title. */
  function resolveSection(r, sectionReq, projects) {
    const warn = w => r.warnings.push(w);
    const want = norm(sectionReq.name), secsOf = p => (p && p.sections) || [];
    const pick = list => list.find(x => norm(x.name) === want) || list.find(x => norm(x.name).startsWith(want));
    if (r.projectId) { const sec = pick(secsOf(projects.find(p => p.id === r.projectId))); if (sec) r.sectionId = sec.id; else { warn(`Unknown section "${sectionReq.name}" in this project`); r.__putBack = (r.__putBack || []).concat([sectionReq.raw]); } }
    else {
      let hits = []; projects.forEach(p => { const sec = secsOf(p).find(x => norm(x.name) === want); if (sec) hits.push([p, sec]); });
      if (!hits.length) projects.forEach(p => { const sec = secsOf(p).find(x => norm(x.name).startsWith(want)); if (sec) hits.push([p, sec]); });
      if (hits.length === 1) { r.projectId = hits[0][0].id; r.sectionId = hits[0][1].id; }
      else { warn(hits.length ? `Section "${sectionReq.name}" exists in several projects; add the project too` : `Unknown section "${sectionReq.name}"`); r.__putBack = (r.__putBack || []).concat([sectionReq.raw]); }
    }
  }
  /** The reminders the tokens asked for (pending: {kind: "r" | "remind-due" | "remind-start", val, raw, before?}), added to
   *  r.reminders against r's due, planned or start time (warnings for those that cannot apply). → the raw tokens to put
   *  back into the title */
  function remindersOf(r, pendingRem, C) {
    const warn = w => r.warnings.push(w);
    const dueTimed = r.due && r.due.length > 10, startTimed = r.start && r.start.length > 10;
    const putBack = [];
    for (const p of pendingRem) {
      if (p.kind === "r") {
        const v = p.val.toLowerCase(); let m;
        if (v === "due") { if (!dueTimed) warn("r:due needs a due date with a time"); r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: 0 }); continue; }
        if ((m = /^(\d+)([mhdw])$/.exec(v))) {
          const off = +m[1] * UNIT_MIN[m[2]];
          if (dueTimed) r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: -off });
          else if (p.before && r.planned && r.planned.length > 10) { const t = new Date(toDate(r.planned).getTime() - off * 60000); r.reminders.push({ id: rid(), type: "abs", at: ymd(t) + "T" + hm(t) }); } // Todoist "!30 min before" a dated (planned) task
          else { const t = new Date(C.now.getTime() + off * 60000); r.reminders.push({ id: rid(), type: "abs", at: ymd(t) + "T" + hm(t) }); }
          continue;
        }
        const t = matchStart(TPof(C), v, C);
        if (t && t.len === v.length) {
          let day = r.due ? toDate(r.due.slice(0, 10)) : r.planned ? toDate(r.planned.slice(0, 10)) : resolveTimeOnly(t.val, C);
          r.reminders.push({ id: rid(), type: "abs", at: ymd(day) + "T" + t.val });
          continue;
        }
        warn(`Couldn't read the reminder "${p.raw.trim()}"`); putBack.push(p.raw); continue;
      }
      const m = /^(\d+)([mhdw])$/i.exec(p.val);
      if (p.kind === "remind-due") {
        if (!m) { warn(`Couldn't read the due reminder "${p.val}"`); putBack.push(p.raw); continue; }
        const off = +m[1] * UNIT_MIN[m[2].toLowerCase()];
        if (off === 0) { r.chips.push({ kind: "remind", label: "No due reminder" }); continue; }
        if (off > 10080) { warn("Due reminders can be at most 7 days before"); putBack.push(p.raw); continue; }
        if (!dueTimed) { warn("/remind-due needs a due date with a time"); putBack.push(p.raw); continue; }
        r.reminders.push({ id: rid(), type: "rel", anchor: "due", offsetMin: -off });
      } else {
        if (m && +m[1] === 0) { r.chips.push({ kind: "remind", label: "No start reminder" }); continue; }
        if (!m || m[2].toLowerCase() !== "m" || ![5, 15, 30, 60].includes(+m[1])) { warn("Start reminders can be 5, 15, 30 or 60 minutes (e.g. /remind-start:30m)"); putBack.push(p.raw); continue; }
        if (!startTimed) { warn("/remind-start needs a start date with a time"); putBack.push(p.raw); continue; }
        r.reminders.push({ id: rid(), type: "rel", anchor: "start", offsetMin: -+m[1] });
      }
  }

    return putBack;
  }
  /** The chips of a parsed task r, in a fixed order (project, area, section, dates, repeat, …, notes, links); deadlineVal:
   *  the deadline token's date, when the due date came from one (its chip then reads "Deadline …"). */
  function chipsOf(r, projects, areas, deadlineVal, C) {
    const ch = [];
    const nameOf = (list, id) => (list.find(x => x.id === id) || {}).name;
    if (r.projectId) ch.push({ kind: "project", label: nameOf(projects, r.projectId) });
    if (r.newProjectName) ch.push({ kind: "project", label: `${r.newProjectName} (new project)` });
    if (r.areaId) ch.push({ kind: "area", label: nameOf(areas, r.areaId) });
    if (r.sectionId) { const pj = projects.find(p => p.id === r.projectId); const sec = pj && (pj.sections || []).find(x => x.id === r.sectionId); if (sec) ch.push({ kind: "section", label: "/" + sec.name }); }
    if (r.due) ch.push({ kind: "due", label: (deadlineVal ? "Deadline " : "") + fmtWhen(r.due, C) });
    if (r.planned) ch.push({ kind: "planned", label: "Planned " + fmtWhen(r.planned, C) });
    if (r.start) ch.push({ kind: "start", label: "Start " + fmtWhen(r.start, C) });
    if (r.reviewAt) ch.push({ kind: "review", label: "Review " + fmtWhen(r.reviewAt, C) });
    if (r.recurrence) { const e = r.recurrence.ends || {}; ch.push({ kind: "repeat", label: describeRule(r.recurrence) + (e.type === "on" ? `, until ${fmtWhen(e.date, C)}` : e.type === "after" ? `, ${e.count} times` : "") }); }
    if (r.templateName) ch.push({ kind: "template", label: "Template: " + r.templateName });
    if (r.priority != null) ch.push({ kind: "priority", label: PRIO[r.priority] || String(r.priority) });
    if (r.starred) ch.push({ kind: "starred", label: "Important" });
    if (r.myDay) ch.push({ kind: "myday", label: "My Day" });
    if (r.focused) ch.push({ kind: "focused", label: "Focus" });
    r.contexts.forEach(c => ch.push({ kind: "context", label: "@" + c }));
    r.tags.forEach(c => ch.push({ kind: "tag", label: "#" + c }));
    if (r.assignee) ch.push({ kind: "person", label: (r.status === "waiting" ? "Waiting for " : "") + r.assignee });
    if (r.estimate) ch.push({ kind: "estimate", label: fmtDur(r.estimate) });
    if (r.timeSpentToday) ch.push({ kind: "spent", label: "Spent today " + fmtDur(r.timeSpentToday) });
    if (r.energy) ch.push({ kind: "energy", label: r.energy[0].toUpperCase() + r.energy.slice(1) + " energy" });
    r.reminders.forEach(m => ch.push({ kind: "remind", label: m.type === "abs" ? fmtWhen(m.at, C) : m.offsetMin === 0 ? `At ${m.anchor} time` : `${fmtOffset(m.offsetMin)} before ${m.anchor}` }));
    if (r.status && !(r.status === "waiting" && r.assignee)) ch.push({ kind: "status", label: STATUS_LABEL[r.status] });
    if (r.notes) ch.push({ kind: "note", label: r.notes.length > 30 ? r.notes.slice(0, 29) + "…" : r.notes });
    r.links.forEach(l => ch.push({ kind: "link", label: l.title }));
    return ch;
  }

  /* ---------- batch ---------- */
  const MARKER = /^(?:[-*•]\s+|\d+[.)]\s+|\[[ xX]?\]\s+)+/;
  /** Parse pasted text as several tasks: one per non-empty line (list markers removed), indentation making subtasks
   * ({line, depth, parent, parsed}). In mindwtr mode text with a blank line is one task. */
  function parseBatch(text, opts) {
    opts = opts || {};
    const raw = String(text || "").replace(/\r\n?/g, "\n");
    if (opts.mode === "mindwtr") {
      const lines = raw.split("\n");
      const nonEmpty = lines.map(l => l.trim().replace(MARKER, "").trim()).filter(Boolean);
      if (!nonEmpty.length) return [];
      if (/\n[ \t]*\n/.test(raw.trim())) { const line = nonEmpty.join(" "); return [{ line, depth: 0, parent: null, parsed: parse(line, opts) }]; }
      // otherwise one task per line; indentation still makes subtasks (a Trellis feature in every token style)
    }
    const out = [], stack = []; // stack of {indent, index}
    raw.split("\n").forEach(l => {
      if (!l.trim()) return;
      const lead = l.match(/^[ \t]*/)[0];
      const indent = lead.replace(/\t/g, "    ").length;
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      const depth = stack.length, parent = depth ? stack[stack.length - 1].index : null;
      const line = l.trim().replace(MARKER, "").trim();
      if (!line) return;
      stack.push({ indent, index: out.length });
      out.push({ line, depth, parent, parsed: parse(line, opts) });
    });
    return out;
  }

  /* ---------- help ---------- */
  const DATE_HELP = [
    ["today · tomorrow · friday · next week", "Due date (also: tonight, this weekend, later this week, next month, end of month)"],
    ["in 3 days · in two weeks · in an hour", "Relative due date"],
    ["Feb 17 · 17th · 2026-03-15 · 26.06. · 17/02/2026", "Specific date"],
    ["at 5pm · 17:00", "Time of day"],
    ["every day · every 2 weeks · every mon, thu · every 15th · every last friday", "Repeat (add “after completion” to repeat from completion)"],
    ["every! 3 days", "Repeat counted from the completion date"],
    ["… starting dec 1 · until mar 1 · for 5 times", "When a repeat starts and ends"],
  ];
  const COMMON_HELP = [
    ["/section:Name · /section:\"Two words\"", "Section of the project"],
    ["/planned:friday", "Planned date (when you plan to do it; doesn't hide the task)"],
    ["{march 30}", "Deadline (due); an ordinary date then becomes the planned date"],
    ["/template:Name", "Create from a saved template"],
  ];
  /** The quick-add help rows [token, meaning] for a token style (mode); the date and shared rows come last. */
  function help(mode) {
    if (mode === "ticktick") return TICKTICK_HELP.concat(DATE_HELP, COMMON_HELP);
    if (mode === "mindwtr") return [
      ["@context · @work/meetings · @\"two words\"", "Context (nested with /)"],
      ["#tag · #\"two words\"", "Tag"],
      ["+Project · +Multi Word · +\"Project\"", "Existing project (longest name wins)"],
      ["!Area · !\"Area Name\" · /area:Name", "Area"],
      ["%Person · %\"Full Name\"", "Assigned to"],
      ["/due:friday · /due:tomorrow 3pm", "Due date"],
      ["/start:monday · /review:next week", "Start / review date"],
      ["/remind-due:1d · /remind-start:30m", "Reminder before a timed due/start (0m = off)"],
      ["/priority:low|medium|high|urgent", "Priority"],
      ["/energy:low|medium|high", "Energy"],
      ["/estimate:45m · /estimate:1h30m", "Time estimate (alias /duration:)"],
      ["/note:text", "Description (up to the next /command)"],
      ["/link:https://…", "Attach a link"],
      ["/inbox /next /waiting /someday /reference /done /archived", "Status"],
      ["… Jun 23 6pm", "A date at the very end becomes the due date"],
      ["\\@ \\# \\+ \\! \\% \\/", "Keep the symbol as text"],
    ].concat(COMMON_HELP);
    if (mode === "vikunja") return [
      ["*label · *\"multi word\"", "Label (created if missing)"],
      ["+Project · +\"Office Move\"", "Existing project"],
      ["@user", "Assignee"],
      ["!1 … !5", "Priority (1 low – 5 do now)"],
    ].concat(DATE_HELP, [["\"Whole title in quotes\"", "Skip parsing"], ["Indent lines", "Subtasks when adding several lines"]], COMMON_HELP);
    if (mode === "superprod") return [
      ["10m · 1h 30m · t30m", "Time estimate"],
      ["1h/2h · 30m/", "Time spent today / estimate"],
      ["@tomorrow · @friday · @4pm · @14h30 · @tomorrow 19:00", "Due date and time"],
      ["@2monday", "The second Monday from today"],
      ["@daily 6am · @every friday · @every 2 weeks · @every 15th · @every weekday", "Repeat"],
      ["#tag", "Tag"],
      ["+Pro", "Existing project (3+ characters, shortest match wins)"],
      ["p1 · p2 · p3", "Priority (p1 = high)"],
      ["!friday", "Deadline (the @ date then becomes the planned date)"],
    ].concat(COMMON_HELP);
    if (mode === "todoist") return [
      ["#Project", "Project (created if missing)"],
      ["@label", "Label"],
      ["+person", "Assignee"],
      ["p1 · p2 · p3 · p4", "Priority (p1 = urgent)"],
      ["#Project /Section", "Section of that project"],
      ["for 45 min · for 1h", "Duration (time estimate)"],
    ].concat(DATE_HELP, COMMON_HELP);
    return [
      ["#Project", "Project (prefix match, new if unknown)"],
      ["@context", "Context"],
      ["+label", "Tag"],
      ["p1 · p2 · p3 · p4", "Priority (p1 = urgent)"],
      ["*", "Important"],
      ["~30m · ~2h", "Time estimate"],
      ["!low · !med · !high", "Energy"],
      ["w:Name", "Waiting for someone"],
      ["/next /someday /ref /waiting /inbox", "Status"],
      ["/myday", "Add to My Day"],
      ["r:9am · r:30m · r:due", "Reminder"],
      ["^friday · ^tomorrow 3pm", "Planned date"],
      ["/due:… /start:… /note:… /priority:…", "Mindwtr-style commands also work"],
    ].concat(DATE_HELP, COMMON_HELP);
  }

  const TICKTICK_HELP = [
    ["~List", "List (project)"],
    ["^Section", "Section of the list"],
    ["#tag", "Tag"],
    ["!high · !medium · !low · !none", "Priority"],
    ["tomorrow 3pm · next fri", "Date and time"],
    ["3pm-4pm · 15:00-16:30", "Time range: start and end on that day"],
    ["every monday · daily", "Repeat"],
  ];
  /** Parse a whole date field value (every Taskwarrior form too) to "YYYY-MM-DD[THH:MM]", or null; extra.baseDue for
   * relative forms like due-3d. */
  const parseDate = (text, now, settings, extra) => { // a whole value (date fields): every Taskwarrior form counts; extra.baseDue for "due-3d"
    const C = makeCtx(Object.assign({ now, settings, whole: true }, extra || {}));
    const v = parseDatePhrase(text, C);
    if (!v) return null;
    return ymd(v.date || resolveTimeOnly(v.time, C)) + (v.time ? "T" + v.time : "");
  };

  /** Add date words / time phrases per language ({words, times}: js/core/parse-langs.js) and drop the cached patterns. */
  const addLangs = d => { Object.assign(LOC_WORDS, (d && d.words) || {}); Object.assign(TIME_WORDS, (d && d.times) || {}); Object.keys(LOC_PATS).forEach(k => delete LOC_PATS[k]); Object.keys(LOC_TPATS).forEach(k => delete LOC_TPATS[k]); };
  /* Node (the tests, the server's vendored copy): the words are in the file next to this one. */
  if (node) { try { addLangs(require("./parse-langs.js")); } catch (e) { /* not vendored: English only */ } }
  const QuickAddApi = { addLangs, hasLangs: () => Object.keys(LOC_WORDS).length > 0, parse, parseBatch, help, parseDate, describeRule, repeatDefaults, twDate: (text, now, settings, extra) => twValue(text, makeCtx(Object.assign({ now, settings, whole: true }, extra || {}))), twDuration: twDur };
  if (node) module.exports = QuickAddApi;
  return QuickAddApi;
})();
