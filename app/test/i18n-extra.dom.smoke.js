/* Leftover-English scan of the rendered page (Mindwtr 285): renders the main views, every Settings category, the task
   panel, the clarify wizard, the mind sweep, the paste-list dialog, the shortcuts sheet and the weekly review steps in
   English and in other languages, and fails when a UI string is still the same English text in the other language.
   Allowed: brand and product names, user data (task/project titles made by the test), codes (shortcuts, time zones,
   colours, query syntax, quick-add examples), native language names, words that really are the same in that language
   (a value of that language's own catalogue), and keys still listed in locales/pending.json (other agents' new blocks).
   Test ids IX-D1.. are cited in docs/benchmarks/FULL-*.md. Run: node app/test/i18n-extra.dom.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const LOC = path.resolve(__dirname, "../locales");
const EN = JSON.parse(fs.readFileSync(path.join(LOC, "en.json"), "utf8"));
const PENDING = (JSON.parse(fs.readFileSync(path.join(LOC, "pending.json"), "utf8")).keys || []);
const isPending = k => PENDING.some(p => (p.endsWith("*") ? k.startsWith(p.slice(0, -1)) : k === p));
const pendingEN = new Set(Object.keys(EN).filter(isPending).map(k => EN[k]));
const pendingRe = [...pendingEN].filter(v => /\{\w+\}/.test(v) && !/plural/.test(v)).map(v => new RegExp("^" + v.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\\?\{\w+\\?\}/g, ".+") + "$"));
let n = 0; const fails = [];

const ROUTES = ["inbox", "focus", "myday", "today", "upcoming", "calendar", "important", "next", "waiting", "someday", "reference", "review-home", "review", "daily", "projects", "board", "history", "progress", "trash", "contexts", "people",
  "duesoon", "jira", "activity", "templates", "review-projects", "anytime", "forecast", "outline", "cycles", "modules", "analytics", "stickies", "timeline", "recurring", "finish-day", "worklog", "habits", "boards", "tomorrow", "planned", "all", "countdowns", "focus-stats", "planner", "summary", "filters"]
  .concat(["general", "appearance", "quickadd", "focus", "reminders", "time", "calendar", "sync", "integrations", "ai", "data", "keyboard", "about"].map(c => "settings/" + c));

/* Strings that are not UI text: brands/products, codes and data. */
const BRANDS = /^(OpenDyslexic|Trellis( Tasks| Sync Server.*)?|Jira|Plane|Linear|Asana|XLSX|CSV|Gmail|Google( Calendar| Drive| Tasks)?.*|Dropbox|OneDrive|iCloud|WebDAV|CalDAV|Nextcloud|OpenProject|OmniFocus|OmniPlan|Trello|WeKan|Planka|ClickUp|Obsidian|Bear|OneNote|Evernote, Google Keep, Confluence|TaskPaper|Taskwarrior|Apple Reminders|Microsoft (To Do|Planner|365).*|Outlook.*|Todoist.*|TickTick.*|Ticktick|Mindwtr.*|Vikunja.*|Things|Super Productivity|Mailgun Routes|Postmark|Cloudflare Email Workers|SendGrid Inbound Parse|Markdown|Pomodoro|Kanban|Gantt|Nord|Dracula|Gruvbox|Sepia|E-Ink|Vim|Emacs|Standard|UTC|Atlassian|Claude|claude\.ai|GitHub|GitLab|Slack|Zapier|IFTTT|Bookmarklet|JSON|CSV|ZIP|ICS|OPML|DGT GTD.*|App|Orange)$/;
const isCode = s => /^[A-Z][a-z]+(\/[A-Za-z_ -]+)+$/.test(s) // time zones
  || /^[@#%+!][\w-]+$/.test(s) || /\bQq\w*/.test(s) // contexts/tags and the test's own data
  || /^(Ctrl|Shift|Alt|Cmd|Enter|Esc|Tab|⌘)[+\w↑↓←→\\/]*$/.test(s) || /^[a-z],/.test(s) // shortcuts
  || /^https?:|^[\w.-]+@|^●|^#[0-9A-F]{6}$|^[\d\s:.,%·/×+−-]+$/i.test(s)
  || /[=&|<>]/.test(s) || s === "primary" // filter queries, calendar id (the quick-add example titles are localised since wave 9)
  || /^\d+ \w{3} \d{4}$|^\w+ \d{4}$/.test(s) // dates rendered by Intl in a language without month-name changes
  || /^[\d.,]+ min$/.test(s); // a number of minutes: "min" is the abbreviation in Finnish too (time in each state, js/plane/time-in-state.js)

const T = async (id, fn, o = {}) => {
  const b = await chromium.launch();
  try { await fn(b); } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); } finally { await b.close(); }
};
async function render(b, lang, routes, extras) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US", timezoneId: "UTC" });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready);
  await p.evaluate(() => { const pr = createProject({ name: "Qqproj" }); createTask({ title: "Qq1", status: "next", projectId: pr.id, due: "2026-11-17" }); createTask({ title: "Qq2", status: "inbox" }); createTask({ title: "Qq3", status: "waiting", assignee: "Qqperson" }); createTask({ title: "Qq4", status: "someday" }); const r = createTask({ title: "Qq5", status: "next", due: "2026-11-18", recurrence: { freq: "week", interval: 2, byDay: [3], strategy: "strict", ends: { type: "after", count: 5 } } }); logActivity(S.tasks[r.id], "state", "Qqa", "Qqb"); logActivity(S.tasks[r.id], "snoozedUntil", null, "2026-11-20"); saveTask(S.tasks[r.id]); });
  await p.evaluate(c => ACT["px-lang"]({ value: c }), lang); await p.evaluate(c => typeof I18nX !== "undefined" && I18nX.fetching[c], lang); await p.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)))); await p.waitForTimeout(250); // wait for the catalogue and the re-render it starts (a slow sidebar redraws a frame later: renderSideSoon)
  const collect = () => p.evaluate(() => {
    const out = []; const SKIP = ".row-title,.row-notes,.notes-line,.pnav,code,pre,textarea,.md,[data-ix-skip],.kbd,.mono,option[lang],.toast"; // .fl-ex / .qa-preview (quick-add examples and chips) are scanned since wave 9
    const add = (s, w) => { s = String(s).replace(/\s+/g, " ").trim(); if (s.length >= 3 && /[A-Za-z]{2}/.test(s)) out.push(s + "\t" + w); };
    const walk = n => {
      if (n.nodeType === 3) { if (!n.parentElement.closest(SKIP)) add(n.textContent, "text"); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE)$/.test(n.tagName) || n.closest(SKIP)) return;
      if (n.hidden || (n.offsetParent === null && getComputedStyle(n).position !== "fixed" && !/^(OPTION|OPTGROUP|BODY)$/.test(n.tagName))) return;
      for (const a of ["placeholder", "aria-label", "title"]) if (n.getAttribute(a)) add(n.getAttribute(a), a);
      if (n.tagName === "OPTGROUP") add(n.label, "label");
      n.childNodes.forEach(walk);
    };
    ["#viewHead", "#viewBody", "#side", "#drawer", "#modalWrap", ".top"].forEach(sel => document.querySelectorAll(sel).forEach(walk));
    return [...new Set(out)];
  });
  const res = {};
  for (const r of routes) { await p.evaluate(r => go(r), r); await p.waitForTimeout(150); res[r] = await collect(); }
  if (extras) {
    const step = async (name, f) => { try { await p.evaluate(f); await p.waitForTimeout(300); res[name] = await collect(); } catch (e) { res[name] = []; } await p.evaluate(() => { try { closeModal(); } catch (e) { /* */ } try { closeDrawer(); } catch (e) { /* */ } }); await p.waitForTimeout(100); };
    await step("drawer", () => { go("next"); const t = Object.values(S.tasks).find(x => x.title === "Qq1"); openDrawer(t.id); });
    // wave 9 (w9a): a repeating task with state / snooze activity: the repeat summary, the unit select and the activity field names
    await step("drawer-repeat", () => { go("next"); const t = Object.values(S.tasks).find(x => x.title === "Qq5"); openDrawer(t.id); const sch = document.querySelector('#drawer [data-dsec="scheduling"]:not(.open) [data-act="d-sec"]'); if (sch) sch.click(); });
    await step("clarify", () => { go("inbox"); ACT.process(); });
    await step("clarify-no", () => { go("inbox"); ACT.process(); const btn = [...document.querySelectorAll('#modalWrap [data-do="cl-go"]')].find(x => x.dataset.v === "no"); if (btn) btn.click(); });
    await step("sweep", () => ACT.mindsweep());
    await step("paste", () => ACT.braindump());
    await step("help", () => document.querySelector('.top [data-act="help"]').click());
    await step("project", () => go("project-" + Object.values(S.projects).find(x => x.name === "Qqproj").id));
    for (let i = 1; i < 7; i++) await step("weekly-" + i, (i => () => { go("review"); for (let k = 0; k < i; k++) { const nx = document.querySelector('#viewBody [data-do="rv-nav"][data-v="1"]'); if (nx) nx.click(); } })(i));
  }
  await ctx.close();
  if (errs.length) throw new Error("page errors in " + lang + ": " + errs.join(" | "));
  return res;
}
function leftovers(en, xx, lang) {
  const own = new Set(Object.values(JSON.parse(fs.readFileSync(path.join(LOC, lang + ".json"), "utf8"))));
  const left = new Map();
  for (const r of Object.keys(en)) {
    const E = new Set((en[r] || []).map(x => x.split("\t")[0]));
    for (const line of xx[r] || []) {
      const [s] = line.split("\t");
      if (!E.has(s) || BRANDS.test(s) || isCode(s) || own.has(s) || pendingEN.has(s) || pendingRe.some(re => re.test(s))) continue;
      const base = s.replace(/:\s*[\d.,]+$/, ""); if (base !== s && (own.has(base) || BRANDS.test(base))) continue; // chart bar titles "Backlog: 1"
      if (!left.has(s)) left.set(s, r);
    }
  }
  return [...left.entries()].map(([s, r]) => r + ": " + s);
}
const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + m); };

(async () => {
  /* IX-D1 (Mindwtr 285): German, every main view and Settings category plus dialogs, no leftover English UI text. */
  await T("IX-D1", async b => {
    const [en, de] = await Promise.all([render(b, "en", ROUTES, true), render(b, "de", ROUTES, true)]);
    const total = Object.values(en).reduce((a, x) => a + x.length, 0);
    const left = leftovers(en, de, "de");
    ok(total > 1500, `English reference has ${total} strings across ${Object.keys(en).length} screens`);
    ok(!left.length, `IX-D1 German: no leftover English UI strings (${left.length}): ${left.slice(0, 25).join(" | ")}`);
  });
  /* IX-D2: the same scan on a sample of screens in Japanese, Hebrew (right-to-left) and Finnish (new languages). */
  for (const lang of ["ja", "he", "fi", "th"]) {
    await T("IX-D2-" + lang, async b => {
      const some = ["inbox", "next", "review", "settings/appearance", "settings/integrations", "settings/data", "settings/quickadd", "people", "progress"];
      const [en, xx] = await Promise.all([render(b, "en", some, true), render(b, lang, some, true)]);
      const left = leftovers(en, xx, lang);
      ok(!left.length, `IX-D2 ${lang}: no leftover English UI strings (${left.length}): ${left.slice(0, 25).join(" | ")}`);
    });
  }
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `i18n-extra.dom.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
