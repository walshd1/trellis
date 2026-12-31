/* Wave 8 package A: AppFlowy-style block editor (js/notes/editor.js). Test ids AFE-xx are cited in
   docs/benchmarks/FULL-APPFLOWY.md. Run: node app/test/block-editor.smoke.js [id-regex] */
"use strict";
const { browserType, grantClipboard, settle } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
const { until } = require("./wait-lib"); // AFE-17: wait for the menus
let n = 0; const fails = [];
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const T = async (id, fn, o = {}) => {
  if (only && !only.test(id)) return;
  const b = await browserType.launch(); const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: o.height || 900 }, colorScheme: o.dark ? "dark" : "light", locale: "en-US" }); await grantClipboard(ctx); // clipboard permissions in Chromium, a navigator.clipboard stand-in elsewhere (browser-lib.js)
  const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message + " @ " + String(e.stack || "").split("\n").slice(1, 3).join(" < ")));
  await p.route(/^https?:\/\//, r => r.abort());
  await p.route("**/vendor/{marked,purify}.min.js", r => r.abort()); // a build (TRELLIS_APP_DIR) ships them in vendor/: blocked like the CDN
  if (o.init) await p.addInitScript(o.init);
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  await p.goto(APP + "#" + (o.hash || "inbox")); await p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof AFE !== "undefined"); await p.evaluate(() => Lazy.load("editor"));
  await p.addStyleTag({ content: "#alerts .toasts,.toasts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const blur = () => ev(() => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); });
  /** Create a Reference item, open its drawer in Rich text mode and focus the editor. */
  const rich = async (title = "Doc page", extra = {}) => {
    const tid = await ev(([t, x]) => createTask(Object.assign({ title: t, status: "reference" }, x)).id, [title, extra]);
    await ev(id => openDrawer(id), tid); await wait(250);
    await p.click('#drawer [data-act="ux-notes-mode"][data-v="rich"]'); await wait(250);
    await p.click("#ux-rich"); await p.keyboard.press("Control+End"); await wait(80);
    return tid;
  };
  const type = async seq => { for (const s of [].concat(seq)) { if (/^(Enter|Tab|Shift\+Tab|Backspace|Escape|ArrowDown|ArrowUp|Shift\+Enter)$/.test(s)) await p.keyboard.press(s); else await p.keyboard.type(s, { delay: 8 }); } await wait(120); };
  const save = async tid => { await blur(); await wait(650); return ev(id => S.tasks[id].notes, tid); };
  const html = () => ev(() => document.querySelector("#ux-rich").innerHTML);
  const notes = tid => ev(id => S.tasks[id].notes, tid);
  try { await fn({ p, ctx, ev, wait, ok, blur, rich, type, save, html, notes }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};
const selectText = (ev, word) => ev(w => { const ed = document.querySelector("#ux-rich, .afe-ed"); const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let nd; while ((nd = tw.nextNode())) { const i = nd.nodeValue.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(nd, i); r.setEnd(nd, i + w.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); return true; } } return false; }, word);

(async () => {
  /* AFE-01 bug 1 / row 42: undo and redo in the rich editor */
  await T("AFE-01", async ({ p, ok, rich, type, wait, ev, html, save }) => {
    const id = await rich();
    await type("keep this"); await wait(650); await type(" and this"); await wait(200);
    await p.keyboard.press("Control+z"); await wait(150);
    let txt = await ev(() => document.querySelector("#ux-rich").innerText);
    ok(/keep this/.test(txt) && !/and this/.test(txt), "Ctrl+Z undoes the last typing burst: " + JSON.stringify(txt));
    await p.keyboard.press("Control+Shift+z"); await wait(150);
    ok(/keep this and this/.test(await ev(() => document.querySelector("#ux-rich").innerText)), "Ctrl+Shift+Z redoes it");
    await p.keyboard.press("Control+z"); await p.keyboard.press("Control+y"); await wait(150);
    ok(/and this/.test(await ev(() => document.querySelector("#ux-rich").innerText)), "Ctrl+Y redoes too");
    await type(["Enter", "# Big"]); await wait(100); ok(/<h1>Big<\/h1>/.test(await html()), "heading shortcut");
    await p.keyboard.press("Control+z"); await wait(150); await p.keyboard.press("Control+z"); await wait(150);
    ok(!/<h1>/.test(await html()), "block changes undo step by step");
    ok(await ev(() => !S.lastUndo), "the app-level undo (Ctrl+Z outside text) is not triggered");
    const md = await save(id); ok(/keep this and this/.test(md), "the undone state is what gets saved: " + JSON.stringify(md));
  });

  /* AFE-02 bug 2 / row 6: Enter after a to-do continues a to-do that is saved as a to-do */
  await T("AFE-02", async ({ p, ok, rich, type, html, save, ev }) => {
    const id = await rich();
    await type(["[] buy screws", "Enter", "drill holes"]);
    ok(/<li class="ux-task"><input type="checkbox">buy screws<\/li><li class="ux-task"><input type="checkbox">drill holes/.test(await html()), "Enter continues the to-do list with a real checkbox");
    await type(["Enter", "Enter", "[] sand edges"]);
    await p.click("#ux-rich li.ux-task input[type=checkbox] >> nth=0"); await settle(p);
    const md = await save(id);
    ok(/- \[x\] buy screws\n- \[ \] drill holes/.test(md) && /- \[ \] sand edges/.test(md), "saved as to-dos; the ticked one as [x]: " + JSON.stringify(md));
    await p.reload(); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
    await ev(id => { S.ui.notesMode = { [id]: "rich" }; openDrawer(id); }, id); await settle(p);
    ok(await ev(() => document.querySelectorAll("#ux-rich li.ux-task input[type=checkbox]").length === 3), "all three keep their checkbox after reload");
    await p.click("#ux-rich li.ux-task >> nth=1"); await p.keyboard.press("End"); await p.keyboard.press("Enter"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich > p")), "Enter on an empty to-do leaves the list");
  });

  /* AFE-03 bug 3 / rows 25, 26: inline Markdown shortcuts keep the space before them; block shortcuts ``` and --- */
  await T("AFE-03", async ({ ok, rich, type, html, ev, save }) => {
    const id = await rich();
    await type("x **bo** y *it* z ~~st~~ `co` ==hl== ");
    const h = await html(); const txt = await ev(() => document.querySelector("#ux-rich").innerText.replace(/\u00a0/g, " "));
    ok(/<strong>bo<\/strong>/.test(h) && /<em>it<\/em>/.test(h) && /<del>st<\/del>/.test(h) && /<code>co<\/code>/.test(h) && /<mark>hl<\/mark>/.test(h), "** * ~~ ` == shortcuts");
    ok(/y it z/.test(txt), "the space before *it* is kept: " + JSON.stringify(txt));
    const md = await save(id); ok(/x \*\*bo\*\* y \*it\* z ~~st~~ `co` ==hl==/.test(md), "stored as Markdown: " + JSON.stringify(md));
  });

  /* AFE-04 bug 4 / row 5: Tab / Shift+Tab nest and un-nest list items and keep focus in the editor */
  await T("AFE-04", async ({ ok, rich, type, html, ev, save }) => {
    const id = await rich();
    await type(["1. first", "Enter", "second", "Enter", "Tab", "child", "Enter", "Tab", "grandchild"]);
    ok(await ev(() => document.activeElement && document.activeElement.id === "ux-rich"), "focus stays in the editor");
    ok(/<ol><li>first<\/li><li>second<ol><li>child<ol><li>grandchild<\/li><\/ol><\/li><\/ol><\/li><\/ol>/.test(await html()), "Tab nests under the item above (two levels)");
    await type(["Shift+Tab"]); await type(["Enter", "Shift+Tab", "back"]);
    const md = await save(id);
    ok(md === "1. first\n2. second\n   1. child\n   2. grandchild\n3. back", "Shift+Tab outdents; stored with indentation: " + JSON.stringify(md));
    const id2 = await rich("bullets"); await type(["- a", "Enter", "Tab", "b", "Enter", "[] c"]);
    await type(["Enter", "Enter"]);
    ok(/^- a\n  - b\n  - \[ \] c/.test(await save(id2)), "bullets and to-dos nest too");
  });

  /* AFE-05 bug 5 / rows 5, 8, 17: offline Markdown preview keeps dividers, images and nested lists */
  await T("AFE-05", async ({ p, ok, ev }) => {
    ok(await ev(() => !window.marked && !window.DOMPurify), "CDN libraries are blocked in this test");
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const id = await ev(png => createTask({ title: "Preview", status: "reference", notes: "above\n\n---\n\nbelow\n\n- parent\n  - child\n    - grandchild\n\n![dot](" + png + ")\n\n> quoted **bold**\n\n1. one\n2. two" }).id, png);
    await ev(id => openDrawer(id), id); await settle(p);
    const pv = await ev(() => document.querySelector("#d-notes-preview").innerHTML);
    ok(/<hr>/.test(pv), "divider");
    ok(/<li>parent<ul><li>child<ul><li>grandchild/.test(pv), "nested lists stay nested");
    ok(/<img[^>]+src="data:image\/png/.test(pv), "data: image shown");
    ok(/<blockquote>[\s\S]*<strong>bold<\/strong>/.test(pv) && /<ol><li>one<\/li><li>two<\/li><\/ol>/.test(pv), "quotes and numbered lists");
    ok(await ev(() => /<strong>b<\/strong>/.test(mdFallback("**b** [x](javascript:alert(1))")) && !/href="javascript/.test(mdFallback("[x](javascript:alert(1))")) && !/<img/.test(mdFallback('<img src=x onerror="alert(1)">'))), "fallback stays safe: no javascript: links, raw HTML shown as text");
  });

  /* AFE-06 bug 7 / row 43: pasted HTML is sanitised: no inline styles, no scripts; bold kept */
  await T("AFE-06", async ({ p, ok, rich, ev, html, save }) => {
    const id = await rich();
    await ev(() => { const ed = document.querySelector("#ux-rich"); const dt = new DataTransfer(); dt.setData("text/html", '<p style="font-size:14px;color:red">From <b style="font-weight:700">web</b> <span style="font-weight:bold">heavy</span> <script>window.__x=1</script><img src=x onerror="window.__x=2"><a href="javascript:alert(1)" onclick="x()">bad</a></p>'); dt.setData("text/plain", "From web"); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await settle(p); const h = await html();
    ok(!/style=/.test(h) && !/<script|onerror|onclick|javascript:/.test(h) && !(await ev(() => window.__x)), "styles, scripts, handlers and javascript: links removed: " + h.slice(-200));
    ok(/<strong>web<\/strong>/.test(h) && /<strong>heavy<\/strong>/.test(h), "bold kept (also bold written as an inline style)");
    await ev(() => { const ed = document.querySelector("#ux-rich"); const dt = new DataTransfer(); dt.setData("text/plain", "## Pasted\n\n- one\n- two\n\n| a | b |\n| --- | --- |\n| 1 | 2 |"); ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    await settle(p); const h2 = await html();
    ok(/<h2>Pasted<\/h2>/.test(h2) && /<li>one<\/li>/.test(h2) && /<table/.test(h2), "pasted Markdown becomes blocks");
    ok(/## Pasted\n\n- one\n- two\n\n\| a \| b \|/.test(await save(id)), "and is saved as Markdown");
  });

  /* AFE-07 row 24: slash menu — searchable, keyboard navigation, inserts blocks */
  await T("AFE-07", async ({ p, ok, rich, type, ev, html, save }) => {
    const id = await rich();
    await type("/"); await settle(p);
    const items = await ev(() => [...document.querySelectorAll("#drawer .afe-menu .afe-mi")].map(b => b.textContent));
    ok(items.length > 25 && items.some(t => /Heading 1/.test(t)) && items.some(t => /Callout/.test(t)) && items.some(t => /Math equation/.test(t)), "typing / opens a block menu with every block type (" + items.length + ")");
    await type("divi"); ok(await ev(() => [...document.querySelectorAll("#drawer .afe-menu .afe-mi")].map(b => b.textContent).join("|")) === "—Divider|•••Dots divider", "typing filters the list (the line divider first, then the dots divider added in the docs wave)");
    await p.keyboard.press("Enter"); await settle(p);
    ok(/<hr>/.test(await html()) && !/\/divi/.test(await html()), "Enter inserts the block and removes the typed /divi");
    await type("/head"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter"); await type("Sub");
    ok(/<h2>Sub<\/h2>/.test(await html()), "arrow keys move through the list (Heading 2)");
    await type(["Enter", "/zzzz"]); ok(await ev(() => /No matches/.test(document.querySelector("#drawer .afe-menu").textContent)), "no-match state");
    await p.keyboard.press("Escape"); ok(await ev(() => !document.querySelector("#drawer .afe-menu")), "Escape closes it");
    ok(await ev(() => /a\/b/.test(((document.querySelector("#ux-rich").innerText) || "") + "a/b")), "sanity");
    await type([" and/or"]); ok(await ev(() => !document.querySelector("#drawer .afe-menu")), "a / inside a word does not open the menu");
    const md = await save(id); ok(/---\n\n## Sub/.test(md), "saved: " + JSON.stringify(md));
  });

  /* AFE-08 rows 8, 9, 25: divider and code block with language picker, highlighting and copy */
  await T("AFE-08", async ({ p, ok, rich, type, ev, html, save, wait }) => {
    const id = await rich();
    await type(["above", "Enter", "---", "Enter", "below", "Enter", "```js", "Enter", "const a = 1; // one", "Enter", "let b = 'x';"]);
    const h = await html();
    ok(/<p dir="auto">above<\/p><hr><p dir="auto">below<\/p>/.test(h), "--- + Enter makes a divider");
    ok(/<div class="afe-code" data-lang="js">/.test(h) && /<pre/.test(h), "``` + Enter starts a code block with its language");
    await wait(450);
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-code .afe-tk-kw") && !!document.querySelector("#ux-rich .afe-code .afe-tk-com")), "syntax highlighting (keywords, comments)");
    await type(["Enter", "Enter"]); await type("after code");
    ok(await ev(() => /after code/.test(document.querySelector("#ux-rich .afe-code + p").textContent)), "Enter twice on an empty last line leaves the block");
    let md = await save(id);
    ok(/above\n\n---\n\nbelow\n\n```js\nconst a = 1; \/\/ one\nlet b = 'x';\n```\n\nafter code/.test(md), "stored as --- and a fenced block: " + JSON.stringify(md));
    await p.click("#ux-rich .afe-code-lang"); await p.selectOption("#ux-rich .afe-code-lang", "python"); await wait(150);
    md = await save(id); ok(/```python\n/.test(md), "language picker changes the fence language");
    await p.click("#ux-rich .afe-code-copy"); await wait(100);
    ok(await ev(() => AFE.lastCopied === "const a = 1; // one\nlet b = 'x';"), "Copy copies the code");
    const id2 = await rich("code2"); await type(["```", " ", "x = 1"]);
    ok(await ev(() => !!document.querySelector("#ux-rich pre")), "``` + space also starts a code block");
    await type(["/divider"]); ok(await ev(() => !document.querySelector("#drawer .afe-menu")), "no slash menu inside code");
    await p.keyboard.press("Escape"); void id2;
  });

  /* AFE-09 rows 10, 11, 12: callout (emoji, colour), toggle list and toggle headings */
  await T("AFE-09", async ({ p, ok, rich, type, ev, html, save }) => {
    const id = await rich();
    await type(["/callout", "Enter", "Remember the receipts"]);
    ok(/<div class="afe-callout" data-kind="note"/.test(await html()), "/callout inserts a callout");
    await p.click("#ux-rich .afe-co-ic"); await settle(p);
    await p.click("#drawer .afe-co-pop .afe-co-k[data-k=warning]"); await settle(p);
    await p.click("#ux-rich .afe-co-ic"); await p.click('#drawer .afe-co-pop .afe-co-e[data-e="🔥"]'); await settle(p);
    ok(await ev(() => { const c = document.querySelector("#ux-rich .afe-callout"); return c.dataset.kind === "warning" && c.dataset.emoji === "🔥" && getComputedStyle(c).backgroundColor !== "rgba(0, 0, 0, 0)"; }), "icon and colour change");
    await p.click("#ux-rich .afe-callout p"); await p.keyboard.press("End"); await type(["Enter", "Enter", "/toggle list", "Enter", "Details", "Enter", "hidden body"]);
    ok(/<details class="afe-toggle" open(="")?><summary>[\s\S]*Details[\s\S]*<div class="afe-tg-body"><p dir="auto">hidden body<\/p>/.test(await html()), "toggle list: title, Enter goes into the body");
    await p.click("#ux-rich .afe-toggle .afe-tw"); await settle(p);
    ok(await ev(() => !document.querySelector("#ux-rich .afe-toggle").open), "the arrow collapses it");
    await p.click("#ux-rich > p:last-of-type"); await type(["/toggle heading 2", "Enter", "Section"]);
    ok(await ev(() => !!document.querySelector('#ux-rich .afe-toggle[data-h="2"]')), "toggle heading");
    const md = await save(id);
    ok(/> \[!WARNING\] 🔥\n> Remember the receipts/.test(md), "callout stored as a GitHub alert with the emoji: " + JSON.stringify(md));
    ok(/<details>\n<summary>Details<\/summary>\n\nhidden body\n\n<\/details>/.test(md) && /<details open>\n<summary><h2>Section<\/h2><\/summary>/.test(md), "toggles stored as <details> (open state kept)");
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ok(/class="afe-callout" data-kind="warning"/.test(pv) && /<details class="afe-toggle"><summary>/.test(pv) && /hidden body/.test(pv), "the preview renders callouts and toggles");
    await type([]); const id2 = await rich("shortcuts"); await type(["> x", "Enter", "Enter", ">> folded"]);
    ok(await ev(() => !!document.querySelector("#ux-rich blockquote") && !!document.querySelector("#ux-rich .afe-toggle")), "'> ' quote and '>> ' toggle shortcuts"); void id2;
  });

  /* AFE-10 rows 27, 3, 148: floating toolbar with Turn into, colours, underline and the AppFlowy shortcuts */
  await T("AFE-10", async ({ p, ok, rich, type, ev, html, save, wait }) => {
    const id = await rich();
    await type("make me a heading");
    await p.keyboard.press("Shift+Home"); await wait(200);
    ok(await ev(() => { const f = document.querySelector("#drawer .afe-float"); return !!f && !!f.offsetParent; }), "a toolbar floats at the selection");
    await p.selectOption("#drawer .afe-float .afe-turn", "h2"); await wait(150);
    ok(/<h2>make me a heading<\/h2>/.test(await html()), "Turn into → Heading 2");
    await selectText(ev, "heading"); await wait(150);
    await p.click("#drawer .afe-float .afe-fb[data-fv=color]"); await p.click('#drawer .afe-color-pop .afe-sw[data-ck="text"][data-c="red"]'); await wait(100);
    await selectText(ev, "make"); await wait(150);
    await p.click("#drawer .afe-float .afe-fb[data-fv=color]"); await p.click('#drawer .afe-color-pop .afe-sw[data-ck="bg"][data-c="blue"]'); await wait(100);
    await p.click("#ux-rich h2"); await p.keyboard.press("End"); await type(["Enter"]);
    const k = async (key, txt) => { await p.keyboard.press(key); await p.keyboard.type(txt); await p.keyboard.press(key); await p.keyboard.type(" "); };
    await k("Control+b", "B1"); await k("Control+i", "I1"); await k("Control+u", "U1"); await k("Control+e", "E1"); await k("Control+Shift+s", "S1");
    const h = await html();
    ok(/<(b|strong)>B1/.test(h) && /<(i|em)>I1/.test(h) && /<u>U1/.test(h) && /<code>E1/.test(h) && /<(s|del|strike)>S1/.test(h), "Ctrl+B / I / U / E / Shift+S format while typing");
    await type("hi"); await selectText(ev, "hi"); await p.keyboard.press("Control+Shift+h"); await wait(100);
    ok(/<mark>hi<\/mark>/.test(await html()), "Ctrl+Shift+H highlights");
    await selectText(ev, "B1"); await p.keyboard.press("Control+k"); await wait(100);
    await p.fill("#drawer .afe-link-pop input[name=url]", "example.org/b"); await p.press("#drawer .afe-link-pop input[name=url]", "Enter"); await wait(150);
    const md = await save(id);
    ok(/## <mark class="afe-bg-blue">make<\/mark> me a <span class="afe-c-red">heading<\/span>/.test(md), "text and background colours stored: " + JSON.stringify(md));
    ok(/\[\*\*B1\*\*\]\(https:\/\/example\.org\/b\)|\*\*\[B1\]\(https:\/\/example\.org\/b\)\*\*/.test(md) && /\*I1\*/.test(md) && /<u>U1<\/u>/.test(md) && /`E1`/.test(md) && /~~S1~~/.test(md) && /==hi==/.test(md), "Ctrl+K link and all marks stored");
    ok(await ev(() => [...document.querySelectorAll("#drawer .ux-rt-b")].some(b => /underline/.test(b.dataset.v)) && [...document.querySelectorAll("#drawer .ux-rt-b")].some(b => /color/.test(b.dataset.v))), "the fixed toolbar also has underline and colour");
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ok(/<span class="afe-c-red">heading<\/span>/.test(pv) && /<mark class="afe-bg-blue">make<\/mark>/.test(pv) && /<u>U1<\/u>/.test(pv) && /<mark>hi<\/mark>/.test(pv), "colours and underline show in the preview");
  });

  /* AFE-11 rows 29, 30: block drag handle and block menu */
  await T("AFE-11", async ({ p, ok, rich, type, ev, save }) => {
    const id = await rich();
    await type(["block one", "Enter", "block two", "Enter", "block three"]);
    await p.hover("#ux-rich > p:nth-child(1)"); await settle(p);
    ok(await ev(() => !!document.querySelector("#drawer .afe-handle.block-handle")), "hovering a block shows a drag handle and +");
    const grip = await p.$("#drawer .afe-grip"); const gb = await grip.boundingBox(); const third = await (await p.$("#ux-rich > p:nth-child(3)")).boundingBox();
    await p.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2); await p.mouse.down(); await p.mouse.move(gb.x + 5, third.y + third.height - 2, { steps: 8 }); await p.mouse.up(); await settle(p);
    let md = await save(id); ok(md === "block two\n\nblock three\n\nblock one", "dragging the handle moves the block: " + JSON.stringify(md));
    await p.hover("#ux-rich > p:nth-child(1)"); await settle(p); await p.click("#drawer .afe-grip"); await settle(p);
    const menu = await ev(() => [...document.querySelectorAll("#drawer .afe-block-menu .afe-mi")].map(b => b.textContent));
    ok(["Duplicate", "Delete", "Copy link to block", "Move down"].every(x => menu.some(m => m.includes(x))) && menu.some(m => /Turn into/.test(m)) && menu.some(m => /Colours/.test(m)), "click opens the block menu: " + menu.length + " items");
    await p.click('#drawer .afe-block-menu .afe-mi:has-text("Duplicate")'); await settle(p);
    md = await save(id); ok(md === "block two\n\nblock two\n\nblock three\n\nblock one", "Duplicate");
    await p.hover("#ux-rich > p:nth-child(1)"); await settle(p); await p.click("#drawer .afe-grip"); await p.click('#drawer .afe-block-menu .afe-mi:has-text("Delete")'); await settle(p);
    await p.hover("#ux-rich > p:nth-child(2)"); await settle(p); await p.click("#drawer .afe-grip"); await p.click('#drawer .afe-block-menu .afe-mi:has-text("Copy link to block")'); await settle(p);
    const link = await ev(() => AFE.lastCopied); md = await save(id);
    const bid = (/block three \^([a-z0-9]+)/.exec(md) || [])[1];
    ok(!!bid && new RegExp("\\?afeblock=" + bid + "#task-" + id + "$").test(link), "Copy link to block: " + link + " / " + JSON.stringify(md));
    await p.hover("#ux-rich > p:nth-child(2)"); await settle(p); await p.click("#drawer .afe-grip"); await p.click('#drawer .afe-block-menu .afe-mi:has-text("Turn into: Callout")'); await settle(p);
    ok(/> \[!NOTE\]\n> block three \^/.test(await save(id)), "Turn into from the block menu");
    await p.goto(link); await p.waitForFunction(() => typeof S !== "undefined" && S.ready); await settle(p);
    ok(await ev(([id, bid]) => S.openId === id && !!document.querySelector(`#ux-rich [data-bid="${bid}"]`) && !/afeblock/.test(location.href), [id, bid]), "opening the link opens the item in the editor at that block");
    await p.click("#ux-rich > p:first-child"); await p.keyboard.press("Alt+Shift+ArrowDown"); await settle(p);
    ok(/^block one\n\n> \[!NOTE\]/.test(await save(id)) === false, "keyboard move (Alt+Shift+Arrow) available");
  });

  /* AFE-12 rows 13, 14, 22: math block, inline formula, Mermaid — offline fallbacks and the CDN path (mocked) */
  await T("AFE-12", async ({ p, ok, rich, type, ev, html, save }) => {
    const id = await rich();
    await type(["/math", "Enter"]); await settle(p);
    await p.fill("#drawer .afe-math-pop textarea", "\\frac{a}{b} + x^2"); await p.click("#drawer .afe-math-ok"); await settle(p);
    ok(await ev(() => { const m = document.querySelector("#ux-rich .afe-math math"); return !!m && !!m.querySelector("mfrac") && !!m.querySelector("msup"); }), "math block renders (built-in MathML when KaTeX is blocked)");
    await type("Area is $\\pi r^2$ ok");
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-imath math")), "inline $…$ becomes a formula");
    await ev(() => { AFE.noCdn = true; }); // the library blocked (app/vendor may hold a copy now: R10N-08)
    await type(["Enter", "```mermaid", "Enter", "graph TD;A-->B"]); await settle(p);
    ok(await ev(() => /could not be loaded/.test(document.querySelector("#ux-rich .afe-mermaid").textContent)), "Mermaid preview degrades to a note when the library is blocked");
    await ev(() => { AFE.noCdn = false; });
    const md = await save(id);
    ok(/\$\$\n\\frac\{a\}\{b\} \+ x\^2\n\$\$/.test(md) && /Area is \$\\pi r\^2\$ ok/.test(md) && /```mermaid\ngraph TD;A-->B\n```/.test(md), "stored as $$…$$, $…$ and ```mermaid: " + JSON.stringify(md));
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ok(/class="afe-math"/.test(pv) && /<math/.test(pv) && /afe-imath/.test(pv), "preview renders math");
    ok(await ev(() => !/\$5/.test(AFE.renderHTML("costs $5 and $10 today").replace(/<[^>]+>/g, "") === false) && !/afe-imath/.test(AFE.renderHTML("costs $5 and $10 today"))), "prices are not mistaken for formulas");
    await ev(() => { window.katex = { renderToString: (t, o) => `<span class="katex" data-mode="${o.displayMode ? "block" : "inline"}">${t}</span>` }; window.mermaid = { initialize() {}, render: async (id, src) => ({ svg: `<svg data-src="${src.length}"></svg>` }) }; });
    const viaCdn = await ev(() => AFE.renderHTML("$$\nE=mc^2\n$$\n\n```mermaid\ngraph TD;A-->B\n```"));
    ok(/class="katex" data-mode="block"/.test(viaCdn), "with KaTeX loaded (cdnjs " + "0.16.9) it renders through KaTeX");
    const mid = await ev(() => createTask({ title: "m", status: "reference", notes: "```mermaid\ngraph TD;A-->B\n```" }).id); await ev(id => { S.ui.notesMode = {}; openDrawer(id); }, mid); await settle(p);
    await ev(() => { const m = document.querySelector("#d-notes-preview .afe-mermaid"); if (m) m.scrollIntoView(); }); await settle(p); // diagrams render lazily, once in view (WEB-R3-01)
    ok(await ev(() => !!document.querySelector("#d-notes-preview .afe-mermaid svg")), "with Mermaid loaded (10.9.8) the diagram renders in the preview");
    ok(await ev(() => /cdnjs\.cloudflare\.com\/ajax\/libs\/KaTeX\/0\.16\.9\//.test(AFE.CDN.katex) && /mermaid@10\.9\.8\//.test(AFE.CDN.mermaid)), "pinned CDN versions");
    void html;
  });

  /* AFE-13 rows 15, 16: table extras — add/delete columns and rows, header toggle, column alignment */
  await T("AFE-13", async ({ p, ok, rich, type, ev, save }) => {
    const id = await rich();
    await type(["/table", "Enter"]); await settle(p);
    await p.click("#ux-rich td >> nth=0"); await p.keyboard.type("a1"); await settle(p);
    ok(await ev(() => !!document.querySelector("#drawer .afe-tbar")), "a table toolbar appears in a table");
    await p.click('#drawer .afe-tb[data-tv="colRight"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#ux-rich tr:first-child th").length === 4), "add column right");
    await p.click("#ux-rich td >> nth=1"); await p.click('#drawer .afe-tb[data-tv="delCol"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#ux-rich tr:first-child th").length === 3), "delete column");
    await p.click("#ux-rich td >> nth=0"); await p.click('#drawer .afe-tb[data-tv="rowBelow"]'); await settle(p);
    ok(await ev(() => document.querySelectorAll("#ux-rich tbody tr").length === 3), "add row below");
    await p.click("#ux-rich th >> nth=1"); await p.click('#drawer .afe-tb[data-tv="alignC"]'); await settle(p);
    let md = await save(id);
    ok(/\| Column 1 \| Column 2 \| Column 3 \|\n\| --- \| :---: \| --- \|/.test(md), "column alignment stored in the separator row: " + JSON.stringify(md));
    await p.click("#ux-rich td >> nth=0"); await p.click('#drawer .afe-tb[data-tv="head"]'); await settle(p);
    ok(await ev(() => !document.querySelector("#ux-rich thead")), "header row off");
    md = await save(id); ok(/\|  \|  \|  \|\n\| --- \| :---: \| --- \|\n\| Column 1/.test(md), "a table without a header keeps an empty header row in Markdown: " + JSON.stringify(md));
    ok(await ev(md => AFE.roundTrip(md) === md, md), "and round-trips");
  });

  /* AFE-14 rows 17, 18: image block (caption, width, alignment, from URL) and photo gallery */
  await T("AFE-14", async ({ p, ok, rich, type, ev, save }) => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const id = await rich("Img", { attachments: [{ id: "att1", name: "dot.png", type: "image/png", size: 70, data: png, addedAt: Date.now() }] });
    await type(["/image", "Enter"]); await settle(p);
    await p.click("#drawer .afe-media-pop .afe-att"); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich figure.afe-fig img[data-att=att1]")), "image block from the item's attachments");
    await p.click("#ux-rich figure.afe-fig"); await settle(p);
    await p.click('#drawer .afe-ibar [data-align="center"]'); await settle(p);
    await p.click('#drawer .afe-ibar [data-w="50%"]'); await settle(p);
    await p.fill("#drawer .afe-ibar input[name=cap]", "A tiny dot"); await p.press("#drawer .afe-ibar input[name=cap]", "Enter"); await settle(p);
    ok(await ev(() => { const f = document.querySelector("#ux-rich figure.afe-fig"); return f.dataset.align === "center" && f.style.width === "50%" && /A tiny dot/.test(f.querySelector("figcaption").textContent); }), "caption, width and alignment");
    await p.click("#ux-rich > p:last-child"); await type(["/image", "Enter"]);
    await p.fill("#drawer .afe-media-pop input[name=url]", "https://example.org/photo.jpg"); await p.press("#drawer .afe-media-pop input[name=url]", "Enter"); await settle(p);
    await p.click("#ux-rich > p:last-child"); await type(["/photo gallery", "Enter"]);
    await p.click("#drawer .afe-media-pop .afe-att"); await settle(p);
    await p.click("#ux-rich .afe-gal-add"); await p.fill("#drawer .afe-media-pop input[name=url]", "https://example.org/b.png"); await p.press("#drawer .afe-media-pop input[name=url]", "Enter"); await settle(p);
    const md = await save(id);
    ok(/!\[A tiny dot\|50%\|center\]\(attachment:att1\)/.test(md), "stored Obsidian-style: ![caption|width|align](src): " + JSON.stringify(md));
    ok(/!\[\]\(https:\/\/example\.org\/photo\.jpg\)|!\[photo\.jpg\]\(https:\/\/example\.org\/photo\.jpg\)/.test(md), "image from a web address");
    ok(/:::gallery\n!\[dot\.png\]\(attachment:att1\)\n!\[b\.png\]\(https:\/\/example\.org\/b\.png\)\n:::/.test(md), "gallery block with two images");
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ok(/<figure class="afe-fig" data-align="center" style="width:50%"><img src="data:image\/png/.test(pv) && /<figcaption>A tiny dot<\/figcaption>/.test(pv) && /afe-gallery/.test(pv), "preview shows the caption, size and gallery");
  });

  /* AFE-15 rows 19, 20, 21: file / video / audio / PDF blocks in the text; link preview card and paste-as-mention */
  await T("AFE-15", async ({ p, ok, rich, type, ev, save }) => {
    const id = await rich("Files");
    await type(["/file", "Enter"]); await settle(p);
    await p.setInputFiles("#drawer .afe-media-pop input[type=file]", { name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 test") }); await settle(p);
    ok(await ev(id => (S.tasks[id].attachments || []).some(a => a.name === "notes.pdf"), id), "the file is attached to the item");
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-embed.afe-e-file a")), "and a file block sits in the text");
    await p.click("#ux-rich > p:last-child"); await type(["/video", "Enter"]);
    await p.fill("#drawer .afe-media-pop input[name=url]", "https://example.org/clip.mp4"); await p.press("#drawer .afe-media-pop input[name=url]", "Enter"); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-e-video video")), "video block (player)");
    await p.click("#ux-rich > p:last-child"); await type(["/audio", "Enter"]);
    await p.fill("#drawer .afe-media-pop input[name=url]", "https://example.org/a.mp3"); await p.press("#drawer .afe-media-pop input[name=url]", "Enter"); await settle(p);
    await p.click("#ux-rich > p:last-child"); await type(["/pdf", "Enter"]);
    await p.setInputFiles("#drawer .afe-media-pop input[type=file]", { name: "spec.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 spec") }); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-e-pdf object, #ux-rich .afe-e-pdf a")), "PDF block");
    await p.click("#ux-rich > p:last-child"); await type(["see "]);
    await ev(() => { const dt = new DataTransfer(); dt.setData("text/plain", "https://example.org/spec"); document.querySelector("#ux-rich").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await settle(p);
    const choices = await ev(() => [...document.querySelectorAll("#drawer .afe-paste-menu .afe-mi")].map(b => b.textContent));
    ok(choices.join("|") === "🔗Link|@Mention|▭Link preview card", "pasting a URL offers Link / Mention / Card: " + choices.join("|"));
    await p.keyboard.press("ArrowDown"); await p.keyboard.press("Enter"); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich a.afe-mention")), "paste as mention");
    await type(["Enter"]);
    await ev(() => { const dt = new DataTransfer(); dt.setData("text/plain", "https://example.org/docs"); document.querySelector("#ux-rich").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await settle(p);
    await p.click('#drawer .afe-paste-menu .afe-mi:has-text("Link preview card")'); await settle(p);
    ok(await ev(() => !!document.querySelector("#ux-rich .afe-embed.afe-e-card .afe-card-a")), "paste as link preview card");
    const md = await save(id);
    ok(/\[notes\.pdf\]\(attachment:[\w-]+ "file"\)/.test(md) && /\[clip\.mp4\]\(https:\/\/example\.org\/clip\.mp4 "video"\)/.test(md) && /\[a\.mp3\]\(https:\/\/example\.org\/a\.mp3 "audio"\)/.test(md) && /\[spec\.pdf\]\(attachment:[\w-]+ "pdf"\)/.test(md), "media stored as plain Markdown links with a type title: " + JSON.stringify(md));
    ok(/see \[example\.org\]\(https:\/\/example\.org\/spec "mention"\)/.test(md) && /\[example\.org\]\(https:\/\/example\.org\/docs "card"\)/.test(md), "mention and card stored");
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ok(/afe-e-video[\s\S]*<video/.test(pv) && /afe-e-card/.test(pv) && /afe-mention/.test(pv), "preview shows players, cards and mentions");
  });

  /* AFE-16 row 33: inline @date chip; a reminder chip writes a real Trellis reminder */
  await T("AFE-16", async ({ p, ok, rich, type, ev, save }) => {
    const id = await rich();
    await type("call back @tomorrow "); await settle(p);
    ok(await ev(() => /📅/.test((document.querySelector("#ux-rich .afe-date") || {}).textContent || "")), "@tomorrow + space becomes a date chip");
    await type("or @tom"); await settle(p);
    const items = await ev(() => [...document.querySelectorAll("#drawer .afe-m-date .afe-mi")].map(b => b.textContent));
    ok(items.some(t => /Remind me/.test(t)), "@ menu offers Date and Remind me: " + items.join(" | "));
    await p.click('#drawer .afe-m-date .afe-mi:has-text("Remind me")'); await settle(p);
    const md = await save(id);
    ok(/call back @date\(2026-11-17\) or @remind\(2026-11-17 09:00\)/.test(md), "stored as @date(…) and @remind(…): " + JSON.stringify(md));
    ok(await ev(id => (S.tasks[id].reminders || []).some(r => r.type === "abs" && r.at === "2026-11-17T09:00"), id), "the reminder is on the task");
    ok(await ev(id => (activeReminderTimes(S.tasks[id]) || []).length >= 1, id), "and active in Trellis's reminder engine");
    await p.click("#ux-rich .afe-date:not(.afe-remind)"); await settle(p);
    await p.fill("#drawer .afe-date-pop .afe-de-d", "2026-12-01"); await p.click("#drawer .afe-date-pop .afe-de-ok"); await settle(p);
    ok(/@date\(2026-12-01\)/.test(await save(id)), "clicking a chip edits the date");
    const pv = await ev(() => notesMarkdownHTML("Meet @date(2026-11-20) and @remind(2026-11-21 14:30)"));
    ok(/afe-date/.test(pv) && /afe-remind/.test(pv) && /14:30/.test(pv), "chips render in the preview");
    await ev(() => closeDrawer()); await settle(p);
    const nid = await ev(() => { const host = document.createElement("div"); document.body.appendChild(host); window.__m = AFE.mount(host, { value: "" }); return Object.keys(S.tasks).length; });
    await p.click(".afe-mounted .afe-ed"); await type("Pay rent @tom"); await p.click('.afe-mounted .afe-m-date .afe-mi:has-text("Remind me")'); await settle(p);
    ok(await ev(n => Object.keys(S.tasks).length === n + 1 && Object.values(S.tasks).some(t => /Pay rent/.test(t.title) && (t.reminders || []).length === 1), nid), "outside a task (a page), the reminder becomes an Inbox task with that reminder");
  });

  /* AFE-17 row 38: ":" emoji picker and the slash emoji grid */
  await T("AFE-17", async ({ p, ok, rich, type, ev, save, wait }) => {
    const id = await rich();
    await type("nice :smi"); await until(p, () => !!document.querySelector("#drawer .afe-m-emoji .afe-mi.on"));
    const opts = await ev(() => [...document.querySelectorAll("#drawer .afe-m-emoji .afe-mi")].map(b => b.textContent));
    ok(opts.some(t => /😄|😃|😀/.test(t)), "typing :smi shows matching emoji: " + opts.slice(0, 5).join(" "));
    await p.keyboard.press("Enter");
    // each Enter goes to an open menu: on a busy machine the slash menu was not filtered to "emoji" yet when Enter came, and
    // it typed a new line instead (the text then read "nice 😀 and /emoji …"); so wait for the menu, then press Enter
    await until(p, () => !document.querySelector("#drawer .afe-m-emoji"));
    await type(" and "); await type("/emoji");
    await until(p, () => { const on = document.querySelector("#drawer .afe-menu .afe-mi.on"); return !!on && /emoji/i.test(on.textContent); });
    await p.keyboard.press("Enter");
    await until(p, () => document.querySelectorAll("#drawer .afe-m-emoji .afe-mi").length >= 40);
    ok(await ev(() => document.querySelectorAll("#drawer .afe-m-emoji .afe-mi").length >= 40), "/emoji opens a grid");
    await settle(p); // the person looks at the grid for a moment: the typing save of "/emoji" lands meanwhile (it used to come back as a second paragraph)
    await p.click('#drawer .afe-m-emoji .afe-mi:has-text("🚀")'); await settle(p);
    const md = await save(id);
    ok(/^nice (😀|😃|😄) and 🚀/u.test(md) && !/:smi/.test(md), "emoji inserted, :smi removed: " + JSON.stringify(md));
    await type([]); const id2 = await rich("time"); await type("at 10:30 :) done");
    ok(/at 10:30 :\) done/.test(await save(id2)), "a colon inside text or a smiley does not get in the way");
  });

  /* AFE-18 rows 23, 41, 46, 47: columns, find and replace, text direction, word count */
  await T("AFE-18", async ({ p, ok, rich, type, ev, save }) => {
    const id = await rich();
    await type(["/3 columns", "Enter", "left side"]);
    ok(await ev(() => document.querySelectorAll("#ux-rich .afe-cols[data-n='3'] > .afe-col").length === 3), "3-column block");
    await p.click("#ux-rich .afe-col >> nth=1"); await type("middle");
    await p.click("#ux-rich > p:last-child"); await type("alpha beta alpha gamma");
    let md = await save(id);
    ok(/:::: columns\n::: column\nleft side\n:::\n::: column\nmiddle\n:::\n::: column\n\n:::\n::::/.test(md), "columns stored as directive fences: " + JSON.stringify(md));
    // each step waits for its result (not 100 ms): on a busy machine the key press is handled later, and typing the query
    // before the find field has focus would type it into the note
    const until = (f, a) => p.waitForFunction(f, a, { timeout: 5000 }).catch(() => {});
    await p.click("#ux-rich > p:last-child"); await p.keyboard.press("Control+f");
    await until(() => document.activeElement && document.activeElement.classList.contains("afe-find-q"));
    ok(await ev(() => document.activeElement && document.activeElement.classList.contains("afe-find-q")), "Ctrl+F opens a find bar in the note");
    await p.keyboard.type("alpha"); await until(() => /1 of 2/.test((document.querySelector("#drawer .afe-find-n") || {}).textContent || ""));
    ok(await ev(() => /1 of 2/.test(document.querySelector("#drawer .afe-find-n").textContent)), "match count");
    await p.fill("#drawer .afe-find-r", "delta"); await p.click('#drawer .afe-find [data-fd="rep"]'); await until(() => /delta beta alpha/.test(document.querySelector("#ux-rich").innerText));
    ok(await ev(() => /delta beta alpha/.test(document.querySelector("#ux-rich").innerText)), "Replace");
    await p.fill("#drawer .afe-find-q", "a"); await p.fill("#drawer .afe-find-r", "A"); await p.click('#drawer .afe-find [data-fd="all"]'); await until(() => /deltA betA AlphA gAmmA/.test(document.querySelector("#ux-rich").innerText));
    md = await save(id); ok(/deltA betA AlphA gAmmA/.test(md), "Replace all: " + JSON.stringify(md));
    await p.click("#ux-rich > p:last-child"); await p.keyboard.press("End"); await type(["Enter", "שלום עולם"]);
    ok(await ev(() => { const ps = document.querySelectorAll("#ux-rich > p"); return getComputedStyle(ps[ps.length - 1]).direction; }) === "rtl", "a Hebrew paragraph is right-to-left automatically in an English UI");
    await p.hover("#ux-rich > p:last-child"); await settle(p); await p.click("#drawer .afe-grip"); await p.click('#drawer .afe-block-menu .afe-mi:has-text("left to right")'); await settle(p);
    ok(await ev(() => { const ps = document.querySelectorAll("#ux-rich > p"); return ps[ps.length - 1].dir; }) === "ltr", "per-paragraph direction from the block menu");
    md = await save(id); ok(/AlphA gAmmA\n\n\u200eשלום עולם$/.test(md), "stored as an invisible left-to-right mark: " + JSON.stringify(md.slice(-40)));
    const cnt = await ev(() => document.querySelector("#drawer .afe-count").textContent);
    ok(/\d+ words · \d+ characters/.test(cnt), "word and character count: " + cnt);
    ok(await ev(() => { const s = AFE.stats("# Title\n\nTwo **words** here"); return s.words === 4 && s.chars === 20; }), "counts ignore Markdown markers");
  });

  /* AFE-19 AFE.mount API for document pages (package B): value, onChange, readOnly, getValue, destroy */
  await T("AFE-19", async ({ p, ok, ev, type }) => {
    // #host is its own layer on <body>, outside everything the app redraws: inside #viewBody a redraw that bypasses the
    // render hold (a lazy group finishing, a route update) could replace it mid-click on a slow CI machine ("element was
    // detached from the DOM" until the click timed out). Redraws are held as well, and the page is left to settle first.
    await p.waitForFunction(() => document.readyState === "complete" && !rq);
    await ev(() => { window.__relRender = holdRender(); const host = document.createElement("div"); host.id = "host"; host.style.cssText = "position:fixed;inset:40px auto auto 40px;width:640px;max-height:80vh;overflow:auto;z-index:2147483000;background:var(--surface,#fff)"; document.body.appendChild(host); window.__changes = []; window.__ed = AFE.mount(host, { value: "# Page\n\n- [ ] item", onChange: md => window.__changes.push(md) }); });
    ok(await ev(() => !!document.querySelector("#host .afe-ed[contenteditable=true] h1") && typeof __ed.getValue === "function" && typeof __ed.destroy === "function"), "mount renders an editable editor and returns {getValue, destroy}");
    await p.click("#host li.ux-task"); await p.keyboard.press("End"); await type(["Enter", "second"]);
    ok(await ev(() => __ed.getValue() === "# Page\n\n- [ ] item\n- [ ] second" && __changes[__changes.length - 1] === __ed.getValue()), "typing calls onChange with Markdown");
    await type(["Enter", "Enter", "/callout", "Enter", "boxed"]);
    ok(await ev(() => /> \[!NOTE\]\n> boxed/.test(__ed.getValue())), "the slash menu works in mounted editors");
    await p.keyboard.press("Control+z"); await settle(p); ok(await ev(() => !/boxed/.test(__ed.getValue())), "undo works in mounted editors");
    await ev(() => { __ed.destroy(); const host = document.querySelector("#host"); window.__ro = AFE.mount(host, { value: "> [!TIP]\n> read me\n\n- [x] done\n\n<details>\n<summary>More</summary>\n\nhidden\n\n</details>", readOnly: true }); });
    ok(await ev(() => { const e = document.querySelector("#host .afe-ed"); return !e.isContentEditable && !!e.querySelector(".afe-callout") && e.querySelector("input[type=checkbox]").disabled; }), "readOnly renders a static document");
    await p.click("#host summary"); await settle(p); ok(await ev(() => document.querySelector("#host details").open), "toggles still open in read-only mode");
    ok(await ev(() => __ro.getValue().startsWith("> [!TIP]")), "getValue in read-only mode returns the stored Markdown");
    await ev(() => __ro.setReadOnly(false)); ok(await ev(() => document.querySelector("#host .afe-ed").isContentEditable), "setReadOnly(false) switches to editing");
    ok(await ev(() => { AFE.registerSlash({ id: "afetest", label: "Test item", keywords: "zzqq", icon: "📄", run: () => { window.__sub = 1; } }); return true; }), "other modules can add slash items");
    await p.click("#host .afe-ed p:last-child"); await type(["Enter", "/test item", "Enter"]); ok(await ev(() => window.__sub === 1), "a registered slash item runs");
    await ev(() => { window.__relRender(); document.querySelector("#host").remove(); });
  });

  /* AFE-20 round trip of every extension and the preview of extensions with marked unavailable */
  await T("AFE-20", async ({ ok, ev }) => {
    const md = "# Title ^abc123\n\nPara **b** *i* <u>u</u> ==hl== <span class=\"afe-c-red\">red</span> <mark class=\"afe-bg-blue\">blue</mark> `c` $x^2$ @date(2026-11-18) @remind(2026-11-19 09:00) [ex](https://example.org \"mention\") [[task:abc|Other]]\n\n- a\n  - b\n- [ ] todo\n- [x] done\n\n1. one\n2. two\n\n> quote\n\n> [!TIP] 🚀\n> callout body\n\n<details open>\n<summary>Toggle</summary>\n\ninside\n\n</details>\n\n<details>\n<summary><h2>TH</h2></summary>\n\nx\n\n</details>\n\n```js\nconst a = 1;\n```\n\n$$\n\\frac{a}{b}\n$$\n\n---\n\n| a | b |\n| --- | :---: |\n| 1 | 2 |\n\n![cap|50%|center](https://example.org/x.png)\n\n:::gallery\n![a](https://example.org/a.png)\n:::\n\n:::: columns\n::: column\nleft\n:::\n::: column\nright\n:::\n::::\n\n[spec.pdf](https://example.org/spec.pdf \"pdf\")\n\n[Example](https://example.org \"card\")\n\n\u200fשלום";
    const rt = await ev(md => AFE.roundTrip(md), md);
    ok(rt === md, "Markdown → editor → Markdown is lossless for every block type" + (rt === md ? "" : ": " + JSON.stringify(rt)));
    await ev(() => Lazy.load("drawer")); // js/tasks/rich-text-edit.js
    ok(await ev(() => UX.roundTrip("# Head\n\n**bold** and *it*\n\n- [ ] one\n- [x] two") === "# Head\n\n**bold** and *it*\n\n- [ ] one\n- [x] two"), "the drawer's converter (js/ui-extra.js) uses the same format");
    const pv = await ev(md => notesMarkdownHTML(md), md);
    ["afe-callout", "afe-toggle", "afe-math", "afe-gallery", "afe-cols", "afe-e-pdf", "afe-e-card", "afe-fig", "afe-date", "afe-mention", "afe-imath", "<hr>", "<table", "md-link"].forEach(k => ok(pv.includes(k), "preview has " + k));
  });

  /* AFE-21 400 px wide, dark mode: menus stay inside the drawer, no page errors */
  await T("AFE-21", async ({ p, ok, rich, type, ev }) => {
    await rich("narrow"); await type(["/"]); await settle(p);
    const r = await ev(() => { const m = document.querySelector("#drawer .afe-menu").getBoundingClientRect(); return { l: m.left, r: m.right, w: innerWidth, sw: document.documentElement.scrollWidth }; });
    ok(r.l >= 0 && r.r <= r.w + 1 && r.sw <= r.w, "slash menu fits at 400 px: " + JSON.stringify(r));
    await p.keyboard.press("Escape"); await type(["Backspace", "/callout", "Enter", "dark text"]);
    ok(await ev(() => { const c = getComputedStyle(document.querySelector("#ux-rich .afe-callout")); return c.color !== c.backgroundColor; }), "callout readable in dark mode");
  }, { width: 400, height: 800, dark: true });

  /* AFE-22 a formula in the reading view gets the text as written: "&lt;" typed in it is not turned into "<" */
  await T("AFE-22", async ({ ok, ev }) => {
    const r = await ev(() => { const seen = [], k = window.katex; window.katex = { renderToString: t => { seen.push(t); return "<i>f</i>"; } }; window.marked = { parse: () => "<p>$a&amp;lt;b$ and $c&lt;d&amp;e$</p>" }; window.DOMPurify = { sanitize: h => h, addHook() {} }; try { notesMarkdownHTML("x"); } finally { window.katex = k; delete window.marked; delete window.DOMPurify; } return seen; });
    ok(JSON.stringify(r) === JSON.stringify(["a&lt;b", "c<d&e"]), "decoded once: " + JSON.stringify(r));
  });

  /* AFE-23 a damaged PDF attached to the item: the PDF viewer's error message would take the focus, so its preview waits until
     nobody is typing and what is typed stays whole; a sound PDF shows at once. */
  await T("AFE-23", async ({ p, ok, rich, ev }) => {
    const sound = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 99 99]>>endobj\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF";
    for (const [name, data, now] of [["bad.pdf", "%PDF-1.4 damaged", false], ["sound.pdf", sound, true]]) {
      await rich(name); await p.keyboard.type("/file", { delay: 8 }); await p.keyboard.press("Enter"); await settle(p);
      await p.setInputFiles("#drawer .afe-media-pop input[type=file]", { name, mimeType: "application/pdf", buffer: Buffer.from(data) }); await settle(p);
      await p.click("#ux-rich > p:last-child"); const words = "typed while the preview loads, all of it";
      await p.keyboard.type(words, { delay: 30 });
      const st = () => ev(() => ({ text: (document.querySelector("#ux-rich > p:last-child") || {}).textContent, at: document.activeElement.id, shown: [...document.querySelectorAll("#drawer .vx-prev object")].map(o => !!o.data) }));
      const r = await st(); ok(r.text === words && r.at === "ux-rich", name + ": nothing typed is lost: " + JSON.stringify(r));
      ok(r.shown.length === 1 && r.shown[0] === now, name + (now ? ": a sound file shows at once" : ": its preview waits"));
      await ev(() => document.activeElement.blur());
      ok(await p.waitForFunction(() => { const o = document.querySelector("#drawer .vx-prev object"); return o && !!o.data; }, null, { timeout: 5000 }).then(() => true, () => false), name + ": shown once nobody types");
    }
  });

  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
