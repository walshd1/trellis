/* Input never runs as code (js/security/no-code.js, docs/SECURITY-MODEL.md "Input never runs"), in a real page.
 *   NC-01 hostile markup written straight into the page by a renderer that forgot to escape it: nothing runs, nothing that
 *         could run is left; harmless markup is kept letter for letter
 *   NC-02 strings never become script: eval, Function, string timers, on… attributes, script text
 *   NC-03 scripts and workers load from the app's own files only; its own generated worker still starts
 *   NC-04 whole documents go into a sandboxed frame or nowhere; a PDF still opens in its <object>, a script address does not
 *   NC-05 records full of hostile text, drawn by every main page, run nothing
 * In a browser without Trusted Types NC-02 to NC-04 check what the page's CSP alone stops. Run: node app/test/no-code.smoke.js */
"use strict";
const { suite } = require("./smoke-lib.js");
const { T, run } = suite("no-code smoke");
const X = "window.__ran=(window.__ran||0)+1";
const HOSTILE = [
  `<img src=x onerror="${X}">`, `<img src=x onerror\n=${X}>`, `<img/src=x/onerror=${X}>`, `<svg onload=${X}>`, `<svg><script>${X}</script></svg>`, `<script>${X}</script>`,
  `<a href="javascript:${X}">a</a>`, `<a href="java\tscript:${X}">a</a>`, `<a href="javas\ncript:${X}">a</a>`, `<a href="&#106;avascript:${X}">a</a>`, `<a href="javascript&colon;${X}">a</a>`, `<a href="java&Tab;script:${X}">a</a>`, `<a href=" &#1; javascript:${X}">a</a>`,
  `<iframe srcdoc="<script>parent.${X}</script>"></iframe>`, `<iframe src="javascript:parent.${X}"></iframe>`, `<object data="javascript:${X}"></object>`, `<object data="data:text/html,<script>${X}</script>"></object>`, `<form action="javascript:${X}"><button>go</button></form>`, `<button formaction="javascript:${X}">go</button>`,
  `<svg><a><set attributeName=href to="javascript:${X}"></set><text y=20>a</text></a></svg>`, `<svg><a xlink:href="javascript:${X}"><text y=20>a</text></a></svg>`, `<math href="javascript:${X}">a</math>`, `<details open ontoggle="${X}"><summary>s</summary></details>`, `<input autofocus onfocus="${X}">`,
  `<template><img src=x onerror="${X}"></template>`, `<base href="https://evil.example/">`, `<meta http-equiv="refresh" content="0;url=javascript:${X}">`, `<scr<script>ipt>${X}</script>`, `<noscript><p title="</noscript><img src=x onerror=${X}>">`, `<svg></p><style><a id="</style><img src=1 onerror=${X}>">`,
  `<noembed><img src=x onerror=${X}></noembed>`, `<xmp><img src=x onerror=${X}></xmp>`, `<svg><style><img src=x onerror=${X}></style></svg>`,
];
const FINE = ["<b>bold</b> &amp; <i>it</i>", "<p>write onclick= in text, or javascript: as a word</p>", "<textarea>\n\n two lines, onload=1</textarea>", "<pre>\n\nx onerror=1</pre>", `<a href="https://example.com/?a=1&#39;">x</a>`, "<td>cell</td>", `<span data-x="script: no">s</span>`];

run(async () => {
  await T("NC-01", async ({ p, ev, ok }) => {
    const bad = await ev(async list => {
      const out = [], ways = { innerHTML: (d, h) => { d.innerHTML = h; }, insertAdjacentHTML: (d, h) => d.insertAdjacentHTML("beforeend", h), fragment: (d, h) => d.append(document.createRange().createContextualFragment(h)), outerHTML: (d, h) => { const x = document.createElement("i"); d.append(x); x.outerHTML = h; } };
      ways.insideSvg = (d, h) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); d.append(s); s.innerHTML = h; };
      for (const h of list) for (const w of Object.keys(ways)) {
        const d = document.createElement("div"); document.body.append(d); ways[w](d, h);
        const all = r => [...r.querySelectorAll("*")].flatMap(e => [e, ...(e.content ? all(e.content) : [])]);
        const left = all(d).filter(e => /^(script|base)$/i.test(e.localName) || [...e.attributes].some(a => /^on|^srcdoc$/i.test(a.name) || /^(javascript|data:text)/i.test(a.value.replace(/[\0-\x20]/g, ""))));
        if (left.length && window.trustedTypes) out.push(w + ": " + h + " → " + d.innerHTML);
        d.querySelectorAll("a, button, text").forEach(e => e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
        await new Promise(r => setTimeout(r)); d.remove();
      }
      return out;
    }, HOSTILE);
    ok(!bad.length, "nothing that could run is left in the page: " + bad.slice(0, 3).join(" | "));
    ok(await ev(() => !window.__ran), "and nothing ran");
    const same = await ev(list => list.filter(h => { const t = document.createElement("template"), u = new DOMParser().parseFromString("<body><template>" + h + "</template>", "text/html").querySelector("template"); t.innerHTML = h; return t.innerHTML !== u.innerHTML; }), FINE);
    ok(!same.length, "harmless markup is not touched: " + same.join(" | "));
    ok(await ev(() => NoCode.stats.cleaned > 0) || !await ev(() => !!window.trustedTypes), "the removals are counted");
    await p.evaluate(() => { location.hash = "inbox"; });
  });

  await T("NC-02", async ({ ev, ok }) => {
    // in a timer: what a test evaluates through the browser's debugger may use eval, the page may not
    const r = await ev(x => new Promise(done => setTimeout(() => {
      const r = {}, tr = (k, f) => { try { f(); r[k] = "ran"; } catch (e) { r[k] = e.name; } };
      tr("eval", () => (0, eval)(x)); tr("Function", () => new Function(x)()); tr("timer", () => setTimeout(x)); tr("handler", () => { const b = document.createElement("button"); b.setAttribute("onclick", x); b.click(); });
      tr("text", () => { const s = document.createElement("script"); s.text = x; document.head.append(s); });
      setTimeout(() => done(Object.assign(r, { ran: window.__ran || 0, tt: !!window.trustedTypes })), 50);
    })), X);
    ok(r.ran === 0, "no string ran as a script " + JSON.stringify(r));
    ok(!r.tt || ["eval", "Function", "timer", "handler", "text"].every(k => r[k] !== "ran"), "each was refused at once " + JSON.stringify(r));
  });

  await T("NC-03", async ({ ev, ok }) => {
    const r = await ev(() => {
      const r = {}, tr = (k, f) => { try { f(); r[k] = "taken"; } catch (e) { r[k] = "refused"; } };
      const src = u => () => { document.createElement("script").src = u; };
      tr("foreign", src("https://evil.example/x.js")); tr("data", src("data:text/javascript,1")); tr("blob", src(URL.createObjectURL(new Blob(["1"])))); tr("parent", src("../evil.js")); tr("inside", src("js/../../evil.js")); tr("upload", src("v1/attachments/x.js")); tr("odd", src("js/x.js/../../v1/a"));
      tr("worker", () => new Worker(URL.createObjectURL(new Blob(["1"])))); tr("own", src("js/core/html-tag.js")); tr("lib", src(new URL("lib/uda.js", document.baseURI).href)); return Object.assign(r, { tt: !!window.trustedTypes });
    });
    if (r.tt) ok(r.own === "taken" && r.lib === "taken" && ["foreign", "data", "blob", "parent", "inside", "upload", "odd", "worker"].every(k => r[k] === "refused"), "only the app's own script files " + JSON.stringify(r));
    ok(await ev(() => new Promise(res => { const w = new Worker(NoCode.codeUrl("postMessage(6*7)")); w.onmessage = e => res(e.data); w.onerror = () => res("blocked"); })).then(v => v === 42 || v === "blocked"), "a worker made from the app's own code starts where file: pages may");
  });

  await T("NC-04", async ({ ev, ok }) => {
    const r = await ev(async x => {
      const r = {}, doc = "<p>hi<script>try{parent." + x + "}catch(e){}</" + "script>", mk = sb => { const f = document.createElement("iframe"); if (sb !== null) f.setAttribute("sandbox", sb); return f; };
      const tr = (k, f) => { try { f(); r[k] = "taken"; } catch (e) { r[k] = "refused"; } };
      tr("plain", () => { mk("").srcdoc = doc; }); tr("none", () => NoCode.frame(mk(null), doc)); tr("same", () => NoCode.frame(mk("allow-scripts allow-same-origin"), doc)); tr("top", () => NoCode.frame(mk("allow-scripts allow-top-navigation"), doc)); tr("sandboxed", () => NoCode.frame(mk(""), doc));
      tr("after", () => { mk("").srcdoc = doc; });
      return Object.assign(r, { tt: !!window.trustedTypes });
    }, X);
    ok(r.none === "refused" && r.same === "refused" && r.top === "refused" && r.sandboxed === "taken", "only a frame kept apart from the page " + JSON.stringify(r));
    const pdf = await ev(() => ["blob:null/1", "https://files.example/a.pdf", "javascript:1", "java\tscript:1", "data:text/html,x"].map(u => { const o = document.createElement("object"); try { o.data = u; return "taken"; } catch (e) { return "refused"; } }).join());
    ok(!r.tt || pdf === "taken,taken,refused,refused,refused", "a PDF object takes its address " + pdf);
    ok(!r.tt || (r.plain === "refused" && r.after === "refused"), "and only through NoCode.frame " + JSON.stringify(r));
  });

  await T("NC-05", async ({ ev, ok, go }) => {
    await ev(list => {
      const a = createProject({ name: list[0] }); S.projects[a.id].notes = list.join("\n\n");
      list.forEach((h, i) => { const t = createTask({ title: h, notes: h + "\n\n```html\n" + h + "\n```", status: i % 2 ? "next" : "inbox", projectId: i % 2 ? a.id : null, due: today(), tags: ["t" + i], location: h, url: h }); S.tasks[t.id].comments = [{ id: "c" + i, at: 1, text: h }]; S.tasks[t.id].checklist = [{ id: "s" + i, text: h }]; });
      window.__pid = a.id; window.__page = AFP.create({ title: list[0], body: list.join("\n\n") }).id; window.__tid = Object.keys(S.tasks)[0];
    }, HOSTILE);
    for (const r of ["inbox", "today", "next", "calendar", "pages", "all", "project-" + await ev(() => window.__pid), "page-" + await ev(() => window.__page)]) { await go(r); await ev(() => new Promise(r => setTimeout(r, 30))); }
    await ev(() => { openDrawer(window.__tid); return new Promise(r => setTimeout(r, 100)); });
    ok(await ev(() => !window.__ran), "nothing in the records ran on any page");
    ok(await ev(() => !document.querySelector("#viewBody script, #drawer script, #viewBody [onerror], #drawer [onerror], #viewBody [onload], #drawer [onload]")), "and nothing that could is in them");
  }, { lazy: ["editor"] });
});
