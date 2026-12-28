/* Trellis i18n extras (languages.js): interface languages, right-to-left layout, locale-aware dates and numbers,
 * first day of the week from the language, and a time-zone setting.
 * Module notes (the rest of this comment, moved for the start-up weight): CONTRACT.md, i18n chapter, "Module notes kept out of start-up files".
 * Loads at start-up (index.html, after js/i18n/i18n.js); global Languages (LANGS, CODES, preload, ensure, sync, resolve, locale,
 * weekStartFor, translateLiterals, lits, wallNowTz, pickerHTML, regionHTML …) plus tzWallNow and ixLangPickerHTML; wraps
 * I18n.setLanguage / languages, Date#toLocale*String (cached formatters), QuickAdd's parsers and ACT fl-change. Other languages'
 * catalogues load on first use (ensure). ACT: px-lang, ix-tz, ix-ws. Registers: Hooks render:before / render:after,
 * SETTINGS_SECTIONS ix-region (Appearance), a MutationObserver for the literal fallback. Node: requiring it gives Languages.
 * Tests: test/i18n-extra.test.js, test/i18n-extra.smoke.js, test/i18n-extra.build.test.js, test/perf-w11p.smoke.js. */
"use strict";
const Languages = (() => {
  /** Translate key k with vars v, or fill the English fallback fb (key itself when no fallback) when the catalogue has
   * no entry or I18n is missing. */
  const IX = (k, fb, v) => { let r = null; try { if (typeof I18n !== "undefined") r = I18n.t(k, v); } catch (e) { /* missing catalogue */ } return r && r !== k ? r : String(fb == null ? k : fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
  /** [code, Intl locale, direction, native name]; the "lang.<code>" keys win when a catalogue has them. */
  const LANGS = [["en", "en", "ltr", "English"], ["es", "es", "ltr", "Español"], ["de", "de", "ltr", "Deutsch"], ["fr", "fr", "ltr", "Français"], ["pt-BR", "pt-BR", "ltr", "Português (Brasil)"], ["ar", "ar", "rtl", "العربية"],
    ["it", "it", "ltr", "Italiano"], ["nl", "nl", "ltr", "Nederlands"], ["pl", "pl", "ltr", "Polski"], ["ja", "ja", "ltr", "日本語"], ["zh-CN", "zh-CN", "ltr", "简体中文"], ["ko", "ko", "ltr", "한국어"],
    ["ru", "ru", "ltr", "Русский"], ["tr", "tr", "ltr", "Türkçe"], ["fa", "fa", "rtl", "فارسی"],
    ["zh-Hant", "zh-TW", "ltr", "繁體中文"], ["hi", "hi", "ltr", "हिन्दी"], ["vi", "vi", "ltr", "Tiếng Việt"], ["uk", "uk", "ltr", "Українська"],
    ["cs", "cs", "ltr", "Čeština"], ["sv", "sv", "ltr", "Svenska"], ["da", "da", "ltr", "Dansk"], ["hu", "hu", "ltr", "Magyar"],
    ["id", "id", "ltr", "Bahasa Indonesia"], ["th", "th", "ltr", "ไทย"], ["el", "el", "ltr", "Ελληνικά"], ["ro", "ro", "ltr", "Română"],
    ["he", "he", "rtl", "עברית"], ["bg", "bg", "ltr", "Български"], ["fi", "fi", "ltr", "Suomi"]];
  const nativeName = c => (LANGS.find(l => l[0] === c) || [])[3] || c;
  const CODES = LANGS.map(l => l[0]);
  const CATS = {}; // __keys: shared key list; code: values in that order (embedded copy of locales/<code>.json), joined by newlines
  /* ix-catalogues:begin (written by scripts/i18n-embed.js; the catalogues are not embedded: see ensure()) */
  CATS.__fetch = true; CATS.__script = true; // locales/<code>.json on first use; locales/<code>.js where fetch() cannot read it
  /* ix-catalogues:end */
  const loaded = {};
  const hasI18n = () => typeof I18n !== "undefined";
  /** Load and register a catalogue the first time it is needed (wave 11): English is built into i18n.js;
   * every other language loads on demand, so the page no longer parses a 7 MB script at start.
   *  - Node (tests, scripts): read app/locales/<code>.json synchronously.
   *  - A catalogue already on the page (CATS[code] embedded by an older build, or window.TrellisLocales[code] from a
   *    locales/<code>.js script) is registered at once.
   *  - Otherwise fetch locales/<code>.json (web/PWA/desktop/mobile builds and the claude.ai artifact, which publishes
   *    locales/*.json beside the page); where fetch() cannot read it (a file:// page, or fetch refused) load the generated
   *    locales/<code>.js with a script tag (CATS.__script; the builds drop it). Then re-render.
   * Until it arrives (or if it cannot be loaded) strings fall back to English. preload() lets start-up wait for it. */
  const fetching = {};
  const LANG_HINT = "trellis-lang-v1"; let hinted = null;
  /** Remember the language this device showed (localStorage hint) so the next start can begin loading its catalogue
   * early. */
  function rememberLang(code) { if (hinted === code) return; hinted = code; try { if (typeof localStorage !== "undefined") localStorage.setItem(LANG_HINT, code); } catch (e) { /* private mode */ } }
  /** Embedded values escape backslashes and line breaks (scripts/i18n-embed.js esc()). */
  const unesc = v => (v.indexOf("\\") < 0 ? v : v.replace(/\\(\\|n)/g, (m, c) => (c === "n" ? "\n" : "\\")));
  const G = typeof window !== "undefined" ? window : typeof globalThis !== "undefined" ? globalThis : {};
  /** In Node only (tests, scripts): read app/locales/<code>.json synchronously; null in a browser or when the file is
   * missing. */
  const nodeCat = code => {
    if (typeof window !== "undefined" || typeof require !== "function" || typeof __dirname !== "string") return null;
    try { const fs = require("fs"), p = require("path"); const f = p.join(__dirname, "..", "..", "locales", code + ".json"); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; } catch (e) { return null; }
  };
  /** A fetched catalogue arrived: register it, drop the literal map, and when it is the current language re-render
   * everything. Returns the code. */
  function arrived(code, cat) {
    loaded[code] = true; I18n.register(code, cat); litMap = null;
    if (I18n.lang === code) { applied = null; pendingFull = true; rerender(); }
    return code;
  }
  /* The quick-add parser's words in the interface languages (js/core/parse-langs.js) left start-up: they load with the
     first non-English catalogue, and a fetched catalogue is applied only once they are in, so a screen in that language
     always parses its date words (test/startup-split.test.js, i18n-extra.smoke.js IX-04). A failed load leaves English. */
  let qaP = null;
  /** Loads js/core/parse-langs.js once; resolves when its words are in (or the load failed). */
  function qaWords() {
    if (qaP) return qaP;
    if (typeof QuickAdd === "undefined" || !QuickAdd.addLangs || QuickAdd.hasLangs() || typeof document === "undefined") return (qaP = Promise.resolve());
    const src = "js/core/parse-langs.js";
    const load = typeof lzSrc === "function" ? lzSrc(src) : new Promise((res, rej) => { const el = document.createElement("script"); el.src = src; el.onload = res; el.onerror = rej; (document.head || document.documentElement).appendChild(el); });
    return (qaP = load.catch(e => { qaP = null; console.warn("i18n: could not load " + src, e); }));
  }
  /** Fallback for pages that cannot fetch their own files: locales/<code>.js sets window.TrellisLocales[code]. */
  function viaScript(code) {
    return new Promise(res => {
      if (typeof document === "undefined" || !document.createElement) { res(null); return; }
      const el = document.createElement("script"); el.src = "locales/" + code + ".js"; el.async = true; el.charset = "utf-8"; // UTF-8 whatever the page was decoded as
      el.onload = () => { const c = G.TrellisLocales && G.TrellisLocales[code]; if (c) qaWords().then(() => res(arrived(code, c))); else res(null); };
      el.onerror = () => { console.warn("i18n: could not load locales/" + code + ".js"); res(null); };
      (document.head || document.documentElement).appendChild(el);
    });
  }
  /** Load and register language code's catalogue once (see the comment above): an embedded or preloaded catalogue at
   * once, in Node from the file, else fetch locales/<code>.json (or a script tag where fetch cannot read it). English
   * and unknown codes are skipped. */
  function ensure(code) {
    if (loaded[code] || !hasI18n() || code === "en") return;
    if (CODES.includes(code)) qaWords();
    if (CATS[code] && CATS.__keys) {
      loaded[code] = true;
      try { const keys = CATS.__keys.split("\n"), vals = CATS[code].split("\n"), cat = {}; keys.forEach((k, i) => { if (vals[i]) cat[k] = unesc(vals[i]); }); I18n.register(code, cat); }
      catch (e) { console.error("i18n catalogue " + code, e); }
      return;
    }
    const pre = (G.TrellisLocales && G.TrellisLocales[code]) || nodeCat(code);
    if (pre) { loaded[code] = true; I18n.register(code, pre); litMap = null; return; }
    if (fetching[code] || !CODES.includes(code)) return;
    const fileUrl = typeof location !== "undefined" && location.protocol === "file:";
    const canFetch = CATS.__fetch && typeof fetch === "function" && !fileUrl;
    if (canFetch) {
      fetching[code] = fetch("locales/" + code + ".json").then(r => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))).then(cat => qaWords().then(() => arrived(code, cat)))
        .catch(e => { if (CATS.__script && typeof document !== "undefined") return viaScript(code); console.warn("i18n: could not load locales/" + code + ".json", e); return null; });
    } else if (CATS.__script) fetching[code] = viaScript(code);
  }
  /** Start-up (core.js initBackend) waits for the saved language's catalogue, at most `ms`, so the first screen is not English. */
  function preload(ms = 4000) {
    if (!hasI18n()) return Promise.resolve(null);
    const code = resolve(pref()); ensure(code);
    if (code === "en") return Promise.resolve(code);
    if (loaded[code] || !fetching[code]) return Promise.race([qaWords().then(() => code), new Promise(r => setTimeout(() => r(null), ms))]);
    return Promise.race([fetching[code], new Promise(r => setTimeout(() => r(null), ms))]);
  }
  /** Settings value ("auto" / null / code) → a shipped language code. Automatic follows navigator.languages. */
  function resolve(pref) {
    // zh-TW / zh-HK / zh-MO / zh-Hant-* → Traditional Chinese (when shipped); other zh-* → Simplified.
    const pick = v => { if (!v) return null; v = String(v); const lo = v.toLowerCase().replace(/_/g, "-"); const has = c => (CODES.includes(c) ? c : null); const prim = lo.split("-")[0].replace(/^iw$/, "he").replace(/^in$/, "id"); return CODES.find(c => c.toLowerCase() === lo) || (/^zh-(?:hant|tw|hk|mo)\b/.test(lo) && has("zh-Hant")) || (/^zh\b/.test(lo) && has("zh-CN")) || CODES.find(c => c.toLowerCase().split("-")[0] === prim) || null; };
    if (pref && pref !== "auto") { const c = pick(pref); if (c) return c; }
    const nav = typeof navigator !== "undefined" ? (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]) : [];
    for (const l of nav) { const c = pick(l); if (c) return c; }
    return "en";
  }
  const meta = code => LANGS.find(l => l[0] === code) || LANGS[0];
  const pref = () => { try { return (typeof S !== "undefined" && S.settings && S.settings.language) || "auto"; } catch (e) { return "auto"; } };
  /** Intl locale for formatting: the chosen language's locale, or undefined (= browser) with Automatic. */
  function locale() {
    const p = pref(); if (!p || p === "auto") return undefined;
    const code = resolve(p); if (code === "en") { const n = typeof navigator !== "undefined" ? navigator.language || "en" : "en"; return /^en\b/i.test(n) ? n : "en"; }
    return meta(code)[1];
  }
  /** First day of the week for a locale (0 = Sunday … 6 = Saturday), from Intl week info when the browser has it. */
  function weekStartFor(loc) {
    loc = loc || (typeof navigator !== "undefined" ? navigator.language : "en-US") || "en-US";
    try { const L = new Intl.Locale(loc); const wi = typeof L.getWeekInfo === "function" ? L.getWeekInfo() : L.weekInfo; if (wi && wi.firstDay) return wi.firstDay % 7; } catch (e) { /* older browsers: table below */ }
    const l = String(loc).toLowerCase();
    if (/^(ar|fa)\b/.test(l)) return 6;
    if (/^(en-us|en-ca|pt-br|ja|ko|zh-tw|he|hi|th|id)\b/.test(l) || l === "en" || l === "pt") return 0;
    return 1;
  }

  /* ---------- Intl: default locale for Date/Number toLocale* ---------- */
  let curLoc;
  const noLoc = l => l === undefined || l === null || (Array.isArray(l) && !l.length);
  /* Wave 11: Date#toLocale*String builds a new Intl.DateTimeFormat on every call (~50 µs), and a list of
     thousands of rows formats several dates per row. Formatters are cached per locale + options, with the same defaults the
     built-ins apply (ECMA-402 ToDateTimeOptions); unusual options (dateStyle/timeStyle) and invalid dates take the built-in. */
  const DTF = new Map();
  const DATE_F = ["weekday", "year", "month", "day"], TIME_F = ["dayPeriod", "hour", "minute", "second", "fractionalSecondDigits"];
  /** A cached Intl.DateTimeFormat for a Date#toLocale*String call (fn, locales, options) with the same default fields
   * the built-in adds; null for dateStyle / timeStyle or options that cannot be keyed, so the built-in is used. The
   * cache is cleared past 500 entries. */
  function fmtFor(fn, loc, opt) {
    if (opt != null && typeof opt !== "object") return null;
    if (opt && (opt.dateStyle || opt.timeStyle)) return null;
    let key; try { key = fn + "|" + (Array.isArray(loc) ? loc.join(",") : loc === undefined ? "" : String(loc)) + "|" + (opt ? JSON.stringify(opt) : ""); } catch (e) { return null; }
    let f = DTF.get(key); if (f) return f;
    const o = Object.assign({}, opt || {}); const has = fs => fs.some(k => o[k] !== undefined);
    const req = fn === "toLocaleDateString" ? "date" : fn === "toLocaleTimeString" ? "time" : "any";
    let need = true; if (req !== "time" && has(DATE_F)) need = false; if (req !== "date" && has(TIME_F)) need = false;
    if (need && req !== "time") { o.year = "numeric"; o.month = "numeric"; o.day = "numeric"; }
    if (need && req !== "date") { o.hour = "numeric"; o.minute = "numeric"; o.second = "numeric"; }
    try { f = new Intl.DateTimeFormat(loc, o); } catch (e) { return null; }
    if (DTF.size > 500) DTF.clear(); DTF.set(key, f); return f;
  }
  (function patchIntl() {
    const DP = Date.prototype, NP = Number.prototype;
    ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"].forEach(fn => {
      const orig = DP[fn]; if (orig.__ix) return;
      const w = function (loc, opt) {
        const l = noLoc(loc) && curLoc ? curLoc : loc;
        const t = this instanceof Date ? this.getTime() : NaN;
        if (t === t) { const f = fmtFor(fn, l, opt); if (f) return f.format(t); } // NaN !== NaN: invalid dates keep the built-in text
        return orig.call(this, l, opt);
      }; w.__ix = true; DP[fn] = w;
    });
    const on = NP.toLocaleString; if (!on.__ix) { const w = function (loc, opt) { return on.call(this, noLoc(loc) && curLoc ? curLoc : loc, opt); }; w.__ix = true; NP.toLocaleString = w; }
  })();

  /* ---------- time zone ---------- */
  const tzFmt = {}; let tzCache = null;
  const validTz = tz => { if (!tz) return false; try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } };
  /** Wall-clock "now" in zone tz as a Date whose local fields carry that zone's date and time. */
  function wallIn(tz, at) {
    const now = at instanceof Date ? at : new Date();
    const f = tzFmt[tz] || (tzFmt[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    const p = {}; f.formatToParts(now).forEach(x => { p[x.type] = x.value; });
    return new Date(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second, now.getMilliseconds());
  }
  function zone() { try { const z = typeof S !== "undefined" && S.settings && S.settings.timeZone; return z && validTz(z) ? z : ""; } catch (e) { return ""; } }
  const deviceZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } };

  /* ---------- apply the language ---------- */
  let applied = null, pendingFull = false;
  /** Make I18n's language, the Intl locale, <html lang> and dir and (with automatic week start) S.settings.weekStart
   * match the settings. Returns true when language or locale changed (the shell and literals are then translated after
   * the next render). */
  function sync() {
    if (!hasI18n()) return false;
    const code = resolve(pref()); ensure(code);
    const loc = locale();
    const changed = applied !== code + "|" + loc;
    if (I18n.lang !== code) origSet(code);
    curLoc = loc;
    if (typeof document !== "undefined" && document.documentElement) {
      const el = document.documentElement, dir = meta(code)[2];
      if (el.getAttribute("lang") !== (loc || code)) el.setAttribute("lang", loc || (code === "en" ? (typeof navigator !== "undefined" && navigator.language) || "en" : code));
      if (el.getAttribute("dir") !== dir) el.setAttribute("dir", dir);
    }
    try { if (typeof S !== "undefined" && S.settings && S.settings.weekStartAuto) { const ws = weekStartFor(loc); if (S.settings.weekStart !== ws) S.settings.weekStart = ws; } } catch (e) { /* settings not loaded */ }
    applied = code + "|" + loc;
    if (typeof S !== "undefined" && S && S.ready) rememberLang(code);
    if (changed) pendingFull = true;
    return changed;
  }
  const origSet = hasI18n() ? I18n.setLanguage.bind(I18n) : () => "en";
  if (hasI18n()) {
    CODES.forEach(c => { if (c !== "en") I18n.register(c, {}); }); // listed by I18n.languages(); filled on first use
    I18n.setLanguage = l => { const c = resolve(l); ensure(c); return origSet(c); };
    // Languages newer than the EN "lang.*" keys show their native name from LANGS.
    const origLangs = I18n.languages;
    if (typeof origLangs === "function" && !origLangs.__ix) { const w = () => origLangs().map(x => (x.name === "lang." + x.code ? Object.assign({}, x, { name: nativeName(x.code) }) : x)); w.__ix = true; I18n.languages = w; }
  }
  /** Re-render everything in the current language (live switch, no reload). */
  function rerender() {
    try { invalidateHeader(); } catch (e) { /* ui-base not loaded */ }
    if (typeof render === "function") render();
    if (typeof window !== "undefined" && typeof window.refreshSettings === "function" && /^settings/.test((typeof S !== "undefined" && S.route) || "")) window.refreshSettings();
  }
  // Every render first makes sure the language, locale, direction and week start match the settings (Hooks "render:before",
  // first thing in js/core/ui-base.js render(), where this file's render wrapper ran: it was the innermost), then translates the shell.
  if (typeof Hooks !== "undefined") {
    Hooks.on("render:before", () => { if (sync()) { try { invalidateHeader(); } catch (e) { /* */ } } });
    Hooks.on("render:after", () => { if (pendingFull) { pendingFull = false; try { shell(); translateLiterals(); } catch (e) { console.error(e); } } });
  }

  /* ---------- quick add: pass the UI language to the parser ---------- */
  if (typeof QuickAdd !== "undefined") {
    const curLang = () => (hasI18n() ? I18n.lang : "en");
    /** Wrap QuickAdd.parse / parseBatch / parseDate once so the parser gets the UI language unless the caller passes
     * one. */
    const wrap = name => { const o = QuickAdd[name]; if (typeof o !== "function" || o.__ix) return; const w = name === "parseDate" ? (text, now, settings) => o(text, now, Object.assign({ lang: curLang() }, settings || {})) : (text, opts) => o(text, Object.assign({ lang: curLang() }, opts || {})); w.__ix = true; QuickAdd[name] = w; };
    ["parse", "parseBatch", "parseDate"].forEach(wrap);
  }

  /* ---------- sidebar entries registered by other modules: translate their labels ---------- */
  const NAV_KEYS = { duesoon: 1, jira: 0, templates: 1, "review-projects": 1, anytime: 1, forecast: 1, outline: 1, cycles: 1, modules: 1, analytics: 1, stickies: 1, timeline: 1, recurring: 1, "finish-day": 1, worklog: 1, habits: 1, boards: 1, tomorrow: 1, planned: 1, all: 1, countdowns: 1, "focus-stats": 1 };
  /** Give sidebar entries registered by other modules (NAV_EXTRA, routes in NAV_KEYS) a translated label getter
   * (ix.nav.<route>), once per entry. */
  function patchNav() {
    if (typeof NAV_EXTRA === "undefined") return;
    NAV_EXTRA.forEach(x => {
      if (!x || x.__ix || !NAV_KEYS[x.route]) return;
      const en = x.label; x.__ix = true;
      try { Object.defineProperty(x, "label", { configurable: true, enumerable: true, get: () => IX("ix.nav." + x.route, en) }); } catch (e) { /* frozen */ }
    });
  }
  patchNav();
  if (typeof AFTER !== "undefined") AFTER.push(patchNav);

  /* ---------- Settings ---------- */
  const tzList = () => { let l = []; try { l = Intl.supportedValuesOf("timeZone"); } catch (e) { /* older browsers */ } if (!l.length) l = ["UTC", "Europe/London", "Europe/Berlin", "Europe/Madrid", "Europe/Paris", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/Sao_Paulo", "Asia/Dubai", "Asia/Riyadh", "Africa/Cairo", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney"]; if (!l.includes("UTC")) l = ["UTC"].concat(l); return l; };
  const DAY_NAMES = ws => { const d = new Date(2026, 10, 15 + ws); return d.toLocaleDateString(curLoc, { weekday: "long" }); }; // 2026-11-15 is a Sunday
  /** Language <select> for Settings → Appearance (used by js/integrations/google-connectors.js). */
  function pickerHTML() {
    const p = pref(); const auto = resolve("auto");
    const opts = [["auto", IX("ix.langAuto", "Automatic ({name})", { name: IX("lang." + auto, nativeName(auto)) })]].concat(CODES.map(c => [c, IX("lang." + c, nativeName(c))]));
    return `<label>${esc(IX("ix.language", "Language"))}<select class="ctl" data-act-change="px-lang" data-ix-lang="1">${opts.map(([v, l]) => `<option value="${esc(v)}" lang="${esc(v === "auto" ? "" : v)}" ${(p || "auto") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  }
  /** Settings → Language and region: the time-zone select (device zone or a chosen one), the first day of the week
   * (automatic from the language or fixed), and a sample of the current date, time and number formats. */
  function regionHTML() {
    const st = S.settings; const z = st.timeZone && validTz(st.timeZone) ? st.timeZone : ""; const dz = deviceZone();
    const wsAuto = !!st.weekStartAuto; const ws = st.weekStart == null ? 1 : st.weekStart;
    const sample = new Date(2026, 11, 31, 14, 5);
    const nowTxt = (() => { try { return wallNow().toLocaleString(curLoc, { weekday: "short", hour: "numeric", minute: "2-digit" }); } catch (e) { return ""; } })();
    return `<div class="fl-grid">
      <label>${esc(IX("ix.tz", "Time zone"))}<select class="ctl" data-act-change="ix-tz" data-k="timeZone"><option value="" ${z ? "" : "selected"}>${esc(IX("ix.tzDevice", "This device ({zone})", { zone: dz || "?" }))}</option>${tzList().map(t => `<option value="${esc(t)}" ${z === t ? "selected" : ""}>${esc(t.replace(/_/g, " "))}</option>`).join("")}</select></label>
      <label>${esc(IX("ix.weekStart", "First day of the week"))}<select class="ctl" data-act-change="ix-ws"><option value="auto" ${wsAuto ? "selected" : ""}>${esc(IX("ix.wsAuto", "Automatic ({day})", { day: DAY_NAMES(weekStartFor(curLoc)) }))}</option>${[1, 0, 6].map(d => `<option value="${d}" ${!wsAuto && ws === d ? "selected" : ""}>${esc(DAY_NAMES(d))}</option>`).join("")}</select></label></div>
      <p class="muted" style="margin:0;font-size:12px">${esc(IX("ix.tzSub", "Today, overdue dates, quick-add dates and reminders follow this time zone. Dates and times are stored as wall-clock times, so a task due at 9:00 stays due at 9:00 when you change it."))}</p>
      <p class="muted ix-sample" style="margin:0;font-size:12px">${esc(IX("ix.sample", "Now: {now} · Example: {date} · {number}", { now: nowTxt, date: sample.toLocaleDateString(curLoc, { dateStyle: "long" }), number: (1234.5).toLocaleString(curLoc) }))}</p>`;
  }
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "ix-region", title: () => IX("ix.regionTitle", "Language and region"), html: () => pickerHTMLForRegion() + regionHTML() });
    try { if (typeof window !== "undefined" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF["ix-region"] = "appearance"; } catch (e) { /* */ }
  }
  // The language picker sits in Settings → Appearance (js/integrations/google-connectors.js calls ixLangPickerHTML); only repeat it here when
  // that section is missing.
  const pickerHTMLForRegion = () => (typeof SETTINGS_SECTIONS !== "undefined" && SETTINGS_SECTIONS.some(x => x.id === "appearance") && typeof pxSyncHTML !== "undefined" ? "" : `<div class="fl-grid">${pickerHTML()}</div>`);

  if (typeof ACT !== "undefined") {
    ACT["px-lang"] = el => {
      const v = el && el.value ? String(el.value) : "auto";
      S.settings.language = v === "auto" || CODES.includes(v) ? v : resolve(v);
      if (typeof saveSettings === "function") saveSettings();
      sync(); rerender();
      if (typeof pxRefresh === "function") { try { pxRefresh(); } catch (e) { /* */ } }
    };
    ACT["ix-tz"] = el => { const v = el.value; S.settings.timeZone = v && validTz(v) ? v : ""; tzCache = null; if (typeof saveSettings === "function") saveSettings(); rerender(); };
    ACT["ix-ws"] = el => {
      if (el.value === "auto") { S.settings.weekStartAuto = true; sync(); } else { S.settings.weekStartAuto = false; S.settings.weekStart = +el.value; }
      if (typeof saveSettings === "function") saveSettings(); rerender();
    };
    // The calendar's own "Week starts on" select is an explicit choice: stop following the language.
    const fl = ACT["fl-change"];
    if (typeof fl === "function" && !fl.__ix) { const w = function (el) { try { if (el && el.dataset && el.dataset.k === "weekStart") S.settings.weekStartAuto = false; } catch (e) { /* */ } return fl.apply(this, arguments); }; /** ACT fl-change wrapper: choosing the calendar's own week start turns automatic week start off, then runs the original handler. */ w.__ix = true; ACT["fl-change"] = w; }
  }

  /* ---------- right-to-left layout ---------- */
  if (typeof addStyle === "function") addStyle(`
[dir="rtl"] body{text-align:start}
[dir="rtl"] .side{border-right:0;border-left:1px solid var(--line);padding-left:12px;padding-right:max(12px, env(safe-area-inset-right,0px))}
[dir="rtl"] .nav,[dir="rtl"] .myday-btn,[dir="rtl"] .choice,[dir="rtl"] .menu button,[dir="rtl"] .nav-fold,[dir="rtl"] .tbl th{text-align:right}
[dir="rtl"] .pnav{padding-left:0;padding-right:calc(var(--depth,0) * 14px)}
[dir="rtl"] .drawer{right:auto;left:0;border-left:0;border-right:1px solid var(--line);padding-right:0;padding-left:env(safe-area-inset-left,0px)}
[dir="rtl"] .seg button{border-right:0;border-left:1px solid var(--line)}
[dir="rtl"] .seg button:last-child{border-left:0}
[dir="rtl"] .alerts{right:auto;left:calc(16px + env(safe-area-inset-left,0px))}
[dir="rtl"] .alert{border-left:1px solid var(--line);border-right:4px solid var(--accent)}
[dir="rtl"] .alert.missed{border-right-color:var(--p2)}
[dir="rtl"] .al-head{border-left:1px solid var(--line);border-right:4px solid var(--p2)}
[dir="rtl"] .cmt{border-left:0;padding-left:0;border-right:2px solid var(--line);padding-right:8px}
[dir="rtl"] .filters .lbl{margin-right:0;margin-left:2px}
[dir="rtl"] .later-tag{margin-left:0;margin-right:4px}
[dir="rtl"] .row .tdot{margin-right:0;margin-left:6px}
[dir="rtl"] .group-h .icon-btn.sm,[dir="rtl"] .focus-sec .group-h .lim,[dir="rtl"] .side-close,[dir="rtl"] .sp-htog{margin-left:0;margin-right:auto}
[dir="rtl"] .group-h .twisty{margin-right:0;margin-left:2px}
[dir="rtl"] .pop{right:auto;left:0}
[dir="rtl"] .pop.pop-left{left:auto;right:0}
[dir="rtl"] .g-name{left:auto;right:0;border-right:0;border-left:1px solid var(--line)}
[dir="rtl"] .twisty:not(.open) svg,[dir="rtl"] .nav-fold .fold:not(.open),[dir="rtl"] svg.i.dir-flip{transform:scaleX(-1)}
[dir="rtl"] .row-meta,[dir="rtl"] .vh,[dir="rtl"] .qa{direction:rtl}
[dir="rtl"] input[type="time"],[dir="rtl"] input[type="date"],[dir="rtl"] input[type="datetime-local"],[dir="rtl"] .mono,[dir="rtl"] code,[dir="rtl"] .kbd{direction:ltr;unicode-bidi:isolate}
@media (min-width: 861px){[dir="rtl"] body:has(#drawer:not([hidden])) .alerts{right:auto;left:calc(min(420px,100%) + 16px)}}
@media (max-width: 860px){[dir="rtl"] .side{inset:0 0 0 auto;transform:translateX(105%)} [dir="rtl"] .side.open{transform:none}}
@media (max-width: 700px){[dir="rtl"] .side{inset:auto 0 0 0;transform:translateY(105%)} [dir="rtl"] .side.open{transform:none} [dir="rtl"] .alerts{left:12px;right:12px} [dir="rtl"] .tab-n{left:auto;right:calc(50% + 6px)}}
`);

  /* ---------- literal fallback for strings still hard-coded in English ----------
   * Text and placeholder/aria-label/title attributes that exactly equal an English catalogue value are swapped for the
   * current language's translation when they appear in the page (MutationObserver). Task titles, notes, project and
   * filter names, form values and code are never touched. Explicit IX()/L() calls remain the primary mechanism; this
   * catches labels in older modules that have not been migrated yet. Off in English. */
  const SKIP = ".row-title,.row-notes,.notes-line,.pnav,.ctx-drop,.area-name,[data-route^='filter-'],[data-route^='project-'],textarea,code,pre,.cmt,[contenteditable],[data-ix-skip],#d-notes-preview,.md,.toast-msg";
  let litMap = null, litLang = null;
  /** The English-literal → translation map for the current language: every catalogue value without placeholders whose
   * translation differs (first key wins). Cached per language; empty in English. */
  function lits() {
    const L = hasI18n() ? I18n.lang : "en";
    if (litLang === L && litMap) return litMap;
    litLang = L; litMap = new Map();
    if (L === "en") return litMap;
    const EN = I18n.EN;
    Object.keys(EN).forEach(k => { const v = EN[k]; if (typeof v !== "string" || v.indexOf("{") >= 0) return; const tr = I18n.t(k); const key = v.trim(); if (tr && tr !== v && !litMap.has(key)) litMap.set(key, tr); });
    return litMap;
  }
  const ATTRS = ["placeholder", "aria-label", "title"];
  /** Translate one added node with map M: a text node whose trimmed text is an English catalogue value, and the
   * placeholder / aria-label / title attributes of an element and its descendants, skipping user content (SKIP). */
  function litNode(n, M) {
    if (n.nodeType === 3) {
      const v = n.nodeValue, k = v.trim(); if (!k || k.length > 400) return;
      const tr = M.get(k); if (tr && n.parentElement && !n.parentElement.closest(SKIP)) n.nodeValue = v.replace(k, tr);
      return;
    }
    if (n.nodeType !== 1 || n.closest(SKIP)) return;
    const els = [n].concat(Array.from(n.querySelectorAll("[placeholder],[aria-label],[title]")));
    els.forEach(el => ATTRS.forEach(a => { const v = el.getAttribute(a); if (v) { const tr = M.get(v.trim()); if (tr && !el.closest(SKIP)) el.setAttribute(a, tr); } }));
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); let t;
    const list = []; while ((t = w.nextNode())) list.push(t);
    list.forEach(x => litNode(x, M));
  }
  /** Translate the hard-coded English literals under root (default the whole body) into the current language; does
   * nothing in English. */
  function translateLiterals(root) {
    if (typeof document === "undefined" || !hasI18n() || I18n.lang === "en") return;
    const M = lits(); if (!M.size) return;
    try { litNode(root || document.body, M); } catch (e) { console.error(e); }
  }
  let litQueue = [], litScheduled = false;
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    const mo = new MutationObserver(muts => {
      if (!hasI18n() || I18n.lang === "en") return;
      muts.forEach(m => m.addedNodes.forEach(n => litQueue.push(n)));
      if (litScheduled || !litQueue.length) return; litScheduled = true;
      Promise.resolve().then(() => { litScheduled = false; const q = litQueue; litQueue = []; const M = lits(); if (!M.size) return; q.forEach(n => { try { if (n.isConnected) litNode(n, M); } catch (e) { /* */ } }); });
    });
    const start = () => { if (document.body) mo.observe(document.body, { childList: true, subtree: true }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });
  }
  /** Static shell markup (top bar) that no render() rewrites. */
  const SHELL = [["#search", "placeholder", "ix.searchPh", "Search or filter  ( / )"], [".menu-btn", "aria-label", "ix.openLists", "Open lists"], ['.top [data-act="help"]', "title", "ix.shortcutsTip", "Keyboard shortcuts (?)"], ['.top [data-act="help"]', "aria-label", "ix.shortcuts", "Keyboard shortcuts"]];
  /** Translate the static top-bar attributes (search placeholder, menu and help labels) that no render() rewrites. */
  function shell() {
    if (typeof document === "undefined") return;
    SHELL.forEach(([sel, attr, k, fb]) => { document.querySelectorAll(sel).forEach(el => { const v = IX(k, fb); if (el.getAttribute(attr) !== v) el.setAttribute(attr, v); }); });
  }

  // Apply at load (settings may not be loaded yet; render() re-checks every time).
  try { sync(); } catch (e) { /* */ }
  // Wave 11: the language this device showed last time starts loading now, while the rest of the page loads, so start-up
  // (core.js → preload()) seldom waits for it. Per device (localStorage), only a hint: the settings still decide.
  try { const last = typeof localStorage !== "undefined" ? localStorage.getItem(LANG_HINT) : null; if (last && last !== "en" && CODES.includes(last)) ensure(last); } catch (e) { /* no storage */ }

  /** Wall-clock now in the Settings time zone (cached per second). */
  function wallNowTz() {
    const z = zone(); if (!z) return new Date();
    const ms = Date.now(), sec = Math.floor(ms / 1000);
    if (!tzCache || tzCache.z !== z || tzCache.sec !== sec) tzCache = { z, sec, w: wallIn(z, new Date(sec * 1000)).getTime() };
    return new Date(tzCache.w + (ms - sec * 1000));
  }
  // The whole English catalogue came after the first screen (js/i18n/i18n.js I18n.whenFull): drop the literal map and, when
  // something looked up a string before it came, draw everything again (as when a language's catalogue arrives).
  if (hasI18n() && I18n.onFull) I18n.onFull(missed => { litMap = null; let ready = false; try { ready = S.ready; } catch (e) { /* no app */ } if (missed && ready) { applied = null; pendingFull = true; rerender(); } });
  return { LANGS, CODES, CATS, nativeName, fetching, preload, translateLiterals, lits, resolve, ensure, sync, locale, weekStartFor, wallIn, wallNowTz, zone, pickerHTML, regionHTML, deviceZone, get loaded() { return Object.keys(loaded); } };
})();
/** Hook read by core.js wallNow(): the current wall-clock time in Settings → Time zone. */
function tzWallNow() { return Languages.wallNowTz(); }
/** Language picker for Settings → Appearance (js/integrations/google-connectors.js). */
function ixLangPickerHTML() { return Languages.pickerHTML(); }
/** Globals this file defines for the other scripts (app/types/globals.d.ts reads them from here):
 * @typedef {{ ixLangPickerHTML: typeof ixLangPickerHTML, tzWallNow: typeof tzWallNow }} Globals */
if (typeof module !== "undefined") module.exports = Languages;
// core.js may be waiting for this script before the first screen (a language other than English; wave 11)
try { if (typeof window !== "undefined" && typeof Event === "function") window.dispatchEvent(new Event("trellis-i18nx")); } catch (e) { /* */ }
