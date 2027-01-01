/* The installed app's extras (js/platform/pwa-sw.js, js/platform/pwa-plus.js; CONTRACT.md "Installed app (PWA)"), ids PWA-xx.
 * Builds the PWA (scripts/build-web.js) into a temp folder (not dist/web-pwa, which test/platform.smoke.js rebuilds in a
 * parallel shard), serves it on http://localhost from a tiny static server, and checks with Playwright:
 *   PWA-01 the service worker registers, controls the page and has the installed-app handlers (PWASW)
 *   PWA-02 the manifest: POST share target with files, file handlers, launch handler, shortcuts, note taking, screenshots
 *          (real PNGs), edge side panel, handle_links, categories
 *   PWA-03 a POST to the share target (a real form submit with a file) opens a review dialog (CPL-02: nothing added yet);
 *          Add makes one Inbox task with the file attached; Discard drops it
 *   PWA-04 the launch queue consumer (PWAX.launch with FileSystemFileHandle-like objects): .md, .csv, .json (settings file)
 *          open the importers' previews and import nothing; a targetURL runs a shortcut / route
 *   PWA-05 reminder notifications: shown through the worker with Done / Snooze; the worker's action handler (called directly)
 *          (the Web Push handler's local branch, self.trellisLocalAction, called directly) queues Complete and the open window
 *          completes the task; Snooze adds a snooze reminder; the Quick add widget's action becomes an Inbox task; a queued action with no
 *          window open is applied on the next start
 *   PWA-06 periodic refresh and flush messages reach the open window and start a sync round (TrellisPlatform.runSync); the
 *          badge is kept for the worker
 *   PWA-07 Settings → About → Installed app lists the capabilities; Settings → Data shows the storage line
 *   PWA-08 Contact Picker (stubbed) fills Waiting on in the task drawer
 *   PWA-11 Float (Document Picture-in-Picture, stubbed): the timer and a task's notes in a floating window
 *   PWA-12 a floating sticky note (stubbed Picture-in-Picture; a small ordinary window without it)
 *   PWA-13 Quick Entry with Autofill: ?pwa=quick-entry fills the add dialog from its title and link, else from a copied link
 *   PWA-09 file:// pages: the PWA build and the plain page start without errors and without a worker; the plain page has no
 *          "pwaplus" group
 * Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); the checks that call into the service worker itself
 * (PWA-01's worker check, PWA-05's Done / Snooze / widget actions, PWA-06's periodic and flush) need Playwright's
 * Chromium-only service-worker API, so other engines print a "skip - <id>: needs Chromium" line for them.
 * Run: node app/test/pwa-plus.smoke.js (Playwright from the repository's node_modules or NODE_PATH). */
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { browserType, isChromium, grantClipboard, skipChromiumOnly } = require("./browser-lib.js");

const ROOT = path.join(__dirname, "..", "..");
let n = 0; const fails = [];
const ok = (id, cond, msg) => { if (cond) { n++; console.log(`  ok - ${id} ${msg}`); } else { fails.push(`${id} ${msg}`); console.log(`  FAIL - ${id} ${msg}`); } };
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".css": "text/css" };
/** A static server for the build folder (GET only; a POST the worker did not take gets 405, as on GitHub Pages). */
function staticServer(dir) {
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); res.end("method not allowed"); return; }
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
      const f = path.join(dir, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-cache" }); fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}
const waitReady = page => page.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof TrellisPlatform !== "undefined", null, { timeout: 20000 });
const loadGroup = page => page.evaluate(() => Lazy.load("pwaplus").then(() => typeof PWAX === "object"));

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-pwa-plus-"));
  const out = path.join(tmp, "pwa");
  await require(path.join(ROOT, "scripts", "build-web.js")).build("pwa", { out, quiet: true });
  const srv = await staticServer(out); const base = `http://localhost:${srv.address().port}/`;
  const browser = await browserType.launch();
  const errs = [];
  const watch = (page, tag) => { page.on("pageerror", e => errs.push(`${tag}: ${e.message}`)); page.on("console", m => { if (m.type() === "error" && !/ERR_|Failed to load|net::|fonts\.g|favicon|status of 40[45]/.test(m.text())) errs.push(`${tag}: ${m.text()}`); }); };
  try {
    const ctx = await browser.newContext({ serviceWorkers: "allow" });
    const page = await ctx.newPage(); watch(page, "pwa");
    await page.goto(base); await waitReady(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await waitReady(page);
    // the worker itself (sw.evaluate) only in Chromium: Playwright's BrowserContext.serviceWorkers is Chromium-only
    const sw = isChromium ? (ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker")) : null;

    /* PWA-01 */
    ok("PWA-01", await page.evaluate(() => !!navigator.serviceWorker.controller), "the service worker controls the page");
    if (isChromium) ok("PWA-01", await sw.evaluate(() => typeof PWASW === "object" && typeof self.trellisLocalAction === "function"), "the worker loaded js/platform/pwa-sw.js");
    else skipChromiumOnly("PWA-01", "Playwright service-worker API: the worker loaded js/platform/pwa-sw.js");
    ok("PWA-01", await loadGroup(page), "the Lazy group pwaplus loads (PWAX)");

    /* PWA-02 */
    const man = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
    const st = man.share_target || {};
    ok("PWA-02", st.method === "POST" && st.enctype === "multipart/form-data" && st.params.files && st.params.files[0].name === "files" && st.params.files[0].accept.includes("image/*") && st.params.text === "text", "share target: POST multipart with files");
    const acc = Object.values((man.file_handlers || [{}])[0].accept || {}).flat();
    ok("PWA-02", [".md", ".txt", ".ics", ".csv", ".json", ".taskpaper"].every(x => acc.includes(x)), "file handlers for .md .txt .ics .csv .json .taskpaper");
    ok("PWA-02", man.launch_handler && man.launch_handler.client_mode[0] === "navigate-existing", "launch handler navigate-existing");
    const urls = (man.shortcuts || []).map(s => s.url);
    ok("PWA-02", ["./?pwa=quick-add", "./?pwa=mind-sweep", "./#review", "./#calendar", "./?pwa=search", "./#inbox"].every(u => urls.includes(u)), "shortcuts: quick add, mind sweep, weekly review, calendar, search");
    ok("PWA-02", man.note_taking && man.note_taking.new_note_url === "./?pwa=new-page", "note_taking.new_note_url");
    ok("PWA-02", man.handle_links === "preferred" && man.edge_side_panel && man.edge_side_panel.preferred_width > 0 && man.categories.includes("productivity"), "handle_links, edge_side_panel, categories");
    const shots = await page.evaluate(async list => Promise.all(list.map(async s => { const b = new Uint8Array(await (await fetch(s.src)).arrayBuffer()); return String.fromCharCode(b[1], b[2], b[3]) + ":" + s.form_factor; })), man.screenshots || []);
    ok("PWA-02", shots.length === 2 && shots.every(s => s.startsWith("PNG")) && shots.some(s => s.endsWith("wide")) && shots.some(s => s.endsWith("narrow")), "screenshots are PNGs, wide and narrow: " + shots.join(" "));

    /* PWA-03: a real multipart form POST to the share target, as the system share sheet sends it */
    const before = await page.evaluate(() => Object.keys(S.tasks).length);
    await page.evaluate(() => {
      const f = document.createElement("form"); f.method = "POST"; f.enctype = "multipart/form-data"; f.action = "./?share-target=1";
      const add = (name, value) => { const i = document.createElement("input"); i.type = "hidden"; i.name = name; i.value = value; f.appendChild(i); };
      add("title", "Trip photos"); add("text", "Look at these\nfrom Saturday"); add("url", "https://example.com/album");
      const fi = document.createElement("input"); fi.type = "file"; fi.name = "files"; fi.multiple = true;
      const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])], "beach.png", { type: "image/png" })); dt.items.add(new File(["%PDF-1.4 x"], "ticket.pdf", { type: "application/pdf" })); dt.items.add(new File(["MZ"], "tool.exe", { type: "application/x-msdownload" }));
      fi.files = dt.files; f.appendChild(fi); document.body.appendChild(f); f.submit();
    });
    await page.waitForURL(u => !/share-target/.test(String(u)) || /shared=/.test(String(u)), { timeout: 15000 }).catch(() => {});
    await waitReady(page);
    // CPL-02: the share waits in a review dialog; nothing is added or uploaded until Add is pressed
    await page.waitForSelector('#modalWrap form[data-form="pwa-share"]', { timeout: 15000 }).catch(() => {});
    const rv = await page.evaluate(() => { const f = document.querySelector('#modalWrap form[data-form="pwa-share"]'); return f ? { t: f.elements.t.value, files: [...f.querySelectorAll(".pwa-share-files li")].map(li => li.textContent), n: Object.keys(S.tasks).length, shared: PWAX.shared.length } : null; });
    ok("PWA-03", rv && rv.t === "Trip photos" && rv.files.length === 2 && rv.n === before && rv.shared === 0, "CPL-02: the share opens a review dialog and adds nothing by itself: " + JSON.stringify(rv));
    await page.click('#modalWrap form[data-form="pwa-share"] button.primary');
    await page.waitForFunction(() => typeof PWAX === "object" && PWAX.shared.length > 0, null, { timeout: 15000 }).catch(() => {});
    const shared = await page.evaluate(() => { const s = PWAX.shared[0]; const t = s && S.tasks[s.id]; return t ? { title: t.title, notes: t.notes || "", status: t.status, att: (t.attachments || []).map(a => a.name + ":" + a.type), skipped: s.skipped, url: location.search } : null; });
    ok("PWA-03", shared && shared.status === "inbox" && shared.title === "Trip photos", "one Inbox task titled with the shared title: " + JSON.stringify(shared));
    ok("PWA-03", shared && /from Saturday/.test(shared.notes) && /example\.com\/album/.test(shared.notes), "the rest of the text and the link in its notes");
    ok("PWA-03", shared && shared.att.includes("beach.png:image/png") && shared.att.includes("ticket.pdf:application/pdf") && shared.att.length === 2, "the image and the PDF attached");
    ok("PWA-03", shared && shared.skipped === 1, "the program file left out");
    ok("PWA-03", shared && !shared.url, "the share parameters left the address bar");
    ok("PWA-03", (await page.evaluate(() => Object.keys(S.tasks).length)) === before + 1, "exactly one task added");
    const left = await page.evaluate(async () => { const db = await new Promise(r => { const q = indexedDB.open("trellis-pwa-v1"); q.onsuccess = () => r(q.result); }); const n = await new Promise(r => { const c = db.transaction("shares").objectStore("shares").count(); c.onsuccess = () => r(c.result); }); db.close(); return n; });
    ok("PWA-03", left === 0, "the kept share is dropped once used");
    const disc = await page.evaluate(async () => {
      const n0 = Object.keys(S.tasks).length; await PWASW.shares.put(window, "sX", { at: Date.now(), title: "Spam", text: "", url: "", files: [new File(["x"], "a.html", { type: "text/html" })], skipped: 0 });
      await PWAX.takeShare("sX"); const shown = !!document.querySelector('#modalWrap form[data-pwa-share="sX"]');
      document.querySelector('#modalWrap [data-act="pwa-share-x"]').click(); await new Promise(r => setTimeout(r, 300));
      return { shown, added: Object.keys(S.tasks).length - n0, kept: !!(await PWASW.shares.get(window, "sX")), open: !document.getElementById("modalWrap").hidden };
    });
    ok("PWA-03", disc.shown && disc.added === 0 && !disc.kept && !disc.open, "CPL-02: Discard drops the share and adds nothing: " + JSON.stringify(disc));

    /* PWA-04: the launch queue consumer with FileSystemFileHandle-like objects */
    await loadGroup(page);
    const launch = (name, text, type) => page.evaluate(async ([name, text, type]) => {
      closeModal(); const n0 = Object.keys(S.tasks).length;
      const file = new File([text], name, { type }); const handle = { kind: "file", name, getFile: async () => file };
      const r = await PWAX.launch({ files: [handle], targetURL: location.origin + "/?file-handler=1" });
      await new Promise(res => setTimeout(res, 600));
      const m = document.querySelector("#modalWrap:not([hidden]) .modal, #modalWrap .modal");
      return { r, modal: m ? m.textContent.replace(/\s+/g, " ").slice(0, 300) : "", added: Object.keys(S.tasks).length - n0 };
    }, [name, text, type]);
    const md = await launch("groceries.md", "# Groceries\n- [ ] Buy milk\n- [ ] Buy bread\n", "text/markdown");
    ok("PWA-04", md.r === "obsidian" && /Import from Obsidian/.test(md.modal) && /2/.test(md.modal) && md.added === 0, "a .md file shows the Obsidian import preview and imports nothing: " + JSON.stringify(md));
    const csv = await launch("tasks.csv", "Title,Due\nFile taxes,2026-12-20\nCall Ana,2026-12-21\n", "text/csv");
    ok("PWA-04", csv.r === "csv" && /File taxes|Column|Title/.test(csv.modal) && csv.added === 0, "a .csv file opens the CSV mapper: " + JSON.stringify(csv).slice(0, 200));
    const sett = await launch("trellis-settings.json", JSON.stringify({ format: "trellis-settings", version: 1, exportedAt: "2026-12-01T00:00:00Z", app: "2.0.0", settings: { weekStart: 1 }, device: {} }), "application/json");
    ok("PWA-04", sett.r === "settings" && sett.added === 0 && sett.modal.length > 0, "a settings file shows the settings preview: " + JSON.stringify(sett).slice(0, 200));
    const tp = await launch("plan.taskpaper", "Home:\n- Fix the tap @errands\n", "text/plain");
    ok("PWA-04", tp.r === "taskpaper" && /TaskPaper/.test(tp.modal) && tp.added === 0, "a .taskpaper file shows the TaskPaper preview");
    const nofile = await page.evaluate(async () => { closeModal(); return PWAX.launch({ files: [{ kind: "file", name: "x.exe", getFile: async () => new File(["MZ"], "x.exe") }] }); });
    ok("PWA-04", nofile === null, "an unknown file type opens nothing");
    const sc = await page.evaluate(async () => { closeModal(); go("inbox"); const a = await PWAX.launch({ files: [], targetURL: location.origin + "/?pwa=search" }); await new Promise(r => setTimeout(r, 100)); const b = await PWAX.launch({ files: [], targetURL: location.origin + "/#calendar" }); await new Promise(r => setTimeout(r, 100)); return { a, b, searching: document.querySelector(".top").classList.contains("searching"), route: S.route }; });
    ok("PWA-04", sc.a === "search" && sc.searching && sc.b === "route" && sc.route === "calendar", "launches into the open window run the search shortcut and the calendar route: " + JSON.stringify(sc));
    await page.evaluate(() => go("inbox"));

    /* PWA-05: notifications with Done / Snooze through the worker */
    const tid = await page.evaluate(() => createTask({ title: "Pay rent", status: "next" }).id);
    // headless Chromium refuses notification permission whatever is granted: stand in for it and record what the page asks for
    await page.evaluate(() => { Object.defineProperty(Notification, "permission", { configurable: true, get: () => "granted" }); window.__shown = []; ServiceWorkerRegistration.prototype.showNotification = function (title, o) { window.__shown.push({ title, o }); return Promise.resolve(); }; });
    await page.evaluate(id => sysNotify("Reminder", "Pay rent", id), tid);
    await page.waitForFunction(id => PWAX.notified.includes(id), tid, { timeout: 5000 }).catch(() => {});
    const shown = await page.evaluate(id => { const x = window.__shown.find(n => n.o.data && n.o.data.taskId === id); return x ? { actions: x.o.actions.map(a => a.action), local: x.o.data.local, body: x.o.body } : null; }, tid);
    ok("PWA-05", shown && shown.local && shown.actions.join() === "complete,snooze", "the reminder is shown by the worker with Done and Snooze: " + JSON.stringify(shown));
    if (isChromium) { // Playwright reaches into the service worker only in Chromium (BrowserContext.serviceWorkers)
      const res = await sw.evaluate(id => self.trellisLocalAction("complete", { local: true, taskId: id }), tid);
      await page.waitForFunction(id => S.tasks[id] && S.tasks[id].status === "done", tid, { timeout: 5000 }).catch(() => {});
      ok("PWA-05", res === "queued" && (await page.evaluate(id => S.tasks[id].status, tid)) === "done", "Done from the notification completes the task in the open window");
      const sid = await page.evaluate(() => createTask({ title: "Call the bank", status: "next" }).id);
      await sw.evaluate(id => self.trellisLocalAction("snooze", { local: true, taskId: id }), sid);
      await page.waitForFunction(id => (S.tasks[id].reminders || []).some(r => r.snooze), sid, { timeout: 5000 }).catch(() => {});
      ok("PWA-05", await page.evaluate(id => (S.tasks[id].reminders || []).some(r => r.snooze), sid), "Snooze 10 min adds a snooze reminder");
      ok("PWA-05", (await sw.evaluate(() => PWASW.localAction(self, "complete", { taskId: "x" }))) === false, "Web Push reminders (no data.local) are not queued: they call their sync server");
      const wq = await sw.evaluate(() => PWASW.widgetClick(self, "add", JSON.stringify({ text: "Buy stamps @errands" })));
      await page.waitForFunction(() => Object.values(S.tasks).some(t => /^Buy stamps/.test(t.title)), null, { timeout: 5000 }).catch(() => {});
      ok("PWA-05", wq === "queued" && (await page.evaluate(() => Object.values(S.tasks).some(t => /^Buy stamps/.test(t.title) && t.status === "inbox"))), "the Quick add widget's text becomes an Inbox task");
    } else skipChromiumOnly("PWA-05", "Playwright service-worker API: Done / Snooze / widget actions run in the worker");
    await page.evaluate(() => PWAX.saveWidgets(true)); await page.waitForTimeout(200);
    const wd = await page.evaluate(() => fetch("./widgets/today-data.json").then(r => r.json()));
    ok("PWA-05", wd && wd.title && Array.isArray(wd.items) && typeof wd.count === "number", "the Today widget's data is answered by the worker: " + JSON.stringify(wd).slice(0, 120));
    const qid = await page.evaluate(() => createTask({ title: "Water the plants", status: "next" }).id);
    await page.evaluate(id => PWASW.queue.add(window, { kind: "reminder", action: "complete", taskId: id, at: Date.now() }), qid); // queued while no window was open
    await page.waitForTimeout(900);
    await page.reload(); await waitReady(page);
    await page.waitForFunction(id => S.tasks[id] && S.tasks[id].status === "done", qid, { timeout: 8000 }).catch(() => {});
    ok("PWA-05", (await page.evaluate(id => S.tasks[id] && S.tasks[id].status, qid)) === "done", "an action queued with no window open is applied on the next start");

    /* PWA-06 */
    await loadGroup(page);
    await page.evaluate(() => { window.__syncWhy = []; const orig = TrellisPlatform.runSync; TrellisPlatform.runSync = why => { window.__syncWhy.push(why); return orig(why); }; });
    if (isChromium) { // Playwright reaches into the service worker only in Chromium (BrowserContext.serviceWorkers)
      const per = await sw.evaluate(() => PWASW.periodic(self));
      const fl = await sw.evaluate(() => PWASW.flush(self));
      await page.waitForFunction(() => PWAX.ran.includes("periodic") && PWAX.ran.includes("flush"), null, { timeout: 5000 }).catch(() => {});
      ok("PWA-06", per === "clients" && fl >= 1 && (await page.evaluate(() => PWAX.ran.includes("periodic") && PWAX.ran.includes("flush"))), "periodic refresh and flush reach the open window");
      const why = await page.evaluate(() => window.__syncWhy);
      ok("PWA-06", why.includes("periodic") && why.includes("online"), "round 11: periodic sync and the flush start a real sync round (TrellisPlatform is script scope, not window): " + JSON.stringify(why));
    } else skipChromiumOnly("PWA-06", "Playwright service-worker API: periodic refresh and flush from the worker");
    await page.evaluate(() => { VX.updateBadge(true); PWAX.saveBadge(true); }); await page.waitForTimeout(200);
    const badge = await page.evaluate(() => PWASW.kv.get(window, "badge"));
    ok("PWA-06", badge && typeof badge.n === "number", "the badge count is kept for the worker: " + JSON.stringify(badge));
    const ing = await page.evaluate(async () => { S.settings.vxIcs = (S.settings.vxIcs || []).concat([{ id: "feedT", name: "Team", url: "https://cal.example/team.ics" }]); saveSettings(); await PWASW.kv.put(window, "ics:feedT", { text: "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:e1\r\nSUMMARY:Standup\r\nDTSTART:20261202T090000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n", at: Date.now() + 1000 }); await VX.icsReady(); const n = await PWAX.ingest(); const feeds = await PWASW.kv.get(window, "feeds"); return { n, feeds }; });
    ok("PWA-06", ing.n === 1 && ing.feeds.some(f => f.id === "feedT"), "calendars the worker fetched are used, and the subscribed feeds are listed for it");
    const none = await page.evaluate(async () => { const was = TrellisStorage.atRest; TrellisStorage.atRest = () => ({}); try { saveSettings(); await PWAX.ingest(); await PWAX.saveFeeds(); return await PWASW.kv.get(window, "feeds"); } finally { TrellisStorage.atRest = was; } });
    ok("PWA-06", Array.isArray(none) && !none.length, "while this device's data is encrypted the worker gets no calendars to fetch");

    /* PWA-07 */
    await page.evaluate(() => go("settings/about"));
    await page.waitForSelector('[data-sec="pwa-installed"] .pwa-caps tr[data-cap]', { timeout: 8000 }).catch(() => {});
    const rows = await page.$$eval('[data-sec="pwa-installed"] .pwa-caps tr[data-cap]', l => l.map(r => r.dataset.cap));
    ok("PWA-07", ["installed", "share", "files", "shortcuts", "actions", "periodic", "bgsync", "persist", "wco", "badge", "folder", "contacts"].every(c => rows.includes(c)), "Settings → About → Installed app lists the capabilities: " + rows.join(","));
    await page.evaluate(() => go("settings/data"));
    await page.waitForSelector('#pwaStore', { timeout: 8000 }).catch(() => {});
    ok("PWA-07", /data/i.test(await page.$eval("#pwaStore", e => e.textContent).catch(() => "")), "Settings → Data shows the storage line");
    await page.evaluate(() => go("inbox"));
    await ctx.close();

    /* PWA-08: Contact Picker, stubbed (Android Chrome only) */
    const cctx = await browser.newContext({ serviceWorkers: "block" });
    await cctx.addInitScript(() => { window.ContactsManager = function ContactsManager() {}; Object.defineProperty(Navigator.prototype, "contacts", { configurable: true, get: () => ({ select: async () => [{ name: ["Ana Silva"], email: ["ana@example.com"] }], getProperties: async () => ["name", "email"] }) }); });
    const cp = await cctx.newPage(); watch(cp, "contacts");
    await cp.goto(base); await waitReady(cp); await loadGroup(cp);
    const wid = await cp.evaluate(() => { const t = createTask({ title: "Contract back from legal", status: "waiting" }); openDrawer(t.id); return t.id; });
    await cp.click('[data-dsec="organization"] .dsec-h').catch(() => {}); // the field sits in the drawer's Organization section
    await cp.waitForSelector(".pwa-contact", { timeout: 5000 }).catch(() => {});
    await cp.click(".pwa-contact").catch(() => {});
    await cp.waitForFunction(id => S.tasks[id].assignee === "Ana Silva", wid, { timeout: 5000 }).catch(() => {});
    ok("PWA-08", (await cp.evaluate(id => S.tasks[id].assignee, wid)) === "Ana Silva", "Pick from contacts fills Waiting on");
    await cctx.close();

    /* PWA-11: Float (Document Picture-in-Picture), stubbed with an inert document (the real one needs a user gesture) */
    const pctx = await browser.newContext({ serviceWorkers: "block" });
    await pctx.addInitScript(() => { const stub = { requestWindow: async () => ({ document: document.implementation.createHTMLDocument("pip"), addEventListener() {}, close() {} }) }; Object.defineProperty(window, "documentPictureInPicture", { configurable: true, get: () => stub }); });
    const pp = await pctx.newPage(); watch(pp, "pip");
    await pp.goto(base); await waitReady(pp); await loadGroup(pp);
    const nid = await pp.evaluate(() => { const t = createTask({ title: "Draft the talk", status: "next", notes: "Outline" }); return t.id; });
    const pip = await pp.evaluate(async id => {
      const w1 = await PWAX.floatTimer(); const d1 = w1.document; const time = d1.getElementById("pipTime").textContent; const was = POMO.running;
      d1.getElementById("pipGo").click(); const now = POMO.running; if (now) ACT["pomo-toggle"]();
      const w2 = await PWAX.floatNotes(id); const ta = w2.document.getElementById("pipNotes"); const first = ta.value;
      ta.value = "Outline\nIntro and three points"; ta.dispatchEvent(new Event("input")); await new Promise(r => setTimeout(r, 700));
      return { time, toggled: was !== now, first, saved: S.tasks[id].notes };
    }, nid);
    ok("PWA-11", /\d+:\d\d/.test(pip.time) && pip.toggled, "the floating timer shows the time and its button runs the timer: " + JSON.stringify(pip));
    ok("PWA-11", pip.first === "Outline" && pip.saved === "Outline\nIntro and three points", "floating notes save through the store");
    await pp.evaluate(id => { go("next"); openDrawer(id); }, nid); await pp.waitForTimeout(300);
    ok("PWA-11", await pp.evaluate(() => !!document.querySelector("#drawer .pwa-float, .pwa-float[data-act='pwa-float-notes']")), "a Float button on the drawer's notes");
    /* PWA-12: a floating sticky note (TickTick row 96): the Float button on a sticky, its window edits the sticky and follows it */
    const stid = await pp.evaluate(() => { const s = { id: newId(), title: "Groceries", body: "Milk", color: "#7CB7F5", order: 0 }; S.settings.stickies = [s]; saveSettings(); go("stickies"); return s.id; });
    await pp.waitForSelector(`.pl-sticky[data-sticky="${stid}"] .pwa-float[data-act="pwa-float-sticky"]`, { timeout: 5000 }).catch(() => {});
    ok("PWA-12", !!(await pp.$(`.pl-sticky[data-sticky="${stid}"] .pwa-float[data-act="pwa-float-sticky"]`)), "each sticky has a Float button");
    const fs1 = await pp.evaluate(async id => {
      const w = await PWAX.floatSticky(id); const d = w.document; const ti = d.getElementById("pipStTitle"), ta = d.getElementById("pipStBody"); const first = [ti.value, ta.value, d.body.style.background];
      ta.value = "Milk\nBread"; ta.dispatchEvent(new Event("input")); await new Promise(r => setTimeout(r, 700));
      const saved = S.settings.stickies[0].body; S.settings.stickies[0].title = "Shopping"; saveSettings();
      return { first, saved, followed: ti.value };
    }, stid);
    ok("PWA-12", fs1.first[0] === "Groceries" && fs1.first[1] === "Milk" && /rgb\(124, 183, 245\)|#7cb7f5/i.test(fs1.first[2]) && fs1.saved === "Milk\nBread" && fs1.followed === "Shopping", "the floating sticky shows it in its colour, saves edits and follows changes: " + JSON.stringify(fs1));
    await pctx.close();
    /* PWA-12b: no Document Picture-in-Picture: the sticky floats in a small ordinary window instead */
    const nctx = await browser.newContext({ serviceWorkers: "block" });
    const np = await nctx.newPage(); watch(np, "nopip");
    await np.goto(base); await waitReady(np); await loadGroup(np);
    const fb = await np.evaluate(async () => { const s = { id: newId(), title: "Call", body: "Ana", color: "#F5C443", order: 0 }; S.settings.stickies = [s]; saveSettings(); const w = await PWAX.floatSticky(s.id); const r = { opened: !!w, title: w && w.document.getElementById("pipStTitle").value }; if (w) w.close(); return r; });
    ok("PWA-12", fb.opened && fb.title === "Call", "without Picture-in-Picture the sticky opens in a small window: " + JSON.stringify(fb));
    /* PWA-13: Quick Entry with Autofill (Things #40): ?pwa=quick-entry with a title and link, then from a copied link */
    const qe = await np.evaluate(async () => { const a = await PWAX.params({ pwa: "quick-entry", title: "Read: Deep work", url: "https://example.com/deep" }); const m = document.querySelector('#modalWrap form[data-form="spv-bm"]'); const r = { a, title: m && m.title.value, url: m && m.url && m.url.value }; closeModal(); return r; });
    ok("PWA-13", qe.a === "quick-entry" && qe.title === "Read: Deep work" && qe.url === "https://example.com/deep", "the Quick entry shortcut opens the add dialog filled from the launch's title and link: " + JSON.stringify(qe));
    await grantClipboard(nctx, base.replace(/\/$/, "")); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
    const qc = await np.evaluate(async () => { await navigator.clipboard.writeText("https://example.com/copied"); const from = await PWAX.quickEntry({}); const m = document.querySelector('#modalWrap form[data-form="spv-bm"]'); const r = { from, title: m && m.title.value, url: m && m.url && m.url.value }; m.querySelector("button.primary, button[type=submit]").click(); await new Promise(z => setTimeout(z, 200)); r.task = Object.values(S.tasks).some(t => (t.links || []).some(l => l.url === "https://example.com/copied")); return r; });
    ok("PWA-13", qc.from === "clipboard" && qc.url === "https://example.com/copied" && qc.task, "with nothing passed it autofills the copied link, and Add makes the task with it: " + JSON.stringify(qc));
    await nctx.close();

    /* PWA-09: file:// pages */
    const fctx = await browser.newContext();
    const fp = await fctx.newPage(); watch(fp, "file-pwa");
    await fp.goto("file://" + path.join(out, "index.html")); await waitReady(fp);
    const f1 = await fp.evaluate(async () => { await Lazy.load("pwaplus"); return { sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller), launch: await PWAX.launch({ files: [] }), html: PWAX.sectionHTML().length > 0, persist: await PWAX.maybePersist(false) }; });
    ok("PWA-09", !f1.sw && f1.launch === null && f1.html && f1.persist !== "granted", "the PWA build on file:// starts without a worker and the extras do nothing: " + JSON.stringify(f1));
    const fp2 = await fctx.newPage(); watch(fp2, "file-plain");
    await fp2.goto("file://" + path.join(ROOT, "app", "index.html"));
    await fp2.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    ok("PWA-09", await fp2.evaluate(() => !Lazy.list().some(g => g.id === "pwaplus") && typeof PWAX === "undefined" && typeof TrellisPlatform === "undefined"), "the plain page (artifact, file://) has no installed-app code");
    await fctx.close();
    ok("PWA-10", errs.length === 0, "no page errors: " + errs.slice(0, 5).join(" | "));
  } finally {
    await browser.close(); srv.close(); fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`pwa-plus.smoke.js: ${n} checks passed, ${fails.length} failed`);
  if (fails.length) process.exit(1);
}
main().catch(e => { console.error(e); process.exit(1); });
