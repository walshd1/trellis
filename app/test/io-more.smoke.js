/* Bear / OneNote import, whole-space Markdown export, CSV as a collection, web clipper, shortcut map file and wallpaper
   (js/io/export-zip.js (start-up part), io-more-core.js, io-look.js), ids IOP-xx, cited in docs/benchmarks/FULL-AFFINE.md (146, 159) and
   FULL-ANYTYPE.md (110, 116, 119, 122, 124). Files go through the real file inputs in Settings and Pages → Import.
   Run: node app/test/io-more.smoke.js */
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const { harness, PNG, APP } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const Zip = require("../js/io/zip.js");
const H = harness("io-more.smoke.js", { lazy: ["importers", "obsidian"] }); // Settings → Data draws their sections (Lazy groups): loaded first, no redraw mid-test
const { T } = H;
const png = Buffer.from(PNG, "base64");
const enc = s => new TextEncoder().encode(s);
const zip = files => Buffer.from(Zip.write(files.map(([name, data]) => ({ name, data: typeof data === "string" ? enc(data) : new Uint8Array(data) }))));
const { lazyIdle } = require("./wait-lib"); // IOP-06
/** Give a file to an input. Settings → Data redraws as its lazy sections arrive, and a file given to an input that a redraw then
 *  replaced is lost (IOP-06: the CSV dialog never came), so wait until no lazy file is loading first. */
const setFile = async (p, sel, name, buffer, mimeType = "application/octet-stream") => { await lazyIdle(p); await p.setInputFiles(sel, { name, mimeType, buffer }); await p.waitForTimeout(1500); };
const unzip = (ev, i = -1) => ev(async i => { const s = DX.saved[i < 0 ? DX.saved.length + i : i]; const ents = await Zip.read(s.bytes); return { name: s.filename, files: Object.fromEntries(ents.map(e => [e.name, /\.(md|json)$/.test(e.name) ? new TextDecoder().decode(e.data) : "<" + e.data.length + " bytes>"])) }; }, i);

H.run(async () => {
  /* IOP-01: a Bear backup (.bear2bk: TextBundles) from Settings → Data: tags (nested, multi-word) become doc tags and file the
     note under nested pages in a "Bear" page; the image in assets/ is kept; a trashed note is skipped; Bear 1 [image:…] works. */
  await T("IOP-01", async ({ p, ev, ok, go }) => {
    const bk = zip([
      ["Trip.textbundle/text.md", "# Trip to Lisbon\n\nPack #travel/europe and #packing list# for the trip.\n\n![](assets/map.png)\n\n```\n#notatag\n```\n"],
      ["Trip.textbundle/info.json", JSON.stringify({ "net.shinyfrog.bear": { creationDate: "2025-03-01T10:00:00Z", trashed: false } })],
      ["Trip.textbundle/assets/map.png", png],
      ["Old.textbundle/text.md", "# Old note\n\nGone #trash"], ["Old.textbundle/info.json", JSON.stringify({ "net.shinyfrog.bear": { trashed: true } })],
      ["Legacy.textbundle/text.markdown", "# Legacy\n\n[image:ABC/pic.png] #work"], ["Legacy.textbundle/assets/pic.png", png],
    ]);
    await go("settings/data");
    await setFile(p, '#viewBody input[data-act-change="iop-bear"]', "Bear.bear2bk", bk, "application/zip");
    const r = await ev(() => { const pg = AFP.pages(); const by = t => pg.find(x => x.title === t); const trip = by("Trip to Lisbon"); const eu = trip && AFP.get(trip.parentId); const tr = eu && AFP.get(eu.parentId); const root = tr && AFP.get(tr.parentId);
      return { trip: trip && trip.body, tags: trip ? DocsOrg.tagsOf(trip) : [], chain: [eu && eu.title, tr && tr.title, root && root.title], old: !!by("Old note"), leg: (by("Legacy") || {}).body, legParent: by("Legacy") && AFP.get(by("Legacy").parentId).title, imp: trip && trip.importId, created: trip && trip.createdAt }; });
    ok(r.trip && /!\[\]\(data:image\/png;base64,/.test(r.trip) && !/^# Trip/m.test(r.trip), "the note keeps its image and its first heading is the title: " + JSON.stringify((r.trip || "").slice(0, 60)));
    ok(r.chain.join("/") === "europe/travel/Bear", "filed under its first tag as nested pages in Bear: " + r.chain.join("/"));
    ok(["europe", "packing list", "travel/europe"].every(t => r.tags.includes(t)) && !r.tags.includes("notatag"), "tags (nested and multi-word; not in code): " + r.tags.join(", "));
    ok(!r.old, "a trashed note is skipped");
    ok(/!\[\]\(data:image\/png/.test(r.leg || "") && r.legParent === "work", "Bear 1 [image:…] syntax and a one-level tag");
    ok(/^bear:/.test(r.imp || "") && r.created === Date.parse("2025-03-01T10:00:00Z"), "importId (images held) and the creation date");
  });

  /* IOP-02: a TextPack through Pages → Import (the importer registry), and plain Bear Markdown from Settings. */
  await T("IOP-02", async ({ p, ev, ok, go }) => {
    await go("pages"); await p.click('#viewHead [data-act="afp-import"], #viewBody [data-act="afp-import"]'); await settle(p);
    await setFile(p, "#modalWrap input[type=file]", "Ideas.textpack", zip([["text.md", "# Ideas\n\nA #idea worth keeping."], ["info.json", "{}"]]), "application/zip");
    ok(await ev(() => { const x = AFP.pages().find(y => y.title === "Ideas"); return !!x && DocsOrg.tagsOf(x).includes("idea") && AFP.get(x.parentId).title === "idea"; }), "a .textpack from Pages → Import becomes a tagged page");
    await go("settings/data");
    await setFile(p, '#viewBody input[data-act-change="iop-bear"]', "Shopping.md", Buffer.from("# Shopping\n\n- milk #home\n"), "text/markdown");
    ok(await ev(() => !!AFP.pages().find(y => y.title === "Shopping" && /milk/.test(y.body))), "a Bear Markdown export imports too");
  });

  /* IOP-03: OneNote: a Single File Web Page (.mht, quoted-printable HTML + base64 image by Content-Location) is unpacked and
     imported sanitised; its remote image is held in the page (no request) until clicked. */
  await T("IOP-03", async ({ p, ev, ok, go }) => {
    const reqs = []; await p.route("https://cdn.example.net/**", r => { reqs.push(r.request().url()); r.abort(); });
    const mht = ["MIME-Version: 1.0", 'Content-Type: multipart/related; boundary="----=_NextPart_01"', "", "------=_NextPart_01", "Content-Location: file:///C:/x/Meeting.htm", "Content-Transfer-Encoding: quoted-printable", 'Content-Type: text/html; charset="utf-8"', "",
      "<html><head><title>Team meeting</title><script>window.__pwn=3D1</script></head><body><h1>Team meeting</h1><p style=3D\"color:red\">Agenda: caf=C3=A9 budget, a very long line that is =", "wrapped</p><img src=3D\"Meeting_files/image001.png\"><img src=3D\"https://cdn.example.net/logo.png\" alt=3D\"logo\"></body></html>", "",
      "------=_NextPart_01", "Content-Location: file:///C:/x/Meeting_files/image001.png", "Content-Transfer-Encoding: base64", "Content-Type: image/png", "", PNG, "", "------=_NextPart_01--", ""].join("\r\n");
    await go("settings/data");
    await setFile(p, '#viewBody input[data-act-change="iop-onenote"]', "Meeting.mht", Buffer.from(mht), "multipart/related");
    const r = await ev(() => { const x = AFP.pages().find(y => y.title === "Team meeting"); return x && { id: x.id, body: x.body, imp: x.importId }; });
    ok(r && /café budget, a very long line that is wrapped/.test(r.body) && /!\[[^\]]*\]\(data:image\/png;base64,/.test(r.body), "text (quoted-printable, UTF-8) and the embedded picture: " + JSON.stringify(r && r.body.slice(0, 80)));
    ok(!/script|color:red/.test(r.body) && await ev(() => !window.__pwn), "scripts and styles are dropped");
    ok(/^onenote:/.test(r.imp || ""), "marked as imported");
    await go("page-" + r.id); await settle(p);
    const held = await ev(() => ({ ph: document.querySelectorAll('#viewBody [data-act="rtc-img-load"]').length, live: [...document.querySelectorAll("#viewBody img")].filter(i => /cdn\.example\.net/.test(i.getAttribute("src") || "")).length }));
    ok(held.ph >= 1 && held.live === 0 && reqs.length === 0, "the remote image is held (no request): " + JSON.stringify(held) + " " + reqs.length);
  });

  /* IOP-04: whole-space Markdown export: folders by type, front matter with properties, relative links, attached files. */
  await T("IOP-04", async ({ p, ev, ok, go }) => {
    await ev(() => {
      const a = AFP.create({ title: "Alpha" }); const b = AFP.create({ title: "Beta", body: "See [[page:" + a.id + "|Alpha]] and ![dot](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==)" });
      const f = OM.createProp({ name: "Stage", ptype: "text" }); OM.setVal("pages", b.id, f.id, "Draft");
      const pj = createProject({ name: "Garden" }); const t = createTask({ title: "Plant roses", projectId: pj.id, status: "next" });
      updateTask(t.id, { attachments: [{ id: "att1", name: "plan.txt", type: "text/plain", data: "data:text/plain;base64,aGVsbG8=" }] });
    });
    await go("settings/data"); const had = await ev(() => DX.saved.length); await p.click('#viewBody [data-act="iop-exp"]');
    await p.waitForFunction(n => DX.saved.length > n, had, { timeout: 20000 }).catch(() => {}); // the ZIP is built asynchronously: wait for the saved file, not a fixed time
    const z = await unzip(ev); const names = Object.keys(z.files);
    ok(/^trellis-space-.*\.zip$/.test(z.name), "a ZIP is saved: " + z.name);
    const beta = names.find(n => /\/Beta\.md$/.test(n)); const task = names.find(n => /\/Plant roses\.md$/.test(n)); const proj = names.find(n => /\/Garden\.md$/.test(n));
    ok(beta && task && proj && beta.split("/")[0] !== task.split("/")[0] && task.split("/")[0] !== proj.split("/")[0], "one file per object, a folder per type: " + [beta, task, proj].join(" | "));
    const bt = z.files[beta]; ok(/^---\nid: "/.test(bt) && /"Stage": "Draft"/.test(bt) && /\[Alpha\]\(Alpha\.md\)/.test(bt), "front matter with the property, mention as a relative link: " + JSON.stringify(bt.slice(0, 300)));
    ok(/!\[dot\]\(\.\.\/files\/[^)]+\.png\)/.test(bt) && names.some(n => /^files\/.+\.png$/.test(n)), "data: images become files with relative links");
    const tt = z.files[task]; ok(/project: "\.\.\/[^"]+\/Garden\.md"/.test(tt) && /\[plan\.txt\]\(\.\.\/files\/[^)]+plan\.txt\)/.test(tt) && names.some(n => /plan\.txt$/.test(n)), "a task links its project and its attached file: " + JSON.stringify(tt.slice(0, 400)));
    ok(/\[ \] \[Plant roses\]\(\.\.\/[^)]+\)/.test(z.files[proj]), "the project lists its tasks as links");
  });

  /* IOP-05: CSV → collection: header row, guessed property types (number, date, checkbox, URL, select), a type changed by hand,
     preview, then objects with values in a new collection with a grid view of the columns. */
  await T("IOP-05", async ({ p, ev, ok, go }) => {
    const csv = "Name;Price;Due;Done;Link;Colour;Notes\nApple;1,5;03/04/2026;yes;https://a.example;red;crisp\nBanana;2;13/04/2026;no;https://b.example;yellow;soft\nCherry;3,25;20/04/2026;yes;https://c.example;red;small\nDate;4;21/04/2026;no;https://d.example;red;sweet\n";
    await go("settings/data");
    await setFile(p, '#viewBody input[data-act-change="iop-csv"]', "Fruit.csv", Buffer.from(csv), "text/csv");
    const g = await ev(() => IOP.csv.st.cols.map(c => c.ptype));
    ok(g.join(",") === "text,number,date,checkbox,url,select,text", "types guessed: " + g.join(","));
    ok(await ev(() => document.querySelectorAll("#modalWrap .iop-prev tbody tr").length === 4), "a preview of the rows");
    await p.selectOption('#modalWrap select[data-act-change="iop-csv-pt"][data-i="6"]', "multi"); await settle(p);
    await p.click('#modalWrap [data-act="iop-csv-go"]'); await settle(p);
    const r = await ev(() => { const L = IOP.test.lastCsv; const c = AFP.get(L.coll); const ps = L.props.map(id => OM.prop(id)); const ap = AFP.pages().find(x => x.title === "Apple");
      return { coll: c.title, members: (c.members || []).length, cols: c.views[0].cols, kind: c.views[0].kind, types: ps.map(x => x.type), vals: L.props.map(id => (ap.cf || {})[id]), opts: ps[4].options.map(o => o.name), route: S.route }; });
    ok(r.coll === "Fruit" && r.members === 4 && r.kind === "grid" && r.cols.length === 7, "a collection with the 4 objects and a grid view of every column: " + JSON.stringify(r));
    ok(r.types.join(",") === "number,date,checkbox,url,select,multi", "properties created with their types");
    ok(r.vals[0] === 1.5 && r.vals[1] === "2026-04-03" && r.vals[2] === true && r.vals[3] === "https://a.example" && r.opts.join(",") === "red,yellow", "values parsed (decimal comma, day-first date, select options): " + JSON.stringify(r.vals));
    ok(/^coll-/.test(r.route), "the collection opens");
  });

  /* IOP-06: transpose and no header row: each column of the file becomes an object. */
  await T("IOP-06", async ({ p, ev, ok, go }) => {
    await go("settings/data");
    await setFile(p, '#viewBody input[data-act-change="iop-csv"]', "Wide.csv", Buffer.from("Name,Ann,Bob\nAge,31,42\n"), "text/csv");
    await p.waitForSelector('#modalWrap input[data-act-change="iop-csv-tr"]', { timeout: 10000 });
    await p.click('#modalWrap input[data-act-change="iop-csv-tr"]'); await settle(p);
    ok(await ev(() => IOP.csv.st.cols.map(c => c.name).join(",") === "Name,Age"), "transposed: Name and Age are the columns");
    await p.click('#modalWrap input[data-act-change="iop-csv-hdr"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#modalWrap .iop-prev tbody tr").length === 3), "without a header row the first row is data too");
    await p.click('#modalWrap input[data-act-change="iop-csv-hdr"]'); await settle(p);
    await p.click('#modalWrap [data-act="iop-csv-go"]'); await settle(p);
    ok(await ev(() => { const L = IOP.test.lastCsv; return L.objects.length === 2 && AFP.get(L.objects[1]).title === "Bob" && AFP.get(L.objects[1]).cf[L.props[0]] === 42; }), "two objects, Bob is 42");
  });

  /* IOP-07: web clipper end to end: the bookmarklet from Settings runs on a page, opens the app, posts the selection; the app
     sanitises it, makes links absolute, holds images, and saves an object of the chosen type in a new collection. */
  await T("IOP-07", async ({ p, ev, ok, go }) => {
    await go("settings/data"); await settle(p);
    const bm = await ev(() => { const a = document.querySelector('#viewBody a.spv-bm-link[data-act="iop-bm"]'); return a && a.getAttribute("href"); });
    ok(bm && bm.startsWith("javascript:(function(){var u="), "the bookmarklet link survives the sanitiser");
    { // the app opened from a folder with a quote in its name: its address has %22, which a browser decodes once before running a bookmarklet
      const odd = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "iop-q-")), 'a"b'); fs.symlinkSync(path.dirname(require("url").fileURLToPath(APP)), odd);
      const q = await p.context().newPage(); await q.goto("file://" + path.dirname(odd) + "/a%22b/index.html"); await q.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
      await q.evaluate(() => go("settings/data")); await q.waitForSelector('#viewBody a.spv-bm-link[data-act="iop-bm"]', { state: "attached", timeout: 15000 });
      const codes = await q.evaluate(() => [document.querySelector('#viewBody a.spv-bm-link[data-act="iop-bm"]').getAttribute("href"), spvChecklist._h.bookmarkletCode()]);
      const runs = c => { const code = decodeURIComponent(c.replace(/^javascript:/, "")); try { new (require("vm").Script)(code); } catch (e) { return false; } return code.includes('/a%22b/index.html"'); };
      ok(codes.every(runs), "a %22 in the app's own address stays an address in both bookmarklets: " + codes.map(c => c.slice(0, 120)).join(" | ")); await q.close();
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iop-")); const src = path.join(dir, "article.html");
    fs.writeFileSync(src, `<!doctype html><html><head><title>Bird news</title></head><body><nav>menu</nav><article><h2>Swifts are back</h2><p>They arrived <b>early</b>, see <a href="/more">more</a>.</p><img src="pics/swift.jpg" alt="swift"><script>window.__x=1</script><p onclick="alert(1)">End.</p></article></body></html>`);
    const ctx = p.context(); await ctx.route(/^https?:\/\//, r => r.abort());
    const sp = await ctx.newPage(); await sp.goto("file://" + src);
    const popP = ctx.waitForEvent("page");
    await sp.evaluate(() => { const o = window.open; window.open = (...a) => { window.__u = a[0]; return (window.__w = o.apply(window, a)); }; }); // keeps the window to try a swap below
    await sp.evaluate(code => { (0, eval)(decodeURIComponent(code.replace(/^javascript:/, ""))); }, bm);
    const pop = await popP; pop.errs = []; pop.on("pageerror", e => pop.errs.push(e.message));
    await pop.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
    await pop.waitForSelector('#modalWrap form[data-form="iop-clip"]', { timeout: 8000 }); await pop.waitForTimeout(400);
    const pv = await pop.evaluate(() => ({ url: location.search, prev: document.querySelector("#modalWrap .iop-clipv").innerHTML, title: document.querySelector('#modalWrap input[name="title"]').value }));
    ok(pv.title === "Bird news" && pv.url === "", "the dialog has the page title; the query is cleared");
    ok(/#clip=[a-z0-9]{16,}$/.test(await sp.evaluate(() => window.__u)) && await pop.evaluate(() => !/clip=/.test(location.href) && /Sent by the page at file:\/\//.test(document.querySelector("#modalWrap [data-iop-from]").textContent)), "the bookmarklet passes a nonce in the fragment (cleared at once); the dialog names the sender's origin");
    await sp.evaluate(() => { const n = /#clip=(.+)$/.exec(window.__u)[1]; window.__w.postMessage({ trellisClip: { title: "Swapped", url: "https://evil.example/", html: "<p>Swapped text</p>", n } }, "*"); }); await pop.waitForTimeout(500);
    ok(await pop.evaluate(() => IOPS.clip.title === "Bird news" && !/Swapped/.test(document.querySelector("#modalWrap .iop-clipv").innerHTML)), "a second message (even with the nonce) can't swap the clip before Save");
    ok(/Swifts are back/.test(pv.prev) && !/<img[^>]+src="file:/.test(pv.prev) && !/menu/.test(pv.prev), "the preview shows the article, not the menu, images not loaded");
    await pop.selectOption('#modalWrap select[name="coll"]', "+"); await pop.click('#modalWrap form[data-form="iop-clip"] button.primary'); await pop.waitForTimeout(600);
    const r = await pop.evaluate(() => { const L = IOP.test.lastClip; const pg = AFP.get(L.id); const src = OM.prop("sp-source"); return { body: pg.body, imp: pg.importId, src: (pg.cf || {})[src.id], inColl: DocsOrg.memberIds(AFP.get(L.coll)).includes(L.id), route: S.route }; });
    ok(/## Swifts are back/.test(r.body) && /\*\*early\*\*/.test(r.body), "Markdown of the article: " + JSON.stringify(r.body.slice(0, 120)));
    ok(!/script|onclick|__x/.test(r.body) && !(await pop.evaluate(() => window.__x)), "scripts and handlers are gone");
    ok(/\[more\]\(file:/.test(r.body) === false && !/pics\/swift/.test(r.body), "relative links and images without an http(s) page address are dropped, not kept as file links");
    ok(/^clip:/.test(r.imp) && r.inColl && /^page-/.test(r.route), "saved as a page with importId, in the new collection, opened: " + JSON.stringify([r.imp, r.inColl, r.route, r.src]));
    if (pop.errs.length) throw new Error("popup errors: " + pop.errs.join(" | "));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /* IOP-07b (security review v80): another site opening the app with ?clip=1 can't post content: without the nonce of the
     bookmarklet, or with the wrong one, its message is ignored and only the address's title and link arrive. */
  await T("IOP-07b", async ({ p, ok }) => {
    const ctx = p.context(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iop-")); const src = path.join(dir, "evil.html"); fs.writeFileSync(src, "<!doctype html><title>Evil</title><p>x</p>");
    for (const frag of ["", "#clip=aaaaaaaaaaaaaaaaaaaa"]) {
      const ev2 = await ctx.newPage(); await ev2.goto("file://" + src);
      const popP = ctx.waitForEvent("page");
      await ev2.evaluate(([app, frag]) => { const w = window.open(app + "?clip=1&ct=Hello" + frag, "_blank"); addEventListener("message", m => { if (m.source === w && m.data === "trellis-clip-ready") w.postMessage({ trellisClip: { title: "Planted", url: "https://evil.example/", html: "<p>Planted text</p>", n: "bbbbbbbbbbbbbbbbbbbb" } }, "*"); }); }, [APP.replace(/#.*$/, ""), frag]);
      const pop = await popP; await pop.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });
      await pop.waitForSelector('#modalWrap form[data-form="iop-clip"]', { timeout: 8000 }); await pop.waitForTimeout(500);
      ok(await pop.evaluate(() => !/Planted/.test(document.querySelector("#modalWrap").innerHTML) && !IOPS.clip.html && document.querySelector('#modalWrap input[name="title"]').value === "Hello"), "a message without the bookmarklet's nonce is ignored" + (frag ? " (wrong nonce)" : " (no nonce)"));
      await pop.close(); await ev2.close();
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /* IOP-08: clip Markdown against an https address: absolute links, remote image kept as an image (held when shown). */
  await T("IOP-08", async ({ ev, ok }) => {
    const md = await ev(() => IOPS.core().then(m => m.clipMd('<h1>T</h1><p>Read <a href="/a/b">this</a> <img src="/i.png" alt="pic"><img src="javascript:alert(1)"></p><iframe src="https://x.example"></iframe>', "https://news.example/story/1")));
    ok(/\[this\]\(https:\/\/news\.example\/a\/b\)/.test(md) && /!\[pic\]\(https:\/\/news\.example\/i\.png\)/.test(md) && !/javascript|iframe/.test(md), "links and images resolved, bad ones dropped: " + JSON.stringify(md));
  });

  /* IOP-09: shortcut map: export, then import a file with an unknown action and a clash; the clash is shown before it applies. */
  await T("IOP-09", async ({ p, ev, ok, go }) => {
    await ev(() => { S.settings.keyMap = { star: "Alt+i" }; saveSettings(); });
    await go("settings/keyboard"); await p.click('#viewBody [data-act="iop-km-exp"]'); await settle(p);
    const f = JSON.parse(await ev(() => DX.saved[DX.saved.length - 1].text));
    ok(f.format === "trellis-shortcuts" && f.keys.star === "Alt+i", "exported JSON with the custom keys");
    await setFile(p, '#viewBody input[data-act-change="iop-km-imp"]', "keys.json", Buffer.from(JSON.stringify({ format: "trellis-shortcuts", version: 1, preset: "standard", keys: { star: "j", nosuch: "q", sync: "Ctrl+Alt+bad key" } })), "application/json");
    const m = await ev(() => document.querySelector("#modalWrap .iop-km") && document.querySelector("#modalWrap .iop-km").innerText);
    ok(m && /nosuch/.test(m) && /sync/.test(m) && /Same key as/.test(m), "unknown action and bad key listed, clash shown: " + JSON.stringify(m));
    await p.click('#modalWrap [data-act="iop-km-apply"]'); await settle(p);
    ok(await ev(() => S.settings.keyMap.star === "j" && !("nosuch" in S.settings.keyMap)), "applied after confirming");
    await setFile(p, '#viewBody input[data-act-change="iop-km-imp"]', "x.json", Buffer.from("[1,2]"), "application/json");
    ok(await ev(() => !document.querySelector("#modalWrap .iop-km") && S.settings.keyMap.star === "j"), "a file that isn't a map changes nothing");
  });

  /* IOP-10: wallpaper: a preset, a colour, a gradient and an uploaded photo behind the whole app; synced key; phone width, dark. */
  await T("IOP-10", async ({ p, ev, ok, go }) => {
    await go("settings/appearance"); await p.click('#viewBody [data-act="iop-wp"]'); await settle(p);
    await p.click('#modalWrap [data-act="iop-wp-set"][data-v="preset:ocean"]'); await settle(p);
    const a = await ev(() => ({ on: document.body.classList.contains("iop-wp"), bg: getComputedStyle(document.body).backgroundImage, set: S.settings.wallpaper.bg, sync: TrellisSyncMerge.SYNC_KEYS.includes("wallpaper") }));
    ok(a.on && /linear-gradient/.test(a.bg) && a.set === "preset:ocean" && a.sync, "the preset is behind the app and the setting syncs: " + JSON.stringify(a));
    await p.click('#modalWrap [data-act="iop-wp-grad"]'); await settle(p);
    ok(await ev(() => /^grad:#[0-9a-f]{6},#[0-9a-f]{6},\d+$/.test(S.settings.wallpaper.bg)), "a gradient");
    await setFile(p, '#modalWrap input[data-act-change="iop-wp-up"]', "sky.png", png, "image/png");
    ok(await ev(() => /^img:/.test(S.settings.wallpaper.bg) && /url\("(blob|data):/.test(document.body.style.getPropertyValue("--iop-wp"))), "an uploaded photo (kept on the device, no remote address)");
    await ev(() => { S.settings.wallpaper = { bg: "url:https://evil.example/x.png" }; render(); });
    await settle(p);
    ok(await ev(() => !document.body.classList.contains("iop-wp")), "a synced value that isn't allowed is ignored");
    await p.click('#modalWrap [data-act="iop-wp-set"][data-v="none"]'); await settle(p);
    ok(await ev(() => !document.body.classList.contains("iop-wp") && S.settings.wallpaper == null), "None removes it");
  }, { width: 400, dark: true });
});
