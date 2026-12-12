/* Pages / objects parity rows (FULL-PLANE 48, 91, 99; FULL-AFFINE 59, 170; FULL-ANYTYPE 73, 86, 98, 103, 131), ids PGS-xx.
   Real mouse and keyboard for the main action of each check. Server side of PGS-48: server/test/publish.test.js PUB-S08.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/pages-parity.smoke.js   (ONLY=PGS-91 runs one). */
"use strict";
const { harness, typeIn, body, newPage, noHScroll } = require("./docs-lib");
const H = harness("pages-parity.smoke.js", { lazy: ["whiteboard"] }); // the whiteboard canvas is a Lazy group
const { T } = H;

H.run(async () => {
  /* PGS-91: named dashboards: create, a grid of Home widgets, resize with buttons, arrow keys and by dragging the corner,
     add a chart widget, rename; kept in settings.dashboards (a synced key) and after a reload; one column at 400 px. */
  for (const width of [1280, 400]) await T("PGS-91" + (width === 400 ? "-narrow" : ""), async ({ p, ev, ok, wait, go }) => {
    await go("dashboards"); await p.waitForSelector('#viewBody form[data-form="pld-new"]', { timeout: 10000 });
    ok(await ev(() => document.querySelector('#side [data-route="dashboards"]') !== null || NAV_EXTRA.some(n => n.route === "dashboards")), "Dashboards is in the sidebar");
    await p.fill('#viewBody form[data-form="pld-new"] input[name="name"]', "Team board"); await p.keyboard.press("Enter"); await wait(400);
    const d = await ev(() => S.settings.dashboards[0]);
    ok(d && d.name === "Team board", "a named dashboard is made and opened");
    ok(await ev(id => S.route === "dash-" + id && document.querySelectorAll("#viewBody .pld-w").length === 2, d.id), "it opens with two widgets on the grid");
    ok(await ev(() => TrellisSync.SYNC_KEYS.includes("dashboards")), "settings.dashboards is a synced settings key");
    if (width === 400) {
      ok(await noHScroll(p), "no horizontal scroll at 400 px");
      const cols = await ev(() => getComputedStyle(document.querySelector("#viewBody .pld-grid")).gridTemplateColumns.split(" ").length);
      ok(cols === 1, "one column at phone width");
      return;
    }
    const w0 = d.widgets[0];
    await p.click(`#viewBody [data-act="pld-w+"][data-v="${w0.id}"]`); await wait(250);
    ok(await ev(id => S.settings.dashboards[0].widgets.find(w => w.id === id).w === 3, w0.id), "Wider makes the widget span 3 columns");
    await p.focus(`#viewBody [data-pld-rz="${w0.id}"]`); await p.keyboard.press("ArrowUp"); await wait(250);
    ok(await ev(id => S.settings.dashboards[0].widgets.find(w => w.id === id).h === 1, w0.id), "the corner handle takes the arrow keys (↑ makes it shorter)");
    const box = await p.locator(`#viewBody [data-pld-rz="${w0.id}"]`).boundingBox();
    await p.mouse.move(box.x + 8, box.y + 8); await p.mouse.down(); await p.mouse.move(box.x - 600, box.y + 340, { steps: 6 }); await p.mouse.up(); await wait(300);
    const wd = await ev(id => S.settings.dashboards[0].widgets.find(w => w.id === id), w0.id);
    ok(wd.w === 1 && wd.h === 3, "dragging the corner resizes on the grid (snapped): " + JSON.stringify([wd.w, wd.h]));
    ok(await ev(id => document.querySelector(`#viewBody [data-pld-w="${id}"]`).style.gridRow === "span 3", w0.id), "the grid shows the new size");
    await p.selectOption('#viewBody select[data-act-change="pld-add"]', "dash"); await wait(300);
    ok(await ev(() => S.settings.dashboards[0].widgets.some(w => w.kind === "dash") && !!document.querySelector("#viewBody .pld-w .plr-dctl")), "a chart widget bound to items is added (reusing the Home chart)");
    const chartId = await ev(() => S.settings.dashboards[0].widgets.find(w => w.kind === "dash").id);
    await p.selectOption(`#viewBody [data-act-change="plr-d-set"][data-w="${chartId}"][data-k="chart"]`, "pie"); await wait(250);
    ok(await ev(id => S.settings.dashboards[0].widgets.find(w => w.id === id).chart === "pie", chartId), "its chart settings save on the dashboard widget");
    await p.click(`#viewBody [data-act="pld-mv-r"][data-v="${w0.id}"]`); await wait(250);
    ok(await ev(id => S.settings.dashboards[0].widgets[1].id === id, w0.id), "→ moves a widget later on the grid");
    await p.fill('#viewBody form[data-form="pld-ren"] input[name="name"]', "Ops board"); await p.keyboard.press("Enter"); await wait(300);
    ok(await ev(() => S.settings.dashboards[0].name === "Ops board"), "the dashboard can be renamed");
    await ev(() => { if (window.flushPendingWrites) flushPendingWrites(); }); await wait(300);
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await wait(500);
    ok(await ev(() => (S.settings.dashboards || []).length === 1 && S.settings.dashboards[0].widgets.length === 3 && S.settings.dashboards[0].name === "Ops board"), "the layout is kept after a reload");
  }, { width });

  /* PGS-99: Your work: assigned (free-text name and a member id both count), created by me, subscribed, counts, activity. */
  await T("PGS-99", async ({ p, ev, ok, wait, go }) => {
    await ev(() => {
      S.settings.myName = "Sam"; saveSettings();
      TrellisSpaces.list = () => [{ memberId: "m0123456789abcdef", wsId: "spx" }]; // a shared space this device belongs to (its member id)
      const mk = (title, who, f) => { const t = createTask({ title, status: "next" }); updateTask(t.id, Object.assign({ assignees: who, assignee: who[0] || null, subscribed: false }, f || {})); return t; };
      mk("Named for Sam", ["Sam"]); mk("Member-id assignment", ["m0123456789abcdef"], { createdBy: "Lee" });
      mk("Someone else's", ["Lee"], { createdBy: "Lee" }); mk("Watching this", ["Lee"], { subscribed: true, createdBy: "Lee" });
      mk("Overdue one", ["Sam"], { due: "2026-11-01" });
    });
    await go("your-work"); await p.waitForSelector("#viewBody .pld-name", { timeout: 10000 }); await wait(200);
    const rows = () => ev(() => [...document.querySelectorAll("#viewBody .row .row-title")].map(x => x.textContent.trim()));
    let r = await rows();
    ok(r.some(x => /Named for Sam/.test(x)) && r.some(x => /Member-id assignment/.test(x)) && !r.some(x => /Someone else/.test(x)), "Assigned lists items assigned by name and by member id: " + r.join(" | "));
    ok(await ev(() => /Sam/.test(document.querySelector("#viewBody .pld-name").textContent) && document.querySelectorAll("#viewBody .pld-stat").length === 5), "the page shows who you are and five counts");
    ok(await ev(() => document.querySelectorAll("#viewBody .pld-stat b")[3].textContent === "1"), "Overdue counts the overdue item");
    await p.click('#viewBody [data-act="pld-tab"][data-v="subscribed"]'); await wait(250);
    r = await rows(); ok(r.some(x => /Watching this/.test(x)), "Subscribed lists subscribed items");
    await p.click('#viewBody [data-act="pld-tab"][data-v="created"]'); await wait(250);
    r = await rows(); ok(r.some(x => /Named for Sam/.test(x)) && !r.some(x => /Someone else/.test(x)), "Created by me lists my items only");
    await p.click('#viewBody [data-act="pld-tab"][data-v="activity"]'); await wait(250);
    ok(await ev(() => document.querySelectorAll("#viewBody .pld-act .row").length >= 3), "Recent activity lists what I did");
    ok(await ev(() => PlaneDash.mine({ assignees: [{ id: "m0123456789abcdef", name: "Sam B" }] }) && !PlaneDash.mine({ assignees: ["Lee"] })), "assignees read through one helper: names, member ids and {id, name} objects");
  });

  /* PGS-73: block selection: align centre / right, and move the selected blocks to another page. */
  await T("PGS-73", async ({ p, ev, ok, wait }) => {
    const target = await ev(() => { const t = AFP.create({ title: "Archive page", body: "Old text" }); W9P.flush(); return t.id; });
    const pid = await newPage(p, "Blocks", "Alpha\n\nBeta\n\nGamma\n\nDelta");
    await p.click("#viewBody .afp-seg [contenteditable=true] p >> nth=0"); await wait(100);
    await p.keyboard.press("Escape"); await p.keyboard.press("Shift+ArrowDown"); await wait(150);
    await p.click('#dxk-btb [data-bx="al-center"]'); await wait(400);
    let b = await body(p, pid);
    ok(/^Alpha <!-- align:center -->$/m.test(b) && /^Beta <!-- align:center -->$/m.test(b) && !/Gamma <!--/.test(b), "Align centre aligns the selected blocks: " + JSON.stringify(b));
    await p.click("#viewBody .afp-seg [contenteditable=true] p >> nth=2"); await wait(100);
    await p.keyboard.press("Escape"); await p.keyboard.press("Shift+ArrowDown"); await wait(150);
    await p.click('#dxk-btb [data-bx="move"]'); await wait(400);
    await p.keyboard.type("Archive", { delay: 20 }); await wait(200);
    await p.click(`#modalWrap [data-act="pgx-move-to"][data-v="${target}"]`); await wait(500);
    b = await body(p, pid); const t = await body(p, target);
    ok(!/Gamma|Delta/.test(b) && /Alpha/.test(b), "the moved blocks left this page: " + JSON.stringify(b));
    ok(/^Old text\n\nGamma\n\nDelta$/.test(t), "and were added at the end of the other page: " + JSON.stringify(t));
  });

  /* PGS-86: a search result opens its related objects (links to and from it). */
  await T("PGS-86", async ({ p, ev, ok, wait, go }) => {
    await ev(() => { const a = AFP.create({ title: "Garden plan", body: "Beds and compost" }); const b = AFP.create({ title: "Seed list", body: "for [[page:" + a.id + "|Garden plan]]" }); void b; W9P.flush(); });
    await go("inbox"); await p.fill("#search", "compost"); await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .w11s-hit .w11s-rel")), "each note / page result has a Related objects button");
    await p.click("#viewBody .w11s-hit .w11s-rel"); await wait(500);
    const txt = await ev(() => document.querySelector("#modalWrap").innerText);
    ok(/Related to Garden plan/.test(txt) && /Seed list/.test(txt), "it opens the related objects of that result: " + txt.replace(/\s+/g, " ").slice(0, 120));
  });

  /* PGS-98: a workspace's icon, description and homepage; the homepage opens when you switch to it. */
  await T("PGS-98", async ({ p, ev, ok, wait, go }) => {
    const ids = await ev(() => { const w = OrgWs.add("Work"); OrgWs.switchTo(w.id); const pg = AFP.create({ title: "Work hub", body: "Start here" }); W9P.flush(); OrgWs.switchTo("default"); return { ws: w.id, pg: pg.id }; });
    await go("settings/data"); await p.waitForSelector(`[data-act="ox-ws-meta"][data-v="${ids.ws}"]`, { timeout: 10000 });
    await p.click(`[data-act="ox-ws-meta"][data-v="${ids.ws}"]`); await wait(500);
    await p.fill('#modalWrap input[name="icon"]', "🚀"); await p.fill('#modalWrap textarea[name="desc"]', "Client work and invoices");
    await p.selectOption('#modalWrap select[name="home"]', "page-" + ids.pg); await p.click('#modalWrap button.primary'); await wait(300);
    const w = await ev(id => S.settings.workspaces.find(x => x.id === id), ids.ws);
    ok(w.icon === "🚀" && w.desc === "Client work and invoices" && w.home === "page-" + ids.pg, "icon, description and homepage are kept on the workspace entry: " + JSON.stringify(w));
    ok(await ev(() => [...document.querySelectorAll('select[data-act-change="ox-ws-switch"] option')].some(o => o.textContent === "🚀 Work")), "the switcher shows the icon");
    await go("inbox"); await p.selectOption('select[data-act-change="ox-ws-switch"]', ids.ws); await wait(500);
    ok(await ev(pg => S.route === "page-" + pg, ids.pg), "switching to the workspace opens its homepage");
  });

  /* PGS-103: a generated 12-word recovery phrase (BIP-39 English list, checked), shown once, confirmed by re-entry, turns on
     sync encryption with the same PBKDF2 path; restore checks the checksum; the phrase is never stored. */
  await T("PGS-103", async ({ p, ev, ok, wait }) => {
    await ev(async () => { await lzJS("security/recovery-phrase"); return 1; }); await wait(100);
    const sha = await ev(async () => { const b = new TextEncoder().encode(RecoveryPhrase.WORDS.join("\n") + "\n"); return [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join(""); });
    ok(sha === "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda", "the wordlist is exactly the BIP-39 English list (SHA-256)");
    ok(await ev(async () => (await RecoveryPhrase.bytesToWords(new Uint8Array(16).fill(0x7f))).join(" ") === "legal winner thank year wave sausage worth useful legal winner thank yellow"), "the encoding matches the BIP-39 test vector");
    await ev(() => RecoveryPhrase.open("new")); await wait(300);
    const words = await ev(() => [...document.querySelectorAll("#modalWrap .rp-grid li")].map(x => x.textContent.trim()));
    ok(words.length === 12 && await ev(ws => ws.every(w => RecoveryPhrase.WORDS.includes(w)), words), "12 words from the list are shown: " + words.join(" "));
    await p.click('#modalWrap [data-act="rp-next"]'); await wait(200);
    ok(await ev(() => !document.querySelector("#modalWrap .rp-grid")), "after “I've written it down” the words are no longer shown");
    await p.fill("#modalWrap .rp-in", words.slice().reverse().join(" ")); await p.click("#modalWrap button.primary");
    // the check is async (it derives and compares): wait for the error to be drawn instead of reading it after a fixed 300 ms
    await p.waitForFunction(() => { const e = document.querySelector("#modalWrap .afa-err"); return !!(e && e.textContent.trim()); }, null, { timeout: 10000 }).catch(() => {});
    ok(await ev(() => { const e = document.querySelector("#modalWrap .afa-err"); return !!e && /out of order|isn't the phrase/.test(e.textContent) && !SyncEnc.state().on; }), "a wrong order is refused and nothing is turned on");
    await p.fill("#modalWrap .rp-in", words.map(w => w.slice(0, 4)).join(" ")); await p.click("#modalWrap button.primary"); await wait(1500);
    ok(await ev(() => SyncEnc.state().on && SyncEnc.state().unlocked), "typing the words back (first four letters) turns encryption on with keys derived");
    const stored = await ev(() => JSON.stringify(localStorage) + JSON.stringify(TrellisStorage.meta.get("syncEnc", {})));
    ok(!stored.includes(words.join(" ")), "the joined phrase is nowhere in storage");
    await ev(() => SyncEnc.lock()); await wait(100);
    await ev(() => RecoveryPhrase.open("restore")); await wait(200);
    // a swapped word keeps a valid 4-bit checksum 1 time in 16: take the first replacement the checksum really refuses
    const bad = await ev(async ws => { for (const w of RecoveryPhrase.WORDS) { if (w === ws[3]) continue; const b = ws.slice(); b[3] = w; try { await RecoveryPhrase.wordsToBytes(b.join(" ")); } catch (e) { return b; } } return null; }, words);
    await p.fill("#modalWrap .rp-in", bad.join(" ")); await p.click("#modalWrap button.primary");
    // the restore dialog may still be drawing on a busy machine: wait for its error line (CI read it before it existed)
    ok(await p.waitForFunction(() => { const e = document.querySelector("#modalWrap .afa-err"); return !!e && /wrong or out of order/.test(e.textContent); }, null, { timeout: 10000 }).then(() => true, () => false), "a mistyped word is caught by the checksum before anything is derived");
    await p.fill("#modalWrap .rp-in", words.join("  ").toUpperCase()); await p.click("#modalWrap button.primary"); await wait(1500);
    ok(await ev(() => SyncEnc.state().unlocked), "the phrase restores (unlocks) encryption on this device");
  });

  /* PGS-131: featured properties under the title, for one object or for every object of its type. */
  await T("PGS-131", async ({ p, ev, ok, wait }) => {
    const ids = await ev(() => { const pr = OM.createProp({ name: "Budget", ptype: "number" }); const a = AFP.create({ title: "Project brief", body: "x" }); const b = AFP.create({ title: "Second brief", body: "y" }); OM.patchRec("pages", a.id, { lprops: [pr.id] }); OM.setVal("pages", a.id, pr.id, 42); OM.patchRec("pages", b.id, { lprops: [pr.id] }); OM.setVal("pages", b.id, pr.id, 7); W9P.flush(); go("page-" + a.id); return { pr: pr.id, a: a.id, b: b.id }; });
    await wait(500);
    await p.click(`#viewBody [data-act="om-feat-pick"][data-id="${ids.a}"]`); await wait(500);
    await p.check(`#modalWrap input[name="p"][value="${ids.pr}"]`); await p.check('#modalWrap input[name="s"][value="o"]'); await p.click("#modalWrap button.primary"); await wait(600);
    ok(await ev(() => /Budget\s*42/.test((document.querySelector("#viewBody .om-feat") || {}).textContent || "")), "the featured property shows under the title with its value");
    ok(await ev(id => JSON.stringify(AFP.get(id).featured) !== "[]" && Array.isArray(AFP.get(id).featured), ids.a), "kept on the object (featured)");
    await ev(id => go("page-" + id), ids.b); await wait(500);
    ok(await ev(() => !document.querySelector("#viewBody .om-feat")), "another page of the type shows none yet");
    await p.click(`#viewBody [data-act="om-feat-pick"][data-id="${ids.b}"]`); await wait(500);
    await p.check(`#modalWrap input[name="p"][value="${ids.pr}"]`); await p.check('#modalWrap input[name="s"][value="t"]'); await p.click("#modalWrap button.primary"); await wait(600);
    ok(await ev(() => /Budget\s*7/.test((document.querySelector("#viewBody .om-feat") || {}).textContent || "")), "chosen for every Page: it shows on this page");
    ok(await ev(() => (OM.typeRecPeek("page") || {}).featured.length === 1), "kept on the type");
  });

  /* PGS-59: Page mode shows the board's own notes after the page's text, in page order, editable in place; a note can be
     hidden from Page mode. */
  await T("PGS-59", async ({ p, ev, ok, wait }) => {
    const pid = await ev(() => { const pg = AFP.create({ title: "Board doc", body: "Intro text" }); AFP.update(pg.id, { mode: "doc", edgeless: [{ id: "n1", type: "note", x: 0, y: 0, w: 300, h: 120, md: "Second note", po: 2 }, { id: "n2", type: "note", x: 0, y: 400, w: 300, h: 120, md: "First note", po: 1 }, { id: "n3", type: "note", doc: pg.id, x: 400, y: 0, w: 300, h: 120 }] }); W9P.flush(); go("page-" + pg.id); return pg.id; });
    await p.waitForSelector("#viewBody .edg-pflow .edg-pn", { timeout: 5000 }); await wait(300);
    const flow = await ev(() => { const s = document.querySelector("#viewBody .edg-pflow"); return { after: s.previousElementSibling && s.previousElementSibling.classList.contains("afp-body"), notes: [...s.querySelectorAll(".edg-pn [contenteditable]")].map(x => x.textContent.trim()) }; });
    ok(flow.after && JSON.stringify(flow.notes) === '["First note","Second note"]', "own notes follow the page's text in page order: " + JSON.stringify(flow));
    await p.click('#viewBody .edg-pn[data-edg-note="n2"] [contenteditable=true]'); await p.keyboard.press("End"); await p.keyboard.type(" edited", { delay: 20 }); await wait(800);
    ok(await ev(id => AFP.get(id).edgeless.find(e => e.id === "n2").md === "First note edited", pid), "an edit in Page mode is the note's own text (the board shows it too)");
    await ev(id => { if (document.activeElement) document.activeElement.blur(); const pg = AFP.get(id); AFP.update(id, { edgeless: pg.edgeless.map(e => (e.id === "n1" ? Object.assign({}, e, { ph: true }) : e)) }); renderBody(); }, pid); await wait(500); // (set from the board's note menu in Edgeless mode)
    const left = await ev(() => [...document.querySelectorAll("#viewBody .edg-pn [contenteditable]")].map(x => x.textContent.trim()).join("|"));
    ok(left === "First note edited", "a note hidden from Page mode (ph) is left out: " + left);
    ok(await ev(() => !TrellisEdgeless.validateElement({ id: "x1", type: "note", md: "a", ph: true }) && !!TrellisEdgeless.validateElement({ id: "x1", type: "note", ph: "yes" })), "the board model accepts ph (boolean only)");
  });

  /* PGS-170: switch a linked page between inline, card and embed from each of the three forms. */
  await T("PGS-170", async ({ p, ev, ok, wait }) => {
    const ids = await ev(() => { const b = AFP.create({ title: "Linked doc", body: "Linked body" }); const a = AFP.create({ title: "Host", body: "Intro line\n\n[[page:" + b.id + "|Linked doc]]\n\nEnd" }); W9P.flush(); go("page-" + a.id); return { a: a.id, b: b.id }; });
    await wait(500);
    const hover = async sel => { await p.mouse.move(1, 1); await wait(100); await p.hover(sel); await wait(250); };
    await hover("#viewBody .afp-card .afp-card-main");
    ok(await ev(() => !document.getElementById("dxr-lvs").hidden && document.querySelector('#dxr-lvs [data-v="card"]').getAttribute("aria-pressed") === "true"), "a card offers the switch, Card pressed");
    await p.click('#dxr-lvs [data-v="embed"]'); await wait(600);
    let b = await body(p, ids.a);
    ok(/^!\[\[Linked doc\]\]$/m.test(b), "card → embed: " + JSON.stringify(b));
    await p.waitForSelector("#viewBody .w11n-embed[data-w11n-src] .dxr-lvb", { timeout: 4000 });
    ok(await ev(() => document.querySelectorAll("#viewBody .w11n-embed .w11n-emb-h .dxr-lvb").length === 2), "an embed has Inline and Card in its header");
    await p.click('#viewBody .w11n-embed .dxr-lvb[data-v="inline"]'); await wait(600);
    b = await body(p, ids.a);
    ok(b.includes("Intro line [[page:" + ids.b + "|Linked doc]]") && !/!\[\[/.test(b), "embed → inline joins the line above: " + JSON.stringify(b));
    await p.evaluate(() => { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); }); await wait(200);
    await hover("#viewBody .afp-seg .afp-mention[data-route^='page-']");
    await p.click('#dxr-lvs [data-v="card"]'); await wait(600);
    b = await body(p, ids.a);
    ok(new RegExp("^\\[\\[page:" + ids.b + "\\|Linked doc\\]\\]$", "m").test(b), "inline → card still works: " + JSON.stringify(b));
    await hover("#viewBody .afp-card .afp-card-main"); await p.click('#dxr-lvs [data-v="inline"]'); await wait(600);
    b = await body(p, ids.a); ok(b.includes("Intro line [[page:" + ids.b), "card → inline: " + JSON.stringify(b));
  });

  /* PGS-48 (client): the published view copy carries its layout, row keys and the visitor switches; the Share dialog sets them. */
  await T("PGS-48", async ({ p, ev, ok, wait }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Roadmap" }); createTask({ title: "Ship it", status: "next", projectId: pj.id }); createTask({ title: "Write docs", status: "next", projectId: pj.id }); return pj.id; });
    let d = await ev(id => DXP.viewDoc("project", id).doc, pid);
    ok(["table", "list", "kanban"].includes(d.layout) && !d.keys && d.group === 1 && !d.interact, "the copy has a layout and kanban column; votes and comments are off by default, and then no row keys travel");
    await ev(() => { DX.server = async () => ({ base: "http://127.0.0.1:1", token: "t" }); }); // a configured server (no request is made below)
    await ev(id => DXP.open("view:project:" + id), pid); await p.waitForSelector("#modalWrap [data-dxp-talk] select", { timeout: 5000 });
    await p.selectOption('#modalWrap [data-act-change="dxpt-opt"][data-k="layout"]', "kanban"); await wait(200);
    await p.check('#modalWrap [data-act-change="dxpt-opt"][data-k="comments"]'); await wait(200);
    await p.check('#modalWrap [data-act-change="dxpt-opt"][data-k="approve"]'); await wait(200);
    d = await ev(id => DXP.viewDoc("project", id).doc, pid);
    ok(d.layout === "kanban" && d.interact && d.interact.comments && d.interact.approve && !d.interact.votes, "the dialog sets layout and visitor comments (approve first): " + JSON.stringify(d.interact));
    ok(await ev(id => S.projects[id].pubView.layout === "kanban", pid), "kept on the project (synced with it)");
    // security review v80: the uploaded keys are opaque per publication (HMAC of the task id under a salt kept with it)
    const up = await ev(async id => {
      const sent = []; window.fetch = async (u, o) => { const b = o && o.body ? JSON.parse(o.body) : null; sent.push({ u: String(u), m: o && o.method, b });
        const j = /\/talk$/.test(u) ? { comments: [{ id: "c1", k: sent.find(x => x.b && x.b.doc).b.doc.keys[0], at: 1, name: "V", text: "Nice", st: "held" }], votes: { [sent.find(x => x.b && x.b.doc).b.doc.keys[0]]: 3 }, held: 200, heldFull: true } : { id: "a".repeat(32), url: "http://127.0.0.1:1/p/x" };
        return new Response(JSON.stringify(j), { status: 200 }); };
      const ref = "view:project:" + id; await DXP.publish(ref); await DXP.publish(ref);
      const docs = sent.filter(x => x.b && x.b.doc).map(x => x.b.doc.keys); const tids = Object.values(S.tasks).filter(t => t.projectId === id).map(t => t.id);
      await DXP.talk.load(ref); const html = DXP.talk.html(ref);
      return { docs, tids, salt: !!DXP.mine()[ref].salt, html };
    }, pid);
    ok(up.docs.length === 2 && up.docs[0].length === 2 && up.docs[0].every(k => /^[A-Za-z0-9_-]{16}$/.test(k) && !up.tids.includes(k)) && JSON.stringify(up.docs[0]) === JSON.stringify(up.docs[1]) && up.salt, "uploaded row keys are opaque, stable across updates, never task ids: " + JSON.stringify(up.docs[0]));
    ok(/▲ 3<\/b> (Ship it|Write docs)/.test(up.html) && /waiting for your approval/.test(up.html), "moderation maps the keys back to the tasks and warns when the approval queue is full");
  });
});
