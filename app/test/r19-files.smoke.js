/* Review round 19: files and attachments (ids R19F-xx); CONTRACT.md "Safe links", "Files as objects", "Large attachments".
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r19-files.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
const H = harness("r19-files.smoke.js");
const { T } = H;
const HTML = "<html><body><script>document.title='RAN'</script>page</body></html>";
/* window.open and <a download> clicks, recorded instead of performed */
const spy = ev => ev(() => { window.__open = []; window.__dl = []; window.open = (u, t) => { window.__open.push(u); return null; }; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); else c.call(this); }; });

H.run(async () => {
  /* R19F-01 (R19-05): a synced attachment type such as "image/png,text/html" passed ATT_VIEW's prefix test, and a blob: URL with
     that type opens as text/html: a page in the app's origin. Stored types are reduced to one bare type, and such a file is
     downloaded, never opened. */
  await T("R19F-01", async ({ p, ev, ok, wait }) => {
    await spy(ev);
    const m = await ev(() => ["image/png,text/html", "text/plain,text/html", "text/plain; charset=x,text/html", "IMAGE/PNG", "audio/mpeg", "text/html", "", "image/svg+xml"].map(t => [t, attMime(t), attView(t)]));
    ok(m[0][1] === "application/octet-stream" && !m[0][2] && !m[1][2] && !m[2][2], "a type list is not a type, and not viewable: " + JSON.stringify(m.slice(0, 3)));
    ok(m[3][1] === "image/png" && m[3][2] && m[4][2] && !m[5][2] && m[6][1] === "application/octet-stream" && !m[7][2], "plain types keep working (PNG, audio viewable; HTML, SVG, none not): " + JSON.stringify(m.slice(3)));
    // the large-file store: whatever type a file was stored with, the Blob it gives back has a bare type
    const st = await ev(async h => { await W7D.files.putFile("r19a", new Blob([h], { type: "image/png,text/html" })); const b = await W7D.files.getFile("r19a"); return b.type; }, HTML);
    ok(st === "application/octet-stream", "W7D.files: a file stored with a type list comes back as octet-stream: " + st);
    // a file downloaded from the sync server's blob store takes the synced record's type: reduced the same way
    const bf = await ev(async h => { const raw = new Blob([h]); const hex = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await raw.arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join(""); return (await W10D.blobFile({ name: "x.png", type: "image/png,text/html", blob: hex }, raw)).type; }, HTML);
    ok(bf === "application/octet-stream", "W10D.blobFile: the synced type list becomes octet-stream: " + bf);
    // the drawer: a task holding such an attachment (as a space member could sync it); att-open downloads it
    const id = await ev(async h => {
      const t = createTask({ title: "Has a file", status: "next" });
      const u = URL.createObjectURL(new Blob([h], { type: "image/png,text/html" }));
      updateTask(t.id, { attachments: [{ id: "r19b", name: "photo.png", type: "image/png,text/html", size: 60, url: u, addedAt: Date.now() }] });
      openDrawer(t.id); return t.id;
    }, HTML);
    await wait(400);
    const href = await ev(() => { const a = document.querySelector('#drawer [data-act="att-open"][data-v="r19b"]'); return a && a.getAttribute("href"); });
    ok(href === "#", "the drawer gives such a file no direct link (middle-click cannot open it): " + href);
    await ev(() => ACT["att-open"](document.querySelector('#drawer [data-act="att-open"][data-v="r19b"]')));
    await wait(200);
    const r = await ev(() => ({ open: window.__open.length, dl: window.__dl }));
    ok(r.open === 0 && r.dl.length === 1 && r.dl[0] === "photo.png", "att-open downloads it under its name instead of opening it in a tab: " + JSON.stringify(r));
    // a real PNG attachment still opens
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Has a file"); const u = URL.createObjectURL(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })); updateTask(t.id, { attachments: [{ id: "r19c", name: "ok.png", type: "image/png", size: 4, url: u, addedAt: Date.now() }] }); renderDrawer(); });
    await wait(300);
    await ev(() => ACT["att-open"](document.querySelector('#drawer [data-act="att-open"][data-v="r19c"]'))); await wait(200);
    ok(await ev(() => window.__open.length === 1 && /^blob:/.test(window.__open[0])), "a PNG still opens in a new tab");
    void id;
  });
  /* R19F-02 (R19-06): Export everything (ZIP) built entry paths from the owner and attachment ids, which are synced data: an id
     such as "../../x" put a ".." path in the ZIP (zip slip in unzip tools that follow it). Ids are now reduced to [A-Za-z0-9_-]. */
  await T("R19F-02", async ({ ev, ok }) => {
    const r = await ev(async () => {
      const t = createTask({ title: "Zip me", status: "next" });
      updateTask(t.id, { attachments: [{ id: "../../../../tmp/evil", name: "a.txt", type: "text/plain", size: 2, data: "data:text/plain;base64,aGk=", addedAt: Date.now() }, { id: "okid1", name: "../b.txt", type: "text/plain", size: 2, data: "data:text/plain;base64,aGk=", addedAt: Date.now() }] });
      const { bytes, manifest } = await W9D.buildZip();
      const names = (await Zip.read(bytes)).map(e => e.name);
      return { paths: manifest.files.map(f => f.path), names };
    });
    ok(r.paths.length === 2 && r.names.every(n => !n.split("/").includes("..") && !n.startsWith("/")), "no ZIP entry has a \"..\" segment: " + JSON.stringify(r.paths));
    ok(r.paths.some(p => p.endsWith("/okid1-.. b.txt")), "a legitimate id keeps its path (the name stays one segment): " + JSON.stringify(r.paths));
  });
  /* R19F-03 (R19-07): the Files page's Download on a file held at another site's address (a synced url) clicked an <a download>
     without a target: a cross-origin address ignores download, so the app's own tab navigated to that site. */
  await T("R19F-03", async ({ ev, ok, wait, go }) => {
    await ev(() => { const t = createTask({ title: "Remote file", status: "next" }); updateTask(t.id, { attachments: [{ id: "r19rem", name: "report.pdf", type: "application/pdf", size: 10, url: "https://files.example.invalid/report.pdf", addedAt: Date.now() }] }); });
    await go("file-r19rem"); await wait(800);
    await ev(() => { window.__a = []; HTMLAnchorElement.prototype.click = function () { window.__a.push({ href: this.href, target: this.target, dl: this.download }); }; });
    await ev(() => document.querySelector('[data-act="fo-dl"]').click()); await wait(200);
    const a = await ev(() => window.__a);
    ok(a.length === 1 && a[0].target === "_blank" && a[0].dl === "report.pdf", "Download opens another site's address in a new tab, never in the app's tab: " + JSON.stringify(a));
  });
});
