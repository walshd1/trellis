/* Wave 9 builder D (wave9-ai.js (now js/ai/copilot.js, js/ai/ramble.js, js/i18n/leftovers.js, js/notes/mentions.js) plus small edits in js/ai/ai-writer.js, js/projects/database.js, js/tasks/drawer.js, js/review/flows.js, js/plane/plane.js).
   Test ids W9A-xx are cited in docs/benchmarks/FULL-*.md. Every model call is mocked (host `sample` capability or a routed fake endpoint).
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); W9A-05's recording needs Chromium's fake microphone, so
   other engines check its Ramble button and dialog and skip the rest (a "skip - W9A-05: needs Chromium" line).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/wave9-ai.smoke.js [id-regex] */
"use strict";
const { browserType: chromium, isChromium, launchOptions, skipChromiumOnly } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;

/* Host model mock: claude.ai `sample` (callable + .json). */
const HOST = `(() => {
  window.__ai = [];
  const sample = async (input) => { const s = typeof input === "string" ? input : input[input.length - 1].content; window.__ai.push(s);
    const m = s.match(/Translate this task into ([A-Za-z]+)/); return { text: m ? "IN-" + m[1].toUpperCase() : "AI TEXT", truncated: false }; };
  sample.json = async p => { window.__ai.push(p);
    if (/suggest metadata/.test(p)) return { contexts: ["@phone", "nonexistent"], tags: ["errand"], estimateMinutes: 14 };
    return []; };
  window.claude = { use: async n => n === "sample" ? sample : null };
})();`;

const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await chromium.launch(o.launch || {}); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, locale: "en-US", timezoneId: "UTC", permissions: o.permissions || [] });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.route) await o.route(p);
  if (o.init) await p.addInitScript(o.init);
  if (o.clock !== false) await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W9A !== "undefined");
  await p.waitForTimeout(300);
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const modal = () => ev(() => (document.querySelector("#modalWrap:not([hidden])") || {}).innerText || "");
  try { await fn({ p, ctx, ev, wait, ok, go, modal }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
/* A fake OpenAI-compatible / Anthropic / Gemini endpoint at https://ai.test; every request is logged into window.__req. */
const fakeAI = (handler) => async p => {
  await p.route("https://ai.test/**", async r => {
    const req = r.request(); const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    const url = new URL(req.url()); let body = null; try { body = JSON.parse(req.postData() || "null"); } catch (e) { body = "(form)"; }
    const entry = { path: url.pathname, query: url.search, method: req.method(), headers: req.headers(), body };
    await req.frame().page().evaluate(e => { (window.__req = window.__req || []).push(e); }, entry).catch(() => {});
    const res = await handler(entry);
    if (res && res.delay) await new Promise(f => setTimeout(f, res.delay));
    return r.fulfill({ status: (res && res.status) || 200, headers: h, body: JSON.stringify(res && res.json !== undefined ? res.json : res) });
  });
};
const setupWeb = async (ev, wait, provider, extra = {}) => {
  await ev(async ([provider, extra]) => { await AFA.keyStore.set("sk-w9a-secret"); AFA.setCfg(Object.assign({ enabled: true, provider, baseUrl: "https://ai.test" + (provider === "openai" ? "/v1" : ""), model: provider === "gemini" ? "" : "m-1" }, extra)); }, [provider, extra]);
  await wait(200);
};

(async () => {
  /* W9A-01 (Mindwtr 285 leftovers): repeat summary and unit select, "· then", the new-project chip, the example titles and the
     activity field names are in the UI language; English keeps the engine's wording. */
  await T("W9A-01", async ({ p, ev, wait, ok, go }) => {
    const id = await ev(() => { const t = createTask({ title: "Qq water plants", status: "next", due: "2026-11-18", recurrence: { freq: "week", interval: 2, byDay: [3], strategy: "strict", ends: { type: "after", count: 5 } } }); logActivity(S.tasks[t.id], "state", "Todo", "Doing"); logActivity(S.tasks[t.id], "snoozedUntil", null, "2026-11-20"); saveTask(S.tasks[t.id]); return t.id; });
    const en = await ev(() => Recur.describe({ freq: "week", interval: 1, byDay: [3], ends: { type: "never" } }));
    ok(en === "Every week on Wed", "English summary unchanged: " + en);
    ok(await ev(() => W9A.chipLabel({ kind: "project", label: "Launch (new project)" })) === "Launch (new project)", "English new-project chip unchanged");
    await ev(() => ACT["px-lang"]({ value: "de" })); await wait(300);
    const de = await ev(() => Recur.describe({ freq: "week", interval: 2, byDay: [3], strategy: "strict", ends: { type: "after", count: 5 } }));
    ok(!/Every|week|times/.test(de) && /Mi/.test(de) && /5/.test(de), "German repeat summary: " + de);
    const de2 = await ev(() => [Recur.describe({ freq: "month", interval: 1, nthWeekday: { n: 2, wd: 1 }, ends: { type: "on", date: "2027-03-01" } }), Recur.describe({ freq: "month", interval: 3, byMonthDay: [1, -1], strategy: "fluid", ends: { type: "never" } }), Recur.describe({ freq: "week", interval: 1, byDay: [1, 2, 3, 4, 5], ends: { type: "never" } })]);
    ok(de2.every(s => !/Every|Monthly|until|last|after completion|weekday/.test(s)) && /Montag/.test(de2[0]) && /2027/.test(de2[0]), "German monthly / nth weekday / weekdays summaries: " + de2.join(" | "));
    await go("next"); await ev(id => openDrawer(id), id); await wait(300);
    const dr = await ev(() => { const s = document.querySelector('#drawer [data-f="rec-freq"]'); const row = document.querySelector('#drawer [data-f="rec-reset"]'); const sum = row ? ([...row.closest(".sec-row").querySelectorAll(":scope > .muted")].map(x => x.textContent)[0] || "") : ""; return { opts: s ? [...s.options].map(o => o.textContent) : [], sum, feed: document.querySelector("#drawer").innerText }; });
    ok(dr.opts.length === 5 && !dr.opts.some(o => /^(hour|day|week|month|year)s?$/.test(o)) && dr.opts.includes("Wochen"), "repeat-unit select in German (interval 2): " + dr.opts.join(","));
    ok(dr.sum && !/then|occurrence|Every/.test(dr.sum) && /dann/.test(dr.sum), "repeat summary line in the task panel in German: " + dr.sum);
    ok(!/\bstate changed|\bsnooze changed/i.test(dr.feed) && /Status|Zustand/.test(dr.feed), "activity feed field names (state, snooze) translated");
    ok(await ev(() => /neues Projekt/.test(previewChips(parseQuick("Test +Launch")))), "quick-add chip “(new project)” in German");
    await ev(() => closeDrawer()); await go("settings/quickadd");
    const ex = await ev(() => [...document.querySelectorAll("#viewBody .fl-ex")].map(x => x.textContent));
    ok(ex.length >= 4 && ex.every(x => !/^Call Ana/.test(x)), "example task titles localised: " + ex[0]);
    ok(await ev(() => !/Launch \(new project\)/.test(document.querySelector("#viewBody").innerText)), "no “Launch (new project)” in Quick add settings");
    ok(await ev(() => QuickAdd.parse(W9A.qaExample("Call Ana @phone #work +Launch /due:friday /priority:high"), Object.assign(qaOpts(), { mode: "mindwtr" })).newProjectName) === await ev(() => LX("w9a.qaExProject", "Launch")), "the localised example still parses (project token)");
  });

  /* W9A-02 (Mindwtr 258): Copilot in the task editor: suggests existing contexts / tags and a rounded estimate; nothing is applied until clicked. */
  await T("W9A-02", async ({ p, ev, wait, ok, go }) => {
    await ev(() => { S.settings.aiSuggest = true; saveSettings(); createTask({ title: "seed", status: "next", contexts: ["phone"], tags: ["errand"] }); });
    const id = await ev(() => createTask({ title: "pick up the dry cleaning", status: "next" }).id);
    await go("next"); await ev(id => openDrawer(id), id); await wait(300);
    ok(await ev(() => !!document.querySelector('#drawer #w9aCop [data-act="w9a-cop-go"]')), "task panel offers Copilot suggestions under the title");
    await p.click('#drawer [data-act="w9a-cop-go"]'); await wait(400);
    const chips = await ev(() => [...document.querySelectorAll('#drawer [data-act="w9a-cop"]')].map(b => b.dataset.k + ":" + b.dataset.v));
    ok(chips.includes("context:phone") && chips.includes("tag:errand") && chips.includes("estimate:15") && !chips.some(c => /nonexistent/.test(c)), "existing contexts/tags only, estimate 14 → 15: " + chips.join(","));
    ok(await ev(id => !(S.tasks[id].contexts || []).length && !S.tasks[id].estimate, id), "nothing applied before a click");
    ok(await ev(() => /pick up the dry cleaning/.test(window.__ai[window.__ai.length - 1])), "the title is sent");
    await p.click('#drawer [data-act="w9a-cop"][data-k="context"]'); await wait(200);
    await p.click('#drawer [data-act="w9a-cop"][data-k="estimate"]'); await wait(200);
    ok(await ev(id => S.tasks[id].contexts.includes("phone") && S.tasks[id].estimate === 15, id), "clicked suggestions are applied to the task");
    ok(await ev(() => [...document.querySelectorAll('#drawer [data-act="w9a-cop"]')].map(b => b.dataset.k).join()) === "tag", "applied chips disappear; the rest stay");
    // typing in the title asks again after a pause
    const n0 = await ev(() => window.__ai.length);
    await p.click("#d-title"); await p.keyboard.press("End"); await p.keyboard.type(" and the shoes", { delay: 10 }); await wait(1800);
    ok(await ev(n0 => window.__ai.length > n0 && /and the shoes/.test(window.__ai[window.__ai.length - 1]), n0), "a pause in the title asks for new suggestions");
    // off when the setting is off
    await ev(() => { S.settings.aiSuggest = false; saveSettings(); renderDrawer(); }); await wait(150);
    ok(await ev(() => !document.querySelector("#drawer #w9aCop")), "hidden when Suggest while typing is off");
  }, { init: HOST });

  /* W9A-03 (Mindwtr 259): provider settings: timeout, reasoning effort, model list, extra parameters, Gemini. */
  await T("W9A-03", async ({ p, ev, wait, ok, go }) => {
    await setupWeb(ev, wait, "openai");
    await go("settings/ai");
    const prov = await ev(() => [...document.querySelectorAll('#viewBody select[data-k="provider"] option')].map(o => o.value));
    ok(prov.join() === "anthropic,openai,gemini", "providers include Gemini: " + prov.join(","));
    ok(await ev(() => [...document.querySelectorAll('#viewBody select[data-k="timeout"] option')].map(o => o.value).join()) === "30,60,120,300", "request timeout choice 30/60/120/300 s");
    ok(await ev(() => [...document.querySelectorAll('#viewBody select[data-k="effort"] option')].map(o => o.value).join()) === ",low,medium,high", "reasoning effort choice");
    await p.click('#viewBody [data-act="w9a-models"]'); await wait(400);
    const models = await ev(() => [...document.querySelectorAll('#viewBody select[data-k="model"] option')].map(o => o.value).filter(Boolean));
    ok(models.join() === "gpt-a,gpt-b", "model list fetched from <base>/models: " + models.join(","));
    ok(await ev(() => window.__req.some(r => r.path === "/v1/models" && r.method === "GET" && r.headers.authorization === "Bearer sk-w9a-secret")), "GET /models with the key");
    await p.selectOption('#viewBody select[data-k="model"]:not([list])', "gpt-b"); await wait(200);
    ok(await ev(() => AFA.cfg().model === "gpt-b"), "picking a model from the list sets it");
    await p.selectOption('#viewBody select[data-k="effort"]', "high"); await wait(150);
    await p.selectOption('#viewBody select[data-k="timeout"]', "120"); await wait(150);
    const ta = p.locator('#viewBody textarea[data-act-change="w9a-extra"]');
    await ta.fill("not json"); await ta.dispatchEvent("change"); await wait(200);
    ok(/isn't a JSON object/.test(await ev(() => document.querySelector("#viewBody").innerText)) && !(await ev(() => AFA.cfg().extra)), "invalid extra parameters are refused with a message");
    await p.locator('#viewBody textarea[data-act-change="w9a-extra"]').fill('{"temperature": 0.2, "top_p": 0.9}'); await p.locator('#viewBody textarea[data-act-change="w9a-extra"]').dispatchEvent("change"); await wait(200);
    ok(await ev(() => AFA.cfg().timeout === 120 && AFA.cfg().effort === "high" && /temperature/.test(AFA.cfg().extra)), "timeout, effort and extra parameters saved (per device)");
    ok(await ev(() => !JSON.stringify(S.settings).includes("temperature")), "not in the synced settings");
    await p.click('#viewBody [data-act="afa-test"]'); await wait(400);
    let last = await ev(() => window.__req.filter(r => r.method === "POST").pop());
    ok(last.path === "/v1/chat/completions" && last.body.model === "gpt-b" && last.body.reasoning_effort === "high" && last.body.temperature === 0.2 && last.body.top_p === 0.9, "OpenAI-compatible request carries reasoning_effort and the extra parameters: " + JSON.stringify(last.body).slice(0, 160));
    ok(/Working/.test(await ev(() => document.querySelector("#afaTestMsg").textContent)), "test connection works");
    // Anthropic: effort goes into output_config
    await ev(() => AFA.setCfg({ provider: "anthropic", baseUrl: "https://ai.test", model: "claude-opus-5-5", extra: "" })); await ev(() => AFA.ask("Reply with the single word OK."));
    last = await ev(() => window.__req.filter(r => r.method === "POST").pop());
    ok(last.path === "/v1/messages" && last.body.output_config && last.body.output_config.effort === "high" && last.body.max_tokens >= 16000 && last.headers["x-api-key"] === "sk-w9a-secret", "Anthropic request: output_config.effort, x-api-key");
    // Gemini
    await ev(() => AFA.setCfg({ provider: "gemini", baseUrl: "https://ai.test/v1beta", model: "", effort: "low" })); await go("settings/ai");
    ok(/Gemini/.test(await ev(() => AFA.status().label)), "status names Gemini: " + await ev(() => AFA.status().label));
    const r = await ev(() => AFA.ask([{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello" }, { role: "user", content: "Reply with the single word OK." }]));
    last = await ev(() => window.__req.filter(r => r.method === "POST").pop());
    ok(r === "OK" && last.path === "/v1beta/models/gemini-2.5-flash:generateContent" && last.headers["x-goog-api-key"] === "sk-w9a-secret" && last.body.contents.length === 3 && last.body.contents[1].role === "model" && last.body.systemInstruction && last.body.generationConfig.thinkingConfig.thinkingBudget === 1024, "Gemini generateContent with x-goog-api-key, roles, system instruction and thinking budget");
    await p.click('#viewBody [data-act="w9a-models"]'); await wait(400);
    ok(await ev(() => [...document.querySelectorAll('#viewBody select[data-k="model"] option')].map(o => o.value).filter(Boolean).join()) === "gemini-2.5-flash", "Gemini model list (generateContent models only)");
    // timeout
    await ev(() => AFA.setCfg({ provider: "openai", baseUrl: "https://ai.test/slow", model: "m", timeout: 5, effort: "" }));
    const e = await ev(() => AFA.ask("hello").then(() => "no error", x => x.code + ": " + x.message));
    ok(/^timeout: .*5 seconds/.test(e), "a slow provider stops at the request timeout: " + e);
  }, { clock: false, route: fakeAI(e => {
    if (e.path === "/v1/models") return { data: [{ id: "gpt-b" }, { id: "gpt-a" }] };
    if (e.path === "/v1beta/models") return { models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] }] };
    if (/^\/slow/.test(e.path)) return { delay: 7000, json: { choices: [{ message: { content: "late" } }] } };
    if (/generateContent$/.test(e.path)) return { candidates: [{ content: { parts: [{ text: "thinking…", thought: true }, { text: "OK" }] } }] };
    if (e.path === "/v1/messages") return { content: [{ type: "text", text: "OK" }], stop_reason: "end_turn" };
    return { choices: [{ message: { content: "OK" } }] };
  }) });

  /* W9A-04 (AppFlowy 112): each AI translation property has its own target language, set in the Properties dialog. */
  await T("W9A-04", async ({ p, ev, wait, ok }) => {
    const pid = await ev(() => { const p = createProject({ name: "Fence" }); p.fields = [{ id: "f_de", name: "In German", type: "aiTranslate" }, { id: "f_fr", name: "In French", type: "aiTranslate" }]; saveProject(p); return p.id; });
    const tid = await ev(pid => createTask({ title: "Repaint the fence", status: "next", projectId: pid }).id, pid);
    await ev(pid => AFDB.openProperties(pid), pid); await wait(300);
    ok(await ev(() => !!document.querySelector('#modalWrap [data-afd-f="f_de"] select[data-act-change="w9a-tr-lang"]')), "translation property row has a target-language select");
    await p.selectOption('#modalWrap [data-afd-f="f_de"] select[data-act-change="w9a-tr-lang"]', "German"); await wait(200);
    await p.selectOption('#modalWrap [data-afd-f="f_fr"] select[data-act-change="w9a-tr-lang"]', "French"); await wait(200);
    ok(await ev(pid => S.projects[pid].fields.map(f => f.lang).join(), pid) === "German,French", "stored on each property (synced with the project)");
    await ev(() => closeModal());
    await ev(([tid, pid]) => Promise.all(S.projects[pid].fields.map(f => PROP_TYPES.aiTranslate.fill(S.tasks[tid], f))), [tid, pid]); await wait(300);
    ok(await ev(tid => S.tasks[tid].cf.f_de === "IN-GERMAN" && S.tasks[tid].cf.f_fr === "IN-FRENCH", tid), "each column translates into its own language: " + JSON.stringify(await ev(tid => S.tasks[tid].cf, tid)));
    await ev(pid => AFDB.openProperties(pid), pid); await wait(200);
    ok(await ev(() => document.querySelector('#modalWrap [data-afd-f="f_fr"] select[data-act-change="w9a-tr-lang"]').value) === "French", "the dialog shows the chosen language");
    await p.selectOption('#modalWrap [data-afd-f="f_fr"] select[data-act-change="w9a-tr-lang"]', ""); await wait(150);
    ok(await ev(pid => !("lang" in S.projects[pid].fields[1]), pid), "empty choice falls back to the writer's language");
  }, { init: HOST });

  /* W9A-05 (Todoist 148): Ramble: live microphone recording → transcription through the configured endpoint → several tasks. */
  await T("W9A-05", async ({ p, ev, wait, ok, go, modal }) => {
    await ev(() => createProject({ name: "Garden" }));
    await setupWeb(ev, wait, "openai"); await go("inbox"); await wait(300);
    ok(await ev(() => !!document.querySelector('#qaForm [data-act="w9a-ramble"]')), "quick add has a Ramble button with an OpenAI-compatible provider");
    await p.click('#qaForm [data-act="w9a-ramble"]'); await wait(200);
    ok(/Ramble/.test(await modal()) && /Start recording/.test(await modal()), "Ramble dialog");
    if (!isChromium) return skipChromiumOnly("W9A-05", "fake microphone: recording, transcription, adding the tasks, Anthropic hides the button");
    await p.click('#modalWrap [data-act="w9a-rb-start"]'); await wait(2200);
    ok(/Recording… 0:0[12]/.test(await modal()), "recording from the microphone (MediaRecorder): " + (await modal()).split("\n").find(x => /Recording/.test(x)));
    await p.click('#modalWrap [data-act="w9a-rb-stop"]'); await wait(1500);
    const stt = await ev(() => window.__req.find(r => r.path === "/v1/audio/transcriptions"));
    ok(stt && stt.headers.authorization === "Bearer sk-w9a-secret" && /multipart\/form-data/.test(stt.headers["content-type"]), "audio sent to <base>/audio/transcriptions");
    const m = await modal();
    ok(/buy compost/.test(await ev(() => document.querySelector("#w9aRbTx").value)) && /3 tasks found/.test(m) && /Buy compost/.test(m) && /Call the plumber/.test(m) && /Garden/.test(m), "transcript shown, three tasks found");
    await p.locator("[data-w9a-rb]").nth(2).uncheck(); await p.click('#modalWrap [data-act="w9a-rb-add"]'); await wait(300);
    const made = await ev(() => all().filter(t => /compost|plumber|Renew/.test(t.title)).map(t => [t.title, t.status, t.due || "", (S.projects[t.projectId] || {}).name || ""].join("|")).sort());
    ok(made.length === 2 && made[0] === "Buy compost|inbox||Garden" && made[1] === "Call the plumber|inbox|2026-11-20|", "chosen tasks added to the Inbox with date and project: " + made.join(" ; "));
    ok(await ev(() => /Split what they said/.test((window.__req.filter(r => r.path === "/v1/chat/completions").pop().body.messages || []).map(m => m.content).join(" "))), "the transcript is split by the model");
    // without speech to text (Anthropic) there is no Ramble button
    await ev(() => AFA.setCfg({ provider: "anthropic", baseUrl: "https://ai.test" })); await go("next"); await wait(200);
    ok(await ev(() => !document.querySelector('#qaForm [data-act="w9a-ramble"]')), "hidden when the provider can't transcribe");
  }, { clock: false, launch: launchOptions(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]), permissions: isChromium ? ["microphone"] : [], route: fakeAI(e => {
    if (e.path === "/v1/audio/transcriptions") return { text: "Okay so I need to buy compost for the garden, call the plumber on Friday, and renew my passport sometime." };
    if (e.path === "/v1/chat/completions") return { choices: [{ message: { content: JSON.stringify([{ title: "Buy compost", due: null, project: "garden" }, { title: "Call the plumber", due: "2026-11-20", project: null }, { title: "Renew the passport", due: null, project: null }]) } }] };
    return {};
  }) });

  /* W9A-06 (AppFlowy 132): mentions have an unread state, a sidebar count and a notification. */
  await T("W9A-06", async ({ p, ev, wait, ok, go }) => {
    await ev(() => { ensurePerson("Sam Rivera"); createTask({ title: "Old one", status: "next", notes: "ask @Sam Rivera" }); W9A.test.resetMentions(); W9A.menCheck(); }); await go("inbox"); await wait(200);
    ok(await ev(() => W9A.unreadKeys().size) === 0, "mentions already there on first run start as read");
    // a mention arrives from elsewhere (sync / another device): the task isn't open here
    await ev(() => { const t = createTask({ title: "Budget review", status: "next" }); t.comments = [{ id: "c1", text: "@Sam Rivera can you check this?", at: Date.now() }]; saveTask(t); }); await wait(400);
    ok(await ev(() => W9A.unreadKeys().size) === 1, "a new mention is unread");
    ok(/New mention: @Sam Rivera in “Budget review”/.test(await ev(() => W9A.test.lastNotice || "")), "notification shown: " + await ev(() => W9A.test.lastNotice));
    await ev(() => { lpSet("navFolded", Object.assign({}, lpGet("navFolded", {}), { extras: false })); renderSide(); });
    ok(await ev(() => (document.querySelector('#side [data-route="mentions"] .n') || {}).textContent) === "1", "unread count in the sidebar");
    await go("mentions");
    const txt = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Unread \(1\)/.test(txt) && /Mark all as read/.test(txt) && await ev(() => document.querySelectorAll("#viewBody .w9a-unread").length === 1), "Mentions page marks the unread one");
    await p.click('#viewBody [data-act="afa-men"][data-v="__unread"]'); await wait(200);
    ok(await ev(() => [...document.querySelectorAll("#viewBody .w9a-men-row")].map(r => r.textContent).join()).then(t => /Budget review/.test(t) && !/Old one/.test(t)), "Unread filter");
    await p.click("#viewBody .w9a-unread"); await wait(300);
    ok(await ev(() => !!S.openId && S.tasks[S.openId].title === "Budget review" && W9A.unreadKeys().size === 0), "opening it marks it read");
    // typed in the open task on this device: not unread, no notification
    await ev(() => { W9A.test.lastNotice = ""; const t = S.tasks[S.openId]; t.notes = "cc @Sam Rivera"; saveTask(t); }); await wait(400);
    ok(await ev(() => W9A.unreadKeys().size === 0 && !W9A.test.lastNotice), "a mention typed here is not unread");
    await ev(() => { closeDrawer(); ["A", "B"].forEach((x, i) => { const t = createTask({ title: "Remote " + x, status: "next" }); t.comments = [{ id: "r" + i, text: "@Sam Rivera ping", at: Date.now() + i }]; saveTask(t); }); }); await wait(400);
    ok(await ev(() => W9A.unreadKeys().size === 2 && /2 new mentions/.test(W9A.test.lastNotice)), "several at once: one summary notification");
    await go("mentions"); await p.click('#viewBody [data-act="w9a-men-all"]'); await wait(200);
    ok(await ev(() => W9A.unreadKeys().size === 0 && !document.querySelector("#viewBody .w9a-unread")), "Mark all as read");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W9A !== "undefined"); await wait(300);
    ok(await ev(() => W9A.unreadKeys().size === 0), "read state survives a reload");
  });

  // A provider that answers an error with the JSON body null (some proxies do): the message names the HTTP status. Before,
  // reading .error of null threw a TypeError and its text was shown instead.
  await T("W9A-20", async ({ p, ev, wait, ok, go }) => {
    await setupWeb(ev, wait, "openai");
    await go("settings/ai");
    await p.click('#viewBody [data-act="w9a-models"]');
    await p.waitForFunction(() => /HTTP|502/.test((document.querySelector("#afaTestMsg") || {}).textContent || "") || /null|undefined|properties/.test((document.querySelector("#afaTestMsg") || {}).textContent || ""), null, { timeout: 8000 }).catch(() => {});
    const msg = await ev(() => (document.querySelector("#afaTestMsg") || {}).textContent || "");
    ok(/502/.test(msg) && !/null|undefined|properties|TypeError/i.test(msg), "an error answer with a null JSON body shows the HTTP status: " + msg);
  }, { clock: false, route: fakeAI(() => ({ status: 502, json: null })) });

  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `wave9-ai.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
