/* Wave 10 builder C (wave10-ai.js (now js/ai/chat.js, js/ai/voice-capture.js, js/io/pdf-unicode.js, js/notes/app-link-previews.js, js/tasks/template-gallery-categories.js) plus one-line hooks in js/ai/ai-writer.js and js/notes/editor.js).
   Test ids W10A-xx are cited in docs/benchmarks/FULL-*.md. Every model call is mocked (host `sample` capability or a routed
   fake endpoint). The PDF font is served from the system's DejaVu Sans when present (CDN requests are otherwise blocked).
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); W10A-02 (from its recording on) and W10A-03 record from
   Chromium's fake microphone, so other engines skip those checks (a "skip - <id>: needs Chromium" line).
   Run: node app/test/wave10-ai.smoke.js [id-regex] */
"use strict";
const { addScript } = require("./browser-lib.js");
const { skip } = require("./skip-lib.js"); // a skip prints SKIP and fails under TRELLIS_NO_SKIP=1
const { onlyIds, browserType, isChromium, launchOptions, grantClipboard, skipChromiumOnly, until, settle, saveShot } = require("./browser-lib.js");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const only = onlyIds();

/* Host model mock: claude.ai `sample` (callable + .json). Chat answers cite the first item in the context. */
const HOST = `(() => {
  window.__ai = []; let k = 0;
  const sample = async (input) => { const s = typeof input === "string" ? input : input[input.length - 1].content; window.__ai.push(s); k++;
    const m = s.match(/^\\[t:([\\w-]+)\\]/m); return { text: "Answer " + k + ": the boiler service is due" + (m ? " [t:" + m[1] + "]" : "") + ".\\n\\n- Call the engineer\\n- Book a date", truncated: false }; };
  sample.json = async p => { window.__ai.push(p);
    if (/list the concrete action items/.test(p)) return [{ title: "Call the boiler engineer", due: null }, { title: "Book the service date", due: "2026-12-01" }];
    return []; };
  window.claude = { use: async n => n === "sample" ? sample : null };
})();`;

const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  if (o.chromiumOnly && !isChromium) return skipChromiumOnly(id, o.chromiumOnly); // o.chromiumOnly: what the test needs that only Chromium has
  const b = await browserType.launch(o.launch || {}); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, locale: "en-US", timezoneId: "UTC", permissions: o.permissions || [], colorScheme: o.dark ? "dark" : "light" });
  if (o.clipboard) await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.route) await o.route(p);
  if (o.init) await p.addInitScript(o.init);
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W10A !== "undefined");
  await p.evaluate(() => Lazy.load("ai")); // the "ai" Lazy group (js/ai/, idle-loaded)
  await settle(p);
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const modal = () => ev(() => (document.querySelector("#modalWrap:not([hidden])") || {}).innerText || "");
  const til = (f, a, ms) => until(p, f, a, ms);
  try { await fn({ p, ctx, ev, wait, ok, go, modal, until: til }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
/* A fake OpenAI-compatible / Gemini endpoint at https://ai.test; requests are logged into window.__req. */
const fakeAI = (handler) => async p => {
  await p.route("https://ai.test/**", async r => {
    const req = r.request(); const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
    const url = new URL(req.url()); let body = null; const raw = req.postDataBuffer(); try { body = JSON.parse(req.postData() || "null"); } catch (e) { body = "(form)"; }
    const entry = { path: url.pathname, method: req.method(), headers: req.headers(), body, form: body === "(form)" && raw ? raw.toString("latin1").replace(/[^\x20-\x7e\n]/g, "").slice(0, 4000) : "" };
    if (body && body.contents) { const part = (body.contents[0].parts || []).find(x => x.inline_data); if (part) { entry.mime = part.inline_data.mime_type; entry.head = Buffer.from(part.inline_data.data.slice(0, 16), "base64").toString("latin1").slice(0, 4); entry.prompt = body.contents[0].parts[0].text; body.contents[0].parts = []; } }
    await req.frame().page().evaluate(e => { (window.__req = window.__req || []).push(e); }, entry).catch(() => {});
    return r.fulfill({ status: 200, headers: h, body: JSON.stringify(await handler(entry)) });
  });
};
const setupWeb = async (ev, wait, provider, extra = {}) => {
  await ev(async ([provider, extra]) => { await AFA.keyStore.set("sk-w10a-secret"); AFA.setCfg(Object.assign({ enabled: true, provider, baseUrl: "https://ai.test" + (provider === "openai" ? "/v1" : ""), model: provider === "gemini" ? "" : "m-1" }, extra)); }, [provider, extra]);
  await wait(200);
};
// recording needs Chromium's fake microphone (launch flags): other engines skip those checks with a skip line
const MIC = { clock: false, launch: launchOptions(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]), permissions: isChromium ? ["microphone"] : [] };
const FONT = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"];
const haveFont = fs.existsSync(FONT[0]);
// The app checks the pinned CDN fonts by SRI (red-team SUP-06); this machine's DejaVu stands in for them, so the test tells
// the page the stand-in's own SHA-384 (W10A.test.fontSri) and the integrity check still runs.
const SYS_SRI = haveFont ? { R: "sha384-" + require("crypto").createHash("sha384").update(fs.readFileSync(FONT[0])).digest("base64"), B: fs.existsSync(FONT[1]) ? "sha384-" + require("crypto").createHash("sha384").update(fs.readFileSync(FONT[1])).digest("base64") : "" } : null;
const serveFont = async p => {
  await p.route("https://cdn.jsdelivr.net/npm/dejavu-fonts-ttf@2.37.3/ttf/**", r => { const bold = /Bold/.test(r.request().url()); const f = FONT[bold ? 1 : 0]; if (!fs.existsSync(f)) return r.abort(); return r.fulfill({ status: 200, headers: { "content-type": "font/ttf", "access-control-allow-origin": "*" }, body: fs.readFileSync(f) }); });
};
// 2x2 PNG (red, green / blue, white)
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==";
const pdfText = bytes => { const f = path.join(os.tmpdir(), "w10a-" + process.pid + "-" + Math.random().toString(36).slice(2) + ".pdf"); fs.writeFileSync(f, Buffer.from(bytes)); const r = spawnSync("pdftotext", ["-layout", f, "-"], { encoding: "utf8" }); try { fs.unlinkSync(f); } catch (e) {} return r.status === 0 ? r.stdout : null; };
const lastPdfBytes = ev => ev(() => W9P.lastFile && Array.from(W9P.lastFile.bytes));

(async () => {
  /* W10A-01 (AppFlowy 169): chat answers have Add to page, Copy, Make tasks and Regenerate; chats are saved and listed. */
  await T("W10A-01", async ({ p, ev, ok, go, modal, until }) => {
    const tid = await ev(() => createTask({ title: "Service the boiler", status: "next", notes: "Annual boiler service" }).id);
    await go("ai-chat");
    await p.fill("#afaChatQ", "When is the boiler service?"); await p.click(".afa-chat-form button.primary");
    await until(() => W10A.chats().length === 1 && W10A.chats()[0].msgs.length === 2 && !!document.querySelector(".afa-chat-log .afa-msg.assistant .w10a-acts") && /When is the boiler/.test(document.querySelector(".w10a-chats").innerText));
    ok(await ev(() => document.querySelectorAll(".afa-chat-log .afa-msg.assistant .w10a-acts").length) === 1, "the answer has an actions bar");
    const acts = await ev(() => [...document.querySelectorAll(".w10a-acts [data-act]")].map(b => b.dataset.act).join(","));
    ok(acts === "w10a-ans-page,w10a-ans-copy,w10a-ans-tasks,w10a-ans-regen", "actions: add to page, copy, make tasks, regenerate (" + acts + ")");
    ok(await ev(() => W10A.chats().length === 1 && W10A.chats()[0].title === "When is the boiler service?" && W10A.chats()[0].msgs.length === 2), "the conversation is saved on this device with its first question as the name");
    ok(/When is the boiler service\?/.test(await ev(() => document.querySelector(".w10a-chats").innerText)), "saved chats are listed beside the chat");
    // copy
    await p.click('.w10a-acts [data-act="w10a-ans-copy"]'); await until(() => !!W10A.test.lastCopy);
    ok(/the boiler service is due “Service the boiler”/.test(await ev(() => W10A.test.lastCopy)), "Copy gives plain text with cited items as titles: " + JSON.stringify(await ev(() => W10A.test.lastCopy)));
    // regenerate
    await p.click('.w10a-acts [data-act="w10a-ans-regen"]');
    await until(() => AFA.chat.st.msgs.length === 2 && /^Answer 2/.test(AFA.chat.st.msgs[1].content) && W10A.chats()[0].msgs[1].content === AFA.chat.st.msgs[1].content && !!document.querySelector(".w10a-acts"));
    const rg = await ev(() => ({ n: AFA.chat.st.msgs.length, last: AFA.chat.st.msgs[1].content, calls: window.__ai.length, saved: W10A.chats()[0].msgs[1].content }));
    ok(rg.n === 2 && /^Answer 2/.test(rg.last) && rg.saved === rg.last, "Regenerate replaces the last answer with a new one (and the saved copy follows)");
    // add to page: new page
    await p.click('.w10a-acts [data-act="w10a-ans-page"]'); await until(() => !!document.querySelector('#modalWrap:not([hidden]) form[data-form="w10a-ans-page"]'));
    ok(/Add the answer to a page/.test(await modal()), "Add to page dialog");
    await p.fill('#modalWrap input[name="title"]', "Boiler notes"); await p.click('#modalWrap form[data-form="w10a-ans-page"] button.primary');
    await until(() => AFP.pages().some(q => q.title === "Boiler notes" && /Call the engineer/.test(q.body)));
    const pg = await ev(tid => { const x = AFP.pages().find(q => q.title === "Boiler notes"); return x && { body: x.body, link: x.body.includes("[[task:" + tid + "|Service the boiler]]") }; }, tid);
    ok(pg && pg.link && /Call the engineer/.test(pg.body), "a new page gets the answer, citations become task links: " + JSON.stringify(pg));
    // add to an existing page
    const pid = await ev(() => AFP.create({ title: "House log", body: "Earlier entry" }).id);
    await go("ai-chat"); await p.click('.w10a-acts [data-act="w10a-ans-page"]'); await until(() => !!document.querySelector('#modalWrap:not([hidden]) select[name="pg"]'));
    await p.selectOption('#modalWrap select[name="pg"]', pid); await p.click('#modalWrap form[data-form="w10a-ans-page"] button.primary');
    ok(await until(pid => /^Earlier entry\n\nAnswer 2/.test(AFP.get(pid).body), pid), "an existing page gets the answer at the end");
    // make tasks
    await go("ai-chat"); await p.click('.w10a-acts [data-act="w10a-ans-tasks"]'); await until(() => /2 action items/.test((document.querySelector("#modalWrap:not([hidden])") || {}).innerText || ""));
    ok(/2 action items/.test(await modal()) && /Call the boiler engineer/.test(await modal()), "Make tasks finds the action items in the answer");
    await p.click('#modalWrap [data-act="afa-items-apply"]');
    ok(await until(() => { const a = Object.values(S.tasks).find(t => t.title === "Call the boiler engineer"); const b = Object.values(S.tasks).find(t => t.title === "Book the service date"); return !!a && a.status === "inbox" && !!b && b.due === "2026-12-01"; }), "the chosen items become Inbox tasks with their dates");
    // reload: the chat is still there and can be continued
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W10A !== "undefined"); await settle(p);
    await go("ai-chat");
    ok(await until(() => document.querySelectorAll(".afa-chat-log .afa-msg").length === 2 && /Answer 2/.test(document.querySelector(".afa-chat-log").innerText)), "after a reload the last chat opens again");
    await p.fill("#afaChatQ", "And the cost?"); await p.click(".afa-chat-form button.primary");
    ok(await until(() => W10A.chats().length === 1 && W10A.chats()[0].msgs.length === 4 && AFA.chat.st.msgs.length === 4), "continuing it adds to the same saved chat");
    // new chat, then switch back
    await p.click('.w10a-chats [data-act="w10a-chat-new"]');
    ok(await until(() => AFA.chat.st.msgs.length === 0 && !document.querySelector(".w10a-chat-list li.on")), "New chat starts empty");
    await p.fill("#afaChatQ", "What's in the garden project?"); await p.click(".afa-chat-form button.primary");
    ok(await until(() => W10A.chats().length === 2 && W10A.chats()[0].title === "What's in the garden project?" && !!document.querySelector(`.w10a-chat-open[data-v="${W10A.chats()[1].id}"]`)), "a second chat is saved and listed first");
    const first = await ev(() => W10A.chats()[1].id);
    await p.click(`.w10a-chat-open[data-v="${first}"]`);
    ok(await until(() => AFA.chat.st.msgs.length === 4 && /And the cost\?/.test(document.querySelector(".afa-chat-log").innerText)), "opening a saved chat continues it");
    // rename
    await p.click(`.w10a-chat-list [data-act="w10a-chat-ren"][data-v="${first}"]`);
    await p.fill(".w10a-ren input", "Boiler"); await p.press(".w10a-ren input", "Enter");
    ok(await until(id => W10A.chats().find(c => c.id === id).title === "Boiler" && /Boiler/.test(document.querySelector(".w10a-chats").innerText), first), "rename a chat");
    // delete with a confirming second click
    await p.click(`.w10a-chat-list [data-act="w10a-chat-del"][data-v="${first}"]`);
    ok(await until(() => W10A.chats().length === 2 && /Confirm delete/.test(document.querySelector(".w10a-chats").innerText)), "the first click asks to confirm");
    await p.click(`.w10a-chat-list [data-act="w10a-chat-del"][data-v="${first}"]`);
    ok(await until(() => W10A.chats().length === 1 && AFA.chat.st.msgs.length === 0), "the second click deletes it (and closes it)");
    ok(await ev(() => !/sk-|apiKey|key/i.test(localStorage.getItem("w10a-chats-v1"))), "saved chats hold only questions and answers");
  }, { init: HOST, clock: false, clipboard: true });

  /* W10A-02 (Mindwtr 29): voice capture settings; Ramble through Gemini; keep the recording as an attachment. */
  await T("W10A-02", async ({ p, ev, wait, ok, go, modal }) => {
    await setupWeb(ev, wait, "gemini");
    await go("settings/ai"); await wait(300);
    const sec = await ev(() => (document.querySelector('[data-sec="w10a-voice"]') || document.body).innerText);
    ok(/Voice capture/.test(sec) && /Speech-to-text model/.test(sec) && /Audio language/.test(sec) && /Keep recordings as attachments/.test(sec), "Settings → AI has Voice capture with model, language and keep-recording settings");
    await p.fill('[data-act-change="w10a-v"][data-k="sttModel"]', "gemini-2.5-pro"); await p.press('[data-act-change="w10a-v"][data-k="sttModel"]', "Tab");
    await p.selectOption('[data-act-change="w10a-v"][data-k="sttLang"]', "de"); await wait(150);
    await p.check('[data-act-change="w10a-v"][data-k="keep"]'); await wait(150);
    ok(await ev(() => AFA.cfg().sttModel === "gemini-2.5-pro" && AFA.cfg().sttLang === "de" && JSON.parse(localStorage.getItem("w10a-voice-v1")).keep === true), "settings saved (model, language per device; keep-recording per device)");
    await go("inbox"); await wait(300);
    ok(await ev(() => !!document.querySelector('#qaForm [data-act="w9a-ramble"]')), "Quick add has the Ramble button with Gemini");
    await p.click('#qaForm [data-act="w9a-ramble"]'); await wait(200);
    if (!isChromium) return skipChromiumOnly("W10A-02", "fake microphone: recording, Gemini transcription, keeping the recording, Anthropic note");
    await p.click('#modalWrap [data-act="w9a-rb-start"]'); await wait(1800);
    await p.click('#modalWrap [data-act="w9a-rb-stop"]'); await wait(2500);
    const stt = await ev(() => (window.__req || []).find(r => /:generateContent$/.test(r.path) && r.mime));
    ok(stt && stt.path === "/models/gemini-2.5-pro:generateContent" && stt.headers["x-goog-api-key"] === "sk-w10a-secret", "audio sent to Gemini generateContent with the chosen model: " + (stt && stt.path));
    ok(stt.mime === "audio/wav" && stt.head === "RIFF", "the browser's WebM/Opus recording is converted to WAV for Gemini");
    ok(/speaker uses German/.test(stt.prompt), "the audio language goes into the request: " + stt.prompt.slice(0, 80));
    const m = await modal();
    ok(/2 tasks found/.test(m) && /Keep the recording as an attachment/.test(m) && await ev(() => document.querySelector("#w10aKeep").checked), "transcript split into tasks; 'Keep the recording' is offered and on by default");
    await p.click('#modalWrap [data-act="w9a-rb-add"]'); await wait(300); await ev(() => W10A.test.attaching); await wait(300);
    const made = await ev(() => Object.values(S.tasks).filter(t => /Water the roses|Order seeds/.test(t.title)).map(t => ({ title: t.title, att: (t.attachments || []).map(a => a.type + "|" + a.name) })));
    ok(made.length === 2 && made.every(t => t.att.length === 1 && /^audio\/webm\|Recording /.test(t.att[0])), "both tasks keep the recording as an audio attachment: " + JSON.stringify(made));
    // without keep: no attachment
    await ev(() => localStorage.setItem("w10a-voice-v1", JSON.stringify({ keep: false })));
    await p.click('#qaForm [data-act="w9a-ramble"]'); await wait(200); await p.click('#modalWrap [data-act="w9a-rb-start"]'); await wait(1300); await p.click('#modalWrap [data-act="w9a-rb-stop"]'); await wait(2500);
    ok(await ev(() => !document.querySelector("#w10aKeep").checked), "off by default when the setting is off");
    await p.click('#modalWrap [data-act="w9a-rb-add"]'); await wait(500);
    ok(await ev(() => Object.values(S.tasks).filter(t => /Water the roses/.test(t.title)).some(t => !(t.attachments || []).length)), "no attachment when it's unticked");
    // Anthropic: explained, no button
    await ev(() => AFA.setCfg({ provider: "anthropic" })); await go("settings/ai"); await wait(250);
    ok(/Anthropic has no speech-to-text API/.test(await ev(() => document.querySelector('[data-sec="w10a-voice"]').innerText)), "Anthropic explains that it can't transcribe");
  }, Object.assign({}, MIC, { route: fakeAI(e => {
    if (e.mime) return { candidates: [{ content: { parts: [{ text: "Ich muss die Rosen gießen und Samen bestellen." }] } }] };
    return { candidates: [{ content: { parts: [{ text: JSON.stringify([{ title: "Water the roses", due: null, project: null }, { title: "Order seeds", due: null, project: null }]) }] } }] };
  }) }));

  /* W10A-03 (Mindwtr 29): OpenAI-compatible speech to text sends the chosen model and language. */
  await T("W10A-03", async ({ p, ev, wait, ok, go }) => {
    await setupWeb(ev, wait, "openai", { sttModel: "whisper-large-v3", sttLang: "fr" }); await go("inbox"); await wait(300);
    await p.click('#qaForm [data-act="w9a-ramble"]'); await wait(200); await p.click('#modalWrap [data-act="w9a-rb-start"]'); await wait(1300); await p.click('#modalWrap [data-act="w9a-rb-stop"]'); await wait(1800);
    const r = await ev(() => (window.__req || []).find(x => x.path === "/v1/audio/transcriptions"));
    const fd = await ev(() => window.__fd || []);
    ok(r && fd.includes("model=whisper-large-v3") && fd.includes("language=fr") && fd.some(x => /^file=\(blob /.test(x)), "multipart request has the audio, model=whisper-large-v3 and language=fr: " + fd.join(", "));
    ok(/Acheter du pain/.test(await ev(() => document.querySelector("#w9aRbTx").value)), "transcript shown");
  }, Object.assign({}, MIC, { chromiumOnly: "fake microphone: OpenAI-compatible transcription", init: `const f0 = window.fetch; window.fetch = function (u, i) { if (i && i.body instanceof FormData) window.__fd = [...i.body.entries()].map(([k, v]) => k + "=" + (typeof v === "string" ? v : "(blob " + v.size + ")")); return f0.apply(this, arguments); };`, route: fakeAI(e => e.path === "/v1/audio/transcriptions" ? { text: "Acheter du pain demain." } : { choices: [{ message: { content: JSON.stringify([{ title: "Acheter du pain", due: null, project: null }]) } }] }) }));

  /* W10A-04 (Todoist 147): a larger categorised gallery with search and preview. */
  await T("W10A-04", async ({ p, ev, ok, go, modal }) => {
    await ev(() => Lazy.load("gallery")); await go("templates");
    const g = await ev(() => ({ n: document.querySelectorAll("#viewBody .w7u-gal-card").length, cats: [...new Set(W10A.allTemplates().map(t => t.cat))].length, chips: document.querySelectorAll('#viewBody [data-act="w10a-gal-cat"]').length, ids: new Set(W10A.allTemplates().map(t => t.id)).size }));
    ok(g.n === 45 && g.ids === g.n && g.cats === 11 && g.chips === 12, "the Templates page shows " + g.n + " templates in " + g.cats + " categories (unique ids, category chips)");
    await p.click('#viewBody [data-act="w10a-gal-cat"][data-v="zettel"]'); await settle(p);
    const z = await ev(() => [...document.querySelectorAll("#viewBody .w7u-gal-card:not([hidden]) b")].map(b => b.textContent));
    ok(z.length === 3 && z.includes("Slip box processing"), "category filter: Zettelkasten → " + z.join(", "));
    await p.click('#viewBody [data-act="w10a-gal-cat"][data-v=""]'); await p.fill("#viewBody .w10a-gal-q", "passport"); await settle(p);
    const s = await ev(() => [...document.querySelectorAll("#viewBody .w7u-gal-card:not([hidden]) b")].map(b => b.textContent));
    ok(s.includes("Trip planning") && s.includes("Packing list") && s.length <= 4, "search also matches task names: passport → " + s.join(", "));
    await p.fill("#viewBody .w10a-gal-q", "zzzz-nothing"); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .w10a-gal-none").hidden), "no-match message");
    await p.fill("#viewBody .w10a-gal-q", ""); await settle(p);
    await p.click('#viewBody [data-act="w10a-gal-prev"][data-g="gallery-exam"]'); await settle(p);
    const pv = await modal();
    ok(/Exam preparation/.test(pv) && /Study/.test(pv) && /Do past papers under timed conditions/.test(pv) && /Day 29/.test(pv), "preview lists sections, tasks and relative days");
    await p.click('#modalWrap [data-act="w7u-gal-use"]'); await settle(p);
    await p.fill('#modalWrap form[data-form="w7u-gal"] input[name="name"]', "Physics exam"); await p.fill('#modalWrap form[data-form="w7u-gal"] input[name="anchor"]', "2026-12-01");
    await p.click('#modalWrap form[data-form="w7u-gal"] button.primary'); await settle(p);
    const r = await ev(() => { const pr = Object.values(S.projects).find(x => x.name === "Physics exam"); if (!pr) return null; const ts = Object.values(S.tasks).filter(t => t.projectId === pr.id); return { n: ts.length, secs: pr.sections.length, day: (ts.find(t => t.title === "Exam day") || {}).due }; });
    ok(r && r.n === 8 && r.secs === 3 && r.day === "2026-12-29", "Use template creates the project with dates from the start day " + JSON.stringify(r));
    // the New project gallery picker searches too
    await ev(() => ACT["w7u-gallery"]()); await settle(p);
    ok(await ev(() => document.querySelectorAll("#modalWrap .w7u-gal-pick .choice").length) >= 40, "the gallery dialog lists every template");
    await p.fill("#modalWrap .w10a-gal-q", "wedding"); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .w10a-gal-row:not([hidden]) b")].map(b => b.textContent).join()) === "Wedding planning", "search in the dialog");
    // names and descriptions come from the catalogue (German UI)
    // wave 11: languages load on demand, so load the German catalogue first (file:// page: locales/de.js)
    await ev(() => { I18nX.ensure("de"); return I18nX.fetching.de ? Promise.resolve(I18nX.fetching.de).then(() => null) : null; });
    await ev(() => { I18n.setLanguage("de"); }); await settle(p);
    const de = await ev(() => { const t = W10A.allTemplates().find(x => x.id === "gallery-meeting"); return t.name; });
    ok(de && de !== "Meeting agenda and follow-up", "template names are translated (de: " + de + ")");
  }, { clock: false });

  /* W10A-05 (AppFlowy 125): PDF export embeds a Unicode font, images and table grid lines. */
  await T("W10A-05", async ({ p, ev, wait, ok, go }) => {
    if (!haveFont) return skip("W10A-05", "no DejaVu Sans on this machine");
    await ev(h => { W10A.test.fontSri = h; }, SYS_SRI);
    const id = await ev(png => { W9P.test.noDownload = true; AFP.test.noPrint = true; return AFP.create({ title: "Заметки о поездке", body: `# Привет, мир\n\nΚαλημέρα — **жирный** текст and *italic* Ünïcödé.\n\n![Photo of the tent|50%](${png})\n\n| Item | Количество |\n| --- | --- |\n| Tent | 1 |\n| Спальник | 2 |\n\n- [x] Packed` }).id; }, PNG);
    await go("page-" + id); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(1500);
    const info = await ev(() => W10A.test.lastPdf && { font: W10A.test.lastPdf.font, images: W10A.test.lastPdf.images, tables: W10A.test.lastPdf.tables, name: W9P.lastFile && W9P.lastFile.filename, fb: W9P.pdfFallback || 0 });
    ok(info && info.font === "embedded" && info.images === 1 && info.tables === 1 && info.fb === 0 && info.name === "Заметки о поездке.pdf", "Cyrillic page saved as a PDF directly with the embedded font, one image, one table: " + JSON.stringify(info));
    const bytes = await lastPdfBytes(ev); const raw = Buffer.from(bytes).toString("latin1");
    ok(/\/FontFile2/.test(raw) && /\/CIDFontType2/.test(raw) && /\/ToUnicode/.test(raw) && /DejaVuSans/.test(raw), "a TrueType CID font with a ToUnicode map is embedded");
    ok(bytes.length < 200000, "the font is subset to the glyphs used (" + bytes.length + " bytes)");
    ok(/\/Subtype \/Image/.test(raw) && /\/DCTDecode/.test(raw) && /\/Im1 Do/.test(raw), "the image is embedded (JPEG) and drawn");
    ok((raw.match(/ re S/g) || []).length >= 3 && / m [\d.]+ [\d.]+ l S/.test(raw), "table rows have grid lines (cell borders)");
    const txt = pdfText(bytes);
    if (txt === null) skip("W10A-05 text", "pdftotext not available");
    else {
      ok(/Заметки о поездке/.test(txt) && /Привет, мир/.test(txt) && /Καλημέρα/.test(txt) && /жирный/.test(txt) && /Ünïcödé/.test(txt), "pdftotext reads the Cyrillic, Greek and accented text");
      ok(/Спальник\s+2/.test(txt) && /Item\s+Количество/.test(txt), "table cells are readable in order");
      ok(/Photo of the tent/.test(txt), "image caption under the image");
    }
    // a Latin page with a table still uses the small standard fonts, with grid lines
    const id2 = await ev(() => AFP.create({ title: "Plain", body: "| A | B |\n| --- | --- |\n| 1 | 2 |" }).id);
    await go("page-" + id2); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(500);
    const raw2 = Buffer.from(await lastPdfBytes(ev)).toString("latin1");
    ok(/Helvetica/.test(raw2) && !/FontFile2/.test(raw2) && / re S/.test(raw2) && /\(A\)/.test(raw2), "Latin pages keep the standard fonts (no download) and still get grid lines");
    // Arabic needs shaping: print dialog
    const id3 = await ev(() => AFP.create({ title: "مرحبا", body: "نص عربي" }).id);
    await go("page-" + id3); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(600);
    ok(await ev(() => W9P.pdfFallback === 1 && W10A.test.lastPdf.reason === "chars"), "Arabic (needs shaping) falls back to the print dialog");
  }, { clock: false, route: serveFont });

  /* W10A-06 (AppFlowy 125): offline (font blocked) a Cyrillic page falls back to the print dialog; images work offline. */
  await T("W10A-06", async ({ p, ev, wait, ok, go }) => {
    const id = await ev(() => { W9P.test.noDownload = true; AFP.test.noPrint = true; return AFP.create({ title: "Заметки", body: "Привет" }).id; });
    await go("page-" + id); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(600);
    ok(await ev(() => W9P.pdfFallback === 1 && AFP.printed >= 1 && W10A.test.lastPdf.reason === "font"), "without the font the print dialog opens");
    const id2 = await ev(png => AFP.create({ title: "Photo page", body: `Before\n\n![A picture](${png})\n\nAfter` }).id, PNG);
    await go("page-" + id2); await p.click('.afp-tools [data-act="afp-more"]'); await wait(150); await p.click('#modalWrap [data-act="w9p-pdf"]'); await wait(600);
    const raw = Buffer.from(await lastPdfBytes(ev)).toString("latin1");
    ok(/\/Subtype \/Image/.test(raw) && /\(Before\)/.test(raw) && /\(After\)/.test(raw), "a Latin page with an image is saved directly, offline");
  }, { clock: false });

  /* W10A-07 (AppFlowy 20): a PDF given by web address embeds where the CSP allows; claude.ai keeps the link. */
  await T("W10A-07", async ({ p, ev, ok, go }) => {
    const id = await ev(() => AFP.create({ title: "Spec", body: 'Intro\n\n[Spec sheet](https://files.example.org/spec.pdf "pdf")\n' }).id);
    await go("page-" + id); await settle(p);
    ok(await ev(() => !!document.querySelector('.afe-e-pdf object.w10a-pdf[data="https://files.example.org/spec.pdf"]') && !!document.querySelector('.afe-e-pdf a.afe-file-a')), "the PDF is embedded in the page (with the link kept)");
    ok(await ev(() => W10A.pdfUrlOk("https://x.org/a.pdf") && !W10A.pdfUrlOk("javascript:alert(1)")), "only web addresses qualify");
    // claude.ai host: CSP blocks other origins
    await ev(() => { window.claude = { use: async () => null }; }); await go("inbox"); await go("page-" + id); await settle(p);
    ok(await ev(() => !document.querySelector(".afe-e-pdf object") && !!document.querySelector(".afe-e-pdf a.afe-file-a")), "inside claude.ai it stays a link");
    ok(await ev(() => { delete window.claude; const m = document.createElement("meta"); m.httpEquiv = "Content-Security-Policy"; m.content = "default-src 'self'"; document.head.appendChild(m); const r = W10A.pdfUrlOk("https://x.org/a.pdf"); m.remove(); return r === false; }), "a page CSP without other origins keeps the link");
  }, { clock: false });

  /* W10A-08 (AppFlowy 21): link preview cards in the desktop app without a sync server (platform HTTP). */
  await T("W10A-08", async ({ p, ev, wait, ok, go }) => {
    for (const f of ["platform-pure.js", "platform-ics.js", "platform-ai.js", "platform.js"]) await addScript(p, "file://" + path.resolve(__dirname, "../js/platform", f));
    await settle(p);
    ok(await ev(() => typeof TrellisPlatform !== "undefined" && TrellisPlatform.env().app), "desktop build (platform layer present)");
    const id = await ev(() => AFP.create({ title: "Links", body: '[Example](https://news.example.com/story "card")\n\n[Local](http://192.168.1.10/admin "card")' }).id);
    await go("page-" + id); await settle(p);
    // zero-click cards wait for the one-time page-lookup question (owner decision): nothing fetched before Yes
    ok(await ev(() => !!document.getElementById("w13cAsk") && window.__http.length === 0), "the one-time question first; no request before the answer");
    await p.click('#w13cAsk button[data-v="1"]'); await settle(p);
    const card = await ev(async () => { const a = document.querySelector('.afe-e-card a[href="https://news.example.com/story"]'); const v = await W10A.appPreview("https://news.example.com/story"); return a && { text: a.innerText, lp: a.classList.contains("w9p-lp"), img: v && v.image }; });
    ok(card && card.lp && /A real headline/.test(card.text) && /What happened today/.test(card.text) && /Example News/.test(card.text) && card.img === "https://news.example.com/pic.jpg", "card shows title, description, site name and picture (relative og:image resolved): " + JSON.stringify(card));
    ok(await ev(() => window.__http.length === 1 && window.__http[0] === "https://news.example.com/story"), "fetched through the platform HTTP layer; the private address was refused");
    ok(await ev(() => !W10A.hostOk("http://localhost:8080") && !W10A.hostOk("http://10.0.0.1") && !W10A.hostOk("http://[::1]/") && !W10A.hostOk("http://printer.local") && W10A.hostOk("https://example.com")), "loopback, private and .local hosts are refused");
    await go("inbox"); await go("page-" + id); await settle(p);
    ok(await ev(() => window.__http.length === 1), "cached on the device");
  }, { clock: false, init: `window.__http = []; window.__TAURI__ = { core: { invoke: async (cmd, a) => { if (cmd === "http_request") { window.__http.push(a.url); return { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" }, body: '<html><head><title>Fallback</title><meta property="og:title" content="A real headline"><meta property="og:description" content="What happened today"><meta property="og:site_name" content="Example News"><meta property="og:image" content="/pic.jpg"></head></html>' }; } return null; } }, event: { listen: async () => () => {} } };` });

  /* W10A-09: chat with saved chats and the gallery at 400px in the dark theme (no horizontal scroll). */
  await T("W10A-09", async ({ p, ev, ok, go }) => {
    await ev(() => { localStorage.setItem("w10a-chats-v1", JSON.stringify({ v: 1, list: [{ id: "c1", title: "A fairly long chat title that should be cut off nicely", msgs: [{ role: "user", content: "Hi" }, { role: "assistant", content: "Hello" }], at: Date.now() }] })); });
    await go("ai-chat"); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1 && !!document.querySelector(".w10a-acts")), "chat with actions and saved chats fits 400px");
    await saveShot(p, "wave10-ai-chat-400-dark.png");
    await go("templates"); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "gallery fits 400px");
    await ev(() => ACT["w10a-gal-prev"]({ dataset: { g: "gallery-wedding" } })); await settle(p);
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "preview fits 400px");
  }, { width: 400, height: 800, dark: true, init: HOST, clock: false });

  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nwave10-ai: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
