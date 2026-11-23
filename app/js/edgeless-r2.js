/* Edgeless whiteboards, round-2 additions (prefix edg; FULL-AFFINE 65, 59, 64, 126, 171) — js/edgeless-r2.js.
 * Clean-room from the auditor's specs (AFFiNE behaviour only). CONTRACT.md "Edgeless whiteboards".
 *   - Frame pictures in pages: the block [[frame:<pageId>~<frameId>]] (slash "Frame picture") draws that frame of a board as
 *     a live, read-only picture (R.svgOf: the export renderer, sanitised by R.svgSafe, shown as an <img>), captioned with
 *     the frame's title; it redraws when the board changes; a click opens the board focused on the frame.
 *   - Notes: "Split note" (a note's own Markdown, at a block boundary) and a page order (note.po) shown as numbers with
 *     the "Page order" switch; "Move earlier / later in page order"; "Add the notes to the page in this order".
 *   - Web embeds on the canvas: an embed element with {url} (the docs wave's allow-list, js/notes/docs-embeds.js providerOf):
 *     a card that loads the provider's player only after a click, in the same sandboxed iframe.
 *   - AI on the canvas (selection menu): summarise the selected text into a sticky, expand a mind-map node into children,
 *     turn stickies into a list.
 *   - Quick connect: four arrows around one selected shape, sticky or note: a click adds a copy of it on that side joined
 *     by a connector; dragging an arrow draws a connector to the element released on. */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);
  const sel = () => { const s = st(); return s ? [...s.sel].map(id => s.els.get(id)).filter(Boolean) : []; };

  /* ---------- frame pictures in pages ---------- */
  const FRAME_RE = /^\s*\[\[frame:([A-Za-z0-9_-]{1,80})~([A-Za-z0-9_-]{1,40})\]\]\s*$/;
  AFE.registerBlock({ id: "edg-frame", line: FRAME_RE, render: (md, mode, m) => { m = m || FRAME_RE.exec(md) || []; return `<figure class="edg-fref" data-pid="${E(m[1] || "")}" data-fid="${E(m[2] || "")}"></figure>`; } });
  function frameOf(pid, fid) { const p = AFP.get(pid); const f = p && Array.isArray(p.edgeless) ? p.edgeless.find(e => e && e.id === fid && e.type === "frame") : null; return p && !p.deletedAt && f ? { p, f } : null; }
  function fillFrames(root) {
    (root || document).querySelectorAll(".edg-fref").forEach(el => {
      const x = frameOf(el.dataset.pid, el.dataset.fid); const ver = x ? String(x.p.updatedAt || 0) + ":" + (x.p.edgeless || []).length : "gone";
      if (el.dataset.ver === ver) return; el.dataset.ver = ver; el.contentEditable = "false";
      if (!x) { el.innerHTML = `<figcaption class="muted">${E(IT("frameGone", "This frame is no longer on its board."))}</figcaption>`; return; }
      const o = R.svgOf(x.p.id, { box: { x: x.f.x, y: x.f.y, w: x.f.w, h: x.f.h }, pad: 0 });
      if (el._edgUrl) URL.revokeObjectURL(el._edgUrl); // an <img> of a blob: SVG never runs anything inside it
      const src = o ? (el._edgUrl = URL.createObjectURL(new Blob([o.svg], { type: "image/svg+xml" }))) : "";
      const title = x.f.title || IT("t.frame", "Frame");
      el.innerHTML = `<button type="button" class="edg-fref-b" data-act="nav" data-route="page-${E(x.p.id)}~${E(x.f.id)}" title="${E(IT("openFrame", "Open the board at this frame"))}">${src ? `<img alt="${E(title)}" src="${E(src)}">` : ""}</button><figcaption>${ic("edgBoard", "i mini")} ${E(AFP.titleOf(x.p))} › ${E(title)}</figcaption>`;
    });
  }
  R.fillFrames = fillFrames;
  AFTER.push(() => setTimeout(() => fillFrames(), 0));
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "pages" && o.rec && Array.isArray(o.rec.edgeless))) setTimeout(() => fillFrames(), 40); });
  if (AFE.registerSlash) AFE.registerSlash({ id: "edg-frame-pic", label: () => IT("slashFramePic", "Frame picture"), keywords: "edgeless frame picture surface live image", icon: "▣", run: est => {
    const ts = []; AFP.pages().forEach(p => { if (!Array.isArray(p.edgeless)) return; M.frames(M.usable(p.edgeless)).forEach((f, i) => ts.push({ p, f, label: AFP.titleOf(p) + " › " + (f.title || IT("frameN", "Frame {n}", { n: i + 1 })) })); });
    R.framePickSt = est; R.framePicks = ts.slice(0, 200);
    openModal(`<h2>${E(IT("slashFramePic", "Frame picture"))}</h2><p class="sub">${E(IT("framePicSub", "A live picture of a board's frame, updated when the board changes."))}</p><div class="stack">${R.framePicks.length ? R.framePicks.map((t, i) => `<button type="button" class="choice" data-act="edg-fpic" data-v="${i}"><b>${E(t.label)}</b></button>`).join("") : `<p class="muted">${E(IT("noBoardFrames", "No whiteboard has frames yet."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button></div>`);
  } });
  ACT["edg-fpic"] = el => { const t = (R.framePicks || [])[+el.dataset.v]; const est = R.framePickSt; closeModal(); if (!t || !est) return; AFE.insertHTML(est, AFE.mdToHtml(`[[frame:${t.p.id}~${t.f.id}]]`)); setTimeout(() => fillFrames(), 30); };

  // Share and publish a whiteboard (js/notes/docs-publish.js, mode Edgeless: the board as a sanitised picture)
  R.hooks.topbar.push(() => (st() ? R.btn("dxp-open", "link", LX("dx.pub.menu", "Share and publish…"), { v: "board:" + st().pid, text: LX("dx.pub.share", "Share") }) : ""));

  // "Slides on a whiteboard (AI)" (js/notes/docs-ai.js): registered here, after "Link to whiteboard frame", so /whiteboard still picks the link first
  if (AFE.registerSlash) AFE.registerSlash({ id: "dxa-slides-board", label: () => LX("dx.ai.slidesBoardL", "Slides on a whiteboard (AI)"), keywords: "ai slides presentation deck whiteboard edgeless frames", icon: "✦", run: est => { const d = est.wrap && est.wrap.closest("[data-afp-doc]"); const k = d && d.dataset.afpDoc; if (k && !k.startsWith("t:")) DocsAI.slides(k, "board"); } });

  /* ---------- notes: split and page order ---------- */
  const blocksOf = md => String(md || "").split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  R.hooks.menu.push(s => {
    if (R.ro() || s.length !== 1 || s[0].type !== "note") return [];
    const out = [[IT("splitNote", "Split note…"), "edg-split"]];
    out.push([IT("orderUp", "Earlier in page order"), "edg-po-up"], [IT("orderDown", "Later in page order"), "edg-po-down"]);
    return out;
  });
  ACT["edg-split"] = () => {
    R.closeMenus(); const e = sel()[0]; if (!e || e.type !== "note") return;
    if (e.doc) { toast(IT("splitDoc", "This note shows a page. Split its page in Page mode, or add a note of its own.")); return; }
    const bs = blocksOf(e.md); if (bs.length < 2) { toast(IT("splitOne", "This note has one block; there is nothing to split.")); return; }
    openModal(`<h2>${E(IT("splitNote", "Split note…"))}</h2><p class="sub">${E(IT("splitSub", "The new note starts with the block you pick."))}</p><div class="stack">${bs.slice(1).map((b, i) => `<button type="button" class="choice" data-act="edg-split-at" data-v="${i + 1}"><b>${E(b.replace(/\s+/g, " ").slice(0, 90))}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button></div>`);
  };
  ACT["edg-split-at"] = el => {
    closeModal(); const s = st(); const e = sel()[0]; if (!s || !e || e.type !== "note") return;
    const bs = blocksOf(e.md); const k = Math.max(1, Math.min(bs.length - 1, +el.dataset.v));
    const g = R.box(e.id) || { x: e.x, y: e.y, w: e.w, h: e.h };
    e.md = bs.slice(0, k).join("\n\n");
    const n = { id: R.newId(), type: "note", x: e.x, y: Math.round(g.y + g.h + 40), w: e.w, h: Math.max(80, Math.round((e.h || 160) / 2)), md: bs.slice(k).join("\n\n"), z: R.nextZ() };
    if (e.style) n.style = R.clone(e.style); if (e.po) n.po = Math.min(9999, e.po + 1);
    s.els.set(n.id, n); s.sel = new Set([n.id]); R.commit("split note"); R.onSelect(); R.draw();
  };
  /** Notes in page order: numbered first (po), then the rest top to bottom. */
  const ordered = () => { const s = st(); const ns = s ? [...s.els.values()].filter(e => e.type === "note") : []; return ns.sort((a, b) => (a.po || 1e5) - (b.po || 1e5) || (a.y - b.y) || (a.x - b.x)); };
  function renumber(list) { list.forEach((n, i) => { n.po = i + 1; }); }
  function moveOrder(d) { R.closeMenus(); const e = sel()[0]; if (!e) return; const list = ordered(); const i = list.indexOf(e), j = i + d; if (i < 0 || j < 0 || j >= list.length) return; list.splice(i, 1); list.splice(j, 0, e); renumber(list); R.commit("page order"); R.draw(); }
  ACT["edg-po-up"] = () => moveOrder(-1); ACT["edg-po-down"] = () => moveOrder(1);
  R.showOrder = () => R.lsGet("edg-po-show", false) === true;
  ACT["edg-po-tg"] = () => { R.lsSet("edg-po-show", !R.showOrder()); R.renderChrome(); R.draw(); };
  ACT["edg-po-page"] = () => {
    R.closeMenus(); const s = st(); if (!s || R.ro()) return; const own = ordered().filter(n => !n.doc && String(n.md || "").trim());
    if (!own.length) { toast(IT("poNone", "No note of its own to add.")); return; }
    const p = AFP.get(s.pid); AFP.update(s.pid, { body: String(p.body || "").replace(/\s*$/, "") + "\n\n" + own.map(n => n.md.trim()).join("\n\n") });
    toast(IT("poAdded", "Added {n} notes to the page, in page order.", { n: own.length }));
  };
  R.hooks.topbar.push(() => R.btn("edg-po-tg", null, IT("pageOrder", "Page order"), { text: IT("pageOrder", "Page order"), on: R.showOrder(), pressed: R.showOrder() }));
  R.hooks.menu.push(s => (R.ro() || s.length ? [] : [[IT("poToPage", "Add the notes to the page in page order"), "edg-po-page"]]));
  R.hooks.drawUI.push(() => {
    if (!R.showOrder()) return ""; const list = ordered(); if (!list.length) return "";
    return list.map((n, i) => { const g = R.box(n.id); if (!g) return ""; const c = R.toScreen(g.x, g.y); return `<g class="edg-po"><circle cx="${R.f2(c.x)}" cy="${R.f2(c.y)}" r="11"/><text x="${R.f2(c.x)}" y="${R.f2(c.y + 4)}" text-anchor="middle">${i + 1}</text></g>`; }).join("");
  });

  /* ---------- web embeds on the canvas ---------- */
  const prov = u => { try { return DocsEmbeds.providerOf(u); } catch (e) { return null; } }; // the docs wave's allow-list
  const embType = R.types.embed; const baseHtml = embType.html, baseRender = embType.render;
  embType.html = function (e, g) {
    if (!e.url) return baseHtml.apply(this, arguments);
    const pv = prov(e.url);
    if (!pv || !pv.src) return `<div class="edg-card"><div class="edg-card-h"><b>${E(e.url)}</b></div><a class="btn sm edg-card-o" href="${E(e.url)}" target="_blank" rel="noopener noreferrer">${E(IT("open", "Open"))}</a></div>`;
    return `<div class="edg-card edg-web"><div class="edg-card-h">${ic("link", "i mini")}<b>${E(pv.name)}</b></div><div class="dxe-embed edg-webbox" data-dxe-src="${E(pv.src)}" data-dxe-name="${E(pv.name)}" data-dxe-url="${E(e.url)}"><div class="dxe-box" style="height:100%"><div class="dxe-ph"><button type="button" class="btn sm primary dxe-load">${E(LX("dx.em.load", "Load {name}", { name: pv.name }))}</button><span class="muted dxe-why">${E(LX("dx.em.why", "Nothing loads from {name} until you click.", { name: pv.name }))}</span></div></div></div></div>`;
  };
  embType.render = function (e, g, c) { if (!e.url) return baseRender.apply(this, arguments); if (!c.resolved) return ""; return `<rect x="${R.f2(g.x)}" y="${R.f2(g.y)}" width="${R.f2(g.w)}" height="${R.f2(g.h)}" rx="10" fill="${R.colour("white", "fill", true)}" stroke="${R.colour("grey", "stroke", true)}" stroke-opacity=".5"/>` + R.textSvg(e.url, g, { fs: 14, align: "left" }, {}); };
  embType.label = e => (e && e.url ? IT("t.web", "Web embed") : IT("t.embed", "Linked page"));
  ACT["edg-web"] = () => { if (R.ro()) return; openModal(`<form class="stack" data-form="edg-web"><h2>${E(IT("webEmbed", "Embed a web page"))}</h2><p class="sub">${E(IT("webSub", "YouTube, Vimeo, Loom, Figma, Spotify, CodePen, maps and the other providers pages can embed. Nothing loads until you click it."))}</p><input class="ctl" name="u" id="edg-web-u" required placeholder="https://" aria-label="${E(IT("webUrl", "Web address"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${E(LX("capture.add", "Add"))}</button></div></form>`); setTimeout(() => { const i = document.getElementById("edg-web-u"); if (i) i.focus(); }, 30); };
  ACT["form:edg-web"] = f => {
    const u = f.u.value.trim(); const pv = prov(u);
    if (!pv || !pv.src) { toast(IT("webNo", "That address can't be embedded. Paste a link from one of the listed providers.")); return; }
    closeModal(); const s = st(); if (!s) return; const c = R.viewCentre();
    R.add([{ id: R.newId(), type: "embed", url: u, x: Math.round(c.x - 240), y: Math.round(c.y - 160), w: 480, h: 320 }], { label: "web embed" }); s.host.focus({ preventScroll: true });
  };
  R.hooks.topbar.push(() => (R.ro() ? "" : R.btn("edg-web", "link", IT("webEmbed", "Embed a web page"), {})));
  // pasting an embeddable address onto the board makes the card
  R.hooks.paste.push(txt => { const u = String(txt || "").trim(); if (!/^https:\/\/\S+$/.test(u)) return false; const pv = prov(u); if (!pv || !pv.src) return false; const c = R.viewCentre(); R.add([{ id: R.newId(), type: "embed", url: u, x: Math.round(c.x - 240), y: Math.round(c.y - 160), w: 480, h: 320 }], { label: "web embed" }); return true; });

  /* ---------- AI on the canvas ---------- */
  const aiOk = () => { try { return !!DocsAI.ready(); } catch (e) { return false; } };
  const textOf = e => String(e.type === "note" ? (e.doc ? (AFP.get(e.doc) || {}).body : e.md) || "" : e.type === "mmnode" || e.type === "mindmap" ? e.text || "" : e.text || "").trim();
  R.hooks.menu.push(s => {
    if (R.ro()) return []; const out = [];
    if (s.some(e => textOf(e))) out.push([IT("aiSum", "Ask AI: summarise"), "edg-ai-sum"]);
    if (s.length === 1 && (s[0].type === "mmnode" || s[0].type === "mindmap")) out.push([IT("aiExpand", "Ask AI: expand this idea"), "edg-ai-expand"]);
    if (s.filter(e => e.type === "sticky").length >= 2) out.push([IT("aiList", "Turn stickies into a list"), "edg-ai-list"]);
    return out;
  });
  const besideSel = (w, h) => { const bs = sel().map(e => R.box(e.id)).filter(Boolean); const x = Math.max(...bs.map(b => b.x + b.w)) + 60; const y = Math.min(...bs.map(b => b.y)); return { x: Math.round(x), y: Math.round(y), w, h }; };
  async function askOrNull(prompt) { if (!aiOk()) { toast(LX("dx.ai.off", "AI is not set up. Settings → AI.")); return null; } try { return await DocsAI.ask(prompt); } catch (e) { toast(IT("aiFail", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); return null; } }
  ACT["edg-ai-sum"] = async () => {
    R.closeMenus(); const text = sel().map(textOf).filter(Boolean).join("\n\n").slice(0, 6000); if (!text) return;
    const b = besideSel(300, 200); const out = await askOrNull(`Summarise these whiteboard notes in three short bullet points. Reply with only the bullets.\n\n${text}`); if (!out || !st()) return;
    R.add([{ id: R.newId(), type: "sticky", x: b.x, y: b.y, w: 300, h: 200, text: out.slice(0, 2000), style: { fill: "yellow" } }], { label: "AI summary" });
  };
  ACT["edg-ai-expand"] = async () => {
    R.closeMenus(); const s = st(); const e = sel()[0]; if (!s || !e) return;
    const map = e.type === "mindmap" ? e.id : e.map; const root = s.els.get(map);
    const out = await askOrNull(`A mind map about "${(root && root.text) || ""}". Give 3 to 5 short sub-ideas (a few words each) for the idea "${e.text || ""}". Reply with one per line, no numbering.`); if (!out || !st()) return;
    const ideas = out.split("\n").map(l => l.replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, "").trim()).filter(Boolean).slice(0, 8);
    const kids = [...s.els.values()].filter(n => n.type === "mmnode" && n.parent === e.id).map(n => n.ord || "").sort();
    let ord = kids.length ? kids[kids.length - 1] : "";
    const els = ideas.map(t => { ord = M.keyBetween(ord, null); return { id: R.newId(), type: "mmnode", map, parent: e.id, ord, text: t.slice(0, 200), z: root ? root.z : R.nextZ() }; });
    if (e.collapsed) delete e.collapsed;
    els.forEach(n => s.els.set(n.id, n)); R.commit("AI expand"); R.draw();
  };
  ACT["edg-ai-list"] = async () => {
    R.closeMenus(); const sts = sel().filter(e => e.type === "sticky").sort((a, b) => a.y - b.y || a.x - b.x); const items = sts.map(e => String(e.text || "").replace(/\s+/g, " ").trim()).filter(Boolean); if (!items.length) return;
    let md = items.map(t => "- " + t).join("\n");
    if (aiOk()) { const out = await askOrNull(`Turn these sticky notes into one tidy Markdown bulleted list, grouping duplicates. Reply with only the list.\n\n${md}`); if (out && /^\s*[-*]/m.test(out)) md = out; }
    if (!st()) return; const b = besideSel(360, 40 + 26 * md.split("\n").length);
    R.add([{ id: R.newId(), type: "note", x: b.x, y: b.y, w: 360, h: b.h, md: md.slice(0, 20000) }], { label: "list" });
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(md)).catch(() => {});
  };

  /* ---------- quick connect ---------- */
  const QC_TYPES = new Set(["shape", "sticky", "note", "text"]);
  const DIRS = { r: [1, 0, [1, 0.5], [0, 0.5]], b: [0, 1, [0.5, 1], [0.5, 0]], l: [-1, 0, [0, 0.5], [1, 0.5]], t: [0, -1, [0.5, 0], [0.5, 1]] };
  function qcTarget() { const s = st(); if (!s || R.ro() || s.sel.size !== 1 || s.edit || s.drag) return null; const e = sel()[0]; return e && QC_TYPES.has(e.type) && !e.locked ? e : null; }
  function placeQc() {
    const s = st(); if (!s) return; let box = s.host.querySelector(":scope > .edg-qc"); const e = qcTarget(); const g = e && R.box(e.id);
    if (!e || !g) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement("div"); box.className = "edg-qc";
      box.innerHTML = Object.keys(DIRS).map(d => `<button type="button" class="edg-qcb" data-qc="${d}" aria-label="${E(IT("qc." + d, { r: "Add a connected copy to the right", b: "Add a connected copy below", l: "Add a connected copy to the left", t: "Add a connected copy above" }[d]))}">${({ r: "→", b: "↓", l: "←", t: "↑" })[d]}</button>`).join("");
      box.addEventListener("pointerdown", qcDown); s.host.appendChild(box);
    }
    box.hidden = false; const hr = s.host.getBoundingClientRect(); const a = R.toScreen(g.x, g.y), b = R.toScreen(g.x + g.w, g.y + g.h); const sv = s.svg.getBoundingClientRect(); const ox = sv.left - hr.left, oy = sv.top - hr.top;
    const pos = { r: [b.x + 30, (a.y + b.y) / 2], b: [(a.x + b.x) / 2, b.y + 30], l: [a.x - 30, (a.y + b.y) / 2], t: [(a.x + b.x) / 2, a.y - 48] }; // clear of the resize handles and of the rotation handle (22 px above the top)
    box.querySelectorAll(".edg-qcb").forEach(btn => { const [x, y] = pos[btn.dataset.qc]; btn.style.left = Math.round(ox + x - 11) + "px"; btn.style.top = Math.round(oy + y - 11) + "px"; });
  }
  R.hooks.afterDraw.push(placeQc); R.hooks.select.push(placeQc);
  function quickAdd(e, d) {
    const s = st(); const [dx, dy, aFrom, aTo] = DIRS[d]; const g = R.box(e.id) || e; const gap = 80;
    const c = R.clone(e); c.id = R.newId(); c.x = Math.round(e.x + dx * (g.w + gap)); c.y = Math.round(e.y + dy * (g.h + gap)); c.z = R.nextZ(); delete c.group; if (c.type === "note") { delete c.doc; c.md = ""; delete c.po; } if ("text" in c && c.type !== "note") c.text = "";
    const conn = { id: R.newId(), type: "connector", from: { id: e.id, a: aFrom }, to: { id: c.id, a: aTo }, mode: "elbow", sa: "none", ea: "arrow", x: 0, y: 0, w: 0, h: 0, style: R.defStyle("connector"), z: R.nextZ() };
    R.add([c, conn], { label: "quick connect" }); s.sel = new Set([c.id]); R.onSelect(); R.draw(); return c;
  }
  R.quickAdd = quickAdd;
  function qcDown(ev) {
    if (ev.pointerType === "touch") return; // fingers pan and pinch the board as usual (the arrows are for mouse and pen)
    const b = ev.target.closest(".edg-qcb"); const e = qcTarget(); if (!b || !e) return; ev.preventDefault(); ev.stopPropagation(); // the board's own pointerdown (on the host) never sees it
    const s = st(); const d = b.dataset.qc; const x0 = ev.clientX, y0 = ev.clientY; let line = null;
    const move = m => {
      if (!line && Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return;
      const p = R.toWorld(m); if (!line) { line = { id: R.newId(), type: "connector", from: { id: e.id, a: DIRS[d][2] }, to: { x: p.x, y: p.y }, mode: "elbow", sa: "none", ea: "arrow", x: 0, y: 0, w: 0, h: 0, style: R.defStyle("connector"), z: R.nextZ() }; s.els.set(line.id, line); }
      const hit = R.pick(p.x, p.y, { skip: new Set([line.id, e.id]), tol: 4 }); const he = hit && s.els.get(hit);
      line.to = he && !["connector", "stroke", "group"].includes(he.type) ? { id: hit, a: "auto" } : { x: p.x, y: p.y }; R.drawSoon();
    };
    const up = () => {
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
      if (!line) { quickAdd(e, d); return; }
      if (!line.to.id) { s.els.delete(line.id); R.draw(); return; }
      s.sel = new Set([line.id]); R.commit("connector"); R.onSelect(); R.draw();
    };
    document.addEventListener("pointermove", move); document.addEventListener("pointerup", up);
  }

  addStyle(`
.edg-fref{margin:10px 0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface);user-select:none}
.edg-fref-b{display:block;width:100%;padding:0;border:0;background:none;cursor:zoom-in}.edg-fref img{display:block;width:100%;height:auto;max-height:520px;object-fit:contain}
.edg-fref figcaption{display:flex;gap:6px;align-items:center;padding:6px 10px;font-size:12.5px;color:var(--muted);border-top:1px solid var(--line)}
.edg-po circle{fill:var(--accent);stroke:var(--surface);stroke-width:2}.edg-po text{fill:#fff;font:600 11px var(--f-body)}
.edg-qc{position:absolute;inset:0;pointer-events:none}.edg-qc[hidden]{display:none}
.edg-qcb{position:absolute;width:22px;height:22px;border-radius:50%;border:1px solid var(--accent);background:var(--surface);color:var(--accent);font-size:13px;line-height:1;padding:0;pointer-events:auto;cursor:pointer;box-shadow:var(--shadow)}
.edg-web{padding:8px}.edg-webbox{flex:1;min-height:0;pointer-events:auto}.edg-webbox .dxe-box{position:relative;height:100%}.edg-webbox iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
`);
})();
