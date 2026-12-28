/* Fixture for app/test/html-tag.test.js (HT-14): js/ai/ai-canvas.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals), run side by side with the current file to require the same markup. Never
 * loaded by the app. The original header follows. */
/* AI on the whiteboard and on pictures: brainstorm, notes to tasks, make it real, touch-up and filters; loaded after js/ai/ai-build.js (prefix aib;
 * CONTRACT.md "AI builder"; FULL-AFFINE 126, 124). Clean room from the audit rows' wording.
 *  - Board menu "Brainstorm onto the board (AI)": a topic (and the selected elements' text, if any) → a mind map or a grid of
 *    sticky notes, added as one board change (the board's own Undo removes it).
 *  - "Turn into tasks (AI)": the selected elements' text → tasks in the review list (js/ai/ai-build.js), created only on Apply.
 *  - "Make it real (AI)": the selection (element kinds, positions, text) → a self-contained HTML mock-up. It is cleaned
 *    (no scripts, frames, forms, links or outside addresses; a Content-Security-Policy that blocks every outside load) and
 *    previewed in a sandboxed frame without scripts; Download or Add as a note (an html code block on the board).
 *  - Image block menu "Touch up and filters (AI)": brightness, contrast, saturation, warmth, sharpen and a style (black and
 *    white, sepia, vintage, pixel art, pencil sketch, posterise) worked out on this device in a canvas; "Suggest (AI)" sends a
 *    small copy of the picture to a model that can see pictures and sets the controls from its JSON answer. No picture is
 *    generated: the model only picks settings. Replace writes the new picture into the page (Undo in the toast).
 * Tests: test/ai-build.smoke.js (AIB-xx). */
"use strict";
(() => {
  const W = window, B = W.AIB, L = LXP("aib.");
  const R = Edgeless._, M = R.M;
  const textOf = e => String(e.type === "note" ? (e.doc ? (AFP.get(e.doc) || {}).body : e.md) || "" : e.text || e.title || "").trim();
  const sel = () => { const s = R.st; return s ? [...s.sel].map(id => s.els.get(id)).filter(Boolean) : []; };
  /** Where new whiteboard elements go: right of the selection's boxes, else the view's centre. → {x, y} */
  const besideSel = () => { const bs = sel().map(e => R.box(e.id)).filter(Boolean); if (!bs.length) { const c = R.viewCentre(); return { x: Math.round(c.x), y: Math.round(c.y) }; } return { x: Math.round(Math.max(...bs.map(b => b.x + b.w)) + 60), y: Math.round(Math.min(...bs.map(b => b.y))) }; };
  const fail = e => toast(B.errMsg(e));
  /** Ask the model through AFA.ask (after the AI gate) and strip a fenced code block around the answer; the prompt is kept for tests. → Promise<string> */
  async function ask(prompt, o) { B.gate(); B.test.prompts.push(prompt); return String(await W.AFA.ask(prompt, o || {})).replace(/^\s*```(?:\w+)?\n([\s\S]*?)\n```\s*$/, "$1").trim(); }
  const onBoard = pid => R.st && R.st.pid === pid;

  /* ---------- brainstorm ---------- */
  function wb() {
    if (R.ro()) return; const pre = sel().map(textOf).filter(Boolean).join("; ").slice(0, 200);
    openModal(`<h2>${esc(L("wbBrain", "Brainstorm onto the board (AI)"))}</h2><form class="stack" data-form="aib-wb"><input class="ctl" name="q" required maxlength="300" value="${esc(pre)}" aria-label="${esc(L("wbPh", "Topic or question"))}" placeholder="${esc(L("wbPh", "Topic or question"))}">
      <div class="hstack" role="radiogroup"><label class="switch"><input type="radio" name="k" value="mind" checked><span>${esc(LX("edg.t.mindmap", "Mind map"))}</span></label><label class="switch"><input type="radio" name="k" value="stk"><span>${esc(LX("edg.t.sticky", "Sticky note"))}</span></label></div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${ic("spark")}${esc(LX("afa.generate", "Generate"))}</button></div></form>`);
  }
  ACT["form:aib-wb"] = async f => {
    const q = f.q.value.trim(), kind = (f.querySelector("input[name=k]:checked") || {}).value || "mind", pid = R.st && R.st.pid; if (!q || !pid) return;
    const ctx = sel().map(textOf).filter(Boolean).join("\n").slice(0, 4000); closeModal(); toast(LX("afa.thinking", "Thinking…"));
    let out; try { out = await ask(`Brainstorm ideas about: ${q}. Reply with only a nested Markdown bulleted outline: the first line is the central topic, then 4 to 7 main ideas, each with up to 3 short sub-ideas (a few words each), in the topic's language.${ctx ? `\n\nBuild on these whiteboard notes:\n${ctx}` : ""}`); } catch (e) { fail(e); return; }
    if (!onBoard(pid) || R.ro()) return;
    const t = M.fromOutline(out); if (!t.length) { toast(LX("afa.errAny", "Couldn't get an AI answer this time. Try again.")); return; }
    const tree = t.length === 1 ? t[0] : { text: q, children: t }; B.test.lastBrain = tree;
    if (kind === "mind") { R.mindCreate(R.viewCentre(), tree); if (R.fitAll) R.fitAll(); return; }
    const c = R.viewCentre(), ideas = (tree.children || []).slice(0, 12), cols = Math.min(4, ideas.length) || 1, FILL = ["yellow", "green", "blue", "pink", "orange", "purple"];
    const els = ideas.map((k, i) => ({ id: R.newId(), type: "sticky", x: Math.round(c.x - cols * 115 + (i % cols) * 230), y: Math.round(c.y - 80 + Math.floor(i / cols) * 180), w: 210, h: 160, text: [k.text].concat((k.children || []).map(x => "• " + x.text)).join("\n").slice(0, 2000), style: { fill: FILL[i % FILL.length] }, z: R.nextZ() }));
    if (els.length) { R.add(els, { label: "AI brainstorm" }); if (R.fitAll) R.fitAll(); }
  };

  /* ---------- selection → tasks ---------- */
  async function wbTasks() {
    const text = sel().map(textOf).filter(Boolean).join("\n\n").slice(0, 8000); if (!text) return;
    let r; try { r = await B.askJSON(`Turn these whiteboard notes into concrete tasks. Each title starts with a verb, is under 90 characters and is in the notes' language; add a due date only when the notes give one (YYYY-MM-DD; today is ${today()}). Reply with only JSON: {"changes": [{"do": "create_task", "title": string, "due": string|null, "notes": string|null}]}.\n\nNotes:\n"""\n${text}\n"""`); } catch (e) { fail(e); return; }
    const { ops, skipped } = B.norm(r && (r.changes || r), { only: ["task.create"] });
    B.review(ops, L("wbTasks", "Turn into tasks (AI)"), skipped);
  }

  /* ---------- make it real ---------- */
  const OUT = /^(#|data:image\/(png|jpe?g|gif|webp);)/i;
  // escapes decoded first (u\72l(, image\-set(; security review v80), then image-set() and friends go like in CSS snippets
  const cssClean = s => String(s || "").replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?/g, (m, h) => { const c = String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff) || 0xfffd); return /["'\\{}\n\r\f]/.test(c) ? m : c; }).replace(/\\([^0-9a-fA-F\n\r\f"'\\])/g, "$1").replace(/(-webkit-)?image-set\(|\bimage\(|cross-fade\(|element\(|-moz-binding|behavior\s*:/gi, "x-blocked(").replace(/@import[^;]*;?/gi, "").replace(/url\((?!data:image\/(?:png|jpe?g|gif|webp);)[^)]*\)/gi, "none").replace(/expression\s*\(/gi, "(");
  /** A model's HTML → a document with no script, frame, form, outside address or event handler, and a CSP that blocks every load. */
  function cleanHTML(raw) {
    const d = new DOMParser().parseFromString(String(raw || "").replace(/^\s*```(?:html)?\s*\n?|\n?```\s*$/g, ""), "text/html");
    d.querySelectorAll("script,iframe,frame,frameset,object,embed,applet,link,meta,base,form,noscript,template,portal,svg script").forEach(n => n.remove());
    d.querySelectorAll("*").forEach(n => [...n.attributes].forEach(a => { const nm = a.name.toLowerCase(), v = a.value.trim(); if (/^on/.test(nm) || nm === "srcdoc" || nm === "srcset" || nm === "formaction" || /^\s*(javascript|vbscript|data:(?!image\/))/i.test(v) || (/^(src|href|action|poster|background|xlink:href|cite|longdesc|ping|data)$/.test(nm) && !OUT.test(v))) n.removeAttribute(a.name); else if (nm === "style") n.setAttribute("style", cssClean(v)); }));
    d.querySelectorAll("style").forEach(n => { n.textContent = cssClean(n.textContent); });
    const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'">`;
    return `<!doctype html><html><head>${csp}<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${d.head.innerHTML}</head><body>${d.body.innerHTML}</body></html>`;
  }
  let real = null;
  /** Make it real: describe the selected whiteboard elements to the model and add the HTML mock-up it returns as an embed beside them. */
  async function wbReal() {
    const els = sel(); if (!els.length) return; const bs = els.map(e => R.box(e.id)).filter(Boolean); const x0 = Math.min(...bs.map(b => b.x)), y0 = Math.min(...bs.map(b => b.y));
    const desc = els.slice(0, 80).map(e => { const b = R.box(e.id) || { x: 0, y: 0, w: 0, h: 0 }; return `- ${e.type}${e.shape ? " " + e.shape : ""} at ${Math.round(b.x - x0)},${Math.round(b.y - y0)} size ${Math.round(b.w)}×${Math.round(b.h)}${textOf(e) ? ": " + textOf(e).replace(/\s+/g, " ").slice(0, 300) : ""}`; }).join("\n");
    toast(LX("afa.thinking", "Thinking…")); let out;
    try { out = await ask(`Turn this whiteboard sketch into one self-contained HTML page: a working mock-up of what it shows, laid out as sketched. Inline CSS only: no scripts, no external files, images, fonts or links. Reply with only the HTML document.\n\nElements (kind, position and size in px, text):\n${desc}`, { system: "Reply with only the requested HTML document, no prose and no code fences." }); } catch (e) { fail(e); return; }
    const html = cleanHTML(out); real = { html, pid: R.st && R.st.pid, at: besideSel() }; B.test.real = html;
    openModal(`<h2>${esc(L("wbReal", "Make it real (AI)"))}</h2><p class="sub">${esc(L("realSub", "Preview: scripts and outside content are blocked."))}</p><iframe class="aib-real" sandbox="" referrerpolicy="no-referrer" title="${esc(LX("ux.notesPreview", "Preview"))}"></iframe>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("afa.close", "Close"))}</button><button type="button" class="btn" data-act="aib-real-dl">${esc(LX("vx.download", "Download"))}</button><button type="button" class="btn primary" data-act="aib-real-note">${esc(L("asNote", "Add as a note"))}</button></div>`);
    const fr = document.querySelector("#modalWrap .aib-real"); if (fr) fr.srcdoc = html;
  }
  /* the DOM safety net (js/security/sanitizer.js) removes every iframe it is not told about: this one has no src, an empty
     sandbox (no scripts, no same origin) and exactly the cleaned document as srcdoc */
  try { W11X.frameOk.push(el => !!real && el.matches("#modalWrap iframe.aib-real") && el.getAttribute("sandbox") === "" && !el.hasAttribute("src") && (!el.hasAttribute("srcdoc") || el.getAttribute("srcdoc") === real.html)); } catch (e) { /* no safety net */ }
  ACT["aib-real-dl"] = () => { if (real) DX.deliver("mock-up.html", real.html, "text/html"); };
  ACT["aib-real-note"] = () => { if (!real || !onBoard(real.pid) || R.ro()) return; closeModal(); R.add([{ id: R.newId(), type: "note", x: real.at.x, y: real.at.y, w: 520, h: 360, md: "```html\n" + real.html.slice(0, 19000) + "\n```" }], { label: "AI mock-up" }); };

  /* ---------- pictures: touch-up and filters ---------- */
  const DEF = { b: 100, c: 100, s: 100, w: 0, sh: 0, style: "none" };
  const STYLES = [["none", "ux.bgNone", "None"], ["bw", "aib.sBw", "Black and white"], ["sepia", "aib.sSep", "Sepia"], ["vintage", "aib.sVin", "Vintage"], ["pixel", "aib.sPix", "Pixel art"], ["sketch", "aib.sSk", "Pencil sketch"], ["poster", "aib.sPo", "Posterise"]];
  const SL = [["b", "fB", "Brightness", 50, 150], ["c", "fC", "Contrast", 50, 150], ["s", "fS", "Saturation", 0, 200], ["w", "fW", "Warmth", -50, 50], ["sh", "fSh", "Sharpen", 0, 100]];
  const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v);
  /** The picture (a canvas or image) with settings o, as a new canvas at most max px on its long side. Pure pixel work, no ctx.filter. */
  function filtered(img, o, max) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w0, h0, 1));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k)); const x = c.getContext("2d");
    if (o.style === "pixel") { const n = Math.max(3, Math.round(Math.max(c.width, c.height) / 64)); const t = document.createElement("canvas"); t.width = Math.ceil(c.width / n); t.height = Math.ceil(c.height / n); t.getContext("2d").drawImage(img, 0, 0, t.width, t.height); x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, c.width, c.height); }
    else x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, Bk = o.b / 100, C = o.c / 100, Sa = o.s / 100, wm = o.w * 0.6;
    for (let i = 0; i < p.length; i += 4) {
      let r = ((p[i] * Bk) - 128) * C + 128, g = ((p[i + 1] * Bk) - 128) * C + 128, b = ((p[i + 2] * Bk) - 128) * C + 128;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = l + (r - l) * Sa; g = l + (g - l) * Sa; b = l + (b - l) * Sa;
      if (o.style === "bw" || o.style === "sketch") { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = g = b = y; }
      else if (o.style === "sepia" || o.style === "vintage") { const a = o.style === "sepia" ? 0.9 : 0.5; const sr = 0.393 * r + 0.769 * g + 0.189 * b, sg = 0.349 * r + 0.686 * g + 0.168 * b, sb = 0.272 * r + 0.534 * g + 0.131 * b; r += (sr - r) * a; g += (sg - g) * a; b += (sb - b) * a; if (o.style === "vintage") { r = r * 0.9 + 20; g = g * 0.9 + 12; b = b * 0.85 + 10; } }
      r += wm; b -= wm;
      if (o.style === "poster") { r = Math.round(r / 64) * 64; g = Math.round(g / 64) * 64; b = Math.round(b / 64) * 64; }
      p[i] = clamp(r); p[i + 1] = clamp(g); p[i + 2] = clamp(b);
    }
    const W2 = c.width, H2 = c.height;
    if (o.style === "sketch" || o.sh > 0) {
      const src = new Uint8ClampedArray(p), at = (xx, yy) => ((Math.min(H2 - 1, Math.max(0, yy)) * W2 + Math.min(W2 - 1, Math.max(0, xx))) * 4);
      for (let yy = 0; yy < H2; yy++) for (let xx = 0; xx < W2; xx++) {
        const i = (yy * W2 + xx) * 4;
        if (o.style === "sketch") { const v = (dx, dy) => src[at(xx + dx, yy + dy)]; const gx = -v(-1, -1) - 2 * v(-1, 0) - v(-1, 1) + v(1, -1) + 2 * v(1, 0) + v(1, 1), gy = -v(-1, -1) - 2 * v(0, -1) - v(1, -1) + v(-1, 1) + 2 * v(0, 1) + v(1, 1); const e = clamp(255 - Math.sqrt(gx * gx + gy * gy)); p[i] = p[i + 1] = p[i + 2] = e; }
        else { const a = o.sh / 100; for (let ch = 0; ch < 3; ch++) p[i + ch] = clamp(src[i + ch] * (1 + 4 * a) - a * (src[at(xx - 1, yy) + ch] + src[at(xx + 1, yy) + ch] + src[at(xx, yy - 1) + ch] + src[at(xx, yy + 1) + ch])); }
      }
    }
    x.putImageData(d, 0, 0); return c;
  }
  const TU = { img: null, o: null, src: "", pid: null, st: null, blk: null, t: 0 };
  /** Load an image source into an Image element. → Promise<HTMLImageElement> (rejects with the generic AI error) */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(LX("afa.errAny", "Couldn't get an AI answer this time. Try again."))); i.src = src; });
  const pidOf = st => { const d = st && st.wrap && st.wrap.closest("[data-afp-doc]"); const k = d && d.dataset.afpDoc; return k && !k.startsWith("t:") ? k : null; };
  /** The Touch up and filters dialog: preview, one slider per filter, the AI instruction box and Save. */
  function tuHTML(why) {
    const o = TU.o;
    return `<h2>${esc(L("img", "Touch up and filters (AI)"))}</h2><img class="aib-tu-img" alt="${esc(LX("ux.notesPreview", "Preview"))}" src="">
      <div class="aib-tu">${SL.map(([k, l, f, a, b]) => `<label>${esc(L(l, f))}<input type="range" min="${a}" max="${b}" value="${o[k]}" data-aib-tu="${k}"></label>`).join("")}
      <label>${esc(LX("ix.lit.style", "Style"))}<select class="ctl" data-aib-tu="style">${STYLES.map(([v, k, f]) => `<option value="${v}" ${o.style === v ? "selected" : ""}>${esc(LX(k, f))}</option>`).join("")}</select></label></div>
      <p class="muted aib-tu-why" role="status">${esc(why || "")}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="aib-tu-ai">${ic("spark")}${esc(L("imgSug", "Suggest (AI)"))}</button><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="aib-tu-ok">${esc(L("imgRep", "Replace the picture"))}</button></div>`;
  }
  const preview = () => { const el = document.querySelector("#modalWrap .aib-tu-img"); if (el && TU.img) el.src = filtered(TU.img, TU.o, 640).toDataURL("image/png"); };
  /** Draw (or redraw in place) the Touch up dialog and its preview. */
  function drawTU(why) { const mw = document.querySelector("#modalWrap .modal"); if (mw && mw.querySelector(".aib-tu")) mw.innerHTML = tuHTML(why); else openModal(tuHTML(why)); preview(); }
  /** Start Touch up on a picture block of a page (pictures stored in the page only): loads it and opens the dialog. */
  async function touchUp(st, blk) {
    const img = blk.querySelector("img"); const src = (img && img.getAttribute("src")) || "";
    if (!/^(data:image\/|blob:)/.test(src)) { toast(L("imgOnly", "Only pictures stored in the page can be edited.")); return; }
    try { TU.img = await loadImg(src); } catch (e) { fail(e); return; }
    Object.assign(TU, { o: Object.assign({}, DEF), src, pid: pidOf(st), st, blk }); drawTU("");
  }
  document.addEventListener("input", e => { const k = e.target && e.target.dataset && e.target.dataset.aibTu; if (!k || !TU.o) return; TU.o[k] = k === "style" ? e.target.value : +e.target.value; clearTimeout(TU.t); TU.t = setTimeout(preview, 120); });
  document.addEventListener("change", e => { const k = e.target && e.target.dataset && e.target.dataset.aibTu; if (k === "style" && TU.o) { TU.o.style = e.target.value; preview(); } });
  ACT["aib-tu-ai"] = async el => {
    const why = document.querySelector("#modalWrap .aib-tu-why"); const a = W.AFA; if (!TU.img) return;
    try { B.gate(); } catch (e) { if (why) why.textContent = B.errMsg(e); return; }
    const st0 = a.status(), c = a.cfg ? a.cfg() : {};
    if (st0.kind === "app" || (st0.kind === "web" && c.provider === "gemini")) { if (why) why.textContent = LX("dx.ai.noVision", "This AI connection can't look at pictures. Use Claude in claude.ai, or an Anthropic or OpenAI-compatible endpoint in Settings → AI."); return; }
    el.disabled = true; if (why) why.textContent = LX("afa.thinking", "Thinking…");
    const url = filtered(TU.img, DEF, 768).toDataURL("image/jpeg", 0.85), b64 = url.split(",")[1];
    const qs = `Suggest a photo touch-up for this picture. Reply with only JSON: {"brightness": 50 to 150, "contrast": 50 to 150, "saturation": 0 to 200, "warmth": -50 to 50, "sharpen": 0 to 100, "style": "none"|"bw"|"sepia"|"vintage"|"pixel"|"sketch"|"poster", "why": one short sentence in the language "${document.documentElement.lang || "en"}"}. 100 (or 0 for warmth and sharpen) leaves a setting unchanged; pick a style only when it clearly suits the picture.`;
    const blk = st0.kind === "web" && c.provider === "openai" ? [{ type: "text", text: qs }, { type: "image_url", image_url: { url } }] : [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64 } }, { type: "text", text: qs }];
    try {
      B.test.prompts.push(qs);
      const out = String(await a.ask([{ role: "user", content: "I will send a picture." }, { role: "assistant", content: "Send it." }, { role: "user", content: blk }], { system: "Reply with only valid JSON, no prose and no code fences." }));
      const m = /\{[\s\S]*\}/.exec(out); const j = m ? SafeJSON.or(m[0], {}, { maxBytes: 4194304, maxDepth: 64 }) || {} : {}; const n = (v, lo, hi, d) => (typeof v === "number" && isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : d);
      TU.o = { b: n(j.brightness, 50, 150, 100), c: n(j.contrast, 50, 150, 100), s: n(j.saturation, 0, 200, 100), w: n(j.warmth, -50, 50, 0), sh: n(j.sharpen, 0, 100, 0), style: STYLES.some(x => x[0] === j.style) ? j.style : "none" };
      drawTU(B.line(j.why, 300));
    } catch (e) { if (why) why.textContent = B.errMsg(e); el.disabled = false; }
  };
  ACT["aib-tu-ok"] = () => {
    if (!TU.img) return; const png = /^data:image\/png/.test(TU.src); const out = filtered(TU.img, TU.o, 1600).toDataURL(png ? "image/png" : "image/jpeg", 0.9); closeModal();
    const p = TU.pid && AFP.get(TU.pid); B.test.touched = out;
    if (p && !p.locked && String(p.body || "").includes(TU.src)) {
      const before = p.body, after = before.split(TU.src).join(out); AFP.update(p.id, { body: after }); const id = p.id;
      toast(L("imgDone", "Picture replaced"), () => { const x = AFP.get(id); if (x && x.body === after) AFP.update(id, { body: before }); });
    } else if (TU.blk && TU.blk.isConnected) { const t = document.createElement("template"); t.innerHTML = AFE.mdToHtml(`![](${out})`); TU.blk.after(...t.content.childNodes); AFE.commit(TU.st); }
    TU.img = null;
  };

  addStyle(`
.aib-real{width:100%;height:55vh;border:1px solid var(--line);border-radius:8px;background:#fff}
.aib-tu-img{display:block;max-width:100%;max-height:40vh;margin:0 auto 8px;border-radius:6px;border:1px solid var(--line)}
.aib-tu{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px 12px}.aib-tu label{display:flex;flex-direction:column;font-size:12px;gap:2px}
.aib-tu-why{font-size:13px;min-height:1em;margin:6px 0}
`);
  Object.assign(B, { wb, "wb-tasks": wbTasks, "wb-real": wbReal, touchUp, cleanHTML, filtered });
})();
