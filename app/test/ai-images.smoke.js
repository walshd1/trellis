/* AI on pictures and on the whiteboard (gap G7, FULL-AFFINE 124 and 126; js/ai/ai-writer.js editImage / imageDialog, the
 * page image bar in js/notes/editor.js, the board menu in js/whiteboard/edgeless-elements.js), against a local fake
 * OpenAI-compatible endpoint (https://fake-ai.test, answered by the test's route, as docs-ai.smoke.js DXA-07): no real key,
 * no outside host.
 *   AIM-01 the page image bar: no AI item while the endpoint makes no pictures; with it, "Restyle with AI…" opens the dialog
 *          (styles, own prompt); Generate sends the picture to /images/edits (multipart: model, prompt with the style, a PNG,
 *          the key as Bearer); the preview's Replace swaps the picture in (caption kept), Insert adds one below it
 *   AIM-02 the whiteboard: the board menu's "Generate image…" starts from the selected sticky note's words, calls
 *          /images/generations and inserts an image element (a page attachment); "Restyle with AI…" on a picture replaces
 *          it in place as one Undo step; Discard changes nothing; no items while the endpoint makes no pictures
 *   AIM-03 inside claude.ai (host model, no image output): the item is there and its dialog says image output isn't
 *          available there; nothing is sent
 * Run: NODE_PATH=$(npm root -g) node app/test/ai-images.smoke.js */
"use strict";
const { browserType, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
const PNG1 = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPQiDqBFTEMLQkAFKhSgZfuVK8AAAAASUVORK5CYII="; // 8 × 8 blue
const PNG2 = "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGM4oaEBRwzEcQDRQxGBSNLB6wAAAABJRU5ErkJggg=="; // 4 × 4 red, the fake answer
let n = 0; const fails = []; let browser;

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const reqs = [];
  try {
    if (o.init) await ctx.addInitScript(o.init);
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => {
      const u = new URL(r.request().url()); if (u.hostname !== "fake-ai.test") return r.abort();
      reqs.push({ path: u.pathname, auth: r.request().headers().authorization || "", type: r.request().headers()["content-type"] || "", body: r.request().postDataBuffer() || Buffer.alloc(0) });
      if (/\/images\/(edits|generations)$/.test(u.pathname)) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data: [{ b64_json: PNG2 }] }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { role: "assistant", content: "OK" } }] }) });
    });
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.addStyleTag({ content: "#alerts{display:none!important}.local-banner{display:none!important}" });
    await p.evaluate(() => Promise.all([Lazy.load("ai"), Lazy.load("editor"), Lazy.load("whiteboard")]));
    const ev = (f, a) => p.evaluate(f, a);
    /** The own endpoint: OpenAI-compatible on the fake host, pictures on or off. */
    const ai = images => ev(async im => { AFA.setCfg({ enabled: true, provider: "openai", baseUrl: "https://fake-ai.test/v1", model: "gpt-test", images: im, imageModel: "img-test" }); await AFA.keyStore.set("sk-img-test"); }, images);
    await fn({ p, ev, ok, ai, reqs });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + (process.env.DEBUG ? e.stack : e.message)); }
  finally { await ctx.close(); }
};
const field = (buf, name) => { const m = new RegExp(`name="${name}"(?:; filename="[^"]*")?\\r\\n(?:Content-Type: [^\\r]*\\r\\n)?\\r\\n([\\s\\S]*?)\\r\\n--`).exec(buf.toString("latin1")); return m ? m[1] : null; };

(async () => {
  browser = await browserType.launch();

  await T("AIM-01", async ({ p, ev, ok, ai, reqs }) => {
    await ai(false);
    const pid = await ev(png => { const pg = AFP.create({ title: "Pics", body: "Intro\n\n![cat|50%](data:image/png;base64," + png + ")\n\nEnd" }); go("page-" + pg.id); return pg.id; }, PNG1);
    await p.waitForSelector("#viewBody .afe-fig img");
    const bar = async () => { await ev(() => { const o = document.querySelector(".afe-ibar"); if (o) o.remove(); }); await p.click("#viewBody .afe-fig"); await p.waitForSelector(".afe-ibar"); return ev(() => !!document.querySelector('.afe-ibar [data-aimg]')); };
    ok(await ev(() => AFA.imgAvail()) === null && !(await bar()), "no AI item in the image bar while the endpoint makes no pictures");
    await ai(true);
    ok(await ev(() => AFA.imgAvail()) === "ok" && await bar(), "with pictures on: “Restyle with AI…” in the image bar");
    ok(/Restyle with AI…/.test(await ev(() => document.querySelector(".afe-ibar [data-aimg]").textContent)), "labelled from the catalogue");
    await p.click(".afe-ibar [data-aimg]");
    await p.waitForSelector("#modalWrap .modal.aimg");
    const styles = await ev(() => [...document.querySelectorAll('#modalWrap [data-act="aimg-style"]')].map(b => b.textContent));
    ok(JSON.stringify(styles) === JSON.stringify(["Sketch", "Clay", "Watercolour", "Anime", "Own prompt"]), "a style picker with an own prompt: " + styles);
    ok(await ev(() => !!document.querySelector("#modalWrap .aimg-src img")), "the picture is shown");
    await p.click('#modalWrap [data-act="aimg-style"][data-v="clay"]');
    await p.fill('#modalWrap [data-form="aimg-run"] input', "with a hat");
    await p.click('#modalWrap [data-form="aimg-run"] button');
    ok(await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img")), "a preview of the answer");
    const r = reqs.find(x => x.path === "/v1/images/edits");
    ok(!!r, "the picture went to /images/edits: " + reqs.map(x => x.path));
    ok(r.auth === "Bearer sk-img-test" && /^multipart\/form-data/.test(r.type), "multipart, the sealed key as Bearer");
    const pr = field(r.body, "prompt"), img = field(r.body, "image");
    ok(field(r.body, "model") === "img-test" && /clay/.test(pr) && /with a hat$/.test(pr), "model and prompt (style plus own words): " + pr);
    ok(img && img.startsWith("\x89PNG") && /filename="image\.png"/.test(r.body.toString("latin1")), "the picture itself, as a PNG");
    await p.click('#modalWrap [data-act="aimg-put"][data-v="replace"]');
    const body = () => ev(id => { W9P.flush(); return AFP.get(id).body; }, pid);
    ok(await until(p, id => { W9P.flush(); return /!\[cat\|50%\]\(data:image\/jpeg;base64,/.test(AFP.get(id).body); }, pid), "Replace swaps the picture in, keeping its caption and width");
    ok(!(await body()).includes(PNG1) && ((await body()).match(/!\[/g) || []).length === 1, "the old picture is gone, still one picture");
    await bar(); await p.click(".afe-ibar [data-aimg]"); await p.waitForSelector("#modalWrap .modal.aimg");
    await p.click('#modalWrap [data-form="aimg-run"] button');
    await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img"));
    ok(/pencil sketch/.test(field(reqs.filter(x => x.path === "/v1/images/edits").pop().body, "prompt")), "the default style is the sketch");
    await p.click('#modalWrap [data-act="aimg-put"][data-v="insert"]');
    ok(await until(p, id => { W9P.flush(); return (AFP.get(id).body.match(/!\[[^\]]*\]\(data:image\//g) || []).length === 2; }, pid), "Insert adds the new picture below, the first stays");
    // a picture inside a paragraph (no caption or width): the block menu has the item; Replace swaps it in place
    const pid2 = await ev(png => { const pg = AFP.create({ title: "Inline", body: "Before\n\n![dot](data:image/png;base64," + png + ")\n\nAfter" }); go("page-" + pg.id); return pg.id; }, PNG1);
    await p.waitForSelector("#viewBody .afp-seg p > img");
    const el = await p.$("#viewBody .afp-seg p > img"); const bb = await el.boundingBox(); await p.mouse.move(bb.x + 2, bb.y + 2);
    await p.waitForSelector(".afe-grip", { state: "visible" }); await p.click(".afe-grip");
    await p.waitForSelector(".afe-block-menu"); await p.click(".afe-block-menu .afe-mi >> text=Restyle with AI…");
    await p.waitForSelector("#modalWrap .modal.aimg .aimg-src img");
    await p.click('#modalWrap [data-form="aimg-run"] button'); await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img"));
    await p.click('#modalWrap [data-act="aimg-put"][data-v="replace"]');
    ok(await until(p, ([id, png]) => { W9P.flush(); const b = AFP.get(id).body; return /!\[dot\]\(data:image\/jpeg;base64,/.test(b) && !b.includes(png) && /^Before/.test(b) && /After$/.test(b.trim()); }, [pid2, PNG1]), "the block menu restyles a picture inside a paragraph, in place");
  });

  await T("AIM-02", async ({ p, ev, ok, ai, reqs }) => {
    await ai(true);
    const pid = await ev(() => { const pg = AFP.create({ title: "Board" }); go("page-" + pg.id); return pg.id; });
    await p.click('#viewBody [data-act="edg-mode"][data-v="edgeless"]'); await p.waitForSelector("#viewBody .edg svg");
    const sid = await ev(() => { const R = Edgeless._; const e = { id: R.newId(), type: "sticky", x: 100, y: 100, w: 200, h: 160, text: "a red fox" }; R.add([e], { label: "add" }); return e.id; });
    const menu = async () => { const b = await ev(() => { const r = document.querySelector("#viewBody .edg svg").getBoundingClientRect(); return { x: r.left + 600, y: r.top + 400 }; }); await ev(([x, y]) => Edgeless._.openMenu(x, y), [b.x, b.y]); return ev(() => [...document.querySelectorAll(".edg-menu [data-act=edg-aimg]")].map(m => m.dataset.v + ":" + m.textContent)); };
    ok(JSON.stringify(await menu()) === JSON.stringify(["gen:Generate image…"]), "the board menu offers “Generate image…”");
    await p.click('.edg-menu [data-act="edg-aimg"][data-v="gen"]'); await p.waitForSelector("#modalWrap .modal.aimg");
    ok(await ev(() => document.querySelector('#modalWrap [data-form="aimg-run"] input').value) === "a red fox", "the prompt starts from the selected sticky note's words");
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="aimg-style"]')), "no style picker when generating");
    await p.click('#modalWrap [data-form="aimg-run"] button');
    await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img"));
    const g = reqs.find(x => x.path === "/v1/images/generations");
    ok(g && JSON.parse(g.body.toString()).prompt === "a red fox" && JSON.parse(g.body.toString()).model === "img-test", "/images/generations with that prompt");
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="aimg-put"][data-v="replace"]')), "a new picture: Insert or Discard only");
    await p.click('#modalWrap [data-act="aimg-put"][data-v="insert"]');
    ok(await until(p, id => (AFP.get(id).edgeless || []).some(e => e.type === "image"), pid), "Insert puts an image element on the board");
    const im = await ev(id => { const pg = AFP.get(id); const e = pg.edgeless.find(x => x.type === "image"); return { id: e.id, att: e.att, w: e.w, atts: pg.attachments.length, data: (pg.attachments.find(a => a.id === e.att) || {}).data || "" }; }, pid);
    ok(im.atts === 1 && /^data:image\/png;base64,/.test(im.data), "stored as the page's attachment, like an inserted picture");
    // restyle the picture: Discard first, then Replace
    await ev(i => { Edgeless.state.sel = new Set([i]); Edgeless._.onSelect(); }, im.id);
    ok(JSON.stringify(await menu()) === JSON.stringify(["gen:Generate image…", "re:Restyle with AI…"]), "with one picture selected: “Restyle with AI…” too");
    await p.click('.edg-menu [data-act="edg-aimg"][data-v="re"]'); await p.waitForSelector("#modalWrap .modal.aimg .aimg-src img");
    await p.click('#modalWrap [data-act="aimg-style"][data-v="anime"]'); await p.click('#modalWrap [data-form="aimg-run"] button');
    await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img"));
    ok(/anime/.test(field(reqs.filter(x => x.path === "/v1/images/edits").pop().body, "prompt")), "the board picture went to /images/edits with the style");
    await p.click('#modalWrap [data-act="aimg-discard"]');
    ok(await ev(id => AFP.get(id).attachments.length === 1 && document.getElementById("modalWrap").hidden, pid), "Discard closes and changes nothing");
    await menu(); await p.click('.edg-menu [data-act="edg-aimg"][data-v="re"]'); await p.waitForSelector("#modalWrap .modal.aimg");
    await p.click('#modalWrap [data-form="aimg-run"] button'); await until(p, () => !!document.querySelector("#modalWrap .afa-res .afa-img"));
    await p.click('#modalWrap [data-act="aimg-put"][data-v="replace"]');
    ok(await until(p, ([id, old]) => { const e = (AFP.get(id).edgeless || []).find(x => x.id === old.id); return e && e.att !== old.att; }, [pid, im]), "Replace swaps the picture in place (same element)");
    const after = await ev(([id, old]) => { const pg = AFP.get(id); return { n: pg.edgeless.filter(x => x.type === "image").length, atts: pg.attachments.length, w: pg.edgeless.find(x => x.id === old.id).w }; }, [pid, im]);
    ok(after.n === 1 && after.atts === 2 && after.w === im.w, "one picture, its width kept, the new picture an attachment: " + JSON.stringify(after));
    await ev(() => { Edgeless.state.host.focus(); }); await p.keyboard.press("Control+z");
    ok(await until(p, ([id, old]) => AFP.get(id).edgeless.find(x => x.id === old.id).att === old.att, [pid, im]), "one Undo puts the old picture back");
    ok(await ev(([id, s]) => AFP.get(id).edgeless.some(x => x.id === s && x.type === "sticky"), [pid, sid]), "the sticky note stays");
    await ai(false);
    ok(JSON.stringify(await menu()) === "[]", "no AI picture items while the endpoint makes no pictures");
  });

  await T("AIM-03", async ({ p, ev, ok, reqs }) => {
    ok(await ev(() => isClaudeHost() && AFA.imgAvail() === "host"), "inside claude.ai: the items show, as “not available here”");
    const pid = await ev(png => { const pg = AFP.create({ title: "Host pics", body: "![dog|40%](data:image/png;base64," + png + ")" }); go("page-" + pg.id); return pg.id; }, PNG1);
    await p.waitForSelector("#viewBody .afe-fig img"); await p.click("#viewBody .afe-fig"); await p.waitForSelector(".afe-ibar [data-aimg]");
    await p.click(".afe-ibar [data-aimg]"); await p.waitForSelector('#modalWrap [data-aimg="host"]');
    ok(/Image output isn't available inside claude\.ai/.test(await ev(() => document.querySelector('#modalWrap [data-aimg="host"]').textContent)), "the dialog says image output isn't available inside claude.ai");
    ok(await ev(() => !document.querySelector('#modalWrap [data-form="aimg-run"]')) && !reqs.some(r => /images/.test(r.path)), "no Generate, nothing sent");
    ok(await ev(id => AFP.get(id).body.includes("dog"), pid), "the page is unchanged");
  }, { init: () => { window.claude = { use: async name => (name === "sample" ? Object.assign(async () => ({ text: "OK" }), { json: async () => ({}) }) : null) }; } });

  await browser.close();
  console.log(`\nai-images smoke: ${n} checks passed, ${fails.length} failed`);
  if (fails.length) process.exit(1);
})();
