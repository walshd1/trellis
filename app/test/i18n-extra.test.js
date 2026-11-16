/* Internationalisation (js/i18n-extra.js, locales/*.json, localized date words in js/parse.js).
   Run: node test/i18n-extra.test.js */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const ROOT = path.join(__dirname, "..");
const I18n = require("../js/i18n.js");
global.I18n = I18n; // i18n-extra.js registers its catalogues on the global I18n
const I18nX = require("../js/i18n-extra.js");
const { QuickAdd } = require("../js/parse.js");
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
   Strict: a key added to EN (js/i18n.js + locales/en.json) must be translated in every locale in the same change, or be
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

/* IX-U2: the catalogues embedded in js/i18n-extra.js equal locales/<code>.json (the artifact cannot fetch them). */
T("IX-U2 embedded catalogues match locales/*.json", () => {
  const d = Embed.decode(I18nX.CATS);
  for (const c of CODES) assert.deepStrictEqual(d[c], cats[c], c + " differs: run node scripts/i18n-embed.js");
  const src = fs.readFileSync(path.join(ROOT, "js/i18n-extra.js"), "utf8");
  assert.strictEqual(Embed.render(src), src, "embedded block out of date");
});

/* IX-U3: the catalogues load into I18n, translate and keep English as fallback; native language names. */
T("IX-U3 I18n lists and switches the shipped languages", () => {
  const codes = I18n.languages().map(l => l.code);
  for (const c of ["en"].concat(CODES)) assert.ok(codes.includes(c), "language " + c);
  assert.strictEqual(CODES.length, 14, "14 languages besides English");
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
  assert.deepStrictEqual(I18nX.LANGS.filter(l => l[2] === "rtl").map(l => l[0]), ["ar", "fa"], "Arabic and Persian are right-to-left");
  assert.strictEqual(I18n.setLanguage("auto"), "en", "automatic resolves to the browser language (none in Node → English)");
});

/* IX-U4: language resolution and first day of the week per locale. */
T("IX-U4 resolve language codes and week starts", () => {
  assert.strictEqual(I18nX.resolve("de-AT"), "de"); assert.strictEqual(I18nX.resolve("pt-PT"), "pt-BR"); assert.strictEqual(I18nX.resolve("es-MX"), "es");
  assert.strictEqual(I18nX.resolve("ar-EG"), "ar"); assert.strictEqual(I18nX.resolve("ja"), "ja"); assert.strictEqual(I18nX.resolve("auto"), "en");
  assert.strictEqual(I18nX.resolve("zh-TW"), "zh-CN"); assert.strictEqual(I18nX.resolve("fa-IR"), "fa"); assert.strictEqual(I18nX.resolve("pl-PL"), "pl"); assert.strictEqual(I18nX.resolve("sv"), "en");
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

console.log(fails.length ? `\n${fails.length} failed, ${n} passed` : `i18n-extra.test.js: ${n} checks passed`);
process.exit(fails.length ? 1 : 0);
