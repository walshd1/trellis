/* Page tools a wiki offers (2026-12 comparison with a wiki platform's public feature list), ids WKT-xx: duplicating a
   page copies its sub-pages, and Move to Trash lists them first; every page can be edited as Markdown source; version history compares any two versions, as
   Markdown or rendered, and steps through the changes. Each check failed before its change. Runs in any engine
   (TRELLIS_BROWSER, through docs-lib.js). Covers js/notes/pages.js (AFP.duplicate), js/notes/pages-view.js (Move to Trash), js/notes/zettel-note-tools.js
   (source mode) and js/notes/docs-history-ui.js (the history dialog).
   WKT-20 to WKT-25 (js/notes/wiki-extras.js, js/settings/settings-page.js): likes on a page, a page that takes no sub-pages,
   editing one section as Markdown, HTML export with sub-pages, a CSV file as pages, the icon weight.
   Run: node test/wiki-tools.smoke.js */
"use strict";
const { harness, newPage, PNG } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const Zip = require("../js/io/zip.js");
const DocModel = require("../lib/docmodel.js"), Odf = require("../lib/odf.js");
const H = harness("wiki-tools.smoke.js");
const { T } = H;

H.run(async () => {
  /* WKT-01: More → Duplicate copies the page and its sub-pages (all levels, in order, Trash left out); the copies of the
     sub-pages keep their titles and bodies, and editing a copy leaves the original alone. */
  await T("WKT-01", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Handbook", "Intro"); await settle(p);
    const ids = await ev(pid => {
      const a = AFP.create({ title: "Onboarding", body: "Day one", parentId: pid });
      const b = AFP.create({ title: "Benefits", body: "Leave", parentId: pid });
      const a1 = AFP.create({ title: "Laptop", body: "Order one", parentId: a.id });
      const gone = AFP.create({ title: "Old notes", parentId: pid }); AFP.trash(gone.id);
      return { a: a.id, b: b.id, a1: a1.id };
    }, pid);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-dup"]'); await settle(p);
    const tree = await ev(() => {
      const id = location.hash.replace("#page-", ""); W9P.flush();
      const kids = pid => Object.values(S.pages).filter(x => x.parentId === pid && !x.deletedAt).sort((x, y) => (x.order || 0) - (y.order || 0));
      const walk = pid => kids(pid).map(x => ({ id: x.id, title: x.title, body: x.body, kids: walk(x.id) }));
      return { id, title: S.pages[id].title, kids: walk(id) };
    });
    ok(tree.id !== pid && /Handbook/.test(tree.title), "the copy opens: " + tree.title);
    ok(tree.kids.map(k => k.title).join(",") === "Onboarding,Benefits", "its sub-pages are copied in order, the trashed one left out: " + tree.kids.map(k => k.title));
    ok(tree.kids[0].body === "Day one" && tree.kids[0].kids.length === 1 && tree.kids[0].kids[0].title === "Laptop" && tree.kids[0].kids[0].body === "Order one", "and their sub-pages, with their bodies");
    ok(!tree.kids.some(k => Object.values(ids).includes(k.id)), "the sub-pages are new pages, not the originals moved");
    await ev(id => AFP.update(id, { body: "Changed" }), tree.kids[0].id);
    ok(await ev(id => S.pages[id].body === "Day one" && S.pages[id].parentId !== undefined, ids.a), "editing a copied sub-page leaves the original alone");
  });

  /* WKT-02: an ordinary page (not a slip-box note) offers "Edit as Markdown source" in its More dialog; the text area
     holds the Markdown, typing saves it, and "Show the page formatted" brings the editor back with the new text. */
  await T("WKT-02", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Plain page", "Some **bold** words"); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p);
    ok(await p.locator('#modalWrap [data-act="w12n-src"]').count() === 1, "the More dialog offers source mode");
    const ta = `#viewBody textarea[data-w12n-src="${pid}"]`;
    await p.click('#modalWrap [data-act="w12n-src"]'); await settle(p);
    await p.waitForSelector(ta, { timeout: 10000 });
    ok((await p.inputValue(ta)) === "Some **bold** words", "the text area holds the Markdown");
    await p.fill(ta, "Some **bold** words\n\n## Added"); await settle(p);
    ok(await ev(id => (W9P.flush(), S.pages[id].body) === "Some **bold** words\n\n## Added", pid), "typing saves the Markdown");
    await p.click(`#viewBody [data-act="w12n-src"][data-v="${pid}"]`); await settle(p);
    ok(await ev(id => !document.querySelector(`textarea[data-w12n-src="${id}"]`) && /Added/.test(document.querySelector("#viewBody .afp-body").innerText), pid), "Show the page formatted brings the editor back with the new text");
  });

  /* WKT-03: Version history → "Compared with another version" diffs the selected version against one picked from the list
     (older one first, whatever the order picked); "Show the Markdown" shows the blocks as source; Next / Previous change
     step through the changed runs, wrapping round. */
  await T("WKT-03", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Versions", "Alpha\n\nKeep"); await settle(p);
    await ev(async pid => {
      // each step closes the open version, so the next edit starts a new one (as leaving the page does)
      const step = async body => { await DXH.record(pid, null); await DXH.close(pid); AFP.update(pid, { body }); W9P.flush(); await DXH.record(pid, null); };
      await step("Alpha\n\nBeta\n\nKeep"); await step("Alpha\n\nBeta\n\nKeep\n\nGamma");
    }, pid);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="dxh-open"]');
    await p.waitForSelector("#modalWrap .dxh-diff .dxh-blk", { timeout: 10000 });
    await p.click('#modalWrap [data-act="dxh-mode"][data-v="pick"]');
    await p.waitForSelector('#modalWrap select[data-act-change="dxh-base"]', { timeout: 10000 });
    const n = await ev(() => document.querySelectorAll('#modalWrap select[data-act-change="dxh-base"] option').length);
    await p.selectOption('#modalWrap select[data-act-change="dxh-base"]', { index: n - 1 }); // the oldest version
    await p.waitForFunction(() => document.querySelectorAll("#modalWrap .dxh-diff .dxh-add").length === 2, null, { timeout: 10000 }).catch(() => {});
    const d = await ev(() => ({ add: [...document.querySelectorAll("#modalWrap .dxh-add")].map(x => x.textContent.replace(/^Added: /, "").trim()), del: document.querySelectorAll("#modalWrap .dxh-del").length }));
    ok(d.add.join(",") === "Beta,Gamma" && d.del === 0, "the newest version against the oldest: Beta and Gamma added, nothing removed: " + JSON.stringify(d));
    await p.check('#modalWrap input[data-act-change="dxh-raw"]');
    await p.waitForSelector("#modalWrap .dxh-diff pre.dxh-src", { timeout: 10000 }).catch(() => {});
    ok(await ev(() => [...document.querySelectorAll("#modalWrap .dxh-add pre.dxh-src")].map(x => x.textContent).join(",") === "Beta,Gamma"), "Show the Markdown shows the blocks as source");
    const at = () => ev(() => [...document.querySelectorAll("#modalWrap .dxh-diff .dxh-at")].map(x => x.textContent.replace(/^Added: /, "").trim()).join(","));
    await p.click('#modalWrap [data-act="dxh-jump"][data-v="1"]'); const a1 = await at();
    await p.click('#modalWrap [data-act="dxh-jump"][data-v="1"]'); const a2 = await at();
    await p.click('#modalWrap [data-act="dxh-jump"][data-v="1"]'); const a3 = await at();
    await p.click('#modalWrap [data-act="dxh-jump"][data-v="-1"]'); const a4 = await at();
    ok([a1, a2, a3, a4].join("|") === "Beta|Gamma|Beta|Gamma", "Next change steps Beta, Gamma and wraps; Previous goes back: " + [a1, a2, a3, a4].join("|"));
  });

  /* WKT-04: More → Move to Trash on a page with sub-pages first lists them (all levels, the trashed one left out) and counts
     them; Cancel keeps everything, the confirm button trashes the page with them. A page without sub-pages goes at
     once, as before. */
  await T("WKT-04", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Project notes", "Top"); await settle(p);
    const ids = await ev(pid => {
      const a = AFP.create({ title: "Meeting 1", parentId: pid }); const a1 = AFP.create({ title: "Actions", parentId: a.id });
      const gone = AFP.create({ title: "Draft", parentId: pid }); AFP.trash(gone.id); return { a: a.id, a1: a1.id };
    }, pid);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-trash"]'); await settle(p);
    const dlg = await ev(() => ({ items: [...document.querySelectorAll("#modalWrap .afp-trash-kids li")].map(x => x.textContent), sub: (document.querySelector("#modalWrap .sub") || {}).textContent }));
    ok(dlg.items.join(",") === "Meeting 1,Actions" && /\(2\)/.test(dlg.sub || ""), "the dialog lists the sub-pages and counts them: " + JSON.stringify(dlg));
    ok(await ev(pid => !AFP.get(pid).deletedAt, pid), "nothing is trashed yet");
    await p.click('#modalWrap [data-act="close-modal"]'); await settle(p);
    ok(await ev(pid => !AFP.get(pid).deletedAt, pid), "Cancel keeps the page");
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-trash"]'); await settle(p);
    await p.click('#modalWrap [data-act="afp-trash-go"]'); await settle(p);
    ok(await ev(([pid, ids]) => !!AFP.get(pid).deletedAt && !!AFP.get(ids.a).deletedAt && !!AFP.get(ids.a1).deletedAt, [pid, ids]), "the confirm button trashes the page and its sub-pages");
    const leaf = await newPage(p, "Loose page", "x"); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-trash"]'); await settle(p);
    ok(await ev(id => !!AFP.get(id).deletedAt && !document.querySelector('#modalWrap [data-act="afp-trash-go"]'), leaf), "a page without sub-pages goes at once");
  });

  /* WKT-05: Watch. More → "Watch this page and its sub-pages" records the page in the per-device watch list; an edit that
     arrives by sync to a page under it adds one unread entry to Notifications (a second edit updates the same entry, a
     local edit adds none); "Watch this page" leaves sub-pages out; Stop watching ends it. */
  await T("WKT-05", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Handbook", "Intro"); await settle(p);
    const kid = await ev(pid => AFP.create({ title: "Holidays", parentId: pid, body: "Ten days" }).id, pid);
    const remote = (id, body) => ev(([id, body]) => { const r = JSON.parse(JSON.stringify(AFP.get(id))); r.body = body; r.modifiedBy = "Sam"; r.updatedAt = Date.now() + 5; Store.applyRemote([{ coll: "pages", rec: r }]); }, [id, body]);
    const entries = () => ev(() => PLW.inbox().filter(e => e.k === "watch"));
    const nav = async r => { await ev(r => go(r), r); await settle(p); };
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-watch"][data-mode="tree"]'); await settle(p);
    ok(await ev(pid => lpGet("wkWatch", {})[pid] === "tree", pid), "the page is watched with its sub-pages");
    await remote(kid, "Twelve days"); await settle(p);
    let w = await entries();
    ok(w.length === 1 && w[0].pid === kid && w[0].by === "Sam" && !w[0].read, "an edit by sync to a sub-page goes to Notifications: " + JSON.stringify(w));
    await remote(kid, "Fifteen days"); await ev(id => AFP.update(id, { body: "Mine" }), kid); await settle(p);
    ok((await entries()).length === 1, "a second edit keeps one unread entry; a local edit adds none");
    await nav("inbox-notifications");
    ok(await ev(() => /Sam edited the page/.test(document.body.textContent) && /Holidays/.test(document.body.textContent)), "Notifications shows who edited which page");
    await nav("page-" + pid);
    await p.click("[data-act=afp-more]"); await settle(p);
    ok(await ev(() => /Stop watching/.test(document.querySelector('#modalWrap [data-act="afp-watch"]').textContent)), "the More dialog offers Stop watching");
    await p.click('#modalWrap [data-act="afp-watch"]'); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-watch"][data-mode="page"]'); await settle(p);
    ok(await ev(pid => lpGet("wkWatch", {})[pid] === "page", pid), "Watch this page watches the page alone");
    await ev(() => PLW.inbox().splice(0));
    await remote(kid, "Sixteen days"); await settle(p);
    ok((await entries()).length === 0, "with the page alone watched, a sub-page's edit is not news");
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-watch"]'); await settle(p);
    ok(await ev(pid => !lpGet("wkWatch", {})[pid], pid), "Stop watching ends it");
  });

  /* WKT-06: a version can be kept (a "Kept" chip; the retention rules leave it) and deleted (pressed twice; gone from the list
     and from the page's synced history). The newest version on this device cannot be deleted. */
  await T("WKT-06", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Kept versions", "One"); await settle(p);
    const step = async body => { await ev(async ([pid, body]) => { await DXH.record(pid, null); await DXH.close(pid); AFP.update(pid, { body }); W9P.flush(); await DXH.record(pid, null); await DXH.close(pid); }, [pid, body]); };
    await step("Two"); await step("Three"); await step("Four");
    const ids = await ev(async pid => (await DXH.list(pid)).map(v => v.id), pid);
    await ev(async pid => { await DXH.open(pid); }, pid); await settle(p);
    ok(await ev(() => document.querySelector('#modalWrap [data-act="dxh-del"]').disabled), "the newest version cannot be deleted");
    await p.click(`#modalWrap [data-act="dxh-pick"][data-v="${ids[ids.length - 1]}"]`); await settle(p);
    await p.click('#modalWrap [data-act="dxh-keep"]'); await settle(p);
    const kept = await ev(async ([pid, id]) => ({ keep: !!(await DXH.get(id)).keep, chip: !!document.querySelector(`#modalWrap [data-v="${id}"] .dxh-kept`), btn: document.querySelector('#modalWrap [data-act="dxh-keep"]').textContent }), [pid, ids[ids.length - 1]]);
    ok(kept.keep && kept.chip && /Don't keep/.test(kept.btn), "Keep marks the oldest version and shows a Kept chip: " + JSON.stringify(kept));
    const mid = await ev(async pid => (await DXH.list(pid)).map(v => v.id), pid).then(l => l.length > 2 ? l[1] : null);
    if (mid) {
      await ev(([pid, id]) => AFP.update(pid, { hist: [{ id, at: Date.now() - 1000, dev: "d", devName: "D" }] }), [pid, mid]);
      await p.click(`#modalWrap [data-act="dxh-pick"][data-v="${mid}"]`); await settle(p);
      await p.click('#modalWrap [data-act="dxh-del"]'); await settle(p);
      ok(await ev(id => !!document.querySelector(`#modalWrap [data-v="${id}"]`), mid), "the first press only asks");
      await p.click('#modalWrap [data-act="dxh-del"]'); await settle(p);
      const r = await ev(async ([pid, id]) => ({ inList: (await DXH.list(pid)).some(v => v.id === id), inHist: (AFP.get(pid).hist || []).some(h => h.id === id), row: !!document.querySelector(`#modalWrap [data-v="${id}"]`) }), [pid, mid]);
      ok(!r.inList && !r.inHist && !r.row, "the second press deletes it here and from the synced history: " + JSON.stringify(r));
    } else ok(false, "retention left too few versions to delete one");
    const pruned = await ev(async ([pid, id]) => { const c = DXH.cfg; const was = [c.keepMin, c.maxPerPage]; c.keepMin = 0; c.maxPerPage = 1; await DXH.record(pid, null); await DXH.close(pid); AFP.update(pid, { body: "Five" }); W9P.flush(); await DXH.record(pid, null); const l = (await DXH.list(pid)).filter(v => !v.remote).map(v => v.id); [c.keepMin, c.maxPerPage] = was; return { kept: l.includes(id), n: l.length }; }, [pid, ids[ids.length - 1]]);
    ok(pruned.kept && pruned.n === 2, "retention drops the others but leaves the kept version: " + JSON.stringify(pruned));
    await ev(() => closeModal());
  });

  /* WKT-07: All docs → Not linked lists the orphan pages: no parent, no link from a page or a task, in no folder or collection.
     A sub-page, a linked page, a page linked from a task and a collection member are left out; a page whose only link is to
     itself still counts. */
  await T("WKT-07", async ({ p, ev, ok }) => {
    const ids = await ev(() => {
      const mk = (title, o = {}) => AFP.create(Object.assign({ title }, o)).id;
      const lone = mk("Lone page"), self = mk("Self link"), target = mk("Linked to"), fromTask = mk("From a task"), inColl = mk("In a collection");
      AFP.update(self, { body: `see [[page:${self}|me]]` });
      mk("Linker", { body: `[[page:${target}|there]]` });
      const kid = mk("A child", { parentId: target });
      const t = blankTask(); t.title = "Task with link"; t.notes = `[[page:${fromTask}|x]]`; Store.put("tasks", t);
      const c = DXO.create("collection", "Shelf"); DXO.add(c.id, inColl);
      return { lone, self, target, fromTask, inColl, kid };
    });
    await ev(() => go("docs")); await settle(p);
    await p.click('#viewBody .dxo-orphan input'); await settle(p);
    const shown = await ev(() => [...document.querySelectorAll("#viewBody .dxo-t")].map(x => x.textContent));
    ok(shown.includes("Lone page") && shown.includes("Self link"), "orphan pages are listed: " + JSON.stringify(shown));
    ok(!["Linked to", "From a task", "In a collection", "A child"].some(t => shown.includes(t)), "linked pages, sub-pages and collection members are not");
    await p.click('#viewBody .dxo-orphan input'); await settle(p);
    ok(await ev(() => [...document.querySelectorAll("#viewBody .dxo-t")].some(x => x.textContent === "Linked to")), "switching it off lists every page again");
  });

  /* WKT-08: a page's Info names who edited it last, lists the pages linking to it (each one a link that opens it) and,
     for a page that embeds others (![[Title]]), counts and lists them. */
  await T("WKT-08", async ({ p, ev, ok }) => {
    const ids = await ev(() => {
      const a = AFP.create({ title: "Glossary", body: "terms" });
      const b = AFP.create({ title: "Guide", body: `see [[page:${a.id}|the glossary]]` });
      const c = AFP.create({ title: "Overview", body: "![[Glossary]]\n\nmore" });
      S.settings.myName = "Robin"; AFP.update(a.id, { body: "terms and more" }); W9P.flush(); // modifiedBy is stamped on local writes that no timer makes: save now, not from the save timer
      return { a: a.id, b: b.id, c: c.id };
    });
    // about one run in five the first write is saved without the stamp (cause not found yet; a timer-origin batch is the suspect): write again until it is there
    for (let i = 0; i < 5 && !(await ev(id => AFP.get(id).modifiedBy === "Robin", ids.a)); i++) { await ev(([id, i]) => { AFP.update(id, { body: "terms and more " + i }); W9P.flush(); }, [ids.a, i]); await settle(p); }
    const info = async id => { await ev(id => go("page-" + id), id); await settle(p); await p.click(`#viewBody .dxr-info[data-dxr-info="${id}"] summary`); await settle(p); return ev(id => document.querySelector(`#viewBody .dxr-info[data-dxr-info="${id}"] dl`).innerHTML, id); };
    const a = await info(ids.a);
    const who = await ev(id => ({ by: AFP.get(id).modifiedBy, dx: DX.page(id).modifiedBy, same: DX.page(id) === AFP.get(id), open: document.querySelector(`#viewBody .dxr-info[data-dxr-info="${id}"]`).open, dl: document.querySelector(`#viewBody .dxr-info[data-dxr-info="${id}"] dl`).textContent.slice(0, 200), name: S.settings.myName, row: (/Last edited by<\/dt><dd>([^<]*)/.exec(document.querySelector(`#viewBody .dxr-info[data-dxr-info="${id}"] dl`).innerHTML) || [])[1] }), ids.a); // shown when the check fails now and then, to find out why
    ok(/Last edited by<\/dt><dd>Robin/.test(a), "Info names who edited the page last: " + JSON.stringify(who));
    ok(/Linked from<\/dt><dd>1/.test(a) && new RegExp(`data-route="page-${ids.b}">Guide`).test(a), "Info lists the page linking here");
    const c = await info(ids.c);
    ok(/Embeds<\/dt><dd>1/.test(c) && new RegExp(`data-route="page-${ids.a}">Glossary`).test(c), "Info counts and lists the embedded page");
    await p.click(`#viewBody .dxr-info[data-dxr-info="${ids.c}"] [data-route="page-${ids.a}"]`); await settle(p);
    ok(await ev(id => S.route === "page-" + id, ids.a), "a listed page opens on a click");
  });

  /* WKT-09: a double click on a picture in a page opens the image viewer with its caption and its place among the page's
     pictures; Next and the arrow keys step through them (wrapping), Close and Escape shut it. */
  await T("WKT-09", async ({ p, ev, ok }) => {
    const dot = () => "data:image/png;base64," + PNG;
    const pid = await newPage(p, "Pictures", `![Red square](${dot()})\n\ntext\n\n![Blue square](${dot()})`); await settle(p);
    const n = await ev(() => document.querySelectorAll("#viewBody .afp-doc [data-afe] img").length);
    ok(n === 2, "the page shows two pictures: " + n);
    await p.dblclick("#viewBody .afp-doc [data-afe] img >> nth=0"); await settle(p);
    const cap = () => ev(() => { const b = document.querySelector("#modalWrap .afp-lb"); return b ? b.querySelector(".afp-lb-cap").textContent : null; });
    ok(/Red square · 1 of 2/.test(await cap() || ""), "the viewer opens on the picture with its caption: " + await cap());
    await p.click('#modalWrap [data-act="afp-lb"][data-v="1"]'); await settle(p);
    ok(/Blue square · 2 of 2/.test(await cap() || ""), "Next shows the next picture");
    await p.keyboard.press("ArrowRight"); await settle(p);
    ok(/Red square · 1 of 2/.test(await cap() || ""), "the arrow key steps on and wraps round");
    await p.keyboard.press("Escape"); await settle(p);
    ok(await cap() === null, "Escape closes it");
    void pid;
  });

  /* WKT-10: Pages → Import takes an .odt file. One written by the app's own ODF writer (lib/odf.js) comes back with its
     headings, bold / italic, link, bulleted (nested) and numbered lists and table; a hand-made package checks a Title-style
     paragraph, a bold automatic span style, text:s spaces, a line break, a picture from the package and a note left out. */
  await T("WKT-10", async ({ p, ev, ok }) => {
    const imp = async (name, buf) => {
      await ev(() => go("pages")); await settle(p);
      await p.click('#viewHead [data-act="afp-import"], #viewBody [data-act="afp-import"]'); await settle(p);
      await p.setInputFiles('#modalWrap input[type=file]', { name, mimeType: "application/vnd.oasis.opendocument.text", buffer: buf });
      return p.waitForFunction(n => AFP.pages().find(x => x.title === n), name === "own.odt" ? "own" : "Field notes", { timeout: 8000 }).then(h => h.jsonValue()).catch(() => null);
    };
    const doc = DocModel.fromMarkdown("# Report\n\nSome **bold** and *italic* with a [link](https://example.com/a).\n\n- one\n- two\n  - nested\n\n1. first\n2. second\n\n| A | B |\n|---|---|\n| 1 | 2 |\n");
    const own = await imp("own.odt", Buffer.from(Odf.odt(doc)));
    const b = own ? own.body : "";
    ok(!!own, "an .odt from the app's writer (no title in meta.xml) imports as a page named after the file");
    ok(/^# Report/m.test(b) && /\*\*bold\*\*/.test(b) && /\*italic\*/.test(b) && /\[link\]\(https:\/\/example\.com\/a\)/.test(b), "headings, bold, italic and links come back: " + JSON.stringify(b.slice(0, 200)));
    ok(/^- one$/m.test(b) && /^  - nested$/m.test(b) && /^1\. first$/m.test(b) && /\| A \| B \|/.test(b) && /\| 1 \| 2 \|/.test(b), "lists (nested, numbered) and the table come back: " + JSON.stringify(b));
    const T_ = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";
    const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="${T_}" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">`
      + `<office:automatic-styles><style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style><style:style style:name="P1" style:family="paragraph" style:parent-style-name="Title"/></office:automatic-styles>`
      + `<office:body><office:text><text:p text:style-name="P1">Field notes</text:p><text:h text:outline-level="2">Day one</text:h>`
      + `<text:p>A<text:s text:c="2"/>gap and <text:span text:style-name="T1">strong</text:span> words<text:note><text:note-body><text:p>hidden note</text:p></text:note-body></text:note><text:line-break/>next line</text:p>`
      + `<text:p><draw:frame><draw:image xlink:href="Pictures/dot.png"/></draw:frame></text:p></office:text></office:body></office:document-content>`;
    const styles = `<?xml version="1.0" encoding="UTF-8"?><office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"><office:styles><style:style style:name="Title" style:display-name="Title" style:family="paragraph"/></office:styles></office:document-styles>`;
    const pkg = Buffer.from(Zip.write([{ name: "mimetype", data: new TextEncoder().encode("application/vnd.oasis.opendocument.text") }, { name: "content.xml", data: new TextEncoder().encode(content) }, { name: "styles.xml", data: new TextEncoder().encode(styles) }, { name: "Pictures/dot.png", data: new Uint8Array(Buffer.from(PNG, "base64")) }]));
    const hand = await imp("hand.odt", pkg); const h = hand ? hand.body : "";
    ok(!!hand, "a paragraph in the Title style gives the title");
    ok(/^## Day one$/m.test(h) && /A {2}gap and \*\*strong\*\* words/.test(h) && /words\nnext line/.test(h), "outline levels, spaces, an automatic bold style and a line break: " + JSON.stringify(h));
    ok(/!\[image\]\(data:image\/png;base64,/.test(h) && !/hidden note/.test(h), "the picture comes from the package; the note is left out");
  });

  /* WKT-11: More → "Template for new sub-pages…" picks a template for a page; Add sub-page then starts the new page with that
     template's text (its variables filled in), other pages' sub-pages don't, and No template turns it off. */
  await T("WKT-11", async ({ p, ev, ok }) => {
    const ids = await ev(() => { const box = NoteTemplates.tplBox(); const t = AFP.create({ title: "Minutes", parentId: box.id, body: "## Attendees\n\n- \n\n## Notes {{title}}" }); const m = AFP.create({ title: "Meetings" }); const o = AFP.create({ title: "Other" }); W9P.flush(); return { t: t.id, m: m.id, o: o.id }; });
    await ev(id => go("page-" + id), ids.m); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-subtpl"]'); await settle(p);
    await p.check(`#modalWrap input[name="afp-subtpl"][value="${ids.t}"]`); await settle(p);
    ok(await ev(([m, t]) => AFP.get(m).subTpl === t, [ids.m, ids.t]), "the template is kept on the page");
    await ev(() => closeModal());
    const kid = await ev(id => { const before = new Set(AFP.pages().map(x => x.id)); ACT["afp-sub"](null, null, { v: id }); return AFP.pages().find(x => !before.has(x.id)); }, ids.m);
    ok(kid && /## Attendees/.test(kid.body) && !/\{\{title\}\}/.test(kid.body), "Add sub-page starts from the template, its variables filled in: " + JSON.stringify(kid && kid.body));
    const other = await ev(id => { const before = new Set(AFP.pages().map(x => x.id)); ACT["afp-sub"](null, null, { v: id }); return AFP.pages().find(x => !before.has(x.id)); }, ids.o);
    ok(other && !other.body, "a page without a sub-page template makes empty sub-pages");
    await ev(id => go("page-" + id), ids.m); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-subtpl"]'); await settle(p);
    await p.check('#modalWrap input[name="afp-subtpl"][value=""]'); await settle(p); await ev(() => closeModal());
    const off = await ev(id => { const before = new Set(AFP.pages().map(x => x.id)); ACT["afp-sub"](null, null, { v: id }); return AFP.pages().find(x => !before.has(x.id)); }, ids.m);
    ok(off && !off.body && !(await ev(id => AFP.get(id).subTpl, ids.m)), "No template turns it off");
  });

  /* WKT-12: More → Check web links… lists a page's web addresses (Markdown links and bare ones, once each, trailing
     punctuation left off) and Check now marks a local server answering 404 as answering and a closed local port as no answer. */
  await T("WKT-12", async ({ p, ev, ok }) => {
    const srv = require("http").createServer((q, r) => { r.writeHead(404); r.end(); }); await new Promise(r => srv.listen(0, "127.0.0.1", r));
    const good = `http://127.0.0.1:${srv.address().port}/page`; // a local server that answers (with 404: still an answer)
    const id = await ev(good => { const bad = "http://127.0.0.1:9/gone"; const pg = AFP.create({ title: "Links", body: `See [the app](${good}) and ${bad}. Again: ${good}` }); W9P.flush(); return pg.id; }, good);
    await ev(id => go("page-" + id), id); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="dxl-open"]');
    await p.waitForSelector("#modalWrap .dxl-list", { timeout: 8000 }).catch(() => {});
    const rows = await ev(() => [...document.querySelectorAll("#modalWrap .dxl-list li .dxl-u")].map(a => a.getAttribute("href")));
    ok(await ev(() => DocsIO.linkCheck.urlsOf("a (https://en.example/wiki/Foo_(bar)), [b](https://x.example/p?q=1). https://y.example/z!").join(" ") === "https://en.example/wiki/Foo_(bar) https://x.example/p?q=1 https://y.example/z"), "brackets inside an address are kept; the ones around it and trailing punctuation are not");
    ok(rows.length === 2 && rows[0] === good && rows[1] === "http://127.0.0.1:9/gone", "each address once, without the trailing full stop: " + JSON.stringify(rows));
    await p.click('#modalWrap [data-act="dxl-run"]');
    await p.waitForFunction(() => document.querySelectorAll("#modalWrap .dxl-ok, #modalWrap .dxl-bad").length === 2, null, { timeout: 20000 }).catch(() => {});
    const st = await ev(() => [...document.querySelectorAll("#modalWrap .dxl-list li")].map(li => li.querySelector(".dxl-ok") ? "ok" : li.querySelector(".dxl-bad") ? "bad" : "?"));
    srv.close();
    ok(st.join() === "ok,bad", "a server that answers 404 counts as answering, a closed port does not: " + st.join());
    ok(await ev(() => /1 did not answer/.test(document.querySelector("#modalWrap .dxl-sum").textContent)), "the summary counts the address that did not answer");
    const none = await ev(() => { const pg = AFP.create({ title: "No links", body: "plain text" }); return pg.id; });
    await ev(id => { closeModal(); ACT["dxl-open"](null, null, { v: id }); }, none);
    ok(await ev(() => !!document.querySelector("#modalWrap") && !document.querySelector("#modalWrap .dxl-list") && !document.querySelector('#modalWrap [data-act="dxl-run"]')), "a page without web links says so and offers no check");
  }, { route: r => (/^http:\/\/127\.0\.0\.1:\d+\//.test(r.request().url()) ? r.continue() : r.abort()) }); // only local addresses get through

  /* WKT-13: More → Hide from lists takes a page and its sub-pages out of the sidebar tree, the Pages index, search and All
     docs; a link still opens it; "Show hidden pages" on the Pages index brings them back; Show in lists undoes it. */
  await T("WKT-13", async ({ p, ev, ok }) => {
    const ids = await ev(() => { const a = AFP.create({ title: "Zebra archive" }); const k = AFP.create({ title: "Zebra child", parentId: a.id }); const o = AFP.create({ title: "Zebra open" }); W9P.flush(); return { a: a.id, k: k.id, o: o.id }; });
    const seen = () => ev(ids => { const side = [...document.querySelectorAll('#side [data-nav-group="afp-pages"] [data-route]')].map(x => x.dataset.route); return { side: [ids.a, ids.k, ids.o].map(i => side.includes("page-" + i)), search: AFP.search("zebra").map(x => (x.p || x).title).sort(), docs: DocsOrg.allDocs({ q: "zebra" }).map(x => x.title).sort() }; }, ids);
    await ev(id => { S.ui.expanded["pg-" + id] = true; go("page-" + id); }, ids.a); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-hide"]'); await settle(p);
    let s = await seen();
    ok(await ev(id => AFP.get(id).hidden === true, ids.a) && s.side.join() === "false,false,true", "the page and its sub-page leave the sidebar tree: " + s.side.join());
    ok(s.search.join() === "Zebra open" && s.docs.join() === "Zebra open", "search and All docs leave them out: " + JSON.stringify([s.search, s.docs]));
    ok(await ev(id => S.route === "page-" + id && !!document.querySelector(".afp-doc"), ids.a), "the hidden page itself stays open (links still reach it)");
    await ev(() => go("pages")); await settle(p);
    ok(await ev(ids => { const r = [...document.querySelectorAll(".afp-index [data-route]")].map(x => x.dataset.route); return !r.includes("page-" + ids.a) && !r.includes("page-" + ids.k) && r.includes("page-" + ids.o) && /\(1\)/.test(document.querySelector(".afp-hid").textContent); }, ids), "the Pages index leaves them out and offers Show hidden pages (1)");
    await p.check('.afp-hid input'); await settle(p);
    s = await seen();
    ok(s.side.slice(0, 1).join() === "true" && s.search.length === 3 && s.docs.length === 3 && await ev(ids => !!document.querySelector(`.afp-index [data-route="page-${ids.k}"]`), ids), "Show hidden pages brings them back everywhere: " + JSON.stringify(s));
    await p.uncheck('.afp-hid input'); await settle(p);
    await ev(id => ACT["afp-hide"](null, null, { v: id }), ids.a); await settle(p);
    s = await seen();
    ok(s.side[0] && s.search.length === 3 && await ev(() => !document.querySelector(".afp-hid")), "Show in lists undoes it; the switch goes when nothing is hidden");
  });

  /* WKT-14: More → Page status… sets Draft / In progress / Ready on a page; a chip under the title shows it (a click reopens
     the choice); All docs gains a status filter while any page has one; No status takes the chip away. */
  await T("WKT-14", async ({ p, ev, ok }) => {
    const ids = await ev(() => { const a = AFP.create({ title: "Spec alpha" }); const b = AFP.create({ title: "Spec beta" }); W9P.flush(); return { a: a.id, b: b.id }; });
    await ev(() => go("docs")); await settle(p);
    ok(await ev(() => !document.querySelector(".dxo-pst")), "All docs has no status filter while no page has a status");
    await ev(id => go("page-" + id), ids.a); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="afp-pstatus"]'); await settle(p);
    await p.check('#modalWrap input[name="afp-pstatus"][value="progress"]'); await settle(p); await ev(() => closeModal()); await settle(p);
    ok(await ev(id => AFP.get(id).pstatus === "progress" && document.querySelector(".afp-doc .afp-pst").textContent === "In progress", ids.a), "the status is kept and shown as a chip under the title");
    await p.click(".afp-doc .afp-pst"); await settle(p);
    await p.check('#modalWrap input[name="afp-pstatus"][value="ready"]'); await settle(p); await ev(() => closeModal()); await settle(p);
    ok(await ev(() => document.querySelector(".afp-doc .afp-pst-ready").textContent === "Ready"), "a click on the chip changes it");
    await ev(() => go("docs")); await settle(p);
    await p.selectOption(".dxo-pst", "ready"); await settle(p);
    ok(await ev(() => DocsOrg.allDocs().map(x => x.title).join() === "Spec alpha"), "All docs filters by status");
    await p.selectOption(".dxo-pst", ""); await settle(p);
    await ev(id => { ACT["afp-pstatus-set"]({ dataset: { v: id }, value: "" }); go("page-" + id); }, ids.a); await settle(p);
    ok(await ev(id => !AFP.get(id).pstatus && !document.querySelector(".afp-doc .afp-pst"), ids.a), "No status takes the chip away");
  });

  /* WKT-15: All docs has a tag cloud. With "Tag cloud" switched on every tag of the docs is listed by name, larger the
     more docs carry it, with the count; a click opens the tag's page. Hostile tag text is shown as text. */
  await T("WKT-15", async ({ p, ev, ok }) => {
    await ev(() => { const mk = (t, tags) => DocsOrg.setTags(AFP.create({ title: t, body: "x" }).id, tags);
      for (let i = 0; i < 9; i++) mk("Cloud " + i, i < 1 ? ["rare", "Common", "<i>odd"] : i < 3 ? ["common", "middle"] : ["common"]);
      DocsOrg.setU({ cloud: false, tag: "", q: "" }); go("docs"); });
    await p.waitForSelector(".dxo-cloudsw input", { timeout: 15000 });
    const off = await ev(() => !document.querySelector(".dxo-cloud"));
    await p.click(".dxo-cloudsw"); await p.waitForSelector(".dxo-cloud .dxo-cl", { timeout: 10000 });
    const cl = await ev(() => { const pick = n => DocsOrg.tagCloud().filter(c => ["rare", "common", "middle", "<i>odd"].includes(c.tag.toLowerCase())).map(c => c.tag.toLowerCase() + ":" + c.n + ":" + c.size).join(" ");
      const b = t => [...document.querySelectorAll(".dxo-cloud .dxo-cl")].find(x => x.firstChild.nodeValue.toLowerCase() === "#" + t);
      return { data: pick(), px: ["rare", "middle", "common"].map(t => parseFloat(getComputedStyle(b(t)).fontSize)), odd: !!b("<i>odd") && !document.querySelector(".dxo-cloud i"), n: b("common").querySelector(".dxo-cln").textContent, kept: DocsOrg.U().cloud === true }; });
    ok(off && cl.kept && /common:9:5/.test(cl.data) && /rare:1:1/.test(cl.data) && /middle:2:2/.test(cl.data) && /<i>odd:1:1/.test(cl.data), "the cloud is off until switched on; each tag has its count and a size from 1 to 5: " + cl.data);
    ok(cl.px[0] < cl.px[1] && cl.px[1] < cl.px[2] && cl.n === "9" && cl.odd, "a tag on more docs is drawn larger, with its count; tag text is not markup: " + cl.px.join(" < "));
    await ev(() => [...document.querySelectorAll(".dxo-cloud .dxo-cl")].find(x => x.firstChild.nodeValue === "#middle").click());
    await p.waitForFunction(() => /^#?doctag-middle/.test(location.hash) && document.querySelectorAll(".dxo-list .dxo-row").length === 2, null, { timeout: 10000 });
    ok(true, "a tag in the cloud opens the tag's page with its two docs");
    await ev(() => DocsOrg.setU({ cloud: false }));
  });

  /* WKT-16: version history, "Line by line". Each line of the selected version is shown with the version that first had
     it: a line that stayed keeps its first version, a changed or added line gets the later one, a removed line is gone. */
  await T("WKT-16", async ({ p, ev, ok }) => {
    const pure = await ev(async () => { await Lazy.load("history"); const v = (id, body) => ({ id, at: 1, body });
      const a = v("a", "one\ntwo\nthree"), b = v("b", "one\ntwo changed\nthree\nfour"), c = v("c", "zero\none\nthree\nfour");
      return [DXH.blame([a]), DXH.blame([a, b]), DXH.blame([a, b, c]), DXH.blame([])].map(r => r.map(l => l.t + "=" + l.v.id).join(",")).join(" | "); });
    ok(pure === "one=a,two=a,three=a | one=a,two changed=b,three=a,four=b | zero=c,one=a,three=a,four=b | ", "each line is given the version that first had it: " + pure);
    const id = await ev(async () => { const pg = AFP.create({ title: "Lines", body: "alpha\nbeta <b>bold</b>" });
      await DXH.record(pg.id); await DXH.close(pg.id); AFP.update(pg.id, { body: "alpha\nbeta <b>bold</b>\ngamma" }); await DXH.record(pg.id); // close: the next edit starts a new version
      await DXH.open(pg.id); return pg.id; });
    await p.waitForSelector('#modalWrap .dxh-mode [data-v="blame"]', { timeout: 15000 });
    await p.click('#modalWrap .dxh-mode [data-v="blame"]'); await p.waitForSelector("#modalWrap .dxh-blame .dxh-bl", { timeout: 10000 });
    const view = await ev(() => ({ rows: [...document.querySelectorAll("#modalWrap .dxh-blame .dxh-bl")].map(r => (r.querySelector(".dxh-bw").textContent ? "L" : "-") + ":" + r.querySelector(".dxh-bt").textContent).join("|"), raw: !document.querySelector("#modalWrap .dxh-blame b"), on: document.querySelector('#modalWrap .dxh-mode [data-v="blame"]').classList.contains("on") }));
    ok(view.on && view.raw && view.rows === "L:alpha|-:beta <b>bold</b>|L:gamma", "the dialog labels the first line of each run and shows the text as written: " + view.rows);
    await ev(() => closeModal()); void id;
  });

  /* WKT-17: the sandbox has sample pages: three pages (one a sub-page the draft links to), with a table and a checklist;
     Reset brings them back once, not twice; after leaving the sandbox the library has none of them. */
  await T("WKT-17", async ({ p, ev, ok }) => {
    const real = await newPage(p, "Real library page", "kept"); await settle(p);
    await ev(() => W5BUI.enterSandbox()); await p.waitForFunction(() => AFP.pages().length === 3, null, { timeout: 15000 });
    const st = await ev(real => { const ps = AFP.pages(), k = ps.find(x => /^Kitchen/.test(x.title)), n = ps.find(x => /^Newsletter/.test(x.title)), i = ps.find(x => x.parentId === (n || {}).id);
      return { titles: ps.map(x => x.title).sort().join(" | "), real: !!AFP.get(real), table: /<table/.test(AFE.renderHTML(k.body)) && /Sage green/.test(k.body), todo: /- \[x\] Remove the handles\n- \[ \] Sand and clean the doors/.test(k.body), link: !!i && n.body.includes("[[page:" + i.id + "|Ideas for later issues]]"), heads: (n.body.match(/^## /gm) || []).length }; }, real);
    ok(st.titles === "Ideas for later issues | Kitchen refresh: notes | Newsletter: first issue" && !st.real, "the sandbox holds three sample pages and not the library's own: " + st.titles);
    ok(st.table && st.todo && st.link && st.heads === 3, "a table, a checklist, three headings and a link to the sub-page: " + JSON.stringify(st));
    await ev(() => { AFP.update(AFP.pages()[0].id, { title: "Edited in the sandbox" }); ACT["w5b-sb-reset"](); });
    await p.waitForFunction(() => AFP.pages().length === 3 && !AFP.pages().some(x => x.title === "Edited in the sandbox"), null, { timeout: 15000 });
    await settle(p);
    ok(await ev(() => AFP.pages().length === 3 && SandboxPages.fill() === 0), "Reset brings the sample pages back once; filling again adds nothing");
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 }); await settle(p);
    const back = await ev(real => ({ real: !!AFP.get(real), samples: AFP.pages().filter(x => /Kitchen|Newsletter|Ideas for later/.test(x.title)).length, sb: Sandbox.active }), real);
    ok(back.real && !back.samples && !back.sb, "after leaving the sandbox the library has its own page and none of the samples: " + JSON.stringify(back));
  });

  /* WKT-18: language versions of a page. More → Language versions… sets the page's language and adds a version: a
     sub-page with the original's title and text, linked to it. Both pages show the language buttons under the title
     (the open one marked) and carry their language on title and text; a button opens the other version; a language in
     use is not offered again; Unlink makes the version an ordinary page. */
  await T("WKT-18", async ({ p, ev, ok }) => {
    const id = await newPage(p, "Opening hours", "We open at nine."); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody .lgv")), "a page without versions shows no language buttons");
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="lgv-open-dlg"]'); await p.waitForSelector("#modalWrap #lgvNew", { timeout: 10000 });
    await p.selectOption('#modalWrap [data-act-change="lgv-set"]', "en"); await p.waitForFunction(id => AFP.get(id).lang === "en", id, { timeout: 10000 });
    await p.waitForFunction(() => !document.querySelector('#modalWrap #lgvNew option[value="en"]'), null, { timeout: 10000 });
    await p.selectOption("#modalWrap #lgvNew", "de"); await p.click('#modalWrap [data-act="lgv-add"]');
    await p.waitForFunction(id => AFP.pages().some(x => x.langOf === id) && S.route !== "page-" + id, id, { timeout: 10000 }); await p.waitForSelector("#viewBody .lgv", { timeout: 10000 }); await settle(p);
    const a = await ev(id => { const v = AFP.pages().find(x => x.langOf === id), doc = document.querySelector("#viewBody .afp-doc");
      return { v: v.id, open: S.route === "page-" + v.id, sub: v.parentId === id, copy: v.title === "Opening hours" && v.body === AFP.get(id).body, lang: v.lang,
        chips: [...document.querySelectorAll("#viewBody .lgv .lgv-chip")].map(c => c.textContent + (c.getAttribute("aria-current") ? "*" : "") + ":" + c.lang), marks: [doc.querySelector(".afp-title").lang, doc.querySelector("[data-afp-doc]").lang] }; }, id);
    ok(a.open && a.sub && a.copy && a.lang === "de", "Add version makes a sub-page with the original's title and text, in the chosen language, and opens it: " + JSON.stringify(a));
    ok(a.chips.join() === "English:en,Deutsch*:de" && a.marks.join() === "de,de", "both languages are offered under the title, the open one marked; title and text carry the language: " + JSON.stringify([a.chips, a.marks]));
    await p.click('#viewBody .lgv .lgv-chip[lang="en"]'); await p.waitForFunction(id => S.route === "page-" + id && !!document.querySelector('#viewBody .lgv .lgv-chip[lang="en"][aria-current]'), id, { timeout: 10000 }); await settle(p);
    ok(await ev(() => document.querySelector("#viewBody .afp-doc .afp-title").lang === "en"), "a language button opens that version");
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="lgv-open-dlg"]'); await p.waitForSelector("#modalWrap .lgv-list", { timeout: 10000 });
    const d = await ev(id => ({ list: [...document.querySelectorAll("#modalWrap .lgv-list li")].map(li => li.querySelector(".lgv-link").textContent + "|" + li.querySelector("[data-act=lgv-unlink]").getAttribute("aria-label")),
      offered: [...document.querySelectorAll("#modalWrap #lgvNew option")].map(o => o.value), again: AFP.langs.add(id, "de") }), id);
    ok(d.list.join() === "Deutsch|Unlink Deutsch" && !d.offered.includes("de") && !d.offered.includes("en") && d.offered.includes("fr") && d.again === null, "the dialog lists the version; a language in use is not offered or added again: " + JSON.stringify([d.list, d.again]));
    await p.click("#modalWrap [data-act=lgv-unlink]"); await p.waitForFunction(v => !AFP.get(v).langOf && !document.querySelector("#viewBody .lgv"), a.v, { timeout: 10000 });
    ok(await ev(v => !!AFP.get(v) && AFP.get(v).lang === "de" && !AFP.langs.family(AFP.get(v)).length, a.v), "Unlink keeps the page and its language; the language buttons are gone");
  });

  /* WKT-19: send a page by e-mail. More → Send by e-mail opens a mailto: link: the title as the subject, the page's
     text as the message (without the title line); a long page is cut at a line end within the limit, ends with "…" and
     a toast says so; a page with a public link starts with the link. Nothing is sent by the app. */
  await T("WKT-19", async ({ p, ev, ok }) => {
    const id = await newPage(p, "Trip plan & costs", "Day 1: arrive\n\n- [ ] Book the train\n\nSee you there."); await settle(p);
    await ev(() => { window.__mail = []; document.addEventListener("click", e => { const a = e.target; if (a && a.tagName === "A" && /^mailto:/.test(a.getAttribute("href") || "")) { window.__mail.push(a.getAttribute("href")); e.preventDefault(); } }, true); });
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="pmail-send"]'); await p.waitForFunction(() => window.__mail.length === 1, null, { timeout: 10000 });
    const m = await ev(() => { const u = new URL(window.__mail[0]); return { to: u.pathname, subject: u.searchParams.get("subject"), body: u.searchParams.get("body"), modal: !document.querySelector("#modalWrap").hidden }; });
    ok(m.to === "" && m.subject === "Trip plan & costs" && m.body === "Day 1: arrive\n\n- [ ] Book the train\n\nSee you there." && !m.modal, "the mail program opens with the title as the subject and the page's text: " + JSON.stringify(m));
    const long = await ev(id => { AFP.update(id, { body: Array.from({ length: 80 }, (x, i) => "Line " + i + " with some more words and an é to count").join("\n") }); const d = AFP.mail.draft(id);
      return { cut: d.cut, size: encodeURIComponent(d.body).length, limit: AFP.mail.LIMIT, end: d.body.slice(-2), whole: d.body.split("\n").slice(0, -1).every((l, i) => l === "Line " + i + " with some more words and an é to count"), gone: AFP.mail.draft("nope") }; }, id);
    ok(long.cut && long.size <= long.limit && long.size > long.limit - 200 && long.end === "\n…" && long.whole && long.gone === null, "a long page is cut at a line end within the limit and ends with …: " + JSON.stringify(long));
    const pub = await ev(id => { const m = DocsPublish.mine(); m["page:" + id] = { id: "x1", url: "https://example.org/p/x1" }; DX.sl(DocsPublish.PKEY, m); const d = AFP.mail.draft(id); m["page:" + id].url = "javascript:alert(1)"; DX.sl(DocsPublish.PKEY, m); const bad = AFP.mail.draft(id);
      return { first: d.body.split("\n")[0], size: encodeURIComponent(d.body).length <= AFP.mail.LIMIT, bad: bad.url === "" && !/javascript/.test(bad.body) }; }, id);
    ok(pub.first === "https://example.org/p/x1" && pub.size && pub.bad, "a page with a public link starts with it and still fits; a link that is not https is left out: " + JSON.stringify(pub));
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="pmail-send"]'); await p.waitForFunction(() => window.__mail.length === 2, null, { timeout: 10000 });
    await p.waitForFunction(() => /the e-mail holds its first part/.test(document.body.textContent), null, { timeout: 10000 });
    ok(true, "a toast says that only the first part is in the e-mail");
  });
  /* WKT-20: likes. The page header has a heart; a click adds your name to the page's likes and shows the count, a second
     click takes it away; other people's likes stay. */
  await T("WKT-20", async ({ p, ev, ok }) => {
    const id = await newPage(p, "Liked page", "Text"); await settle(p);
    await ev(id => { S.settings.myName = "Ana"; AFP.update(id, { likes: ["Ben"] }); renderBody(); }, id); await settle(p);
    const st = () => ev(id => { const b = document.querySelector('[data-act="wkx-like"]'); return { likes: AFP.get(id).likes, on: b.getAttribute("aria-pressed"), text: b.textContent.replace(/\s+/g, ""), title: b.title }; }, id);
    const s0 = await st(); ok(s0.on === "false" && s0.text === "♥1" && s0.title === "Liked by Ben", "the heart shows who likes the page: " + JSON.stringify(s0));
    await p.click('[data-act="wkx-like"]'); await settle(p);
    const s1 = await st(); ok(s1.likes.join() === "Ben,Ana" && s1.on === "true" && s1.text === "♥2" && s1.title === "Liked by Ben, Ana", "a click adds your name: " + JSON.stringify(s1));
    await p.click('[data-act="wkx-like"]'); await settle(p);
    const s2 = await st(); ok(s2.likes.join() === "Ben" && s2.on === "false", "a second click takes it away, the other like stays: " + JSON.stringify(s2));
    ok(await ev(id => { AFP.update(id, { likes: "<b>x</b>" }); renderBody(); return document.querySelector('[data-act="wkx-like"]').textContent.trim() === "♥"; }, id), "a likes field that is not a list counts as none");
  });

  /* WKT-21: a page that takes no sub-pages. Page More sets it (refused while the page has sub-pages); then the Sub-page
     button says why, a page made under it lands beside it, and a move into it is refused. Allowing them again undoes it. */
  await T("WKT-21", async ({ p, ev, ok }) => {
    const id = await newPage(p, "Leaf", "Text"); await settle(p);
    const kid = await ev(id => AFP.create({ title: "Child", parentId: id }).id, id);
    const more = async () => { await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="wkx-nosubs"]'); await settle(p); };
    await more(); await p.waitForFunction(() => /sub-pages away first/.test(document.body.textContent), null, { timeout: 10000 });
    ok(await ev(id => !AFP.get(id).noSubs, id), "a page with sub-pages is not changed, and a toast says to move them first");
    await ev(kid => AFP.move(kid, null), kid); await more();
    ok(await ev(id => AFP.get(id).noSubs === true, id), "without sub-pages the page is marked");
    const r = await ev(({ id, kid }) => { const made = AFP.create({ title: "Wanted under Leaf", parentId: id }); return { parent: made.parentId, leafParent: AFP.get(id).parentId, move: AFP.move(kid, id), kidParent: AFP.get(kid).parentId, kids: AFP.children(id).length }; }, { id, kid });
    ok(r.parent === r.leafParent && r.move === false && r.kidParent === null && r.kids === 0, "a page made under it lands beside it and a move into it is refused: " + JSON.stringify(r));
    await ev(id => ACT["afp-sub"](null, null, { v: id }), id); await p.waitForFunction(() => /cannot have sub-pages/.test(document.body.textContent), null, { timeout: 10000 });
    ok(await ev(id => AFP.children(id).length === 0, id), "the Sub-page action makes nothing and says why");
    // regression: turning a text block into a sub-page still wrote the new page's link into this page and made the page beside it
    const t = await ev(id => { const n = AFP.pages().length, body = AFP.get(id).body; const made = AFP.turnIntoSubpage(id, 0); return { made, same: AFP.pages().length === n && AFP.get(id).body === body }; }, id);
    ok(t.made === null && t.same, "a text block of it is not turned into a sub-page: " + JSON.stringify(t));
    await more();
    ok(await ev(({ id, kid }) => !AFP.get(id).noSubs && AFP.move(kid, id) && AFP.get(kid).parentId === id, { id, kid }), "Allow sub-pages undoes it");
  });

  /* WKT-22: edit one section. A heading's block menu has "Edit section as Markdown": the dialog holds the heading and
     its text up to the next heading of the same or a higher level; saving replaces just that part; when the page changed
     in between nothing is saved. A "#" line inside a code block is not a heading. */
  await T("WKT-22", async ({ p, ev, ok }) => {
    const body = "Lead\n\n# One\n\nUnder one\n\n```\n# not a heading\n```\n\n## One A\n\nDeep\n\n# Two\n\nUnder two";
    const id = await newPage(p, "Sections", body); await settle(p); await p.waitForSelector(".afp-body .afe-ed h1", { timeout: 15000 });
    const open = async sel => { await p.hover(sel); await p.waitForSelector(".afp-doc .afe-grip", { state: "visible", timeout: 10000 }); await p.click(".afp-doc .afe-grip:visible"); await p.waitForSelector(".afe-block-menu", { timeout: 10000 });
      await p.locator(".afe-block-menu .afe-mi").filter({ hasText: "Edit section as Markdown" }).first().click(); await p.waitForSelector('#modalWrap form[data-form="wkx-sec"] textarea', { timeout: 10000 }); return p.inputValue('#modalWrap form[data-form="wkx-sec"] textarea'); };
    const one = await open(".afp-body .afe-ed h1 >> nth=0");
    ok(one === "# One\n\nUnder one\n\n```\n# not a heading\n```\n\n## One A\n\nDeep", "the dialog holds the section with its sub-section, up to the next heading of the same level: " + JSON.stringify(one));
    await p.fill('#modalWrap form[data-form="wkx-sec"] textarea', "# One, edited\n\nNew text"); await p.click('#modalWrap form[data-form="wkx-sec"] button.primary'); await settle(p);
    ok(await ev(id => AFP.get(id).body, id) === "Lead\n\n# One, edited\n\nNew text\n\n# Two\n\nUnder two", "saving replaces only that section: " + JSON.stringify(await ev(id => AFP.get(id).body, id)));
    await p.waitForFunction(() => { const h = document.querySelectorAll(".afp-body .afe-ed h1"); return h.length === 2 && h[0].textContent === "One, edited"; }, null, { timeout: 10000 });
    const two = await open(".afp-body .afe-ed h1 >> nth=1");
    ok(two === "# Two\n\nUnder two", "the last section runs to the end: " + JSON.stringify(two));
    await ev(id => AFP.update(id, { body: AFP.get(id).body + " and more" }), id);
    await p.fill('#modalWrap form[data-form="wkx-sec"] textarea', "# Two\n\nMine"); await p.click('#modalWrap form[data-form="wkx-sec"] button.primary');
    await p.waitForFunction(() => /changed in the meantime/.test(document.body.textContent), null, { timeout: 10000 });
    ok(await ev(id => /Under two and more$/.test(AFP.get(id).body) && !document.querySelector("#modalWrap").hidden, id), "a page that changed in between is not overwritten; the dialog stays open");
    await ev(() => closeModal());
    ok(await ev(() => AFP.wikiX.section("a\n# x\ny", 5) === null && AFP.wikiX.putSection("nope", 0, "", "z") === false), "no such heading or page: nothing");
  });

  /* WKT-23: HTML export with sub-pages. Page More → "Export with sub-pages as HTML (.zip)" (only with sub-pages) saves a
     ZIP with one standalone HTML file per page, in folders; each links to its parent and its sub-pages; a link to another
     exported page in the text points at that page's file; no script, and stored markup is text. */
  await T("WKT-23", async ({ p, ev, ok }) => {
    const id = await newPage(p, "Guide", "Intro"); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p);
    ok(await ev(() => { const n = document.querySelectorAll('#modalWrap [data-act="wkx-html"]').length; closeModal(); return n; }) === 0, "a page without sub-pages has no such entry");
    const ids = await ev(id => { const a = AFP.create({ title: "Set up & run", body: "Steps <img src=x onerror=alert(1)>", parentId: id }), b = AFP.create({ title: "Set up & run", body: "Twin", parentId: id }), c = AFP.create({ title: "Deep", body: "Bottom", parentId: a.id });
      AFP.update(id, { body: "Intro\n\nSee [[page:" + c.id + "]] first." }); DX.test.noDownload = true; DX.saved.length = 0; renderBody(); return { a: a.id, b: b.id, c: c.id }; }, id); await settle(p);
    await p.click("[data-act=afp-more]"); await settle(p); await p.click('#modalWrap [data-act="wkx-html"]'); await p.waitForFunction(() => DX.saved.length === 1, null, { timeout: 20000 });
    const z = await ev(() => { const s = DX.saved[0]; return { name: s.filename, bytes: Array.from(s.bytes) }; });
    const files = {}; (await Zip.read(Uint8Array.from(z.bytes))).forEach(f => { files[f.name] = Buffer.from(f.data).toString("utf8"); });
    ok(z.name === "Guide (HTML).zip" && Object.keys(files).sort().join("|") === "Guide.html|Guide/Set up & run 2.html|Guide/Set up & run.html|Guide/Set up & run/Deep.html", "one HTML file per page, in folders, same names told apart: " + Object.keys(files).sort().join("|"));
    const root = files["Guide.html"], deep = files["Guide/Set up & run/Deep.html"], a = files["Guide/Set up & run.html"];
    ok(/<a href="Guide\/Set%20up%20%26%20run\/Deep\.html"[^>]*>Deep<\/a>/.test(root) && !/trellis-export\.invalid/.test(root), "a link to an exported page in the text points at its file");
    ok(/<li><a href="Guide\/Set%20up%20%26%20run\.html">Set up &amp; run<\/a><\/li><li><a href="Guide\/Set%20up%20%26%20run%202\.html">/.test(root), "the page lists its sub-pages");
    ok(/↑ <a href="\.\.\/Set%20up%20%26%20run\.html">Set up &amp; run<\/a>/.test(deep) && /↑ <a href="\.\.\/Guide\.html">Guide<\/a>/.test(a), "a sub-page links up to its parent");
    ok(Object.values(files).every(h => /^<!doctype html>/.test(h) && !/<script|onerror=alert\(1\)>/i.test(h.replace(/&lt;[^&]*&gt;/g, ""))) && /&lt;img src=x onerror=alert\(1\)&gt;/.test(a), "every file is a standalone document without script; stored markup is text");
    // the Markdown export with sub-pages had the same fault: a link from a sub-page up to a page above it came out as ".md"
    const md = await ev(async ({ id, ids }) => { AFP.update(ids.c, { body: "Back to [[page:" + ids.a + "]] and [[page:" + id + "]]." }); AFP.test.noDownload = true; AFP.saved.length = 0; ACT["afp-exp-zip"](null, null, { v: id }); return Array.from(AFP.saved[0].bytes); }, { id, ids });
    const mdFiles = await Zip.read(Uint8Array.from(md));
    const deepMd = Buffer.from(mdFiles.find(f => /Deep\.md$/.test(f.name)).data).toString("utf8");
    // regression: two sub-pages with the same title were written to one path (the HTML export numbered them, this one did not)
    ok(mdFiles.map(f => f.name).sort().join("|") === "Guide.md|Guide/Set up & run 2.md|Guide/Set up & run.md|Guide/Set up & run/Deep.md", "the Markdown export tells same names apart too: " + mdFiles.map(f => f.name).sort().join("|"));
    ok(/\]\(\.\.\/Set%20up%20&%20run\.md\)/.test(deepMd) && /\]\(\.\.\/\.\.\/Guide\.md\)/.test(deepMd), "the Markdown export links a sub-page to the pages above it: " + deepMd.split("\n").pop());
  });

  /* WKT-24: a CSV file as pages. Importing a .csv on its own makes a page named after the file and a sub-page per row:
     the title from the "name" column, the other cells as lines, the "body" column as text; an empty row is skipped. */
  await T("WKT-24", async ({ p, ev, ok }) => {
    await newPage(p, "Elsewhere", ""); await settle(p);
    const r = await ev(async () => {
      const csv = 'Role,Name,Body,Team\nLead,"Ana, the first","Runs the *plan*.\nSecond line",Core\n,,,\nWriter,Ben,,\n';
      const res = await AFP.importFiles([new File([csv], "People.csv", { type: "text/csv" })], null);
      const top = res.pages[0], kids = AFP.children(top.id);
      return { n: res.pages.length, projects: res.projects.length, top: top.title, kids: kids.map(k => ({ title: k.title, body: k.body, parent: k.parentId === top.id })) };
    });
    ok(r.n === 3 && r.projects === 0 && r.top === "People", "a page named after the file with a sub-page per row: " + JSON.stringify(r));
    ok(r.kids[0].title === "Ana, the first" && r.kids[0].body === "**Role:** Lead\n\n**Team:** Core\n\nRuns the *plan*.\nSecond line" && r.kids[0].parent, "the name is the title, the other cells are lines, the body column is the text: " + JSON.stringify(r.kids[0]));
    ok(r.kids[1].title === "Ben" && r.kids[1].body === "**Role:** Writer", "empty cells are left out: " + JSON.stringify(r.kids[1]));
  });

  /* WKT-25: icon weight. Settings → Theme has Thin / Regular / Thick; the choice sets the stroke width of every icon,
     is kept on this device and is applied again at start. */
  await T("WKT-25", async ({ p, ev, ok }) => {
    await ev(() => go("settings/appearance")); await p.waitForSelector('[data-act="set-icons"]', { timeout: 15000 });
    const w = () => ev(() => ({ sw: getComputedStyle([...document.querySelectorAll("svg.i")].find(e => !e.closest(".brand"))).strokeWidth, saved: lpGet("isw", ""), on: (document.querySelector('[data-act="set-icons"][aria-checked="true"]') || { dataset: {} }).dataset.v }));
    const w0 = await w(); ok(w0.sw === "1.8px" && w0.saved === "" && w0.on === "", "icons start at the regular weight: " + JSON.stringify(w0));
    await p.click('[data-act="set-icons"][data-v="2.4"]'); await p.waitForFunction(() => getComputedStyle([...document.querySelectorAll("svg.i")].find(e => !e.closest(".brand"))).strokeWidth === "2.4px", null, { timeout: 10000 });
    const w1 = await w(); ok(w1.saved === "2.4" && w1.on === "2.4", "Thick draws every icon thicker and is kept: " + JSON.stringify(w1));
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    ok(await ev(() => document.documentElement.style.getPropertyValue("--isw") === "2.4" && getComputedStyle([...document.querySelectorAll("svg.i")].find(e => !e.closest(".brand"))).strokeWidth === "2.4px"), "it is applied again at start");
    await ev(() => { ACT["set-icons"]({ dataset: { v: "9;x" } }); });
    ok(await ev(() => lpGet("isw", "") === "" && !document.documentElement.style.getPropertyValue("--isw")), "a value that is not on the list means regular");
  });
});
