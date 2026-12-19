/* Red-team round 3, client findings (js/notes/editor.js, js/tasks/markdown-notes.js, js/security/sanitizer.js, js/io/zip.js, desktop shell).
   Each test turns a round-3 proof of concept into a regression test. Ids RTC3-xx:
     RTC3-01 WEB-R3-01   Mermaid layout DoS (poc_mermaid_worst.js): an over-limit diagram is not laid out on view (a
                         "Render anyway" button instead), Mermaid gets a hard edge / text ceiling, diagrams render lazily
                         and one at a time; opening the note stays fast
     RTC3-02 WEB-R3-02   KaTeX \verb DoS (poc_katex_dos.js): long formulas wait for a click, KaTeX gets maxExpand /
                         maxSize, and a render's KaTeX time is budgeted (the rest use the built-in MathML)
     RTC3-03 WEB-R3-03   ids in note / page HTML get a "user-content-" prefix (no collision with the app's own ids)
     RTC3-04 NAT-01      desktop native HTTP: every request to an unapproved host needs the approval (guard in Rust, cargo test)
     RTC3-05 NAT-02      ZIP import caps fit a tab: the PoC archive (150 MB from ~150 KB) is refused fast in the page
   DoS checks assert a time bound with simulated library cost, so they stay fast and need no CDN.
   Run: node app/test/redteam-client3.smoke.js   (ONLY=RTC3-02 runs one) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const ROOT = path.resolve(__dirname, "..");
const APP = "file://" + path.join(ROOT, "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    if (o.noGoto) { await fn({ ok }); return; }
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    if (o.libs) await libs(p);
    if (o.init) await p.addInitScript(o.init);
    await p.goto(APP + "#" + (o.hash || "inbox")); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    await fn({ p, ctx, ev, wait, ok });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
/* the genuine pinned marked + DOMPurify (app/vendor, made by scripts/build-web.js) instead of the CDN */
const V = f => path.join(ROOT, "vendor", f);
const haveLibs = fs.existsSync(V("purify.min.js")) && fs.existsSync(V("marked.min.js"));
async function libs(p) {
  if (!haveLibs) return;
  const js = b => ({ status: 200, contentType: "application/javascript", headers: { "access-control-allow-origin": "*" }, body: b });
  await p.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/dompurify\//, r => r.fulfill(js(fs.readFileSync(V("purify.min.js")))));
  await p.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/marked\//, r => r.fulfill(js(fs.readFileSync(V("marked.min.js")))));
}

/* poc_mermaid_worst.js: a chain plus a fan-out from N0, kept under Mermaid's own 500-edge limit (17 s of layout at 230 nodes) */
function pocDiagram(nodes) {
  let src = "graph TD\n", e = 0;
  for (let i = 0; i < nodes && e < 499; i++) { src += "N" + i + "-->N" + ((i + 1) % nodes) + "\n"; e++; }
  for (let i = 1; i < nodes && e < 499; i++) { src += "N0-->N" + i + "\n"; e++; }
  return src.trim();
}
/* A stand-in for Mermaid whose layout costs ~4 ms per edge on the main thread (the real one is super-linear), and that
   records what it was asked to render, the initialise options and how many renders overlapped. */
const FAKE_MERMAID = () => {
  window.__mmd = { calls: [], init: null, active: 0, maxActive: 0, maxLayout: 0 };
  window.mermaid = {
    initialize(o) { window.__mmd.init = o; },
    async render(id, src) {
      const M = window.__mmd; M.calls.push(src); M.active++; M.maxActive = Math.max(M.maxActive, M.active);
      const edges = (src.match(/-->/g) || []).length; const t0 = performance.now(); while (performance.now() - t0 < edges * 4) { /* layout */ } M.maxLayout = Math.max(M.maxLayout, performance.now() - t0);
      await new Promise(r => setTimeout(r, 30)); M.active--;
      return { svg: `<svg data-edges="${edges}"></svg>` };
    }
  };
};

(async () => {
  browser = await chromium.launch();

  /* RTC3-01 (WEB-R3-01) */
  await T("RTC3-01", async ({ p, ev, wait, ok }) => {
    const poc = pocDiagram(230);
    await ev(() => lzJS("notes/mermaid-render")); // the size estimate loads with the renderer, on the first diagram
    ok(await ev(poc => AFE.mermaidTooBig(poc) && AFE.mermaidSize(poc).edges >= 459, poc), "the PoC diagram (230 nodes, 459 edges, " + poc.length + " B) is over the automatic limit");
    ok(await ev(poc => AFE.mermaidTooBig(poc), pocDiagram(70)) && await ev(() => AFE.mermaidTooBig("graph LR\n" + "A&B&C&D&E&F&G&H&I&J&K&L --> M&N&O&P&Q&R&S&T&U&V&W&X")), "a 70-node fan-out (139 edges) and a 144-edge '&' cross product are over it too (the limits sit well below Mermaid's 500 edges)");
    ok(await ev(() => !AFE.mermaidTooBig("graph TD\n  A[Start] --> B{Is it working?}\n  B -->|Yes| C[Ship it]\n  B -->|No| D[Debug] --> B\n  C --> E((Done))") && !AFE.mermaidTooBig("sequenceDiagram\n  Alice->>John: Hello John, how are you today and what are you working on?\n  John-->>Alice: Great, thanks for asking!")), "ordinary flowcharts and sequence diagrams are not");
    const L = await ev(() => AFE.limits);
    ok(L.mermaid.edges <= 150 && L.mermaid.chars <= 8000 && L.mermaidHard.edges <= 300 && L.mermaidHard.chars <= 50000, "limits: " + JSON.stringify(L.mermaid) + ", hard " + JSON.stringify(L.mermaidHard));
    const small = n => "graph TD;" + Array.from({ length: n }, (_, i) => `S${i}-->S${i + 1}`).join(";");
    const notes = "Before\n\n```mermaid\n" + poc + "\n```\n\n```mermaid\n" + small(5) + "\n```\n\n```mermaid\n" + small(6) + "\n```\n\n```mermaid\n" + small(7) + "\n```\n";
    const id = await ev(notes => createTask({ title: "diagrams", status: "reference", notes }).id, notes);
    // a 10 ms ticker measures the longest main-thread stall from opening the note until its diagrams are drawn
    await ev(() => { window.__gap = 0; let last = performance.now(); window.__tick = setInterval(() => { const t = performance.now(); window.__gap = Math.max(window.__gap, t - last); last = t; }, 10); });
    // the Lazy groups that load when the browser is idle redraw the whole page when they arrive ("plugins" does), drawing the
    // drawer's notes preview anew; on a busy machine that came seconds after the drawer opened: load them first
    await ev(() => Promise.all(Lazy.list().filter(g => g.eager && Lazy.on(g.id)).map(g => Lazy.load(g.id).catch(() => {}))));
    await ev(id => { S.ui.notesMode = {}; openDrawer(id); }, id);
    await p.waitForSelector("#d-notes-preview .afe-mermaid");
    await ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // and the redraw openDrawer asks for
    await ev(() => { window.__gap = 0; const all = document.querySelectorAll("#d-notes-preview .afe-mermaid"); all[all.length - 1].scrollIntoView({ block: "center" }); }); // diagrams render once in view
    // one at a time: slow on a busy CI runner (the stall is measured separately). The drawer can still redraw its notes
    // preview after the scroll (new diagram elements, scrolled back to the top, below the fold): keep the last one in view
    await p.waitForFunction(() => {
      const all = document.querySelectorAll("#d-notes-preview .afe-mermaid"); if (document.querySelectorAll("#d-notes-preview .afe-mermaid[data-state=ok]").length === 3) return true;
      const last = all[all.length - 1]; if (last && last !== window.__rtcLast) { window.__rtcLast = last; last.scrollIntoView({ block: "center" }); }
      return false;
    }, null, { timeout: 15000, polling: 100 });
    const gap = await ev(() => { clearInterval(window.__tick); return Math.round(window.__gap); });
    const M = await ev(() => window.__mmd);
    ok(!M.calls.some(s => s.length > 4000 || (s.match(/-->/g) || []).length > 100) && M.calls.length === 3, "opening the note never hands the PoC diagram to Mermaid (" + M.calls.length + " small renders)");
    ok(M.maxLayout < 100, "no diagram layout blocks the page for long: longest " + Math.round(M.maxLayout) + " ms (the PoC diagram's would be " + 459 * 4 + " ms, 17 s with the real Mermaid)");
    // the whole page's longest stall also counts the drawer's own drawing, which a CPU-starved machine slows (up to ~700 ms seen
    // at 6x throttling): the bound sits below the PoC layout's 1.8 s, which the fake Mermaid spends in real time whatever the CPU
    ok(gap < 1200, "the page never stalls for long while the diagrams render: longest stall " + gap + " ms (the PoC diagram alone would stall at least 1.8 s here)");
    ok(M.maxActive === 1, "diagrams render one at a time");
    ok(M.init && M.init.securityLevel === "strict" && M.init.maxEdges <= 300 && M.init.maxTextSize <= 50000 && M.init.startOnLoad === false, "Mermaid initialised with a hard ceiling: " + JSON.stringify({ maxEdges: M.init.maxEdges, maxTextSize: M.init.maxTextSize }));
    const big = p.locator("#d-notes-preview .afe-mermaid[data-state=big]");
    ok(await big.count() === 1 && /too large/i.test(await big.innerText()) && await big.locator("button.afe-big-go").count() === 1, "the over-limit diagram shows 'too large' with a Render anyway button");
    await big.locator("button.afe-big-go").click();
    await p.waitForFunction(() => window.__mmd.calls.length === 4 && document.querySelectorAll("#d-notes-preview .afe-mermaid[data-state=ok]").length === 4, null, { timeout: 5000 });
    ok(await ev(poc => window.__mmd.calls[3] === poc, poc), "Render anyway lays it out on request");
    // lazy: a diagram scrolled out of view is not laid out until it comes near the viewport
    await ev(() => { const box = document.createElement("div"); box.className = "md-notes"; box.id = "rtc3-scroll"; box.style.cssText = "position:fixed;left:0;top:0;width:300px;height:150px;overflow:auto;z-index:99999;background:#fff"; box.innerHTML = '<div style="height:4000px"></div><div class="afe-mermaid" id="rtc3-far" data-src="graph TD;Far1-->Far2"></div>'; document.body.appendChild(box); });
    await wait(600);
    ok(await ev(() => !window.__mmd.calls.some(s => /Far1/.test(s)) && document.getElementById("rtc3-far").dataset.state !== "ok"), "a diagram far below the fold waits");
    await ev(() => document.getElementById("rtc3-far").scrollIntoView());
    await p.waitForFunction(() => document.getElementById("rtc3-far").dataset.state === "ok", null, { timeout: 3000 });
    ok(true, "and renders once scrolled into view");
  }, { init: FAKE_MERMAID });

  /* RTC3-02 (WEB-R3-02) */
  await T("RTC3-02", async ({ p, ev, ok }) => {
    // a stand-in for KaTeX: records options and sizes; ~40 ms per call, so an unbudgeted render of many formulas would block for seconds
    await ev(() => { window.__kx = []; window.katex = { renderToString(t, o) { window.__kx.push({ n: t.length, o }); const t0 = performance.now(); while (performance.now() - t0 < 40) { /* typeset */ } return `<span class="katex">${t.length}</span>`; } }; });
    const L = await ev(() => AFE.limits);
    ok(L.math >= 1000 && L.math <= 8192 && L.katex.maxExpand > 0 && L.katex.maxExpand <= 1000 && L.katex.maxSize > 0 && L.katex.maxSize <= 100, "limits: " + JSON.stringify({ math: L.math, maxExpand: L.katex.maxExpand, maxSize: L.katex.maxSize }));
    // the PoC payload: $$\verb|aaaa…|$$ with 160 000 characters (27 s in KaTeX 0.16.9)
    const r = await ev(() => { const t0 = performance.now(); const h = AFE.renderHTML("$$\\verb|" + "a".repeat(160000) + "|$$"); return { ms: performance.now() - t0, h: h.length, calls: window.__kx.length, btn: /afe-big-go/.test(h) }; });
    ok(r.calls === 0 && r.btn && r.ms < 500, "the 160 KB \\verb formula is not typeset on view (" + Math.round(r.ms) + " ms, a Render anyway button)");
    ok(await ev(() => { const h = AFE.renderHTML("Text $\\frac{a}{b}$ and\n\n$$\nE=mc^2\n$$"); const o = window.__kx[window.__kx.length - 1].o; return /class="katex"/.test(h) && o.maxExpand > 0 && o.maxSize > 0 && o.throwOnError === false && o.displayMode === true; }), "normal formulas still go through KaTeX, with maxExpand / maxSize");
    // budget: 60 formulas in one render cost at most about a second of KaTeX; the rest use the built-in MathML
    const b = await ev(() => { window.__kx = []; const src = Array.from({ length: 60 }, (_, i) => `$$x_${i}^2 + y_${i}$$`).join("\n\n"); const t0 = performance.now(); const h = AFE.renderHTML(src); return { ms: performance.now() - t0, calls: window.__kx.length, mathml: (h.match(/<math/g) || []).length }; });
    ok(b.calls < 60 && b.calls >= 1 && b.mathml + b.calls >= 60 && b.ms < 2000, "60 formulas: " + b.calls + " via KaTeX, " + b.mathml + " via MathML, " + Math.round(b.ms) + " ms (unbudgeted: ~2.4 s)");
    // in a note: the long formula waits for a click, then renders
    await p.waitForTimeout(50);
    const id = await ev(() => createTask({ title: "math", status: "reference", notes: "$$\\verb|" + "b".repeat(9000) + "|$$" }).id);
    await ev(id => { window.__kx = []; S.ui.notesMode = {}; openDrawer(id); }, id); await p.waitForTimeout(300);
    const box = p.locator("#d-notes-preview .afe-math").first();
    ok(await box.count() === 1 && /too long/i.test(await box.innerText()) && await ev(() => !window.__kx.some(x => x.n > 4000)), "a 9 KB formula in a note shows 'too long' and is not typeset");
    await box.locator("button.afe-big-go").click(); await p.waitForTimeout(100);
    ok(await ev(() => window.__kx.some(x => x.n > 9000) && !!document.querySelector("#d-notes-preview .afe-math .katex")), "Render anyway typesets it on request");
    // without KaTeX the built-in MathML renderer handles a formula at the limit quickly
    const fb = await ev(() => { delete window.katex; AFE.noCdn = true; const t0 = performance.now(); AFE.renderHTML("$$\\verb|" + "c".repeat(3990) + "|$$"); AFE.renderHTML("$$" + "\\frac{a}{b}".repeat(360) + "$$"); return performance.now() - t0; });
    ok(fb < 500, "built-in MathML at the limit: " + Math.round(fb) + " ms");
  });

  /* RTC3-03 (WEB-R3-03) */
  await T("RTC3-03", async ({ ev, ok }) => {
    const r = await ev(() => {
      const h = notesMarkdownHTML('<div id="ctxMenu">menu</div>\n\n<a name="side" href="https://example.com">x</a>\n\n<p id="qa">q</p>\n\n# Heading one\n\ntext');
      const d = document.createElement("div"); d.innerHTML = h;
      const ids = [...d.querySelectorAll("[id]")].map(e => e.id), names = [...d.querySelectorAll("[name]")].map(e => e.getAttribute("name"));
      const ts = TrellisSanitize.html('<p id="side">a</p><p id="1bad">b</p>');
      return { ids, names, ts, libs: !!(window.marked && window.DOMPurify), h1: !!d.querySelector("h1") };
    });
    ok(r.h1 && r.ids.every(i => i.startsWith("user-content-")) && r.names.every(x => x.startsWith("user-content-")) && !r.ids.includes("ctxMenu") && !r.ids.includes("qa"), "note HTML ids / names are namespaced (" + JSON.stringify(r.ids.concat(r.names)) + ", marked+DOMPurify: " + r.libs + ")");
    ok(/id="user-content-side"/.test(r.ts) && !/id="side"/.test(r.ts) && !/1bad/.test(r.ts), "TrellisSanitize.html namespaces ids too: " + r.ts);
    // the app's in-page outline still finds headings (it walks headings, not ids)
    const pg = await ev(async () => { const p = AFP.create({ title: "Doc", body: "[[toc]]\n\n# Alpha\n\ntext\n\n## Beta\n\nmore" }); go("page-" + p.id); await new Promise(r => setTimeout(r, 400)); return document.querySelectorAll(".afp-toc-go").length; });
    ok(pg >= 2, "page outline still lists the headings (" + pg + ")");
  }, { libs: true });

  /* RTC3-04 (NAT-01): the Rust guard is tested by cargo test (exfil_guard); here, its shape */
  await T("RTC3-04", async ({ ok }) => {
    const src = f => fs.readFileSync(path.join(ROOT, "..", "desktop", "src-tauri", "src", f), "utf8");
    const lib = src("lib.rs") + src("net_fetch.rs"); // the guard's module since TOOL-09; its tests stay in lib.rs
    ok(!/BUILTIN_WRITE_HOSTS/.test(lib) && /fn exfil_guard\(\)/.test(lib) && /Purpose::Feed/.test(lib) && /fn host_group/.test(lib), "no unprompted write hosts; reads need approval too; Google is one approval");
    ok(/let builtin = reads && \(purpose == Purpose::FeedHop \|\|/.test(lib) && /trusted_feed_hosts/.test(lib) && /NAT-02/.test(lib), "NAT-02: a calendar feed's first host needs approval as a calendar source (only its redirect hops are exempt)");
    ok(/check_target\(&u, reads, purpose, approved\)/.test(lib) && /guarded_fetch\(&app, "GET", &raw, h, None, 20, ICS_MAX, Purpose::Feed\)/.test(lib) && /HTTP_MAX, Purpose::Any\)/.test(lib), "http_request is checked as Any, fetch_ics as a feed");
  }, { noGoto: true });

  /* RTC3-05 (NAT-02, nat/poc/zip_bomb.js) */
  await T("RTC3-05", async ({ ev, ok }) => {
    const bomb = [...zlib.deflateRawSync(Buffer.alloc(150 * 1024 * 1024))];
    const r = await ev(async bytes => {
      const data = new Uint8Array(bytes); const name = new TextEncoder().encode("export.csv");
      const zip = (declared) => { // one deflated entry with the given declared size
        const lh = new Uint8Array(30 + name.length), ch = new Uint8Array(46 + name.length), end = new Uint8Array(22);
        const dv = (a) => new DataView(a.buffer);
        dv(lh).setUint32(0, 0x04034b50, true); dv(lh).setUint16(8, 8, true); dv(lh).setUint32(18, data.length, true); dv(lh).setUint32(22, declared, true); dv(lh).setUint16(26, name.length, true); lh.set(name, 30);
        dv(ch).setUint32(0, 0x02014b50, true); dv(ch).setUint16(10, 8, true); dv(ch).setUint32(20, data.length, true); dv(ch).setUint32(24, declared, true); dv(ch).setUint16(28, name.length, true); ch.set(name, 46);
        dv(end).setUint32(0, 0x06054b50, true); dv(end).setUint16(8, 1, true); dv(end).setUint16(10, 1, true); dv(end).setUint32(12, ch.length, true); dv(end).setUint32(16, lh.length + data.length, true);
        const out = new Uint8Array(lh.length + data.length + ch.length + end.length); out.set(lh); out.set(data, lh.length); out.set(ch, lh.length + data.length); out.set(end, lh.length + data.length + ch.length); return out;
      };
      const res = {}; const t0 = performance.now();
      for (const [k, d] of [["declared", 150 * 1024 * 1024], ["lying", 1000]]) { try { await Zip.read(zip(d)); res[k] = "read"; } catch (e) { res[k] = e.code || e.message; } }
      res.ms = performance.now() - t0; res.size = data.length; res.limits = Zip.LIMITS; return res;
    }, bomb);
    ok(r.limits.maxTotal <= 256 * 1024 * 1024 && r.limits.maxEntry <= 128 * 1024 * 1024 && r.limits.maxRatio > 0, "client defaults: " + JSON.stringify(r.limits));
    ok(r.declared === "zip_limit" && r.lying === "zip_limit" && r.ms < 3000, "the PoC archive (" + Math.round(r.size / 1024) + " KB → 150 MB) is refused with the default caps, honest or lying directory, in " + Math.round(r.ms) + " ms");
  });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n` + fails.join("\n") : `\nall ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
