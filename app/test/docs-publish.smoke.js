/* Publish to the web and standalone HTML (js/notes/docs-publish.js, server/src/publish.js, lib/doc-render.js), ids DXP-xx, cited in
   docs/benchmarks/FULL-AFFINE.md (129, 130, 133), FULL-PLANE.md (47, 73, 80), FULL-ANYTYPE.md (118). Real mouse and keyboard;
   the real sync server serves the app and the public pages.
   Run: node app/test/docs-publish.smoke.js   (ONLY=DXP-03 runs one; needs a checkout path
   without dot-folders, because the sync server's static file server refuses them) */
"use strict";
const { harness, newPage } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const { bundled } = require("./browser-lib.js");
const H = harness("docs-publish.smoke.js");
const { T } = H;
const pubGet = (p, url) => p.evaluate(u => fetch(u).then(async r => ({ status: r.status, text: await r.text(), csp: r.headers.get("content-security-policy") })), url);

H.run(async () => {
  /* DXP-01: page More → Share and publish → Publish: an unguessable link that shows this page only; copy; unpublish (two clicks). */
  await T("DXP-01", async ({ p, ev, ok, wait }) => {
    await ev(() => { AFP.create({ title: "Private sibling", body: "SIBLING-SECRET" }); W9P.flush(); });
    const pid = await newPage(p, "Launch plan", "## Goals\n\nShip the **beta** on Friday.\n\n[[page:x|a mention]]");
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxp-open"]'); await wait(500);
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(900);
    const url = await ev(() => (document.querySelector("#modalWrap .dxp-url") || {}).value || "");
    ok(/\/p\/[A-Za-z0-9_-]{32}$/.test(url), "the dialog shows the public link: " + url);
    const g = await pubGet(p, url);
    ok(g.status === 200 && /Launch plan/.test(g.text) && /<strong>beta<\/strong>/.test(g.text) && !/SIBLING-SECRET/.test(g.text) && !/<script/i.test(g.text), "the link shows this page only, without scripts");
    ok(/default-src 'none'/.test(g.csp), "with the strict CSP");
    await p.click('#modalWrap [data-act="dxp-copy"]'); await wait(150);
    ok(await ev(u => DX.copied === u, url), "Copy link copies it");
    await ev(() => { DXP.test.autoDelay = 50; }); await ev(pid => AFP.update(pid, { body: "Ship the **beta** on Monday." }), pid); await wait(1200);
    ok(/Monday/.test((await pubGet(p, url)).text), "a change to the page is published automatically");
    await ev(() => closeModal()); await p.click('#viewBody [data-act="afp-more"]'); await wait(200); await p.click('#modalWrap [data-act="dxp-open"]'); await wait(500);
    await p.click('#modalWrap [data-act="dxp-unpublish"]'); await wait(200);
    ok(await ev(() => /Confirm/.test(document.querySelector('#modalWrap [data-act="dxp-unpublish"]').textContent)), "unpublish asks for a second click");
    await p.click('#modalWrap [data-act="dxp-unpublish"]'); await wait(700);
    ok((await pubGet(p, url)).status === 404, "after unpublishing the link answers 404");
  }, { server: true, clock: false });

  /* DXP-01b: sharing a whiteboard before the whiteboard code is in waits for it (the dialog was empty). */
  await T("DXP-01b", async ({ p, ev, ok }) => {
    const src = bundled("js/whiteboard/edgeless.js"); let release = null; const held = new Promise(r => { release = r; });
    await p.route(u => u.pathname.endsWith("/" + src), async r => { await held; await r.continue(); });
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
    const pid = await newPage(p, "Board page", "");
    await ev(pid => { AFP.update(pid, { edgeless: [{ id: "n1", type: "note", x: 0, y: 0, w: 200, h: 100, z: "a0", md: "On the board" }] }); W9P.flush(); }, pid);
    ok(await ev(() => !Lazy.loaded("whiteboard")), "the whiteboard code is held back");
    await ev(pid => { DXP.open("board:" + pid); }, pid); await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r())))); release();
    ok(await p.waitForSelector("#modalWrap .dxp .dxp-mode", { timeout: 15000 }).then(() => true, () => false), "the Share dialog of the board has its content");
  }, { server: true, clock: false });

  /* DXP-02: an end-to-end encrypted library: publishing needs the warning ticked first. */
  await T("DXP-02", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Encrypted notes", "Readable copy");
    await ev(() => { TrellisSync.getCodec = () => ({ on: true }); });
    await ev(pid => DXP.open("page:" + pid), pid); await wait(500);
    ok(await ev(() => /end-to-end encrypted/.test(document.querySelector("#modalWrap .dxp").innerText)), "the dialog warns that an unencrypted copy will be uploaded");
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(300);
    ok(await ev(() => !document.querySelector("#modalWrap .dxp-url") && /Tick the box/.test(document.querySelector("#modalWrap .dxp").innerText)), "nothing is published until the box is ticked");
    await p.click("#modalWrap #dxp-ack"); await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(900);
    ok(await ev(() => !!document.querySelector("#modalWrap .dxp-url")), "after ticking it publishes");
  }, { server: true, clock: false });

  /* DXP-02b: the answers to a form of an encrypted library wait on the server sealed; this device opens them, and a new
     passphrase gives the form a new seal. */
  await T("DXP-02b", async ({ p, ev, ok }) => {
    const on = pass => ev(async pass => { const r = SyncEnc.state().on ? SyncEnc.rotate(pass) : SyncEnc.enable(pass, { remember: true, derive: true }); await r; return syncNow("selfhosted-web").then(() => "ok", e => "err:" + (e && (e.code || e.message))); }, pass);
    const r = await on("a passphrase for the form drill"); ok(r === "ok", "the library is encrypted: " + r);
    const it = await ev(async () => DXP.publish("form:" + createProject({ name: "Help desk" }).id)); ok(it && it.sealSalt === await ev(() => SyncEnc.state().salt), "the form is published with a seal");
    const say = async text => { const f = await p.context().newPage(); await f.goto(it.url); await f.fill('[name="f0"]', text); await f.click('button[type="submit"]'); await f.waitForLoadState(); const b = await f.textContent("body"); await f.close(); return /Thank you/.test(b); };
    const waiting = () => ev(async id => JSON.stringify(await DXP.call("GET", `/v1/publish/${id}/submissions`)), it.id);
    ok(await say("A very private question"), "a stranger answers"); const w = await waiting(); ok(/"sealed"/.test(w) && !/private question/.test(w), "the server keeps it sealed");
    ok((await ev(() => DXP.pullAnswers())) === 1 && await ev(() => Object.values(S.tasks).some(t => t.title === "A very private question" && t.status === "inbox")), "this device opens it as an Inbox task"); ok(JSON.parse(await waiting()).items.length === 0, "and it leaves the server");
    ok(await say("Before the change"), "another answer waits"); const r2 = await on("another passphrase for the form drill"); ok(r2 === "ok", "the passphrase changes: " + r2);
    await ev(() => ServerFeatures._h.srvReset()); // the key change gave this device a new credential; the address and token are looked up again after 5 s
    await ev(() => DXP.pullAnswers()); // (the sync may have fetched it already)
    ok((await ev(() => Object.values(S.tasks).filter(t => t.title === "Before the change").length)) === 1, "an answer sealed before the change still opens, once: " + await waiting());
    ok(await ev(async id => (await DXP.list()).find(x => x.id === id).sealSalt === SyncEnc.state().salt, it.id), "the form has a seal under the new key");
  }, { server: true, clock: false, serverEnv: { TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" } });

  /* DXP-03: a project's intake form, filled in by a stranger in a real browser page; the answer arrives in the Inbox after a sync. */
  await T("DXP-03", async ({ p, ev, ok, wait, go }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Website" }); return pj.id; });
    await go("project-" + pid); await wait(300);
    await p.click('#viewBody [data-act="dxp-share-view"], #viewHead [data-act="dxp-share-view"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxp-open"][data-v^="form:"]'); await wait(500);
    await p.click('#modalWrap [data-act="dxp-publish"]'); await wait(900);
    const url = await ev(() => document.querySelector("#modalWrap .dxp-url").value);
    const ctx = p.context(); const f = await ctx.newPage(); f.errs = []; f.on("pageerror", e => f.errs.push(e.message));
    await f.route(/^https?:\/\//, r => (r.request().url().startsWith(url.split("/p/")[0]) ? r.continue() : r.abort()));
    await f.goto(url);
    await f.click("#f0"); await f.keyboard.type("Contact form is broken", { delay: 10 });
    await f.click("#f1"); await f.keyboard.type("It shows an error.", { delay: 10 });
    await f.click('button[type="submit"]'); await f.waitForLoadState(); await f.waitForTimeout(300);
    ok(/Thank you/.test(await f.textContent("body")), "the stranger sees a thank-you page");
    ok(f.errs.length === 0 && !(await f.content()).includes("<script"), "the public form page runs no script");
    await ev(() => syncNow("selfhosted-web")); await wait(1500);
    const t = await ev(() => Object.values(S.tasks).find(x => x.title === "Contact form is broken"));
    ok(t && t.status === "inbox" && /It shows an error/.test(t.notes), "after a sync the answer is an Inbox task: " + JSON.stringify(t && { s: t.status, n: t.notes }));
    await f.close();
  }, { server: true, clock: false, serverEnv: { TRELLIS_SYNC_PUBLISH_MIN_FILL_MS: "0" } });

  /* DXP-04: no sync server: the dialog explains it and offers a standalone HTML file (no scripts, images inlined). */
  await T("DXP-04", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Offline doc", "Hello **world**\n\n<script>alert(1)</script>");
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p);
    await p.click('#modalWrap [data-act="dxp-open"]'); await settle(p);
    ok(await ev(() => /needs your own Trellis Sync server/.test(document.querySelector("#modalWrap .dxp").innerText)), "the dialog says publishing needs a sync server");
    await p.click('#modalWrap [data-act="dxp-html"]'); await settle(p);
    const f = await ev(() => DX.saved[DX.saved.length - 1]);
    ok(f && /\.html$/.test(f.filename) && /<strong>world<\/strong>/.test(f.text) && !/<script/i.test(f.text) && /&lt;script&gt;/.test(f.text), "the standalone page is saved without scripts: " + (f && f.filename));
  });

  /* DXP-05: a project view as a public read-only table. */
  await T("DXP-05", async ({ p, ev, ok }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Roadmap" }); createTask({ title: "Design review", projectId: pj.id, status: "next" }); createTask({ title: "Ship it", projectId: pj.id, status: "next" }); return pj.id; });
    const it = await ev(pid => DXP.publish("view:project:" + pid), pid);
    const g = await pubGet(p, it.url);
    ok(/Design review/.test(g.text) && /Ship it/.test(g.text) && (/<th>Task<\/th>/.test(g.text) || /<ul class="vl">/.test(g.text)), "the view's rows show on the public page (in the view's layout: a list view publishes as a list, FULL-PLANE 48)");
  }, { server: true, clock: false });

  /* DXP-06 (round-3 audit fix, FULL-PLANE bug 3): a published view and a published form update by themselves, debounced:
     renaming an item, narrowing the view's filter and changing the form's fields each reach the public page; a burst of
     changes is one upload; a change that does not alter the copy uploads nothing. Failed before the fix (pages only). */
  await T("DXP-06", async ({ p, ev, ok, wait }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Roadmap" }); createTask({ title: "Design review", projectId: pj.id, status: "next" }); createTask({ title: "Ship it", projectId: pj.id, status: "next", tags: ["release"] }); return pj.id; });
    const it = await ev(pid => DXP.publish("view:project:" + pid), pid);
    await ev(() => { DXP.test.autoDelay = 300; DXP.autoUpdates = 0; });
    const until = async (re, not) => { for (let i = 0; i < 40; i++) { const g = await pubGet(p, it.url); if (re.test(g.text) && !(not && not.test(g.text))) return true; await wait(150); } return false; };
    await ev(pid => { const t = Object.values(S.tasks).find(x => x.title === "Design review"); updateTask(t.id, { title: "Design review v2" }); }, pid);
    ok(await until(/Design review v2/), "renaming an item updates the published view by itself");
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Ship it"); for (let i = 1; i <= 5; i++) updateTask(t.id, { title: "Ship it " + i }); });
    ok(await until(/Ship it 5/), "a burst of edits ends up on the page");
    const n1 = await ev(() => DXP.autoUpdates);
    ok(n1 === 2, "debounced: one upload per burst (2 so far): " + n1);
    await ev(pid => { const pj = S.projects[pid]; const v = ProjectUI.activeView(pj); v.filter = "#release"; saveProject(pj); }, pid);
    ok(await until(/Ship it 5/, /Design review v2/), "narrowing the view's filter updates the published view");
    await ev(pid => { const pj = S.projects[pid]; pj.color = "#123456"; saveProject(pj); }, pid);
    await wait(900);
    ok((await ev(() => DXP.autoUpdates)) === 3, "a change that leaves the copy as it was uploads nothing");
    // the project's intake form: its fields change
    const f = await ev(pid => DXP.publish("form:" + pid), pid);
    await ev(pid => { const pj = S.projects[pid]; pj.views = (pj.views || []).concat([{ id: "fv1", kind: "form", name: "Form", form: { title: "Ask the team", fields: ["notes", "due"] } }]); saveProject(pj); }, pid);
    let seen = false; for (let i = 0; i < 40 && !seen; i++) { const g = await pubGet(p, f.url); seen = /Ask the team/.test(g.text) && /type="date"/.test(g.text); if (!seen) await wait(150); }
    ok(seen, "changing the form's title and fields updates the published form");
  }, { server: true, clock: false });
});
