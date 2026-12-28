/* Review round 19: files and attachments (ids R19F-xx); CONTRACT.md "Safe links", "Files as objects", "Large attachments".
   Run: node app/test/files-safety.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("files-safety.smoke.js");
const { T } = H;
const HTML = "<html><body><script>document.title='RAN'</script>page</body></html>";
/* window.open and <a download> clicks, recorded instead of performed */
const spy = ev => ev(() => { window.__open = []; window.__dl = []; window.open = (u, t) => { window.__open.push(u); return null; }; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) window.__dl.push(this.download); else c.call(this); }; });

H.run(async () => {
  /* R19F-01 (R19-05): a synced attachment type such as "image/png,text/html" passed ATT_VIEW's prefix test, and a blob: URL with
     that type opens as text/html: a page in the app's origin. Stored types are reduced to one bare type, and such a file is
     downloaded, never opened. */
  await T("R19F-01", async ({ p, ev, ok }) => {
    await spy(ev);
    const m = await ev(() => ["image/png,text/html", "text/plain,text/html", "text/plain; charset=x,text/html", "IMAGE/PNG", "audio/mpeg", "text/html", "", "image/svg+xml"].map(t => [t, attMime(t), attView(t)]));
    ok(m[0][1] === "application/octet-stream" && !m[0][2] && !m[1][2] && m[2][1] === "text/plain", "a type list is not a type, and not viewable; after a \";\" only the bare type counts: " + JSON.stringify(m.slice(0, 3)));
    const pm = await ev(() => ['video/mp4; codecs="avc1, mp4a"', 'audio/ogg; codecs="opus, vorbis"', "image/png, text/html; x=y"].map(t => [attMime(t), attView(t)]));
    ok(pm[0][0] === "video/mp4" && pm[0][1] && pm[1][0] === "audio/ogg" && pm[2][0] === "application/octet-stream" && !pm[2][1], "a comma inside the parameters keeps the type (video/mp4; codecs=\"avc1, mp4a\"); one in the type part does not: " + JSON.stringify(pm));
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
    await settle(p);
    const href = await ev(() => { const a = document.querySelector('#drawer [data-act="att-open"][data-v="r19b"]'); return a && a.getAttribute("href"); });
    ok(href === "#", "the drawer gives such a file no direct link (middle-click cannot open it): " + href);
    await ev(() => ACT["att-open"](document.querySelector('#drawer [data-act="att-open"][data-v="r19b"]')));
    await settle(p);
    const r = await ev(() => ({ open: window.__open.length, dl: window.__dl }));
    ok(r.open === 0 && r.dl.length === 1 && r.dl[0] === "photo.png", "att-open downloads it under its name instead of opening it in a tab: " + JSON.stringify(r));
    // a real PNG attachment still opens
    await ev(() => { const t = Object.values(S.tasks).find(x => x.title === "Has a file"); const u = URL.createObjectURL(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" })); updateTask(t.id, { attachments: [{ id: "r19c", name: "ok.png", type: "image/png", size: 4, url: u, addedAt: Date.now() }] }); renderDrawer(); });
    await settle(p);
    await ev(() => ACT["att-open"](document.querySelector('#drawer [data-act="att-open"][data-v="r19c"]'))); await settle(p);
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
  /* R19F-04 (R19-07, follow-up): the drawer's att-open saves a non-viewable file through an <a download>; for a synced https:
     address that ignores download and navigated the app's own tab. It now targets a new tab (rel noopener). */
  await T("R19F-04", async ({ ev, ok, wait }) => {
    await ev(() => { const t = createTask({ title: "Remote zip", status: "next" }); updateTask(t.id, { attachments: [{ id: "r19z", name: "pack.zip", type: "application/zip", size: 10, url: "https://files.example.invalid/pack.zip", addedAt: Date.now() }] }); openDrawer(t.id); });
    await wait(300);
    await ev(() => { window.__a = []; window.open = () => { window.__a.push("open"); return null; }; HTMLAnchorElement.prototype.click = function () { window.__a.push({ href: this.href, target: this.target, rel: this.rel, dl: this.download }); }; });
    await ev(() => ACT["att-open"](document.querySelector('#drawer [data-act="att-open"][data-v="r19z"]'))); await wait(200);
    const a = await ev(() => window.__a);
    ok(a.length === 1 && a[0].target === "_blank" && a[0].rel === "noopener" && a[0].dl === "pack.zip" && /^https:/.test(a[0].href), "att-open on another site's file: new tab, noopener: " + JSON.stringify(a));
  });
  /* R19F-05 (R19-09): PDF <object>s built from attachment data (drawer preview, View larger, editor PDF blocks) took the source
     as it was, so a local file whose own type is text/html was embedded with only type="application/pdf" between it and an
     engine that follows the content's type (WebKit, Firefox). Local sources are now re-wrapped as a PDF Blob first. */
  await T("R19F-05", async ({ ev, ok, wait }) => {
    await ev(() => {
      const t = createTask({ title: "Has a pdf", status: "next" });
      window.__html = URL.createObjectURL(new Blob(["<script>parent.__ran=1</script>"], { type: "text/html" }));
      updateTask(t.id, { attachments: [{ id: "r19p", name: "fake.pdf", type: "text/html", size: 30, url: window.__html, addedAt: Date.now() }] }); openDrawer(t.id);
    });
    await wait(800);
    const d = await ev(async () => { const o = document.querySelector("#drawer .vx-prev object"); if (!o) return null; const t = o.data ? (await (await fetch(o.data)).blob()).type : ""; return { data: o.data, same: o.data === window.__html, type: t, pending: o.hasAttribute("data-pdf") }; });
    ok(d && !d.same && !d.pending && /^blob:/.test(d.data) && d.type === "application/pdf", "the drawer's PDF preview embeds a PDF-typed copy, not the text/html original: " + JSON.stringify(d));
    await ev(() => ACT["vx-pdf"](null, null, { v: "r19p" })); await wait(600);
    const m = await ev(async () => { const o = document.querySelector("#modalWrap object.vx-pdf-big"); return o && o.data && o.data !== window.__html ? (await (await fetch(o.data)).blob()).type : "none"; });
    ok(m === "application/pdf", "View larger too: " + m);
    await ev(() => closeModal());
    const e = await ev(async () => { const div = document.createElement("div"); div.innerHTML = AFE.mdToHtml('[fake.pdf](attachment:r19p "pdf")'); document.body.appendChild(div); await new Promise(r => setTimeout(r, 400)); const o = div.querySelector("object"); const r = o ? { pending: o.hasAttribute("data-pdf"), same: o.data === window.__html, type: o.data ? (await (await fetch(o.data)).blob()).type : "" } : null; div.remove(); return r; });
    ok(e && !e.pending && !e.same && e.type === "application/pdf", "an editor PDF block over a local source too: " + JSON.stringify(e));
  });
  /* R19F-06 (R19-10): the page-tree ZIP export made folders from page titles, and its safeName kept "..": a page titled ".."
     wrote entries above the ZIP's root. Titles made only of dots become "_", and Zip.write never writes a "." / ".." segment or
     an absolute path, whoever builds the names. */
  await T("R19F-06", async ({ ev, ok }) => {
    const r = await ev(() => {
      const names = Zip.write([{ name: "../../evil.md", data: "x" }, { name: "/abs.md", data: "x" }, { name: "a/./b/../c.md", data: "x" }, { name: "_rels/.rels", data: "x" }]);
      return Zip.read(names).then(es => es.map(x => x.name));
    });
    ok(r.every(n => !n.startsWith("/") && !n.split("/").some(s => s === ".." || s === ".")) && r.includes("_rels/.rels"), "Zip.write: no \"..\", \".\" or absolute entry; ordinary dot files stay: " + JSON.stringify(r));
    const z = await ev(async () => {
      const root = AFP.create({ title: "Root" }); const mid = AFP.create({ title: "..", parentId: root.id }); AFP.create({ title: "..", parentId: mid.id });
      AFP.test.noDownload = true; AFP.saved.length = 0;
      ACT["afp-exp-zip"](null, null, { v: root.id });
      const f = AFP.saved.find(x => /\.zip$/.test(x.filename)); return (await Zip.read(f.bytes)).map(x => x.name);
    });
    ok(z.length === 3 && z.every(n => !n.split("/").includes("..")), "a page tree with pages titled \"..\" stays inside the ZIP: " + JSON.stringify(z));
  });
});
