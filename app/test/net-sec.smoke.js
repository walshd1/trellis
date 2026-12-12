/* Network-facing review, app side (findings NET-xx; the server side is server/test/net-sec.test.js). Ids NS-xx:
     NS-01 NET-05  link titles / previews in the apps refuse local-network hosts written as "localhost." or IPv6 forms that
                   carry an IPv4 address (js/notes/app-link-previews.js hostOk)
     NS-02 NET-05  a preview whose request was redirected into the local network shows nothing (the mobile app's native HTTP
                   follows redirects; the final address is checked)
     NS-04         an app build without the TrellisNet plugin: a link card on screen asks nothing and shows "Show preview";
                   clicking it makes the one lookup that may ask (js/notes/app-link-previews.js fillCard, appPreview {ask})
     NS-03 NET-02  a task made from an e-mail (server/src/email-in.js, imap-watch.js) renders its sender's images as text:
                   opening it loads nothing from the sender's server (the same text unescaped would)
   No network: every http(s) request is aborted, and marked + DOMPurify come from node_modules.
   Run: NODE_PATH=node_modules node app/test/net-sec.smoke.js   (ONLY=NS-02 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const ROOT = path.resolve(__dirname, "..");
const APP = "file://" + path.join(ROOT, "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.remote = []; await p.route(/^https?:\/\//, r => { p.remote.push(r.request().url()); return r.abort(); });
    await p.goto(APP + "#inbox"); await ready(p);
    await fn({ p, ev: (f, a) => p.evaluate(f, a), ok });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const lib = (...c) => { for (const x of c) { try { return require.resolve(x); } catch (e) { /* next */ } } return null; };

(async () => {
  browser = await chromium.launch();

  await T("NS-01", async ({ ev, ok }) => {
    const r = await ev(() => {
      const bad = ["http://localhost./", "https://foo.local./x", "http://[::7f00:1]/", "http://[::127.0.0.1]/", "http://[64:ff9b::a9fe:a9fe]/latest/meta-data/",
        "http://[2002:c0a8:101::]/", "http://[::ffff:10.0.0.1]/", "http://[fe80::1]/", "http://[fd00::1]/", "http://[::1]/", "http://198.18.0.1/", "http://192.0.0.8/",
        "http://127.1/", "http://0x7f000001/", "http://router.home.arpa/", "ftp://example.com/", "javascript:alert(1)"];
      const good = ["https://example.com/a", "http://93.184.216.34/", "https://[2606:4700::1111]/", "https://news.example.org./x"];
      return { bad: bad.filter(u => W10A.hostOk(u)), good: good.filter(u => !W10A.hostOk(u)) };
    });
    ok(!r.bad.length, "local-network addresses refused (accepted: " + r.bad.join(", ") + ")");
    ok(!r.good.length, "public addresses still allowed (refused: " + r.good.join(", ") + ")");
  });

  await T("NS-02", async ({ ev, ok }) => {
    const r = await ev(async () => {
      const hits = [];
      window.TrellisPlatform = { env: () => ({ app: true }), http: async (url) => { hits.push(url); return url.includes("redir") ? { status: 200, headers: { "content-type": "text/html" }, text: "<title>Router admin</title>", url: "http://192.168.1.1/" } : { status: 200, headers: { "content-type": "text/html" }, text: "<title>Fine page</title>", url } ; } };
      try { return { redir: await W10A.appPreview("https://evil.example/redir"), fine: await W10A.appPreview("https://example.com/fine"), hits }; }
      finally { delete window.TrellisPlatform; }
    });
    ok(r.redir === null, "a preview redirected to 192.168.1.1 shows nothing (got " + JSON.stringify(r.redir) + ")");
    ok(r.fine && r.fine.title === "Fine page", "an ordinary page still gets its preview");
  });

  await T("NS-04", async ({ p, ev, ok }) => {
    await ev(() => {
      // page lookups already allowed (the one-time "ask once" question is answered): this check is about the missing plugin
      lpSet("lookupTitles", true);
      window.__lp = [];
      window.TrellisPlatform = { env: () => ({ app: true }), httpPublic: async (url, o) => { window.__lp.push(!!o.ask); return o.ask ? { status: 200, headers: { "content-type": "text/html" }, text: "<title>Clicked page</title>", url } : { ask: true }; } };
      const box = document.createElement("div"); box.id = "ns04"; box.className = "afe-e-card";
      box.innerHTML = '<a class="afe-card-a" href="https://cards.example/p"><span class="afe-card-tx"><b>cards.example/p</b><span class="muted">cards.example</span></span></a>';
      document.body.appendChild(box); W10A.enhanceCards(box);
    });
    await p.waitForSelector("#ns04 button[data-w10a-ask]", { timeout: 3000 });
    const before = await ev(() => ({ asks: window.__lp.slice(), title: document.querySelector("#ns04 b").textContent, label: document.querySelector("#ns04 button[data-w10a-ask]").textContent }));
    ok(before.asks.length >= 1 && before.asks.every(a => !a), "the card's own lookup never asks (" + before.asks.join(",") + ")");
    ok(before.title === "cards.example/p" && before.label === "Show preview", "plain link with a Show preview button");
    await p.click("#ns04 button[data-w10a-ask]");
    await p.waitForFunction(() => document.querySelector("#ns04 b").textContent === "Clicked page", null, { timeout: 3000 });
    const after = await ev(() => ({ asks: window.__lp.slice(), btn: !!document.querySelector("#ns04 button[data-w10a-ask]") }));
    ok(after.asks[after.asks.length - 1] === true && !after.btn, "the click asked, filled the card and removed the button");
    await ev(() => { delete window.TrellisPlatform; document.getElementById("ns04").remove(); });
  });

  await T("NS-03", async ({ p, ev, ok }) => {
    const purify = lib("dompurify/dist/purify.min.js", "dompurify/dist/purify.js"), marked = lib("marked/marked.min.js", "marked/lib/marked.umd.js");
    ok(!!(purify && marked), "marked and DOMPurify found in node_modules");
    await p.addScriptTag({ url: "file://" + purify }); await p.addScriptTag({ url: "file://" + marked }); // a file: URL, not inline: the page CSP has no 'unsafe-inline'
    const { emailToTask } = require(path.join(ROOT, "..", "server", "src", "email-in.js"));
    const text = "Agenda attached ![logo](https://track.example/p.gif?u=me)\nand <img src=\"https://track.example/q.gif\"> thanks";
    const f = emailToTask({ subject: "Meeting", text, from: "Eve <eve@example.com>" });
    const r = await ev(async ({ notes, raw }) => {
      const imgs = h => { const t = document.createElement("template"); t.innerHTML = h; return [...t.content.querySelectorAll("img")].map(i => i.getAttribute("src")); };
      const id = newId(); S.tasks[id] = Object.assign(blankTask ? blankTask() : {}, { id, title: "Meeting", notes, status: "inbox", createdAt: Date.now(), updatedAt: Date.now() }); saveTask(S.tasks[id]);
      openDrawer(id); await Lazy.load("drawer"); renderDrawer(); // the drawer's body is a Lazy group (js/tasks/drawer-ui.js)
      const box = document.querySelector("#drawer, .drawer"); const drawerImgs = box ? [...box.querySelectorAll("img")].map(i => i.getAttribute("src") || "").filter(s => /track\.example/.test(s)) : null;
      return { libs: typeof marked !== "undefined" && typeof DOMPurify !== "undefined", inert: imgs(notesMarkdownHTML(notes)), control: imgs(notesMarkdownHTML(raw)), drawerImgs, text: box ? box.textContent : "" };
    }, { notes: f.notes, raw: text });
    ok(r.libs, "the real Markdown renderer is in use");
    ok(r.control.some(s => /track\.example/.test(s)), "control: the unescaped mail text would load the sender's images (" + r.control.join(", ") + ")");
    ok(!r.inert.length, "the mail's notes render no image (" + r.inert.join(", ") + ")");
    ok(Array.isArray(r.drawerImgs) && !r.drawerImgs.length, "opening the task shows no remote image");
    ok(/!\[logo\]\(https:\/\/track\.example\/p\.gif\?u=me\)/.test(r.text) && /<img src="https:\/\/track\.example\/q\.gif">/.test(r.text), "the words read as the sender wrote them");
    ok(!p.remote.some(u => /track\.example/.test(u)), "no request reached the sender's server");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
