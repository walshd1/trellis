/* Round 10 clean-room build, wave D in the page (W13S-xx): the index.html stub (W13D.safeHref at start, js/platform/native-shell.js
   loaded later and only when it has something to do), N8 previews and links, and the Email capture (IMAP) card against the
   real sync server. Clock pinned by the harness; outbound requests other than the local server are aborted.
   Run: node app/test/native-shell.smoke.js (from a path without dot folders) */
"use strict";
const { harness, PNG } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("native-shell.smoke.js");
const { T } = H;
const SVG = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>window.pwned=1</script></svg>').toString("base64");
const HTMLF = "data:text/html;base64," + Buffer.from("<script>window.pwned=2</script><p>hi</p>").toString("base64");
const IMG = "data:image/png;base64," + PNG;
const init = ([SVG, HTMLF, IMG]) => { try { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify({
  tasks: { tw1: { id: "tw1", title: "Logo review", status: "next", notes: "See [the logo](javascript:alert(1)) and [site](https://example.org)", createdAt: 1700000000000, updatedAt: 1700000000000, attachments: [
    { id: "aw1", name: "logo.svg", type: "image/svg+xml", size: 90, data: SVG, addedAt: 1700000000000 }, { id: "aw2", name: "page.html", type: "text/html", size: 40, data: HTMLF, addedAt: 1700000000000 },
    { id: "aw3", name: "photo.png", type: "image/png", size: 68, data: IMG, addedAt: 1700000000000 }] } }, projects: {}, settings: {} })); } catch (e) { /* no storage */ } };
const INIT = { init: { content: `(${init})(${JSON.stringify([SVG, HTMLF, IMG])})` } };

H.run(async () => {
  /* W13S-01: W13D.safeHref exists from the start; without a sync server or the apps the module is never loaded. */
  await T("W13S-01", async ({ p, ev, ok }) => {
    ok(await ev(() => typeof W13D === "object" && W13D.safeHref("javascript:alert(1)") === null && W13D.safeHref("https://a.example/") === "https://a.example/"), "W13D.safeHref is there at start-up");
    await p.clock.runFor(4000);
    ok(await ev(() => !W13D.full && !document.querySelector('script[src="js/platform/native-shell.js"]')), "no server, no apps: js/platform/native-shell.js is not loaded");
  }, INIT);

  /* W13S-02 (N8): an SVG and an HTML attachment are offered as downloads, not shown inline; a PNG still is. A javascript:
     link in notes is not clickable. */
  await T("W13S-02", async ({ p, ev, ok, go }) => {
    await go("file-aw1"); await settle(p);
    ok(await ev(() => !!document.querySelector("#foPrev") && !document.querySelector("#foPrev img, #foPrev object, #foPrev iframe") && document.querySelector("#foPrev").dataset.kind === "other"), "image/svg+xml: no inline preview");
    ok(await ev(() => { const a = document.querySelector('.fo-actions [data-act="fo-dl"]'); return !!a && !document.querySelector('.fo-actions [href^="data:"]'); }), "image/svg+xml: Download is offered (wave E5: a button that saves a blob: copy under the file's name, W13E-06)");
    await go("file-aw2"); await settle(p);
    ok(await ev(() => !document.querySelector("#foPrev pre, #foPrev iframe, #foPrev object") && document.querySelector("#foPrev").dataset.kind === "other"), "text/html: not rendered inline (not even as text)");
    await go("file-aw3"); await settle(p);
    ok(await ev(() => !!document.querySelector("#foPrev img.fo-img")), "image/png still previews inline");
    await go("files"); await settle(p);
    ok(await ev(() => !document.querySelector('#foRows tr[data-fo="aw1"] img') && !!document.querySelector('#foRows tr[data-fo="aw3"] img')), "the library shows thumbnails for raster images only");
    ok(await ev(() => !window.pwned), "no script from the files ran");
    await go("next"); await settle(p);
    await ev(() => openDrawer("tw1")); await settle(p);
    const links = await ev(() => [...document.querySelectorAll("#drawer a, .drawer a")].map(a => a.getAttribute("href") || ""));
    ok(!links.some(h => /^\s*javascript:/i.test(h)) && links.some(h => /^https:/.test(h) && new URL(h).host === "example.org"), "the javascript: link in notes is not clickable: " + JSON.stringify(links.filter(h => !h.startsWith("#"))));
  }, INIT);

  /* W13S-03 (244): with a Trellis Sync server, the module loads after start and Settings → Integrations has the Email capture
     (IMAP) card; saving shows the server's exact error (a private address is refused) and stores nothing. */
  await T("W13S-03", async ({ dev, ok, h }) => {
    const d = await dev("Laptop");
    await d.waitForFunction(() => window.W13D && W13D.full, null, { timeout: 15000 });
    await d.ev(() => go("settings/integrations")); await d.waitForTimeout(800);
    await d.waitForSelector('[data-sec="w13d-imap"] form[data-form="w13d-imap"]', { timeout: 8000 });
    ok(await d.ev(() => /Email capture \(IMAP\)/.test(document.querySelector('[data-sec="w13d-imap"] h3').textContent)), "the card is in Settings → Integrations");
    await d.fill('[data-sec="w13d-imap"] input[name="host"]', "127.0.0.1");
    await d.fill('[data-sec="w13d-imap"] input[name="user"]', "ann@example.org");
    await d.fill('[data-sec="w13d-imap"] input[name="password"]', "app-pass-1234");
    await d.click('[data-sec="w13d-imap"] button[type="submit"]');
    await d.waitForFunction(() => /private network/.test((document.querySelector('[data-sec="w13d-imap"] [role="alert"]') || {}).textContent || ""), null, { timeout: 8000 });
    ok(true, "the server's refusal is shown (private address)");
    const r = await fetch(h.base + "/v1/integrations/imap", { headers: { Authorization: "Bearer " + require("./docs-lib").TOKEN } }).then(x => x.json());
    ok(r.configured === false && !JSON.stringify(r).includes("app-pass"), "nothing stored, no password in GET");
  }, { server: true, noPage: true });
});
