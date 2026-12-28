/* Vendored from the Trellis app (js/core/parse-langs.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis — the quick-add parser's date and time words in the interface languages (js/core/parse.js LOC_WORDS and
 * TIME_WORDS, moved out of start-up: about 37 KB that only a non-English interface needs).
 * Loads lazily: js/i18n/languages.js loads it together with a non-English language's catalogue (Languages.ensure, and the
 * start-up preload waits for both), so the parser knows the words before the first screen in that language is drawn.
 * Until it is in, the parser reads English words only (as for a language without its own words).
 * Node: parse.js requires it (module.exports = { words, times }); the server vendors it next to parse.js.
 * Tests: test/startup-split.test.js, test/i18n-extra.test.js, test/i18n-extra.smoke.js. */
(() => {
  "use strict";
  /* Date words: same meanings as the English ones (see the comment above locPats in parse.js). */
  const words = {
    es: {
      prefix: "el|para(?:\\s+el)?|hasta(?:\\s+el)?", today: "hoy", tomorrow: "ma[ñn]ana", dayAfter: "pasado\\s+ma[ñn]ana", tonight: "esta\\s+noche",
      nextWeek: "(?:la\\s+)?(?:pr[óo]xima\\s+semana|semana\\s+que\\s+viene)", nextMonth: "(?:el\\s+)?(?:pr[óo]ximo\\s+mes|mes\\s+que\\s+viene)",
      weekend: "(?:este\\s+)?fin\\s+de\\s+semana", endMonth: "(?:a\\s+)?fin(?:al)?\\s+de(?:l)?\\s+mes",
      wd: ["domingo", "lunes", "martes", "mi[ée]rcoles", "jueves", "viernes", "s[áa]bado"], nextPre: "(?:el\\s+)?pr[óo]ximo|este", nextPost: "que\\s+viene|pr[óo]ximo",
      inPre: "en|dentro\\s+de", units: { day: "d[íi]as?", week: "semanas?", month: "mes(?:es)?" },
      nums: { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 },
    },
    de: {
      prefix: "am|bis(?:\\s+(?:am|zum))?", today: "heute", tomorrow: "morgen", dayAfter: "[üu]bermorgen|uebermorgen", tonight: "heute\\s+abend",
      nextWeek: "(?:n[äa]chste|naechste|kommende)\\s+woche", nextMonth: "(?:n[äa]chsten|naechsten|kommenden)\\s+monat",
      weekend: "(?:(?:am|dieses)\\s+)?wochenende", endMonth: "ende\\s+des\\s+monats|monatsende",
      wd: ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag|sonnabend"], nextPre: "(?:am\\s+)?(?:n[äa]chsten|naechsten|kommenden)|n[äa]chster|kommender|diesen", nextPost: "",
      inPre: "in", units: { day: "tag(?:en)?|tage", week: "wochen?", month: "monat(?:en)?" },
      nums: { einem: 1, einer: 1, ein: 1, eine: 1, zwei: 2, drei: 3, vier: 4, "f[üu]nf": 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 },
    },
    fr: {
      prefix: "le|pour(?:\\s+le)?|d'ici(?:\\s+le)?|avant(?:\\s+le)?", today: "aujourd['’]hui", tomorrow: "demain", dayAfter: "apr[èe]s[-\\s]demain", tonight: "ce\\s+soir",
      nextWeek: "(?:la\\s+)?semaine\\s+prochaine", nextMonth: "(?:le\\s+)?mois\\s+prochain", weekend: "ce\\s+week[-\\s]?end", endMonth: "(?:[àa]\\s+la\\s+)?fin\\s+du\\s+mois",
      wd: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"], nextPre: "ce", nextPost: "prochain",
      inPre: "dans", units: { day: "jours?", week: "semaines?", month: "mois" },
      nums: { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 },
    },
    pt: {
      prefix: "n[ao]|para(?:\\s+[ao])?|at[ée](?:\\s+[ao])?", today: "hoje", tomorrow: "amanh[ãa]", dayAfter: "depois\\s+de\\s+amanh[ãa]", tonight: "hoje\\s+[àa]\\s+noite",
      nextWeek: "(?:na\\s+)?(?:pr[óo]xima\\s+semana|semana\\s+que\\s+vem)", nextMonth: "(?:no\\s+)?(?:pr[óo]ximo\\s+m[êe]s|m[êe]s\\s+que\\s+vem)",
      weekend: "(?:(?:neste|este|no)\\s+)?fim\\s+de\\s+semana", endMonth: "(?:no\\s+)?fim\\s+do\\s+m[êe]s",
      wd: ["domingo", "segunda(?:[-\\s]feira)?", "ter[çc]a(?:[-\\s]feira)?", "quarta(?:[-\\s]feira)?", "quinta(?:[-\\s]feira)?", "sexta(?:[-\\s]feira)?", "s[áa]bado"],
      nextPre: "(?:n[ao]\\s+)?pr[óo]xim[ao]|nest[ae]", nextPost: "que\\s+vem",
      inPre: "em|daqui\\s+a", units: { day: "dias?", week: "semanas?", month: "m[êe]s(?:es)?" },
      nums: { um: 1, uma: 1, dois: 2, duas: 2, "tr[êe]s": 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 },
    },
    ar: {
      prefix: "في|يوم|بحلول", today: "اليوم", tomorrow: "غدا|غداً|غدًا|بكرة|بكره", dayAfter: "بعد\\s+غد|بعد\\s+غدٍ|بعد\\s+بكرة", tonight: "الليلة|هذه\\s+الليلة",
      nextWeek: "الأسبوع\\s+(?:القادم|المقبل|الجاي)|الاسبوع\\s+(?:القادم|المقبل|الجاي)", nextMonth: "الشهر\\s+(?:القادم|المقبل|الجاي)",
      weekend: "(?:في\\s+)?(?:عطلة\\s+)?نهاية\\s+(?:هذا\\s+)?الأسبوع|(?:في\\s+)?(?:عطلة\\s+)?نهاية\\s+الاسبوع", endMonth: "(?:في\\s+)?نهاية\\s+الشهر|آخر\\s+الشهر",
      wd: ["الأحد|الاحد", "الإثنين|الاثنين", "الثلاثاء", "الأربعاء|الاربعاء", "الخميس", "الجمعة", "السبت"], nextPre: "يوم", nextPost: "القادم|المقبل|الجاي",
      inPre: "بعد|خلال", units: { day: "أيام|ايام|يوما|يومًا|يوم", week: "أسابيع|اسابيع|أسبوع|اسبوع", month: "أشهر|اشهر|شهور|شهر" },
      dual: { day: "يومين", week: "أسبوعين|اسبوعين", month: "شهرين" },
      nums: { واحد: 1, اثنين: 2, ثلاثة: 3, أربعة: 4, اربعة: 4, خمسة: 5, ستة: 6, سبعة: 7, ثمانية: 8, تسعة: 9, عشرة: 10 },
    },
    it: {
      prefix: "il|per(?:\\s+il)?|entro(?:\\s+il)?", today: "oggi", tomorrow: "domani", dayAfter: "dopodomani|dopo\\s+domani", tonight: "stasera|questa\\s+sera",
      nextWeek: "(?:la\\s+)?(?:settimana\\s+prossima|prossima\\s+settimana)", nextMonth: "(?:il\\s+)?(?:mese\\s+prossimo|prossimo\\s+mese)",
      weekend: "(?:questo\\s+|nel\\s+|il\\s+)?(?:fine\\s+settimana|weekend)", endMonth: "(?:a\\s+|alla\\s+)?fine\\s+(?:del\\s+)?mese",
      wd: ["domenica", "luned[ìi]", "marted[ìi]", "mercoled[ìi]", "gioved[ìi]", "venerd[ìi]", "sabato"], nextPre: "(?:il\\s+|la\\s+)?prossim[oa]|quest[oa]", nextPost: "prossim[oa]",
      inPre: "tra|fra|entro", units: { day: "giorn[oi]", week: "settiman[ae]", month: "mes[ei]" },
      nums: { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 },
    },
    nl: {
      prefix: "op|voor|uiterlijk(?:\\s+op)?", today: "vandaag", tomorrow: "morgen", dayAfter: "overmorgen", tonight: "vanavond",
      nextWeek: "(?:volgende|komende)\\s+week", nextMonth: "(?:volgende|komende)\\s+maand",
      weekend: "(?:dit\\s+|in\\s+het\\s+)?weekend", endMonth: "(?:aan\\s+het\\s+)?einde?\\s+van\\s+de\\s+maand|eind\\s+deze\\s+maand",
      wd: ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"], nextPre: "volgende|aanstaande|komende|deze", nextPost: "",
      inPre: "over|binnen", units: { day: "dag(?:en)?", week: "weken|week", month: "maand(?:en)?" },
      nums: { "[eé][eé]n": 1, twee: 2, drie: 3, vier: 4, vijf: 5, zes: 6, zeven: 7, acht: 8, negen: 9, tien: 10 },
    },
    pl: {
      prefix: "w|we|do|na", today: "dzisiaj|dzi[śs]", tomorrow: "jutro", dayAfter: "pojutrze", tonight: "(?:dzisiaj|dzi[śs])\\s+wieczorem",
      nextWeek: "(?:w\\s+)?przysz[łl]ym\\s+tygodniu|przysz[łl]y\\s+tydzie[ńn]", nextMonth: "(?:w\\s+)?przysz[łl]ym\\s+miesi[ąa]cu|przysz[łl]y\\s+miesi[ąa]c",
      weekend: "(?:w\\s+|na\\s+)?(?:ten\\s+)?weekend", endMonth: "(?:na\\s+|pod\\s+)?koniec\\s+miesi[ąa]ca",
      wd: ["niedziel[aęe]", "poniedzia[łl]ek", "wtorek", "[śs]rod[aęe]", "czwartek", "pi[ąa]tek", "sobot[aęe]"], nextPre: "przysz[łl][yąa]|nast[ęe]pn[yąa]|ten|t[ęe]", nextPost: "",
      inPre: "za", units: { day: "dni|dzie[ńn]", week: "tygodni(?:e)?|tydzie[ńn]", month: "miesi[ąa]c(?:e|y)?|miesi[ęe]cy" },
      nums: { jeden: 1, "jedn[ąa]": 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, "pi[ęe][ćc]": 5, "sze[śs][ćc]": 6, siedem: 7, osiem: 8, "dziewi[ęe][ćc]": 9, "dziesi[ęe][ćc]": 10 },
    },
    ru: {
      prefix: "в|во|до|к|на", today: "сегодня", tomorrow: "завтра", dayAfter: "послезавтра", tonight: "сегодня\\s+вечером",
      nextWeek: "(?:на\\s+)?(?:следующей|будущей)\\s+неделе|следующая\\s+неделя", nextMonth: "(?:в\\s+)?(?:следующем|будущем)\\s+месяце|следующий\\s+месяц",
      weekend: "(?:на|в)\\s+выходные|на\\s+выходных", endMonth: "(?:в\\s+конце|к\\s+концу)\\s+месяца|конец\\s+месяца",
      wd: ["воскресенье", "понедельник", "вторник", "сред[ау]", "четверг", "пятниц[ау]", "суббот[ау]"], nextPre: "следующ(?:ий|ую|ее|ая)|ближайш(?:ий|ую|ее|ая)|эт(?:от|у|о)", nextPost: "",
      inPre: "через", units: { day: "дн(?:я|ей)|день", week: "недел(?:ю|и|ь)", month: "месяц(?:а|ев)?" },
      nums: { один: 1, одну: 1, два: 2, две: 2, три: 3, четыре: 4, пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9, десять: 10 },
    },
    tr: {
      prefix: "", today: "bug[üu]n", tomorrow: "yar[ıi]n", dayAfter: "[öo]b[üu]r\\s+g[üu]n|yar[ıi]ndan\\s+sonra", tonight: "bu\\s+ak[şs]am",
      nextWeek: "(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+hafta|haftaya", nextMonth: "(?:gelecek|[öo]n[üu]m[üu]zdeki)\\s+ay",
      weekend: "(?:bu\\s+)?hafta\\s+sonu", endMonth: "ay\\s+sonu",
      wd: ["pazar", "pazartesi", "sal[ıi]", "[çc]ar[şs]amba", "per[şs]embe", "cuma", "cumartesi"], nextPre: "gelecek|[öo]n[üu]m[üu]zdeki|bu|haftaya", nextPost: "",
      inPost: "sonra|i[çc]inde", units: { day: "g[üu]n", week: "hafta", month: "ay" }, suffix: "y?[ae]|da|de|ta|te",
      nums: { bir: 1, iki: 2, "[üu][çc]": 3, "d[öo]rt": 4, "be[şs]": 5, "alt[ıi]": 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10 },
    },
    fa: {
      prefix: "تا|در|روز", today: "امروز", tomorrow: "فردا", dayAfter: "پس[\\u200c\\s]?فردا", tonight: "امشب",
      nextWeek: "هفته(?:\\u0654|[\\u200c\\s]?ی)?\\s+(?:بعد|بعدی|آینده|دیگر)", nextMonth: "ماه(?:\\u0654|[\\u200c\\s]?ی)?\\s+(?:بعد|بعدی|آینده|دیگر)",
      weekend: "آخر\\s+هفته", endMonth: "آخر\\s+ماه",
      wd: ["یک[\\u200c\\s]?شنبه", "دو[\\u200c\\s]?شنبه", "سه[\\u200c\\s]?شنبه", "چهار[\\u200c\\s]?شنبه", "پنج[\\u200c\\s]?شنبه", "جمعه", "شنبه"].map(w => w + "(?:\\u0654|\\u200cی)?"), nextPre: "", nextPost: "آینده|بعد|بعدی",
      inPre: "ظرف|طی", inPost: "دیگر|بعد", units: { day: "روز", week: "هفته", month: "ماه" },
      nums: { یک: 1, دو: 2, سه: 3, چهار: 4, پنج: 5, شش: 6, هفت: 7, هشت: 8, نه: 9, ده: 10 },
    },
    // Japanese, Chinese: no spaces between words (cjk: date words match inside the text); Korean has spaces but particles.
    ja: {
      cjk: true, prefix: "", today: "今日|きょう|本日", tomorrow: "明日|あした|あす", dayAfter: "明後日|あさって", tonight: "今夜|今晩|今日の夜",
      nextWeek: "来週", nextMonth: "来月", weekend: "今週末|週末", endMonth: "今月末|月末",
      wd: ["日曜(?:日)?", "月曜(?:日)?", "火曜(?:日)?", "水曜(?:日)?", "木曜(?:日)?", "金曜(?:日)?", "土曜(?:日)?"], nextWeekPre: "来週の?", nextPre: "今週の?|次の", nextPost: "",
      inPost: "後", units: { day: "日", week: "週間|週", month: "[かヶカヵケ]?月" }, suffix: "までに|まで|に",
      nums: { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    zh: {
      cjk: true, prefix: "", today: "今天|今日", tomorrow: "明天|明日", dayAfter: "后天|後天", tonight: "今晚|今天晚上",
      nextWeek: "下(?:个)?(?:周|星期|礼拜)", nextMonth: "下(?:个)?月", weekend: "这个周末|本周末|周末", endMonth: "本?月底",
      wd: ["周日|周天|星期日|星期天|礼拜日|礼拜天", "周一|星期一|礼拜一", "周二|星期二|礼拜二", "周三|星期三|礼拜三", "周四|星期四|礼拜四", "周五|星期五|礼拜五", "周六|星期六|礼拜六"],
      nextWeekPre: "下个?", nextPre: "这个?|本", nextPost: "",
      inPost: "以后|之后|后|後", units: { day: "天|日", week: "个?(?:星期|礼拜)|周", month: "个?月" }, suffix: "之前|前",
      nums: { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    ko: {
      prefix: "", today: "오늘", tomorrow: "내일", dayAfter: "모레|내일\\s*모레", tonight: "오늘\\s*(?:밤|저녁)",
      nextWeek: "다음\\s*주", nextMonth: "다음\\s*달", weekend: "(?:이번\\s*)?주말", endMonth: "월말|이번\\s*달\\s*말",
      wd: ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"], nextWeekPre: "다음\\s*주", nextPre: "이번\\s*주|다음|이번", nextPost: "",
      inPost: "후|뒤|이후", units: { day: "일", week: "주일|주", month: "개월|달" }, suffix: "까지|에는|에",
      nums: {},
    },
    // Traditional Chinese (zh-Hant: Taiwan, Hong Kong): no spaces, traditional characters (simplified ones are read too).
    zht: {
      cjk: true, prefix: "", today: "今天|今日", tomorrow: "明天|明日", dayAfter: "後天|后天", tonight: "今晚|今天晚上",
      nextWeek: "下(?:個|个)?(?:週|周|星期|禮拜|礼拜)", nextMonth: "下(?:個|个)?月", weekend: "這個週末|这个周末|本週末|本周末|週末|周末", endMonth: "本?月底",
      wd: ["週日|周日|週天|星期日|星期天|禮拜日|禮拜天", "週一|周一|星期一|禮拜一", "週二|周二|星期二|禮拜二", "週三|周三|星期三|禮拜三", "週四|周四|星期四|禮拜四", "週五|周五|星期五|禮拜五", "週六|周六|星期六|禮拜六"],
      nextWeekPre: "下(?:個|个)?", nextPre: "這個?|这个?|本", nextPost: "",
      inPost: "以後|之後|以后|之后|後|后", units: { day: "天|日", week: "(?:個|个)?(?:星期|禮拜)|週|周", month: "(?:個|个)?月" }, suffix: "之前|前",
      nums: { 一: 1, 二: 2, 兩: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 },
    },
    hi: {
      prefix: "", today: "आज", tomorrow: "कल", dayAfter: "परसों", tonight: "आज\\s+रात(?:\\s+को)?",
      nextWeek: "अगले\\s+(?:हफ़्ते|हफ्ते|सप्ताह)|अगला\\s+(?:हफ़्ता|हफ्ता|सप्ताह)", nextMonth: "अगले\\s+(?:महीने|माह)|अगला\\s+महीना",
      weekend: "(?:इस\\s+)?(?:वीकेंड|वीकएंड|सप्ताहांत)(?:\\s+(?:पर|में))?", endMonth: "(?:इस\\s+)?महीने\\s+के\\s+(?:अंत|आख़िर|आखिर)(?:\\s+(?:में|तक))?",
      wd: ["रविवार|इतवार", "सोमवार", "मंगलवार", "बुधवार", "गुरुवार|बृहस्पतिवार", "शुक्रवार", "शनिवार"], nextPre: "अगले|अगला|इस|आने\\s+वाले", nextPost: "",
      inPost: "में|बाद|के\\s+बाद", units: { day: "दिनों|दिन", week: "हफ़्तों|हफ्तों|हफ़्ते|हफ्ते|सप्ताह", month: "महीनों|महीने|महीना" }, suffix: "\\s+(?:को|तक)",
      nums: { एक: 1, दो: 2, तीन: 3, चार: 4, "पाँच|पांच": 5, "छह|छः": 6, सात: 7, आठ: 8, नौ: 9, दस: 10 },
    },
    vi: {
      prefix: "v[àa]o(?:\\s+ng[àa]y)?|tr[ưu][ớo]c|đ[ếe]n|h[ạa]n", today: "h[ôo]m\\s+nay", tomorrow: "ng[àa]y\\s+mai|mai", dayAfter: "ng[àa]y\\s+kia|ng[àa]y\\s+m[ốo]t|m[ốo]t", tonight: "t[ốo]i\\s+nay|đ[êe]m\\s+nay",
      nextWeek: "tu[ầa]n\\s+(?:sau|t[ớo]i)", nextMonth: "th[áa]ng\\s+(?:sau|t[ớo]i)", weekend: "cu[ốo]i\\s+tu[ầa]n(?:\\s+n[àa]y)?", endMonth: "cu[ốo]i\\s+th[áa]ng(?:\\s+n[àa]y)?",
      wd: ["ch[ủu]\\s+nh[ậa]t", "th[ứu]\\s+(?:hai|2)", "th[ứu]\\s+(?:ba|3)", "th[ứu]\\s+(?:t[ưu]|4)", "th[ứu]\\s+(?:n[ăa]m|5)", "th[ứu]\\s+(?:s[áa]u|6)", "th[ứu]\\s+(?:b[ảa]y|7)"], nextPre: "", nextPost: "t[ớo]i|n[àa]y",
      inPre: "sau|trong", inPost: "n[ữu]a|sau", units: { day: "ng[àa]y", week: "tu[ầa]n", month: "th[áa]ng" },
      nums: { "m[ộo]t": 1, hai: 2, ba: 3, "b[ốo]n": 4, "n[ăa]m": 5, "s[áa]u": 6, "b[ảa]y": 7, "t[áa]m": 8, "ch[íi]n": 9, "m[ưu][ờo]i": 10 },
    },
    uk: {
      prefix: "в|у|до|на", today: "сьогодні", tomorrow: "завтра", dayAfter: "післязавтра", tonight: "сьогодні\\s+ввечері",
      nextWeek: "(?:на\\s+)?наступному\\s+тижні|наступного\\s+тижня|наступний\\s+тиждень", nextMonth: "(?:(?:у|в)\\s+)?наступному\\s+місяці|наступного\\s+місяця|наступний\\s+місяць",
      weekend: "(?:на|у|в)\\s+вихідні|на\\s+вихідних", endMonth: "(?:(?:у|в)\\s+кінці|до\\s+кінця)\\s+місяця|кінець\\s+місяця",
      wd: ["неділ[яюі]", "понеділ(?:ок|ка)", "вівтор(?:ок|ка)", "серед[аиу]", "четвер(?:га)?", "п['’ʼ]?ятниц[яюі]", "субот[аиу]"], nextPre: "наступн(?:ий|у|е|ого|ої)|найближч(?:ий|у|е|ого|ої)|ц(?:ей|ю|е)", nextPost: "",
      inPre: "через|за", units: { day: "дн(?:і|ів)|день", week: "тижн(?:і|ів)|тиждень", month: "місяц(?:і|ів)|місяць" },
      nums: { один: 1, одну: 1, два: 2, дві: 2, три: 3, чотири: 4, "п['’ʼ]?ять": 5, шість: 6, сім: 7, вісім: 8, "дев['’ʼ]?ять": 9, десять: 10 },
    },
    cs: {
      prefix: "v|ve|do|na", today: "dnes", tomorrow: "z[íi]tra", dayAfter: "poz[íi]t[řr][íi]", tonight: "dnes\\s+ve[čc]er",
      nextWeek: "(?:v\\s+)?p[řr][íi][šs]t[íi]m\\s+t[ýy]dnu|p[řr][íi][šs]t[íi]\\s+t[ýy]den", nextMonth: "(?:v\\s+)?p[řr][íi][šs]t[íi]m\\s+m[ěe]s[íi]ci|p[řr][íi][šs]t[íi]\\s+m[ěe]s[íi]c",
      weekend: "(?:(?:o|na|tento|tenhle)\\s+)?v[íi]kend(?:u)?", endMonth: "(?:na\\s+|ke\\s+)?konc[ie]\\s+m[ěe]s[íi]ce|konec\\s+m[ěe]s[íi]ce",
      wd: ["ned[ěe]l[eiu]", "pond[ěe]l[íi]", "[úu]ter[ýy]", "st[řr]ed[auy]", "[čc]tvrt(?:ek|ka)", "p[áa]t(?:ek|ku)", "sobot[auy]"], nextPre: "p[řr][íi][šs]t[íi]|tento|tuto|tuhle|tenhle", nextPost: "",
      inPre: "za|b[ěe]hem", units: { day: "dn[íyu]|den", week: "t[ýy]dn[ůuy]|t[ýy]den", month: "m[ěe]s[íi]c(?:e|[ůu])?" },
      nums: { jeden: 1, jednu: 1, dva: 2, "dv[ěe]": 2, "t[řr]i": 3, "[čc]ty[řr]i": 4, "p[ěe]t": 5, "[šs]est": 6, sedm: 7, osm: 8, "dev[ěe]t": 9, deset: 10 },
    },
    sv: {
      prefix: "p[åa]|till|senast(?:\\s+p[åa])?|f[öo]re", today: "i\\s*dag", tomorrow: "i\\s*morgon|imorn", dayAfter: "(?:i\\s+)?[öo]vermorgon", tonight: "i\\s*kv[äa]ll",
      nextWeek: "n[äa]sta\\s+vecka", nextMonth: "n[äa]sta\\s+m[åa]nad", weekend: "(?:(?:i|nu\\s+i|till)\\s+)?helgen", endMonth: "(?:i\\s+|vid\\s+)?slutet\\s+av\\s+m[åa]naden",
      wd: ["s[öo]ndag(?:en)?", "m[åa]ndag(?:en)?", "tisdag(?:en)?", "onsdag(?:en)?", "torsdag(?:en)?", "fredag(?:en)?", "l[öo]rdag(?:en)?"], nextPre: "n[äa]sta|kommande", nextPost: "",
      inPre: "om|inom", units: { day: "dagar|dag", week: "veckor|vecka", month: "m[åa]nader|m[åa]nad" },
      nums: { en: 1, ett: 1, "tv[åa]": 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, "[åa]tta": 8, nio: 9, tio: 10 },
    },
    da: {
      prefix: "p[åa]|til|senest(?:\\s+p[åa])?|inden|f[øo]r", today: "i\\s*dag", tomorrow: "i\\s*morgen", dayAfter: "(?:i\\s+)?overmorgen", tonight: "i\\s*aften",
      nextWeek: "n[æa]ste\\s+uge", nextMonth: "n[æa]ste\\s+m[åa]ned", weekend: "(?:(?:i|denne|til)\\s+)?weekend(?:en)?", endMonth: "(?:i\\s+|ved\\s+)?slutningen\\s+af\\s+m[åa]neden|ultimo",
      wd: ["s[øo]ndag(?:en)?", "mandag(?:en)?", "tirsdag(?:en)?", "onsdag(?:en)?", "torsdag(?:en)?", "fredag(?:en)?", "l[øo]rdag(?:en)?"], nextPre: "n[æa]ste|kommende", nextPost: "",
      inPre: "om|inden\\s+for", units: { day: "dage|dag", week: "uger|uge", month: "m[åa]neder|m[åa]ned" },
      nums: { en: 1, et: 1, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, syv: 7, otte: 8, ni: 9, ti: 10 },
    },
    // Hungarian: no prepositions; case endings are part of the words (hétfőn, pénteken, holnapig).
    hu: {
      prefix: "", today: "ma", tomorrow: "holnap", dayAfter: "holnaput[áa]n", tonight: "ma\\s+este",
      nextWeek: "j[öo]v[őo]\\s+h[ée]t(?:en)?", nextMonth: "j[öo]v[őo]\\s+h[óo]nap(?:ban)?", weekend: "(?:a\\s+|ezen\\s+a\\s+)?h[ée]tv[ée]g[ée](?:n)?", endMonth: "(?:a\\s+)?h[óo]nap\\s+v[ée]g[ée](?:n|ig)?",
      wd: ["vas[áa]rnap", "h[ée]tf[őo]n?", "kedd(?:en)?", "szerd(?:a|[áa]n)", "cs[üu]t[öo]rt[öo]k(?:[öo]n)?", "p[ée]ntek(?:en)?", "szombat(?:on)?"], nextPre: "j[öo]v[őo]|k[öo]vetkez[őo]", nextPost: "",
      inPost: "m[úu]lva|bel[üu]l", units: { day: "napon|nap", week: "h[ée]ten|h[ée]t", month: "h[óo]napon|h[óo]nap" }, suffix: "ig",
      nums: { egy: 1, "k[ée]t|kett[őo]": 2, "h[áa]rom": 3, "n[ée]gy": 4, "[öo]t": 5, hat: 6, "h[ée]t": 7, nyolc: 8, kilenc: 9, "t[íi]z": 10 },
    },
    /* Wave 7 languages: Indonesian, Thai, Greek, Romanian, Hebrew, Bulgarian, Finnish. */
    id: {
      prefix: "pada|hari|sampai|paling\\s+lambat", today: "hari\\s+ini", tomorrow: "besok|esok", dayAfter: "lusa|besok\\s+lusa", tonight: "nanti\\s+malam|malam\\s+ini",
      nextWeek: "minggu\\s+depan|pekan\\s+depan", nextMonth: "bulan\\s+depan", weekend: "(?:akhir\\s+pekan|akhir\\s+minggu)(?:\\s+ini)?", endMonth: "akhir\\s+bulan",
      wd: ["minggu|ahad", "senin", "selasa", "rabu", "kamis", "jumat|jum'at", "sabtu"], nextPre: "", nextPost: "depan|ini",
      inPre: "dalam", inPost: "lagi", units: { day: "hari", week: "minggu|pekan", month: "bulan" },
      nums: { satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9, sepuluh: 10 },
    },
    // Thai writes no spaces between words (like Japanese/Chinese): date words may start anywhere.
    th: {
      cjk: true, prefix: "ภายใน|วัน", today: "วันนี้", tomorrow: "พรุ่งนี้", dayAfter: "มะรืนนี้|มะรืน", tonight: "คืนนี้",
      nextWeek: "สัปดาห์หน้า|อาทิตย์หน้า", nextMonth: "เดือนหน้า", weekend: "สุดสัปดาห์นี้|สุดสัปดาห์|เสาร์อาทิตย์นี้", endMonth: "สิ้นเดือน|ปลายเดือน",
      wd: ["(?:วัน)?อาทิตย์", "(?:วัน)?จันทร์", "(?:วัน)?อังคาร", "(?:วัน)?พุธ", "(?:วัน)?พฤหัส(?:บดี)?", "(?:วัน)?ศุกร์", "(?:วัน)?เสาร์"], nextPre: "", nextPost: "หน้า|นี้",
      inPre: "อีก|ในอีก", inPost: "", units: { day: "วัน", week: "สัปดาห์|อาทิตย์", month: "เดือน" },
      nums: { หนึ่ง: 1, สอง: 2, สาม: 3, สี่: 4, ห้า: 5, หก: 6, เจ็ด: 7, แปด: 8, เก้า: 9, สิบ: 10 },
    },
    el: {
      prefix: "την|τη|το|στις|ως\\s+(?:την|τη|το)|μέχρι\\s+(?:την|τη|το)", today: "σήμερα|σημερα", tomorrow: "αύριο|αυριο", dayAfter: "μεθαύριο|μεθαυριο", tonight: "απόψε|αποψε",
      nextWeek: "(?:την\\s+)?(?:επόμενη|επομενη|ερχόμενη|ερχομενη)\\s+εβδομάδα|(?:την\\s+)?άλλη\\s+εβδομάδα", nextMonth: "(?:τον\\s+)?(?:επόμενο|επομενο|ερχόμενο|ερχομενο|άλλο)\\s+μήνα",
      weekend: "(?:(?:το|αυτό\\s+το)\\s+)?σαββατοκύριακο", endMonth: "(?:στο\\s+)?τέλος\\s+του\\s+μήνα",
      wd: ["κυριακή|κυριακη", "δευτέρα|δευτερα", "τρίτη|τριτη", "τετάρτη|τεταρτη", "πέμπτη|πεμπτη", "παρασκευή|παρασκευη", "σάββατο|σαββατο"], nextPre: "(?:την\\s+|το\\s+)?(?:επόμενη|επομενη|επόμενο|επομενο|ερχόμενη|ερχόμενο)", nextPost: "",
      inPre: "σε|μέσα\\s+σε", units: { day: "μέρες|μέρα|ημέρες|ημέρα|μερες|μερα", week: "εβδομάδες|εβδομάδα|εβδομαδες|εβδομαδα", month: "μήνες|μήνα|μηνες|μηνα" },
      nums: { "μία|μια|ένα|ενα": 1, "δύο|δυο": 2, "τρεις|τρία|τρια": 3, "τέσσερις|τεσσερις": 4, "πέντε|πεντε": 5, "έξι|εξι": 6, "επτά|εφτά|επτα": 7, "οκτώ|οχτώ|οκτω": 8, "εννέα|εννιά": 9, "δέκα|δεκα": 10 },
    },
    ro: {
      prefix: "pe|p[âa]n[ăa]\\s+(?:pe|[îi]n)|[îi]n", today: "azi|ast[ăa]zi", tomorrow: "m[âa]ine", dayAfter: "poim[âa]ine", tonight: "disear[ăa]|ast[ăa]\\s+sear[ăa]",
      nextWeek: "s[ăa]pt[ăa]m[âa]na\\s+(?:viitoare|urm[ăa]toare)", nextMonth: "luna\\s+(?:viitoare|urm[ăa]toare)",
      weekend: "(?:[îi]n\\s+)?weekend(?:ul\\s+[ăa]sta)?|la\\s+sf[âa]r[șş]itul\\s+s[ăa]pt[ăa]m[âa]nii", endMonth: "(?:la\\s+)?sf[âa]r[șş]itul\\s+lunii",
      wd: ["duminic[ăa]|duminica", "lunea|luni", "mar[țţ]ea|mar[țţ]i", "miercurea|miercuri", "joia|joi", "vinerea|vineri", "s[âa]mb[ăa]ta|s[âa]mb[ăa]t[ăa]"], nextPre: "", nextPost: "viitoare|viitor|urm[ăa]toare|[ăa]sta",
      inPre: "[îi]n|peste", units: { day: "zile|zi", week: "s[ăa]pt[ăa]m[âa]ni|s[ăa]pt[ăa]m[âa]n[ăa]", month: "luni|lun[ăa]" },
      nums: { "o|un|unu": 1, "dou[ăa]|doi": 2, trei: 3, patru: 4, cinci: 5, "[șş]ase": 6, "[șş]apte": 7, opt: 8, "nou[ăa]": 9, zece: 10 },
    },
    // Hebrew: prepositions are written onto the word (ב / עד / ל), so they are part of the patterns.
    he: {
      prefix: "עד|ב", today: "היום", tomorrow: "מחר", dayAfter: "מחרתיים", tonight: "הערב|הלילה",
      nextWeek: "(?:ב)?שבוע\\s+הבא", nextMonth: "(?:ב)?חודש\\s+הבא", weekend: "(?:ב)?סוף\\s+השבוע|(?:ב)?סופ\"ש", endMonth: "(?:ב)?סוף\\s+החודש",
      wd: ["(?:ב)?(?:יום\\s+)?ראשון", "(?:ב)?(?:יום\\s+)?שני", "(?:ב)?(?:יום\\s+)?שלישי", "(?:ב)?(?:יום\\s+)?רביעי", "(?:ב)?(?:יום\\s+)?חמישי", "(?:ב)?(?:יום\\s+)?שישי", "(?:ב)?(?:יום\\s+)?שבת"], nextPre: "", nextPost: "הבא|הקרוב",
      inPre: "בעוד|תוך", units: { day: "ימים|יום", week: "שבועות|שבוע", month: "חודשים|חודש" },
      dual: { day: "יומיים", week: "שבועיים", month: "חודשיים" },
      nums: { "אחד|אחת": 1, "שניים|שתיים|שני|שתי": 2, "שלושה|שלוש": 3, "ארבעה|ארבע": 4, "חמישה|חמש": 5, "שישה|שש": 6, "שבעה|שבע": 7, "שמונה": 8, "תשעה|תשע": 9, "עשרה|עשר": 10 },
    },
    bg: {
      prefix: "в|във|на|до", today: "днес", tomorrow: "утре", dayAfter: "вдругиден|други\\s+ден", tonight: "довечера|тази\\s+вечер",
      nextWeek: "(?:следващата|другата)\\s+седмица", nextMonth: "(?:следващия|другия)\\s+месец", weekend: "(?:този\\s+|през\\s+)?уикенд(?:а)?", endMonth: "(?:в\\s+)?края\\s+на\\s+месеца",
      wd: ["неделя", "понеделник", "вторник", "сряда", "четвъртък", "петък", "събота"], nextPre: "следващ(?:ия|ата|ият)?|този|тази", nextPost: "",
      inPre: "след|за", units: { day: "дни|ден", week: "седмици|седмица", month: "месеца|месец" },
      nums: { "един|една|едно": 1, "два|две": 2, "три": 3, "четири": 4, "пет": 5, "шест": 6, "седем": 7, "осем": 8, "девет": 9, "десет": 10 },
    },
    // Finnish: case endings are part of the words (huomenna, maanantaina, viikon päästä).
    fi: {
      prefix: "", today: "t[äa]n[äa][äa]n", tomorrow: "huomenna", dayAfter: "ylihuomenna", tonight: "t[äa]n[äa]\\s+iltana",
      nextWeek: "ensi\\s+viikolla|ensi\\s+viikko", nextMonth: "ensi\\s+kuussa|ensi\\s+kuu", weekend: "(?:t[äa]n[äa]\\s+)?viikonloppuna|viikonloppu", endMonth: "kuun\\s+lopussa|kuun\\s+loppuun",
      wd: ["sunnuntai(?:na)?", "maanantai(?:na)?", "tiistai(?:na)?", "keskiviikko(?:na)?", "torstai(?:na)?", "perjantai(?:na)?", "lauantai(?:na)?"], nextPre: "ensi|t[äa]n[äa]", nextPost: "",
      inPost: "p[äa][äa]st[äa]|kuluttua", units: { day: "p[äa]iv[äa]n|p[äa]iv[äa][äa]", week: "viikon|viikkoa", month: "kuukauden|kuukautta" },
      nums: { "yhden|yksi": 1, "kahden|kaksi": 2, "kolmen|kolme": 3, "nelj[äa]n|nelj[äa]": 4, "viiden|viisi": 5, "kuuden|kuusi": 6, "seitsem[äa]n": 7, "kahdeksan": 8, "yhdeks[äa]n": 9, "kymmenen": 10 },
    },
  };
  /* Time phrases (see the comment above locTimePats in parse.js): pre / weak / unit / pm / am / half / periodFirst. */
  const times = {
    es: { pre: "a\\s+las|a\\s+la|sobre\\s+las|hacia\\s+las", unit: "h|hrs?|horas?", pm: "de\\s+la\\s+tarde|de\\s+la\\s+noche|p\\.?\\s?m\\.?", am: "de\\s+la\\s+ma[ñn]ana|a\\.?\\s?m\\.?" },
    de: { pre: "um|gegen|ab", unit: "uhr|h", pm: "abends|nachmittags", am: "morgens|vormittags|fr[üu]h" },
    fr: { pre: "vers|[àa]\\s+partir\\s+de", weak: "[àa]", unit: "h(?:eures?)?|heures?", pm: "du\\s+soir|de\\s+l'apr[èe]s-midi", am: "du\\s+matin" },
    pt: { pre: "[àa]s|por\\s+volta\\s+das", weak: "[àa]|ao", unit: "h(?:oras?)?|horas?", pm: "da\\s+tarde|da\\s+noite", am: "da\\s+manh[ãa]" },
    ar: { pre: "الساعة|في\\s+الساعة|عند\\s+الساعة", unit: "", pm: "مساءً|مساءا|مساء|م", am: "صباحًا|صباحا|صباح|ص" },
    it: { pre: "alle(?:\\s+ore)?|all['’]|verso\\s+le|ore", unit: "h", pm: "di\\s+sera|del\\s+pomeriggio", am: "di\\s+mattina|del\\s+mattino" },
    nl: { pre: "om|rond|vanaf", unit: "uur|u", pm: "'s\\s+avonds|'s\\s+middags", am: "'s\\s+ochtends|'s\\s+morgens" },
    pl: { pre: "o\\s+godz(?:inie|\\.)?|godz\\.?|ok\\.?\\s+godz\\.?", weak: "o|na", unit: "h", pm: "po\\s+po[łl]udniu|wieczorem", am: "rano" },
    ru: { pre: "к", weak: "в|во|на", unit: "ч(?:\\.|аса?|асов)?", pm: "вечера|дня", am: "утра|ночи" },
    uk: { pre: "об|о", weak: "на", unit: "год(?:\\.|ині|ина)?", pm: "вечора|дня", am: "ранку|ночі" },
    tr: { pre: "saat", unit: "['’]?(?:te|ta|de|da|e|a|ye|ya)", pm: "ak[şs]am", am: "sabah" },
    fa: { pre: "ساعت", unit: "", pm: "بعدازظهر|بعد\\s+از\\s+ظهر|عصر|شب", am: "صبح" },
    hi: { pre: "", unit: "बजे", periodFirst: true, pm: "दोपहर|शाम|रात", am: "सुबह" },
    vi: { pre: "lúc|vào\\s+lúc|vào", unit: "giờ|g|h", pm: "chiều|tối", am: "sáng" },
    ja: { cjk: true, pre: "", unit: "時", min: "分", half: "半", periodFirst: true, pm: "午後|夜|夕方", am: "午前|朝" },
    zh: { cjk: true, pre: "", unit: "点|點|时|時", min: "分", half: "半", periodFirst: true, pm: "下午|晚上|傍晚|中午", am: "上午|早上|凌晨" },
    zht: { cjk: true, pre: "", unit: "點|点|時|时", min: "分", half: "半", periodFirst: true, pm: "下午|晚上|傍晚|中午", am: "上午|早上|凌晨" },
    ko: { pre: "", unit: "시", min: "분", half: "반", periodFirst: true, pm: "오후|저녁|밤", am: "오전|아침|새벽" },
    cs: { pre: "ve?\\s+(?=\\d{1,2}[:.]\\d{2})|o\\s+(?=\\d)", weak: "v|ve|na", unit: "h|hod(?:\\.|in)?", pm: "ve[čc]er|odpoledne", am: "r[áa]no|dopoledne" },
    sv: { pre: "kl\\.?|klockan", unit: "", pm: "på\\s+kvällen|på\\s+eftermiddagen", am: "på\\s+morgonen" },
    da: { pre: "kl\\.?|klokken", unit: "", pm: "om\\s+aftenen|om\\s+eftermiddagen", am: "om\\s+morgenen" },
    hu: { pre: "", unit: "-?kor|\\s*[óo]rakor|\\s*[óo]ra", pm: "", am: "", periodFirst: true, pmPre: "d[ée]lut[áa]n|este", amPre: "reggel|d[ée]lel[őo]tt" },
    id: { pre: "jam|pukul|pkl\\.?", unit: "", pm: "sore|malam", am: "pagi" },
    th: { cjk: true, pre: "เวลา|ตอน", unit: "น\\.|นาฬิกา|โมง", pm: "", am: "", periodFirst: true, pmPre: "บ่าย", amPre: "" },
    el: { pre: "στις|κατά\\s+τις|γύρω\\s+στις", unit: "", pm: "μ\\.?μ\\.?|το\\s+βράδυ|το\\s+απόγευμα", am: "π\\.?μ\\.?|το\\s+πρωί" },
    ro: { pre: "la\\s+ora|ora|pe\\s+la", weak: "la", unit: "h", pm: "seara|după-amiaza", am: "dimineața|dimineata" },
    he: { pre: "בשעה|ב-?(?=\\d)", unit: "", pm: "בערב|אחר\\s+הצהריים|אחה\"צ", am: "בבוקר" },
    bg: { pre: "в\\s+часа|към|около", weak: "в|от", unit: "ч\\.?|часа", pm: "вечерта|следобед", am: "сутринта" },
    fi: { pre: "klo|kello", unit: "", pm: "illalla", am: "aamulla" },
  };
  if (typeof module !== "undefined" && module.exports) module.exports = { words, times };
  else if (typeof QuickAdd !== "undefined" && QuickAdd.addLangs) QuickAdd.addLangs({ words, times });
})();
