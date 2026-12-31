/* Round 10 clean-room follow-up hooks between the waves. Ids W13H-xx.
   Run: NODE_PATH=<repo>/node_modules node app/test/w13-hooks.smoke.js   (ONLY=W13H-02 runs one)
   Web pages are Playwright routes; every other http(s) request is aborted. Clock pinned to 2026-11-17T10:00.
     W13H-01 N1 editor links: a bare address added in the links section gets the page title as its label (only while the label
             still reads the address); "Title | address" and [Title](address) keep their title and ask nothing; lookup off asks nothing
     W13H-02 N8 links: drawer links, notes, project / Inbox links (safeUrl) refuse javascript:, vbscript:, file: and data:;
             attachments open from a blob: copy (viewable types) or download (HTML, SVG), never as a data: link
     W13H-03 A35 leftovers: the exact-date hover title and the Today / Upcoming / Forecast day subtitles follow the calendar
             system; Gregorian output is byte-identical to the plain toLocaleDateString / fmtDateCustom output
     W13H-05 A35: the editor's "Created" date, the weekly review's "Since" date and the completion month groups
     W13H-04 225 + wave 7: another device's file synced through Dropbox shows only the Dropbox line, not "on that device only" */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US", acceptDownloads: true });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const open = async () => {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); p.reqs = []; p.on("request", r => p.reqs.push(r.url()));
    p.dialogs = 0; p.on("dialog", d => { p.dialogs++; d.dismiss().catch(() => {}); });
    await p.route(/^https?:\/\//, r => { const u = r.request().url(); if (o.pages && o.pages(u, r)) return; return r.abort(); });
    await p.route("**/vendor/{marked,purify}.min.js", r => r.abort()); // a build (TRELLIS_APP_DIR) ships them in vendor/: blocked like the CDN
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    p.ev = (f, a) => p.evaluate(f, a); p.wait = (ms = 150) => p.waitForTimeout(ms); p.go = r => p.ev(r => go(r), r).then(() => p.wait(250));
    return p;
  };
  try { await fn({ ctx, ok, open }); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const p of ctx.pages()) if (p.errs && p.errs.length) { fails.push(id + ": page errors " + p.errs.join(" | ")); console.log("FAIL " + id + ": page errors " + p.errs.join(" | ")); } await ctx.close(); }
};
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

(async () => {
  browser = await chromium.launch();

  /* W13H-01 N1: the editor's links section */
  const site = { hits: [], delay: 0 };
  await T("W13H-01", async ({ ok, open }) => {
    const p = await open();
    const id = await p.ev(() => createTask({ title: "Read later", status: "next" }).id);
    await p.ev(i => openDrawer(i), id); await p.wait();
    const links = () => p.ev(i => S.tasks[i].links || [], id);
    const add = async v => { await p.fill("#d-linkurl", v); await p.press("#d-linkurl", "Enter"); await p.wait(100); };
    site.delay = 500; await add("https://page.example/a"); site.delay = 0;
    let l = (await links())[0];
    ok(l && l.url === "https://page.example/a" && l.title === "https://page.example/a" && l.id, "a bare address is added as a link (with an id) labelled with itself");
    // the first lookup asks once (owner decision): nothing is fetched before Yes
    await p.waitForSelector("#w13cAsk", { timeout: 3000 }); ok(site.hits.length === 0, "the one-time question comes first; no request yet");
    await p.click('#w13cAsk button[data-v="1"]');
    await p.waitForFunction(i => (S.tasks[i].links || [])[0].title === "Example Page", id, { timeout: 2000 });
    ok(await p.ev(i => S.tasks[i].title === "Read later", id), "within 2 s its label is the page title; the task title is untouched");
    await p.waitForFunction(() => /Example Page/.test(document.querySelector("#drawer .link-row").innerText), null, { timeout: 2000 });
    ok(true, "the drawer shows the new label");
    const h0 = site.hits.length;
    await add("My own label | https://page.example/b");
    await add("[Markdown label](https://page.example/c)");
    await p.wait(600);
    l = await links();
    ok(l[1].title === "My own label" && l[1].url === "https://page.example/b" && l[2].title === "Markdown label" && l[2].url === "https://page.example/c", "“Title | address” and [Title](address) keep the typed title");
    ok(site.hits.length === h0, "… and no page is asked for them");
    // the user renames the label before the (late) answer: it is kept
    site.delay = 800;
    await add("https://page.example/slow");
    await p.ev(i => { const t = S.tasks[i]; updateTask(i, { links: t.links.map(x => (x.url === "https://page.example/slow" ? Object.assign({}, x, { title: "Renamed" }) : x)) }); }, id);
    await p.wait(1400); site.delay = 0;
    ok(site.hits.some(u => u === "https://page.example/slow") && (await links()).find(x => x.url === "https://page.example/slow").title === "Renamed", "a label edited before the answer is never replaced");
    // lookup off: no request at all
    await p.ev(() => lpSet("lookupTitles", false));
    const h1 = site.hits.length;
    await add("https://page.example/off"); await p.wait(800);
    ok(site.hits.length === h1 && (await links()).find(x => x.url === "https://page.example/off").title === "https://page.example/off", "with “Fetch titles of linked pages” off nothing is asked and the label stays the address");
  }, { pages: (u, r) => {
    if (!u.startsWith("https://page.example/")) return false;
    site.hits.push(u);
    setTimeout(() => r.fulfill({ status: 200, headers: { "content-type": "text/html; charset=utf-8", "access-control-allow-origin": "*" }, body: "<html><head><title>Example Page</title></head><body></body></html>" }), site.delay);
    return true;
  } });

  /* W13H-02 N8 */
  await T("W13H-02", async ({ ctx, ok, open }) => {
    const p = await open();
    ok(await p.ev(() => W13D.safeHref("javascript:alert(1)") === null && W13D.safeHref(" JaVa\tScRiPt:alert(1)") === null && W13D.safeHref("vbscript:x") === null && W13D.safeHref("file:///etc/passwd") === null && W13D.safeHref("data:text/html,x") === null && W13D.safeHref("data:image/png;base64,x") === null && W13D.safeHref("data:image/png;base64,x", { preview: true }) !== null && W13D.safeHref("https://ok.example/") === "https://ok.example/"), "W13D.safeHref refuses script, file and data: links (raster data: images only in previews)");
    const bad = ["javascript:alert(1)", "vbscript:msgbox(1)", "file:///etc/passwd", "data:text/html,<script>alert(1)</script>", "data:image/png;base64," + PNG];
    const id = await p.ev(([bad, png]) => {
      const t = createTask({ title: "Links", status: "next" });
      updateTask(t.id, {
        links: bad.map((u, i) => ({ id: "l" + i, title: "bad" + i, url: u })).concat([{ id: "ok1", title: "good", url: "https://ok.example/x" }, { id: "ok2", title: "mail", url: "mailto:a@b.example" }, { id: "ok3", title: "bare", url: "example.org/y" }]),
        notes: "[n1](javascript:alert(1)) <a href=\"javascript:alert(2)\">n2</a> [n3](vbscript:x) <a href=\"data:text/html,<b>x</b>\">n4</a> <a href=\"file:///etc/passwd\">n5</a> [ok](https://ok.example/n) <a href=\"data:image/png;base64," + png + "\">n6</a>",
        attachments: [
          { id: "a1", name: "pic.png", type: "image/png", size: 68, data: "data:image/png;base64," + png },
          { id: "a2", name: "page.html", type: "text/html", size: 30, data: "data:text/html;base64," + btoa("<script>alert(3)</script>") },
          { id: "a3", name: "draw.svg", type: "image/svg+xml", size: 60, data: "data:image/svg+xml;base64," + btoa("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(4)'/>") },
        ],
      });
      return t.id;
    }, [bad, PNG]);
    await p.ev(i => { S.ui.notesMode = { [i]: "preview" }; openDrawer(i); }, id); await p.wait(300);
    const hrefs = await p.ev(() => [...document.querySelectorAll("#drawer .link-row a")].map(a => [a.textContent, a.getAttribute("href")]));
    ok(hrefs.filter(([t]) => /^bad/.test(t)).every(([, h]) => h === null), "drawer links: javascript:, vbscript:, file: and data: get no href " + JSON.stringify(hrefs));
    ok(JSON.stringify(hrefs.filter(([t]) => !/^bad/.test(t))) === JSON.stringify([["good", "https://ok.example/x"], ["mail", "mailto:a@b.example"], ["bare", "https://example.org/y"]]), "… web, mail and bare host links still work");
    await p.click('#drawer .link-row a:text("bad0")'); await p.wait(200);
    ok(p.dialogs === 0 && ctx.pages().length === 1, "clicking the javascript: link does nothing");
    const notes = await p.ev(() => [...document.querySelectorAll("#d-notes-preview a")].map(a => [a.textContent, a.getAttribute("href"), a.dataset.act || ""]));
    ok(notes.filter(([t]) => /^n[1-5]$/.test(t)).every(([, h]) => !h || h === "#") && !notes.some(([, h]) => /^(javascript|vbscript|file|data):/i.test(h || "")), "notes: no script, file or data: link is clickable " + JSON.stringify(notes));
    ok(notes.some(([t, h]) => t === "ok" && h === "https://ok.example/n"), "notes: web links still work");
    const n6 = notes.find(([t]) => t === "n6");
    ok(!n6 || (n6[1] === "#" && n6[2] === "att-open"), "notes: a data: image link opens through att-open, not as a data: href");
    ok(await p.ev(() => safeUrl("javascript:alert(1)") === "" && safeUrl("data:image/png;base64,x") === "" && safeUrl("file:///x") === "" && safeUrl("https://ok.example/") === "https://ok.example/"), "project, bookmark and Inbox links (safeUrl) go through W13D.safeHref");
    // attachments
    const att = await p.ev(() => [...document.querySelectorAll("#drawer .file a[data-act=att-open]")].map(a => [a.textContent, a.getAttribute("href")]));
    ok(att.length === 3 && att.every(([, h]) => !/^data:/i.test(h)), "attachment links never carry a data: href " + JSON.stringify(att.map(x => [x[0], (x[1] || "").slice(0, 12)])));
    const [pop] = await Promise.all([ctx.waitForEvent("page", { timeout: 5000 }), p.click('#drawer .file a:text("pic.png")')]);
    ok(pop.url().startsWith("blob:"), "an image attachment opens from a blob: copy (" + pop.url().slice(0, 12) + "…)");
    await pop.close();
    let popped = 0; const onPage = () => popped++; ctx.on("page", onPage);
    const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 5000 }), p.click('#drawer .file a:text("page.html")')]);
    ok(dl.suggestedFilename() === "page.html", "an HTML attachment is downloaded, not opened");
    const [dl2] = await Promise.all([p.waitForEvent("download", { timeout: 5000 }), p.click('#drawer .file a:text("draw.svg")')]);
    const body = require("fs").readFileSync(await dl2.path(), "utf8");
    ok(dl2.suggestedFilename() === "draw.svg" && /onload/.test(body), "an SVG attachment is downloaded with its bytes intact");
    await p.wait(200); ctx.off("page", onPage);
    ok(popped === 0 && p.dialogs === 0, "no page was opened and no script ran");
  });

  /* W13H-03 A35 */
  await T("W13H-03", async ({ ok, open }) => {
    const p = await open();
    await p.ev(() => { createTask({ title: "Due Saturday", status: "next", due: "2026-11-21" }); createTask({ title: "Due today", status: "next", due: "2026-11-17" }); });
    const snap = async () => {
      await p.go("upcoming");
      const up = await p.ev(() => [...document.querySelectorAll("#viewBody .group .n")].map(x => x.textContent).filter(x => /\D/.test(x)));
      await p.ev(() => { S.ui.fcDay = "2026-11-21"; }); await p.go("forecast");
      const fc = await p.ev(() => (document.querySelector("#viewBody .fc-h .muted") || {}).textContent);
      await p.go("today");
      const td = await p.ev(() => [...document.querySelectorAll("#viewBody .group .n")].map(x => x.textContent));
      const ex = await p.ev(() => ["2026-11-21", "2027-02-03T14:30", "2025-06-30"].map(fmtExact));
      return { up, fc, td, ex };
    };
    const plain = await p.ev(() => ({ n: parseYmd("2026-11-21").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }), fc: parseYmd("2026-11-21").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }), ex: parseYmd("2026-11-21").toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" }) }));
    const g0 = await snap();
    ok(g0.up.includes(plain.n) && g0.fc === plain.fc && g0.ex[0] === plain.ex, "Gregorian: the subtitles and the hover title are the plain browser format " + JSON.stringify([g0, plain]));
    await p.ev(() => { S.settings.calendarSystem = "persian"; saveSettings(); });
    const fa = await snap();
    ok(fa.up.some(x => /Aban|Azar/.test(x)) && !fa.up.includes(plain.n), "Upcoming day subtitles use the Persian calendar " + JSON.stringify(fa.up.slice(0, 3)));
    ok(/Aban/.test(fa.fc) && /30/.test(fa.fc), "the Forecast heading's subtitle uses it: " + fa.fc);
    ok(fa.td.some(x => /Aban/.test(x)), "so does the Today heading's date: " + JSON.stringify(fa.td));
    ok(/1405/.test(fa.ex[0]) && /14:30|2:30/.test(fa.ex[1]) && /1404/.test(fa.ex[2]), "the exact-date hover title too: " + JSON.stringify(fa.ex));
    ok(await p.ev(() => { S.settings.dateFormat = "dmy"; const a = fmtExact("2026-11-21"); S.settings.dateFormat = "iso"; const b = fmtExact("2026-11-21"), c = fmtDateCustom("2026-11-21", true); S.settings.dateFormat = null; return /30\/08\/1405$/.test(a) && b === c && /2026-11-21$/.test(b) || [a, b]; }).then(r => (r === true || console.log(r), r === true)), "with a Date format preset the hover title reads the Persian numbers; ISO stays Gregorian");
    await p.ev(() => { S.settings.calendarSystem = "gregory"; saveSettings(); });
    const g1 = await snap();
    ok(JSON.stringify(g1) === JSON.stringify(g0), "back on Gregorian the output is byte-identical");
    await p.ev(() => { S.settings.dateFormat = "dmy"; saveSettings(); });
    ok(await p.ev(() => fmtExact("2026-11-21") === fmtDateCustom("2026-11-21", true)), "Gregorian with a Date format still uses fmtDateCustom");
  });

  /* W13H-05 A35: editor "Created", weekly review "Since", completion month groups */
  await T("W13H-05", async ({ ok, open }) => {
    const p = await open();
    const id = await p.ev(() => {
      const t = createTask({ title: "Made", status: "next" });
      [["2026-09-03", "a"], ["2026-09-25", "b"], ["2026-10-10", "c"]].forEach(([d, x]) => { const o = createTask({ title: x, status: "next" }); completeTask(o.id); S.tasks[o.id].completedAt = new Date(d + "T10:00:00").getTime(); saveTask(S.tasks[o.id]); });
      const w = createTask({ title: "This week", status: "next" }); completeTask(w.id); S.settings.weekStart = 1; saveSettings();
      return t.id;
    });
    const snap = async () => {
      await p.ev(i => openDrawer(i), id); await p.wait(200);
      const created = await p.ev(() => (document.querySelector("#drawer .d-foot span") || {}).textContent || "");
      await p.ev(() => closeDrawer());
      const groups = await p.ev(() => groupBy(Object.values(S.tasks).filter(t => t.completedAt && t.title.length === 1), "completed").map(g => g.label + ":" + g.items.map(t => t.title).sort().join("")));
      await p.go("review");
      await p.ev(() => { S.settings.reviewState = Object.assign({}, S.settings.reviewState, { weekly: { step: "done", started: Date.now() } }); saveSettings(); render(); }); await p.wait(400);
      const since = await p.ev(() => ([...document.querySelectorAll("#viewBody h3.fl-h")].map(x => x.textContent).find(x => /^Since /.test(x)) || ""));
      return { created, groups, since };
    };
    const g0 = await snap();
    const plain = await p.ev(i => ({ c: new Date(S.tasks[i].createdAt).toLocaleDateString(), s: parseYmd("2026-11-16").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }), m: ["October 2026", "September 2026"] }), id);
    ok(g0.created.includes(plain.c) && g0.since === "Since " + plain.s && g0.groups.join("|") === "October 2026:c|September 2026:ab", "Gregorian: Created, Since and the month groups read as before " + JSON.stringify(g0));
    await p.ev(() => { S.settings.calendarSystem = "persian"; saveSettings(); });
    const fa = await snap();
    ok(/1405/.test(fa.created) && !fa.created.includes(plain.c), "the editor's Created date uses the Persian calendar: " + fa.created);
    ok(/Aban/.test(fa.since), "the weekly review's Since date uses it: " + fa.since);
    ok(fa.groups.length === 2 && /^Mehr 1405.*:bc$/.test(fa.groups[0]) && /^Shahrivar 1405.*:a$/.test(fa.groups[1]), "completion months are the Persian months (Sep 25 and Oct 10 are both in Mehr, Sep 3 in Shahrivar), newest first: " + JSON.stringify(fa.groups));
    await p.ev(() => { S.settings.calendarSystem = "gregory"; saveSettings(); });
    ok(JSON.stringify(await snap()) === JSON.stringify(g0), "back on Gregorian the output is byte-identical");
  });

  /* W13H-04 Dropbox note */
  await T("W13H-04", async ({ ok, open }) => {
    const p = await open();
    const ids = await p.ev(() => {
      const base = { name: "video.mp4", size: 6 * 1048576, type: "video/mp4", local: "idb", device: "dev-laptop", deviceName: "Laptop", addedAt: Date.now() };
      const a = createTask({ title: "In Dropbox", status: "next" }); updateTask(a.id, { attachments: [Object.assign({ id: "dbxatt1", dbx: 1, blob: "a".repeat(64) }, base)] });
      const b = createTask({ title: "On the laptop", status: "next" }); updateTask(b.id, { attachments: [Object.assign({ id: "locatt1" }, base)] });
      return [a.id, b.id];
    });
    await p.ev(i => openDrawer(i), ids[0]);
    await p.waitForFunction(() => /in Dropbox/.test(document.getElementById("drawer").innerText), null, { timeout: 5000 });
    const txt = await p.ev(() => document.getElementById("drawer").innerText);
    ok(/video\.mp4 is in Dropbox/.test(txt), "another device's Dropbox file says it is in Dropbox");
    ok(!/only/i.test(txt.replace(/Read only|only one/gi, "")) && !/stored on Laptop/.test(txt), "… and not that it is on that device only");
    ok(await p.ev(i => { const s = decodeURIComponent(attSrc(S.tasks[i].attachments[0])); return /Dropbox/.test(s) && !/stored on Laptop/.test(s); }, ids[0]), "its link explains the same (no “on that device only”)");
    await p.ev(i => openDrawer(i), ids[1]); await p.wait(300);
    ok(/video\.mp4 is stored on Laptop only/.test(await p.ev(() => document.getElementById("drawer").innerText)), "a file kept on the other device only still says so");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`); if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
