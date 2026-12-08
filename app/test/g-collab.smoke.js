/* Wave G, package "collab": Settings controls for Vikunja's default relation type and kanban counts (VK-T18 / VK-V26), labels
   per project (Plane 104) and the recovery phrase as the account (Anytype 103). Ids GCO-xx.
   GCO-01 Vikunja T18: Settings → Choose how Trellis works has "Default relation type" (C26); a choice there preselects the
          relation picker in the task drawer; the Vikunja look's defaults put it back to Related.
   GCO-02 Vikunja V26: "Always show the task count on kanban columns" (C47): off, a column without a limit shows no count; on,
          every column shows its count; the Vikunja look's defaults turn it off, the Plane look's on.
   GCO-03 Plane 104: labels per project (C41, on with the Plane look's defaults): project settings → Labels adds, colours and
          removes the project's labels; the task drawer's label picker then shows only the project's labels (plus the
          task's own); a label typed in the drawer joins the project's labels; off, every label is offered again; the labels
          travel in the project record (JSON backup, settings file shape, sync keys).
   GCO-04 Anytype 103 (needs the sync server serving the page, so run from a folder outside .claude/): device A turns
          encryption on with a generated recovery phrase and phrase sign-in (its switch starts off: A turns it on); a fresh
          device B signs in with only the words
          (the server address is this page's own) and gets the library; wrong words are refused with a message; the device
          stores the derived token, never the words (then, at its first sync, its own device credential instead: j-devices);
          A turns phrase sign-in off (after a confirmation) and the token stops working; B, which the words added, is removed
          with them (k-data), so its device credential stops working too.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/g-collab.smoke.js   (ONLY=GCO-03 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const { lazyIdle } = require("./wait-lib");
let n = 0; const fails = []; let browser;
const ok0 = id => (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
const skip = id => process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x));
const T = async (id, fn) => {
  if (skip(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(250));
  try { await fn({ p, ev, wait, go, ok: ok0(id) }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
const TOKEN = "gco-smoke-alice-0123456789abcdef";
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "gco-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: TOKEN, TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir, TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_TOKEN_RATE_MAX: "0", TRELLIS_SYNC_AUTH_FAIL_MAX: "0" });
  const ch = spawn(process.execPath, [path.resolve(APP_DIR, "../server/src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, dataDir, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}

(async () => {
  browser = await chromium.launch();

  await T("GCO-01", async ({ p, ev, wait, go, ok }) => {
    await go("settings/choices"); await p.waitForFunction(() => document.querySelectorAll(".cho-row").length > 40, null, { timeout: 10000 }); await lazyIdle(p);
    const row = await ev(() => { const c = Choices.list().find(x => x.id === "C26"); return c && { key: c.key, opts: c.options.map(o => o.value), vik: c.options.find(o => o.tools.includes("vikunja")).value }; });
    ok(row && row.key === "defaultRelation" && row.opts.includes("blocking") && row.vik === "related", "C26 sets defaultRelation, Vikunja: Related: " + JSON.stringify(row));
    ok(await ev(() => !!document.querySelector('.cho-row select[data-v="C26"]')), "the row has a control on the screen");
    await p.selectOption('.cho-row select[data-v="C26"]', JSON.stringify("blocking")); await wait();
    ok(await ev(() => S.settings.defaultRelation === "blocking"), "choosing Blocking saves it");
    const tid = await ev(() => createTask({ title: "Relation host", status: "next" }).id);
    await ev(id => { S.ui.relKind = null; openDrawer(id); }, tid); await wait(250);
    ok(await ev(() => document.getElementById("d-relkind").value) === "blocking", "the drawer's relation picker starts on Blocking");
    await ev(() => { closeDrawer(); LF.setMode("vikunja", { ask: true }); }); await wait(250); await ev(() => LF.acceptOffer("beh")); await wait(600);
    ok(await ev(() => S.settings.defaultRelation) === "related", "the Vikunja look's defaults put Related back");
  });

  await T("GCO-02", async ({ p, ev, wait, go, ok }) => {
    const pid = await ev(() => { const pr = createProject({ name: "Board" }); createTask({ title: "Card one", status: "next", projectId: pr.id }); createTask({ title: "Card two", status: "next", projectId: pr.id }); const v = pr.views.find(x => x.kind === "kanban"); pr.viewId = v.id; saveProject(pr); return pr.id; });
    await go("project-" + pid);
    const counts = () => ev(() => [...document.querySelectorAll("#viewBody .kb-col:not(.kb-new) .n")].map(e => e.textContent.trim()));
    ok((await counts()).every(c => c === ""), "off: columns without a limit show no count: " + JSON.stringify(await counts()));
    await ev(() => lzJS("settings/choices").then(() => Choices.set("C47", true))); await wait(300); await ev(() => renderBody()); await wait(200);
    const on = await counts();
    ok(on.length && on.some(c => c === "2"), "on: every column shows its count: " + JSON.stringify(on));
    await ev(() => { LF.setMode("vikunja", { ask: true }); LF.acceptOffer("beh"); }); await wait(600);
    ok(await ev(() => S.settings.alwaysShowBucketCount) === false, "the Vikunja look's defaults turn it off");
    await ev(() => { LF.setMode("plane", { ask: true }); LF.acceptOffer("beh"); }); await wait(600);
    ok(await ev(() => S.settings.alwaysShowBucketCount === true && S.settings.projectLabels === true), "the Plane look's defaults turn it on, with labels per project");
  });

  await T("GCO-03", async ({ p, ev, wait, ok }) => {
    const pid = await ev(() => { ["frontend", "backend", "urgent-global"].forEach(ensureTag); const pr = createProject({ name: "Web app" }); const t = createTask({ title: "Fix login", status: "next", projectId: pr.id }); window.__t = t.id; return pr.id; });
    await ev(() => { S.settings.projectLabels = true; saveSettings(); });
    await ev(pid => planeProjectSettings(pid), pid); await p.waitForSelector("#modalWrap .pl-ps-labels", { timeout: 5000 });
    ok(await ev(() => /No labels for this project yet/.test(document.querySelector("#modalWrap .pl-ps-labels").textContent)), "project settings has a Labels section");
    for (const l of ["frontend", "Design Review"]) { await p.fill('#modalWrap form[data-form="pl-ps-lb-add"] input[name="name"]', l); await p.press('#modalWrap form[data-form="pl-ps-lb-add"] input[name="name"]', "Enter"); await wait(200); }
    ok(JSON.stringify(await ev(pid => S.projects[pid].labels, pid)) === JSON.stringify(["frontend", "design-review"]), "labels are added to the project (normalised)");
    await p.locator('#modalWrap input[data-act-change="pl-ps-lb-color"][data-v="design-review"]').evaluate(e => { e.value = "#123456"; e.dispatchEvent(new Event("change", { bubbles: true })); }); await wait(150);
    ok(await ev(() => S.settings.tagColors["design-review"]) === "#123456", "a label's colour is set from project settings");
    await ev(() => closeModal()); await ev(() => openDrawer(window.__t)); await wait(250);
    const chips = () => ev(() => [...document.querySelectorAll('#drawer [data-act="d-tag"]')].map(b => b.dataset.v));
    ok(JSON.stringify(await chips()) === JSON.stringify(["design-review", "frontend"]), "the drawer offers only the project's labels: " + JSON.stringify(await chips()));
    await p.fill("#d-newtag", "api"); await p.press("#d-newtag", "Enter"); await wait(250);
    ok(await ev(pid => S.projects[pid].labels.includes("api") && S.tasks[window.__t].tags.includes("api"), pid), "a label typed in the drawer joins the project's labels");
    const other = await ev(() => { const t = createTask({ title: "Loose task", status: "next" }); return t.id; });
    await ev(id => openDrawer(id), other); await wait(200);
    ok((await chips()).includes("urgent-global"), "a task without such a project still gets every label");
    await ev(() => { S.settings.projectLabels = false; saveSettings(); openDrawer(window.__t); }); await wait(200);
    ok((await chips()).includes("urgent-global") && (await chips()).includes("backend"), "off: every label is offered again");
    await ev(() => closeDrawer());
    await ev(pid => planeProjectSettings(pid), pid); await p.waitForSelector("#modalWrap .pl-ps-labels");
    ok(await ev(() => /Every label is shared by all projects now/.test(document.querySelector("#modalWrap .pl-ps-labels").textContent)), "project settings says the labels are not in use while the option is off");
    await p.click('#modalWrap [data-act="pl-ps-lb-del"][data-v="api"]'); await wait(150);
    ok(!(await ev(pid => S.projects[pid].labels.includes("api"), pid)), "Remove takes a label off the project");
    await ev(() => closeModal());
    const snap = await ev(pid => { const s = buildSnapshot(); return s.projects[pid] && s.projects[pid].labels; }, pid);
    ok(JSON.stringify(snap) === JSON.stringify(["frontend", "design-review"]), "the sync snapshot carries the project's labels: " + JSON.stringify(snap));
    const shapes = await ev(() => lzJS("settings/choices").then(() => Choices.shapes()));
    ok(shapes.projectLabels && shapes.alwaysShowBucketCount && shapes.defaultRelation, "the three keys have settings-file shapes");
    const keys = await ev(() => TrellisSyncMerge.SYNC_KEYS || null);
    ok(Array.isArray(keys) && ["projectLabels", "alwaysShowBucketCount", "defaultRelation"].every(k => keys.includes(k)), "and sync with the choices group");
  });

  if (!skip("GCO-04")) {
    const id = "GCO-04"; const ok = ok0(id); const ctxs = [];
    let h = null;
    try {
      h = await startServer();
      const dev = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" }); ctxs.push(ctx); const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message)); await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort())); await p.goto(h.base + "/index.html#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); return { p, ev: (f, a) => p.evaluate(f, a) }; };
      const A = await dev();
      await A.ev(([u, t]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); createTask({ title: "Sealed secret task", status: "next" }); }, [h.base, TOKEN]);
      // Settings → Sync draws its sections from Lazy groups it loads first: slow on a busy machine (over 10 s with the CPU slowed 6x)
      await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="rp-open"][data-v="new"]', { timeout: 30000 });
      await A.p.click('[data-act="rp-open"][data-v="new"]'); await A.p.waitForSelector('#modalWrap [data-act="rp-next"]', { timeout: 10000 });
      ok(await A.ev(u => document.querySelector("#modalWrap .rp-dlg").textContent.includes(u), h.base), "the phrase screen names this server's address for a new device");
      const words = await A.ev(() => RecoveryPhrase.test.phrase);
      await A.p.click('#modalWrap [data-act="rp-next"]'); await A.p.waitForSelector('#modalWrap form[data-form="rp-confirm"]');
      ok(await A.ev(() => { const c = document.querySelector('#modalWrap input[name="signin"]'); return !!c && !c.checked; }), "the confirm step offers phrase sign-in, off by default");
      await A.p.check('#modalWrap input[name="signin"]'); await A.p.fill("#modalWrap .rp-in", words); await A.p.click('#modalWrap form[data-form="rp-confirm"] button.primary');
      await A.p.waitForFunction(() => RecoveryPhrase.test.registered === 201 && SyncEnc.state().on && SyncEnc.state().unlocked && !PX.encBusy, null, { timeout: 30000 });
      const raw = await (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + TOKEN } })).text();
      ok(!raw.includes("Sealed secret task"), "the library on the server is sealed");
      // device B: only the 12 words
      const B = await dev();
      await B.ev(() => go("settings/sync")); await B.p.waitForSelector('[data-act="rp-open"][data-v="signin"]', { timeout: 30000 });
      await B.p.click('[data-act="rp-open"][data-v="signin"]'); await B.p.waitForSelector('#modalWrap form[data-form="rp-signin"]');
      ok(await B.p.inputValue('#modalWrap form[data-form="rp-signin"] input[name="url"]') === h.base, "the address starts as this page's own (served by the sync server)");
      const wrong = words.split(" "); [wrong[0], wrong[1]] = [wrong[1], wrong[0]];
      // each try waits for its own answer (every refusal redraws the dialog with an error): a slow answer to one try that came
      // after the next try's words were typed redrew the form, and the words then sent were not the ones typed
      const tryWords = async w => {
        await B.ev(() => { RecoveryPhrase.test.signin = undefined; document.querySelectorAll("#modalWrap .afa-err").forEach(e => e.remove()); });
        await B.p.fill("#modalWrap .rp-in", w); await B.p.click('#modalWrap form[data-form="rp-signin"] button.primary');
      };
      await tryWords(wrong.join(" ")); await B.p.waitForSelector("#modalWrap .afa-err", { timeout: 20000 });
      const other = (await B.ev(() => RecoveryPhrase.newPhrase()));
      if (await B.ev(() => RecoveryPhrase.test.signin === undefined)) ok(true, "swapped words are refused before anything is sent: " + await B.p.textContent("#modalWrap .afa-err"));
      await tryWords(other); await B.p.waitForSelector("#modalWrap .afa-err", { timeout: 20000 });
      await B.p.waitForFunction(() => RecoveryPhrase.test.signin === 401, null, { timeout: 10000 });
      ok(/don't sign in to that server/.test(await B.p.textContent("#modalWrap .afa-err")), "another phrase gets a clear refusal");
      await B.p.fill("#modalWrap .rp-in", words); await B.p.click('#modalWrap form[data-form="rp-signin"] button.primary');
      await B.p.waitForFunction(() => Object.values(S.tasks).some(t => t.title === "Sealed secret task"), null, { timeout: 30000 });
      ok(true, "device B gets the library with only the 12 words");
      const kept = await B.ev(() => ({ w: TrellisStorage.meta.get("w5dServer", {}), meta: JSON.stringify(localStorage) }));
      // j-devices: at its first sync B registers a credential of its own (tdv_) with the phrase token and keeps only that
      const trp = await B.ev(w => RecoveryPhrase.signInToken(w), words);
      ok(/^tdv_/.test(kept.w.token) && !!kept.w.deviceId && kept.w.url === h.base && !kept.meta.includes(words.split(" ").slice(0, 3).join(" ")) && !kept.meta.includes(trp), "B stores the address and its own device credential, not the words or the phrase token");
      // A turns phrase sign-in off
      await A.ev(() => go("settings/sync")); await A.p.waitForSelector('[data-act="px-rp-off"]', { timeout: 10000 }); await A.p.click('[data-act="px-rp-off"]');
      await A.p.waitForSelector('#modalWrap [data-act="rp-off-go"]'); ok(/lose access at once/.test(await A.p.textContent("#modalWrap .rp-dlg")), "turning it off asks first and says signed-in devices lose access");
      await A.p.click('#modalWrap [data-act="rp-off-go"]'); await A.p.waitForFunction(() => RecoveryPhrase.test.unregistered === 200, null, { timeout: 10000 });
      const st = await fetch(h.base + "/v1/recovery", { headers: { Authorization: "Bearer " + trp } });
      ok(st.status === 401, "after Turn off phrase sign-in the token no longer signs in: " + st.status);
      // k-data: turning phrase sign-in off also removes the devices the words added (B signed in with them), so B's own
      // credential stops working too; devices added by approval or the setup key keep theirs (server DV-10, IPH-04)
      const bAfter = (await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + kept.w.token } })).status;
      ok(bAfter === 401 || bAfter === 403 || bAfter === 410, "a device the words added is removed with them: " + bAfter);
      const errs = [A, B].flatMap(D => D.p.errs); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
    } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
    finally { for (const c of ctxs) await c.close().catch(() => {}); if (h) h.close(); }
  }

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
