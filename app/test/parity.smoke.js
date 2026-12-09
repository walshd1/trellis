/* node test/parity.smoke.js — Mindwtr-parity features in the real page with stubbed claude.use (mcp, dictation, sample). */
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { skipFixedE2E } = require("./e2e-lib.js"); // remote providers: answer the encryption step "without" (suites from before encryption by default)
const fs = require("fs");
const assert = require("node:assert");

let checks = 0; const ok = (cond, msg) => { assert.ok(cond, msg); checks++; console.log("  ✓", msg); };

/* Injected before the page's scripts. */
function stubs() {
  const X = window.__px = { calls: [], drive: new Map(), n: 0, failNext: null, dict: null, sampleCalls: 0, dictDeny: false, gmailLabelled: ["th1", "th2"] };
  const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const T = new Date(); const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = ymd(T); const tomorrow = ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + 1));
  X.today = today;
  const mcp = {
    async listTools() { return { servers: [] }; },
    async callTool(server, tool, input) {
      X.calls.push({ server, tool, input: JSON.parse(JSON.stringify(input || {})) });
      if (X.failNext) { const e = X.failNext; X.failNext = null; throw e; }
      await new Promise(r => setTimeout(r, 10));
      const wrap = payload => ({ content: [{ type: "text", text: JSON.stringify(payload) }], payload });
      if (server === "Google Drive") {
        if (tool === "search_files") {
          if (/vnd.google-apps.folder/.test(input.query)) return wrap({});
          const live = [...X.drive.values()].filter(f => !f.trashed && f.title.includes("trellis-sync-"));
          return wrap(live.length ? { files: live.map(f => ({ id: f.id, title: f.title, modifiedTime: f.mod, parentId: f.parentId || "root" })) } : {});
        }
        if (tool === "create_file") {
          if (input.contentMimeType === "application/vnd.google-apps.folder") return wrap({ id: "folder-sync-0001", title: input.title });
          const id = "drv" + String(++X.n).padStart(6, "0"); X.drive.set(id, { id, title: input.title, text: input.textContent, mod: new Date(Date.now() + X.n).toISOString(), parentId: input.parentId });
          return wrap({ id, title: input.title });
        }
        if (tool === "download_file_content") { const f = X.drive.get(input.fileId); if (!f) throw { code: "tool_error", message: "not found" }; return wrap({ content: b64(f.text), mimeType: "application/json" }); }
        if (tool === "trash_file") { const f = X.drive.get(input.fileId); if (f) f.trashed = true; return wrap({ id: input.fileId }); }
      }
      if (server === "Gmail") {
        if (tool === "list_labels") return wrap({ labels: [{ labelId: "INBOX", name: "INBOX", labelType: "SYSTEM" }, { labelId: "Label_7", name: "Trellis", labelType: "USER" }, { labelId: "Label_8", name: "Receipts", labelType: "USER" }] });
        if (tool === "search_threads") {
          if (!/label:trellis/.test(input.query)) throw { code: "tool_error", message: "bad query " + input.query };
          const th = X.gmailLabelled.map((id, i) => ({ id, viewUrl: `https://mail.google.com/mail/u/0/#all/${id}`, messages: [{ id: "m" + id, subject: i ? "Invoice 42" : "Lunch on Friday?", snippet: "snip", sender: "Ana <ana@example.com>", date: "Sun, 15 Nov 2026 09:00", labelIds: ["Label_7"] }] }));
          return wrap(th.length ? { threads: th } : {});
        }
        if (tool === "get_thread") return wrap({ id: input.threadId, messages: [{ id: "m" + input.threadId, subject: "x", plaintextBody: "Hi,\nCan we meet **Friday**? " + "long ".repeat(400), sender: "Ana", date: "d" }] });
        if (tool === "unlabel_thread") { X.gmailLabelled = X.gmailLabelled.filter(x => x !== input.threadId); return wrap({ id: input.threadId }); }
      }
      if (server === "Google Calendar" && tool === "list_events") {
        return wrap({ events: [
          { id: "e1", summary: "Team standup", start: { dateTime: `${today}T09:30:00`, timeZone: "Europe/Berlin" }, end: { dateTime: `${today}T10:00:00` }, htmlLink: "https://calendar.google.com/e1", status: "confirmed", eventType: "default" },
          { id: "e2", summary: "Offsite", start: { date: today }, end: { date: ymd(new Date(T.getFullYear(), T.getMonth(), T.getDate() + 2)) }, htmlLink: "https://calendar.google.com/e2", status: "confirmed" },
          { id: "e3", summary: "Reminder: Pay rent", start: { dateTime: `${today}T08:00:00` }, end: { dateTime: `${today}T08:15:00` }, status: "confirmed" },
          { id: "e4", summary: "Cancelled thing", start: { dateTime: `${today}T11:00:00` }, end: { dateTime: `${today}T12:00:00` }, status: "cancelled" },
          { id: "e5", summary: "UTC call", start: { dateTime: new Date(T.getFullYear(), T.getMonth(), T.getDate(), 14, 0).toISOString() }, end: { dateTime: new Date(T.getFullYear(), T.getMonth(), T.getDate(), 15, 0).toISOString() }, htmlLink: "https://calendar.google.com/e5", status: "confirmed" },
        ] });
      }
      throw { code: "not_in_manifest", server };
    },
  };
  const subs = { p: [], f: [], s: [] }; let state = "idle";
  const setState = (st, reason) => { state = st; subs.s.forEach(h => h(reason ? { state: st, reason } : { state: st })); };
  const dictation = {
    start() { X.dictStarts = (X.dictStarts || 0) + 1; if (X.dictDeny) { setState("idle", "not_granted"); return Promise.reject({ code: "not_granted", message: "no" }); } setState("starting"); setState("listening"); return Promise.resolve(); },
    stop() { if (state !== "idle") { setState("finishing"); setState("idle", "stopped"); } return Promise.resolve(); },
    active: () => state !== "idle",
    onPartial(h) { subs.p.push(h); return () => {}; }, onFinal(h) { subs.f.push(h); return () => {}; }, onState(h) { subs.s.push(h); return () => {}; },
  };
  X.dict = { partial: t => subs.p.forEach(h => h({ text: t })), final: t => subs.f.forEach(h => h({ text: t })) };
  const sample = { async json(prompt, o) { X.sampleCalls++; X.lastSampleOpts = o; await new Promise(r => setTimeout(r, 20)); if (o && o.signal && o.signal.aborted) throw { code: "cancelled" }; return { contexts: ["phone", "nonexistent"], tags: ["urgent"], estimateMinutes: 25 }; } };
  window.claude = { use: name => Promise.resolve(name === "mcp" ? mcp : name === "dictation" ? dictation : name === "sample" ? sample : null) };
}

(async () => {
  const I18n = require("../js/i18n/i18n.js");
  { // locales/en.json = the embedded English catalogue, in its order, plus the lazy screens' strings (locales/lazy.json)
    const enj = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../locales/en.json"), "utf8"));
    const lazy = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../locales/lazy.json"), "utf8")).keys;
    const isLazy = k => lazy.some(x => (x.endsWith("*") ? k.startsWith(x.slice(0, -1)) : k === x));
    const core = Object.fromEntries(Object.entries(enj).filter(([k]) => !(isLazy(k) && !(k in I18n.EN))));
    ok(JSON.stringify(core) === JSON.stringify(I18n.EN), "locales/en.json matches the embedded English catalogue (apart from lazy screens' strings)");
    let src = ""; const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(x => { const f = path.join(d, x.name); if (x.isDirectory()) walk(f); else if (f.endsWith(".js")) src += fs.readFileSync(f, "utf8"); });
    walk(path.resolve(__dirname, "../js")); walk(path.resolve(__dirname, "../lib"));
    const noInline = Object.keys(enj).filter(k => !(k in I18n.EN)).filter(k => !src.includes(enj[k]) && !src.includes(JSON.stringify(enj[k]).slice(1, -1)));
    ok(noInline.length === 0, "lazy screens' strings carry their English inline in the code: " + noInline.slice(0, 5).join(", "));
  }
  ok(I18n.t("sync.devices", { count: 1 }) === "1 device" && I18n.t("sync.devices", { count: 4 }) === "4 devices" && I18n.t("toast.completed", { title: "A" }) === "Completed “A”", "i18n interpolation and plurals");

  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/ERR_|Failed to load|net::/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(stubs);
  await p.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready && CAP.sample); await skipFixedE2E(p);
  const ev = (fn, arg) => p.evaluate(fn, arg);
  const settle = (ms = 250) => p.waitForTimeout(ms);
  ok(await ev(() => S.mode === "local" && TrellisStorage.current.kind === "local"), "storage seam: artifact without db uses LocalStorageStorage");
  const devId = await ev(() => TrellisStorage.deviceId());
  ok(/^d/.test(devId) && await ev(() => !("deviceId" in S.settings)), "deviceId lives in device meta, not synced settings");

  /* ---------- markdown notes ---------- */
  await ev(() => { location.hash = "inbox"; }); await settle();
  const ids = await ev(() => { const o = quickAdd("Other task", { status: "next" }, { silent: true }); const t = quickAdd("Markdown task", { status: "inbox" }, { silent: true }); t.notes = `**Bold** and *em* and \`code\`\n\n- [x] packed\n- [ ] tickets\n\nSee [[task:${o.id}|Other]] and [[project:nope|Gone]] <img src=x onerror="window.__xss=1">\n\nhttps://example.com`; saveTask(t); return { o: o.id, t: t.id }; });
  await ev(id => openDrawer(id), ids.t); await settle();
  ok(await p.locator("#d-notes-preview strong").count() >= 1, `notes preview renders markdown (${await ev(() => mdLibs() ? "marked + DOMPurify" : "built-in fallback")})`);
  ok(await p.locator('#d-notes-preview input[type=checkbox][disabled]').count() === 2, "description checkboxes are display-only");
  ok(await p.locator(`#d-notes-preview a.md-link[data-act="open"][data-id="${ids.o}"]`).count() === 1, "[[task:id|label]] renders as an in-app link");
  ok(await p.locator("#d-notes-preview .md-link.gone").count() === 1, "missing [[project:…]] link is struck through");
  ok(!(await ev(() => window.__xss)) && await p.locator("#d-notes-preview img[onerror]").count() === 0, "raw HTML is sanitised");
  ok(await ev(() => /<strong>b<\/strong>/.test(mdFallback("**b** [x](javascript:alert(1))")) && !/href="javascript/.test(mdFallback("[x](javascript:alert(1))"))), "fallback renderer: bold, and no javascript: links");
  await p.click('[data-act="d-notes-mode"][data-v="edit"]'); await settle(100);
  ok(await p.locator("#d-notes").count() === 1, "Edit toggle shows the notes textarea");
  await p.click('#d-notes-preview, [data-act="d-notes-mode"][data-v="preview"]'); await settle(100);
  ok(await p.locator("#d-notes-preview").count() === 1, "Preview toggle renders again");
  await p.click(`#d-notes-preview a.md-link[data-id="${ids.o}"]`); await settle(150);
  ok(await ev(() => S.tasks[S.openId].title) === "Other task", "clicking an in-app link opens that task");

  /* ---------- dictation (drawer notes) ---------- */
  ok(await p.locator('#drawer .dict-btn[data-v="notes"]').count() === 1, "mic button in drawer notes");
  await p.click('#drawer .dict-btn[data-v="notes"]'); await settle(80);
  await ev(() => { __px.dict.partial("hello wor"); }); await settle(50);
  ok((await p.locator(".dict-live").textContent()) === "hello wor", "onPartial shows live text");
  await ev(() => { __px.dict.final("Hello world."); __px.dict.final(" Second sentence."); }); await settle(50);
  ok(await ev(() => S.tasks[S.openId].notes) === "Hello world. Second sentence.", "onFinal appends to the notes");
  await p.click('#drawer .dict-btn[data-v="notes"]'); await settle(80);
  ok(await p.locator('#drawer .dict-btn.on').count() === 0, "clicking again stops dictation");
  await p.keyboard.press("Escape"); await settle(100);

  /* ---------- dictation (quick add) + smart parse ---------- */
  ok(await p.locator('#qaForm .dict-btn[data-v="qa"]').count() === 1, "mic button in quick add");
  await p.click('#qaForm .dict-btn'); await settle(50);
  ok(await ev(() => __px.dictStarts) === 2, "start() called straight from the click");
  await ev(() => __px.dict.final(" Buy stamps tomorrow")); await settle(50);
  ok(await p.inputValue("#qa") === "Buy stamps tomorrow", "dictated text lands in quick add (leading space trimmed)");
  ok((await p.locator("#qaPreview").textContent()).length > 0, "quick-add preview parses the dictated text");
  await ev(() => { S.settings.dictSmart = true; }); await p.click('#qaForm .dict-btn'); await settle(150);
  ok(await ev(() => Object.values(S.tasks).some(t => t.title === "Buy stamps" && t.due)), "smart parse adds the task with the parsed date when dictation stops");
  await ev(() => { S.settings.dictSmart = false; __px.dictDeny = true; }); await p.click('#qaForm .dict-btn'); await settle(150);
  ok(await p.locator(".dict-btn").count() === 0, "not_granted hides the mic and doesn't re-ask");

  /* ---------- AI copilot ---------- */
  await ev(() => { ensureContext("phone"); ensureTag("urgent"); });
  const routeBeforeSettings = await ev(() => S.route);
  await p.click('[data-act="settings"]'); await settle(200);
  await p.click('.st-cats [data-route="settings/ai"]'); await settle(150);
  await p.check('[data-act-change="px-ai-suggest"]'); await settle(100);
  ok(await ev(() => S.settings.aiSuggest === true), "Settings → AI → Suggest while typing");
  await ev(r => go(r), routeBeforeSettings); await settle(150);
  await p.fill("#qa", "Call the"); await p.type("#qa", " plumber about the leak"); await settle(600);
  ok(await ev(() => __px.sampleCalls) === 0, "no call before the 1.2 s pause");
  await settle(1100);
  ok(await ev(() => __px.sampleCalls) === 1 && await ev(() => __px.lastSampleOpts.modelTier) === "quick", "sample.json (quick tier) after the pause");
  ok(await p.locator("#qaSuggest .px-sugg").count() === 3, "chips limited to existing contexts/tags plus an estimate");
  await p.click('#qaSuggest .px-sugg[data-v="@phone"]'); await settle(100);
  ok((await p.inputValue("#qa")).endsWith("@phone "), "chip appends the token in the current syntax");
  ok(await ev(() => !Object.values(S.tasks).some(t => /plumber/.test(t.title))), "nothing applied automatically");
  await p.type("#qa", "x"); await settle(300); await p.fill("#qa", ""); await p.dispatchEvent("#qa", "input"); await settle(1400);
  ok(await ev(() => __px.sampleCalls) === 1, "new input cancels the pending suggestion");

  /* ---------- density ---------- */
  await p.keyboard.press("Control+Shift+C"); await settle(100);
  ok(await ev(() => document.body.classList.contains("dens-compact") && S.settings.density === "compact"), "Ctrl+Shift+C → compact");
  await p.keyboard.press("Control+Shift+C"); await settle(100);
  ok(await ev(() => document.body.classList.contains("dens-condensed") && S.settings.density === "condensed"), "→ condensed (one line per task)");
  await p.keyboard.press("Control+Shift+C"); await settle(100);
  ok(await ev(() => document.body.classList.contains("dens-spacious")), "→ spacious");
  await p.keyboard.press("Control+Shift+C"); await settle(100);
  ok(await ev(() => !document.body.classList.contains("dens-spacious") && !document.body.classList.contains("dens-compact")), "→ comfortable");

  /* ---------- DGT import ---------- */
  await p.click('[data-act="settings"]'); await settle(200);
  await p.click('.st-cats [data-route="settings/data"]'); await settle(150);
  const dgt = JSON.stringify({ FOLDER: [{ id: 1, title: "Work" }], CONTEXT: [{ id: 5, title: "Phone" }], TASK: [{ id: 10, type: 1, title: "DGT project", folder: 1 }, { id: 11, type: 0, title: "DGT child", parent: 10, context: "5", duedate: "2026-12-01" }, { id: 12, type: 2, title: "DGT list" }, { id: 13, type: 3, title: "Item A", parent: 12 }] });
  await p.setInputFiles('input[data-do="imp-dgt"]', { name: "dgt.json", mimeType: "application/json", buffer: Buffer.from(dgt) }); await settle(250);
  ok(/Import from DGT GTD/.test(await p.locator("#modalWrap").textContent()), "DGT preview shown");
  await p.click('[data-do="imp-apply"]'); await settle(250);
  ok(await ev(() => { const c = Object.values(S.tasks).find(t => t.title === "DGT child"); const l = Object.values(S.tasks).find(t => t.title === "DGT list"); return c && S.projects[c.projectId].name === "DGT project" && c.contexts.includes("phone") && l.steps.length === 1 && S.settings.areas.some(a => a.name === "Work"); }), "DGT import created project, area, context and checklist");
  await p.keyboard.press("Escape"); await settle(100);

  /* ---------- sync: two fake devices over MemoryTransport ---------- */
  await ev(() => {
    window.__mem = TrellisSync.MemoryTransport();
    const B = { tasks: { tb1: { id: "tb1", v: 2, title: "From phone B", status: "next", contexts: [], tags: [], steps: [], reminders: [], links: [], relations: [], createdAt: 1, updatedAt: Date.now() - 120000, deletedAt: null } }, projects: {}, settings: { contexts: ["home", "garden"] } }; // last edited 2 min ago: outside the 30 s delete-vs-live window when B purges it below
    window.__devB = { state: B, meta: { deviceId: "phoneB", deviceName: "Phone B" } };
    registerSyncProvider({ id: "mem-test", label: "Memory (test)", kind: "files", available: () => true, sync: (local, c) => TrellisSync.runFileSync({ transport: __mem, local, deviceId: local.deviceId, since: c.since, now: c.now }) });
  });
  const runB = () => ev(async () => { const d = __devB; const bb = TrellisSync.buildSnapshotFrom(d.state, d.meta, Date.now()); d.meta = bb.meta; const r = await TrellisSync.runFileSync({ transport: __mem, local: bb.snapshot, deviceId: "phoneB", now: Date.now() }); const pl = TrellisSync.planApply(d.state, r.merged); pl.putTasks.forEach(t => { d.state.tasks[t.id] = t; }); pl.delTasks.forEach(([id]) => { delete d.state.tasks[id]; }); Object.assign(d.state.settings, pl.settings); d.meta = TrellisSync.trackAfterApply(d.meta, r.merged); return Object.keys(d.state.tasks).length; });
  await runB();
  await p.click('[data-act="settings"]'); await settle(200);
  await p.click('.st-cats [data-route="settings/sync"]'); await settle(150);
  const provOpts = await p.$$eval('[data-act-change="px-sync-provider"] option', os => os.map(o => o.value));
  ok(["", "gdrive", "webdav", "folder", "mem-test"].every(v => provOpts.includes(v)), "Sync dropdown lists registered providers dynamically");
  ok(await p.locator('[data-act-change="px-sync-provider"] option[value="webdav"][disabled]').count() === 1, "WebDAV marked apps-only in the artifact");
  await p.selectOption('[data-act-change="px-sync-provider"]', "mem-test"); await settle(150);
  await p.fill('[data-act-change="px-sync-devname"]', "Work laptop"); await p.press('[data-act-change="px-sync-devname"]', "Tab"); await settle(100);
  await p.click('[data-act="px-sync-now"]'); await settle(400);
  ok(await ev(() => !!S.tasks.tb1 && S.settings.contexts.includes("garden")), "device A pulled device B's task and settings");
  ok(/Phone B/.test(await p.locator('[data-sec="sync"]').textContent()), "per-device list shows the other device");
  const nB = await runB();
  ok(nB === Object.keys(await ev(() => S.tasks)).length, "device B received every task from device A");
  ok(await ev(() => JSON.parse([...__mem.files.values()].find(f => f.name.startsWith("trellis-sync-d") && !f.trashed).text).deviceName) === "Work laptop", "own file carries the device name");
  // a purge on B propagates to A
  await ev(() => { delete __devB.state.tasks.tb1; __devB.meta.tombstones = { tb1: Date.now() }; }); await runB();
  await p.click('[data-act="px-sync-now"]'); await settle(400);
  ok(await ev(() => !S.tasks.tb1), "purge on device B removed the task on A");

  /* ---------- sync: Google Drive connector stub ---------- */
  await ev(() => { __px.drive.set("drvC", { id: "drvC", title: "trellis-sync-tabletC.json", text: JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "tabletC", deviceName: "Tablet C", savedAt: Date.now() - 5000, tasks: { tc1: { id: "tc1", v: 2, title: "From tablet C", status: "inbox", contexts: [], tags: [], steps: [], reminders: [], links: [], relations: [], createdAt: 1, updatedAt: Date.now() - 5000, deletedAt: null } }, projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }), mod: new Date().toISOString() }); });
  await p.selectOption('[data-act-change="px-sync-provider"]', "gdrive"); await settle(150);
  await p.click('[data-act="px-sync-now"]'); await settle(500);
  ok(await ev(() => !!S.tasks.tc1), "Drive sync pulled the tablet's task");
  const created = await ev(id => __px.calls.filter(c => c.tool === "create_file" && c.input.title === `trellis-sync-${id}.json`), devId);
  ok(created.length === 1 && created[0].input.disableConversionToGoogleType === true && created[0].input.parentId === "folder-sync-0001", "own snapshot created as JSON in the Trellis Sync folder");
  await p.click('[data-act="px-sync-now"]'); await settle(500);
  ok(await ev(id => __px.calls.filter(c => c.tool === "trash_file").length === 1 && [...__px.drive.values()].filter(f => !f.trashed && f.title === `trellis-sync-${id}.json`).length === 1, devId), "second sync creates a new file, then trashes the previous one");
  ok(/Tablet C/.test(await p.locator('[data-sec="sync"]').textContent()) && /Last synced/.test(await p.locator('[data-sec="sync"]').textContent()), "device list and last-synced time shown");
  await ev(() => { __px.failNext = { code: "needs_reauth", server: "Google Drive", message: "x" }; });
  await p.click('[data-act="px-sync-now"]'); await settle(300);
  ok(/Reconnect Google Drive in claude.ai Settings/.test(await p.locator('[data-sec="sync"] .px-msg:not(.e2e-note)').textContent()), "needs_reauth error-code UX");
  await ev(() => { __px.failNext = { code: "not_in_manifest", server: "Google Drive", message: "x" }; });
  await p.click('[data-act="px-sync-now"]'); await settle(300);
  ok(/isn't allowed to use Google Drive/.test(await p.locator('[data-sec="sync"] .px-msg:not(.e2e-note)').textContent()), "not_in_manifest error-code UX");
  ok(await ev(() => PX.syncConsent === true), "auto-sync consent established only by a manual sync");

  /* ---------- email capture ---------- */
  await p.click('.st-cats [data-route="settings/integrations"]'); await settle(150);
  await p.click('[data-act="px-email-labels"]'); await settle(200);
  const labels = await p.$$eval('[data-act-change="px-email-label"] option', os => os.map(o => o.textContent));
  ok(labels.includes("Trellis") && !labels.includes("INBOX"), "only user labels offered");
  await p.selectOption('[data-act-change="px-email-label"]', "Label_7"); await settle(150);
  ok(await p.locator('[data-act-change="px-email-remove"]').isChecked() === false, "remove-label option off by default");
  await p.click('[data-act="px-email-import"]'); await settle(500);
  const mails = await ev(() => Object.values(S.tasks).filter(t => t.ext && t.ext.system === "gmail"));
  ok(mails.length === 2 && mails.every(t => t.status === "inbox" && t.links[0].url.startsWith("https://mail.google.com")), "labelled emails became inbox tasks with a Gmail link");
  ok(mails[0].notes.includes("From: Ana") && mails[0].notes.length < 1700, "notes hold sender, date and the first 1500 characters");
  ok(await ev(() => __px.calls.filter(c => c.tool === "unlabel_thread").length) === 0, "label kept when the option is off");
  await p.check('[data-act-change="px-email-remove"]'); await settle(100);
  await p.click('[data-act="px-email-import"]'); await settle(400);
  ok(await ev(() => Object.values(S.tasks).filter(t => t.ext && t.ext.system === "gmail").length) === 2, "already-imported threads skipped");
  await ev(() => { __px.gmailLabelled.push("th3"); }); await p.click('[data-act="px-email-import"]'); await settle(400);
  ok(await ev(() => __px.calls.filter(c => c.tool === "unlabel_thread" && c.input.labelIds[0] === "Label_7").length) === 1, "label removed from newly imported thread when opted in");
  await p.keyboard.press("Escape"); await settle(100);

  /* ---------- Google Calendar overlay ---------- */
  await ev(() => { location.hash = "calendar"; S.ui.calMode = "month"; }); await settle(300);
  ok(await ev(() => __px.calls.filter(c => c.tool === "list_events").length) === 0, "nothing fetched on load");
  await p.click('[data-act="px-gcal-toggle"]'); await settle(150);
  await p.click('[data-act="px-gcal-refresh"]'); await settle(400);
  const le = await ev(() => __px.calls.find(c => c.tool === "list_events").input);
  ok(/^\d{4}-\d\d-\d\dT00:00:00$/.test(le.startTime) && le.pageSize <= 250 && le.orderBy === "startTime", "list_events with local startTime (no Z), pageSize ≤ 250");
  ok(await p.locator(".tc-cell .gc-chip").count() >= 3, "month view shows events as read-only chips");
  ok(await ev(() => !PX.gcal.events.some(e => /Reminder:|Cancelled/.test(e.title))), "Trellis reminder events and cancelled events skipped");
  ok(await ev(() => PX.gcal.events.find(e => e.id === "e5").start.endsWith("T14:00")), "UTC dateTime converted to local wall clock");
  ok(await p.locator(".gc-when").count() === 1, "fetched-at time shown");
  await ev(() => { S.ui.calMode = "week"; scheduleRender(); }); await settle(300);
  ok(await p.locator(".gc-block").count() >= 2 && await p.locator(".tc-ad .gc-chip").count() >= 1, "week view: timed blocks and all-day chips");
  ok(await p.locator('.gc-block[href="https://calendar.google.com/e1"][target="_blank"]').count() >= 1, "events link to Google Calendar");
  await ev(() => { S.ui.calMode = "schedule"; scheduleRender(); }); await settle(300);
  ok(await p.locator(".gc-row").count() >= 2, "schedule view lists events");

  /* ---------- 400px dark ---------- */
  await p.setViewportSize({ width: 400, height: 860 }); await p.emulateMedia({ colorScheme: "dark" });
  await ev(() => { S.ui.calMode = "month"; scheduleRender(); }); await settle(300);
  ok(await ev(() => document.documentElement.scrollWidth <= 400), "calendar overlay fits 400px");
  await p.screenshot({ path: path.resolve(__dirname, "parity-calendar-400-dark.png") });
  let fits = true;
  for (const c of ["sync", "appearance", "ai", "integrations", "calendar"]) { await ev(c => go("settings/" + c), c); await settle(150); fits = fits && await ev(() => document.documentElement.scrollWidth <= 400 && document.getElementById("viewBody").scrollWidth <= 400); }
  ok(fits, "settings sections fit 400px");
  await ev(() => go("settings/sync")); await settle(150);
  await p.screenshot({ path: path.resolve(__dirname, "parity-settings-400-dark.png") });

  ok(errs.length === 0, "no page errors " + JSON.stringify(errs));

  /* ---------- storage seam: native/PWA → IndexedDB ---------- */
  const p2 = await (await b.newContext()).newPage(); const errs2 = [];
  p2.on("pageerror", e => errs2.push(e.message));
  await p2.addInitScript(() => { window.TRELLIS_PLATFORM = "pwa"; });
  await p2.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p2.waitForFunction(() => typeof S !== "undefined" && S.ready);
  ok(await p2.evaluate(() => S.mode === "device" && TrellisStorage.current.kind === "indexeddb" && /Saved on this device/.test(document.querySelector("#sync").textContent)), "TRELLIS_PLATFORM selects IndexedDbStorage");
  await p2.evaluate(async () => { quickAdd("Persisted in IDB", { status: "next" }, { silent: true }); const t = quickAdd("Purge me", {}, { silent: true }); purgeTask(t.id); S.settings.dailyGoal = 9; saveSettings(); await TrellisStorage.current.flush(); });
  await p2.reload(); await p2.waitForFunction(() => typeof S !== "undefined" && S.ready);
  ok(await p2.evaluate(() => Object.values(S.tasks).some(t => t.title === "Persisted in IDB") && !Object.values(S.tasks).some(t => t.title === "Purge me") && S.settings.dailyGoal === 9), "IndexedDB keeps tasks/settings across reloads; purge deletes the record");
  ok(await p2.evaluate(() => Object.keys(TrellisStorage.meta.get("tombstones", {})).length === 1), "purge recorded as a sync tombstone in device meta");
  ok(errs2.length === 0, "no page errors in app mode " + JSON.stringify(errs2));

  /* ---------- storage seam: claude.ai db capability (fake) ---------- */
  const p3 = await (await b.newContext()).newPage(); const errs3 = [];
  p3.on("pageerror", e => errs3.push(e.message));
  await p3.addInitScript(() => {
    const docs = new Map(); const listeners = []; // [{prefix|path, cb, kind}]
    const notify = () => listeners.forEach(l => l.fire());
    const docRef = path => ({ path, set: async d => { docs.set(path, JSON.parse(JSON.stringify(d))); setTimeout(notify, 5); }, delete: async () => { docs.delete(path); setTimeout(notify, 5); },
      collection: name => colRef(path + "/" + name),
      onSnapshot: (cb) => { const l = { fire: () => cb({ exists: docs.has(path), data: () => docs.get(path) }) }; listeners.push(l); setTimeout(l.fire, 5); return () => {}; } });
    const colRef = path => ({ path, doc: id => docRef(path + "/" + id),
      onSnapshot: (cb) => { const l = { fire: () => cb({ docs: [...docs.keys()].filter(k => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")).map(k => ({ id: k.slice(path.length + 1), data: () => docs.get(k) })) }) }; listeners.push(l); setTimeout(l.fire, 5); return () => {}; } });
    window.__db = { docs, notify };
    const db = { doc: docRef };
    window.claude = { use: n => Promise.resolve(n === "db" ? db : n === "user" ? { id: async () => "u1" } : null) };
  });
  await p3.goto("file://" + path.resolve(__dirname, "../index.html"));
  await p3.waitForFunction(() => typeof S !== "undefined" && S.ready);
  ok(await p3.evaluate(() => S.mode === "db" && TrellisStorage.current.kind === "db"), "claude.ai db capability → ClaudeDbStorage");
  await p3.evaluate(() => quickAdd("Saved to account", { status: "next" }, { silent: true })); await p3.waitForTimeout(150);
  ok(await p3.evaluate(() => [...__db.docs.entries()].some(([k, v]) => k.startsWith("data/users/u1/ws/tasks/") && v.title === "Saved to account")), "task written to data/users/<uid>/ws/tasks");
  await p3.evaluate(() => { __db.docs.set("data/users/u1/ws/tasks/ext1", { v: 2, id: "ext1", title: "From another tab", status: "inbox", contexts: [], tags: [], steps: [], reminders: [], links: [], relations: [], createdAt: 1, updatedAt: 2, deletedAt: null }); __db.notify(); }); await p3.waitForTimeout(150);
  ok(await p3.evaluate(() => !!S.tasks.ext1), "live snapshots from the db update the page");
  ok(errs3.length === 0, "no page errors in db mode " + JSON.stringify(errs3));
  await b.close();
  console.log(`parity.smoke.js: ${checks} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
