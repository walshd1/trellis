/* Internationalisation in the real page (js/i18n-extra.js): language picker, live switch, RTL, Intl dates and numbers,
   week start per locale, localized quick-add date words, time-zone setting, literal fallback.
   Test ids IX-xx are cited in docs/benchmarks/FULL-*.md. Run: NODE_PATH=/opt/node22/lib/node_modules node test/i18n-extra.smoke.js */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, timezoneId: o.tz || "UTC", locale: o.locale || "en-US" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date(o.time || "2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  if (!o.noExamples) { await p.evaluate(() => ACT.examples()); await p.waitForTimeout(250); }
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 200) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  // wave 11: languages load on demand (file:// pages: locales/<code>.js), so wait for the catalogue, then for the re-render
  const lang = c => ev(c => { ACT["px-lang"]({ value: c }); const f = I18nX.fetching[I18nX.resolve(c)]; return f ? Promise.resolve(f).then(() => null) : null; }, c).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try { await fn({ p, ctx, ev, wait, ok, go, lang }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* IX-01 Mindwtr 285, MS To Do 55, Vikunja VK-S11, Super Productivity SP-D10: language picker with 6 languages,
     live switch without reload, html lang. */
  await T("IX-01", async ({ p, ev, wait, ok, go }) => {
    await go("settings/appearance");
    const opts = await ev(() => { const s = document.querySelector('#viewBody select[data-act-change="px-lang"]'); return s ? [...s.options].map(o => o.value + "=" + o.textContent) : []; });
    ok(opts.length >= 7, "picker lists Automatic + 6 languages: " + opts.join(", "));
    ok(["English", "Español", "Deutsch", "Français", "Português (Brasil)", "العربية"].every(x => opts.some(o => o.endsWith("=" + x))), "native language names");
    ok(/auto=Automatic \(English\)/.test(opts.join("|")), "Automatic follows the browser language (en-US here)");
    ok(!/More languages coming/.test(await p.textContent("#viewBody")), "no 'More languages coming' placeholder");
    await ev(() => { window.__noReload = 1; });
    await p.selectOption('#viewBody select[data-act-change="px-lang"]', "de"); await wait(300);
    ok(await ev(() => S.settings.language === "de" && I18n.lang === "de" && document.documentElement.lang === "de"), "German chosen; html lang=de");
    const side = await p.textContent("#side");
    ok(/Eingang/.test(side) && /Nächste Schritte/.test(side) && /Einstellungen/.test(side) && !/Next Actions/.test(side), "sidebar switched live: " + side.slice(0, 60));
    ok(/Einstellungen/.test(await p.textContent("#viewHead")) && /Darstellung/.test(await p.textContent("#viewBody")), "settings page re-rendered in German");
    ok(await ev(() => window.__noReload === 1), "no page reload");
    await go("next"); ok(/Nächste Schritte/.test(await p.textContent("#viewHead")), "view title in German");
    ok(/Nächsten Schritt hinzufügen/.test(await ev(() => document.querySelector("#qa").placeholder)), "quick-add placeholder in German");
    ok(await ev(() => document.querySelector("#search").placeholder.startsWith("Suchen")), "top-bar search placeholder (static markup) in German");
    await ev(() => ACT["px-lang"]({ value: "es" })); await wait(250); ok(/Bandeja de entrada/.test(await p.textContent("#side")), "Spanish sidebar");
    await ev(() => ACT["px-lang"]({ value: "fr" })); await wait(250); ok(/Boîte de réception/.test(await p.textContent("#side")), "French sidebar");
    await ev(() => ACT["px-lang"]({ value: "pt-BR" })); await wait(250); ok(/Caixa de entrada/.test(await p.textContent("#side")), "Portuguese sidebar");
    await ev(() => ACT["px-lang"]({ value: "auto" })); await wait(250);
    ok(/Inbox/.test(await p.textContent("#side")) && await ev(() => I18n.lang === "en" && S.settings.language === "auto"), "back to Automatic → English");
    ok(await ev(() => !document.querySelector("#search").placeholder.startsWith("Suchen")), "search placeholder back in English");
  });

  /* IX-02 Automatic picks the browser language. */
  await T("IX-02", async ({ ev, ok, p }) => {
    ok(await ev(() => I18n.lang === "de" && document.documentElement.lang === "de"), "German browser → German UI without choosing it");
    ok(/Eingang/.test(await p.textContent("#side")), "sidebar in German");
  }, { locale: "de-DE" });

  /* IX-03 Mindwtr 308: Arabic is right-to-left — dir=rtl, sidebar on the right, drawer from the left, no sideways scroll on a phone. */
  await T("IX-03", async ({ p, ev, wait, ok, go, lang }) => {
    await lang("ar"); await go("next");
    ok(await ev(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "ar"), "html dir=rtl lang=ar");
    ok(/الإجراءات التالية/.test(await p.textContent("#side")), "Arabic sidebar");
    const side = await ev(() => document.querySelector("#side").getBoundingClientRect().left);
    ok(side > 640, "sidebar sits on the right (left=" + Math.round(side) + ")");
    await ev(() => openDrawer(Object.values(S.tasks).find(t => !t.deletedAt && t.status === "next").id)); await wait(300);
    const dr = await ev(() => { const r = document.querySelector("#drawer").getBoundingClientRect(); return [r.left, r.right]; });
    ok(dr[0] === 0 && dr[1] <= 420, "drawer opens from the left: " + dr);
    ok(await ev(() => getComputedStyle(document.querySelector(".nav")).textAlign) !== "left", "nav rows aligned to the start (right)");
    await ev(() => closeDrawer());
    await p.setViewportSize({ width: 400, height: 860 });
    for (const r of ["focus", "next", "upcoming", "settings/appearance"]) { await go(r); ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "no horizontal scroll at 400px in RTL: " + r); }
    await lang("en"); ok(await ev(() => document.documentElement.dir === "ltr"), "back to ltr");
  });

  /* IX-04 Mindwtr 14: non-English date words in quick add (the parser behind every quick-add style); English still works. */
  await T("IX-04", async ({ ev, ok, lang }) => {
    await lang("de");
    const add = (txt, mode) => ev(([txt, mode]) => { S.settings.quickAddMode = mode; const t = quickAdd(txt, { status: "next" }); return t ? { title: t.title, due: t.due || null, planned: t.planned || null } : null; }, [txt, mode]);
    let t = await add("Milch kaufen morgen", "mindwtr"); ok(t && t.due === "2026-11-17" && t.title === "Milch kaufen", "Mindwtr style: 'Milch kaufen morgen' → due tomorrow: " + JSON.stringify(t));
    t = await add("Zahnarzt nächsten Freitag 15:00", "trellis"); ok(t && t.due === "2026-11-20T15:00", "Trellis style: 'nächsten Freitag 15:00': " + JSON.stringify(t));
    t = await add("Steuer in 3 Tagen", "todoist"); ok(t && (t.planned || t.due || "").startsWith("2026-11-19"), "Todoist style: 'in 3 Tagen': " + JSON.stringify(t));
    t = await add("Buy milk tomorrow", "mindwtr"); ok(t && t.due === "2026-11-17", "English keeps working in German UI");
    ok(await ev(() => !!QuickAdd.parse("Milch kaufen morgen", Object.assign(qaOpts(), { locale: "de", lang: "de" })).due), "QuickAdd.parse(..., {lang:'de'}) (auditor SET-02 call)");
    await lang("es"); t = await add("Comprar pan mañana", "mindwtr"); ok(t && t.due === "2026-11-17", "Spanish 'mañana'");
    await lang("fr"); t = await add("Appeler Paul lundi prochain", "mindwtr"); ok(t && t.due === "2026-11-23", "French 'lundi prochain'");
    await lang("pt-BR"); t = await add("Pagar conta depois de amanhã", "mindwtr"); ok(t && t.due === "2026-11-18", "Portuguese 'depois de amanhã'");
    await lang("ar"); t = await add("شراء الحليب غدا", "mindwtr"); ok(t && t.due === "2026-11-17" && t.title === "شراء الحليب", "Arabic 'غدا'");
    await lang("en"); t = await add("Milch kaufen morgen", "mindwtr"); ok(t && !t.due, "German words stay literal in the English UI");
    await ev(() => { S.settings.quickAddMode = "mindwtr"; });
  });

  /* IX-05 Dates and numbers via Intl in the chosen locale; Automatic keeps the browser's. */
  await T("IX-05", async ({ ev, ok, lang, go, p }) => {
    const en = await ev(() => [fmtDate("2026-12-24"), (1234.5).toLocaleString(), fmtTime("15:30")]);
    ok(en[0] === "Dec 24" && en[1] === "1,234.5", "Automatic (en-US): " + en.join(" | "));
    await lang("de");
    const de = await ev(() => [fmtDate("2026-12-24"), (1234.5).toLocaleString(), fmtTime("15:30"), fmtDate("2026-11-16"), fmtDate("2026-11-18")]);
    ok(/24\. Dez/.test(de[0]) && de[1] === "1.234,5" && de[2] === "15:30", "German dates, numbers and times: " + de.join(" | "));
    ok(de[3] === "Heute" && de[4] === "Mittwoch", "relative words and weekday names in German: " + de[3] + ", " + de[4]);
    await lang("fr"); ok(/24 déc/.test(await ev(() => fmtDate("2026-12-24"))), "French month names");
    await lang("ar"); ok(/ديسمبر|كانون/.test(await ev(() => fmtDate("2026-12-24"))), "Arabic month names: " + await ev(() => fmtDate("2026-12-24")));
    await lang("de"); await go("settings/appearance");
    ok(/1\.234,5/.test(await p.textContent("#viewBody .ix-sample")), "settings show a sample in the chosen locale");
  });

  /* IX-06 First day of the week per locale, with override (Settings → Language and region). */
  await T("IX-06", async ({ p, ev, wait, ok, go, lang }) => {
    await go("settings/appearance");
    ok(await p.locator('#viewBody select[data-act-change="ix-ws"]').count() === 1, "first-day-of-week setting");
    await p.selectOption('#viewBody select[data-act-change="ix-ws"]', "auto"); await wait();
    ok(await ev(() => S.settings.weekStartAuto === true && S.settings.weekStart === 0), "Automatic with en-US → Sunday");
    await lang("de"); ok(await ev(() => S.settings.weekStart === 1), "Automatic with German → Monday");
    await lang("ar"); ok(await ev(() => S.settings.weekStart === 6), "Automatic with Arabic → Saturday");
    await lang("de"); await go("settings/appearance");
    await p.selectOption('#viewBody select[data-act-change="ix-ws"]', "0"); await wait();
    ok(await ev(() => S.settings.weekStartAuto === false && S.settings.weekStart === 0), "override: Sunday");
    await lang("fr"); ok(await ev(() => S.settings.weekStart === 0), "override survives a language change");
    await ev(() => document.activeElement && document.activeElement.blur()); await go("calendar"); await ev(() => ACT["tc-mode"]({ dataset: { v: "month" } }, {}, { v: "month" })); await wait(300);
    const first = await ev(() => (document.querySelector("#viewBody .tc-wd div") || {}).textContent || document.querySelector("#viewBody").textContent.slice(0, 200));
    ok(/dim/i.test(first), "calendar starts on Sunday, in French: " + first);
  });

  /* IX-07 Vikunja VK-S12: time-zone setting; Today, overdue, quick-add dates and reminders follow it. */
  await T("IX-07", async ({ p, ev, wait, ok, go }) => {
    await go("settings/appearance");
    const tzs = await ev(() => [...document.querySelectorAll('#viewBody select[data-act-change="ix-tz"] option')].map(o => o.value));
    ok(tzs[0] === "" && tzs.includes("Pacific/Kiritimati") && tzs.includes("America/New_York"), "time-zone picker (default = this device), " + tzs.length + " zones");
    ok(await ev(() => "timeZone" in S.settings && S.settings.timeZone === ""), "settings carry timeZone (empty = device)");
    ok(await ev(() => today() === "2026-11-16"), "device zone (UTC): today is Nov 16");
    // 10:00 UTC = 00:00 the next day in Kiritimati (UTC+14)
    await p.selectOption('#viewBody select[data-act-change="ix-tz"]', "Pacific/Kiritimati"); await wait();
    ok(await ev(() => S.settings.timeZone === "Pacific/Kiritimati" && today() === "2026-11-17" && nowStr() === "2026-11-17T00:00"), "Kiritimati: today is Nov 17, now 00:00");
    const t = await ev(() => { S.settings.quickAddMode = "mindwtr"; const x = quickAdd("Call the bank tomorrow", { status: "next" }); return x.due; });
    ok(t === "2026-11-18", "quick-add 'tomorrow' counts from the zone's today: " + t);
    const id = await ev(() => createTask({ title: "Zone reminder", status: "next", reminders: [{ id: "rz", type: "abs", at: "2026-11-17T00:00" }] }).id);
    await ev(() => checkReminders()); await wait();
    ok(await ev(id => !!(S.tasks[id].firedKeys || {})["rz@2026-11-17T00:00"], id), "a reminder at 00:00 zone time fires at 10:00 UTC");
    const over = await ev(() => { const x = createTask({ title: "Was due yesterday", status: "next", due: "2026-11-16" }); return Engine.ctxOf(wallNow(), S.settings).today > x.due; });
    ok(over, "a task due Nov 16 counts as overdue in Kiritimati");
    await p.selectOption('#viewBody select[data-act-change="ix-tz"]', "America/New_York"); await wait();
    ok(await ev(() => today() === "2026-11-16" && nowStr() === "2026-11-16T05:00"), "New York: 05:00 on Nov 16");
    await p.selectOption('#viewBody select[data-act-change="ix-tz"]', ""); await wait();
    ok(await ev(() => S.settings.timeZone === "" && nowStr() === "2026-11-16T10:00"), "back to the device zone");
  });

  /* IX-08 Hard-coded English labels that match a catalogue string are shown translated; user content is never touched. */
  await T("IX-08", async ({ p, ev, wait, ok, go, lang }) => {
    await ev(() => createProject({ name: "Today" })); await wait();
    await lang("de"); await go("settings/general");
    const body = await p.textContent("#viewBody");
    ok(/Prioritäten zeigen/.test(body) && !/Show priorities/.test(body), "settings label routed through the catalogue (literal fallback)");
    await go("settings/quickadd"); ok(/Natürliche Datumsangaben erkennen/.test(await p.textContent("#viewBody")), "quick-add settings in German");
    ok(await ev(() => [...document.querySelectorAll("#side .pnav .nav .t, #side .pnav .nav")].some(e => /^\s*Today\s*\d*\s*$/.test(e.textContent))), "a project named “Today” keeps its name");
    await go("next");
    ok(await ev(() => [...document.querySelectorAll("#viewBody .row-title")].every(e => !/^(Heute|Eingang)$/.test(e.textContent.trim()))), "task titles untouched");
  });

  /* IX-09 Every shipped language renders the main views without errors and translates the shell. */
  await T("IX-09", async ({ p, ev, ok, go, lang }) => {
    const want = { es: "Hoy", de: "Heute", fr: "Aujourd’hui", "pt-BR": "Hoje", ar: "اليوم", it: "Oggi", nl: "Vandaag", pl: "Dzisiaj", ja: "今日", "zh-CN": "今天", ko: "오늘", ru: "Сегодня", tr: "Bugün", fa: "امروز" };
    for (const c of Object.keys(want)) {
      await lang(c);
      for (const r of ["focus", "today", "upcoming", "calendar", "projects", "settings/general"]) await go(r);
      await go("today"); ok((await p.textContent("#viewHead")).includes(want[c]), c + ": Today view title " + want[c]);
      ok(await ev(() => Object.keys(I18n.EN).filter(k => I18n.t(k) === k).length === 0), c + ": every key resolves");
    }
  });

  /* IX-10 Mindwtr 285: 30 languages in the picker (native names), Persian right-to-left, CJK quick-add dates and
     locale formatting in the page. */
  await T("IX-10", async ({ p, ev, ok, go, lang }) => {
    await go("settings/appearance");
    const opts = await ev(() => [...document.querySelector('#viewBody select[data-act-change="px-lang"]').options].map(o => o.value + "=" + o.textContent));
    ok(opts.length === 31, "Automatic + 30 languages: " + opts.length);
    ok(["Bahasa Indonesia", "ไทย", "Ελληνικά", "Română", "עברית", "Български", "Suomi"].every(x => opts.some(o => o.endsWith("=" + x))), "native names of the seven languages added in wave 7");
    ok(["繁體中文", "हिन्दी", "Tiếng Việt", "Українська", "Čeština", "Svenska", "Dansk", "Magyar"].every(x => opts.some(o => o.endsWith("=" + x))), "native names of the eight languages added last");
    ok(["Italiano", "Nederlands", "Polski", "日本語", "简体中文", "한국어", "Русский", "Türkçe", "فارسی"].every(x => opts.some(o => o.endsWith("=" + x))), "native names of the new languages");
    await lang("fa");
    ok(await ev(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "fa"), "Persian: html dir=rtl lang=fa");
    ok(/صندوق ورودی/.test(await p.textContent("#side")), "Persian sidebar");
    await lang("he");
    ok(await ev(() => document.documentElement.dir === "rtl" && document.documentElement.lang === "he"), "Hebrew: html dir=rtl lang=he");
    ok(/היום/.test(await p.textContent("#side")), "Hebrew sidebar");
    await lang("ja");
    ok(await ev(() => document.documentElement.dir === "ltr"), "Japanese: back to left-to-right");
    ok(/インボックス/.test(await p.textContent("#side")), "Japanese sidebar");
    ok(await ev(() => QuickAdd.parse("牛乳を買う明日", { now: new Date(2026, 10, 16, 10) }).due === "2026-11-17"), "Japanese quick-add 明日 without spaces uses the UI language");
    ok(await ev(() => /年/.test(new Date(2026, 11, 31).toLocaleDateString(undefined, { dateStyle: "long" }))), "dates format in Japanese");
    await lang("ru"); ok(await ev(() => I18n.t("io.go", { count: 5 }) === "Импортировать 5 задач" && I18n.t("io.go", { count: 3 }) === "Импортировать 3 задачи"), "Russian plural forms (few/many)");
    await lang("zh-Hant");
    ok(/收件匣/.test(await p.textContent("#side")) && await ev(() => document.documentElement.lang === "zh-TW"), "Traditional Chinese sidebar, html lang=zh-TW");
    ok(await ev(() => QuickAdd.parse("買牛奶明天", { now: new Date(2026, 10, 16, 10) }).due === "2026-11-17"), "Traditional Chinese quick-add 明天 uses the UI language");
    await lang("uk"); ok(/Вхідні/.test(await p.textContent("#side")) && await ev(() => I18n.t("sync.devices", { count: 5 }) === "5 пристроїв"), "Ukrainian sidebar and plural");
    await lang("hi"); ok(/इनबॉक्स/.test(await p.textContent("#side")), "Hindi sidebar");
  });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `i18n-extra.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
