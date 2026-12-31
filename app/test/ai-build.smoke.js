/* AI builder (ai-build.js, ai-canvas.js, ai-context.js), ids AIB-xx, cited in docs/benchmarks/FULL-PLANE.md
   (128), FULL-AFFINE.md (118, 124, 126) and FULL-ANYTYPE.md (127). The host model is stubbed with window.claude.use('sample'):
   every prompt is recorded in window.__P and answers are routed by the prompt text. Real mouse and keyboard where the feature
   has a control. Run: node app/test/ai-build.smoke.js */
"use strict";
const { harness, newPage, body, PNG } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("ai-build.smoke.js", { lazy: ["whiteboard", "docsai"] }); // the whiteboard canvas and the page AI tools are Lazy groups
const { T } = H;
const MOCK = () => {
  window.__P = [];
  const rec = p => { const s = typeof p === "string" ? p : JSON.stringify(p); window.__P.push(s); return s; };
  const json = s => {
    if (/proposing changes/.test(s)) {
      const milk = (/\[t:([\w-]+)\] Buy milk/.exec(s) || [])[1], bread = (/\[t:([\w-]+)\] Buy bread/.exec(s) || [])[1];
      return { summary: "Here is a launch plan.", changes: [
        { do: "create_project", ref: "p1", name: "Launch" },
        { do: "create_task", ref: "t1", title: "Write press release", project: "p1", due: "2026-12-05", tags: ["pr"] },
        { do: "update_task", id: "t:" + milk, due: "2026-12-01", priority: 3 },
        { do: "complete_task", id: bread },
        { do: "update_task", id: "no-such-task", title: "ghost" },
        { do: "drop_database" },
      ] };
    }
    if (/starter space/.test(s)) return { name: "Book club", summary: "Our reading circle.",
      props: [{ ref: "author", name: "Author", format: "text" }, { ref: "year", name: "Year", format: "number" }],
      types: [{ ref: "book", name: "Book", plural: "Books", icon: "📚", props: ["author", "year"] }, { ref: "meet", name: "Meeting", icon: "☕", props: [] }],
      objects: [{ type: "book", title: "Dune", body: "Desert planet.", values: { author: "Frank Herbert", year: 1965 } }, { type: "book", title: "Emma", values: { author: "Jane Austen" } }, { type: "ghost", title: "Nope" }],
      projects: [{ name: "Spring season", tasks: [{ title: "Pick the first book", due: "2026-12-10" }, { title: "Book a room" }] }],
      pages: [{ title: "House rules", body: "Be kind." }] };
    if (/whiteboard notes into concrete tasks/.test(s)) return { changes: [{ do: "create_task", title: "Buy apples" }, { do: "create_task", title: "Buy pears", due: "2026-12-02" }] };
    return {};
  };
  const text = s => {
    if (/photo touch-up/.test(s)) return '{"brightness": 110, "contrast": 100, "saturation": 100, "warmth": 0, "sharpen": 0, "style": "bw", "why": "AI-WHY black and white suits it"}';
    if (/self-contained HTML page/.test(s)) return '```html\n<html><head><style>@import url(https://evil.example/x.css); body{background:url(https://evil.example/b.png)}</style><script>alert(1)</script></head><body><h1 onclick="steal()">Signup</h1><img src="https://evil.example/t.png"><a href="javascript:alert(1)">x</a><form action="https://evil.example"><input></form><iframe src="https://evil.example"></iframe><p>Mock-up</p></body></html>\n```';
    if (/Brainstorm ideas about/.test(s)) return "- Garden\n  - Soil\n  - Seeds\n- Water\n  - Rain barrel\n- Light";
    if (/Question:/.test(s)) return "AI-CHAT answer";
    return "AI-OTHER";
  };
  const sample = async msgs => ({ text: text(rec(msgs)) }); sample.text = async p => text(rec(p)); sample.json = async p => json(rec(p));
  window.claude = Object.assign(window.claude || {}, { use: async n => (n === "sample" ? sample : null) });
};
const els = ev => ev(() => [...Edgeless.state.els.values()]);
const board = (ev, list) => ev(list => { const b = AFP.create({ title: "Board", body: "" }); AFP.update(b.id, { mode: "edgeless", edgeless: list }); W9P.flush(); go("page-" + b.id); return b.id; }, list);
const pick = (ev, ids) => ev(ids => { Edgeless.state.sel = new Set(ids); Edgeless._.onSelect(); Edgeless._.draw(); }, ids);
const menu = async (p, wait, act) => { await p.click("#viewBody .edg-insp [data-act=edg-menu]"); await wait(200); await p.click(`#viewBody .edg-menu [data-act="${act}"]`); await wait(700); };
const STICKIES = [{ id: "k1", type: "sticky", x: 300, y: 60, w: 150, h: 120, text: "Get apples" }, { id: "k2", type: "sticky", x: 300, y: 220, w: 150, h: 120, text: "Get pears by 2 Dec" }];
const menuOf = async (p, sel) => { const el = await p.$(sel); await el.scrollIntoViewIfNeeded(); const b = await el.boundingBox(); await p.mouse.move(b.x + 10, b.y + 5); await p.waitForTimeout(150); await p.click(".afe-grip"); await p.waitForTimeout(200); };

H.run(async () => {
  /* AIB-01 (Plane 128): AI chat "Make changes": the model's changes show as a review list; nothing is written before Apply;
     unticked ones are not written; unknown ids are left out; Undo removes what was created and restores what was changed. */
  await T("AIB-01", async ({ p, ev, ok, go }) => {
    await ev(() => { createTask({ title: "Buy milk", status: "next" }); createTask({ title: "Buy bread", status: "next" }); });
    await go("ai-chat");
    await p.click(".aib-mode input"); await p.click("#afaChatQ"); await p.keyboard.type("Plan the launch and move milk to December", { delay: 5 }); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => document.querySelectorAll(".afa-chat-log .aib-plan .aib-ops li").length === 4), "four proposed changes are listed under the answer");
    ok(await ev(() => /2 unknown items left out/.test(document.querySelector(".aib-plan .aib-msg").textContent)), "the unknown task id and the unknown action are left out and counted");
    ok(await ev(() => /New Project: “Launch”/.test(document.querySelector(".aib-plan").textContent) && /Change Task “Buy milk”/.test(document.querySelector(".aib-plan").textContent)), "each change is described in words");
    ok(await ev(() => !all().some(t => t.title === "Write press release") && !Object.values(S.projects).some(x => x.name === "Launch") && !all().find(t => t.title === "Buy milk").due), "nothing is written before Apply");
    ok(await ev(() => /\[t:[\w-]+\] Buy milk/.test(window.__P[window.__P.length - 1]) && /Request: Plan the launch/.test(window.__P[window.__P.length - 1])), "the prompt carries item ids and the request");
    await p.click('.aib-plan input[data-i="3"]'); await p.click('.aib-plan [data-act="aib-apply"]'); await settle(p);
    ok(await ev(() => { const pj = Object.values(S.projects).find(x => x.name === "Launch" && !x.deletedAt); const t = all().find(x => x.title === "Write press release"); const m = all().find(x => x.title === "Buy milk"); return pj && t && t.projectId === pj.id && t.due === "2026-12-05" && t.tags.includes("pr") && m.due === "2026-12-01" && m.priority === 3; }), "Apply writes the picked changes (project, task in it, the changed due date)");
    ok(await ev(() => all().find(x => x.title === "Buy bread").status !== "done"), "the unticked completion is not written");
    await p.click('.aib-plan [data-act="aib-undo"]'); await settle(p);
    ok(await ev(() => !all().some(t => t.title === "Write press release") && !Object.values(S.projects).some(x => x.name === "Launch" && !x.deletedAt) && !all().find(t => t.title === "Buy milk").due && !all().find(t => t.title === "Buy milk").priority), "Undo removes what was created and puts the changed fields back");
    ok(await ev(() => /Undone/.test(document.querySelector(".aib-plan .aib-msg").textContent)), "the list says it was undone");
  }, { init: MOCK });

  /* AIB-02 (privacy): no call in the sandbox or while locked, secrets are redacted from prompts, and without a provider
     "Make changes" asks nothing. */
  await T("AIB-02", async ({ p, ev, ok, go }) => {
    const r = await ev(async () => { const n = window.__P.length; await AFA.ask("Note with key sk-ant-abcdefghijklmnop12345 inside"); return { n: window.__P.length - n, last: window.__P[window.__P.length - 1] }; });
    ok(r.n === 1 && /\[redacted\]/.test(r.last) && !/sk-ant-abcdefghijklmnop12345/.test(r.last), "a key shape is redacted before the prompt is sent");
    const lk = await ev(async () => { document.documentElement.setAttribute("data-lk", ""); const n = window.__P.length; let err = ""; try { await AFA.askJSON("hi"); } catch (e) { err = e.message; } document.documentElement.removeAttribute("data-lk"); return { calls: window.__P.length - n, err }; });
    ok(lk.calls === 0 && /locked/.test(lk.err), "no call while the app is locked");
    await ev(() => ACT["w5b-sb-go"]()); await settle(p);
    const sb = await ev(async () => { const n = window.__P.length; let err = ""; try { await AFA.ask("hi"); } catch (e) { err = e.message; } return { on: Sandbox.active, calls: window.__P.length - n, err }; });
    ok(sb.on && sb.calls === 0 && /sandbox/.test(sb.err), "no call in the sandbox");
    await go("ai-chat"); await p.click(".aib-mode input"); await p.fill("#afaChatQ", "add a task"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => /sandbox/.test(document.querySelector(".afa-chat-log").textContent) && !document.querySelector(".aib-plan")), "Make changes in the sandbox shows why and proposes nothing");
  }, { init: MOCK });
  await T("AIB-02b", async ({ p, ev, ok, go }) => {
    await go("ai-chat"); await p.click(".aib-mode input"); await ev(() => ACT["form:afa-chat"]({ q: { value: "add a task" } })); await settle(p);
    ok(await ev(() => !document.querySelector(".aib-plan") && !!document.querySelector(".afa-chat-log .afa-err")), "with no AI provider nothing is asked and the reason shows");
  });

  /* AIB-03 (Anytype 127): starter space from a description: previewed, created only on Create, all removed by Undo. */
  await T("AIB-03", async ({ p, ev, ok, go }) => {
    await go("library-types"); await settle(p);
    await p.click("#viewBody .aib-st"); await settle(p);
    await p.fill('#modalWrap textarea[name="d"]', "A book club with books, authors and meetings"); await p.click("#modalWrap form button.primary"); await settle(p);
    ok(await ev(() => /Book club/.test(document.querySelector("#modalWrap .aib-st-out h3").textContent)), "the draft shows its name");
    const lines = await ev(() => [...document.querySelectorAll("#modalWrap .aib-ops li")].map(l => l.textContent));
    ok(lines.some(l => /New Property: “Author”/.test(l)) && lines.some(l => /New Type: 📚 “Book”/.test(l) && /Author, Year/.test(l)) && lines.some(l => /New Book: “Dune”/.test(l) && /Frank Herbert/.test(l)) && lines.some(l => /New Project: “Spring season”/.test(l)) && lines.some(l => /New Page: “House rules”/.test(l)), "properties, types, sample objects, a project and a page are previewed: " + lines.length);
    ok(await ev(() => !OM.types().some(t => t.name === "Book") && !Object.values(S.projects).some(x => x.name === "Spring season")), "nothing exists before Create");
    await p.click('#modalWrap [data-act="aib-apply"]'); await settle(p);
    const made = await ev(() => { const bk = OM.types().find(t => t.name === "Book"); const au = OM.props().find(f => f.name === "Author"); const dune = OM.objects().find(r => OM.title(r) === "Dune"); const pj = Object.values(S.projects).find(x => x.name === "Spring season" && !x.deletedAt);
      return { type: !!bk && bk.icon === "📚" && bk.props.length === 2, obj: !!dune && OM.typeIdOf(dune.rec, dune.coll) === bk.id && (dune.rec.cf || {})[au.id] === "Frank Herbert" && /Desert/.test(dune.rec.body || ""), proj: !!pj && all().filter(t => t.projectId === pj.id).length === 2, page: AFP.pages().some(g => g.title === "House rules"), home: AFP.pages().some(g => g.title === "Book club") }; });
    ok(made.type && made.obj && made.proj && made.page && made.home, "Create makes the types with their properties, objects with values, the project with tasks and the pages: " + JSON.stringify(made));
    await p.click('#modalWrap [data-act="aib-undo"]'); await settle(p);
    const gone = await ev(() => ({ t: OM.types().some(t => t.name === "Book" || t.name === "Meeting"), p: OM.props().some(f => f.name === "Author"), o: OM.objects().some(r => OM.title(r) === "Dune"), pj: Object.values(S.projects).some(x => x.name === "Spring season" && !x.deletedAt), pg: AFP.pages().some(g => g.title === "House rules" || g.title === "Book club"), tk: all().some(t => t.title === "Book a room") }));
    ok(!gone.t && !gone.p && !gone.o && !gone.pj && !gone.pg && !gone.tk, "Undo removes everything it made: " + JSON.stringify(gone));
    await ev(() => closeModal()); await p.keyboard.press("Control+k"); await settle(p); await p.keyboard.type("Starter space", { delay: 10 }); await settle(p);
    ok(await ev(() => /Starter space \(AI\)/.test(document.body.innerText)), "the command palette offers it too");
  }, { init: MOCK });

  /* AIB-04 (AFFiNE 118): page chat context: a text file from the device, a text attachment, the whole workspace (a bounded
     summary of the open workspace only, after a dialog; an end-to-end encrypted space needs an extra tick); a PDF without text refused. */
  await T("AIB-04", async ({ p, ev, ok }) => {
    await ev(() => { const w = OrgWs.add("Other"); const t = createTask({ title: "Secret other-workspace task", status: "next" }); OrgWs.move("task", t.id, w.id); createTask({ title: "Visible here task", status: "next" }); const a = createTask({ title: "Has notes file", status: "next" }); a.attachments = [{ id: "att1", name: "minutes.txt", type: "text/plain", data: "data:text/plain;base64," + btoa("ATTACHED MINUTES TEXT") }]; saveTask(a); });
    await newPage(p, "Plan", "Launch plan text"); await settle(p);
    await p.click('#viewBody [data-act="dxa-open"]'); await settle(p);
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:file"); await settle(p);
    await p.setInputFiles("#aibFile", { name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\nFILE CONTEXT LINE") }); await settle(p);
    ok(await ev(() => /📎 notes\.md/.test(document.querySelector("#dxa-panel .dxa-ctx").textContent)), "the file becomes a context chip");
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:file"); await settle(p);
    await p.setInputFiles("#aibFile", { name: "binary.txt", mimeType: "text/plain", buffer: Buffer.from([77, 90, 0, 1, 2, 0, 255]) }); await settle(p);
    ok(await ev(() => !/binary\.txt/.test(document.querySelector("#dxa-panel .dxa-ctx").textContent)), "a binary file named .txt is refused");
    await p.setInputFiles("#aibFile", { name: "saved.html", mimeType: "text/html", buffer: Buffer.from('<html><head><style>.x{color:red}</style></head><body><p>SAVED PAGE TEXT</p><script>var key = "INLINE-SCRIPT-SOURCE";</script></body></html>') }); await settle(p);
    await p.setInputFiles("#aibFile", { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") }); await settle(p);
    ok(await ev(() => !/scan\.pdf/.test(document.querySelector("#dxa-panel .dxa-ctx").textContent) && /No text found in scan\.pdf/.test(document.getElementById("toasts").textContent)), "a PDF without a text layer is refused with the reason (PDF text: R10N-07)");
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:att"); await settle(p);
    await p.click('#modalWrap [data-act="aib-att"]'); await settle(p);
    ok(await ev(() => /📎 minutes\.txt/.test(document.querySelector("#dxa-panel .dxa-ctx").textContent)), "a text attachment of the workspace can be added");
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:ws"); await settle(p);
    ok(await ev(() => /A summary of “Personal” \(about \d+ KB/.test(document.querySelector("#modalWrap").textContent)), "the workspace dialog says what is sent and how much");
    await p.click('#modalWrap [data-act="aib-ws-ok"]'); await settle(p);
    await p.click("#dxa-panel textarea"); await p.keyboard.type("What is planned?", { delay: 5 }); await p.keyboard.press("Control+Enter"); await settle(p);
    const q = await ev(() => window.__P[window.__P.length - 1]);
    ok(/SAVED PAGE TEXT/.test(q) && !/INLINE-SCRIPT-SOURCE|color:red/.test(q), "an HTML file gives its visible text, not the source of its scripts and styles");
    ok(/FILE CONTEXT LINE/.test(q) && /ATTACHED MINUTES TEXT/.test(q) && /Visible here task/.test(q) && /Launch plan text/.test(q), "the prompt carries the file, the attachment and the workspace summary");
    ok(!/Secret other-workspace task/.test(q), "nothing from another workspace is sent");
    ok(await ev(() => AIB.digest().text.length <= 16000), "the summary is bounded");
    // an end-to-end encrypted space: the tick is required
    await ev(() => { window.__realGet = TrellisSpaces.get; TrellisSpaces.get = () => ({ e2e: true }); });
    await p.selectOption("#dxa-panel .dxa-add", "x:aib:ws"); await settle(p);
    ok(await ev(() => /End-to-end encrypted space/.test(document.querySelector("#modalWrap").textContent)), "an encrypted space is named in the dialog");
    const n0 = await ev(() => DXA.chat.state(DX.pageIdNow()).ctx.length);
    await p.click('#modalWrap [data-act="aib-ws-ok"]'); await settle(p);
    ok(await ev(n0 => DXA.chat.state(DX.pageIdNow()).ctx.length === n0 && !document.getElementById("modalWrap").hidden, n0), "without the tick nothing is added");
    await p.click("#aibE2e"); await p.click('#modalWrap [data-act="aib-ws-ok"]'); await settle(p);
    ok(await ev(n0 => DXA.chat.state(DX.pageIdNow()).ctx.length === n0 + 1, n0), "with the tick it is added");
    await ev(() => { TrellisSpaces.get = window.__realGet; });
  }, { init: MOCK });

  /* AIB-05 (AFFiNE 126): whiteboard AI: brainstorm onto the board (mind map, sticky notes), turn notes into tasks (review,
     Apply, Undo), Make it real (cleaned HTML in a sandboxed preview, added as a note). */
  await T("AIB-05", async ({ p, ev, ok, wait }) => {
    await board(ev, STICKIES); await settle(p);
    await pick(ev, ["k1"]); await menu(p, wait, "aib-wb");
    await p.fill('#modalWrap input[name="q"]', "A small garden"); await p.click("#modalWrap form button.primary"); await settle(p);
    let L = await els(ev);
    ok(L.some(e => e.type === "mindmap" && e.text === "A small garden") && ["Garden", "Soil", "Water", "Rain barrel", "Light"].every(t => L.some(e => e.type === "mmnode" && e.text === t)), "a mind map from the brainstorm lands on the board");
    ok(await ev(() => /Build on these whiteboard notes:\nGet apples/.test(window.__P[window.__P.length - 1])), "the selected notes go with the brainstorm");
    await pick(ev, ["k1"]); await menu(p, wait, "aib-wb");
    await p.fill('#modalWrap input[name="q"]', "Watering"); await p.click('#modalWrap input[value="stk"]'); await p.click("#modalWrap form button.primary"); await settle(p);
    L = await els(ev);
    ok(L.filter(e => e.type === "sticky").length === 5 && L.some(e => e.type === "sticky" && /^Garden\n• Soil\n• Seeds/.test(e.text)), "or a grid of sticky notes");
    await pick(ev, ["k1", "k2"]); await menu(p, wait, "aib-wb-tasks");
    ok(await ev(() => document.querySelectorAll("#modalWrap .aib-ops li").length === 2 && !all().some(t => t.title === "Buy apples")), "the notes become a task list to review, nothing created yet");
    await p.click('#modalWrap [data-act="aib-apply"]'); await settle(p);
    ok(await ev(() => all().some(t => t.title === "Buy apples" && t.status === "inbox") && all().some(t => t.title === "Buy pears" && t.due === "2026-12-02")), "Apply creates the tasks");
    await p.click('#modalWrap [data-act="aib-undo"]'); await settle(p);
    ok(await ev(() => !all().some(t => t.title === "Buy apples" || t.title === "Buy pears")), "Undo removes them");
    await ev(() => closeModal());
    await pick(ev, ["k1", "k2"]); await menu(p, wait, "aib-wb-real");
    const fr = await ev(() => { const f = document.querySelector("#modalWrap iframe.aib-real"); return f ? { sb: f.getAttribute("sandbox"), doc: f.srcdoc } : null; });
    ok(fr && fr.sb === ""  && /Content-Security-Policy" content="default-src 'none'/.test(fr.doc) && /Mock-up/.test(fr.doc), "Make it real previews the page in a sandboxed frame without scripts, under a strict CSP");
    ok(!/<script|evil\.example|onclick|javascript:|<form|<iframe|@import/i.test(fr.doc), "scripts, handlers, forms, frames and outside addresses are removed");
    // security review v80: the CSS cleaner decodes escapes first (image\-set(, u\rl()
    const cc = await ev(() => AIB.cleanHTML(String.raw`<style>a{background:image\-set("https://evil.example/a" 1x)}b{background:-webkit-image\-set("https://evil.example/b" 1x)}c{background:u\rl(https://evil.example/c)}</style><p style="background:image\-set('https://evil.example/d' 1x)">x</p>`));
    ok(!/image-set\(|url\(https/i.test(cc.replace(/\\/g, "")), "escaped image-set( and url( are removed from styles too: " + cc.slice(0, 200));
    ok(await ev(() => /Get pears by 2 Dec/.test(window.__P[window.__P.length - 1]) && /sticky at \d+,\d+ size 150×120/.test(window.__P[window.__P.length - 1])), "the prompt describes the selected elements and their layout");
    await p.click('#modalWrap [data-act="aib-real-note"]'); await settle(p);
    ok((await els(ev)).some(e => e.type === "note" && /^```html\n<!doctype html>/.test(e.md)), "Add as a note puts the HTML on the board");
  }, { init: MOCK });

  /* AIB-06 (AFFiNE 124): touch-up and filters on a page picture: the model sees a copy and picks settings (no picture is
     generated); the filters run on this device; Replace writes the new picture; Undo puts the old one back. */
  await T("AIB-06", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Pics", `Intro\n\n![dot|40%](data:image/png;base64,${PNG})\n\nEnd`); await settle(p);
    await menuOf(p, "#viewBody .afp-seg figure");
    await p.click('.afe-block-menu .afe-mi >> text=Touch up and filters (AI)'); await settle(p);
    ok(await ev(() => !!document.querySelector("#modalWrap .aib-tu-img") && document.querySelectorAll('#modalWrap input[type=range][data-aib-tu]').length === 5), "the dialog shows a preview and the adjustments");
    await p.click('#modalWrap [data-act="aib-tu-ai"]'); await settle(p);
    ok(await ev(() => document.querySelector('#modalWrap select[data-aib-tu="style"]').value === "bw" && /AI-WHY/.test(document.querySelector("#modalWrap .aib-tu-why").textContent)), "Suggest (AI) sets the controls from the model's answer");
    ok(await ev(() => window.__P.some(s => /"type":"image"/.test(s) && /"media_type":"image\/jpeg"/.test(s))), "a copy of the picture was sent to the model");
    await p.click('#modalWrap [data-act="aib-tu-ok"]'); await settle(p);
    const b = await body(p, pid);
    const m = /!\[dot\|40%\]\((data:image\/png;base64,[^)]+)\)/.exec(b);
    ok(m && !b.includes(PNG), "Replace writes a new picture into the page");
    const px = await ev(src => new Promise(res => { const i = new Image(); i.onload = () => { const c = document.createElement("canvas"); c.width = 1; c.height = 1; const x = c.getContext("2d"); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, 1, 1).data; res([d[0], d[1], d[2]]); }; i.src = src; }), m[1]);
    ok(px[0] === px[1] && px[1] === px[2], "the black-and-white filter was applied on this device: " + px.join(","));
    await ev(() => S.lastUndo && S.lastUndo()); await settle(p);
    ok((await body(p, pid)).includes(PNG), "Undo puts the original picture back");
    await ev(() => { const c = document.createElement("canvas"); c.width = 4; c.height = 4; const x = c.getContext("2d"); x.fillStyle = "#3080c0"; x.fillRect(0, 0, 4, 4); window.__c = c; });
    const styles = await ev(() => ["sepia", "pixel", "sketch", "poster", "vintage"].map(s => AIB.filtered(window.__c, { b: 100, c: 100, s: 100, w: 20, sh: 30, style: s }, 64).width));
    ok(styles.every(w => w === 4), "every style renders");
  }, { init: MOCK });

  /* AIB-07: phone width, dark: the review list and the starter dialog fit without sideways scrolling. */
  await T("AIB-07", async ({ p, ev, ok, go }) => {
    await ev(() => createTask({ title: "Buy milk", status: "next" }));
    await go("ai-chat"); await p.click(".aib-mode input"); await p.fill("#afaChatQ", "plan the launch"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => !!document.querySelector(".aib-plan") && document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "the review list fits at 400 px");
    await p.keyboard.press("Tab"); ok(await ev(() => !!document.querySelector(".aib-plan input[type=checkbox]") && document.querySelector('.aib-plan [data-act="aib-apply"]').tagName === "BUTTON"), "its controls are real checkboxes and buttons");
  }, { init: MOCK, width: 400, dark: true });
});
