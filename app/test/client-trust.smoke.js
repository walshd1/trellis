/* Records, markup and diagrams from other people (synced, shared, imported) in the page. Ids SEC-*.
 *   SEC-CU01 the Store seam refuses a record whose id holds markup characters or whitespace, a replaced collection loses
 *            such records (and list items / references with such ids); nothing injected runs or appears
 *   SEC-CU03 wrong-typed numbers, lists and text in tasks, projects and pages get their types; the views still draw
 *   SEC-CU05 one part of the screen that throws does not stop the others (Settings still opens)
 *   SEC-CU04 an object, list or invalid string where a colour or link belongs is dropped; a row's colour goes through safeColor;
 *     attachment sources: inline data stays local, a remote attachment or cover waits in a space workspace
 *   SEC-CU06 a data-confirm arriving in markup does not count as an armed two-click confirm; shared-space actions run only
 *            from the panel the app drew (spaces and the sharing dialog); a role change is proposed first and made by the app's
 *            own button
 *   SEC-CU02 an element merely carrying the plug-in host's id gets no exemption from the DOM safety net
 *   SEC-SUPPLY01 the SVG Mermaid returns is sanitised before insertion (scripts, foreign objects, handlers, outside links,
 *            loading CSS removed); markup in a diagram's labels reaches Mermaid's layout only as text
 * Run: node app/test/client-trust.smoke.js (ONLY=SEC-CU01 runs one). Network is blocked. */
"use strict";
const { browserType: chromium } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;

const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.addInitScript(() => { window.__hit = 0; });
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await fn({ p, ok, ev: (f, a) => p.evaluate(f, a) });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};

const BAD_IDS = ['x"><img src=x onerror="window.__hit=1">', "a b", "x'y", "a<b", "a&b", "a`b", "a\tb"];

(async () => {
  browser = await chromium.launch();

  await T("SEC-CU01", async ({ p, ok, ev }) => {
    ok(await ev(ids => ids.every(id => !TrellisIds.isId(id)), BAD_IDS), "isId refuses quotes, angle brackets, ampersands, backticks and whitespace");
    const put = await ev(ids => ids.map(id => Store.put("tasks", { id, title: "bad", status: "todo", createdAt: 1 })), BAD_IDS);
    ok(put.every(r => r === false), "Store.put refuses each such record");
    ok(await ev(ids => ids.every(id => !(id in S.tasks)), BAD_IDS), "none is in the state");
    const after = await ev(ids => {
      const next = Object.assign({}, S.tasks);
      ids.forEach(id => { next[id] = { id, title: "bad", status: "todo", createdAt: 1 }; });
      next.good1 = { id: "good1", title: "Good", status: "todo", createdAt: 1, projectId: 'p"><b>', steps: [{ id: "s1", text: "ok" }, { id: 's"2', text: "bad" }] };
      Store.replaceAll({ tasks: next });
      const g = S.tasks.good1;
      return { gone: ids.every(id => !(id in S.tasks)), good: !!g, ref: g && "projectId" in g, steps: g && g.steps.map(s => s.id).join(",") };
    }, BAD_IDS);
    ok(after.gone && after.good, "a replaced collection keeps the good record and loses the bad ones");
    ok(!after.ref && after.steps === "s1", "a reference field and a list item with a bad id are dropped");
    await ev(() => { go("inbox"); render(); });
    await p.waitForTimeout(300);
    ok(await ev(() => window.__hit === 0 && !document.querySelector('#viewBody img[src="x"]')), "nothing injected appears or runs");
  });

  await T("SEC-CU03", async ({ p, ok, ev }) => {
    const r = await ev(() => {
      Store.put("tasks", { id: "w1", title: { a: 1 }, status: "todo", createdAt: 1, estimate: "<b>x</b>", pushCount: "<i>", num: "7", tags: "a,b", contexts: [1, "@c"], steps: ["x", { id: "s", text: "ok" }], notes: 5 });
      Store.put("projects", { id: "pw", name: ["x"], status: { s: 1 }, tags: "t", order: "3", createdAt: 1 });
      Store.put("pages", { id: "gw", title: 7, tags: {}, createdAt: 1 });
      const t = S.tasks.w1, pj = S.projects.pw, pg = S.pages && S.pages.gw;
      return { t: [t.title, "estimate" in t, "pushCount" in t, t.num, "tags" in t, t.contexts.join(","), t.steps.length, "notes" in t], pj: pj && [pj.name, "status" in pj, "tags" in pj, pj.order], pg: pg ? [pg.title, "tags" in pg] : null };
    });
    ok(JSON.stringify(r.t) === JSON.stringify(["", false, false, 7, false, "@c", 1, false]), "task fields get their types: " + JSON.stringify(r.t));
    ok(JSON.stringify(r.pj) === JSON.stringify(["", false, false, 3]), "project fields get their types: " + JSON.stringify(r.pj));
    ok(!r.pg || JSON.stringify(r.pg) === JSON.stringify(["", false]), "page fields get their types");
    for (const route of ["inbox", "today", "upcoming", "project-pw"]) { await ev(rt => { go(rt); render(); }, route); await p.waitForTimeout(150); }
    ok(await ev(() => !!document.getElementById("viewBody") && document.getElementById("viewBody").children.length > 0), "the views still draw");
    ok(await ev(() => fmtEst("<b>") === "" && fmtEst({}) === ""), "fmtEst draws nothing for a non-number");
  });

  await T("SEC-CU05", async ({ p, ok, ev }) => {
    const r = await ev(() => {
      go("settings"); document.getElementById("viewBody").innerHTML = "";
      const orig = window.renderTabbar; window.renderTabbar = () => { throw new Error("tabbar broke"); };
      const ce = console.error; console.error = () => {};
      let threw = false; try { renderNow(); } catch (e) { threw = true; } finally { window.renderTabbar = orig; console.error = ce; }
      return { threw };
    });
    ok(!r.threw, "a part of the screen that throws does not stop the render");
    ok(await p.waitForFunction(() => (document.getElementById("viewBody") || {}).textContent.length > 20, null, { timeout: 15000 }).then(() => true, () => false), "the body (Settings) is still drawn");
  });

  await T("SEC-CU04", async ({ p, ok, ev }) => {
    const r = await ev(() => {
      Store.put("tasks", { id: "c1", title: "c", status: "todo", createdAt: 1, color: ["red;background:url(https://example.invalid/x)"] });
      Store.put("tasks", { id: "c2", title: "c", status: "todo", createdAt: 1, color: "red" });
      Store.put("tasks", { id: "c3", title: "c", status: "todo", createdAt: 1, links: [{ id: "l1", url: { href: "javascript:alert(1)" } }, { id: "l2", url: "https://example.org/" }] });
      const o = { tagColors: { a: { x: 1 }, b: "#fff", c: "url(x)" } }; TrellisSafe.cleanData(o);
      S.tasks.c2.color = "red;background:url(https://example.invalid/y)"; // past the seam: the sink still checks
      const html = rowHTML(S.tasks.c2);
      return { c1: "color" in S.tasks.c1, c2: S.tasks.c2 && typeof S.tasks.c2.color, links: S.tasks.c3.links.map(l => l.id + ("url" in l ? "+" : "")).join(","), tc: Object.keys(o.tagColors).join(","), html: /url\(/.test(html) };
    });
    ok(!r.c1 && r.c2 === "string", "a list where a colour belongs is dropped; a valid colour stays");
    ok(r.links === "l1,l2+", "an object where a URL belongs is dropped (the item stays)");
    ok(r.tc === "b", "tag colours keep only valid colour strings");
    ok(!r.html, "a row's inline colour goes through safeColor");
    const at = await ev(() => {
      const far = { id: "a1", type: "image/png", url: "https://example.invalid/cover.png" }, bad = { id: "a2", type: "image/png", data: "https://example.invalid/d.png" };
      const TSp = typeof TrellisSpaces === "object" ? TrellisSpaces : null, had = TSp && TSp.holdImages; const out = { personal: attSrc(far), data: attSrc(bad), local: attSrc({ id: "a3", data: "data:image/png;base64,AA==" }), pdfLib: W10A.pdfUrlOk("https://example.invalid/a.pdf") };
      out.ext = attSrc(far, { id: "x", importId: "b1" }); out.own = attSrc(far, { id: "y" });
      out.referrer = (document.querySelector('meta[name="referrer"]') || {}).content || "";
      if (TSp) TSp.holdImages = () => true; else window.TrellisSpaces = { holdImages: () => true };
      try { out.space = attSrc(far); out.pdf = W10A.pdfUrlOk("https://example.invalid/a.pdf"); } finally { if (TSp) TSp.holdImages = had; else delete window.TrellisSpaces; }
      return out;
    });
    await ev(() => { Store.put("tasks", { id: "imp1", title: "imported", status: "todo", createdAt: 1, importId: "b1", attachments: [{ id: "f1", name: "c.png", type: "image/png", size: 1, url: "https://example.invalid/imp.png" }], coverId: "f1" }); window.__reqs = []; });
    const seen = []; p.on("request", r => { if (/example\.invalid/.test(r.url())) seen.push(r.url()); });
    await ev(() => { if (typeof openDrawer === "function") openDrawer("imp1"); else { S.openId = "imp1"; render(); } });
    await p.waitForTimeout(500);
    ok(!seen.length && await ev(() => !!document.querySelector("#drawer .file") && !document.querySelector('#drawer img[src*="example.invalid"]')), "opening an imported task does not fetch its remote image attachment: " + JSON.stringify(seen));
    ok(at.data === "" && /^data:/.test(at.local), "inline attachment data must stay on this machine (a web address there loads nothing)");
    ok(at.ext === "" && at.own === "https://example.invalid/cover.png", "a remote attachment or cover on an imported record waits for a click; the owner's own loads");
    ok(at.referrer === "no-referrer", "the page sends no referrer with anything it loads");
    ok(at.personal === "https://example.invalid/cover.png" && at.space === "" && at.pdfLib === true && at.pdf === false, "a remote attachment, cover or PDF embed loads in the library but waits in a space workspace: " + JSON.stringify(at));
  });

  await T("SEC-CU06", async ({ p, ok, ev }) => {
    await ev(() => { Store.put("tasks", { id: "tr1", title: "in trash", status: "todo", createdAt: 1, deletedAt: Date.now() }); go("trash"); render(); });
    await p.waitForTimeout(200);
    await ev(() => { const b = document.createElement("button"); b.id = "stray"; b.dataset.act = "trash-empty"; b.dataset.confirm = "1"; document.body.appendChild(b); });
    await ev(() => document.getElementById("stray").click());
    ok(await ev(() => !!S.tasks.tr1), "one click on markup that arrives with data-confirm set only arms it");
    await ev(() => { const b = document.createElement("button"); b.id = "stray2"; b.dataset.act = "trash-empty"; document.body.appendChild(b); });
    await ev(() => { const b = document.getElementById("stray2"); b.click(); b.click(); });
    ok(await ev(() => !S.tasks.tr1), "the app's own two-click confirm still works");
    const shr = await ev(async () => {
      if (typeof TrellisSpaces !== "object" || typeof lzJS !== "function") return null;
      await lzJS("spaces/share-ui"); const UI = globalThis.TrellisShareUI; if (!UI) return null;
      const api0 = TrellisSpaces.api, sp0 = TrellisSpaces.spacePath; let calls = 0; TrellisSpaces.api = async () => { calls++; return { roles: {} }; }; TrellisSpaces.spacePath = () => "/x";
      try {
        UI.PR.pid = "p1"; UI.PR.wsId = "ws1";
        const sel = document.createElement("select"); sel.dataset.actChange = "shr-prole"; sel.dataset.v = "m0123456789abcdef"; sel.innerHTML = '<option value="admin" selected>admin</option>';
        document.body.appendChild(sel); sel.dispatchEvent(new Event("change", { bubbles: true })); await new Promise(r => setTimeout(r, 100));
        return { calls };
      } finally { TrellisSpaces.api = api0; TrellisSpaces.spacePath = sp0; document.getElementById("modalWrap") && typeof closeModal === "function" && closeModal(); }
    });
    ok(shr && shr.calls === 0, "a project-role change from a control outside the sharing dialog does nothing: " + JSON.stringify(shr));
    const sp = await ev(async () => {
      if (typeof TrellisSpaces !== "object" || !TrellisSpaces.loadUI) return null;
      const UI = await TrellisSpaces.loadUI();
      const b = document.createElement("button"); b.dataset.act = "spu-forget"; b.dataset.v = "ws1"; document.body.appendChild(b); b.click(); b.click();
      const r1 = UI.view.confirm;
      const s = document.createElement("select"); s.dataset.actChange = "spu-role"; s.dataset.v = "m1"; s.innerHTML = "<option value=admin>admin</option>"; document.body.appendChild(s); s.dispatchEvent(new Event("change", { bubbles: true }));
      return { r1, r2: UI.view.confirm, root: UI.view.root };
    });
    {
      ok(sp && sp.r1 == null && sp.r2 == null, "shared-space actions from controls outside the space panel do nothing");
      ok(await ev(() => typeof ACT["spu-role-ok"] === "function"), "a role change has its own confirm action");
    }
  });

  await T("SEC-CU02", async ({ p, ok, ev }) => {
    const r = await ev(async () => {
      const d = document.createElement("div"); d.id = "oxPluginHost"; d.innerHTML = '<img alt="" data-k="1" onerror="window.__hit=2">'; document.body.appendChild(d);
      await new Promise(res => setTimeout(res, 100));
      const fake = !d.querySelector("img").hasAttribute("onerror");
      const real = document.createElement("div"); W11X.pluginHost(real); real.appendChild(document.createElement("iframe")); document.body.appendChild(real);
      const copy = document.createElement("div"); copy.id = "oxPluginHost"; copy.appendChild(document.createElement("iframe")); document.body.appendChild(copy);
      await new Promise(res => setTimeout(res, 100));
      return { fake, real: !!real.querySelector("iframe"), copy: !copy.querySelector("iframe") };
    });
    ok(r.fake, "an element that only copies the plug-in host's id is scrubbed like any other");
    ok(r.real && r.copy, "the registered plug-in host element keeps its frame; a copy of its id does not");
    ok(await ev(() => window.__hit === 0), "no handler ran");
  });

  await T("SEC-SUPPLY01", async ({ p, ok, ev }) => {
    const r = await ev(async () => {
      await lzJS("notes/mermaid-render");
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="window.__hit=3"><style>@import url(https://example.invalid/a.css);</style><style>.n{fill:red}</style>'
        + '<script>window.__hit=4</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="window.__hit=5"></div></foreignObject>'
        + '<image href="https://example.invalid/i.png"/><a xlink:href="javascript:alert(1)"><text>j</text></a><a href="https://example.org/"><text>ok</text></a>'
        + '<g style="background:url(https://example.invalid/b)"><rect width="5" height="5" fill="url(#grad)"/></g><use href="https://example.invalid/s.svg#x"/></svg>';
      const host = document.createElement("div"); host.className = "afe-mermaid"; host.appendChild(AFE.mermaidClean(svg)); document.body.appendChild(host);
      await new Promise(res => setTimeout(res, 50));
      const h = host.innerHTML;
      return { h, script: !!host.querySelector("script"), fo: !!host.querySelector("foreignObject, img, image"), on: /\son\w+=/i.test(h), imp: /@import/.test(h), js: /javascript:/i.test(h), ext: /example\.invalid/.test(h), keep: /fill:red/.test(h) && /url\(#grad\)/.test(h), link: !!host.querySelector('a[href="https://example.org/"][rel~="noopener"]') };
    });
    ok(!r.script && !r.fo && !r.on, "scripts, foreign objects, images and handlers are removed");
    ok(!r.imp && !r.js && !r.ext, "loading CSS, script links and outside references are removed");
    ok(r.keep && r.link, "diagram styling, #fragment references and plain web links stay");
    ok(await ev(() => window.__hit === 0), "nothing ran");
    const src = await ev(async () => {
      window.mermaid = { initialize() {}, render: async (id, code) => { window.__mmdSrc = code; return { svg: "<svg></svg>" }; } };
      const el = document.createElement("div"); el.className = "afe-mermaid"; document.body.appendChild(el);
      AFE.mermaidRun(el, 'graph TD\n  A["Alice<img src=x>"] <--> B["a<br/>b <b>c</b>"]\n  C <|-- D', true);
      for (let i = 0; i < 40 && !window.__mmdSrc; i++) await new Promise(res => setTimeout(res, 50));
      return window.__mmdSrc || "";
    });
    ok(/Alice#lt;img/.test(src) && !/<img/.test(src), "markup in a label reaches Mermaid's layout only as text: " + JSON.stringify(src));
    ok(/<-->/.test(src) && /<br\/>/.test(src) && /<b>c<\/b>/.test(src) && /<\|--/.test(src), "arrows and bare formatting tags are left as they were");
  });

  await browser.close();
  console.log(`client-trust.smoke.js: ${n} checks, ${fails.length} failed`);
  if (fails.length) { fails.forEach(f => console.error("FAIL " + f)); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
