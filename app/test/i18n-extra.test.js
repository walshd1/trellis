/* Internationalisation (js/i18n/languages.js, locales/*.json, localized date words in js/core/parse.js).
   Run: node test/i18n-extra.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
const I18n = require("../js/i18n/i18n.js");
global.I18n = I18n; // js/i18n/languages.js registers its catalogues on the global I18n
const I18nX = require("../js/i18n/languages.js");
const { QuickAdd } = require("../js/core/parse.js");
const Embed = require("../../scripts/i18n-embed.js");

let n = 0; const fails = [];
const T = (id, fn) => { try { fn(); n++; console.log("  ok - " + id); } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); } };

/* {placeholder} names of an ICU-ish message, with plural variables marked (branch keywords are not variables). */
const findClose = (s, i) => { let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === "{") d++; else if (s[j] === "}") { d--; if (!d) return j; } } return -1; };
function varsInto(s, out) {
  let i = 0;
  while ((i = s.indexOf("{", i)) >= 0) {
    const c = findClose(s, i); if (c < 0) break;
    const inner = s.slice(i + 1, c); const pm = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
    if (pm) {
      out.add(pm[1] + "#plural"); const body = pm[2]; let k = 0; const re = /\s*(=\d+|zero|one|two|few|many|other)\s*\{/y;
      while (k < body.length) { re.lastIndex = k; const r = re.exec(body); if (!r) break; const o = re.lastIndex - 1, cl = findClose(body, o); if (cl < 0) break; varsInto(body.slice(o + 1, cl), out); k = cl + 1; }
      if (!/\bother\s*\{/.test(body)) out.add("!missing-other");
    } else out.add(inner.trim());
    i = c + 1;
  }
  return out;
}
const vars = s => [...varsInto(String(s), new Set())].sort().join(",");

const EN = JSON.parse(fs.readFileSync(path.join(ROOT, "locales/en.json"), "utf8"));
const CODES = Embed.CODES; // every shipped non-English catalogue
const NEW = ["it", "nl", "pl", "ja", "zh-CN", "ko", "ru", "tr", "fa"];
const cats = {}; CODES.forEach(c => { cats[c] = JSON.parse(fs.readFileSync(path.join(ROOT, "locales", c + ".json"), "utf8")); });

/* IX-U1: every shipped locale has every EN key, with the same placeholders and plural variables.
   Strict: a key added to EN (js/i18n/i18n.js + locales/en.json) must be translated in every locale in the same change, or be
   listed in locales/pending.json (exact key or "block.*"), which lets it fall back to English for now. Stale pending
   entries (already translated everywhere, or no longer in EN) fail too, so the list cannot rot. */
const PENDING = JSON.parse(fs.readFileSync(path.join(ROOT, "locales/pending.json"), "utf8")).keys || [];
const isPending = k => PENDING.some(p => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
T("IX-U1 every locale covers every EN key with identical placeholders", () => {
  const problems = [];
  for (const c of CODES) {
    const missing = Object.keys(EN).filter(k => cats[c][k] === undefined && !isPending(k));
    if (missing.length) problems.push(`${c}: ${missing.length} EN keys missing (${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ", …" : ""}) — translate them in locales/${c}.json or list them in locales/pending.json`);
    for (const k of Object.keys(cats[c])) {
      if (EN[k] === undefined) { problems.push(`${c}: extra key ${k}`); continue; }
      if (vars(cats[c][k]) !== vars(EN[k])) problems.push(`${c} ${k}: {${vars(cats[c][k])}} vs EN {${vars(EN[k])}}`);
      if (!String(cats[c][k]).trim()) problems.push(`${c} ${k}: empty`);
    }
  }
  for (const p of PENDING) {
    const hit = Object.keys(EN).filter(k => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
    if (!hit.length) problems.push(`pending.json: "${p}" matches no EN key`);
    else if (hit.every(k => CODES.every(c => cats[c][k] !== undefined))) problems.push(`pending.json: "${p}" is translated everywhere; remove it`);
  }
  if (PENDING.length) console.log(`  note: ${PENDING.length} pending entries in locales/pending.json fall back to English`);
  assert.deepStrictEqual(problems, []);
});

/* IX-U2: the page loads languages on demand (wave 11): js/i18n/languages.js embeds no catalogue any more, and the generated
   locales/<code>.js fallback scripts (for pages that cannot fetch locales/<code>.json) equal locales/<code>.json.
   (Updated in wave 11: this used to compare the catalogues embedded in js/i18n/languages.js.) */
T("IX-U2 locale fallback scripts match locales/*.json; nothing embedded in the page", () => {
  for (const c of CODES) assert.deepStrictEqual(Embed.readLocaleJs(c), cats[c], c + " differs: run node scripts/i18n-embed.js");
  const src = fs.readFileSync(path.join(ROOT, "js/i18n/languages.js"), "utf8");
  assert.strictEqual(Embed.render(src), src, "ix-catalogues block out of date");
  assert.ok(!/CATS\.__keys\s*=/.test(src) && src.length < 120 * 1024, "js/i18n/languages.js carries no catalogue (" + Math.round(src.length / 1024) + " KB)");
  assert.deepStrictEqual(Embed.pending(), [], "node scripts/i18n-embed.js --check");
});

/* IX-U3: the catalogues load into I18n, translate and keep English as fallback; native language names. */
T("IX-U3 I18n lists and switches the shipped languages", () => {
  const codes = I18n.languages().map(l => l.code);
  for (const c of ["en"].concat(CODES)) assert.ok(codes.includes(c), "language " + c);
  assert.strictEqual(CODES.length, 29, "29 languages besides English");
  assert.strictEqual(I18n.setLanguage("de"), "de"); assert.strictEqual(I18n.t("nav.inbox"), "Eingang");
  assert.strictEqual(I18n.t("toast.subtasksMoved", { count: 2 }), "2 Unteraufgaben mit verschoben");
  assert.strictEqual(I18n.setLanguage("es"), "es"); assert.strictEqual(I18n.t("nav.today"), "Hoy");
  assert.strictEqual(I18n.setLanguage("fr"), "fr"); assert.strictEqual(I18n.t("nav.today"), "Aujourd’hui");
  assert.strictEqual(I18n.setLanguage("pt-BR"), "pt-BR"); assert.strictEqual(I18n.t("nav.today"), "Hoje");
  assert.strictEqual(I18n.setLanguage("ar"), "ar"); assert.strictEqual(I18n.t("nav.today"), "اليوم");
  assert.strictEqual(I18n.t("no.such.key"), "no.such.key");
  const names = Object.fromEntries(I18n.languages().map(l => [l.code, l.name]));
  assert.deepStrictEqual([names.de, names.es, names.fr, names.ar], ["Deutsch", "Español", "Français", "العربية"]);
  assert.deepStrictEqual(NEW.map(c => names[c]), ["Italiano", "Nederlands", "Polski", "日本語", "简体中文", "한국어", "Русский", "Türkçe", "فارسی"], "native names");
  const today = { it: "Oggi", nl: "Vandaag", pl: "Dzisiaj", ja: "今日", "zh-CN": "今天", ko: "오늘", ru: "Сегодня", tr: "Bugün", fa: "امروز" };
  for (const c of NEW) { assert.strictEqual(I18n.setLanguage(c), c); assert.strictEqual(I18n.t("nav.today"), today[c], c); assert.notStrictEqual(I18n.t("ux.f.notes"), "Notes", c + " covers the late blocks"); }
  assert.deepStrictEqual(I18nX.LANGS.filter(l => l[2] === "rtl").map(l => l[0]), ["ar", "fa", "he"], "Arabic, Persian and Hebrew are right-to-left");
  assert.strictEqual(I18n.setLanguage("auto"), "en", "automatic resolves to the browser language (none in Node → English)");
});

/* IX-U4: language resolution and first day of the week per locale. */
T("IX-U4 resolve language codes and week starts", () => {
  assert.strictEqual(I18nX.resolve("de-AT"), "de"); assert.strictEqual(I18nX.resolve("pt-PT"), "pt-BR"); assert.strictEqual(I18nX.resolve("es-MX"), "es");
  assert.strictEqual(I18nX.resolve("ar-EG"), "ar"); assert.strictEqual(I18nX.resolve("ja"), "ja"); assert.strictEqual(I18nX.resolve("auto"), "en");
  assert.strictEqual(I18nX.resolve("zh-TW"), "zh-Hant"); assert.strictEqual(I18nX.resolve("zh-SG"), "zh-CN"); assert.strictEqual(I18nX.resolve("fa-IR"), "fa"); assert.strictEqual(I18nX.resolve("pl-PL"), "pl"); assert.strictEqual(I18nX.resolve("th"), "th"); assert.strictEqual(I18nX.resolve("sw"), "en", "an unshipped language falls back to English");
  assert.strictEqual(I18nX.weekStartFor("de"), 1); assert.strictEqual(I18nX.weekStartFor("fr"), 1); assert.strictEqual(I18nX.weekStartFor("en-US"), 0);
  assert.strictEqual(I18nX.weekStartFor("pt-BR"), 0); assert.strictEqual(I18nX.weekStartFor("ar"), 6);
  assert.strictEqual(I18nX.weekStartFor("fa"), 6); assert.strictEqual(I18nX.weekStartFor("ja"), 0); assert.strictEqual(I18nX.weekStartFor("ru"), 1); assert.strictEqual(I18nX.weekStartFor("it"), 1);
});

/* IX-U5: wall-clock time in another zone (Settings → Time zone). */
T("IX-U5 wall-clock now in a chosen time zone", () => {
  const at = new Date(Date.UTC(2026, 10, 16, 20, 30));
  const tokyo = I18nX.wallIn("Asia/Tokyo", at); // UTC+9
  assert.deepStrictEqual([tokyo.getFullYear(), tokyo.getMonth(), tokyo.getDate(), tokyo.getHours(), tokyo.getMinutes()], [2026, 10, 17, 5, 30]);
  const ny = I18nX.wallIn("America/New_York", at); // UTC-5 in November
  assert.deepStrictEqual([ny.getDate(), ny.getHours()], [16, 15]);
  const summer = I18nX.wallIn("Europe/Berlin", new Date(Date.UTC(2026, 6, 1, 22, 0))); // CEST, UTC+2
  assert.deepStrictEqual([summer.getDate(), summer.getHours()], [2, 0]);
});

/* IX-U6 (Mindwtr 14): localized date words in the quick-add parser, every mode; English always works. */
T("IX-U6 localized quick-add date words", () => {
  const now = new Date(2026, 10, 16, 10, 0); // Monday
  const due = (text, lang, mode) => { const r = QuickAdd.parse(text, { now, lang, mode: mode || "mindwtr" }); return [r.due || r.planned || null, r.title]; };
  const cases = [
    ["de", "Milch kaufen morgen", "2026-11-17"], ["de", "Bericht übermorgen", "2026-11-18"], ["de", "Steuer nächste Woche", "2026-11-23"], ["de", "Zahnarzt in 3 Tagen", "2026-11-19"], ["de", "Meeting am Freitag", "2026-11-20"], ["de", "Anrufen heute", "2026-11-16"],
    ["es", "Comprar pan mañana", "2026-11-17"], ["es", "Llamar pasado mañana", "2026-11-18"], ["es", "Informe el próximo lunes", "2026-11-23"], ["es", "Pagar en dos semanas", "2026-11-30"], ["es", "Revisar hoy", "2026-11-16"], ["es", "Cena el viernes", "2026-11-20"],
    ["fr", "Acheter du pain demain", "2026-11-17"], ["fr", "Réunion lundi prochain", "2026-11-23"], ["fr", "Payer dans 3 jours", "2026-11-19"], ["fr", "Appeler aujourd’hui", "2026-11-16"], ["fr", "Rapport la semaine prochaine", "2026-11-23"],
    ["pt-BR", "Comprar leite amanhã", "2026-11-17"], ["pt-BR", "Reunião na próxima segunda-feira", "2026-11-23"], ["pt-BR", "Pagar daqui a 2 semanas", "2026-11-30"], ["pt-BR", "Ligar hoje", "2026-11-16"], ["pt-BR", "Festa no sábado", "2026-11-21"],
    ["ar", "شراء الحليب غدا", "2026-11-17"], ["ar", "اجتماع يوم الخميس القادم", "2026-11-19"], ["ar", "دفع الفاتورة بعد 3 أيام", "2026-11-19"], ["ar", "دفع بعد يومين", "2026-11-18"], ["ar", "مراجعة الأسبوع القادم", "2026-11-23"], ["ar", "اتصال اليوم", "2026-11-16"],
  ];
  for (const [lang, text, want] of cases) { const [d, title] = due(text, lang); assert.strictEqual(d && d.slice(0, 10), want, `${lang} "${text}" → ${d}`); assert.ok(title && title.length < text.length, `date words removed from "${title}"`); }
  // the same words in the other quick-add styles (natural dates anywhere in the text)
  for (const mode of ["trellis", "todoist", "ticktick", "vikunja"]) assert.strictEqual(due("Milch morgen kaufen", "de", mode)[0], "2026-11-17", "de in " + mode);
  assert.strictEqual(due("Milch kaufen @morgen", "de", "superprod")[0], "2026-11-17", "superprod @morgen");
  assert.strictEqual(QuickAdd.parse("Bericht /due:übermorgen", { now, lang: "de", mode: "mindwtr" }).due, "2026-11-18", "/due: token");
  assert.strictEqual(QuickAdd.parseDate("demain 15:00", now, { lang: "fr" }), "2026-11-17T15:00", "parseDate with time");
  // English always works, and other languages' words stay literal without their language
  assert.strictEqual(due("Buy milk tomorrow", "de")[0], "2026-11-17");
  assert.strictEqual(due("Milch kaufen morgen", "en")[0], null);
  assert.strictEqual(due("Milch kaufen morgen", undefined)[0], null);
});

/* IX-U7 (Mindwtr 285): plural forms follow Intl.PluralRules per language (Polish/Russian one/few/many, CJK one form). */
T("IX-U7 plural rules per language", () => {
  const t = (c, k, n) => { I18n.setLanguage(c); return I18n.t(k, { count: n }); };
  assert.deepStrictEqual([1, 3, 5, 22, 25].map(n => t("pl", "io.go", n)), ["Importuj 1 zadanie", "Importuj 3 zadania", "Importuj 5 zadań", "Importuj 22 zadania", "Importuj 25 zadań"]);
  assert.deepStrictEqual([1, 2, 5, 21, 11].map(n => t("ru", "io.go", n)), ["Импортировать 1 задачу", "Импортировать 2 задачи", "Импортировать 5 задач", "Импортировать 21 задачу", "Импортировать 11 задач"]);
  assert.deepStrictEqual([1, 7].map(n => t("ja", "io.go", n)), ["1 件のタスクをインポート", "7 件のタスクをインポート"]);
  assert.deepStrictEqual([1, 4].map(n => t("it", "tt.cdLeft", n)), ["Manca 1 giorno", "Mancano 4 giorni"]);
  assert.deepStrictEqual([1, 4].map(n => t("nl", "sync.devices", n)), ["1 apparaat", "4 apparaten"]);
  assert.strictEqual(t("tr", "sync.conflicts", 0), "Çakışma yok", "=0 branch kept");
  // every plural message in a Polish/Russian catalogue has the few and many forms its numbers need
  for (const c of ["pl", "ru"]) for (const [k, v] of Object.entries(cats[c])) if (/plural,/.test(v) && /\bone\s*\{/.test(v)) assert.ok(/\bfew\s*\{/.test(v) && /\bmany\s*\{/.test(v), `${c} ${k} lacks few/many`);
  I18n.setLanguage("en");
});

/* IX-U8 (Mindwtr 285): quick-add date words for the new languages; CJK has no spaces between words. */
T("IX-U8 quick-add date words in Italian, Dutch, Polish, Russian, Turkish, Persian, Japanese, Chinese, Korean", () => {
  const now = new Date(2026, 10, 16, 10, 0); // Monday
  const due = (text, lang, mode) => { const r = QuickAdd.parse(text, { now, lang, mode: mode || "mindwtr" }); return [r.due || r.planned || null, r.title]; };
  const cases = [
    ["it", "Comprare il pane domani", "2026-11-17", "Comprare il pane"], ["it", "Riunione lunedì prossimo", "2026-11-23"], ["it", "Pagare tra 3 giorni", "2026-11-19"], ["it", "Rapporto la settimana prossima", "2026-11-23"], ["it", "Cena venerdì", "2026-11-20"],
    ["nl", "Melk kopen morgen", "2026-11-17", "Melk kopen"], ["nl", "Vergadering volgende maandag", "2026-11-23"], ["nl", "Betalen over 2 weken", "2026-11-30"], ["nl", "Rapport overmorgen", "2026-11-18"],
    ["pl", "Kupić mleko jutro", "2026-11-17", "Kupić mleko"], ["pl", "Spotkanie w przyszły piątek", "2026-11-20"], ["pl", "Zapłacić za 3 dni", "2026-11-19"], ["pl", "Raport pojutrze", "2026-11-18"], ["pl", "Zadzwonić dziś", "2026-11-16"],
    ["ru", "Купить молоко завтра", "2026-11-17", "Купить молоко"], ["ru", "Встреча в следующую пятницу", "2026-11-20"], ["ru", "Оплатить через 3 дня", "2026-11-19"], ["ru", "Отчёт послезавтра", "2026-11-18"], ["ru", "Позвонить во вторник", "2026-11-17"], ["ru", "Купить хлеб Завтра", "2026-11-17"],
    ["tr", "Süt al yarın", "2026-11-17", "Süt al"], ["tr", "Toplantı gelecek cuma", "2026-11-20"], ["tr", "Fatura 3 gün sonra", "2026-11-19"], ["tr", "Rapor haftaya", "2026-11-23"], ["tr", "Toplantı cumartesi", "2026-11-21"], ["tr", "Rapor cumaya", "2026-11-20"],
    ["fa", "خرید شیر فردا", "2026-11-17", "خرید شیر"], ["fa", "جلسه پس‌فردا", "2026-11-18"], ["fa", "پرداخت ۳ روز دیگر", "2026-11-19"], ["fa", "جلسه سه‌شنبه", "2026-11-17"], ["fa", "جلسه سه شنبه", "2026-11-17"], ["fa", "تماس شنبه", "2026-11-21"], ["fa", "گزارش هفته بعد", "2026-11-23"],
    ["ja", "牛乳を買う明日", "2026-11-17", "牛乳を買う"], ["ja", "レポート明後日", "2026-11-18"], ["ja", "支払い3日後", "2026-11-19"], ["ja", "会議来週の金曜日", "2026-11-27"], ["ja", "会議金曜日", "2026-11-20"], ["ja", "提出明日までに", "2026-11-17", "提出"],
    ["zh-CN", "买牛奶明天", "2026-11-17", "买牛奶"], ["zh-CN", "开会下周五", "2026-11-27"], ["zh-CN", "付款3天后", "2026-11-19"], ["zh-CN", "交报告两周后", "2026-11-30"], ["zh-CN", "报告后天", "2026-11-18"],
    ["ko", "우유 사기 내일", "2026-11-17", "우유 사기"], ["ko", "회의 다음 주 금요일", "2026-11-27"], ["ko", "결제 3일 후", "2026-11-19"], ["ko", "보고서 내일까지", "2026-11-17", "보고서"], ["ko", "보고서 모레", "2026-11-18"],
  ];
  for (const [lang, text, want, title] of cases) {
    const [d, t] = due(text, lang); assert.strictEqual(d && d.slice(0, 10), want, `${lang} "${text}" → ${d}`);
    if (title) assert.strictEqual(t, title, `${lang} "${text}" title`); else assert.ok(t && t.length < text.length, `date words removed from "${t}"`);
  }
  // CJK in the other quick-add styles: date words anywhere, even with no spaces, and no gap is left behind
  assert.deepStrictEqual(due("明日牛乳を買う", "ja", "trellis"), ["2026-11-17", "牛乳を買う"]);
  assert.deepStrictEqual(due("牛乳を明日買う", "ja", "ticktick"), ["2026-11-17", "牛乳を買う"]);
  assert.deepStrictEqual(due("明天买牛奶", "zh-CN", "todoist"), ["2026-11-17", "买牛奶"]);
  assert.strictEqual(due("Spesa domani", "it", "vikunja")[0], "2026-11-17");
  assert.strictEqual(QuickAdd.parseDate("завтра 15:00", now, { lang: "ru" }), "2026-11-17T15:00", "parseDate with time");
  // English keeps working; words of another language stay literal without it
  assert.strictEqual(due("Buy milk tomorrow", "ja")[0], "2026-11-17");
  assert.strictEqual(due("牛乳を買う明日", "en")[0], null);
  assert.strictEqual(due("Kupić mleko jutro", "ru")[0], null);
});

/* IX-U9 (Mindwtr 285): the eight languages added after Mindwtr's list — Traditional Chinese, Hindi, Vietnamese, Ukrainian,
   Czech, Swedish, Danish, Hungarian: native names, browser detection, translations, plural rules, quick-add date words. */
T("IX-U9 Traditional Chinese, Hindi, Vietnamese, Ukrainian, Czech, Swedish, Danish and Hungarian", () => {
  const ADDED = ["zh-Hant", "hi", "vi", "uk", "cs", "sv", "da", "hu"];
  for (const c of ADDED) assert.ok(CODES.includes(c), c + " shipped");
  const names = Object.fromEntries(I18n.languages().map(l => [l.code, l.name]));
  assert.deepStrictEqual(ADDED.map(c => names[c]), ["繁體中文", "हिन्दी", "Tiếng Việt", "Українська", "Čeština", "Svenska", "Dansk", "Magyar"], "native names");
  for (const [l, c] of [["zh-TW", "zh-Hant"], ["zh-HK", "zh-Hant"], ["zh-MO", "zh-Hant"], ["zh-Hant-TW", "zh-Hant"], ["zh_TW", "zh-Hant"], ["zh-CN", "zh-CN"], ["zh", "zh-CN"], ["hi-IN", "hi"], ["vi-VN", "vi"], ["uk-UA", "uk"], ["cs-CZ", "cs"], ["sv-SE", "sv"], ["da-DK", "da"], ["hu-HU", "hu"]]) assert.strictEqual(I18nX.resolve(l), c, l);
  const today = { "zh-Hant": "今天", hi: "आज", vi: "Hôm nay", uk: "Сьогодні", cs: "Dnes", sv: "Idag", da: "I dag", hu: "Ma" };
  const inbox = { "zh-Hant": "收件匣", hi: "इनबॉक्स", vi: "Hộp thư đến", uk: "Вхідні", cs: "Doručené", sv: "Inkorg", da: "Indbakke", hu: "Beérkezett" };
  for (const c of ADDED) { I18n.setLanguage(c); assert.strictEqual(I18n.t("nav.today"), today[c], c); assert.strictEqual(I18n.t("nav.inbox"), inbox[c], c); assert.notStrictEqual(I18n.t("w5u.qaDue"), "Add due date", c + " covers the newest blocks"); }
  const t = (c, k, n) => { I18n.setLanguage(c); return I18n.t(k, { count: n }); };
  assert.deepStrictEqual([1, 2, 5].map(n => t("uk", "sync.devices", n)), ["1 пристрій", "2 пристрої", "5 пристроїв"]);
  assert.deepStrictEqual([1, 3, 7].map(n => t("cs", "gcal.events", n)), ["1 událost", "3 události", "7 událostí"]);
  assert.deepStrictEqual([1, 2].map(n => t("sv", "alerts.count", n)), ["1 påminnelse", "2 påminnelser"]);
  assert.deepStrictEqual([1, 2].map(n => t("da", "sync.devices", n)), ["1 enhed", "2 enheder"]);
  assert.deepStrictEqual([1, 4].map(n => t("hu", "gcal.events", n)), ["1 esemény", "4 esemény"]);
  assert.deepStrictEqual([1, 4].map(n => t("vi", "gcal.events", n)), ["1 sự kiện", "4 sự kiện"]);
  assert.deepStrictEqual([1, 4].map(n => t("hi", "capture.many", n)), ["1 कार्य जोड़ा जाएगा", "4 कार्य जोड़े जाएँगे"]);
  assert.strictEqual(t("vi", "sync.conflicts", 0), "Không có xung đột", "=0 branch kept");
  // every plural message in a Ukrainian catalogue has the few and many forms; Czech has few
  for (const [k, v] of Object.entries(cats.uk)) if (/plural,/.test(v) && /\bone\s*\{/.test(v)) assert.ok(/\bfew\s*\{/.test(v) && /\bmany\s*\{/.test(v), `uk ${k} lacks few/many`);
  for (const [k, v] of Object.entries(cats.cs)) if (/plural,/.test(v) && /\bone\s*\{/.test(v)) assert.ok(/\bfew\s*\{/.test(v), `cs ${k} lacks few`);
  I18n.setLanguage("en");
  // quick-add date words
  const now = new Date(2026, 10, 16, 10, 0); // Monday
  const due = (text, lang, mode) => { const r = QuickAdd.parse(text, { now, lang, mode: mode || "mindwtr" }); return [r.due || r.planned || null, r.title]; };
  const cases = [
    ["zh-Hant", "買牛奶明天", "2026-11-17", "買牛奶"], ["zh-Hant", "開會下週五", "2026-11-27"], ["zh-Hant", "付款3天後", "2026-11-19"], ["zh-Hant", "交報告兩週後", "2026-11-30"], ["zh-Hant", "報告後天", "2026-11-18"], ["zh-Hant", "開會星期三", "2026-11-18"],
    ["hi", "दूध खरीदना कल", "2026-11-17", "दूध खरीदना"], ["hi", "रिपोर्ट परसों", "2026-11-18"], ["hi", "भुगतान ३ दिन बाद", "2026-11-19"], ["hi", "भुगतान 3 दिन में", "2026-11-19"], ["hi", "बैठक अगले शुक्रवार", "2026-11-20"], ["hi", "बैठक अगले हफ़्ते", "2026-11-23"], ["hi", "बैठक शुक्रवार को", "2026-11-20"],
    ["vi", "Mua sữa ngày mai", "2026-11-17", "Mua sữa"], ["vi", "Họp thứ sáu tới", "2026-11-20"], ["vi", "Trả tiền sau 3 ngày", "2026-11-19"], ["vi", "Báo cáo 2 tuần nữa", "2026-11-30"], ["vi", "Gọi điện hôm nay", "2026-11-16"], ["vi", "Báo cáo tuần sau", "2026-11-23"],
    ["uk", "Купити молоко завтра", "2026-11-17", "Купити молоко"], ["uk", "Зустріч у наступну п'ятницю", "2026-11-20"], ["uk", "Оплатити через 3 дні", "2026-11-19"], ["uk", "Звіт післязавтра", "2026-11-18"], ["uk", "Подзвонити у вівторок", "2026-11-17"], ["uk", "Звіт наступного тижня", "2026-11-23"],
    ["cs", "Koupit mléko zítra", "2026-11-17", "Koupit mléko"], ["cs", "Schůzka příští pátek", "2026-11-20"], ["cs", "Zaplatit za 3 dny", "2026-11-19"], ["cs", "Zpráva pozítří", "2026-11-18"], ["cs", "Zavolat ve středu", "2026-11-18"],
    ["sv", "Köpa mjölk imorgon", "2026-11-17", "Köpa mjölk"], ["sv", "Möte i morgon", "2026-11-17"], ["sv", "Möte nästa fredag", "2026-11-20"], ["sv", "Betala om 3 dagar", "2026-11-19"], ["sv", "Rapport i övermorgon", "2026-11-18"], ["sv", "Middag på lördag", "2026-11-21"],
    ["da", "Køb mælk i morgen", "2026-11-17", "Køb mælk"], ["da", "Møde næste fredag", "2026-11-20"], ["da", "Betal om 2 uger", "2026-11-30"], ["da", "Rapport i overmorgen", "2026-11-18"], ["da", "Ring i dag", "2026-11-16"],
    ["hu", "Tejet venni holnap", "2026-11-17", "Tejet venni"], ["hu", "Megbeszélés pénteken", "2026-11-20"], ["hu", "Fizetés 3 nap múlva", "2026-11-19"], ["hu", "Jelentés holnapután", "2026-11-18"], ["hu", "Jelentés jövő héten", "2026-11-23"], ["hu", "Jelentés keddig", "2026-11-17"], ["hu", "Fizetés két hét múlva", "2026-11-30"],
  ];
  for (const [lang, text, want, title] of cases) {
    const [d, tt] = due(text, lang); assert.strictEqual(d && d.slice(0, 10), want, `${lang} "${text}" → ${d}`);
    if (title) assert.strictEqual(tt, title, `${lang} "${text}" title`); else assert.ok(tt && tt.length < text.length, `date words removed from "${tt}"`);
  }
  assert.deepStrictEqual(due("明天買牛奶", "zh-Hant", "todoist"), ["2026-11-17", "買牛奶"], "Traditional Chinese without spaces, anywhere");
  assert.deepStrictEqual(due("明天買牛奶", "zh-TW", "todoist"), ["2026-11-17", "買牛奶"], "zh-TW locale reads the same words");
  assert.strictEqual(QuickAdd.parseDate("holnap 15:00", now, { lang: "hu" }), "2026-11-17T15:00");
  assert.strictEqual(QuickAdd.parseDate("कल 15:00", now, { lang: "hi" }), "2026-11-17T15:00");
  assert.strictEqual(due("Köpa mjölk imorgon", "en")[0], null, "Swedish words stay literal in English");
  assert.strictEqual(due("Buy milk tomorrow", "hu")[0], "2026-11-17", "English keeps working");
});

/* IX-U10 (Mindwtr 285): Indonesian, Thai, Greek, Romanian, Hebrew (right-to-left), Bulgarian and Finnish: native names,
   browser detection (old iw/in codes too), full translations, plural rules, quick-add date words. */
T("IX-U10 Indonesian, Thai, Greek, Romanian, Hebrew, Bulgarian and Finnish", () => {
  const ADDED = ["id", "th", "el", "ro", "he", "bg", "fi"];
  for (const c of ADDED) assert.ok(CODES.includes(c), c + " shipped");
  const names = Object.fromEntries(I18n.languages().map(l => [l.code, l.name]));
  assert.deepStrictEqual(ADDED.map(c => names[c]), ["Bahasa Indonesia", "ไทย", "Ελληνικά", "Română", "עברית", "Български", "Suomi"], "native names");
  for (const [l, c] of [["id-ID", "id"], ["in", "id"], ["th-TH", "th"], ["el-GR", "el"], ["el-CY", "el"], ["ro-RO", "ro"], ["ro-MD", "ro"], ["he-IL", "he"], ["iw", "he"], ["iw-IL", "he"], ["bg-BG", "bg"], ["fi-FI", "fi"]]) assert.strictEqual(I18nX.resolve(l), c, l);
  assert.strictEqual(I18nX.LANGS.find(l => l[0] === "he")[2], "rtl", "Hebrew is right-to-left");
  const today = { id: "Hari Ini", th: "วันนี้", el: "Σήμερα", ro: "Azi", he: "היום", bg: "Днес", fi: "Tänään" };
  const tour = { id: "Tur singkat", th: "ทัวร์ด่วน", el: "Γρήγορη περιήγηση", ro: "Tur rapid", he: "סיור קצר", bg: "Бърза обиколка", fi: "Pikaesittely" };
  for (const c of ADDED) {
    I18n.setLanguage(c); assert.strictEqual(I18n.t("nav.today"), today[c], c); assert.strictEqual(I18n.t("w7u.tOpen"), tour[c], c + " covers the wave-7 blocks");
    for (const k of ["ux.f.notes", "w5u.qaDue", "w7u.galTitle", "w7d.fest.springFestival", "i7.s.Nothingduetoday_1yvzeh8"]) assert.notStrictEqual(I18n.t(k), EN[k], `${c} translates ${k}`);
  }
  const t = (c, k, n) => { I18n.setLanguage(c); return I18n.t(k, { count: n }); };
  assert.deepStrictEqual([1, 2, 20, 21].map(n => t("ro", "i7.p.task", n)), ["1 sarcină", "2 sarcini", "20 de sarcini", "21 de sarcini"], "Romanian one / few / other (20+ takes “de”)");
  assert.deepStrictEqual([1, 2, 3].map(n => t("he", "i7.p.task", n)), ["משימה אחת", "שתי משימות", "3 משימות"], "Hebrew one / two / other");
  assert.deepStrictEqual([1, 5].map(n => t("id", "i7.p.task", n)), ["1 tugas", "5 tugas"], "Indonesian has one form");
  assert.deepStrictEqual([1, 5].map(n => t("th", "i7.p.task", n)), ["1 งาน", "5 งาน"], "Thai has one form");
  assert.deepStrictEqual([1, 2].map(n => t("el", "i7.p.task", n)), ["1 εργασία", "2 εργασίες"]);
  assert.deepStrictEqual([1, 2].map(n => t("bg", "i7.p.task", n)), ["1 задача", "2 задачи"]);
  assert.deepStrictEqual([1, 2].map(n => t("fi", "i7.p.task", n)), ["1 tehtävä", "2 tehtävää"]);
  // plural branches follow Intl.PluralRules: Romanian messages with a one form also have few; Hebrew i7 messages have two
  for (const [k, v] of Object.entries(cats.ro)) if (/plural,/.test(v) && /\bone\s*\{/.test(v) && k.startsWith("i7.")) assert.ok(/\bfew\s*\{/.test(v), `ro ${k} lacks few`);
  for (const [k, v] of Object.entries(cats.he)) if (/plural,/.test(v) && /\bone\s*\{/.test(v) && k.startsWith("i7.")) assert.ok(/\btwo\s*\{/.test(v), `he ${k} lacks two`);
  I18n.setLanguage("en");
  const now = new Date(2026, 10, 16, 10, 0); // Monday
  const due = (text, lang, mode) => { const r = QuickAdd.parse(text, { now, lang, mode: mode || "mindwtr" }); return [r.due || r.planned || null, r.title]; };
  const cases = [
    ["id", "Beli susu besok", "2026-11-17", "Beli susu"], ["id", "Rapat lusa", "2026-11-18"], ["id", "Bayar dalam 3 hari", "2026-11-19"], ["id", "Rapat Jumat depan", "2026-11-20"], ["id", "Laporan minggu depan", "2026-11-23"], ["id", "Telepon hari ini", "2026-11-16"],
    ["th", "ซื้อนม พรุ่งนี้", "2026-11-17", "ซื้อนม"], ["th", "ประชุม มะรืนนี้", "2026-11-18"], ["th", "จ่ายเงิน อีก 3 วัน", "2026-11-19"], ["th", "ประชุม วันศุกร์หน้า", "2026-11-20", "ประชุม"], ["th", "ประชุม วันศุกร์", "2026-11-20"],
    ["el", "Αγορά γάλα αύριο", "2026-11-17", "Αγορά γάλα"], ["el", "Συνάντηση μεθαύριο", "2026-11-18"], ["el", "Πληρωμή σε 3 μέρες", "2026-11-19"], ["el", "Συνάντηση την επόμενη Παρασκευή", "2026-11-20"], ["el", "Αναφορά την επόμενη εβδομάδα", "2026-11-23"],
    ["ro", "Cumpără lapte mâine", "2026-11-17", "Cumpără lapte"], ["ro", "Ședință poimâine", "2026-11-18"], ["ro", "Plătește în 3 zile", "2026-11-19"], ["ro", "Ședință vinerea viitoare", "2026-11-20"], ["ro", "Ședință lunea viitoare", "2026-11-23"], ["ro", "Raport săptămâna viitoare", "2026-11-23"],
    ["he", "לקנות חלב מחר", "2026-11-17", "לקנות חלב"], ["he", "פגישה מחרתיים", "2026-11-18"], ["he", "לשלם בעוד 3 ימים", "2026-11-19"], ["he", "לשלם בעוד יומיים", "2026-11-18"], ["he", "פגישה ביום שישי הבא", "2026-11-20"], ["he", "דוח בשבוע הבא", "2026-11-23"],
    ["bg", "Купи мляко утре", "2026-11-17", "Купи мляко"], ["bg", "Среща вдругиден", "2026-11-18"], ["bg", "Плати след 3 дни", "2026-11-19"], ["bg", "Среща следващия петък", "2026-11-20"], ["bg", "Отчет следващата седмица", "2026-11-23"],
    ["fi", "Osta maitoa huomenna", "2026-11-17", "Osta maitoa"], ["fi", "Kokous ylihuomenna", "2026-11-18"], ["fi", "Maksa 3 päivän päästä", "2026-11-19"], ["fi", "Kokous ensi perjantaina", "2026-11-20"], ["fi", "Raportti ensi viikolla", "2026-11-23"],
  ];
  for (const [lang, text, want, title] of cases) {
    const [d, tt] = due(text, lang); assert.strictEqual(d && d.slice(0, 10), want, `${lang} "${text}" → ${d}`);
    if (title) assert.strictEqual(tt, title, `${lang} "${text}" title`); else assert.ok(tt && tt.length < text.length, `date words removed from "${tt}"`);
  }
  assert.deepStrictEqual(due("ซื้อนมพรุ่งนี้", "th", "todoist"), ["2026-11-17", "ซื้อนม"], "Thai without spaces");
  assert.strictEqual(due("Osta maitoa huomenna", "en")[0], null, "Finnish words stay literal in English");
  assert.strictEqual(due("Buy milk tomorrow", "he")[0], "2026-11-17", "English keeps working");
});

/* IX-U11 (Todoist 146): quick add reads a time of day in every shipped language, in that language's own words
   ("um 15 Uhr", "alle 15", "klo 15", "בשעה 15:00", "บ่าย 3 โมง", "la 3 seara") as well as in English. */
T("IX-U11 localized time phrases in quick add, every language", () => {
  const now = new Date(2026, 10, 16, 10, 0);
  const cases = [
    ["en", "Call Anna tomorrow at 3pm", "Call Anna"], ["es", "Llamar a Ana mañana a las 3 de la tarde", "Llamar a Ana"], ["de", "Anna anrufen morgen um 15 Uhr", "Anna anrufen"],
    ["fr", "Appeler Anna demain à 15h", "Appeler Anna"], ["pt-BR", "Ligar para Ana amanhã às 15h", "Ligar para Ana"], ["ar", "الاتصال بآنا غدا الساعة 3 مساءً", "الاتصال بآنا"],
    ["it", "Chiamare Anna domani alle 15", "Chiamare Anna"], ["nl", "Anna bellen morgen om 15 uur", "Anna bellen"], ["pl", "Zadzwonić do Anny jutro o 15:00", "Zadzwonić do Anny"],
    ["ja", "アンナに電話 明日午後3時", "アンナに電話"], ["zh-CN", "给安娜打电话 明天下午3点", "给安娜打电话"], ["ko", "안나에게 전화 내일 오후 3시", "안나에게 전화"],
    ["ru", "Позвонить Анне завтра в 15:00", "Позвонить Анне"], ["tr", "Anna’yı ara yarın saat 15:00", "Anna’yı ara"], ["fa", "تماس با آنا فردا ساعت ۱۵", "تماس با آنا"],
    ["zh-Hant", "打電話給安娜 明天下午3點", "打電話給安娜"], ["hi", "अन्ना को फ़ोन कल दोपहर 3 बजे", "अन्ना को फ़ोन"], ["vi", "Gọi cho Anna ngày mai lúc 15:00", "Gọi cho Anna"],
    ["uk", "Подзвонити Анні завтра о 15:00", "Подзвонити Анні"], ["cs", "Zavolat Anně zítra v 15:00", "Zavolat Anně"], ["sv", "Ring Anna imorgon kl 15", "Ring Anna"],
    ["da", "Ring til Anna i morgen kl. 15", "Ring til Anna"], ["hu", "Felhívni Annát holnap délután 3-kor", "Felhívni Annát"], ["id", "Telepon Anna besok jam 15:00", "Telepon Anna"],
    ["th", "โทรหาแอนนา พรุ่งนี้ บ่าย 3 โมง", "โทรหาแอนนา"], ["el", "Τηλεφώνημα στην Άννα αύριο στις 3 μ.μ.", "Τηλεφώνημα στην Άννα"], ["ro", "Sună-o pe Ana mâine la ora 15", "Sună-o pe Ana"],
    ["he", "להתקשר לאנה מחר בשעה 15:00", "להתקשר לאנה"], ["bg", "Обади се на Анна утре в 15 ч", "Обади се на Анна"], ["fi", "Soita Annalle huomenna klo 15", "Soita Annalle"],
  ];
  assert.deepStrictEqual(cases.map(c => c[0]).sort(), ["en"].concat(CODES).sort(), "one case per shipped language");
  for (const [lang, text, title] of cases) for (const mode of ["todoist", "mindwtr"]) {
    const r = QuickAdd.parse(text, { now, lang, mode }); assert.strictEqual(r.due || r.planned, "2026-11-17T15:00", `${lang} ${mode} "${text}"`); assert.strictEqual(r.title, title, `${lang} ${mode} title`);
  }
  // a period word after an ambiguous preposition, and "o'clock" words
  const at = (text, lang) => { const r = QuickAdd.parse(text, { now, lang, mode: "todoist" }); return r.due || r.planned; };
  assert.strictEqual(at("Ședință mâine la 3 seara", "ro"), "2026-11-17T15:00");
  assert.strictEqual(at("Среща утре в 3 следобед", "bg"), "2026-11-17T15:00");
  assert.strictEqual(at("Sprawdzić jutro o 5 rano", "pl"), "2026-11-17T05:00");
  assert.strictEqual(at("ประชุมพรุ่งนี้ 9 โมง", "th"), "2026-11-17T09:00");
  assert.strictEqual(at("Kokous huomenna klo 15.30", "fi"), "2026-11-17T15:30");
  assert.strictEqual(at("פגישה מחר ב-3 אחר הצהריים", "he"), "2026-11-17T15:00");
});

/* IX-U40: a string the start-up code uses is in the embedded English catalogue (js/i18n/i18n-en.js) as in locales/en.json, in
   the same order; the others are listed in locales/lazy.json. parity.smoke.js checks the same in the browser tier only. */
T("IX-U40 locales/en.json is the embedded English catalogue plus the strings of locales/lazy.json", () => {
  const lazy = JSON.parse(fs.readFileSync(path.join(ROOT, "locales/lazy.json"), "utf8")).keys;
  const isLazy = k => lazy.some(x => (x.endsWith("*") ? k.startsWith(x.slice(0, -1)) : k === x));
  const core = Object.entries(EN).filter(([k]) => k in I18n.EN || !isLazy(k));
  assert.deepStrictEqual(core.map(([k]) => k).filter(k => !(k in I18n.EN)), [], "in en.json only: add them to js/i18n/i18n-en.js, or to lazy.json when only lazy code uses them");
  assert.ok(JSON.stringify(Object.fromEntries(core)) === JSON.stringify(I18n.EN), "same keys, texts and order");
});

console.log(fails.length ? `\n${fails.length} failed, ${n} passed` : `i18n-extra.test.js: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
