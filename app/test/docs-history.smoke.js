/* Version history for pages (js/notes/docs-history.js), ids DXH-xx, cited in docs/benchmarks/FULL-AFFINE.md (149), FULL-PLANE.md (78),
   FULL-ANYTYPE.md (107). Real keyboard typing, the page More menu, the history dialog with the mouse; DXH-03 runs two
   devices on the real sync server.
   Run: node app/test/docs-history.smoke.js   (ONLY=DXH-02 runs one) */
"use strict";
const { harness, typeIn, body, newPage } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const H = harness("docs-history.smoke.js");
const { T } = H;

H.run(async () => {
  /* DXH-01: typing makes versions (coalesced while editing, a new one after leaving the page); the dialog lists them with time
     and device, shows a block diff (added green / removed red), and Restore brings old text back as a new version. */
  await T("DXH-01", async ({ p, ev, ok, wait, go }) => {
    const pid = await newPage(p, "Plan", "");
    await typeIn(p, pid, ["First paragraph", "Enter", "Second paragraph"]);
    await typeIn(p, pid, [" more"]);
    await wait(700);
    let vs = await ev(pid => DXH.list(pid).then(l => l.length), pid);
    ok(vs === 1, "edits within five minutes coalesce into one version: " + vs);
    await go("inbox"); await go("page-" + pid); await wait(300);
    await typeIn(p, pid, ["Enter", "Third paragraph"]); await wait(700);
    vs = await ev(pid => DXH.list(pid).then(l => l.length), pid);
    ok(vs === 2, "after leaving the page the next edit starts a new version: " + vs);
    await p.click('#viewBody [data-act="afp-more"]'); await wait(200);
    await p.click('#modalWrap [data-act="dxh-open"]'); await wait(600);
    const items = await ev(() => [...document.querySelectorAll("#modalWrap .dxh-v")].map(b => b.innerText.replace(/\s+/g, " ")));
    ok(items.length >= 2 && items.every(t => /\d/.test(t) && /this device/.test(t)), "the dialog lists the versions with time and device: " + JSON.stringify(items));
    const added = await ev(() => [...document.querySelectorAll("#modalWrap .dxh-add")].map(x => x.textContent).join("|"));
    ok(/Third paragraph/.test(added), "the newest version's diff marks the added block: " + added);
    await p.click("#modalWrap .dxh-v:nth-of-type(2), #modalWrap .dxh-list .dxh-v >> nth=1"); await wait(500);
    await p.click('#modalWrap [data-act="dxh-mode"][data-v="now"]'); await wait(500);
    const vsNow = await ev(() => ({ add: [...document.querySelectorAll("#modalWrap .dxh-add")].map(x => x.textContent).join("|"), del: document.querySelectorAll("#modalWrap .dxh-del").length }));
    ok(/Third paragraph/.test(vsNow.add), "“Compared with now” shows what the current text added since that version: " + JSON.stringify(vsNow));
    await p.click('#modalWrap [data-act="dxh-restore"]'); await wait(200);
    ok(await ev(() => /Confirm/.test(document.querySelector('#modalWrap [data-act="dxh-restore"]').textContent)), "restore asks for a second click");
    await p.click('#modalWrap [data-act="dxh-restore"]'); await wait(900);
    const b = await body(p, pid);
    ok(!/Third paragraph/.test(b) && /Second paragraph more/.test(b), "the page text is the restored version: " + JSON.stringify(b));
    const after = await ev(pid => DXH.list(pid).then(l => l.map(v => ({ label: v.label || "", third: /Third/.test(v.body || "") }))), pid);
    ok(after.length >= 3 && after[0].label === "restored" && after.some(v => v.third), "the restore is a new version and the replaced text stays in the history: " + JSON.stringify(after));
    ok(await ev(() => /Restored from/.test(document.querySelector("#modalWrap .dxh-list").innerText)), "the restored version is labelled in the list");
  });

  /* DXH-02: retention keeps the newest versions and drops the oldest past the per-page limit; versions older than 90 days go;
     the restore is a local edit stamped now (per-block clocks newer than before). */
  await T("DXH-02", async ({ p, ev, ok }) => {
    const pid = await newPage(p, "Retention", "start");
    const r = await ev(async pid => {
      DXH.cfg.coalesceMs = 0; DXH.cfg.maxPerPage = 6; DXH.cfg.keepMin = 2;
      for (let i = 0; i < 10; i++) { AFP.update(pid, { body: "v" + i }); await DXH.close(pid); }
      await new Promise(r => setTimeout(r, 100));
      return (await DXH.list(pid)).map(v => v.body);
    }, pid);
    ok(r.length <= 7 && r[0] === "v9" && !r.includes("v0"), "at most the limit per page, newest kept: " + JSON.stringify(r));
    const clk = await ev(async pid => {
      const before = JSON.stringify(AFP.get(pid)._clk || {});
      const l = await DXH.list(pid); await DXH.restore(pid, l[3].id);
      return { before, after: JSON.stringify(AFP.get(pid)._clk || {}), body: AFP.get(pid).body, want: l[3].body };
    }, pid);
    ok(clk.body === clk.want && clk.before !== clk.after, "restore writes the old text as a new stamped edit: " + clk.body);
    await settle(p);
  });

  /* DXH-03: synced history: device A's closed version goes to the sync server's blob store and is listed on the page; device B
     sees it with A's device name, previews it and restores it. */
  await T("DXH-03", async ({ ok, dev }) => {
    const A = await dev("Laptop"), B = await dev("Phone");
    const pid = await A.ev(() => { const pg = AFP.create({ title: "Shared", body: "Version one text" }); W9P.flush(); return pg.id; });
    await A.ev(async pid => { DXH.test.alwaysUpload = true; DXH.test.uploadDelay = 0; await DXH.record(pid); await DXH.close(pid); }, pid);
    for (let i = 0; i < 40; i++) { if (await A.ev(pid => (AFP.get(pid).hist || []).length, pid)) break; await A.waitForTimeout(100); }
    ok(await A.ev(pid => (AFP.get(pid).hist || []).length === 1 && /^[0-9a-f]{64}$/.test(AFP.get(pid).hist[0].blob), pid), "the closed version is uploaded and listed on the page record");
    await A.ev(pid => AFP.update(pid, { body: "Version two text" }), pid);
    await A.sync(); await B.sync();
    const rows = await B.ev(pid => DXH.list(pid).then(l => l.map(v => ({ dev: v.devName, remote: !!v.remote }))), pid);
    ok(rows.some(v => v.dev === "Laptop" && v.remote), "device B lists device A's synced version: " + JSON.stringify(rows));
    const restored = await B.ev(async pid => { const l = await DXH.list(pid); const v = l.find(x => x.devName === "Laptop"); await DXH.restore(pid, v.id); return AFP.get(pid).body; }, pid);
    ok(restored === "Version one text", "device B fetches the version from the server and restores it: " + restored);
  }, { server: true, noPage: true });
});
