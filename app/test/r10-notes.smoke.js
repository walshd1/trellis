/* Round-10 audit, package "notes" (ids R10N-xx): notes, docs, the slip box, AI chat context and the whiteboard
   (scratchpad audits FULL-AFFINE, FULL-APPFLOWY, FULL-ZETTELKASTEN, FULL-ANYTYPE, FULL-PLANE round 10).
   R10N-01 a typed [[link]] becomes a chip when the page editor loses focus, no "linkify is not defined" (local mode)
   R10N-02 the same in a shared space, plus member mentions in a page body: the space before "@" stays, a chip, a notice
   R10N-03 an embedded doc (![[…]]) is listed under "Links to"
   R10N-04 "Now" (date and time) in the @ menu and the slash menu
   R10N-05 HTML preview of an html code block (sandboxed frame, no scripts, no network)
   R10N-06 whiteboard lasso selection; laser pointer while presenting
   The server tests (R10N-02) need a copy outside a hidden folder: the sync server does not serve the app from ".claude/…".
   Run: node app/test/r10-notes.smoke.js   (ONLY=R10N-01,… runs some) */
"use strict";
const { harness, typeIn, body, newPage, ED } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const { appUrl, appDir } = require("./browser-lib.js");
const H = harness("r10-notes.smoke.js");
const { T } = H;
const TOK2 = "r10-notes-bo-0123456789abcdef01";
const SPACES = { TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" };


/** A second person on the space server: own context and personal token (the harness's dev() shares the first token). */
async function person(dev, name, token) {
  const d = await dev(name);
  if (token) await d.ev(t => { const c = TrellisStorage.meta.get("w5dServer"); TrellisStorage.meta.set("w5dServer", { url: c.url, token: t }); }, token);
  await d.ev(nm => { S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.debounceMs = 60000; }, name);
  return d;
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error("space sync failed: " + r.err); };
/** Owner A invites D (role) by link and D joins. */
async function invite(A, D, ws, role) {
  await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await A.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await A.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await A.selectOption('form[data-form="spu-invite"] select[name="mode"]', "link");
  await A.click('form[data-form="spu-invite"] button.primary');
  await A.waitForSelector("#spu-link", { timeout: 10000 });
  const link = await A.inputValue("#spu-link"); await A.ev(() => closeModal());
  await D.goto(link); await D.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.click('form[data-form="spu-join"] button.primary');
  await D.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 15000 });
  await D.ev(() => closeModal());
}
/** Ada (owner) and Bo (editor) in one space; returns {A, B, ws} with the space open on A. */
async function team(dev) {
  const A = await person(dev, "Ada Lovelace"), B = await person(dev, "Bo Brown", TOK2);
  const ws = await A.ev(() => TrellisSpaces.create({ name: "Garden club" }).then(r => r.wsId));
  await spSync(A, ws); await invite(A, B, ws, "editor");
  for (const D of [A, B]) { await D.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(D, ws); }
  await A.ev(ws => OrgWs.switchTo(ws), ws);
  return { A, B, ws };
}
/** The texts the mention highlight covers (js/spaces/collab.js markMentions). */
const chips = D => D.ev(() => { const h = CSS.highlights.get("spc-mention"); return h ? [...h].map(r => r.toString()) : []; });
/** A small PDF: a FlateDecode content stream with Tj and a TJ array, and a second font whose 2-byte codes go through a
    ToUnicode map (0001 → Z, 0002 → ü, 0003 → r, 0004 → i, 0005 → c, 0006 → h, 0008 → the emoji after U+1F600, from a range that starts outside the first 65,536 characters). */
function pdf() {
  const zlib = require("zlib");
  const content = "BT /F1 12 Tf 72 720 Td (Hello PDF world) Tj 0 -14 Td [(Sec) 20 (ond) -400 (line)] TJ /F2 12 Tf 0 -14 Td <0001000200030004000500060008> Tj ET";
  const cmap = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <005A> <0002> <00FC> endbfchar 2 beginbfrange <0003> <0006> [<0072> <0069> <0063> <0068>] <0007> <0008> <D83DDE00> endbfrange endcmap end end";
  const z = zlib.deflateSync(Buffer.from(content, "latin1"));
  const parts = [Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n"),
    Buffer.from(`4 0 obj << /Length ${z.length} /Filter /FlateDecode >>\nstream\n`), z, Buffer.from("\nendstream\nendobj\n"),
    Buffer.from(`5 0 obj << /Length ${cmap.length} >>\nstream\n${cmap}\nendstream\nendobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`)];
  return Buffer.concat(parts);
}
const inbox = D => D.ev(() => { try { return JSON.parse(localStorage.getItem("trellis-plx-inbox-v1") || "[]"); } catch (e) { return []; } });

H.run(async () => {
  /* R10N-01 (FULL-PLANE bug 1, FULL-AFFINE B1, FULL-ANYTYPE bug 1): the focusout handler of the page editor called linkify,
     which templates-and-daily-ui.js never took from W11N. Typing [[Target]] and leaving the editor (no re-render) threw. */
  await T("R10N-01", async ({ p, ok, ev }) => {
    await ev(() => AFP.create({ title: "Target note", body: "x" }));
    const pid = await newPage(p, "Linker", "Start");
    await typeIn(p, pid, ["Enter", "see [[Target note]] here"]);
    await ev(() => { if (window.W9P) W9P.flush(); }); await settle(p);
    // leave the editor for a control that does not re-render the page
    await ev(() => { const b = document.createElement("button"); b.id = "r10n-out"; b.textContent = "out"; document.body.appendChild(b); });
    await p.focus("#r10n-out"); await settle(p);
    const chip = await ev(pid => { const ed = document.querySelector(`#viewBody .afp-doc[data-afp-page="${pid}"] .afe-ed`); const c = ed && ed.querySelector(".w11n-link, .afp-mention"); return c ? c.textContent : null; }, pid);
    ok(chip && /Target note/.test(chip), "the typed [[link]] is a chip once focus leaves the editor: " + chip);
    const b = await body(p, pid);
    ok(/^Start\n\nsee \[\[Target note\]\] here$/.test(b), "the body keeps the link Markdown: " + JSON.stringify(b));
    await ev(() => go("inbox")); await settle(p); await ev(pid => go("page-" + pid), pid); await settle(p);
    await p.focus("#r10n-out"); await settle(p);
    ok((await body(p, pid)) === b, "opening the page again leaves the body as it was: " + JSON.stringify(await body(p, pid)));
  });

  /* R10N-02 (FULL-AFFINE B1/B2 row 31, FULL-APPFLOWY row 32): in a shared space, leaving the page editor linkifies without
     an error; "@Bo" + Enter keeps the space before "@", inserts a member chip, and Bo gets a mention notice for the page. */
  await T("R10N-02", async ({ ok, dev }) => {
    const { A, B, ws } = await team(dev);
    await A.ev(() => AFP.create({ title: "Seed list", body: "x" }));
    const pid = await A.ev(ws => { const pg = AFP.create({ title: "Meeting", body: "Agenda", workspaceId: ws }); W9P.flush(); go("page-" + pg.id); return pg.id; }, ws);
    await A.waitForTimeout(800);
    await typeIn(A, pid, ["Enter", "Ask @Bo"]); await A.waitForTimeout(500);
    const sug = await A.ev(() => [...document.querySelectorAll(".afe-m-date .afe-mi")].map(e => e.textContent).join(" | "));
    ok(/Bo Brown/.test(sug), "@ in a space page offers the member: " + sug);
    await A.keyboard.press("Enter"); await A.waitForTimeout(300); await A.keyboard.type("about [[Seed list]]", { delay: 15 }); await A.waitForTimeout(400);
    await A.waitForTimeout(200); const c1 = await chips(A);
    ok(c1.length === 1 && c1[0] === "@Bo Brown", "the mention is drawn as a chip (a CSS highlight over the text): " + JSON.stringify(c1));
    await A.ev(() => { const b = document.createElement("button"); b.id = "r10n-out"; b.textContent = "out"; document.body.appendChild(b); });
    await A.focus("#r10n-out"); await A.waitForTimeout(300); // live session on: leaving the editor must not throw
    const b = await body(A, pid);
    ok(/Ask @Bo Brown about \[\[Seed list\]\]$/.test(b), "the space before @ stays and the body holds the mention: " + JSON.stringify(b));
    await A.ev(() => Promise.all([...TrellisCollab.T.pending.values()].map(pd => { clearTimeout(pd.timer); TrellisCollab.T.pending.clear(); return TrellisCollab.flushMentions(pd); })));
    let got = []; for (let i = 0; i < 20 && !got.some(e => e.pid === pid); i++) { await B.ev(ws => TrellisCollab.pullInbox(ws), ws); await B.waitForTimeout(300); got = await inbox(B); }
    ok(got.some(e => e.pid === pid && e.k === "mention"), "Bo gets a mention notice for the page: " + JSON.stringify(got).slice(0, 200));
    // once the live session has ended, leaving the editor turns the typed [[link]] into a chip
    for (let i = 0; i < 60 && (await A.ev(() => window.TrellisLiveEdit ? TrellisLiveEdit.sessions().length : 0)); i++) await A.waitForTimeout(250);
    await A.click(ED(pid)); await A.focus("#r10n-out"); await A.waitForTimeout(300);
    ok(await A.ev(pid => !!document.querySelector(`#viewBody .afp-doc[data-afp-page="${pid}"] .afe-ed .w11n-link`), pid), "leaving the editor in a space turns [[Seed list]] into a chip");
    ok((await body(A, pid)) === b, "the body is unchanged by the chips");
    await A.ev(() => go("inbox")); await A.waitForTimeout(300); await A.ev(pid => go("page-" + pid), pid); await A.waitForTimeout(800);
    ok(JSON.stringify(await chips(A)) === '["@Bo Brown"]', "the mention is drawn as a chip when the page opens again");
    await A.focus("#r10n-out"); await A.waitForTimeout(300);
    ok((await body(A, pid)) === b, "opening the page again does not change the body: " + JSON.stringify(await body(A, pid)));
  }, { server: true, serverEnv: Object.assign({ TRELLIS_SYNC_TOKENS: "docs-wave-token-0123456789abcdef," + TOK2 }, SPACES), noPage: true });

  /* R10N-03 (FULL-AFFINE B3, row 24): an embedded doc (![[…]]) is listed under "Links to" in the Links panel. */
  await T("R10N-03", async ({ p, ok, ev }) => {
    const ids = await ev(() => ({ src: AFP.create({ title: "Source doc", body: "Embedded text" }).id, lnk: AFP.create({ title: "Linked doc", body: "y" }).id }));
    const pid = await newPage(p, "Hub", `Intro\n\n![[Source doc]]\n\nSee [[page:${ids.lnk}|Linked doc]].`); await settle(p);
    await p.click("#viewBody .dxk-links summary"); await settle(p);
    const lt = await ev(() => { const s = document.querySelector("#viewBody .dxk-links section"); return s ? s.innerText : ""; });
    ok(/Source doc/.test(lt) && /Linked doc/.test(lt), "Links to lists the embedded doc and the linked doc: " + lt.replace(/\n/g, " | "));
    void pid;
  });

  /* R10N-04 (FULL-AFFINE row 30): "Now" (today and the current time) in the @ menu and as a slash command. */
  await T("R10N-04", async ({ p, ok, ev }) => {
    const pid = await newPage(p, "Log", "Start");
    await typeIn(p, pid, ["Enter", "Met @"]); await settle(p);
    const items = await ev(() => [...document.querySelectorAll(".afe-m-date .afe-mi")].map(b => b.textContent));
    ok(items.some(t => /^📅Now/.test(t) && /10:00/.test(t)), "the @ menu offers Now with the current time: " + JSON.stringify(items));
    await p.keyboard.type("now", { delay: 20 }); await settle(p); await p.keyboard.press("Enter"); await settle(p);
    await typeIn(p, pid, ["Enter", "/now"]); await settle(p);
    const sl = await ev(() => [...document.querySelectorAll(".afe-m-slash .afe-mi")].map(b => b.textContent).slice(0, 3));
    ok(/Now/.test(sl[0] || ""), "the slash menu offers Now first for /now: " + JSON.stringify(sl));
    await p.keyboard.press("Enter"); await settle(p);
    const b = await body(p, pid);
    ok((b.match(/@date\(2026-11-18 10:00\)/g) || []).length === 2, "both insert a date-and-time chip: " + JSON.stringify(b));
    ok(await ev(() => document.querySelectorAll('#viewBody .afe-ed .afe-date[data-time="10:00"]').length === 2), "shown as chips with the time");
  });

  /* R10N-05 (FULL-AFFINE row 9): an html code block has a Preview toggle: a sandboxed frame (no scripts, no network) under
     the code that follows edits; the Markdown is unchanged and other languages get no toggle. */
  await T("R10N-05", async ({ p, ok, ev }) => {
    const src = "Intro\n\n```html\n<h1 style=\"color:red\">Hello</h1><script>parent.document.title='RAN'</script><img src=\"https://x.invalid/a.png\">\n```\n\n```js\nlet a = 1\n```";
    const pid = await newPage(p, "Snippets", src); await settle(p);
    const btns = await ev(() => [...document.querySelectorAll("#viewBody .afe-code")].map(c => [c.dataset.lang, !!c.querySelector(".dxr-pvbtn")]));
    ok(JSON.stringify(btns) === '[["html",true],["js",false]]' || JSON.stringify(btns) === '[["html",true],["javascript",false]]', "only the html block has a Preview toggle: " + JSON.stringify(btns));
    await p.click('#viewBody .afe-code[data-lang="html"] .dxr-pvbtn'); await settle(p);
    const f =await ev(() => { const fr = document.querySelector('#viewBody .afe-code[data-lang="html"] > iframe.dxr-pv'); return fr && { sb: fr.getAttribute("sandbox"), csp: /default-src 'none'/.test(fr.srcdoc), pressed: document.querySelector(".dxr-pvbtn").getAttribute("aria-pressed") }; });
    ok(f && f.sb === "" && f.csp && f.pressed === "true", "a sandboxed frame without script permission and with a no-network CSP: " + JSON.stringify(f));
    const fr = p.frames().find(x => x !== p.mainFrame());
    const h1 = fr ? await fr.evaluate(() => { const h = document.querySelector("h1"); return h ? h.textContent + "|" + getComputedStyle(h).color : null; }).catch(e => "ERR " + e.message) : null;
    ok(h1 === "Hello|rgb(255, 0, 0)", "the frame renders the HTML with its inline style: " + h1);
    ok(await ev(() => document.title !== "RAN"), "the script in the block did not run");
    ok((await body(p, pid)) === src, "the page Markdown is unchanged");
    await p.click('#viewBody .afe-code[data-lang="html"] .dxr-pvbtn'); await settle(p);
    ok(await ev(() => !document.querySelector("#viewBody iframe.dxr-pv")), "the toggle closes the preview");
  });

  /* R10N-06 (FULL-AFFINE rows 173, 174): the whiteboard's lasso tool (L) selects what a free-form loop encloses; while
     presenting, the laser pointer (L or the bar button) draws a fading trail and clicks no longer change the slide. */
  await T("R10N-06", async ({ p, ok, wait, ev }) => {
    const id = await ev(() => AFP.create({ title: "Board" }).id);
    await ev(id => go("page-" + id), id); await wait(300);
    await p.click('#viewBody [data-act="edg-mode"][data-v="edgeless"]'); await p.waitForSelector("#viewBody .edg"); await wait(300);
    const scr = (x, y) => ev(([x, y]) => { const s = Edgeless.state; const r = s.svg.getBoundingClientRect(); return { x: r.left + x * s.view.s + s.view.tx, y: r.top + y * s.view.s + s.view.ty }; }, [x, y]);
    const path = async pts => { const s = []; for (const q of pts) s.push(await scr(q[0], q[1])); await p.mouse.move(s[0].x, s[0].y); await p.mouse.down(); for (const q of s.slice(1)) await p.mouse.move(q.x, q.y, { steps: 4 }); await p.mouse.up(); await wait(150); };
    await p.click("#viewBody .edg svg");
    await ev(() => { const R = Edgeless._, s = Edgeless.state; [[20, 20], [300, 20], [20, 260]].forEach(([x, y]) => { const e = { id: R.newId(), type: "shape", kind: "rect", x, y, w: 100, h: 80, style: R.defStyle("shape"), z: R.nextZ() }; s.els.set(e.id, e); }); const f = { id: R.newId(), type: "frame", x: 280, y: 0, w: 160, h: 140, title: "Frame 1", z: R.nextZ() }; s.els.set(f.id, f); R.commit("add"); R.draw(); }); await wait(200);
    const ids = await ev(() => [...Edgeless.state.els.values()].filter(e => e.type === "shape").sort((a, b) => a.x - b.x || a.y - b.y).map(e => e.id));
    ok(ids.length === 3, "three shapes on the board: " + JSON.stringify(await ev(() => [...Edgeless.state.els.values()].map(e => e.type + "@" + Math.round(e.x) + "," + Math.round(e.y)))));
    await ev(() => Edgeless.state.host.focus()); await p.keyboard.press("l"); await wait(100);
    ok(await ev(() => Edgeless.state.tool === "lasso" && !!document.querySelector('.edg-tools [data-v="lasso"]')), "L picks the lasso tool (on the toolbar)");
    // a loop around the two shapes on the left (x 20–120), not the one at x 300
    await path([[0, 0], [160, -10], [170, 200], [150, 380], [0, 390], [-20, 200], [0, 0]]);
    const sel = await ev(() => [...Edgeless.state.sel]);
    ok(sel.length === 2 && sel.includes(ids[0]) && sel.includes(ids[1]) && !sel.includes(ids[2]), "the lasso selects the two shapes inside the loop: " + JSON.stringify(sel));
    // presenting: laser pointer
    await ev(() => Edgeless._.present()); await wait(300); ok(await ev(() => !!document.querySelector(".edg-pres")), "the presentation opens");
    await p.click(".edg-pres [data-act=edg-pres-laser]"); await wait(100);
    for (let i = 0; i < 6; i++) await p.mouse.move(300 + i * 30, 300 + i * 10);
    await wait(50);
    const on = await ev(() => ({ l: Edgeless._.laser(), cv: !!document.querySelector(".edg-pres canvas.edg-laser"), pressed: document.querySelector(".edg-plaser").getAttribute("aria-pressed") }));
    ok(on.l.on && on.l.pts > 2 && on.cv && on.pressed === "true", "the laser draws a trail on a canvas over the slide: " + JSON.stringify(on));
    await wait(1000); await p.mouse.move(301, 301); await p.mouse.move(300, 300); await wait(900);
    ok((await ev(() => Edgeless._.laser().pts)) <= 2, "the trail fades away");
    ok(await ev(() => Edgeless.state.els.size > 0 && (AFP.get(Edgeless.state.pid).edgeless || []).every(e => e.type !== "laser")), "nothing is added to the board");
    await p.keyboard.press("l"); await wait(100);
    ok(await ev(() => !Edgeless._.laser().on && !document.querySelector(".edg-pres canvas.edg-laser")), "L turns the laser off");
    await p.keyboard.press("Escape"); await wait(200);
  });

  /* R10N-07 (FULL-APPFLOWY 175, FULL-AFFINE 118): the page's AI chat takes a PDF (its text layer, read on the device: a
     compressed content stream, a TJ array, a font with a ToUnicode map) and a collection's docs as context; a PDF without
     text is refused with the reason. */
  await T("R10N-07", async ({ p, ok, ev }) => {
    await ev(() => Lazy.load("docsai"));
    const colId = await ev(() => { const a = AFP.create({ title: "Spec A", body: "ALPHA SPEC BODY" }), b = AFP.create({ title: "Spec B", body: "BETA SPEC BODY" }); AFP.create({ title: "Outside", body: "OUTSIDE BODY" }); const c = DocsOrg.create("collection", "Launch docs"); DocsOrg.add(c.id, a.id); DocsOrg.add(c.id, b.id); return c.id; });
    const pid = await newPage(p, "Plan", "Plan text"); await settle(p);
    await p.click('#viewBody [data-act="dxa-open"]'); await settle(p);
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:file"); await settle(p);
    await p.setInputFiles("#aibFile", { name: "report.pdf", mimeType: "application/pdf", buffer: pdf() }); await settle(p);
    const ctx = () => ev(pid => DXA.chat.state(pid).ctx.map(c => ({ label: c.label, text: c.text })), pid);
    let c = await ctx(); const pc = c.find(x => /report\.pdf/.test(x.label));
    ok(pc && /Hello PDF world/.test(pc.text) && /Second line/.test(pc.text) && /Zürich\u{1F601}/u.test(pc.text), "the PDF's text becomes a context chip: " + JSON.stringify(pc && pc.text));
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:file"); await settle(p);
    await p.setInputFiles("#aibFile", { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj << >> endobj\n%%EOF") }); await settle(p);
    ok(await ev(() => /No text found in scan\.pdf/.test(document.getElementById("toasts").textContent)), "a PDF without a text layer is refused with the reason");
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:coll"); await settle(p);
    const mt = await ev(() => document.querySelector("#modalWrap").textContent);
    ok(/Launch docs/.test(mt) && /2 items/.test(mt), "the collection picker lists the collection with its size: " + mt);
    await p.click('#modalWrap [data-act="aib-coll"]'); await settle(p);
    c = await ctx(); const cc = c.find(x => /Launch docs/.test(x.label));
    ok(cc && /ALPHA SPEC BODY/.test(cc.text) && /BETA SPEC BODY/.test(cc.text) && !/OUTSIDE BODY/.test(cc.text), "the collection's docs (only) become a context chip");
    void colId;
  });

  /* R10N-08 (FULL-ZETTELKASTEN 136, bug 1): a ```mermaid block draws its diagram with every outside host blocked: Mermaid
     comes from vendor/ (scripts/build-web.js ensureVendor pins it). Skipped when app/vendor has no copy yet. */
  await T("R10N-08", async ({ p, ok, ev }) => {
    // the copy the page loads: the served build's (TRELLIS_APP_DIR) when one is served, else app/vendor's
    const vendored = require("path").join(appDir() || require("path").join(__dirname, ".."), "vendor", "mermaid.min.js");
    if (!require("fs").existsSync(vendored)) { console.log("  skip - R10N-08: no " + vendored + " (run node scripts/build-web.js, or ensureVendor; a build that could not download Mermaid has none)"); return; }
    const ext = []; p.on("request", r => { if (/^https?:/.test(r.url())) ext.push(r.url()); });
    await newPage(p, "Diagram", "Flow\n\n```mermaid\ngraph TD\n  Start --> Finish\n```");
    await p.waitForFunction(() => { const m = document.querySelector("#viewBody .afe-mermaid"); return m && /ok|off|err/.test(m.dataset.state || ""); }, null, { timeout: 20000 }).catch(() => {});
    const r = await ev(() => { const m = document.querySelector("#viewBody .afe-mermaid"); return m ? { st: m.dataset.state, svg: !!m.querySelector("svg"), txt: [...m.querySelectorAll("svg .nodeLabel, svg text, svg foreignObject")].map(x => x.textContent).join(" ").slice(0, 80) } : null; });
    ok(r && r.st === "ok" && r.svg && /Start/.test(r.txt) && /Finish/.test(r.txt), "the diagram is drawn offline: " + JSON.stringify(r));
    ok(!ext.some(u => /mermaid/.test(u) && !(appUrl() && u.startsWith(appUrl()))), "no CDN request for Mermaid: " + JSON.stringify(ext)); // a served build fetches its own vendor/ copy
    await settle(p);
  });

  /* R10N-09 (FULL-ZETTELKASTEN bug 2): an excluded word matches the raw Markdown: B links A only by its ID ([[<id>]], shown
     as A's title "Zebra stripes"), so "zebra -stripes" keeps B and drops A; a word B really contains still excludes it. */
  await T("R10N-09", async ({ p, ok, ev }) => {
    await ev(() => { ZK.setCfg({ on: true }); const a = ZK.createNote({ title: "Zebra stripes", type: "permanent", body: "Black and white." }); ZK.createNote({ title: "Camouflage", type: "permanent", body: `Animals hide. See [[${a.zk.id}]].` }); ZK.createNote({ title: "Flies", type: "permanent", body: "Zebra flies bite." }); W9P.flush(); });
    await ev(() => go("zk")); await settle(p);
    const sq = async q => { await p.fill("#zk-q", q); await settle(p); return ev(() => [...document.querySelectorAll("#zk-results .zk-row .row-title")].map(x => x.textContent.replace(/^\S+\s+/, "")).sort()); };
    const r1 = await sq("zebra");
    ok(JSON.stringify(r1) === '["Camouflage","Flies","Zebra stripes"]', "zebra finds the note, its linker (through the link title) and the other: " + JSON.stringify(r1));
    const r2 = await sq("zebra -stripes");
    ok(JSON.stringify(r2) === '["Camouflage","Flies"]', "zebra -stripes keeps the note that only links by ID: " + JSON.stringify(r2));
    const r3 = await sq("zebra -bite");
    ok(JSON.stringify(r3) === '["Camouflage","Zebra stripes"]', "a word in a note's own text still excludes it: " + JSON.stringify(r3));
  });

  /* R10N-10 (FULL-ZETTELKASTEN 50): graph colour groups defined by a search; a note takes the first matching group's colour,
     others are grey; the groups are kept in the synced slip-box settings. */
  await T("R10N-10", async ({ p, ok, ev }) => {
    await ev(() => { ZK.setCfg({ on: true }); ZK.createNote({ title: "Neural nets", type: "permanent", body: "About #ai" }); ZK.createNote({ title: "Paper on AI", type: "literature", body: "Read it. #ai" }); ZK.createNote({ title: "Some book", type: "literature", body: "Pages." }); ZK.createNote({ title: "Gardening", type: "permanent", body: "Soil." }); W9P.flush(); });
    await ev(() => go("zk-graph")); await settle(p);
    await p.selectOption('#viewBody select[data-act-change="zk-g-color"]', "query"); await settle(p);
    for (const [i, q, col] of [[0, "tag:ai", "#ff0000"], [1, "type:literature", "#0000ff"]]) {
      await p.click('#viewBody [data-act="zk-gg-add"]'); await settle(p);
      await p.fill(`#viewBody input[data-act-change="zk-gg-q"][data-v="${i}"]`, q); await p.press(`#viewBody input[data-act-change="zk-gg-q"][data-v="${i}"]`, "Enter"); await p.locator("#viewBody .zk-gbar").click({ position: { x: 2, y: 2 } }); await settle(p);
      await ev(([i, col]) => { const el = document.querySelector(`#viewBody input[data-act-change="zk-gg-col"][data-v="${i}"]`); el.value = col; el.dispatchEvent(new Event("change", { bubbles: true })); }, [i, col]); await settle(p);
    }
    const cols = await ev(() => Object.fromEntries(ZK.graph().cache.nodes.map(n => [n.p.title, n.color])));
    ok(cols["Neural nets"] === "#ff0000" && cols["Paper on AI"] === "#ff0000" && cols["Some book"] === "#0000ff" && cols["Gardening"] === "#8A8F98", "first matching group wins, the rest grey: " + JSON.stringify(cols));
    ok(await ev(() => JSON.stringify(S.settings.zk.gGroups.map(g => g.q))) === '["tag:ai","type:literature"]', "the groups are stored in the slip-box settings");
  });

  /* R10N-11 (FULL-ZETTELKASTEN 86): year-suffix disambiguation (2020a / 2020b) in the built-in author-date styles and in CSL
     styles that ask for it (Harvard), and CSL locale files: terms and month names in another language, loaded in Settings. */
  await T("R10N-11", async ({ p, ok, ev, go }) => {
    const { Citations: W11Bib } = require("../js/notes/citations-core.js"); const W12Csl = require("../js/notes/csl.js");
    const lib = { a1: { id: "a1", type: "book", title: "Alpha", author: [{ family: "Luhmann", given: "Niklas" }], issued: { "date-parts": [[1981]] } }, a2: { id: "a2", type: "book", title: "Beta", author: [{ family: "Luhmann", given: "Niklas" }], issued: { "date-parts": [[1981]] } }, b: { id: "b", type: "book", title: "Gamma", author: [{ family: "Ahrens", given: "Sönke" }, { family: "Weber", given: "Max" }], issued: { "date-parts": [[2017, 3, 4]] } } };
    const keys = ["a2", "b", "a1"]; const ctx = { order: keys, lib };
    const ch = W11Bib.cluster([{ key: "a1" }, { key: "a2" }, { key: "b" }], lib, "chicago", false, ctx).text;
    const chb = W11Bib.bibliography(keys, lib, "chicago").map(e => e.text);
    ok(/Luhmann 1981a/.test(ch) && /Luhmann 1981b/.test(ch) && /Ahrens and Weber 2017(?![a-z])/.test(ch), "Chicago: same author and year get a / b in the citation: " + ch);
    ok(chb.some(t => /1981a\. Alpha/.test(t)) && chb.some(t => /1981b\. Beta/.test(t)), "… and in the reference list: " + JSON.stringify(chb));
    const H = W12Csl.compile(W12Csl.BUILTIN.harvard, "harvard");
    const hc = H.cluster([{ key: "a1" }, { key: "a2" }], lib, false, ctx).text, hb = H.bibliography(keys, lib).map(e => e.text);
    ok(/1981a/.test(hc) && /1981b/.test(hc), "Harvard (CSL, disambiguate-add-year-suffix): " + hc);
    ok(hb.some(t => /\(1981a\) Beta/.test(t)) && hb.some(t => /\(1981b\) Alpha/.test(t)) && /^\(Luhmann 1981b; Luhmann 1981a\)$/.test(hc), "… lettered in its bibliography order (ties: citation order), the same in text and list: " + JSON.stringify(hb));
    const DE = '<?xml version="1.0" encoding="utf-8"?><locale xmlns="http://purl.org/net/xbiblio/csl" version="1.0" xml:lang="de-DE"><terms><term name="and">und</term><term name="no date" form="short">o. J.</term><term name="month-03">März</term></terms></locale>';
    const HD = W12Csl.compile(W12Csl.BUILTIN.harvard, "harvard", { locale: DE });
    const hd = HD.cluster([{ key: "b" }], lib, false, ctx).text;
    ok(/Ahrens und Weber/.test(hd), "a CSL locale file puts the terms in its language: " + hd);
    const M = '<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0"><info><title>M</title><id>m</id></info><citation><layout><date variable="issued"><date-part name="day" suffix=". "/><date-part name="month"/></date></layout></citation></style>';
    ok(W12Csl.compile(M, "m", { locale: DE }).cluster([{ key: "b" }], lib, false, ctx).text === "4. März", "… and its month names");
    // in the app: the Settings button takes a locale file as well as a style
    await go("settings/general"); await settle(p);
    const inp = '#viewBody input[data-act-change="w12n-csl-file"]';
    if (!(await p.$(inp))) { await ev(() => { const s = document.querySelector('[data-settings-cat], [data-act="set-cat"][data-v="general"]'); if (s) s.click(); }); await settle(p); }
    await p.setInputFiles(inp, { name: "locales-de-DE.xml", mimeType: "application/xml", buffer: Buffer.from(DE) }); await settle(p);
    ok(await ev(() => S.settings.w12nCslLocale && S.settings.w12nCslLocale.lang === "de-DE" && /Ahrens und Weber/.test(W11Bib.cluster([{ key: "b" }], { b: { id: "b", type: "book", title: "G", author: [{ family: "Ahrens" }, { family: "Weber" }], issued: { "date-parts": [[2017]] } } }, "harvard", false).text)), "loading the locale file in Settings applies it to the CSL styles");
  });

  /* R10N-12 (FULL-ANYTYPE gap 3, rows 1 and 10): file objects can be linked from the [[ picker (a chip that opens the file
     page), are found by the search box, and are offered by Object and Files property pickers. */
  await T("R10N-12", async ({ p, ok, ev }) => {
    const att = await ev(() => { const t = createTask({ title: "Budget task", status: "next" }); updateTask(t.id, { attachments: [{ id: "attbud1", name: "budget-sheet.png", type: "image/png", size: 70, data: "data:image/png;base64,iVBORw0KGgo=", addedAt: Date.now() }] }); return "attbud1"; });
    await p.waitForFunction(() => OM.fileList().some(f => f.name === "budget-sheet.png"), null, { timeout: 15000 });
    const pid = await newPage(p, "Notes", "Start"); await settle(p);
    await typeIn(p, pid, [" [[budg"]); await settle(p);
    const pick = await ev(() => W11N.picker && W11N.picker.items ? W11N.picker.items.map(x => x.kind + ":" + x.label) : []);
    ok(pick.includes("file:budget-sheet.png"), "the [[ picker offers the file: " + JSON.stringify(pick));
    await ev(() => { const i = W11N.picker.items.findIndex(x => x.kind === "file"); const b = document.querySelector(`#w11n-lp [data-i="${i}"]`); b.click(); }); await settle(p);
    const b = await body(p, pid);
    ok(b.includes(`[[file:${att}|budget-sheet.png]]`), "the link is stored as [[file:id|name]]: " + JSON.stringify(b));
    const chip = await ev(() => { const c = document.querySelector('#viewBody .afe-ed .afe-tlink[data-route^="file-"]'); return c ? c.dataset.route + "|" + c.textContent : null; });
    ok(chip === `file-${att}|📎 budget-sheet.png`, "a chip that opens the file page: " + chip);
    await ev(() => go("inbox")); await settle(p); await ev(pid => go("page-" + pid), pid); await settle(p);
    ok(await ev(att => !!document.querySelector(`#viewBody .afe-ed .afe-tlink[data-route="file-${att}"]`), att), "the chip is drawn again when the page opens");
    await p.click(`#viewBody .afe-ed .afe-tlink[data-route="file-${att}"]`); await settle(p);
    ok(await ev(att => S.route === "file-" + att, att), "clicking it opens the file page");
    // the search box
    await p.fill("#search", "budget-sheet"); await settle(p);
    ok(await ev(() => /budget-sheet\.png/.test((document.querySelector("#viewBody .om-fsearch") || {}).textContent || "")), "the search lists the file");
    await ev(() => { document.getElementById("search").value = ""; S.search = ""; });
    // an Object property and a Files property on a page
    const ids = await ev(() => { const pg = AFP.create({ title: "Report" }); const po = OM.createProp({ name: "Source", ptype: "object" }); const pf = OM.createProp({ name: "Scans", ptype: "files" }); OM.patchRec("pages", pg.id, { lprops: [po.id, pf.id] }); return { pg: pg.id, po: po.id, pf: pf.id }; });
    await ev(id => go("page-" + id), ids.pg); await settle(p);
    await p.fill(`#viewBody input[data-om-objq][data-p="${ids.po}"]`, "budget"); await settle(p);
    const hit = await ev(() => [...document.querySelectorAll("#viewBody .om-objhit")].map(b => b.textContent));
    ok(hit.some(t => /budget-sheet\.png/.test(t)), "the Object property's search offers the file: " + JSON.stringify(hit));
    await p.click('#viewBody .om-objhit[data-file]'); await settle(p);
    const v = await ev(([pg, po]) => (AFP.get(pg).cf || {})[po], [ids.pg, ids.po]);
    ok(JSON.stringify(v) === JSON.stringify(["fo-" + att]) && await ev(att => !!OM.row("fo-" + att), att), "picking it stores the file object (its record made on the way): " + JSON.stringify(v));
    await p.selectOption(`#viewBody select[data-act-change="om-file-pick"][data-p="${ids.pf}"]`, att); await settle(p);
    const fv = await ev(([pg, pf]) => (AFP.get(pg).cf || {})[pf], [ids.pg, ids.pf]);
    ok(Array.isArray(fv) && fv.length === 1 && fv[0].file === att && fv[0].name === "budget-sheet.png", "the Files property takes an existing file: " + JSON.stringify(fv));
    ok(await ev(att => !!document.querySelector(`#viewBody [data-om-props] a[data-route="file-${att}"]`), att), "shown as a link to the file page");
  });

  /* R10N-13 (FULL-APPFLOWY gap 9): dragging a page with the mouse onto another page in the sidebar nests it (the auditor's
     own gesture: press on the page, move, release over the middle of the other page). */
  await T("R10N-13", async ({ p, ok, ev }) => {
    const ids = await ev(() => { const a = AFP.create({ title: "Parent doc", body: "p" }), b = AFP.create({ title: "Child doc", body: "c" }); AFP.create({ title: "Third doc", body: "t" }); W9P.flush(); render(); return { a: a.id, b: b.id }; });
    await settle(p);
    const src = p.locator(`#side [data-nav-group="afp-pages"] [data-route="page-${ids.b}"]`).first(), dst = p.locator(`#side [data-nav-group="afp-pages"] [data-route="page-${ids.a}"]`).first();
    await src.scrollIntoViewIfNeeded(); await dst.scrollIntoViewIfNeeded(); await settle(p);
    const sb = await src.boundingBox(), db = await dst.boundingBox();
    await p.mouse.move(sb.x + 20, sb.y + sb.height / 2); await p.mouse.down(); await p.mouse.move(sb.x + 30, sb.y + 5, { steps: 3 }); await p.mouse.move(db.x + 40, db.y + db.height / 2, { steps: 10 }); await settle(p);
    const hint = await ev(id => { const el = document.querySelector(`#side [data-afp-drag="${id}"]`); return el ? el.className : ""; }, ids.a);
    await p.mouse.up(); await settle(p);
    ok(await ev(id => AFP.get(id).parentId, ids.b) === ids.a, "the dragged page is now inside the other one");
    ok(/afp-drop-inside/.test(hint), "the target showed the drop-inside highlight while dragging: " + hint);
    ok(await ev(id => !!document.querySelector(`#side [data-nav-group="afp-pages"] [data-route="page-${id}"]`), ids.b), "the sidebar shows it under its new parent (opened)");
    // a long tree: holding a dragged page at the bottom edge scrolls the sidebar so a page below the fold can be reached
    const far = await ev(() => { for (let i = 0; i < 40; i++) AFP.create({ title: "Filler " + String(i).padStart(2, "0"), body: "x" }); const z = AFP.create({ title: "Zeta target", body: "z" }); W9P.flush(); render(); return z.id; }); await settle(p);
    const s2 = p.locator(`#side [data-nav-group="afp-pages"] [data-route="page-${ids.a}"]`).first(); await s2.scrollIntoViewIfNeeded(); const b2 = await s2.boundingBox();
    const pos0 = await ev(() => { const s = document.scrollingElement; const side = document.getElementById("side"); return [s.scrollTop, side.scrollTop, [...side.querySelectorAll("*")].reduce((m, x) => m + x.scrollTop, 0)]; });
    await p.mouse.move(b2.x + 20, b2.y + b2.height / 2); await p.mouse.down(); await p.mouse.move(b2.x + 30, b2.y + 5, { steps: 3 });
    const vh = await ev(() => { const side = document.getElementById("side"); let x = side; for (let el of side.querySelectorAll("*")) if (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 2) { x = el; break; } const r = x.getBoundingClientRect(); return Math.min(r.bottom, innerHeight); });
    for (let i = 0; i < 40; i++) await p.mouse.move(b2.x + 40, vh - 8 - (i % 2), { steps: 1 });
    const pos1 = await ev(() => { const s = document.scrollingElement; const side = document.getElementById("side"); return [s.scrollTop, side.scrollTop, [...side.querySelectorAll("*")].reduce((m, x) => m + x.scrollTop, 0)]; });
    await p.keyboard.press("Escape"); await p.mouse.up(); await settle(p);
    ok(pos1.some((v, i) => v > pos0[i] + 20), "dragging at the sidebar's bottom edge scrolls it: " + JSON.stringify([pos0, pos1]));
    void far;
  });
});
