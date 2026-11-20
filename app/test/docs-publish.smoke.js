/* Publish to the web and standalone HTML (js/docs-publish.js, server/src/publish.js, lib/doc-render.js), ids DXP-xx, cited in
   docs/benchmarks/FULL-AFFINE.md (129, 130, 133), FULL-PLANE.md (47, 73, 80), FULL-ANYTYPE.md (118). Real mouse and keyboard;
   the real sync server serves the app and the public pages.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/docs-publish.smoke.js   (ONLY=DXP-03 runs one; needs a checkout path
   without dot-folders, because the sync server's static file server refuses them) */
"use strict";
const { harness, newPage } = require("./docs-lib");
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
  await T("DXP-04", async ({ p, ev, ok, wait }) => {
    const pid = await newPage(p, "Offline doc", "Hello **world**\n\n<script>alert(1)</script>");
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxp-open"]'); await wait(400);
    ok(await ev(() => /needs your own Trellis Sync server/.test(document.querySelector("#modalWrap .dxp").innerText)), "the dialog says publishing needs a sync server");
    await p.click('#modalWrap [data-act="dxp-html"]'); await wait(200);
    const f = await ev(() => DX.saved[DX.saved.length - 1]);
    ok(f && /\.html$/.test(f.filename) && /<strong>world<\/strong>/.test(f.text) && !/<script/i.test(f.text) && /&lt;script&gt;/.test(f.text), "the standalone page is saved without scripts: " + (f && f.filename));
  });

  /* DXP-05: a project view as a public read-only table. */
  await T("DXP-05", async ({ p, ev, ok, wait }) => {
    const pid = await ev(() => { const pj = createProject({ name: "Roadmap" }); createTask({ title: "Design review", projectId: pj.id, status: "next" }); createTask({ title: "Ship it", projectId: pj.id, status: "next" }); return pj.id; });
    const it = await ev(pid => DXP.publish("view:project:" + pid), pid);
    const g = await pubGet(p, it.url);
    ok(/Design review/.test(g.text) && /Ship it/.test(g.text) && /<th>Task<\/th>/.test(g.text), "the view's rows show on the public page");
  }, { server: true, clock: false });
});
