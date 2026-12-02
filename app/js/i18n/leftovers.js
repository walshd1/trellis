/* Leftover strings in the UI language: repeat summaries, quick-add preview chips, the Quick add example (W9A: merged test hook; prefix w9a). */
"use strict";
const W9A = (() => {
  if (typeof window === "undefined") return {};
  const IT = LXP("w9a.");
  const W = window;
  const lang = () => { try { return (typeof I18n !== "undefined" && I18n.lang) || "en"; } catch (e) { return "en"; } };
  const isEn = () => /^en/.test(lang());
  const T = {}; // test hooks

  /* ======================================================================
     1. I18N LEFTOVERS
     ====================================================================== */
  const intlLang = () => { const l = lang(); return l === "zh-Hant" ? "zh-TW" : l; };
  /** The weekday name for day d (0 = Sunday) in the UI language, in the given Intl style; English abbreviations when
   * Intl fails. */
  const wdName = (d, style) => { try { return new Intl.DateTimeFormat(intlLang(), { weekday: style }).format(new Date(2023, 0, 1 + d)); } catch (e) { return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]; } };
  const listAnd = xs => { try { return new Intl.ListFormat(intlLang(), { type: "conjunction" }).format(xs); } catch (e) { return xs.join(", "); } };
  /** A YYYY-MM-DD date as a long date in the UI language; anything else is returned unchanged. */
  const longDate = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); if (!m) return String(s); try { return new Intl.DateTimeFormat(intlLang(), { dateStyle: "long" }).format(new Date(+m[1], +m[2] - 1, +m[3])); } catch (e) { return String(s); } };
  const ord = n => IT("r.ord", "{n}.", { n });
  /** Recur.describe in the UI language (English keeps the engine's own wording, which the server shares). */
  function describeL(rule) {
    if (!rule || !rule.freq) return "";
    const k = Math.max(1, +rule.interval || 1); const freq = ["hour", "day", "week", "month", "year"].includes(rule.freq) ? rule.freq : "day";
    let s = IT("r." + freq, { hour: "{count, plural, one {Every hour} other {Every # hours}}", day: "{count, plural, one {Every day} other {Every # days}}", week: "{count, plural, one {Every week} other {Every # weeks}}", month: "{count, plural, one {Monthly} other {Every # months}}", year: "{count, plural, one {Every year} other {Every # years}}" }[freq], { count: k });
    if (freq === "week" && (rule.byDay || []).length) {
      const ds = [...new Set(rule.byDay)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
      s = k === 1 && ds.join() === "1,2,3,4,5" ? IT("r.weekday", "Every weekday") : IT("r.onDays", "{rule} on {days}", { rule: s, days: ds.map(d => wdName(d, "short")).join(", ") });
    } else if (freq === "month") {
      if ((rule.byMonthDay || []).length) {
        const ds = [...new Set(rule.byMonthDay)].sort((a, b) => (a === -1 ? 99 : a) - (b === -1 ? 99 : b));
        s = IT("r.onMonthDays", "{rule} on the {days}", { rule: s, days: listAnd(ds.map(d => (d === -1 ? IT("r.lastDay", "last day") : ord(d)))) });
      } else if (rule.nthWeekday) {
        const { n, wd } = rule.nthWeekday;
        s = IT("r.onNth", "{rule} on the {nth} {weekday}", { rule: s, nth: n === -1 ? IT("r.last", "last") : ord(n), weekday: wdName(wd, "long") });
      } else if (rule.lastWeekdayOfMonth) s = IT("r.onLastWd", "{rule} on the last weekday", { rule: s });
      else if (rule.anchorDay) s = IT("r.onMonthDays", "{rule} on the {days}", { rule: s, days: rule.anchorDay >= 31 ? IT("r.lastDay", "last day") : ord(rule.anchorDay) });
    }
    if (rule.strategy === "fluid") s = IT("r.fluid", "{rule} after completion", { rule: s });
    if (rule.strategy === "defer") s += " · " + IT("r.defer", "defer from completion");
    const e = rule.ends;
    if (e && e.type === "on" && e.date) s += " · " + IT("r.until", "until {date}", { date: longDate(e.date) });
    if (e && e.type === "after") s += " · " + IT("r.times", "{count, plural, one {once} other {# times}}", { count: +e.count || 1 });
    return s;
  }
  if (typeof Recur !== "undefined" && Recur.describe && !Recur.describe._w9a) {
    const d0 = Recur.describe;
    const d1 = function (rule) { if (isEn()) return d0.apply(this, arguments); try { return describeL(rule); } catch (e) { return d0.apply(this, arguments); } };
    d1._w9a = true; d1.english = d0; Recur.describe = d1;
  }
  /** The repeat-unit option label (js/tasks/drawer.js recurEditor): "week" / "weeks" in the UI language. */
  const unitLabel = (u, n) => IT("u." + u, { hour: "{count, plural, one {hour} other {hours}}", day: "{count, plural, one {day} other {days}}", week: "{count, plural, one {week} other {weeks}}", month: "{count, plural, one {month} other {months}}", year: "{count, plural, one {year} other {years}}" }[u] || u, { count: Math.max(1, +n || 1) });
  /** " · occurrence 3 · then Nov 20, Nov 27" after the repeat summary (js/tasks/drawer.js). */
  const recurTail = (occN, dates) => (occN ? " · " + IT("r.occurrence", "occurrence {n}", { n: occN }) : "") + (dates && dates.length ? " · " + IT("r.then", "then {dates}", { dates: dates.join(", ") }) : "");

  /* Quick-add preview chips: labels built in parse.js (vendored, English) get the UI language here. */
  const CHIP_PREFIX = [["due", /^Deadline (.+)$/, "chipDeadline", "Deadline {when}"], ["planned", /^Planned (.+)$/, "chipPlanned", "Planned {when}"], ["start", /^Start (.+)$/, "chipStart", "Start {when}"], ["review", /^Review (.+)$/, "chipReview", "Review {when}"], ["person", /^Waiting for (.+)$/, "chipWaiting", "Waiting for {when}"]];
  /** A quick-add preview chip's label in the UI language: the "(new project)" suffix, and outside English the date
   * chips whose English prefix CHIP_PREFIX knows; other labels unchanged. */
  function chipLabel(ch) {
    const l = String(ch.label || "");
    if (ch.kind === "project") { const m = /^(.*) \(new project\)$/.exec(l); if (m) return IT("chipNewProj", "{name} (new project)", { name: m[1] }); }
    if (isEn()) return l;
    for (const [kind, re, key, fb] of CHIP_PREFIX) if (ch.kind === kind) { const m = re.exec(l); if (m) return IT(key, fb, { when: m[1] }); }
    return l;
  }
  Pipes.add("quickadd:chips", p => (!p || !p.chips ? p : Object.assign({}, p, { chips: p.chips.map(ch => Object.assign({}, ch, { label: chipLabel(ch) })) })));
  /** Settings → Quick add example line with a localised title and project name (the tokens stay as typed). */
  const qaExample = s => String(s || "").replace(/Launch/, () => IT("qaExProject", "Launch").replace(/\s+/g, "_")).replace(/^Call Ana/, () => IT("qaExTitle", "Call Ana"));

  addStyle(`
.w9a-small{font-size:12px}
.w9a-model{gap:6px}.w9a-model .ctl{flex:1;min-width:0}
.w9a-extra textarea{width:100%;font-family:var(--f-mono);font-size:12px;resize:vertical}
.w9a-trlang{max-width:170px}
`);

  const api = { describeL, unitLabel, recurTail, chipLabel, qaExample, test: T }; // js/ai/copilot.js, ramble.js and notes/mentions.js add theirs
  W.W9A = api;
  return api;
})();
if (typeof module !== "undefined") module.exports = W9A;
