/* Whiteboard web embeds and AI on the canvas (prefix edg; FULL-AFFINE): a link from an allowed provider (YouTube, Vimeo, Figma …:
 * js/notes/docs-embeds.js DocsEmbeds.providerOf) becomes an embed card on the board (any other address a plain card with
 * Open), and AI actions on the selection (summarise, expand, make a list) through
 * js/notes/docs-ai.js (DocsAI) when AI is set up. Part of the Lazy group "whiteboard" (js/whiteboard/whiteboard.js).
 * Registers: ACT edg-web, form:edg-web, edg-ai-sum / -expand / -list; Layers edg:embed.html, edg:embed.render.
 * Tests: test/r2-affine.smoke.js, test/features.smoke.js. */
"use strict";
(() => {
  const R = Edgeless._, M = R.M, IT = R.IT;
  const st = () => R.st;
  const E = s => esc(s);
  const sel = R.selected; // js/whiteboard/edgeless.js

  /* ---------- web embeds on the canvas ---------- */
  const prov = u => { try { return DocsEmbeds.providerOf(u); } catch (e) { return null; } }; // the docs wave's allow-list
  const embType = R.types.embed;
  Layers.add("edg:embed.html", (args, inner) => {
    const e = args[0]; if (!e.url) return inner(args);
    const pv = prov(e.url);
    if (!pv || !pv.src) return `<div class="edg-card"><div class="edg-card-h"><b>${E(e.url)}</b></div><a class="btn sm edg-card-o" href="${E(e.url)}" target="_blank" rel="noopener noreferrer">${E(IT("open", "Open"))}</a></div>`;
    return `<div class="edg-card edg-web"><div class="edg-card-h">${ic("link", "i mini")}<b>${E(pv.name)}</b></div><div class="dxe-embed edg-webbox" data-dxe-src="${E(pv.src)}" data-dxe-name="${E(pv.name)}" data-dxe-url="${E(e.url)}"><div class="dxe-box" style="height:100%"><div class="dxe-ph"><button type="button" class="btn sm primary dxe-load">${E(LX("dx.em.load", "Load {name}", { name: pv.name }))}</button><span class="muted dxe-why">${E(LX("dx.em.why", "Loads content from {name}, which then sees your address.", { name: pv.name }))}</span></div></div></div></div>`;
  });
  Layers.add("edg:embed.render", (args, inner) => { const [e, g, c] = args; if (!e.url) return inner(args); if (!c.resolved) return ""; return `<rect x="${R.f2(g.x)}" y="${R.f2(g.y)}" width="${R.f2(g.w)}" height="${R.f2(g.h)}" rx="10" fill="${R.colour("white", "fill", true)}" stroke="${R.colour("grey", "stroke", true)}" stroke-opacity=".5"/>` + R.textSvg(e.url, g, { fs: 14, align: "left" }, {}); });
  embType.label = e => (e && e.url ? IT("t.web", "Web embed") : IT("t.embed", "Linked page"));
  /** Add a 480 × 320 web-embed card for the address u at the centre of the view. */
  const addEmbedCard = u => { const c = R.viewCentre(); R.add([{ id: R.newId(), type: "embed", url: u, x: Math.round(c.x - 240), y: Math.round(c.y - 160), w: 480, h: 320 }], { label: "web embed" }); };
  ACT["edg-web"] = () => { if (R.ro()) return; openModal(`<form class="stack" data-form="edg-web"><h2>${E(IT("webEmbed", "Embed a web page"))}</h2><p class="sub">${E(IT("webSub", "YouTube, Vimeo, Loom, Figma, Spotify, CodePen, maps and the other providers pages can embed. Nothing loads until you click it."))}</p><input class="ctl" name="u" id="edg-web-u" required placeholder="https://" aria-label="${E(IT("webUrl", "Web address"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${E(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${E(LX("capture.add", "Add"))}</button></div></form>`); setTimeout(() => { const i = document.getElementById("edg-web-u"); if (i) i.focus(); }, 30); };
  ACT["form:edg-web"] = f => {
    const u = f.u.value.trim(); const pv = prov(u);
    if (!pv || !pv.src) { toast(IT("webNo", "That address can't be embedded. Paste a link from one of the listed providers.")); return; }
    closeModal(); const s = st(); if (!s) return;
    addEmbedCard(u); s.host.focus({ preventScroll: true });
  };
  R.hooks.topbar.push(() => (R.ro() ? "" : R.btn("edg-web", "link", IT("webEmbed", "Embed a web page"), {})));
  // pasting an embeddable address onto the board makes the card
  R.hooks.paste.push(txt => { const u = String(txt || "").trim(); if (!/^https:\/\/\S+$/.test(u)) return false; const pv = prov(u); if (!pv || !pv.src) return false; addEmbedCard(u); return true; });

  /* ---------- AI on the canvas ---------- */
  const aiOk = () => { try { return !!DocsAI.ready(); } catch (e) { return false; } };
  /** The plain text of an element for the AI actions (a note's Markdown or linked page body, else its text). */
  const textOf = e => String(e.type === "note" ? (e.doc ? (AFP.get(e.doc) || {}).body : e.md) || "" : e.type === "mmnode" || e.type === "mindmap" ? e.text || "" : e.text || "").trim();
  R.hooks.menu.push(s => {
    if (R.ro() || !aiOn()) return []; const out = []; // AI items: hidden while Features → AI is off
    if (s.some(e => textOf(e))) out.push([IT("aiSum", "Ask AI: summarise"), "edg-ai-sum"]);
    if (s.length === 1 && (s[0].type === "mmnode" || s[0].type === "mindmap")) out.push([IT("aiExpand", "Ask AI: expand this idea"), "edg-ai-expand"]);
    if (s.filter(e => e.type === "sticky").length >= 2) out.push([IT("aiList", "Turn stickies into a list"), "edg-ai-list"]);
    return out;
  });
  /** A box of w × h to the right of the selection, for an AI answer. */
  const besideSel = (w, h) => { const bs = sel().map(e => R.box(e.id)).filter(Boolean); const x = Math.max(...bs.map(b => b.x + b.w)) + 60; const y = Math.min(...bs.map(b => b.y)); return { x: Math.round(x), y: Math.round(y), w, h }; };
  /** Ask the AI (js/notes/docs-ai.js DocsAI.ask) or toast why not: AI not set up, or the error. @returns {Promise<string|null>} */
  async function askOrNull(prompt) { if (!aiOk()) { toast(LX("dx.ai.off", "AI is not available: {why}", { why: (window.AFA && AFA.status && AFA.status().why) || "" })); return null; } try { return await DocsAI.ask(prompt); } catch (e) { toast(IT("aiFail", "Couldn't get an AI answer: {msg}", { msg: e.message || e })); return null; } }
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
    if (aiOk()) { const out = await askOrNull(`Turn these sticky notes into one tidy Markdown bulleted list, grouping duplicates. Reply with only the list.\n\n${md}`); if (out && /^(?<!^\s*?\n)\s*[-*]/m.test(out)) md = out; } // eslint-disable-line regexp/no-super-linear-move -- a later line start is refused at once (look-back)
    if (!st()) return; const b = besideSel(360, 40 + 26 * md.split("\n").length);
    R.add([{ id: R.newId(), type: "note", x: b.x, y: b.y, w: 360, h: b.h, md: md.slice(0, 20000) }], { label: "list" });
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(md)).catch(() => {});
  };

  addStyle(`
.edg-web{padding:8px}.edg-webbox{flex:1;min-height:0;pointer-events:auto}.edg-webbox .dxe-box{position:relative;height:100%}.edg-webbox iframe{position:absolute;inset:0;width:100%;height:100%;border:0}
`);
})();
