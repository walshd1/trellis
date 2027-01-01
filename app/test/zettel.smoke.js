/* Zettelkasten mode (js/notes/zettel.js) smoke tests, ids ZK-xx.
   Run: node app/test/zettel.smoke.js   (ZK_SHOTS=<dir> saves screenshots, ONLY=ZK-05 runs one) */
"use strict";
const { browserType: chromium, until, settle } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = process.env.ZK_APP || "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: o.width || 1280, height: 860 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-17T10:00:00") });
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
    if (o.on !== false) await ev(() => { ZK.setCfg({ on: true }); ZK.test.noDownload = true; ZK.test.popDelay = 0; });
    // the views are the Lazy group "zkview" (js/notes/zettel-views.js), loaded as soon as the mode is turned on: wait for it
    if (o.on !== false) await p.waitForFunction(() => Lazy.loaded("zkview"), null, { timeout: 10000 });
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const shot = async (p, name) => { if (process.env.ZK_SHOTS) await p.screenshot({ path: path.join(process.env.ZK_SHOTS, name + ".png") }); };
const noHScroll = ev => ev(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bsw: document.getElementById("scroll").scrollWidth, bcw: document.getElementById("scroll").clientWidth }));

(async () => {
  browser = await chromium.launch();

  /* ZK-01 (item 1): an optional mode, off by default; Settings and per-workspace switches; the Slip box section and routes only when on. */
  await T("ZK-01", async ({ p, ev, ok, go }) => {
    const off = await ev(() => ({ on: ZK.on(), side: !!document.querySelector('[data-nav-group="zk"]'), route: routeMeta("zk"), synced: TrellisSync.SYNC_KEYS.includes("zk") }));
    ok(!off.on && !off.side && !off.route, "off by default: no Slip box section and no zk routes");
    ok(off.synced, "settings.zk is a synced settings key");
    const pid = await ev(() => { const pg = AFP.create({ title: "Plain page", body: "Hello" }); go("page-" + pg.id); return pg.id; }); await settle(p);
    ok(await ev(() => !document.querySelector(".zk-head, .zk-boxlink, .zk-panel")), "pages look the same while the mode is off");
    await go("settings/general"); await settle(p);
    await p.click('#viewBody input[data-act-change="zk-set-on"]', { force: true }); await settle(p);
    ok(await ev(() => ZK.on() && S.settings.zk.on === true && !!document.querySelector('[data-nav-group="zk"]')), "the Settings switch turns the mode on and adds the Slip box section");
    ok(await ev(() => routeMeta("zk-graph") && routeMeta("zk-graph").title === "Graph"), "zk routes resolve when on");
    await go("page-" + pid);
    ok(await ev(() => !!document.querySelector('[data-act="zk-add"]')), "an ordinary page offers “Add to slip box”");
    const ws = await ev(() => OrgWs.add("Research").id);
    await ev(ws => { ZK.setCfg({ ws: { [ws]: false } }); OrgWs.switchTo(ws); }, ws); await settle(p);
    ok(await ev(() => !ZK.on() && !document.querySelector('[data-nav-group="zk"]') && !routeMeta("zk")), "a workspace can turn the mode off for itself");
    await ev(ws => { ZK.setCfg({ on: false, ws: { [ws]: true } }); }, ws); await settle(p);
    ok(await ev(() => ZK.on() && !!document.querySelector('[data-nav-group="zk"]')), "…or on while the global switch is off");
    await ev(() => OrgWs.switchTo("default")); await settle(p);
    ok(await ev(() => !ZK.on()), "the default workspace follows the global switch");
    await go("settings/general");
    ok(await ev(() => document.querySelectorAll('#viewBody select[data-act-change="zk-set-ws"]').length === 2), "Settings lists a per-workspace choice for each workspace");
  }, { on: false });

  /* ZK-02 (item 2): unique timestamp IDs, Luhmann Folgezettel IDs, sequence / branch, ID in the title area, [[ID]] links survive renames. */
  await T("ZK-02", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "First" }), b = ZK.createNote({ title: "Second" }); return [a.zk.id, b.zk.id]; });
    ok(r[0] === "202611171000" && r[1] === "202611171001", "timestamp IDs YYYYMMDDHHmm, unique (a taken minute moves to the next): " + r);
    const core = await ev(() => { const C = ZK.core, t = new Set(["1", "1a", "2"]); return [C.seqId("1a", t), C.branchId("1a", t), C.seqId("1", t), C.lhNext("1z"), C.lhParent("1a2"), ["1b", "1a1", "10", "1", "2", "1a"].sort(C.natCmp).join(" ")]; });
    ok(core.join("|") === "1b|1a1|1b|1aa|1a|1 1a 1a1 1b 2 10", "Folgezettel arithmetic: next, branch, insertion rule, natural order: " + core.join("|"));
    const lh = await ev(() => { ZK.setCfg({ idStyle: "luhmann" }); const a = ZK.createNote({ title: "Luhmann one" }); const b = ZK.newRelated(a.id, "seq"); const c = ZK.newRelated(a.id, "branch"); const d = ZK.newRelated(c.id, "seq"); const e = ZK.newRelated(a.id, "branch"); const f = ZK.newRelated(c.id, "seq"); return [a, b, c, d, e, f].map(x => x.zk.id); });
    ok(lh.join(",") === "1,2,1a,1b,1c,1a1", "Luhmann style: 1 → after 2, branch 1a, after 1a 1b, another branch from 1 → 1c, after 1a when 1b is taken → branch 1a1: " + lh);
    const id1 = await ev(() => ZK.index().byZk.get("1").id), id2 = await ev(() => ZK.index().byZk.get("2").id); await go("page-" + id2);
    ok(await ev(() => document.querySelector(".afp-doc .zk-id-big").textContent === "2"), "the note ID is shown in the title area");
    await p.click('#viewBody [data-act="zk-after"]');
    ok(await until(p, () => { const id = String(S.route).slice(5); return AFP.get(id).zk.id === "3" && AFP.get(id).zk.up === "2"; }), "“New note after this” opens the next note in the sequence");
    await go("page-" + id1); await p.click('#viewBody [data-act="zk-branch"]');
    ok(await until(p, () => AFP.get(String(S.route).slice(5)).zk.id === "1d"), "“New branch from this” opens the next free branch ID");
    const ln = await ev(() => { const t = ZK.createNote({ title: "Target", type: "permanent" }); const s1 = ZK.createNote({ title: "Src A", body: `Short form [[${t.zk.id}]].` }); const s2 = ZK.createNote({ title: "Src B", body: `Long form [[${t.zk.id} Target]].` }); const before = ZK.backlinks(t.id).length; AFP.update(t.id, { title: "Renamed target" }); return { before, after: ZK.backlinks(t.id).map(b => b.p.title).sort().join(","), id: t.id }; });
    ok(ln.before === 2 && ln.after === "Src A,Src B", "[[ID]] and [[ID Title]] links resolve, and still do after the title changes");
    await go("page-" + await ev(() => ZK.index().byTitle.get("src b").id)); await settle(p);
    ok(await ev(() => { const a = document.querySelector("#viewBody .zk-atom"); return a && a.textContent === "Renamed target" && a.dataset.md.includes("Target]]"); }), "in the editor the link shows the current title and keeps its Markdown");
  });

  /* ZK-03 (item 3): note types, literature sources, type filter, “Process slip-box inbox” with counts. */
  await T("ZK-03", async ({ p, ev, ok, go }) => {
    const ids = await ev(() => ["f1", "f2", "f3"].map((t, i) => ZK.createNote({ title: "Fleeting " + i, body: "A quick thought " + i }).id).concat([ZK.createNote({ title: "Perm", type: "permanent" }).id, ZK.createNote({ title: "Hub", type: "structure" }).id]));
    await go("zk");
    ok(await ev(() => document.querySelectorAll("#zk-results .zk-row").length === 5), "the slip box lists every note");
    await p.click('#viewBody [data-act="zk-ftype"][data-v="fleeting"]');
    ok(await until(p, () => document.querySelectorAll("#zk-results .zk-row").length === 3), "filter by type: fleeting");
    await p.click('#viewBody [data-act="zk-ftype"][data-v="structure"]');
    ok(await until(p, () => document.querySelectorAll("#zk-results .zk-row").length === 1), "filter by type: structure (hub) notes");
    await go("zk-inbox");
    const counts = await ev(() => [...document.querySelectorAll(".zk-count b")].map(b => b.textContent).join(","));
    ok(counts === "3,0,1,1", "the inbox shows counts per type (fleeting, literature, permanent, structure): " + counts);
    ok(await ev(() => document.querySelector(".zk-proc b").textContent === "Fleeting 0"), "it shows the oldest fleeting note first");
    await p.click('#viewBody [data-act="zk-proc"][data-to="permanent"]');
    ok(await until(p, ids => { const z = AFP.get(ids[0]).zk; return z.type === "permanent" && z.processed > 0; }, ids), "fleeting → permanent records when it was processed");
    await p.click('#viewBody [data-act="zk-proc"][data-to="literature"]'); await settle(p);
    await p.fill('[data-zk-inbox-src="author"]', "Sönke Ahrens"); await p.fill('[data-zk-inbox-src="title"]', "How to Take Smart Notes"); await p.fill('[data-zk-inbox-src="year"]', "2017"); await p.fill('[data-zk-inbox-src="url"]', "https://example.com/book"); await p.fill('[data-zk-inbox-src="page"]', "42");
    await p.click('#viewBody [data-act="zk-proc-lit"]');
    ok(await until(p, ids => { const z = AFP.get(ids[1]).zk; return z.type === "literature" && z.src.author === "Sönke Ahrens" && z.src.year === "2017" && z.src.page === "42" && z.src.url === "https://example.com/book"; }, ids), "fleeting → literature with its source (author, title, year, URL, page)");
    ok(await ev(() => [...document.querySelectorAll(".zk-count b")].map(b => b.textContent).join(",") === "1,1,2,1"), "counts update as notes are processed");
    await p.click('#viewBody [data-act="zk-proc-del"]'); await p.click('#viewBody [data-act="zk-proc-del"]'); await settle(p);
    ok(await ev(ids => !!AFP.get(ids[2]).deletedAt && !!document.querySelector("#viewBody .empty"), ids), "“Let go” (second click) moves it to the Trash and the inbox is empty");
    await go("page-" + ids[1]);
    ok(await ev(() => document.querySelector('[data-zk-src="author"]').value === "Sönke Ahrens"), "a literature note shows its source fields under the title");
    await p.fill('[data-zk-src="page"]', "43"); await p.press('[data-zk-src="page"]', "Tab");
    ok(await until(p, ids => AFP.get(ids[1]).zk.src.page === "43", ids), "source fields save on change");
    await p.selectOption("#viewBody select.zk-type", "structure");
    ok(await until(p, ids => AFP.get(ids[1]).zk.type === "structure", ids), "the type picker in the title area changes the type");
  });

  /* ZK-04 (item 4): backlinks with context, unlinked mentions + one-click link, orphans, Folgezettel tree, hover preview. */
  await T("ZK-04", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Spaced repetition", type: "permanent", body: "Reviewing at growing intervals." }); const b = ZK.createNote({ title: "Learning", type: "permanent", body: `Testing beats rereading. See [[${a.zk.id} Spaced repetition]] for timing.` }); const c = ZK.createNote({ title: "Memory", type: "permanent", body: "Spaced repetition helps memory, as many studies show." }); const o = ZK.createNote({ title: "Lonely", type: "permanent", body: "No links." }); return { a: a.id, b: b.id, c: c.id, o: o.id }; });
    await go("page-" + r.a); await until(p, () => !!document.querySelector(".zk-panel .zk-bl")); // the panel's code loads with the first page
    const bl = await ev(() => [...document.querySelectorAll(".zk-panel .zk-bl")].map(x => x.innerText));
    ok(bl.length >= 1 && /Learning/.test(bl[0]) && /See Spaced repetition for timing/.test(bl[0]), "backlinks panel lists the linking note with the context of the link: " + JSON.stringify(bl[0]));
    ok(await ev(() => !document.querySelector(".afp-back")), "the page's own “Linked from” list is replaced by the backlinks panel");
    const um = await ev(r => ZK.unlinked(r.a).map(u => u.p.id), r);
    ok(um.length === 1 && um[0] === r.c, "unlinked mentions: text matching the title that isn't linked");
    await p.click(`#viewBody [data-act="zk-link-mention"][data-v="${r.c}"]`); await settle(p);
    const body = await ev(r => AFP.get(r.c).body, r);
    ok(/^\[\[202611171000 Spaced repetition\]\] helps memory/.test(body) && (await ev(r => ZK.unlinked(r.a).length === 0 && ZK.backlinks(r.a).length === 2, r)), "one click links the mention as [[ID mention]]: " + body);
    ok(await ev(r => ZK.orphans().map(p => p.id).join() === r.o, r), "orphan notes: no links in or out");
    await go("page-" + r.o);
    ok(await ev(() => !!document.querySelector(".zk-orphan")), "an orphan note says so");
    // hover preview
    await go("page-" + r.a);
    await p.hover(".zk-panel .zk-bl"); await settle(p);
    const pop = await ev(() => { const x = document.getElementById("zk-pop"); return x && !x.hidden ? x.innerText : ""; });
    ok(/Learning/.test(pop) && /See Spaced repetition for timing/.test(pop), "hovering a backlink previews the note with the link's context");
    await go("page-" + r.b); await settle(p);
    await p.hover("#viewBody .zk-atom"); await settle(p);
    ok(/Spaced repetition/.test(await ev(() => document.getElementById("zk-pop").innerText)) && /growing intervals/.test(await ev(() => document.getElementById("zk-pop").innerText)), "hovering a link in the text previews the linked note");
    // tree
    const t = await ev(() => { ZK.setCfg({ idStyle: "luhmann" }); const x = ZK.createNote({ title: "Root" }); const y = ZK.newRelated(x.id, "branch"); const z = ZK.newRelated(y.id, "branch"); ZK.newRelated(x.id, "seq"); go("zk-tree"); return [x.zk.id, y.zk.id, z.zk.id]; });
    ok(await until(p, ids => { const li = [...document.querySelectorAll(".zk-tree > li")].find(l => l.querySelector(".zk-tnode .zk-id").textContent === ids[0]); return li && li.querySelector(":scope > ul > li > .zk-tnode .zk-id").textContent === ids[1] && li.querySelector(":scope > ul > li > ul > li > .zk-tnode .zk-id").textContent === ids[2]; }, t), "the sequence view nests branches under their notes: " + t);
    await go("page-" + await ev(id => ZK.index().byZk.get(id).id, t[1]));
    ok(await ev(() => /Up/.test(document.querySelector(".zk-panel .zk-sub").innerText) && /Branches/.test(document.querySelector(".zk-panel .zk-sub").innerText)), "a note shows its place in the sequence (up, branches)");
  });

  /* ZK-05 (item 5): graph view — global and local (depth 1–2), colour by type or tag, filters, zoom / pan, click to open, 1,000 notes. */
  await T("ZK-05", async ({ p, ev, ok, wait, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Hub", type: "structure", body: "#ai" }); const b = ZK.createNote({ title: "B", type: "permanent", body: `[[${a.zk.id}]] #ai/ml` }); const c = ZK.createNote({ title: "C", type: "permanent", body: `[[${b.zk.id}]] #bio` }); const d = ZK.createNote({ title: "D", type: "fleeting", body: `[[${c.zk.id}]]` }); return { a: a.id, b: b.id, c: c.id, d: d.id }; });
    await go("zk-graph");
    ok(await until(p, () => { const g = ZK.graph().cache; return g.nodes.length === 4 && g.edges.length === 3; }), "global graph: every note and link");
    await go("page-" + r.a); await p.click('#viewBody [data-act="zk-local"]');
    ok(await until(p, () => ZK.graph().cache.nodes.length === 2 && String(S.route) === "zk-graph"), "local graph of a note, depth 1");
    await p.selectOption('#viewBody select[data-act-change="zk-g-depth"]', "2");
    ok(await until(p, () => ZK.graph().cache.nodes.length === 3), "depth 2");
    await p.click('#viewBody [data-act="zk-g-global"]'); await settle(p);
    await p.uncheck('#viewBody input[data-act-change="zk-g-type"][data-v="fleeting"]');
    ok(await until(p, () => ZK.graph().cache.nodes.length === 3), "type filter hides fleeting notes");
    await p.selectOption('#viewBody select[data-act-change="zk-g-tag"]', "ai");
    ok(await until(p, () => ZK.graph().cache.nodes.map(n => n.p.title).sort().join() === "B,Hub"), "tag filter (nested #ai/ml counts for #ai)");
    await p.selectOption('#viewBody select[data-act-change="zk-g-color"]', "tag");
    ok(await until(p, () => { const g = ZK.graph().cache; return g.nodes[0].color === g.nodes[1].color; }), "colour by tag (top-level tag)");
    const s0 = await ev(() => ZK.graph().view.s);
    const box = await p.locator("#zk-canvas").boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.wheel(0, -300);
    ok(await until(p, s0 => ZK.graph().view.s > s0, s0), "wheel zooms in");
    const t0 = await ev(() => ZK.graph().view.tx);
    await p.mouse.move(box.x + 10, box.y + 10); await p.mouse.down(); await p.mouse.move(box.x + 90, box.y + 50, { steps: 5 }); await p.mouse.up();
    ok(await until(p, t0 => Math.abs(ZK.graph().view.tx - t0 - 80) < 2, t0), "drag pans");
    await p.click('#viewBody [data-act="zk-g-fit"]');
    const pos = await ev(id => ZK.nodePos(id), r.b);
    await p.mouse.click(pos.x, pos.y);
    ok(await until(p, id => String(S.route) === "page-" + id, r.b), "clicking a note opens it");
    // 1,000 notes
    await ev(() => { S.ui.zkG = null; const ids = []; for (let i = 0; i < 1000; i++) { const t = ["fleeting", "literature", "permanent", "structure"][i % 4]; const lk = i ? `[[${ids[Math.floor(((i * 7919) % 997) / 997 * i)]}]] [[${ids[(i * 31) % i]}]]` : ""; const p = ZK.createNote({ title: "Bulk " + i, type: t, body: lk + ` #t${i % 9}` }); ids.push(p.zk.id); } });
    const t1 = Date.now(); await go("zk-graph"); await settle(p); const took = Date.now() - t1;
    const perf = await ev(() => ({ layout: ZK.perf.layout, draw: ZK.perf.draw, n: ZK.graph().cache.nodes.length, e: ZK.graph().cache.edges.length }));
    ok(perf.n === 1004 && perf.layout < 4000 && perf.draw < 400, "1,000 notes: layout " + Math.round(perf.layout) + " ms, draw " + Math.round(perf.draw) + " ms, " + perf.e + " links (route shown in " + took + " ms)");
    // timed inside the page (two redraws), not across two round trips to the browser, which a busy runner stretches
    const zt = await ev(() => { const t = performance.now(); ZK.zoomAt(1.5); ZK.zoomAt(1 / 1.5); return performance.now() - t; });
    ok(zt < 1000, "zooming 1,000 notes stays responsive: two redraws in " + Math.round(zt) + " ms");
    // a graph this large is laid out again in a worker after a quick first layout (zettel.js computeGraph: cache.pending), and
    // the canvas moves its notes when the worker answers: wait for that, or the click can land after the notes moved (a slow CI
    // runner opened another note)
    await p.waitForFunction(() => ZK.graph().cache && !ZK.graph().cache.pending, null, { timeout: 20000 });
    await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    const pos2 = await ev(() => { const g = ZK.graph().cache; return ZK.nodePos(g.nodes[500].p.id); });
    const want = await ev(() => ZK.graph().cache.nodes[500].p.id);
    await p.mouse.click(pos2.x, pos2.y); await p.waitForFunction(() => /^page-/.test(String(S.route)), null, { timeout: 5000 }).catch(() => {});
    ok(await ev(() => /^page-/.test(String(S.route))) && await ev(w => { const id = String(S.route).slice(5); const g = ZK.graph().cache; const i = g.nodes.findIndex(n => n.p.id === id); const j = g.nodes.findIndex(n => n.p.id === w); return i >= 0 && Math.hypot(g.x[i] - g.x[j], g.y[i] - g.y[j]) * ZK.graph().view.s < 13; }, want), "clicking among 1,000 notes opens the note under the pointer");
    await shot(p, "zk-graph-1000");
  });

  /* ZK-06 (item 6): random note, review lists, nested tag browser, search restricted to the slip box. */
  await T("ZK-06", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Zebra stripes", body: "#nature/animals Zebra stripes keep flies away." }); const b = ZK.createNote({ title: "Camouflage", body: `#nature [[${a.zk.id}]]` }); const c = ZK.createNote({ title: "Old one", body: "#method" }); AFP.create({ title: "Zebra page outside the box", body: "zebra" }); createTask({ title: "Zebra task", status: "next" }); return { a: a.id, b: b.id, c: c.id }; });
    await ev(() => { ZK.test.rand = () => 0.99; });
    await go("zk"); await p.locator('[data-act="zk-random"]:visible').first().click();
    ok(await until(p, () => /^page-/.test(String(S.route)) && ZK.index().byPid.has(String(S.route).slice(5))), "Random note opens a note from the slip box");
    const before = String(await ev(() => S.route)); await p.locator('[data-act="zk-random"]:visible').first().click(); await settle(p);
    ok(String(await ev(() => S.route)) !== before, "…never the one you are on");
    await ev(r => { ZK.setZk(r.a, { seen: Date.now() }); ZK.setZk(r.b, { seen: Date.now() - 1000 }); ZK.setZk(r.c, { seen: Date.now() - 30 * 864e5 }); }, r);
    await go("zk-review");
    const rv = await ev(() => [...document.querySelectorAll(".zk-sec")].map(s => [...s.querySelectorAll(".zk-row .row-title")].map(x => x.textContent.replace(/^\S+ /, ""))));
    ok(rv[0].includes("Zebra stripes") && rv[0].includes("Old one") && !rv[0].includes("Camouflage"), "“Notes without outgoing links”: " + rv[0]);
    ok(rv[1][0] === "Old one", "“Oldest unrevisited” starts with the note opened longest ago: " + rv[1].join(","));
    ok(rv[2].join() === "Old one", "orphans listed in Review");
    await go("page-" + r.c);
    ok(await until(p, r => Date.now() - AFP.get(r.c).zk.seen < 5000, r), "opening a note marks it revisited");
    await go("zk-tags");
    const tags = await ev(() => [...document.querySelectorAll(".zk-tagb")].map(b => b.textContent.replace(/\s+/g, "")));
    ok(tags.join(",") === "#method1,#nature2,#animals1", "nested tag browser with counts (#nature/animals counts for #nature): " + tags);
    await p.click('#viewBody [data-act="zk-ftag"][data-v="nature"]');
    ok(await until(p, () => S.route === "zk" && document.querySelectorAll("#zk-results .zk-row").length === 2), "clicking a tag lists its notes (sub-tags included)");
    await p.click('#viewBody [data-act="zk-ftag"][data-v=""]'); await settle(p);
    await p.fill("#zk-q", "zebra"); await settle(p);
    const hits = await ev(() => [...document.querySelectorAll("#zk-results .zk-row .row-title")].map(x => x.textContent));
    ok(hits.length === 2 && hits.every(h => !/outside|task/i.test(h)), "full-text search covers only slip-box notes (not other pages or tasks): " + hits.join(" | "));
    await p.fill("#zk-q", "flies");
    ok(await until(p, () => document.querySelectorAll("#zk-results .zk-row").length === 1), "search matches note text");
  });

  /* ZK-07 (item 7): word count with a soft limit, split selection into a new note, merge notes. */
  await T("ZK-07", async ({ p, ev, ok, go }) => {
    const r = await ev(() => { ZK.setCfg({ wordLimit: 8 }); const a = ZK.createNote({ title: "Long note", type: "permanent", body: "One two three four five.\n\nThe second idea deserves its own note.\n\n#keep" }); const b = ZK.createNote({ title: "Other", type: "permanent", body: "Merge me. #extra" }); const c = ZK.createNote({ title: "Linker", type: "permanent", body: `Points to [[${b.zk.id} Other]] and [[page:${b.id}|Other]].` }); return { a: a.id, b: b.id, c: c.id, bz: b.zk.id, az: a.zk.id }; });
    await go("page-" + r.a);
    ok(await until(p, () => { const w = document.querySelector(".zk-wc"); return w.classList.contains("warn") && /over the 8-word limit/.test(w.textContent); }), "word count warns above the configured limit: " + await ev(() => document.querySelector(".zk-wc").textContent));
    await ev(() => ZK.setCfg({ wordLimit: 500 })); await settle(p);
    ok(await ev(() => !document.querySelector(".zk-wc").classList.contains("warn") && /^\d+ words$/.test(document.querySelector(".zk-wc").textContent)), "under the limit: just the count");
    // select "The second idea deserves its own note." in the editor
    await ev(() => { const ed = [...document.querySelectorAll('#viewBody .afp-seg [contenteditable="true"]')][0]; const el = [...ed.querySelectorAll("p")].find(x => /second idea/.test(x.textContent)); const rg = document.createRange(); rg.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(rg); });
    await settle(p); await p.click('#viewBody [data-act="zk-split"]'); await settle(p);
    const sp = await ev(r => { const a = AFP.get(r.a); const n = ZK.index().ns.find(p => p.title.startsWith("The second idea")); return { body: a.body, n: n && { id: n.zk.id, body: n.body, up: n.zk.up, rel: n.zk.rel } }; }, r);
    ok(sp.n && /second idea deserves its own note/.test(sp.n.body) && sp.n.up === r.az && sp.n.rel === "branch", "the selection became a new note (a branch of this one): " + JSON.stringify(sp.n));
    ok(sp.body.includes(`[[${sp.n.id} The second idea deserves its own note.]]`) && !/^The second idea/m.test(sp.body), "…and a link to it replaced the selection: " + JSON.stringify(sp.body));
    await p.click('#viewBody [data-act="zk-merge"]'); await settle(p);
    await p.fill("#zk-pick-q", "Other"); await settle(p);
    await p.click(`#modalWrap [data-act="zk-merge-do"][data-to="${r.b}"]`); await settle(p);
    const m = await ev(r => ({ a: AFP.get(r.a), b: AFP.get(r.b), c: AFP.get(r.c).body }), r);
    ok(/## Other\n\nMerge me\./.test(m.a.body) && m.b.deletedAt && m.b.zk.mergedInto === r.az, "merge: the other note's text is appended and it moves to the Trash");
    ok(m.c.includes(`[[${r.az} Other]]`) && m.c.includes(`[[page:${r.a}|Other]]`) && !m.c.includes(r.bz), "links to the merged note now point at the surviving note: " + m.c);
    ok(await ev(r => ZK.index().tags.get(r.a).includes("extra"), r), "tags of both notes are kept");
  });

  /* ZK-08 (item 8): tasks bridge — a line becomes a task linking back; tasks show their source note; a note lists its open tasks. */
  await T("ZK-08", async ({ p, ev, ok, go }) => {
    const pid = await ev(() => ZK.createNote({ title: "Project idea", type: "permanent", body: "Some thinking.\n\n- [ ] Email Ana about the draft\n- Read chapter 3" }).id);
    await go("page-" + pid); await p.click('#viewBody [data-act="zk-task"]'); await settle(p);
    const lines = await ev(() => [...document.querySelectorAll('#modalWrap [data-act="zk-task-do"]')].map(b => b.innerText.trim()));
    ok(lines.join("|") === "Some thinking.|Email Ana about the draft|Read chapter 3", "the note's lines are offered: " + lines.join("|"));
    await p.click('#modalWrap [data-act="zk-task-do"]:has-text("Email Ana")'); await settle(p);
    const t = await ev(pid => { const t = all().find(x => x.title === "Email Ana about the draft"); return t && { zk: t.zkNote, notes: t.notes, status: t.status }; }, pid);
    ok(t && t.zk === pid && t.status === "inbox" && t.notes === `[[page:${pid}|Project idea]]`, "a task in the Inbox that links back to the note: " + JSON.stringify(t));
    ok(await ev(() => /Email Ana/.test(document.querySelector(".zk-panel").innerText)), "the note lists its open tasks");
    await go("inbox");
    ok(await ev(pid => { const c = document.querySelector(`.zk-srcchip[data-route="page-${pid}"]`); return c && /Project idea/.test(c.textContent); }, pid), "task rows show their source note");
    await p.click(".zk-srcchip");
    ok(await until(p, pid => S.route === "page-" + pid, pid), "the chip opens the note");
    await ev(() => { const t = all().find(x => x.title === "Email Ana about the draft"); openDrawer(t.id); });
    ok(await until(p, () => /Source note/.test(document.querySelector("#drawer").innerText) && /Project idea/.test(document.querySelector("#drawer .zk-dsec").innerText)), "the task drawer shows the source note");
    await ev(() => { closeDrawer(); completeTask(all().find(x => x.title === "Email Ana about the draft").id); }); await go("page-" + pid);
    ok(await ev(() => !/Email Ana/.test(document.querySelector(".zk-panel").innerText)), "done tasks leave the note's open-task list");
    await p.click('#viewBody [data-act="zk-task"]');
    ok(await until(p, () => document.querySelector('#modalWrap [data-act="zk-task-do"][disabled]') && /Already a task/.test(document.querySelector("#modalWrap").innerText)), "a line that is already a task is marked");
  });

  /* ZK-09 (item 9): import an Obsidian / Zettlr / The Archive folder; export the slip box as "ID Title.md" files in a ZIP. */
  await T("ZK-09", async ({ p, ev, ok, go }) => {
    const files = [
      { name: "vault/202001011200 Atomic notes.md", text: "---\ntags: [method, zk/basics]\n---\n# Atomic notes\n\nOne idea per note. See [[202001011205]] and [[Linking|why links matter]]." },
      { name: "vault/202001011205 Folgezettel.md", text: "Luhmann numbered his notes. Back to [[202001011200 Atomic notes]]. #zk/history" },
      { name: "vault/Linking.md", text: "---\ntitle: Linking\nid: 202001011210\ntype: structure\ntags:\n  - zk\n---\nLinks over folders. [Atomic](202001011200%20Atomic%20notes.md)" },
      { name: "vault/Ahrens 2017 20200101121500.md", text: "---\nauthor: Sönke Ahrens\nsource: How to Take Smart Notes\nyear: 2017\n---\nWriting is thinking." },
      { name: "vault/.obsidian/workspace.md", text: "ignore me" },
    ];
    await ev(() => go("zk")); await settle(p);
    await p.click('#viewBody [data-act="zk-random"]').catch(() => {});
    await ev(() => ACT["zk-import"]()); await settle(p);
    await p.setInputFiles('#modalWrap input[type=file]:not([webkitdirectory])', files.filter(f => !f.name.includes("/.")).map(f => ({ name: f.name.split("/").pop(), mimeType: "text/markdown", buffer: Buffer.from(f.text) })));
    await settle(p);
    const r = await ev(() => { const ix = ZK.index(); const g = id => ix.byZk.get(id); return { n: ix.ns.length, a: g("202001011200") && { t: g("202001011200").title, body: g("202001011200").body, tags: ix.tags.get(g("202001011200").id) }, b: g("202001011205") && g("202001011205").title, l: g("202001011210") && { t: g("202001011210").title, type: g("202001011210").zk.type, body: g("202001011210").body }, z: g("20200101121500") && { t: g("20200101121500").title, type: g("20200101121500").zk.type, src: g("20200101121500").zk.src } }; });
    ok(r.n === 4, "four notes imported from the chosen files");
    ok(await ev(f => ZK.importFiles(f.filter(x => x.name.includes("/."))).length === 0, files), "files in hidden folders (.obsidian) are skipped");
    ok(r.a && r.a.t === "Atomic notes" && r.b === "Folgezettel", "IDs and titles from “ID Title.md” file names (The Archive)");
    ok(r.l && r.l.t === "Linking" && r.l.type === "structure", "front-matter id, title and type (Obsidian / Zettlr)");
    ok(r.z && r.z.t === "Ahrens 2017" && r.z.type === "literature" && r.z.src.author === "Sönke Ahrens" && r.z.src.title === "How to Take Smart Notes", "Zettlr-style ID at the end of the name; author / source front matter → literature note");
    ok(r.a.tags.includes("method") && r.a.tags.includes("zk/basics"), "front-matter tags: " + r.a.tags);
    ok(r.a.body.includes("[[202001011205]]") && r.a.body.includes("[[202001011210 why links matter]]") && r.l.body.includes("[[202001011200 Atomic]]"), "[[ID]], [[Title|alias]] and [t](file.md) links point at the imported notes: " + r.a.body + " / " + r.l.body);
    ok(await ev(() => ZK.backlinks(ZK.index().byZk.get("202001011200").id).length === 2), "imported links work as backlinks");
    await ev(() => ACT["zk-export"]()); await settle(p);
    const ex = await ev(async () => { const s = ZK.saved[ZK.saved.length - 1]; const ents = await Zip.read(s.bytes); return { file: s.filename, names: ents.map(e => e.name).sort(), atomic: new TextDecoder().decode(ents.find(e => e.name.startsWith("202001011200")).data) }; });
    ok(/^slip-box-2026-11-17\.zip$/.test(ex.file) && ex.names.join("|") === "202001011200 Atomic notes.md|202001011205 Folgezettel.md|202001011210 Linking.md|20200101121500 Ahrens 2017.md", "export: one “ID Title.md” per note in a ZIP: " + ex.names.join("|"));
    ok(/^---\nid: "202001011200"\ntitle: "Atomic notes"\ntype: permanent\ntags: \[method, zk\/basics\]/.test(ex.atomic) && ex.atomic.includes("[[202001011205]]"), "each file has front matter (id, title, type, tags) and keeps [[links]]");
    // round trip into a fresh slip box keeps IDs (IDs that already exist get new ones)
    const rt = await ev(async () => { const s = ZK.saved[ZK.saved.length - 1]; const ents = await Zip.read(s.bytes); const made = ZK.importFiles(ents.map(e => ({ name: e.name, text: new TextDecoder().decode(e.data) }))); return made.map(p => p.zk.id).filter(id => id.startsWith("2020")).length; });
    ok(rt === 0, "re-importing into the same slip box gives clashing IDs new ones");
  });

  /* ZK-10 (item 10): command palette entries and keyboard shortcuts. */
  await T("ZK-10", async ({ p, ev, ok, go }) => {
    await ev(() => { ZK.createNote({ title: "Key note A" }); ZK.createNote({ title: "Key note B" }); });
    await ev(() => openPalette()); await settle(p); await p.fill("#pl-pal-q", "slip box"); await settle(p);
    const items = await ev(() => [...document.querySelectorAll("#pl-pal-list .pl-pal-item")].map(b => b.innerText.replace(/\s+/g, " ")));
    ok(["New note", "Random note", "Graph", "Process inbox"].every(k => items.some(i => i.includes("Slip box: " + k))), "palette: New note, Random note, Graph, Process inbox: " + items.join(" | "));
    await p.click('#pl-pal-list .pl-pal-item:has-text("Slip box: Process inbox")');
    ok(await until(p, () => S.route === "zk-inbox"), "a palette entry runs");
    await go("inbox");
    await p.keyboard.press("Alt+Shift+KeyG"); ok(await until(p, () => S.route === "zk-graph"), "Alt+Shift+G opens the graph");
    await p.keyboard.press("Alt+Shift+KeyI"); ok(await until(p, () => S.route === "zk-inbox"), "Alt+Shift+I opens the inbox");
    await p.keyboard.press("Alt+Shift+KeyR"); ok(await until(p, () => /^page-/.test(String(S.route))), "Alt+Shift+R opens a random note");
    const nBefore = await ev(() => ZK.index().ns.length);
    await go("inbox"); await p.keyboard.press("Alt+Shift+KeyZ");
    ok(await until(p, n => ZK.index().ns.length === n + 1 && /^page-/.test(String(S.route)), nBefore), "Alt+Shift+Z makes a new note and opens it");
    ok(await ev(() => ["zkNew", "zkRandom", "zkGraph", "zkInbox"].every(k => UX.effKey(k))), "the shortcuts can be changed in Settings → Keyboard");
    await ev(() => ZK.setCfg({ on: false })); await ev(() => openPalette()); await settle(p); await p.fill("#pl-pal-q", "slip box"); await settle(p);
    ok(await ev(() => ![...document.querySelectorAll("#pl-pal-list .pl-pal-item")].some(b => /Slip box:/.test(b.innerText))), "no palette entries while the mode is off");
    await ev(() => closeModal()); await go("inbox"); await p.keyboard.press("Alt+Shift+KeyG"); await settle(p);
    ok(await ev(() => S.route !== "zk-graph"), "…and no shortcuts");
  });

  /* ZK-10 layout: 400 px, light and dark, and right-to-left. */
  for (const scheme of ["light", "dark"]) {
    await T("ZK-10-" + scheme, async ({ p, ev, ok, go }) => {
      const id = await ev(() => { const a = ZK.createNote({ title: "A note with a fairly long title that has to wrap at phone width", type: "literature", body: "Body text #tag/with/nesting", src: { author: "Someone", title: "A long source title" } }); ZK.createNote({ title: "Linker", body: `See [[${a.zk.id}]] here.` }); ZK.createNote({ title: "Fleeting", body: "x" }); return a.id; });
      for (const r of ["page-" + id, "zk", "zk-inbox", "zk-graph", "zk-tree", "zk-review", "zk-tags"]) {
        await go(r); await settle(p); const w = await noHScroll(ev);
        ok(w.sw <= w.cw + 1 && w.bsw <= w.bcw + 1, `${r}: no horizontal scroll at 400 px (${scheme}): ` + JSON.stringify(w));
        if (r === "page-" + id || r === "zk-graph") await shot(p, `zk-400-${scheme}-${r.replace(/^page-.*/, "note")}`);
      }
    }, { width: 400, ctx: { colorScheme: scheme } });
  }
  await T("ZK-10-rtl", async ({ p, ev, ok, go }) => {
    await ev(c => ACT["px-lang"]({ value: c }), "ar"); await settle(p);
    const id = await ev(() => { const a = ZK.createNote({ title: "ملاحظة دائمة", type: "permanent", body: "نص #وسم" }); ZK.createNote({ title: "رابط", body: `انظر [[${a.zk.id}]]` }); return a.id; });
    for (const r of ["page-" + id, "zk", "zk-graph", "zk-tree"]) {
      await go(r); await settle(p); const w = await noHScroll(ev);
      ok(await ev(() => document.documentElement.dir === "rtl") && w.sw <= w.cw + 1 && w.bsw <= w.bcw + 1, `${r}: right-to-left without horizontal scroll`);
    }
    await go("page-" + id);
    ok(await ev(() => getComputedStyle(document.querySelector(".zk-panel")).direction === "rtl" && document.querySelector(".zk-head .zk-id").textContent.length > 0), "the note panel lays out right-to-left");
    await shot(p, "zk-400-rtl-note");
  }, { width: 400 });

  /* ZK-11: notes are page records — sync snapshots, block merge, trash and workspaces carry the zk data for free. */
  await T("ZK-11", async ({ p, ev, ok }) => {
    const r = await ev(() => { const a = ZK.createNote({ title: "Synced", type: "permanent", body: "x" }); W9P.flush(); const snap = buildSnapshot(); return { id: a.id, zk: snap.pages[a.id] && snap.pages[a.id].zk, coll: !!S.pages[a.id] }; });
    ok(r.coll && r.zk && r.zk.id === "202611171000" && r.zk.type === "permanent", "a note is a page record whose snapshot carries page.zk");
    const merged = await ev(id => { const base = JSON.parse(JSON.stringify(buildSnapshot())); const a = JSON.parse(JSON.stringify(base)), b = JSON.parse(JSON.stringify(base)); a.pages[id] = Object.assign({}, a.pages[id], { zk: Object.assign({}, a.pages[id].zk, { type: "structure" }), updatedAt: a.pages[id].updatedAt + 5000 }); const m = TrellisSync.mergeSnapshots(a, b, { now: Date.now() + 10000, since: 1 }); return m.snapshot.pages[id].zk.type; }, r.id);
    ok(merged === "structure", "the newer copy's zk data wins in a sync merge");
    await ev(id => AFP.trash(id), r.id);
    ok(await ev(id => !ZK.index().byPid.has(id), r.id), "a trashed note leaves the slip box");
    await ev(id => AFP.restore(id), r.id);
    ok(await ev(id => ZK.index().byPid.has(id), r.id), "restoring brings it back");
    const ws = await ev(() => OrgWs.add("Thesis").id); await ev(ws => OrgWs.switchTo(ws), ws); await settle(p);
    const w = await ev(() => { const b = ZK.createNote({ title: "Thesis note" }); return { n: ZK.index().ns.length, box: AFP.get(b.parentId).workspaceId, ws: b.workspaceId }; });
    ok(w.n === 1 && w.ws && w.box === w.ws, "each workspace has its own slip box (notes and box carry the workspace)");
    await ev(() => OrgWs.switchTo("default")); await settle(p);
    ok(await ev(() => ZK.index().ns.map(p => p.title).join() === "Synced"), "the default workspace doesn't see the other workspace's notes");
  });

  /* ZK-12 (audit bug 3, row 99): renaming a note in its title field rewrites [[Old title]] links everywhere, with Undo. */
  await T("ZK-12", async ({ p, ev, ok, wait }) => {
    const mk = f => ev(f => { const n = ZK.createNote(f); W9P.flush(); return { id: n.id, zk: n.zk.id }; }, f);
    const a = await mk({ title: "Original idea", type: "permanent", body: "x" });
    const b = await mk({ title: "By title", body: "See [[Original idea]], [[original idea|the alias]] and [[Original idea#Why]].\n\n`[[Original idea]]` stays code." });
    const c = await mk({ title: "By id", body: `[[${a.zk}]] and [[${a.zk} Original idea]]` });
    const pg = await ev(() => { const g = AFP.create({ title: "Plain page", body: "Also [[Original idea]] here.\n```\n[[Original idea]]\n```" }); W9P.flush(); return g.id; });
    await ev(id => go("page-" + id), a.id); await wait(400);
    await p.fill(`[data-afp-title="${a.id}"]`, "Better name"); await p.keyboard.press("Tab"); await wait(500);
    const r = await ev(([b, c, pg, a]) => ({ b: AFP.get(b).body, c: AFP.get(c).body, pg: AFP.get(pg).body, bl: ZK.backlinks(a).map(x => x.p.title).sort(), toast: document.querySelector("#toasts").innerText }), [b.id, c.id, pg, a.id]);
    ok(r.b === "See [[Better name]], [[Better name|the alias]] and [[Better name#Why]].\n\n`[[Original idea]]` stays code.", "[[Title]], [[Title|alias]] and [[Title#heading]] links are rewritten; code is left alone: " + r.b);
    ok(r.pg === "Also [[Better name]] here.\n```\n[[Original idea]]\n```", "links in ordinary pages are rewritten too, fenced code is not: " + JSON.stringify(r.pg));
    ok(r.c === `[[${a.zk}]] and [[${a.zk} Original idea]]`, "[[ID]] and [[ID Title]] links are not touched (they resolve by ID)");
    ok(r.bl.join() === "By id,By title", "the backlinks survive the rename: " + r.bl);
    ok(/Updated 4 links to “Better name”/.test(r.toast), "a toast says how many links changed: " + r.toast);
    await p.click('#toasts button'); await wait(500);
    const u = await ev(([a, b]) => ({ t: AFP.get(a).title, b: AFP.get(b).body }), [a.id, b.id]);
    ok(u.t === "Original idea" && u.b.startsWith("See [[Original idea]], [[original idea|the alias]]"), "Undo puts back the old title and the old links: " + JSON.stringify(u));
    // a title with characters a link can't hold → [[ID Title]]; another note with the old title → links are left alone
    const d = await mk({ title: "Dup", body: "y" }); const e = await mk({ title: "Linker", body: "[[Dup]]" });
    await ev(id => ZK.renameNote(id, "A|B [x]"), d.id);
    ok(await ev(id => AFP.get(id).body, e.id) === `[[${d.zk} A B x]]`, "a new title with | or [ ] becomes an [[ID Title]] link");
    const f1 = await mk({ title: "Twin", body: "1" }); await mk({ title: "Twin", body: "2" }); const g = await mk({ title: "Twin user", body: "[[Twin]]" });
    await ev(id => ZK.renameNote(id, "Solo"), f1.id);
    ok(await ev(id => AFP.get(id).body, g.id) === "[[Twin]]", "while another note keeps the old title, [[Old]] links stay (they now mean that note)");
    // typing a new title key by key rewrites once, when the field is left
    await ev(id => go("page-" + id), a.id); await wait(400);
    await p.click(`[data-afp-title="${a.id}"]`); await p.keyboard.press("End"); await p.keyboard.type(" v2", { delay: 60 }); await wait(700);
    ok(await ev(id => AFP.get(id).body, b.id) === "See [[Original idea]], [[original idea|the alias]] and [[Original idea#Why]].\n\n`[[Original idea]]` stays code.", "nothing is rewritten while the title is still being typed");
    await p.keyboard.press("Enter"); await wait(500);
    ok(/^See \[\[Original idea v2\]\], \[\[Original idea v2\|the alias\]\]/.test(await ev(id => AFP.get(id).body, b.id)), "Enter in the title field commits the rename and rewrites the links");
  });

  /* ZK-13 (audit rows 21, 22): front-matter aliases are link targets; [[target|alias]] chips show the alias. */
  await T("ZK-13", async ({ p, ev, ok }) => {
    const made = await ev(() => ZK.importFiles([{ name: "Smart notes.md", text: "---\naliases: [SN, Zettel method]\n---\nbody" }, { name: "User.md", text: "see [[SN]] and [[Zettel method|the method]]" }]).map(p => p.id));
    const r = await ev(() => { const by = t => Object.values(S.pages).find(p => p.title === t); const t = by("Smart notes"), u = by("User"); return { al: t.zk.aliases, body: u.body, bl: ZK.backlinks(t.id).length }; });
    ok(JSON.stringify(r.al) === '["SN","Zettel method"]', "front-matter aliases are kept on the note: " + JSON.stringify(r.al));
    ok(/\[\[\d{12} SN\]\]/.test(r.body) && /\[\[\d{12} the method\]\]/.test(r.body) && r.bl === 1, "[[Alias]] links resolve on import: " + r.body);
    const n = await ev(() => { const t = Object.values(S.pages).find(p => p.title === "Smart notes"); const w = ZK.createNote({ title: "Hand written", body: "Typed [[SN]] and [[zettel method]] later. Also [[Smart notes|short]] and [[" + t.zk.id + "|by id]]." }); W9P.flush(); return { w: w.id, t: t.id, bl: ZK.backlinks(t.id).length }; });
    ok(n.bl === 2, "an alias typed later resolves like a title (case-insensitive)");
    await ev(id => go("page-" + id), n.w); await settle(p);
    const chips = await ev(id => [...document.querySelectorAll(`.afp-doc[data-afp-page="${id}"] .zk-atom`)].map(x => x.textContent), n.w);
    ok(chips.join("|") === "Smart notes|Smart notes|short|by id", "[[x|alias]] chips show the alias; plain links show the title: " + chips.join("|"));
    const md = await ev(id => ZK.noteMd(AFP.get(id)), n.t);
    ok(/\naliases: \["SN", "Zettel method"\]\n/.test(md), "export writes the aliases to front matter");
    const rt = await ev(md => { const m = ZK.importFiles([{ name: "x/Again.md", text: md.replace(/id: "\d+"/, 'id: "199901010000"') }]); return m[0].zk.aliases; }, md);
    ok(JSON.stringify(rt) === '["SN","Zettel method"]', "and import reads them back");
  });

  /* ZK-14 (audit row 106): a Zettlr ID written in the body (pattern (\d{14})) becomes the note ID, so [[ID]] links keep working. */
  await T("ZK-14", async ({ ev, ok }) => {
    const r = await ev(() => { ZK.importFiles([{ name: "z/Thinking.md", text: "# Thinking\n\n@ID:20201117100512\nThinking needs writing. See [[20201117100633]]." }, { name: "z/Writing.md", text: "20201117100633\n\nWriting is thinking. Back to [[Thinking]]." }, { name: "z/Linker.md", text: "Only links: [[20201117100512]] and `20201117100999` in code." }]);
      const by = t => Object.values(S.pages).find(p => p.title === t); return ["Thinking", "Writing", "Linker"].map(t => ({ t, id: by(t).zk.id, in: ZK.backlinks(by(t).id).length })); });
    ok(r[0].id === "20201117100512" && r[1].id === "20201117100633", "IDs written in the body (\"@ID:…\" or a line of its own) are used: " + JSON.stringify(r));
    ok(r[0].in === 2 && r[1].in === 1, "[[ID]] links to those notes resolve");
    ok(r[2].id !== "20201117100512" && r[2].id !== "20201117100999", "an ID inside a [[link]] or code is not the note's own ID");
  });

  /* ZK-15 (audit row 108): export → import keeps the Folgezettel origin (branch-of / follows) of timestamp-ID notes. */
  await T("ZK-15", async ({ ev, ok }) => {
    const files = await ev(async () => { const a = ZK.createNote({ title: "Origin", type: "permanent" }); const s = ZK.newRelated(a.id, "seq"); const b = ZK.newRelated(a.id, "branch"); W9P.flush(); const f = ZK.exportZip(); return f.map(x => ({ name: x.name, text: x.data })); });
    ok(files.some(f => /\nfollows: "202611171000"\n/.test(f.text)) && files.some(f => /\nbranch-of: "202611171000"\n/.test(f.text)), "export writes follows / branch-of");
    // the same profile already holds these IDs: import into the same box renumbers them, and up follows the new IDs
    const same = await ev(f => { const m = ZK.importFiles(f); const by = t => m.find(p => p.title === t); return { o: by("Origin").zk.id, ups: m.filter(p => p.zk.up).map(p => p.zk.up + ":" + p.zk.rel).sort() }; }, files);
    ok(same.ups.length === 2 && same.ups.every(u => u.startsWith(same.o + ":")), "renumbered on import, the origin still points at the imported Origin note: " + JSON.stringify(same));
    const fresh = await ev(f => { Object.values(S.pages).filter(p => p.zk && p.zk.id).forEach(p => AFP.purge(p.id)); W9P.flush(); const m = ZK.importFiles(f); return { ups: m.filter(p => p.zk.up).map(p => p.zk.up + ":" + p.zk.rel).sort(), roots: ZK.tree().roots.map(p => p.title), kids: (ZK.tree().kids.get(m.find(p => p.title === "Origin").id) || []).length }; }, files);
    ok(JSON.stringify(fresh.ups) === '["202611171000:branch","202611171000:seq"]', "into an empty box: IDs kept, follows → sequence, branch-of → branch: " + JSON.stringify(fresh.ups));
    ok(fresh.kids === 1 && fresh.roots.length === 2, "the Sequences tree is rebuilt (the branch hangs under its origin): " + JSON.stringify(fresh));
  });

  /* ZK-16 (audit row 109): Obsidian attachments (![[img.png]], ![](img.png), [[file.pdf]]) come across from a vault ZIP or files. */
  await T("ZK-16", async ({ p, ev, ok, go }) => {
    const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEklEQVR4nGP8z4AATEhsPBwAM9EBBzDn4UwAAAAASUVORK5CYII=";
    const bytes = await ev(png => { const bin = Uint8Array.from(atob(png), c => c.charCodeAt(0)); const big = new Uint8Array(2 * 1024 * 1024 + 10);
      return Array.from(Zip.write([
        { name: "Vault/.obsidian/app.json", data: "{}" },
        { name: "Vault/Notes/Diagram note.md", data: "# Diagram note\n\n![[diagram.png]]\n\nInline ![[diagram.png|120]] and ![alt text](../Assets/photo%201.png).\n\n![[paper.pdf]]\n\nSee [[paper.pdf]] and the huge ![[huge.png]]. Missing: ![[nowhere.png]]" },
        { name: "Vault/Assets/diagram.png", data: bin }, { name: "Vault/Assets/photo 1.png", data: bin }, { name: "Vault/Assets/paper.pdf", data: new TextEncoder().encode("%PDF-1.4 tiny") }, { name: "Vault/Assets/huge.png", data: big }])); }, PNG);
    await go("settings/general");
    await p.click('#viewBody [data-act="zk-import"]'); await settle(p);
    await p.setInputFiles('#modalWrap input[type=file]:not([webkitdirectory])', { name: "vault.zip", mimeType: "application/zip", buffer: Buffer.from(bytes) }); await settle(p);
    const r = await ev(() => { const n = Object.values(S.pages).find(p => p.title === "Diagram note"); return { body: n.body, last: ZK.lastImport, toast: document.querySelector("#toasts").innerText, n: ZK.index().ns.length }; });
    const lines = r.body.split("\n");
    ok(r.n === 1 && /^!\[diagram\]\(data:image\/png;base64,iVBOR[^)]+\)$/.test(lines[0]), "![[diagram.png]] on its own line becomes an image block with the file inside: " + lines[0].slice(0, 60));
    ok(/Inline !\[diagram\]\(data:image\/png;base64,[^)]+\) and !\[alt text\]\(data:image\/png;base64,[^)]+\)\./.test(r.body), "inline ![[img|120]] and a relative ![alt](../Assets/photo%201.png) are rewritten too");
    ok(/^\[paper\.pdf\]\(data:application\/pdf;base64,[^)\s]+ "pdf"\)$/.test(lines[4]) && /See \[paper\.pdf\]\(data:application\/pdf;base64,[^)\s]+\)/.test(r.body), "![[paper.pdf]] becomes a PDF block, [[paper.pdf]] a link to the file");
    ok(/!\[huge\]\(attachment:zka\w+\)/.test(r.body) && r.body.includes("![[nowhere.png]]"), "a file over 2 MB goes to the large-file store as attachment:<id> (wave 12, round-9 audit row 109; see W12N-08); a missing file stays as text");
    ok(r.last.attachments === 4 && r.last.skipped === 0 && r.last.large === 1 && /4 attachments/.test(r.toast), "the toast counts the attachments: " + r.toast);
    await ev(() => go("page-" + Object.values(S.pages).find(p => p.title === "Diagram note").id)); await settle(p);
    const img = await ev(() => [...document.querySelectorAll(".afp-doc img")].filter(i => /^data:/.test(i.src)).map(i => i.naturalWidth));
    ok(img.length >= 2 && img.every(w => w === 4), "the imported images show in the note: " + img);
    // the same from loose files (Choose files / Choose a folder)
    await go("settings/general"); await p.click('#viewBody [data-act="zk-import"]'); await settle(p);
    await p.setInputFiles('#modalWrap input[type=file]:not([webkitdirectory])', [{ name: "Loose.md", mimeType: "text/markdown", buffer: Buffer.from("Look ![](dot.png)") }, { name: "dot.png", mimeType: "image/png", buffer: Buffer.from(PNG, "base64") }]); await settle(p);
    ok(/^Look !\[\]\(data:image\/png;base64,iVBOR/.test(await ev(() => Object.values(S.pages).find(p => p.title === "Loose").body)), "an image chosen with the Markdown files is imported as well");
  });

  /* ZK-17 quotes and backslashes in the front matter: valid YAML out, the same text back in, and older exports still read. */
  await T("ZK-17", async ({ ev, ok }) => {
    const r = await ev(() => {
      const title = 'say "hi" in C:\\Users\\', src = { author: 'Ann "A" \\ Bo', title: "D:\\books\\", year: "2020" }, aliases = ['the "x"', "C:\\new"], props = { path: "E:\\t \"q\"" };
      const p = ZK.createNote({ title, type: "permanent", body: "Body" }); p.zk = Object.assign({}, p.zk, { src, aliases, props });
      const md = ZK.noteMd(p); const back = ZK.importFiles([{ name: "back.md", text: md }])[0];
      const fm = C => ZK.core.frontMatter("---\n" + C + "\n---\n").meta;
      return { md, want: { title, src, aliases, props }, got: { title: back.title, src: { author: back.zk.src.author, title: back.zk.src.title, year: back.zk.src.year }, aliases: back.zk.aliases, props: back.zk.props },
        old: fm('title: "C:\\Users"').title, single: fm("title: 'a\\\\b'").title };
    });
    // JSON strings and double-quoted YAML agree on \\ and \", so JSON.parse checks that each quoted value is well formed
    const line = k => r.md.split("\n").find(l => l.startsWith(k + ": ")).slice(k.length + 2); const parse = s => { try { return JSON.parse(s); } catch (e) { return "INVALID " + s; } };
    ok(parse(line("title")) === r.want.title && parse(line("author")) === r.want.src.author && parse(line("source")) === r.want.src.title, "the title and source are valid quoted YAML: " + line("title"));
    ok(JSON.stringify(parse(line("aliases"))) === JSON.stringify(r.want.aliases), "so are the aliases: " + line("aliases"));
    ok(JSON.stringify(r.got) === JSON.stringify(r.want), "importing the export gives the same title, source, aliases and properties: " + JSON.stringify(r.got));
    ok(r.old === "C:\\Users" && r.single === "a\\\\b", "a lone backslash from an older export and single quotes are read as written");
  });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.log("  - " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
