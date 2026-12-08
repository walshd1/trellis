/* Two-way Microsoft To Do notes with a planted tracking pixel (ids TDI-xx). The sync server stores remote notes inert for
 * two-way sources too (server/src/email-in.js inertImages, applied by GX.planSource opts.inert in js/integrations/sources.js;
 * the round trip is server/test/sources.test.js SRC-05..07). Here the stored note is opened in the app:
 *   TDI-01 control: the same note as raw text in a task of one's own does request the pixel (so the check below can see one)
 *   TDI-02 the inert note of a To Do task requests nothing from the pixel's host when its task is opened (drawer), and keeps
 *          the text, addresses included
 *   TDI-03 the same inert text with no source link (a view that does not hold remote images) still loads nothing
 * Run: NODE_PATH=/opt/node22/lib/node_modules node test/todo-inert.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const { inertImages } = require("../../server/src/email-in.js");
let n = 0; const fails = [];
const ok = (c, m) => { n++; if (!c) { fails.push(m); console.log("FAIL " + m); } else console.log("  ok - " + m); };
const RAW = 'Agenda ![x](https://track.example/p.gif) and <img src="https://track.example/q.gif"> and [doc](https://track.example/d.pdf "pdf")';

(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ locale: "en-US", viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on("pageerror", e => errs.push(e.message));
  const hits = []; await p.route(/^https?:\/\//, r => { if (/track\.example/.test(r.request().url())) hits.push(r.request().url()); r.abort(); });
  try {
    await p.goto("file://" + path.resolve(__dirname, "../index.html") + "#inbox");
    await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    const ev = (f, a) => p.evaluate(f, a);
    const open = async id => { hits.length = 0; await ev(id => { closeDrawer && closeDrawer(); openDrawer(id); }, id); await p.waitForTimeout(1200); return hits.slice(); };
    const ids = await ev(o => {
      const mine = createTask({ title: "Own note", status: "next", notes: o.raw });
      const todo = createTask({ title: "Two-way To Do", status: "next", notes: o.inert, ext: { system: "mstodo", id: "T2", source: "todo", state: "open", ref: { listId: "L1", id: "T2" } } });
      const bare = createTask({ title: "Inert, no source", status: "next", notes: o.inert });
      return { mine: mine.id, todo: todo.id, bare: bare.id };
    }, { raw: RAW, inert: inertImages(RAW) });

    /* TDI-01 */
    const h1 = await open(ids.mine);
    ok(h1.some(u => /p\.gif|q\.gif/.test(u)), "TDI-01 control: a raw image in a note of one's own is requested (" + h1.length + " request(s))");
    /* TDI-02 */
    const h2 = await open(ids.todo);
    ok(h2.length === 0, "TDI-02 opening the two-way To Do task requests nothing from the pixel's host: " + h2.join(", "));
    const txt = await ev(() => (document.querySelector("#drawer") || document.body).textContent);
    ok(/track\.example\/p\.gif/.test(txt) && /Agenda/.test(txt), "TDI-02 the note's text is kept, the addresses as text");
    ok(await ev(() => !document.querySelector('#drawer img[src*="track.example"], #drawer iframe, #drawer object, #drawer video')), "TDI-02 no image, frame, object or player in the drawer");
    /* TDI-03 */
    const h3 = await open(ids.bare);
    ok(h3.length === 0, "TDI-03 the inert text loads nothing even where remote images are not held: " + h3.join(", "));
    ok(!errs.length, "no page errors: " + errs.slice(0, 2).join(" | "));
  } catch (e) { fails.push(String(e && e.stack || e)); console.log("FAIL " + (e && e.stack || e)); }
  await b.close();
  console.log(`${n} checks, ${fails.length} failed`); process.exit(fails.length ? 1 : 0);
})();
