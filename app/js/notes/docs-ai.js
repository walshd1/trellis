/* AI for document pages (prefix dxa; FULL-AFFINE 116, 117, 118, 121, 122, 123, 124, 125). Clean-room from the auditor's spec.
 * Reuses the AI plumbing of js/ai/ai-writer.js (AFA.ask: Claude through claude.ai, the app's provider, or the user's own key)
 * and renders every answer with TrellisSafe.aiHTML(notesMarkdownHTML(…)) (no remote content loads by itself).
 * Fixes in js/ai/ai-writer.js: slash "Ask AI" opens the page writer on pages; "Generate image" is offered on pages too (the
 * picture goes into the page as a shrunk data: image).
 * Here:
 *  - Chat beside the open page ("Ask AI" in the page tools): a side panel whose context is this page by default; add other
 *    pages, a tag (its tasks) or a collection (docs-org.js) as context chips. Answers can be inserted into the page.
 *  - Block menu: "Describe image (AI)" on an image (vision prompt with the picture: Claude, Anthropic or OpenAI-compatible
 *    endpoints; the caption is inserted under it) and "Explain code (AI)" / "Find errors (AI)" on a code block.
 *  - Slash / More: "Mind map (AI)" → a Mermaid mindmap block or a bulleted outline; "Slides (AI)" → a "Slides: …" sub-page
 *    whose slides are separated by ---, exportable as a self-contained HTML deck (one slide per screen, no scripts) or Markdown.
 * API: DXA = {chat: {open, send, context}, describeImage(blockEl), codeAction(blockEl, kind), mindmap(pid, kind), slides(pid),
 *   deckHTML(pid), test}. Tests: test/docs-ai.smoke.js (DXA-xx). */
"use strict";
const DocsAI = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {}, prompts: [], ctxMore: [] }; // ctxMore: [{id, opts(pid, chat) → html, pick(v, add, pid)}] (js/ai/ai-context.js)
  const A = () => window.AFA || null;
  const safe = md => { let h = ""; try { h = notesMarkdownHTML(String(md || "")); } catch (e) { h = esc(md); } try { return TrellisSafe.aiHTML(h); } catch (e) { return h; } };
  const ready = () => { const a = A(); return !!(a && a.status && a.status().ok); };
  /** The "AI is not available" notice with the reason AFA.status() gives. */
  const unavailable = () => { const a = A(); const st = a && a.status ? a.status() : { why: "" }; return `<p class="afa-err" role="alert">${esc(IT("ai.off", "AI is not available: {why}", { why: st.why || "" }))}</p>`; };
  /** Ask the AI (js/ai/ai-writer.js AFA.ask) and return its answer without a surrounding Markdown fence; W.prompts keeps the prompt for the tests. @returns {Promise<string>} */
  async function ask(prompt, o) { W.prompts.push(typeof prompt === "string" ? prompt : JSON.stringify(prompt)); return String(await A().ask(prompt, o || {})).replace(/^\s*```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/, "$1").trim(); }
  /** A page's text for a prompt: link labels kept, view / property / outline blocks dropped, inline images replaced by [image]. */
  const pageText = p => String(p.body || "").replace(/\[\[page:[^|\]]*\|([^\]]*)\]\]/g, "$1").replace(/\[\[(view|prop|toc)[^\]]*\]\]/g, "").replace(/!\[[^\]]*\]\(data:[^)]*\)/g, "[image]");

  /* ---------- result dialog ---------- */
  function resultModal(title, md, o = {}) {
    W.lastResult = md;
    openModal(`<div class="dxa-res"><h2>${esc(title)}</h2><div class="dxa-out md-notes">${safe(md)}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button><button type="button" class="btn" data-act="dxa-copy">${esc(IT("ai.copy", "Copy"))}</button>${o.insert ? `<button type="button" class="btn primary" data-act="dxa-ins">${esc(o.insertLabel || IT("ai.insert", "Insert below"))}</button>` : ""}</div></div>`);
    W.onInsert = o.insert || null;
  }
  ACT["dxa-copy"] = () => DX.copy(W.lastResult || "", IT("ai.copied", "Copied"));
  ACT["dxa-ins"] = () => { const f = W.onInsert; closeModal(); if (f) f(W.lastResult || ""); };
  const busy = title => openModal(`<h2>${esc(title)}</h2><p class="muted" role="status">${esc(IT("ai.thinking", "Thinking…"))}</p>`);
  /** Insert Markdown as blocks after block blk of editor st and save. */
  function insertAfter(st, blk, md) { const t = document.createElement("template"); t.innerHTML = AFE.mdToHtml(md); blk.after(...t.content.childNodes); AFE.commit(st); }

  /* ---------- images and code (block menu) ---------- */
  async function imageParts(img) {
    let src = img.getAttribute("src") || "";
    if (/^blob:|^https?:/.test(src)) { try { const b = await (await fetch(src)).blob(); src = await DX.blobURL(b); } catch (e) { src = ""; } }
    const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/.exec(src); if (!m) return null;
    if (m[2].length > 6e6) { try { src = await DX.shrinkImage(await (await fetch(src)).blob(), 1280); } catch (e) { return null; } return imageParts({ getAttribute: () => src }); }
    return { mime: m[1], b64: m[2], url: src };
  }
  /** Describe image (AI): an italic caption (and a short description) inserted after the image block; says so when AI is off or cannot look at pictures. */
  async function describeImage(st, blk) {
    const img = blk.querySelector("img"); if (!img) return;
    if (!ready()) { openModal(`<h2>${esc(IT("ai.describe", "Describe image (AI)"))}</h2>${unavailable()}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return; }
    const parts = await imageParts(img); const a = A(); const st0 = a.status(); const c = a.cfg ? a.cfg() : {};
    if (!parts || st0.kind === "app" || (st0.kind === "web" && c.provider === "gemini")) { resultModal(IT("ai.describe", "Describe image (AI)"), IT("ai.noVision", "This AI connection can't look at pictures. Use Claude in claude.ai, or an Anthropic or OpenAI-compatible endpoint in Settings → AI.")); return; }
    busy(IT("ai.describe", "Describe image (AI)"));
    const q = "Describe this image for a document: one short caption sentence, then (if useful) two or three bullet points of what it shows. Same language as the user's interface.";
    const imgBlock = st0.kind === "web" && c.provider === "openai" ? [{ type: "text", text: q }, { type: "image_url", image_url: { url: parts.url } }] : [{ type: "image", source: { type: "base64", media_type: parts.mime, data: parts.b64 } }, { type: "text", text: q }];
    try {
      const out = await ask([{ role: "user", content: "I will send an image to describe." }, { role: "assistant", content: "Send it." }, { role: "user", content: imgBlock }]);
      resultModal(IT("ai.describe", "Describe image (AI)"), out, { insert: md => insertAfter(st, blk, "*" + md.split("\n")[0].replace(/^[*_\s]+|[*_\s]+$/g, "") + "*" + (md.includes("\n") ? "\n\n" + md.split("\n").slice(1).join("\n").trim() : "")), insertLabel: IT("ai.insCaption", "Insert under the image") });
    } catch (e) { resultModal(IT("ai.describe", "Describe image (AI)"), IT("ai.err", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); }
  }
  /** Explain the code of a code block, or find its errors (kind "check"), with AI, inserting the answer after it. @param {string} kind */
  async function codeAction(st, blk, kind) {
    const pre = blk.querySelector("pre"); const code = pre ? pre.textContent : ""; const lang = blk.dataset.lang || "";
    const title = kind === "check" ? IT("ai.check", "Find errors (AI)") : IT("ai.explain", "Explain code (AI)");
    if (!ready()) { openModal(`<h2>${esc(title)}</h2>${unavailable()}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return; }
    busy(title);
    const prompt = kind === "check" ? `Check this ${lang || ""} code for errors, bugs and risky constructs. List each problem with the line and a fix; say so plainly if you find none.\n\n\`\`\`${lang}\n${code}\n\`\`\`` : `Explain this code for a reader of the document: what it does, step by step, in plain words.\n\n\`\`\`${lang}\n${code}\n\`\`\``;
    try { const out = await ask(prompt); resultModal(title, out, { insert: md => insertAfter(st, blk, md) }); } catch (e) { resultModal(title, IT("ai.err", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); }
  }
  AFE.registerBlockMenu((st, blk) => {
    if (!blk.closest("#viewBody .afp-seg")) return [];
    if (blk.tagName === "FIGURE" || (blk.querySelector && blk.querySelector(":scope > img"))) return [{ icon: "✦", label: IT("ai.describe", "Describe image (AI)"), run: describeImage }];
    if (blk.classList.contains("afe-code")) return [{ icon: "✦", label: IT("ai.explain", "Explain code (AI)"), run: (s, b) => codeAction(s, b, "explain") }, { icon: "✦", label: IT("ai.check", "Find errors (AI)"), run: (s, b) => codeAction(s, b, "check") }];
    return [];
  });

  /* ---------- mind map and slides ---------- */
  const srcText = pid => { const s = getSelection(); const t = s && !s.isCollapsed ? String(s.toString()).trim() : ""; const p = DX.page(pid); return t || (p ? (DX.titleOf(p) + "\n\n" + pageText(p)).slice(0, 12000) : ""); };
  /** The mind-map answer as a ```mermaid mindmap block (taken from a fence or the bare answer, else built from its bullets). */
  function toMindmap(out, title) {
    const fence = /```(?:mermaid)?\s*\n?(mindmap[\s\S]*?)```/.exec(out); let mm = fence ? fence[1] : /^\s*mindmap\b/.test(out) ? out : "";
    if (!mm) { // an outline: "- item" lines → a mindmap
      const lines = out.split("\n").filter(l => /^\s*([-*+]|\d+[.)])\s+/.test(l)); if (!lines.length) return "";
      mm = "mindmap\n  root((" + String(title || "Topic").replace(/[()[\]{}]/g, "").slice(0, 60) + "))\n" + lines.map(l => { const ind = (/^\s*/.exec(l)[0].replace(/\t/g, "  ").length >> 1) + 2; return "  ".repeat(ind) + l.replace(/^\s*([-*+]|\d+[.)])\s+/, "").replace(/[()[\]{}]/g, "").slice(0, 80); }).join("\n");
    }
    return mm.trim().split("\n").map(l => l.replace(/[<>]/g, "")).join("\n");
  }
  /** Mind map (AI) of a page: as a mermaid block in the page, or (kind "board") as a new whiteboard under it. @returns {Promise<object|null>} */
  async function mindmap(pid, kind, st) {
    const p = DX.page(pid); if (!p || p.locked) return null;
    if (!ready()) { openModal(`<h2>${esc(IT("ai.mind", "Mind map (AI)"))}</h2>${unavailable()}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return null; }
    busy(IT("ai.mind", "Mind map (AI)"));
    const text = srcText(pid);
    const prompt = kind === "outline" || kind === "board" ? `Brainstorm a mind map of the main ideas of this text as a nested bulleted outline (3 levels at most, short phrases).\n\n${text}` : `Brainstorm a mind map of the main ideas of this text. Reply with only a Mermaid mindmap diagram (first line "mindmap", a root node in double parentheses, 2–3 levels, short phrases, no styling).\n\n${text}`;
    try {
      const out = await ask(prompt);
      if (kind === "board") { closeModal(); const k = await onBoard(IT("ai.mindOf", "Mind map: {title}", { title: DX.titleOf(p) }), p.id, () => { const R = Edgeless._; const t = R.M.fromOutline(out); if (!t.length) return; R.mindCreate(R.viewCentre(), t.length === 1 ? t[0] : { text: DX.titleOf(p), children: t }); R.fitAll && R.fitAll(); }); W.lastMind = out; return k; }
      const md = kind === "outline" ? out.split("\n").filter(l => l.trim()).join("\n") : "```mermaid\n" + (toMindmap(out, DX.titleOf(p)) || "mindmap\n  root((" + DX.titleOf(p).replace(/[()]/g, "") + "))") + "\n```";
      closeModal();
      if (st && st.ed && st.ed.isConnected) AFE.insertHTML(st, AFE.mdToHtml(md)); else AFP.update(pid, { body: String(DX.page(pid).body || "").replace(/\s*$/, "") + "\n\n" + md });
      W.lastMind = md; return md;
    } catch (e) { resultModal(IT("ai.mind", "Mind map (AI)"), IT("ai.err", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); return null; }
  }
  /** A new whiteboard page under pid, opened in Edgeless mode; fill(R) runs once the board is mounted. */
  function onBoard(title, pid, fill) {
    const k = AFP.create({ title, body: "", parentId: pid }); AFP.update(k.id, { mode: "edgeless" }); go("page-" + k.id);
    return new Promise(res => { let n = 0; const tick = () => { let ok = false; try { const R = Edgeless._; ok = !!(R.st && R.st.pid === k.id); if (ok) fill(R); } catch (e) { console.error(e); ok = true; } if (ok || ++n > 60) res(k); else setTimeout(tick, 50); }; setTimeout(tick, 50); });
  }
  /** Slides as frames on a whiteboard: one 960 × 540 frame per slide (its title) with the bullets as text, left to right,
   * so the board's presentation mode plays them in order. */
  function slidesToBoard(md, R) {
    const parts = String(md || "").split(/\n\s*---\s*\n/).map(s => s.trim()).filter(Boolean).slice(0, 40); const els = [];
    parts.forEach((s, i) => {
      const lines = s.split("\n"); const h = lines.find(l => /^#\s/.test(l)); const title = (h ? h.replace(/^#\s+/, "") : IT("ai.slideN", "Slide {n}", { n: i + 1 })).slice(0, 120);
      const rest = lines.filter(l => l !== h && l.trim()).map(l => l.replace(/^\s*[-*+]\s+/, "• ")).join("\n").slice(0, 2000);
      const x = i * 1060; els.push({ id: R.newId(), type: "frame", x, y: 0, w: 960, h: 540, title, z: R.nextZ() });
      els.push({ id: R.newId(), type: "text", x: x + 60, y: 60, w: 840, h: 60, text: title, style: { fs: 40 }, z: R.nextZ() });
      if (rest) els.push({ id: R.newId(), type: "text", x: x + 60, y: 150, w: 840, h: 330, text: rest, style: { fs: 24 }, z: R.nextZ() });
    });
    if (els.length) { R.add(els, { label: "slides" }); R.fitAll && R.fitAll(); }
    return parts.length;
  }
  W.slidesToBoard = slidesToBoard;
  /** Slides (AI) from a page: as a new page of slides, or on a new whiteboard of frames (where "board"). @returns {Promise<object|null>} */
  async function slides(pid, where) {
    const p = DX.page(pid); if (!p) return null;
    if (!ready()) { openModal(`<h2>${esc(IT("ai.slides", "Slides (AI)"))}</h2>${unavailable()}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); return null; }
    busy(IT("ai.slides", "Slides (AI)"));
    const prompt = `Turn this document into presentation slides. Reply with only Markdown: 5 to 10 slides separated by a line with ---; each slide starts with "# " and a short title, then 2–5 short bullet points.\n\n${srcText(pid)}`;
    try {
      let out = await ask(prompt); if (!/^#\s/m.test(out)) out = "# " + DX.titleOf(p) + "\n\n" + out;
      if (where === "board") { closeModal(); const k = await onBoard(IT("ai.slidesOf", "Slides: {title}", { title: DX.titleOf(p) }), p.id, R => slidesToBoard(out, R)); W.lastSlides = k.id; toast(IT("ai.slidesBoard", "Made a whiteboard with a frame per slide. Present it from the board's toolbar.")); return k; }
      const k = AFP.create({ title: IT("ai.slidesOf", "Slides: {title}", { title: DX.titleOf(p) }), body: out, parentId: p.id });
      AFP.update(k.id, { slides: true }); closeModal(); go("page-" + k.id); W.lastSlides = k.id;
      toast(IT("ai.slidesMade", "Made the slides page. Export it from its More menu."));
      return k;
    } catch (e) { resultModal(IT("ai.slides", "Slides (AI)"), IT("ai.err", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); return null; }
  }
  /** A slides page → one self-contained HTML deck: one slide per screen (scroll snap), print = one slide per page; no scripts. */
  function deckHTML(pid) {
    const p = DX.page(pid); if (!p) return "";
    const R = TrellisDocRender; const parts = String(p.body || "").split(/\n\s*---\s*\n/);
    const css = `html,body{margin:0;height:100%}body{background:#111;color:#f4f4f4;font:22px/1.5 system-ui,sans-serif;scroll-snap-type:y mandatory;overflow-y:scroll}section{box-sizing:border-box;min-height:100vh;scroll-snap-align:start;padding:8vh 10vw;display:flex;flex-direction:column;justify-content:center;border-bottom:1px solid #333}h1{font-size:2.1em;margin:0 0 .6em}li{margin:.3em 0}img{max-width:100%}.n{position:absolute;right:2vw;margin-top:-5vh;color:#888;font-size:14px}@media print{body{background:#fff;color:#000;overflow:visible}section{page-break-after:always;min-height:auto;height:100vh;border:0}}`;
    const body = parts.map((s, i) => `<section aria-label="${i + 1}">${R.render(s)}<span class="n">${i + 1} / ${parts.length}</span></section>`).join("");
    return `<!doctype html><html lang="${esc(document.documentElement.lang || "en")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(DX.titleOf(p))}</title><style>${css}</style></head><body>${body}</body></html>`;
  }
  ACT["dxa-deck"] = (el, e, c) => { closeModal(); lzSrc("lib/doc-render.js").then(() => { const h = deckHTML(c.v); if (h) DX.deliver(DX.safeName(DX.titleOf(DX.page(c.v))) + " (slides).html", h, "text/html"); }); }; // lib/doc-render.js loads on first use
  ACT["dxa-deck-md"] = (el, e, c) => { closeModal(); const p = DX.page(c.v); if (p) DX.deliver(DX.safeName(DX.titleOf(p)) + " (slides).md", String(p.body || ""), "text/markdown"); };
  ACT["dxa-slides"] = (el, e, c) => { closeModal(); slides(c.v); };
  ACT["dxa-slides-board"] = (el, e, c) => { closeModal(); slides(c.v, "board"); };
  ACT["dxa-mind"] = (el, e, c) => { closeModal(); openModal(`<h2>${esc(IT("ai.mind", "Mind map (AI)"))}</h2><div class="stack afp-menu"><button type="button" class="choice afp-mi" data-act="dxa-mind-go" data-v="${esc(c.v)}" data-k="mermaid"><b>${esc(IT("ai.mindMermaid", "As a Mermaid mind map"))}</b></button><button type="button" class="choice afp-mi" data-act="dxa-mind-go" data-v="${esc(c.v)}" data-k="outline"><b>${esc(IT("ai.mindOutline", "As a bulleted outline"))}</b></button><button type="button" class="choice afp-mi" data-act="dxa-mind-go" data-v="${esc(c.v)}" data-k="board"><b>${esc(IT("ai.onBoard", "On a whiteboard"))}</b></button></div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); };
  ACT["dxa-mind-go"] = el => { const st = W.mindSt; W.mindSt = null; mindmap(el.dataset.v, el.dataset.k, st); };
  AFP.moreItems.push((p, b) => b("dxa-mind", "spark", IT("ai.mind", "Mind map (AI)")) + b("dxa-slides", "spark", IT("ai.slides", "Slides (AI)")) + b("dxa-slides-board", "spark", IT("ai.slidesBoardL", "Slides on a whiteboard (AI)")) + (p.slides || /\n\s*---\s*\n/.test(p.body || "") ? b("dxa-deck", "copy", IT("ai.deck", "Export slides (HTML)")) + b("dxa-deck-md", "copy", IT("ai.deckMd", "Export slides (Markdown)")) : ""));
  const pidOf = st => { const d = st.wrap && st.wrap.closest("[data-afp-doc]"); const k = d && d.dataset.afpDoc; return k && !k.startsWith("t:") ? k : null; };
  AFE.registerSlash({ id: "dxa-mind", label: () => IT("ai.mind", "Mind map (AI)"), keywords: "ai mind map brainstorm mermaid outline", icon: "✦", run: st => { const pid = pidOf(st); if (!pid) return; W.mindSt = st; ACT["dxa-mind"](null, null, { v: pid }); } });
  AFE.registerSlash({ id: "dxa-slides", label: () => IT("ai.slides", "Slides (AI)"), keywords: "ai slides presentation deck", icon: "✦", run: st => { const pid = pidOf(st); if (pid) slides(pid); } });

  /* ---------- chat beside the page ---------- */
  const CH = {}; // pid → {msgs: [{role, content}], ctx: [{kind: "page"|"tag"|"coll", id, label}], busy}
  const chatOf = pid => (CH[pid] = CH[pid] || { msgs: [], ctx: [{ kind: "page", id: pid, label: IT("ai.thisPage", "This page") }], busy: false });
  /** The context of the chat about a page: the page and the chips the user added (pages, tasks, tags, collections), within a 24,000-character budget. */
  function context(pid) {
    const c = chatOf(pid); let out = [], left = 24000;
    const add = (h, t, mx) => { const s = `### ${h}\n${t}`.slice(0, Math.min(mx || 8000, left)); if (s.length > 20) { out.push(s); left -= s.length; } };
    c.ctx.forEach(x => {
      if (x.kind === "page") { const p = DX.page(x.id); if (p) add(IT("ai.ctxPage", "Page: {title}", { title: DX.titleOf(p) }), pageText(p)); }
      else if (x.kind === "tag") { const ts = all().filter(t => (t.tags || []).includes(x.id)).slice(0, 60); add(IT("ai.ctxTag", "Tasks tagged {tag}", { tag: x.id }), ts.map(t => `- ${t.title}${t.notes ? ": " + String(t.notes).slice(0, 200).replace(/\n/g, " ") : ""}`).join("\n")); }
      else if (x.text != null) add(x.label, x.text, x.max);
      else if (x.kind === "coll") { try { DXO.members(x.id).slice(0, 30).forEach(m => { if (m.kind === "page") add(IT("ai.ctxPage", "Page: {title}", { title: DX.titleOf(m.rec) }), pageText(m.rec)); else if (m.kind === "task") add(IT("ai.ctxTask", "Task: {title}", { title: m.rec.title }), String(m.rec.notes || "")); }); } catch (e) { /* no collections */ } }
    });
    return out.join("\n\n");
  }
  /** Send a question in the page's AI chat with its context, keep both messages and redraw. @returns {Promise<string|null>} */
  async function send(pid, q) {
    const c = chatOf(pid); q = String(q || "").trim(); if (!q || c.busy) return null;
    c.msgs.push({ role: "user", content: q }); c.busy = true; draw();
    try {
      const ctx = context(pid);
      const msgs = c.msgs.map((m, i) => (i === c.msgs.length - 1 ? { role: "user", content: `Context from the user's documents:\n\n${ctx}\n\nQuestion: ${m.content}` } : m));
      const out = await ask(msgs, { system: "You answer questions about the user's documents inside Trellis. Use the context; say when it does not contain the answer. Reply in Markdown, briefly." });
      c.msgs.push({ role: "assistant", content: out });
    } catch (e) { c.msgs.push({ role: "assistant", content: IT("ai.err", "Couldn't get an AI answer: {msg}", { msg: e.message || e }), err: true }); }
    c.busy = false; draw(); return c.msgs[c.msgs.length - 1];
  }
  /** The AI chat panel of a page: context chips with add / remove, the messages (answers rendered through TrellisSafe.aiHTML) and the question box. */
  function panelHTML(pid) {
    const c = chatOf(pid);
    const chips = c.ctx.map((x, i) => `<span class="chip dxa-chip">${esc(x.kind === "tag" ? "#" + x.label : x.label)}${i ? `<button type="button" class="dxa-x" data-act="dxa-ctx-del" data-v="${i}" aria-label="${esc(IT("ai.remove", "Remove"))}">×</button>` : ""}</span>`).join("");
    const pagesOpt = AFP.pages().filter(p => !c.ctx.some(x => x.kind === "page" && x.id === p.id)).slice(0, 200).map(p => `<option value="page:${esc(p.id)}">${esc(DX.titleOf(p))}</option>`).join("");
    const tagOpt = allTags().filter(t => !c.ctx.some(x => x.kind === "tag" && x.id === t)).map(t => `<option value="tag:${esc(t)}">#${esc(t)}</option>`).join("");
    let collOpt = ""; try { collOpt = DXO.collections().filter(k => !c.ctx.some(x => x.kind === "coll" && x.id === k.id)).map(k => `<option value="coll:${esc(k.id)}">${esc(k.title || IT("ai.coll", "Collection"))}</option>`).join(""); } catch (e) { collOpt = ""; }
    return `<div class="dxc-top"><b>${esc(IT("ai.chat", "Ask AI about this page"))}</b><button type="button" class="icon-btn" data-act="dxa-close" aria-label="${esc(IT("close", "Close"))}" style="margin-left:auto">${ic("x")}</button></div>`
      + `<div class="dxa-ctx"><span class="muted afp-small">${esc(IT("ai.context", "Context:"))}</span>${chips}<select class="ctl sm dxa-add" aria-label="${esc(IT("ai.addCtx", "Add context"))}"><option value="">${esc(IT("ai.addCtx", "Add context"))}</option>${pagesOpt ? `<optgroup label="${esc(IT("ai.pages", "Pages"))}">${pagesOpt}</optgroup>` : ""}${tagOpt ? `<optgroup label="${esc(IT("ai.tags", "Tags"))}">${tagOpt}</optgroup>` : ""}${collOpt ? `<optgroup label="${esc(IT("ai.colls", "Collections"))}">${collOpt}</optgroup>` : ""}${W.ctxMore.map(m => m.opts(pid, c)).join("")}</select></div>`
      + (ready() ? "" : unavailable())
      + `<div class="dxa-msgs">${c.msgs.map((m, i) => `<div class="dxa-m ${m.role}">${m.role === "user" ? esc(m.content) : `<div class="md-notes">${safe(m.content)}</div>${m.err ? "" : `<div class="dxa-acts"><button type="button" class="btn sm" data-act="dxa-m-ins" data-v="${i}">${esc(IT("ai.toPage", "Insert into page"))}</button><button type="button" class="btn sm" data-act="dxa-m-copy" data-v="${i}">${esc(IT("ai.copy", "Copy"))}</button></div>`}`}</div>`).join("")}${c.busy ? `<p class="muted" role="status">${esc(IT("ai.thinking", "Thinking…"))}</p>` : ""}</div>`
      + `<form class="dxa-form" data-form="dxa-ask"><textarea class="ctl" name="q" rows="2" placeholder="${esc(IT("ai.askPh", "Ask about this page… (Ctrl+Enter)"))}" aria-label="${esc(IT("ai.ask", "Question"))}"></textarea><button class="btn sm primary" ${c.busy ? "disabled" : ""}>${esc(IT("ai.send", "Ask"))}</button></form>`;
  }
  /** The chat panel element (#dxa-panel), created once. */
  function el() { let e = $1("#dxa-panel"); if (!e) { e = document.createElement("aside"); e.id = "dxa-panel"; e.className = "dxa-panel"; e.setAttribute("aria-label", IT("ai.chat", "Ask AI about this page")); document.body.appendChild(e); } return e; }
  /** Show and redraw the chat panel for the open page, or hide it. */
  function draw() {
    const pid = DX.pageIdNow(); const e = $1("#dxa-panel");
    if (!pid || S.ui.dxaOpen !== pid) { if (e) e.hidden = true; document.body.classList.remove("dxa-on"); return; }
    const box = el(); box.hidden = false; box.innerHTML = panelHTML(pid); document.body.classList.add("dxa-on");
    const m = $1(".dxa-msgs", box); if (m) m.scrollTop = m.scrollHeight;
  }
  /** Open the AI chat for a page (closing the comments panel) and focus its question box. */
  function open(pid) { S.ui.dxaOpen = pid; S.ui.dxcOpen = false; try { DXC.refresh(); } catch (e) { /* no comments panel */ } draw(); setTimeout(() => { const t = $1("#dxa-panel textarea"); if (t) t.focus(); }, 30); }
  W.chat = { open, send, context, state: pid => chatOf(pid) };
  AFTER.push(m => {
    if (S.ui.dxaOpen && S.ui.dxaOpen !== DX.pageIdNow()) { S.ui.dxaOpen = null; draw(); }
    if (!m || m.kind !== "afp-page") return; const tools = $1("#viewBody .afp-tools"); if (!tools || tools.querySelector(".dxa-btn")) return;
    tools.insertAdjacentHTML("beforeend", `<button type="button" class="btn sm dxa-btn" data-act="dxa-open">${ic("spark")}<span>${esc(IT("ai.chatBtn", "Ask AI"))}</span></button>`);
  });
  ACT["dxa-open"] = () => { const pid = DX.pageIdNow(); if (S.ui.dxaOpen === pid) { S.ui.dxaOpen = null; draw(); } else open(pid); };
  ACT["dxa-close"] = () => { S.ui.dxaOpen = null; draw(); };
  ACT["dxa-ctx-del"] = (e0, e, c) => { const ch = chatOf(DX.pageIdNow()); ch.ctx.splice(+c.v, 1); draw(); };
  ACT["dxa-m-ins"] = (e0, e, c) => { const pid = DX.pageIdNow(); const m = chatOf(pid).msgs[+c.v]; const p = DX.page(pid); if (!m || !p || p.locked) return; AFP.update(pid, { body: String(p.body || "").replace(/\s*$/, "") + "\n\n" + m.content }); toast(IT("ai.inserted", "Added to the page.")); };
  ACT["dxa-m-copy"] = (e0, e, c) => { const m = chatOf(DX.pageIdNow()).msgs[+c.v]; if (m) DX.copy(m.content, IT("ai.copied", "Copied")); };
  ACT["form:dxa-ask"] = f => { const q = f.q.value; f.q.value = ""; send(DX.pageIdNow(), q); };
  document.addEventListener("click", e => { const t = e.target.closest && e.target.closest("#dxa-panel [data-act]"); if (!t || !ACT[t.dataset.act]) return; e.preventDefault(); e.stopPropagation(); ACT[t.dataset.act](t, e, { v: t.dataset.v }); }, true);
  document.addEventListener("submit", e => { const f = e.target.closest && e.target.closest("#dxa-panel form[data-form]"); if (!f) return; e.preventDefault(); e.stopPropagation(); ACT["form:" + f.dataset.form](f, e); }, true);
  document.addEventListener("change", e => { const s = e.target.closest && e.target.closest("#dxa-panel .dxa-add"); if (!s || !s.value) return; const [k, ...rest] = s.value.split(":"); const id = rest.join(":"); const ch = chatOf(DX.pageIdNow()); if (k === "x") { const pid = DX.pageIdNow(), m = W.ctxMore.find(m => id.startsWith(m.id + ":")); s.value = ""; if (m) m.pick(id.slice(m.id.length + 1), x => { chatOf(pid).ctx.push(x); draw(); }, pid); return; } const label = k === "page" ? DX.titleOf(DX.page(id)) : k === "tag" ? id : (() => { try { return (DXO.collections().find(x => x.id === id) || {}).title || id; } catch (x) { return id; } })(); ch.ctx.push({ kind: k === "coll" ? "coll" : k, id, label }); draw(); }, true);
  document.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest("#dxa-panel form")) { e.preventDefault(); e.target.closest("form").requestSubmit(); } }, true);

  addStyle(`
  .dxa-panel{position:fixed;right:0;top:0;bottom:0;width:360px;max-width:100vw;background:var(--surface);border-left:1px solid var(--line);box-shadow:var(--shadow);z-index:61;overflow:hidden;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
  .dxa-panel[hidden]{display:none}@media (min-width:1100px){body.dxa-on #view{margin-right:360px}}
  .dxa-ctx{display:flex;flex-wrap:wrap;gap:4px;align-items:center}.dxa-chip{display:inline-flex;align-items:center;gap:4px}.dxa-x{padding:0 2px;color:var(--muted)}.dxa-add{width:auto;max-width:100%}
  .dxa-msgs{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:8px;min-height:0}
  .dxa-m{border-radius:10px;padding:8px 10px;overflow-wrap:anywhere}.dxa-m.user{background:var(--accent-soft);align-self:flex-end;max-width:90%}.dxa-m.assistant{background:var(--bg);border:1px solid var(--line)}
  .dxa-acts{display:flex;gap:4px;margin-top:6px;flex-wrap:wrap}.dxa-form{display:flex;gap:6px;align-items:flex-end}.dxa-form textarea{flex:1;min-width:0}
  .dxa-out{max-height:55vh;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px 10px}
  @media (max-width:640px){.dxa-panel{top:auto;height:70vh;width:100vw;border-left:0;border-top:1px solid var(--line)}}
  `);
  return Object.assign(W, { describeImage, codeAction, mindmap, slides, deckHTML, toMindmap, ask, ready });
})();
const DXA = DocsAI;
