/* AppFlowy parity package D (js/ai/ai-writer.js) plus the export-download fix in js/review/flows.js. Test ids AFA-xx are cited in
   docs/benchmarks/FULL-APPFLOWY.md. Every model call is mocked (host `sample` capability or a routed fake endpoint).
   Run: node app/test/ai-writer.smoke.js [id-regex] */
"use strict";
const { browserType: chromium, until, saveShot, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { lazyIdle } = require("./wait-lib");
const path = require("path");
const fs = require("fs");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;

/* Host model mock: claude.ai `sample` (callable + .json) and `dictation`. */
const HOST = `(() => {
  const L = { partial: [], final: [], state: [] };
  window.__ai = [];
  const last = p => typeof p === "string" ? p : p[p.length - 1].content;
  const reply = p => { const s = last(p); window.__ai.push(s);
    if (/Fix the spelling/.test(s)) return "The boiler was serviced in March.";
    if (/into French/.test(s)) return "Bonjour le monde";
    if (/Continue writing/.test(s)) return "Next, book the annual check.";
    if (/Improve the writing/.test(s)) return "IMPROVED";
    if (/Request: draft an agenda/.test(s)) return "1. Welcome\\n2. Budget";
    if (/Search: "/.test(s) || /Question:/.test(s)) { const m = s.match(/\\[t:([\\w-]+)\\] Boiler/); return "The boiler is due for service " + (m ? "[t:" + m[1] + "]" : "") + "."; }
    if (/Summarise this task/.test(s)) return "Short summary.";
    if (/Translate this task into German/.test(s)) return "Kessel warten";
    return "AI TEXT"; };
  const sample = async (input, o) => ({ text: reply(input), truncated: false });
  sample.json = async p => { window.__ai.push(p);
    if (/meeting transcript/.test(p)) return { notes: "## Meeting notes\\n\\nWe agreed on the budget.", items: [{ title: "Send the budget to Ana", due: "2026-11-20" }] };
    if (/action items/.test(p)) return [{ title: "Call the plumber", due: null }, { title: "Order filters", due: "2026-11-19" }];
    return []; };
  const dict = { start: async () => { L.state.forEach(f => f({ state: "listening" })); }, stop: async () => { L.state.forEach(f => f({ state: "idle", reason: "stopped" })); },
    onPartial: f => L.partial.push(f), onFinal: f => L.final.push(f), onState: f => L.state.push(f) };
  window.__say = t => L.final.forEach(f => f({ text: t }));
  window.claude = { use: async n => n === "sample" ? sample : n === "dictation" ? dict : null };
})();`;

const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light", locale: "en-US", acceptDownloads: true });
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  if (o.route) await o.route(p);
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof AFA !== "undefined");
  await p.waitForTimeout(300);
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => { S.search = ""; go(r); }, r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const modal = () => ev(() => (document.querySelector("#modalWrap:not([hidden])") || {}).innerText || "");
  const openNotes = async (tid, mode = "edit") => { await ev(([tid, mode]) => { (S.ui.notesMode = S.ui.notesMode || {})[tid] = mode; openDrawer(tid); }, [tid, mode]); await wait(250); };
  try { await fn({ p, ctx, ev, wait, ok, go, modal, openNotes }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* AFA-01 rows 134–137: AI writer on notes: whole note, a textarea selection, rich-text selection; insert / replace / discard */
  await T("AFA-01", async ({ p, ev, ok, modal, openNotes }) => {
    const id = await ev(() => createTask({ title: "Boiler", status: "reference", notes: "The boilr was servised in March.\n\nHello world" }).id);
    await openNotes(id);
    ok(await ev(() => !!document.querySelector('#drawer [data-act="afa-open"]')), "the notes header has an AI button (host model available)");
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    const m = await modal();
    ok(/AI writer/.test(m) && /Whole note/.test(m) && /Continue writing/.test(m) && /Improve writing/.test(m) && /Fix spelling and grammar/.test(m) && /Make shorter/.test(m) && /Make longer/.test(m) && /Summarise/.test(m) && /Explain/.test(m) && /Change tone/.test(m) && /Translate/.test(m), "writer offers continue, improve, fix spelling, shorter, longer, tone, summarise, explain, translate");
    await p.click('#modalWrap [data-act="afa-run"][data-v="fix"]');
    ok(await until(p, () => document.querySelector("#afaResult").value === "The boiler was serviced in March."), "result shown for review in an editable box");
    ok(await ev(() => ["afa-insert", "afa-replace", "afa-discard", "afa-retry"].every(a => document.querySelector(`#modalWrap [data-act="${a}"]`))), "insert below / replace / discard / try again offered");
    await p.click('#modalWrap [data-act="afa-discard"]'); await settle(p);
    ok(await ev(id => S.tasks[id].notes.startsWith("The boilr was"), id), "discard leaves the note unchanged");
    // replace the whole note
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    await p.click('#modalWrap [data-act="afa-run"][data-v="fix"]'); await settle(p);
    await p.fill("#afaResult", "The boiler was serviced in March (edited)."); await p.click('#modalWrap [data-act="afa-replace"]');
    ok(await until(p, id => S.tasks[id].notes === "The boiler was serviced in March (edited).", id), "replace uses the (edited) result for the whole note");
    // continue writing → insert below
    await openNotes(id);
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    await p.click('#modalWrap [data-act="afa-run"][data-v="continue"]'); await settle(p);
    ok(!(await ev(() => !!document.querySelector('#modalWrap [data-act="afa-replace"]'))), "continue writing offers insert, not replace");
    await p.click('#modalWrap [data-act="afa-insert"]');
    ok(await until(p, id => S.tasks[id].notes === "The boiler was serviced in March (edited). Next, book the annual check.", id), "continue writing inserts after the text: " + await ev(id => S.tasks[id].notes, id));
    // translate only a selection in the Markdown editor
    await ev(id => { S.tasks[id].notes = "Keep this.\n\nHello world\n\nAnd this."; saveTask(S.tasks[id]); }, id); await openNotes(id);
    await ev(() => { const ta = document.querySelector("#d-notes"); const s = ta.value.indexOf("Hello world"); ta.focus(); ta.setSelectionRange(s, s + 11); });
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    ok(/Selection · 11 characters/.test(await modal()), "selection is the scope");
    await p.selectOption("#afaLang", "French"); await p.click('#modalWrap [data-act="afa-run"][data-v="translate"]'); await settle(p);
    ok(await ev(() => /into French/.test(window.__ai[window.__ai.length - 1]) && /"""\nHello world\n"""/.test(window.__ai[window.__ai.length - 1])), "only the selection is sent, with the chosen language");
    await p.click('#modalWrap [data-act="afa-replace"]');
    ok(await until(p, id => S.tasks[id].notes === "Keep this.\n\nBonjour le monde\n\nAnd this.", id), "replace selection swaps just that part");
    // rich-text selection
    await openNotes(id, "rich");
    ok(await ev(() => !!document.querySelector("#ux-rich") && !!document.querySelector('#drawer [data-act="afa-open"]')), "AI button in the rich editor too");
    await ev(() => { const ed = document.querySelector("#ux-rich"); const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let nd; while ((nd = w.nextNode())) if (nd.textContent.includes("And this.")) break; const r = document.createRange(); r.setStart(nd, 0); r.setEnd(nd, 9); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    ok(/Selection · 9 characters/.test(await modal()), "rich-text selection captured");
    await p.click('#modalWrap [data-act="afa-run"][data-v="improve"]'); await settle(p); await p.click('#modalWrap [data-act="afa-replace"]');
    ok(await until(p, id => S.tasks[id].notes === "Keep this.\n\nBonjour le monde\n\nIMPROVED", id), "rich selection replaced in the Markdown note");
    // tone, shorter, longer, summarise, explain send the right instruction
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    for (const [a, re] of [["shorter", /shorter/], ["longer", /longer/], ["summarize", /Summarise this text/], ["explain", /Explain this text/]]) { await p.click(`#modalWrap [data-act="afa-run"][data-v="${a}"]`); await settle(p); ok(await ev(re => new RegExp(re).test(window.__ai[window.__ai.length - 1]), re.source), a + " prompt sent and result shown"); }
    await p.selectOption("#afaTone", "friendly"); await p.click('#modalWrap [data-act="afa-run"][data-v="tone"]');
    ok(await until(p, () => /friendly tone/.test(window.__ai[window.__ai.length - 1])), "change tone uses the chosen tone");
  }, { init: HOST });

  /* AFA-02 row 138: Ask AI anything: "/ai " at a line start and Ctrl+J in the notes */
  await T("AFA-02", async ({ p, ev, ok, modal, openNotes }) => {
    const id = await ev(() => createTask({ title: "Team meeting", status: "next", notes: "" }).id);
    await openNotes(id); await p.click("#d-notes"); await p.keyboard.type("/ai "); await settle(p);
    ok(/AI writer/.test(await modal()) && await ev(() => document.activeElement && document.activeElement.id === "afaAsk"), "typing /ai opens Ask AI with the prompt focused");
    ok(await ev(id => !(S.tasks[id].notes || "").includes("/ai"), id), "the /ai trigger is removed from the note");
    await p.keyboard.type("draft an agenda"); await p.keyboard.press("Enter");
    ok(await until(p, () => document.querySelector("#afaResult").value === "1. Welcome\n2. Budget"), "free-form request answered");
    await p.click('#modalWrap [data-act="afa-insert"]'); await settle(p);
    ok(await ev(id => S.tasks[id].notes === "1. Welcome\n2. Budget", id), "answer inserted into the empty note");
    await openNotes(id); await p.click("#d-notes"); await p.keyboard.press("Control+j"); await settle(p);
    ok(/AI writer/.test(await modal()), "Ctrl+J in the notes opens the AI writer");
  }, { init: HOST });

  /* AFA-03 row 143: turn text into action items that become real subtasks */
  await T("AFA-03", async ({ p, ev, ok, modal, openNotes }) => {
    const pid = await ev(() => createProject({ name: "House" }).id);
    const id = await ev(pid => createTask({ title: "Plumbing visit", status: "next", projectId: pid, notes: "Call the plumber and order new filters by Thursday." }).id, pid);
    await openNotes(id); await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    await p.click('#modalWrap [data-act="afa-run"][data-v="items"]'); await settle(p);
    const m = await modal();
    ok(/2 action items/.test(m) && /Call the plumber/.test(m) && /Order filters/.test(m), "items listed for review");
    ok(await ev(() => document.querySelector("#afaDest").value === "sub" && [...document.querySelector("#afaDest").options].map(o => o.value).join() === "sub,project,inbox"), "destination: subtasks, project tasks or Inbox");
    await p.click('#modalWrap [data-act="afa-items-apply"]'); await settle(p);
    const r = await ev(id => { const t = S.tasks[id]; return (t.relations || []).filter(x => x.kind === "subtask").map(x => S.tasks[x.taskId]).map(c => ({ title: c.title, due: c.due, project: c.projectId, status: c.status })); }, id);
    ok(r.length === 2 && r.some(x => x.title === "Order filters" && x.due === "2026-11-19") && r.every(x => x.project === pid && x.status === "next"), "subtasks created with due dates in the same project: " + JSON.stringify(r));
    // Inbox destination with one unticked
    await p.click('#drawer [data-act="afa-open"]'); await settle(p); await p.click('#modalWrap [data-act="afa-run"][data-v="items"]'); await settle(p);
    await p.uncheck('#modalWrap [data-afa-item="1"]'); await p.selectOption("#afaDest", "inbox"); await p.click('#modalWrap [data-act="afa-items-apply"]'); await settle(p);
    ok(await ev(() => Object.values(S.tasks).filter(t => t.title === "Call the plumber" && t.status === "inbox" && !t.projectId).length === 1 && Object.values(S.tasks).filter(t => t.title === "Order filters").length === 1), "only ticked items, into the Inbox");
  }, { init: HOST });

  /* AFA-04 rows 111, 112: AI Summary / AI Translate property types in PROP_TYPES, filled on demand */
  await T("AFA-04", async ({ p, ev, ok }) => {
    ok(await ev(() => typeof PROP_TYPES === "object" && !!PROP_TYPES.aiSummary && !!PROP_TYPES.aiTranslate && typeof PROP_TYPES.aiSummary.render === "function" && typeof PROP_TYPES.aiTranslate.edit === "function"), "aiSummary and aiTranslate registered");
    const id = await ev(() => createTask({ title: "Service the boiler", status: "next", notes: "Book Gas Safe engineer." }).id);
    await ev(id => { const box = document.createElement("div"); box.id = "afaPropBox"; document.body.appendChild(box); PROP_TYPES.aiSummary.edit(S.tasks[id], { id: "p_sum", type: "aiSummary" }, box); }, id); await settle(p);
    await p.click("#afaPropBox [data-afa-fill]");
    ok(await until(p, id => /Short summary\./.test(PROP_TYPES.aiSummary.render(S.tasks[id], { id: "p_sum", type: "aiSummary" })), id), "Generate fills the AI summary value");
    await ev(id => AFA.test && PROP_TYPES.aiTranslate.fill(S.tasks[id], { id: "p_tr", type: "aiTranslate", options: { lang: "German" } }), id);
    ok(await until(p, id => /Kessel warten/.test(PROP_TYPES.aiTranslate.render(S.tasks[id], { id: "p_tr", type: "aiTranslate" })), id), "AI translate fills with the property's language");
    ok(await ev(() => PROP_TYPES.aiSummary.compare("a", "b") < 0 && PROP_TYPES.aiSummary.parse("x") === "x"), "compare / parse work for sorting and import");
    ok(await ev(id => S.tasks[id].cf && S.tasks[id].cf.p_sum === "Short summary.", id), "value stored in the database module's task.cf store");
    if (await ev(() => !!(window.AFDB && AFDB.registerType))) {
      const pid = await ev(() => { const p = createProject({ name: "AI db" }); p.fields = [{ id: "f_ai", name: "Summary", type: "aiSummary" }]; saveProject(p); return p.id; });
      ok(await ev(() => /AI summary/.test(JSON.stringify(Object.keys(PROP_TYPES).map(k => typeof PROP_TYPES[k].label === "function" ? PROP_TYPES[k].label() : PROP_TYPES[k].label)))), "AI summary offered among the property types");
    }
  }, { init: HOST });

  /* AFA-05 row 139: AI chat answers from tasks and notes of the picked projects (local context) */
  await T("AFA-05", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => { const h = createProject({ name: "Home" }); const w = createProject({ name: "Work" }); return { boiler: createTask({ title: "Boiler service", status: "next", projectId: h.id, notes: "Engineer comes in December" }).id, work: createTask({ title: "Boiler room audit", status: "next", projectId: w.id }).id, home: h.id }; });
    await go("inbox");
    ok(await ev(() => /AI chat/.test(document.querySelector("#side").textContent)), "AI chat in the sidebar (Extras)");
    await go("ai-chat");
    await p.click(`#viewBody input[data-act-change="afa-chat-src"][value="${ids.home}"] >> xpath=..`); await settle(p);
    await p.fill("#afaChatQ", "When is the boiler service?"); await p.keyboard.press("Enter"); await settle(p);
    const prompt = await ev(() => window.__ai[window.__ai.length - 1]);
    ok(prompt.includes("Boiler service") && prompt.includes("Engineer comes in December") && !prompt.includes("Boiler room audit"), "context built locally from the chosen project only");
    ok(await ev(id => !!document.querySelector(`#viewBody .afa-msg.assistant [data-act="open"][data-id="${id}"]`), ids.boiler), "answer cites the task as a link");
    await p.click(`#viewBody .afa-cite`);
    ok(await until(p, id => S.openId === id, ids.boiler), "citation opens the task");
  }, { init: HOST });

  /* AFA-06 row 142: AI overview in search */
  await T("AFA-06", async ({ p, ev, ok }) => {
    const id = await ev(() => createTask({ title: "Boiler service", status: "next" }).id);
    await ev(() => { S.search = "boiler"; render(); }); await settle(p);
    ok(await ev(() => !!document.querySelector('#viewBody [data-act="afa-ov"]')), "search results offer an AI overview");
    await p.click('#viewBody [data-act="afa-ov"]'); await settle(p);
    ok(await ev(id => /due for service/.test(document.querySelector("#viewBody .afa-ov").innerText) && !!document.querySelector(`#viewBody .afa-ov [data-id="${id}"]`), id), "overview with a cited result");
  }, { init: HOST });

  /* AFA-07 row 141: dictated transcript → meeting notes + action items */
  await T("AFA-07", async ({ p, ev, ok, modal }) => {
    const id = await ev(() => createTask({ title: "Budget meeting", status: "next" }).id);
    await ev(id => openDrawer(id), id);
    ok(await until(p, () => /Meeting notes and transcript/.test(document.querySelector("#drawer").textContent)), "meeting notes section in the item");
    await ev(() => { document.querySelector("#drawer .afa-meet").open = true; }); await settle(p);
    await p.click('#drawer [data-act="afa-dict"]'); await settle(p);
    await ev(() => window.__say("We agreed the budget. Ana will get it by Friday."));
    ok(await until(p, () => /We agreed the budget/.test(document.querySelector("#afaTx").value)), "dictation (existing capability) writes into the transcript");
    await p.click('#drawer [data-act="afa-meet"]');
    ok(await until(p, id => /## Meeting notes/.test(S.tasks[id].notes), id), "meeting notes added to the item's notes");
    ok(/Send the budget to Ana/.test(await modal()), "action items offered");
    await p.click('#modalWrap [data-act="afa-items-apply"]');
    ok(await until(p, id => (S.tasks[id].relations || []).some(r => r.kind === "subtask" && S.tasks[r.taskId].title === "Send the budget to Ana" && S.tasks[r.taskId].due === "2026-11-20"), id), "action items become subtasks");
  }, { init: HOST });

  /* AFA-08: web build without a host: AI unavailable state; own OpenAI-compatible endpoint; key encrypted, never in settings or backups;
     image generation only when the endpoint supports it (row 144) */
  const KEY = "sk-test-SECRET-123";
  await T("AFA-08", async ({ p, ev, ok, go, modal, openNotes }) => {
    const id = await ev(() => createTask({ title: "Plan", status: "next", notes: "Some text here." }).id);
    await openNotes(id); await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    ok(/AI unavailable/.test(await modal()) && /Settings → AI/.test(await modal()), "clear AI unavailable state in the writer");
    await p.click('#modalWrap [data-act="afa-settings"]');
    ok(await until(p, () => S.route === "settings/ai" && /AI unavailable/.test(document.querySelector("#viewBody").innerText)), "Settings → AI shows the status");
    await p.check('#viewBody input[data-act-change="afa-cfg"][data-k="enabled"]'); await settle(p);
    await p.selectOption('#viewBody select[data-k="provider"]', "openai"); await settle(p);
    await p.fill('#viewBody input[data-k="baseUrl"]', "https://ai.test/v1"); await p.press('#viewBody input[data-k="baseUrl"]', "Tab"); await settle(p);
    await p.fill('#viewBody input[data-k="model"]', "test-model"); await p.press('#viewBody input[data-k="model"]', "Tab"); await settle(p);
    await p.fill("#afaKey", KEY); await p.press("#afaKey", "Tab"); await settle(p);
    await until(p, () => /trellis-afa-ai-key-v1/.test(Object.keys(localStorage).join() + JSON.stringify(Object.assign({}, localStorage)))); // the key is sealed with WebCrypto, which resolves later
    const store = await ev(() => JSON.stringify(Object.assign({}, localStorage)) + JSON.stringify(S.settings));
    ok(!store.includes("SECRET") && /trellis-afa-ai-key-v1/.test(store), "key stored encrypted (not in plain text, not in synced settings)");
    ok(await ev(() => AFA.status().ok && AFA.status().kind === "web"), "own provider active");
    await p.click('#viewBody [data-act="afa-test"]'); await settle(p);
    ok(/Working/.test(await ev(() => document.querySelector("#afaTestMsg").textContent)), "test connection");
    const sent = await ev(() => window.__sent);
    ok(sent && sent.auth === "Bearer " + KEY && sent.body.model === "test-model", "requests carry the decrypted key and model");
    await openNotes(id);
    ok(await ev(() => !!document.querySelector('#drawer [data-act="ai-steps"]')), "existing Suggest steps also works through the own provider");
    await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    ok(!(await ev(() => !!document.querySelector('#modalWrap [data-v="image"]'))), "no Generate image unless the endpoint supports it");
    await p.click('#modalWrap [data-act="afa-run"][data-v="improve"]');
    ok(await until(p, () => document.querySelector("#afaResult").value === "OK improved"), "writer result from the own endpoint: " + await ev(() => JSON.stringify({ r: document.querySelector("#afaResult") && document.querySelector("#afaResult").value, m: (document.querySelector("#modalWrap") || {}).innerText, sent: window.__sent && window.__sent.body && window.__sent.body.messages })));
    await ev(() => { closeModal(); closeDrawer(); });
    // backup has no key
    await go("settings/data"); const dl = p.waitForEvent("download"); await p.click('#viewBody button:has-text("Export backup (JSON)")'); const d = await dl;
    ok(!fs.readFileSync(await d.path(), "utf8").includes("SECRET"), "backup does not contain the key");
    // reload: key decrypts again
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof AFA !== "undefined");
    ok(await until(p, async () => (await AFA.keyStore.get()) === "sk-test-SECRET-123"), "key decrypts after reload on this device");
    // images
    await ev(() => AFA.setCfg({ images: true }));
    await openNotes(id); await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    await p.click('#modalWrap [data-act="afa-run"][data-v="image"]'); await settle(p);
    ok(await ev(() => !!document.querySelector("#modalWrap .afa-img")), "Generate image shows the image");
    await p.click('#modalWrap [data-act="afa-img-insert"]'); await settle(p);
    ok(await ev(id => { const t = S.tasks[id]; const a = (t.attachments || []).find(x => /^ai-image/.test(x.name)); return !!a && t.notes.includes("(attachment:" + a.id + ")"); }, id), "image attached and inserted into the note");
  }, {
    route: async p => {
      await p.route("https://ai.test/**", async r => {
        const req = r.request(); const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS", "content-type": "application/json" };
        if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
        const body = JSON.parse(req.postData() || "{}");
        await r.request().frame().page().evaluate(([a, b]) => { window.__sent = { auth: a, body: b }; }, [req.headers().authorization || "", body]).catch(() => {});
        if (/images\/generations/.test(req.url())) return r.fulfill({ status: 200, headers: h, body: JSON.stringify({ data: [{ b64_json: PNG }] }) });
        const u = (body.messages || []).map(m => m.content).join("\n");
        const text = /single word OK/.test(u) ? "OK" : /Improve the writing/.test(u) ? "OK improved" : /JSON/.test(u) ? "[]" : "Fine";
        return r.fulfill({ status: 200, headers: h, body: JSON.stringify({ choices: [{ message: { content: text } }] }) });
      });
    },
  });

  /* AFA-09: inside claude.ai the host model is used; Settings → AI shows no endpoint or key form */
  await T("AFA-09", async ({ ev, ok, go }) => {
    await go("settings/ai"); const t = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/AI assistant/.test(t) && /Claude, through this page/.test(t), "status names the host model");
    ok(!/API key|OpenAI|Ollama|Endpoint address/.test(t), "no key or endpoint fields in the artifact");
  }, { init: HOST });

  /* AFA-10 rows 152–154: theme JSON export / import, font family, text size */
  await T("AFA-10", async ({ p, ev, wait, ok, go }) => {
    await go("settings/appearance"); await lazyIdle(p); // a section draws again when its lazy file arrives
    const t = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Font family/.test(t) && /Text size/.test(t) && /Export theme \(JSON\)/.test(t) && /Import theme/.test(t), "font family, text size and theme file controls");
    await p.selectOption('#viewBody select[data-act-change="afa-font"]', "serif");
    ok(await until(p, () => /Georgia/.test(getComputedStyle(document.body).fontFamily)), "font family applies");
    await p.selectOption('#viewBody select[data-act-change="afa-scale"]', "120");
    ok(await until(p, () => getComputedStyle(document.documentElement).zoom === "1.2"), "text size scales the interface");
    const dl = p.waitForEvent("download"); await p.click('#viewBody [data-act="afa-theme-export"]'); const d = await dl;
    const th = JSON.parse(fs.readFileSync(await d.path(), "utf8"));
    ok(th.format === "trellis-theme" && th.font.family === "serif" && th.font.scale === 120 && /^#|rgb/.test(th.colors.light.bg || ""), "theme exported as JSON: " + d.suggestedFilename());
    const mine = { format: "trellis-theme", version: 1, name: "Ocean", mode: "light", accent: "blue", colors: { light: { bg: "#102030", fg: "#f0f0f0", accent: "url(javascript:x)" } }, font: { family: "mono", scale: 100 } };
    await p.setInputFiles('#viewBody input[data-act-change="afa-theme-import"]', { name: "ocean.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(mine)) });
    ok(await until(p, () => getComputedStyle(document.body).backgroundColor === "rgb(16, 32, 48)"), "imported colours apply");
    ok(await ev(() => !document.getElementById("afaLook").textContent.includes("javascript") && lpGet("accent") === "blue" && /monospace/.test(getComputedStyle(document.body).fontFamily)), "unsafe values dropped; accent and font from the file");
    ok(/Remove “Ocean”/.test(await ev(() => document.querySelector("#viewBody").innerText)), "imported theme can be removed");
    await p.click('#viewBody [data-act="afa-theme-clear"]'); await wait(200);
    ok(await ev(() => getComputedStyle(document.body).backgroundColor !== "rgb(16, 32, 48)"), "removing restores the colours");
    ok(await ev(() => AFA.importTheme({ format: "nope" }).ok === false), "non-theme files rejected");
  });

  /* AFA-11 row 132: @person mentions in notes, and a Mentions list */
  await T("AFA-11", async ({ p, ev, ok, go, openNotes }) => {
    await ev(() => { ensurePerson("Ana Lopez"); ensurePerson("Ben"); });
    const id = await ev(() => createTask({ title: "Quote for the roof", status: "next", notes: "" }).id);
    await openNotes(id); await p.click("#d-notes"); await p.keyboard.type("Ask @An"); await settle(p);
    ok(await ev(() => !!document.querySelector('#afaMenPick [data-v="Ana Lopez"]')), "@ suggests matching people");
    await p.keyboard.press("Enter");
    ok(await until(p, id => S.tasks[id].notes === "Ask @Ana Lopez ", id), "Enter inserts the mention");
    await ev(() => { const t = createTask({ title: "Gutters", status: "next" }); t.comments = [{ id: "c1", at: Date.now(), text: "@Ben can you check?" }]; saveTask(t); });
    await go("inbox"); ok(await ev(() => /Mentions/.test(document.querySelector("#side").textContent)), "Mentions in the sidebar (Extras)");
    await go("mentions"); const t = await ev(() => document.querySelector("#viewBody").innerText);
    ok(/Quote for the roof/.test(t) && /@Ana Lopez/.test(t) && /Gutters/.test(t) && /in a comment/.test(t), "mentions from notes and comments listed: " + t.replace(/\n/g, " / ").slice(0, 160));
  });

  /* AFA-12 audit bug 5: outside claude.ai, Export backup (JSON) and Export Mindwtr CSV download a file */
  await T("AFA-12", async ({ p, ev, wait, ok, go }) => {
    await ev(() => createTask({ title: "Backed up", status: "next" }));
    await go("settings/data");
    let dl = p.waitForEvent("download", { timeout: 4000 }); await p.click('#viewBody button:has-text("Export backup (JSON)")'); let d = await dl;
    ok(/^trellis-backup-.*\.json$/.test(d.suggestedFilename()) && fs.readFileSync(await d.path(), "utf8").includes("Backed up"), "backup JSON downloads: " + d.suggestedFilename());
    ok(!(await ev(() => !!document.querySelector("#flExportText"))), "no copy box");
    dl = p.waitForEvent("download", { timeout: 4000 }); await p.click('#viewBody button:has-text("Export Mindwtr CSV")'); d = await dl;
    ok(/\.csv$/.test(d.suggestedFilename()) && fs.readFileSync(await d.path(), "utf8").includes("Backed up"), "Mindwtr CSV downloads: " + d.suggestedFilename());
  });

  /* AFA-13: 400 px dark: writer and chat fit without horizontal scroll */
  await T("AFA-13", async ({ p, ev, ok, go, openNotes }) => {
    const id = await ev(() => createTask({ title: "Narrow", status: "next", notes: "Text" }).id);
    await openNotes(id); await p.click('#drawer [data-act="afa-open"]'); await settle(p);
    await p.click('#modalWrap [data-act="afa-run"][data-v="fix"]');
    ok(await until(p, () => document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector("#modalWrap .modal").scrollWidth <= document.querySelector("#modalWrap .modal").clientWidth + 1), "writer fits at 400 px");
    await ev(() => { closeModal(); closeDrawer(); }); await go("ai-chat");
    ok(await ev(() => document.documentElement.scrollWidth <= innerWidth + 1), "AI chat fits at 400 px");
    await saveShot(p, "appflowy-ai-400-dark.png");
  }, { init: HOST, width: 400, height: 860, dark: true });

  /* AFA-14 rows 134–136: the AI writer on document pages (js/notes/pages.js) */
  await T("AFA-14", async ({ p, ev, ok, go, modal }) => {
    ok(await ev(() => !!(window.AFP && AFP.create)), "the document pages module is loaded");
    const pid = await ev(() => AFP.create({ title: "Boiler notes", body: "The boilr was servised in March." }).id);
    await go("page-" + pid);
    // The AI group may still be loading when the page is first drawn.
    ok(await until(p, () => !!document.querySelector('#viewBody .afp-tools [data-act="afa-page-open"]')), "AI writer button in the page toolbar");
    await p.click('#viewBody [data-act="afa-page-open"]'); await settle(p);
    ok(/Whole note/.test(await modal()), "writer opens on the page body");
    await p.click('#modalWrap [data-act="afa-run"][data-v="fix"]'); await settle(p); await p.click('#modalWrap [data-act="afa-replace"]');
    ok(await until(p, pid => AFP.get(pid).body === "The boiler was serviced in March.", pid), "result replaces the page body");
    await go("ai-chat"); await p.click('#viewBody input[data-act-change="afa-chat-src"][value="__pages"] >> xpath=..'); await settle(p);
    await p.fill("#afaChatQ", "When was the boiler serviced?"); await p.keyboard.press("Enter");
    ok(await until(p, pid => { const s = window.__ai[window.__ai.length - 1]; return s.includes("[p:" + pid + "]") && s.includes("serviced in March"); }, pid), "AI chat uses document pages as sources (row 139)");
  }, { init: HOST });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nai-writer.smoke.js: all ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
