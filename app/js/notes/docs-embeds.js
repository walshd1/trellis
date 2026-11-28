/* Embeds, link cards and diagrams (prefix dxe; FULL-AFFINE 18/19/20, FULL-ANYTYPE 49/50). Clean-room from the auditors' specs.
 *
 * Service embeds — Markdown `[Title](https://… "embed")` on its own line (other Markdown tools show a link). Providers, each an
 *   exact address pattern turned into the provider's own player address:
 *     YouTube (youtube-nocookie.com/embed), Vimeo (player.vimeo.com), Loom (loom.com/embed), Figma (figma.com/embed), Google Maps
 *     (maps.google.com …&output=embed), OpenStreetMap (openstreetmap.org/export/embed.html), Spotify (open.spotify.com/embed),
 *     CodePen (codepen.io/…/embed); GitHub repositories, issues, pull requests and gists become cards (no frame).
 *   Generic frames: https pages on the fixed allow-list GENERIC (Google Docs / Calendar, Desmos, Excalidraw, diagrams.net,
 *   SoundCloud, Miro). Anything else stays a link card.
 *   Privacy and safety: nothing loads until a click ("Load …"); the frame is sandboxed with allow-scripts allow-popups
 *   allow-presentation (never allow-same-origin), referrerpolicy no-referrer, credentialless; the app's DOM safety net
 *   (js/security/sanitizer.js) removes every iframe except those frameOk() vouches for (an allow-listed player address, that sandbox).
 *   The page's CSP frame-src lists exactly these hosts (app/index.html, server/src/security.js; docs/SECURITY-MODEL.md).
 *   Pasting a provider address alone on an empty line makes it an embed.
 * Link cards (the editor's "Link preview" block): with a Trellis Sync server the card shows the page's title, description and
 *   image (GET /v1/link-preview, js/notes/link-previews.js); without one it is a plain link card. GitHub links get a GitHub card.
 * Diagrams beyond Mermaid:
 *   ```dot / ```graphviz — a built-in Graphviz DOT subset (digraph / graph, node and edge statements, label, shape box /
 *   ellipse / circle / diamond, rankdir=LR) laid out in layers and drawn as SVG. Kroki: off by default; Settings → Diagrams
 *   takes the address of the user's own Kroki server, then DOT, PlantUML, D2, BPMN, … are sent there (SVG shown as an image).
 *   ```chart — `type: bar|line|pie`, optional `title: …`, then CSV / TSV / pipe-table rows (header first; first column labels,
 *   other columns series). Block menu on a table: "Chart from table" adds a chart block with the table's data.
 *   ```drawing — a simple drawing (JSON: {v, w, h, items: [{t: path|rect|ellipse|arrow|text, …}]}) shown as SVG; "Edit drawing"
 *   opens a canvas with pen, rectangle, ellipse, arrow, text, eraser, colours, undo and clear.
 * API: DXE = {providerOf(url), frameOk(el), dot: {parse, svg}, chart: {parse, svg}, drawing: {parse, svg, open}, kroki(), test}.
 * Tests: test/docs-embeds.smoke.js (DXE-xx). */
"use strict";
const DocsEmbeds = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {} };

  /* ---------- providers ---------- */
  const id = s => String(s || "").replace(/[^A-Za-z0-9_-]/g, "");
  const PROVIDERS = [
    { name: "YouTube", re: /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/, src: m => `https://www.youtube-nocookie.com/embed/${id(m[1])}`, ratio: 56.25 },
    { name: "Vimeo", re: /^https:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?(\d{4,12})/, src: m => `https://player.vimeo.com/video/${m[1]}`, ratio: 56.25 },
    { name: "Loom", re: /^https:\/\/(?:www\.)?loom\.com\/(?:share|embed)\/([A-Za-z0-9]{10,64})/, src: m => `https://www.loom.com/embed/${id(m[1])}`, ratio: 56.25 },
    { name: "Figma", re: /^https:\/\/(?:www\.)?figma\.com\/(?:file|design|proto|board|slides)\/[A-Za-z0-9]{10,40}(?:\/[^\s"'<>]*)?$/, src: m => `https://www.figma.com/embed?embed_host=trellis&url=${encodeURIComponent(m[0])}`, ratio: 62 },
    { name: "Spotify", re: /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]{10,40})/, src: m => `https://open.spotify.com/embed/${m[1]}/${id(m[2])}`, ratio: 0, h: 152 },
    { name: "CodePen", re: /^https:\/\/codepen\.io\/([A-Za-z0-9_-]{1,40})\/(?:pen|embed)\/([A-Za-z0-9]{3,20})/, src: m => `https://codepen.io/${id(m[1])}/embed/${id(m[2])}?default-tab=result`, ratio: 60 },
    { name: "Google Maps", re: /^https:\/\/(?:www\.)?google\.[a-z.]{2,8}\/maps\/[^\s"'<>]*?(?:@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+),(\d{1,2}(?:\.\d+)?)z|[?&]q=([^&\s]+))/, src: m => (m[1] ? `https://maps.google.com/maps?q=${m[1]},${m[2]}&z=${Math.round(+m[3])}&output=embed` : `https://maps.google.com/maps?q=${encodeURIComponent(decodeURIComponent(m[4]).slice(0, 200))}&output=embed`), ratio: 60 },
    { name: "OpenStreetMap", re: /^https:\/\/(?:www\.)?openstreetmap\.org\/[^\s"'<>]*?(?:#map=(\d{1,2})\/(-?\d{1,3}\.\d+)\/(-?\d{1,3}\.\d+)|[?&]mlat=(-?\d{1,3}\.\d+)&mlon=(-?\d{1,3}\.\d+))/, src: m => { const z = m[1] ? +m[1] : 15, lat = +(m[2] || m[4]), lon = +(m[3] || m[5]); const d = 180 / Math.pow(2, z) * 1.6; return `https://www.openstreetmap.org/export/embed.html?bbox=${(lon - d).toFixed(5)},${(lat - d / 2).toFixed(5)},${(lon + d).toFixed(5)},${(lat + d / 2).toFixed(5)}&layer=mapnik&marker=${lat.toFixed(5)},${lon.toFixed(5)}`; }, ratio: 60 },
  ];
  const GENERIC = ["docs.google.com", "calendar.google.com", "www.desmos.com", "excalidraw.com", "app.diagrams.net", "w.soundcloud.com", "miro.com"];
  const GH = /^https:\/\/(gist\.)?github\.com\/([A-Za-z0-9_.-]{1,39})(?:\/([A-Za-z0-9_.-]{1,100}))?(?:\/(issues|pull|discussions)\/(\d{1,9}))?\/?(?:[?#].*)?$/;
  /** url → {name, src, ratio, h} for a player; {name: "GitHub", gh} for a card; null otherwise. */
  function providerOf(url) {
    url = String(url || "").trim(); if (!/^https:\/\//.test(url) || /["'<>\s]/.test(url)) return null;
    for (const p of PROVIDERS) { const m = p.re.exec(url); if (m) return { name: p.name, src: p.src(m), ratio: p.ratio, h: p.h || 0 }; }
    const g = GH.exec(url); if (g && (g[1] || g[3])) return { name: "GitHub", gh: { gist: !!g[1], owner: g[2], repo: g[3] || "", kind: g[4] || "", num: g[5] || "" } };
    try { const u = new URL(url); if (GENERIC.includes(u.hostname)) return { name: u.hostname.replace(/^www\./, ""), src: u.href, ratio: 62, generic: true }; } catch (e) { /* not a URL */ }
    return null;
  }
  /** The scrubber's check (js/security/sanitizer.js W11X.frameOk): an iframe this module made after a click. */
  function frameOk(el) {
    if (!el || el.tagName !== "IFRAME" || !el.classList.contains("dxe-frame") || el.hasAttribute("srcdoc")) return false;
    const sb = String(el.getAttribute("sandbox") || ""); if (!el.hasAttribute("sandbox") || /allow-same-origin|allow-top-navigation(?!-by-user)/.test(sb)) return false;
    const src = el.getAttribute("src") || ""; if (!src || src !== (el.dataset.dxeSrc || "")) return false;
    let u; try { u = new URL(src); } catch (e) { return false; }
    return u.protocol === "https:" && (srcHosts.includes(u.hostname) || GENERIC.includes(u.hostname));
  }
  const srcHosts = ["www.youtube-nocookie.com", "player.vimeo.com", "www.loom.com", "www.figma.com", "open.spotify.com", "codepen.io", "maps.google.com", "www.openstreetmap.org"];
  try { W11X.frameOk.push(frameOk); } catch (e) { /* no safety net */ }
  W.frameOk = frameOk; W.providerOf = providerOf; W.HOSTS = srcHosts.concat(GENERIC);

  /** A link card for an embed line that cannot be framed (a GitHub repository / issue gets its own layout; preview data from the link preview cache when allowed). */
  function cardHTML(url, title, p) {
    let host = ""; try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { host = url; }
    if (p && p.gh) {
      const g = p.gh; const what = g.gist ? IT("em.gist", "Gist by {owner}", { owner: g.owner }) : g.kind === "pull" ? IT("em.pr", "Pull request #{n}", { n: g.num }) : g.kind === "issues" ? IT("em.issue", "Issue #{n}", { n: g.num }) : g.kind === "discussions" ? IT("em.disc", "Discussion #{n}", { n: g.num }) : IT("em.repo", "Repository");
      return `<a class="dxe-card dxe-gh" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-lp="${esc(url)}"><span class="dxe-gh-ic" aria-hidden="true">GH</span><span class="dxe-card-t"><b>${esc(title || (g.gist ? g.owner + "/" + (g.repo || "gist") : g.owner + "/" + g.repo))}</b><span class="muted">${esc(what)} · github.com/${esc(g.owner)}${g.repo ? "/" + esc(g.repo) : ""}</span><span class="dxe-lp-d muted"></span></span></a>`;
    }
    return `<a class="dxe-card" href="${esc(url)}" target="_blank" rel="noopener noreferrer" data-lp="${esc(url)}"><span class="dxe-gh-ic" aria-hidden="true">${esc((host[0] || "?").toUpperCase())}</span><span class="dxe-card-t"><b>${esc(title || host)}</b><span class="muted">${esc(host)}</span><span class="dxe-lp-d muted"></span></span></a>`;
  }
  const EMBED_LINE = /^\s*\[([^\]\n]*)\]\((https:\/\/[^)\s]+)\s+"embed"\)\s*$/;
  /** An embed line ([title](url) on its own) as a provider's frame placeholder (loaded on click or when visible) or a link card. @param {string} md @param {string} mode */
  function embedRender(md, mode, m) {
    m = m || EMBED_LINE.exec(md) || []; const title = m[1] || "", url = m[2] || ""; const p = providerOf(url);
    if (!p || p.gh) return cardHTML(url, title, p);
    const style = p.h ? `height:${p.h}px` : `padding-top:${p.ratio}%`;
    return `<div class="dxe-embed" data-dxe-src="${esc(p.src)}" data-dxe-name="${esc(p.name)}" data-dxe-url="${esc(url)}"><div class="dxe-box" style="${style}"><div class="dxe-ph"><button type="button" class="btn sm primary dxe-load">${esc(IT("em.load", "Load {name}", { name: p.name }))}</button><span class="muted dxe-why">${esc(IT("em.why", "Loads content from {name}, which then sees your address.", { name: p.name }))}</span><a class="dxe-open" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(title || url)}</a></div></div></div>`;
  }
  AFE.registerBlock({ id: "embed", line: EMBED_LINE, render: embedRender });
  /** Put the provider's iframe into an embed placeholder once (sandboxed, only for a URL that still matches the allow-list). */
  function load(box) {
    if (!box || box.querySelector("iframe")) return;
    const src = box.dataset.dxeSrc; const p = providerOf(box.dataset.dxeUrl); if (!p || p.src !== src) return;
    const f = document.createElement("iframe");
    f.className = "dxe-frame"; f.dataset.dxeSrc = src; f.setAttribute("sandbox", "allow-scripts allow-popups allow-presentation allow-forms allow-popups-to-escape-sandbox");
    f.setAttribute("referrerpolicy", "no-referrer"); f.setAttribute("allow", "fullscreen; picture-in-picture; encrypted-media"); f.setAttribute("loading", "lazy"); f.setAttribute("credentialless", ""); f.setAttribute("title", box.dataset.dxeName || "embed");
    f.src = src;
    const ph = box.querySelector(".dxe-ph"); if (ph) ph.replaceWith(f); else box.querySelector(".dxe-box").appendChild(f);
    W.loaded = (W.loaded || 0) + 1;
  }
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest(".dxe-load"); if (!b) return; e.preventDefault(); e.stopPropagation(); load(b.closest(".dxe-embed")); }, true);

  /* link-preview text for cards (GitHub and generic), through the sync server when there is one */
  const lpCache = new Map();
  /** Fetch previews for the embed link cards under root while Look up link titles is on. */
  async function fillCards(root) {
    const cards = $all(".dxe-card[data-lp]:not([data-lpd])", root || document); if (!cards.length) return;
    if (lpGet("lookupTitles", null) !== true) return W13C.whenLook(() => fillCards(root), "dxe-cards");
    const srv = await DX.server(); cards.forEach(c => { c.dataset.lpd = "1"; });
    if (!srv) return;
    for (const c of cards) {
      const u = c.dataset.lp; let v = lpCache.get(u);
      if (!v) { try { const r = await fetch(srv.base + "/v1/link-preview?url=" + encodeURIComponent(u), { headers: { Authorization: "Bearer " + srv.token } }); v = r.ok ? await r.json() : {}; } catch (e) { v = {}; } lpCache.set(u, v); }
      const d = c.querySelector(".dxe-lp-d"); if (d && v.description) d.textContent = String(v.description).slice(0, 200);
      const b = c.querySelector("b"); if (b && v.title && !c.dataset.titled) b.textContent = String(v.title).slice(0, 200);
    }
  }
  AFTER.push(() => setTimeout(() => fillCards(), 50));

  /* ---------- paste a provider address → embed ---------- */
  document.addEventListener("paste", e => {
    const ed = e.target && e.target.closest && e.target.closest("#viewBody .afp-seg .afe-ed[contenteditable=true]"); if (!ed) return;
    const t = (e.clipboardData && e.clipboardData.getData("text/plain") || "").trim(); const p = providerOf(t); if (!p || p.generic) return;
    const s = getSelection(); const r = s && s.rangeCount ? s.getRangeAt(0) : null; let line = r && r.startContainer; while (line && line.parentElement !== ed) line = line.parentElement;
    if (!line || line.tagName !== "P" || line.textContent.trim()) return;
    const st = AFE.state(ed); if (!st) return;
    e.preventDefault(); e.stopPropagation();
    AFE.insertHTML(st, AFE.mdToHtml(`[${p.name}](${t} "embed")`)); toast(IT("em.made", "Embedded {name}. Ctrl+Z turns it back into a link.", { name: p.name }));
  }, true);

  /* ---------- Graphviz DOT (subset) ---------- */
  function dotParse(src) {
    const s = String(src || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\n)\s*(\/\/|#)[^\n]*/g, "$1");
    const g = { directed: /^\s*(strict\s+)?digraph\b/i.test(s), lr: /rankdir\s*=\s*"?(LR|RL)"?/i.test(s), nodes: new Map(), edges: [] };
    const body = (/\{([\s\S]*)\}/.exec(s) || [null, s])[1];
    const attrs = a => { const o = {}; String(a || "").replace(/([A-Za-z_]+)\s*=\s*("([^"\\]|\\.)*"|[^,\];\s]+)/g, (m, k, v) => { o[k.toLowerCase()] = v.replace(/^"|"$/g, "").replace(/\\n/g, "\n").replace(/\\"/g, '"'); return m; }); return o; };
    const node = (n, a) => { n = n.replace(/^"|"$/g, ""); if (!n || /^(graph|node|edge|subgraph|digraph|strict)$/i.test(n)) return null; const cur = g.nodes.get(n) || { id: n, label: n, shape: "box" }; if (a) { if (a.label != null) cur.label = a.label; if (a.shape) cur.shape = a.shape.toLowerCase(); } g.nodes.set(n, cur); return cur; };
    body.split(/;|\n/).forEach(st => {
      st = st.trim(); if (!st || /^(rankdir|graph|node|edge|label|size|ratio|splines|bgcolor|fontname|fontsize|compound)\b/i.test(st) || /^subgraph\b/i.test(st) || /^[{}]$/.test(st)) return;
      const am = /\[([\s\S]*)\]\s*$/.exec(st); const a = am ? attrs(am[1]) : null; const core = am ? st.slice(0, am.index).trim() : st;
      const parts = core.split(/\s*(->|--)\s*/).filter((x, i) => i % 2 === 0).map(x => x.trim().replace(/^\{|\}$/g, "").trim()).filter(Boolean);
      if (parts.length > 1) { for (let i = 0; i < parts.length - 1; i++) { const A = parts[i].split(/\s+/), B = parts[i + 1].split(/\s+/); A.forEach(x => B.forEach(y => { const na = node(x), nb = node(y); if (na && nb) g.edges.push({ from: na.id, to: nb.id, label: a && a.label ? a.label : "" }); })); } }
      else if (parts.length === 1 && /^("[^"]+"|[\w.-]+)$/.test(parts[0])) node(parts[0], a);
    });
    if (g.nodes.size > 400) throw new Error("too big");
    return g;
  }
  /** A parsed DOT graph laid out in layers and drawn as SVG (nodes, edges with arrows and labels). */
  function dotSvg(g) {
    const ns = [...g.nodes.values()]; if (!ns.length) return `<p class="muted">${esc(IT("em.dotEmpty", "Write a graph, for example: a -> b"))}</p>`;
    const out = new Map(ns.map(n => [n.id, []])), inn = new Map(ns.map(n => [n.id, []]));
    // break cycles with a DFS: back edges are reversed for ranking only
    const state = new Map(); const keep = [];
    const dfs = v => { state.set(v, 1); g.edges.filter(e => e.from === v).forEach(e => { const s = state.get(e.to); if (s === 1) keep.push({ from: e.to, to: e.from }); else { keep.push(e); if (!s) dfs(e.to); } }); state.set(v, 2); };
    ns.forEach(n => { if (!state.get(n.id)) dfs(n.id); });
    keep.forEach(e => { if (e.from !== e.to) { out.get(e.from).push(e.to); inn.get(e.to).push(e.from); } });
    const rank = new Map(); const visit = (v, seen = new Set()) => { if (rank.has(v)) return rank.get(v); if (seen.has(v)) return 0; seen.add(v); const r = inn.get(v).length ? Math.max(...inn.get(v).map(u => visit(u, seen) + 1)) : 0; rank.set(v, r); return r; };
    ns.forEach(n => visit(n.id));
    const layers = []; ns.forEach(n => { const r = rank.get(n.id); (layers[r] = layers[r] || []).push(n.id); });
    const pos = new Map(); layers.forEach(l => l.forEach((v, i) => pos.set(v, i)));
    for (let pass = 0; pass < 4; pass++) layers.forEach((l, r) => { if (!r) return; l.sort((a, b) => { const bc = v => { const p = inn.get(v).map(u => pos.get(u)); return p.length ? p.reduce((x, y) => x + y, 0) / p.length : pos.get(v); }; return bc(a) - bc(b); }); l.forEach((v, i) => pos.set(v, i)); });
    const size = n => { const lines = String(n.label).split("\n"); const w = Math.max(40, Math.min(220, Math.max(...lines.map(x => x.length)) * 7.2 + 22)); return { w, h: 16 * lines.length + 16 }; };
    const sz = new Map(ns.map(n => [n.id, size(n)]));
    const GAPR = g.lr ? 90 : 70, GAPI = 26; const xy = new Map(); let W = 0, H = 0;
    const layerLen = l => l.reduce((t, v) => t + (g.lr ? sz.get(v).h : sz.get(v).w) + GAPI, -GAPI);
    const maxLen = Math.max(...layers.map(layerLen));
    let along = 10;
    layers.forEach(l => {
      const thick = Math.max(...l.map(v => (g.lr ? sz.get(v).w : sz.get(v).h)));
      let across = 10 + (maxLen - layerLen(l)) / 2;
      l.forEach(v => { const s = sz.get(v); const c = g.lr ? { x: along + thick / 2, y: across + s.h / 2 } : { x: across + s.w / 2, y: along + thick / 2 }; xy.set(v, c); across += (g.lr ? s.h : s.w) + GAPI; });
      along += thick + GAPR;
    });
    xy.forEach((c, v) => { const s = sz.get(v); W = Math.max(W, c.x + s.w / 2 + 10); H = Math.max(H, c.y + s.h / 2 + 10); });
    const clip = (a, b, s) => { const dx = b.x - a.x, dy = b.y - a.y; if (!dx && !dy) return a; const tx = s.w / 2 / Math.abs(dx || 1e-9), ty = s.h / 2 / Math.abs(dy || 1e-9); const t = Math.min(tx, ty, 1); return { x: a.x + dx * t, y: a.y + dy * t }; };
    let h = `<svg class="dxe-svg dxe-dot" viewBox="0 0 ${Math.ceil(W)} ${Math.ceil(H)}" width="${Math.ceil(W)}" role="img" aria-label="${esc(IT("em.graph", "Graph"))}"><defs><marker id="dxe-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="currentColor"/></marker></defs>`;
    g.edges.forEach(e => { const a = xy.get(e.from), b = xy.get(e.to); if (!a || !b) return; if (e.from === e.to) { const s = sz.get(e.from); h += `<path d="M${a.x + s.w / 2} ${a.y - 4} c 24 -18 24 26 0 8" fill="none" stroke="currentColor" ${g.directed ? 'marker-end="url(#dxe-ah)"' : ""}/>`; return; } const p = clip(a, b, sz.get(e.from)), q = clip(b, a, sz.get(e.to)); h += `<line x1="${p.x.toFixed(1)}" y1="${p.y.toFixed(1)}" x2="${q.x.toFixed(1)}" y2="${q.y.toFixed(1)}" stroke="currentColor" stroke-width="1.3" ${g.directed ? 'marker-end="url(#dxe-ah)"' : ""}/>`; if (e.label) h += `<text x="${((p.x + q.x) / 2 + 4).toFixed(1)}" y="${((p.y + q.y) / 2 - 4).toFixed(1)}" class="dxe-el">${esc(e.label)}</text>`; });
    ns.forEach(n => {
      const c = xy.get(n.id), s = sz.get(n.id); const x = c.x - s.w / 2, y = c.y - s.h / 2;
      const shape = n.shape === "ellipse" || n.shape === "oval" ? `<ellipse cx="${c.x}" cy="${c.y}" rx="${s.w / 2}" ry="${s.h / 2}"/>` : n.shape === "circle" ? `<circle cx="${c.x}" cy="${c.y}" r="${Math.max(s.w, s.h) / 2}"/>` : n.shape === "diamond" ? `<path d="M${c.x} ${y - 6}L${x + s.w + 8} ${c.y}L${c.x} ${y + s.h + 6}L${x - 8} ${c.y}z"/>` : `<rect x="${x}" y="${y}" width="${s.w}" height="${s.h}" rx="6"/>`;
      const lines = String(n.label).split("\n"); h += `<g class="dxe-node">${shape}${lines.map((l, i) => `<text x="${c.x}" y="${c.y - (lines.length - 1) * 8 + i * 16 + 4}" text-anchor="middle">${esc(l)}</text>`).join("")}</g>`;
    });
    return h + "</svg>";
  }
  /* Kroki on the user's own server (off by default; per device) */
  const KKEY = "dxe-kroki-v1";
  const kroki = () => { const v = DX.dl(KKEY, null); return v && /^https?:\/\/[^\s"'<>]+$/.test(v.url || "") ? String(v.url).replace(/\/+$/, "") : ""; };
  /** Strict SVG clean-up (with or without DOMPurify): no scripts, foreign content, links out, animations or handlers. */
  function cleanSvg(svg) {
    const doc = new DOMParser().parseFromString(String(svg), "image/svg+xml");
    if (doc.querySelector("parsererror") || !doc.documentElement || doc.documentElement.nodeName.toLowerCase() !== "svg") throw new Error("not svg");
    doc.querySelectorAll("script, foreignObject, iframe, object, embed, a, animate, animateMotion, animateTransform, set, handler, listener").forEach(n => n.remove());
    [doc.documentElement, ...doc.documentElement.querySelectorAll("*")].forEach(el => [...el.attributes].forEach(a => { const n = a.name.toLowerCase(); if (n.startsWith("on") || ((n === "href" || n === "xlink:href" || n === "src") && !/^#|^data:image\/(png|jpe?g|gif|webp);/i.test(a.value)) || /javascript:|expression\(/i.test(a.value)) el.removeAttribute(a.name); }));
    return new XMLSerializer().serializeToString(doc.documentElement);
  }
  W.cleanSvg = cleanSvg;
  /** Render a diagram through the Kroki server the user set (its SVG sanitised before use). @returns {Promise<boolean>} whether it rendered */
  async function viaKroki(el, type, code) {
    const base = kroki(); if (!base) return false;
    try {
      const r = await fetch(`${base}/${encodeURIComponent(type)}/svg`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: code });
      if (!r.ok) throw new Error("HTTP " + r.status);
      let svg = await r.text(); if (svg.length > 2e6) throw new Error("big");
      if (window.DOMPurify) svg = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } });
      svg = cleanSvg(svg);
      const img = new Image(); img.className = "dxe-kroki"; img.alt = type; img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); W.lastKroki = svg; // an <img> never runs a script inside an SVG
      el.innerHTML = ""; el.appendChild(img); el.dataset.state = "kroki"; return true;
    } catch (e) { el.dataset.krokiErr = String(e.message || e); return false; }
  }
  /** Render a ```dot block in the page with the built-in renderer (an error notice for a graph it cannot read). */
  function renderDot(el, code) {
    el.dataset.state = "dot";
    try { el.innerHTML = dotSvg(dotParse(code)); } catch (e) { el.innerHTML = `<span class="muted">${esc(IT("em.dotErr", "This graph can't be drawn."))}</span>`; }
    if (kroki()) viaKroki(el, "graphviz", code);
  }
  AFE.registerPreview("dot", renderDot); AFE.registerPreview("graphviz", renderDot);
  ["plantuml", "d2", "bpmn", "ditaa", "erd", "nomnoml", "svgbob", "wavedrom", "vega", "vegalite", "structurizr", "pikchr"].forEach(t => AFE.registerPreview(t, (el, code) => { if (!kroki()) { el.innerHTML = `<span class="muted">${esc(IT("em.krokiOff", "Diagrams in this language are drawn by a Kroki server. Set one up in Settings → Diagrams (off by default)."))}</span>`; return; } el.innerHTML = `<span class="muted">${esc(IT("em.drawing", "Drawing…"))}</span>`; viaKroki(el, t === "vegalite" ? "vegalite" : t, code).then(ok => { if (!ok) el.innerHTML = `<span class="muted">${esc(IT("em.krokiErr", "The Kroki server couldn't draw this diagram."))}</span>`; }); }));
  SETTINGS_SECTIONS.push({ id: "dxe-diagrams", title: () => IT("em.setTitle", "Diagrams"), html: () => `<p class="muted">${esc(IT("em.setSub", "Graphviz (```dot), charts (```chart) and drawings are drawn on this device. For other diagram languages you can use a Kroki server you run yourself; code blocks are then sent to it. Off by default."))}</p><label class="lbl">${esc(IT("em.krokiUrl", "Kroki server address (your own)"))}<input class="ctl" id="dxe-kroki" type="url" placeholder="https://kroki.example.org" value="${esc(kroki())}" data-act-change="dxe-kroki"></label>` });
  try { SETTINGS_CATEGORY_OF["dxe-diagrams"] = "integrations"; } catch (e) { /* older settings layout */ }
  ACT["dxe-kroki"] = el => { const v = String(el.value || "").trim(); if (v && !/^https?:\/\/[^\s"'<>]+$/.test(v)) { toast(IT("em.krokiBad", "Enter an http(s) address.")); return; } DX.sl(KKEY, v ? { url: v } : null); toast(v ? IT("em.krokiOn", "Diagrams will be sent to {url}.", { url: v }) : IT("em.krokiOffT", "Kroki is off.")); };

  /* ---------- charts ---------- */
  const PAL = ["#4f7cac", "#e07a5f", "#81b29a", "#f2cc8f", "#9b72aa", "#5fa8d3", "#c46b6b", "#6c757d"];
  /** A ```chart block's text as {type, title, head, rows} (a type / title line, then label and numbers per row, the first row naming the columns). */
  function chartParse(src) {
    const o = { type: "bar", title: "", head: [], rows: [] };
    const lines = String(src || "").split("\n").map(l => l.trim()).filter(Boolean);
    const data = [];
    lines.forEach(l => { const m = /^(type|title)\s*:\s*(.*)$/i.exec(l); if (m && !data.length) { if (m[1].toLowerCase() === "type" && /^(bar|line|pie)$/i.test(m[2].trim())) o.type = m[2].trim().toLowerCase(); else if (m[1].toLowerCase() === "title") o.title = m[2].trim(); return; } if (/^\|?\s*:?-{3,}/.test(l)) return; data.push(l); });
    const split = l => (l.includes("|") ? l.replace(/^\||\|$/g, "").split("|") : l.includes("\t") ? l.split("\t") : l.split(/[,;]/)).map(x => x.trim());
    const rows = data.map(split); if (!rows.length) return o;
    const numeric = r => r.slice(1).some(x => x !== "" && Number.isFinite(+x.replace(/[^\d.eE+-]/g, "")));
    if (!numeric(rows[0]) || rows.length === 1) { o.head = rows[0]; o.rows = rows.slice(1); } else { o.head = rows[0].map((x, i) => (i ? IT("em.series", "Series {n}", { n: i }) : "")); o.rows = rows; }
    o.rows = o.rows.slice(0, 200).map(r => [r[0] || ""].concat(r.slice(1, o.head.length).map(x => { const n = parseFloat(String(x).replace(/[^\d.eE+-]/g, "")); return Number.isFinite(n) ? n : 0; })));
    return o;
  }
  /** A chart as SVG: bar, line or pie, with axes, a legend and labelled values. */
  function chartSvg(c) {
    if (!c.rows.length) return `<p class="muted">${esc(IT("em.chartEmpty", "Add rows: a label, then numbers (first row: column names)."))}</p>`;
    const series = c.head.slice(1); const W0 = 560, H0 = 300, L = 44, B = 46, T = c.title ? 28 : 12, R = 12;
    let h = `<svg class="dxe-svg dxe-chart" viewBox="0 0 ${W0} ${H0}" role="img" aria-label="${esc(c.title || IT("em.chart", "Chart"))}">${c.title ? `<text x="${W0 / 2}" y="18" text-anchor="middle" class="dxe-ct">${esc(c.title)}</text>` : ""}`;
    if (c.type === "pie") {
      const vals = c.rows.map(r => Math.max(0, r[1] || 0)); const tot = vals.reduce((a, b) => a + b, 0) || 1; let a0 = -Math.PI / 2; const cx = 160, cy = (H0 + T) / 2, rr = Math.min(120, (H0 - T - 10) / 2);
      vals.forEach((v, i) => { const a1 = a0 + v / tot * Math.PI * 2; const large = a1 - a0 > Math.PI ? 1 : 0; const p = (a) => `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`; h += vals.length === 1 ? `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="${PAL[0]}"/>` : `<path d="M${cx} ${cy}L${p(a0)}A${rr} ${rr} 0 ${large} 1 ${p(a1)}z" fill="${PAL[i % PAL.length]}"><title>${esc(c.rows[i][0])}: ${v}</title></path>`; a0 = a1; });
      c.rows.slice(0, 12).forEach((r, i) => { h += `<rect x="320" y="${T + 10 + i * 20}" width="12" height="12" fill="${PAL[i % PAL.length]}"/><text x="338" y="${T + 20 + i * 20}" class="dxe-cl">${esc(String(r[0]).slice(0, 28))} (${Math.round(vals[i] / tot * 100)}%)</text>`; });
      return h + "</svg>";
    }
    const max = Math.max(1e-9, ...c.rows.flatMap(r => r.slice(1))), min = Math.min(0, ...c.rows.flatMap(r => r.slice(1)));
    const pw = W0 - L - R, ph = H0 - T - B; const y = v => T + ph - (v - min) / (max - min) * ph;
    for (let k = 0; k <= 4; k++) { const v = min + (max - min) * k / 4; h += `<line x1="${L}" x2="${W0 - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="dxe-grid"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="dxe-cl">${+v.toFixed(2)}</text>`; }
    const n = c.rows.length; const step = pw / n;
    c.rows.forEach((r, i) => { h += `<text x="${(L + step * i + step / 2).toFixed(1)}" y="${H0 - B + 16}" text-anchor="middle" class="dxe-cl">${esc(String(r[0]).slice(0, 14))}</text>`; });
    if (c.type === "line") series.forEach((s, k) => { const pts = c.rows.map((r, i) => `${(L + step * i + step / 2).toFixed(1)},${y(r[k + 1] || 0).toFixed(1)}`); h += `<polyline points="${pts.join(" ")}" fill="none" stroke="${PAL[k % PAL.length]}" stroke-width="2"/>` + pts.map((pt, i) => `<circle cx="${pt.split(",")[0]}" cy="${pt.split(",")[1]}" r="3" fill="${PAL[k % PAL.length]}"><title>${esc(c.rows[i][0])}: ${c.rows[i][k + 1]}</title></circle>`).join(""); });
    else { const bw = step * 0.8 / Math.max(1, series.length); c.rows.forEach((r, i) => series.forEach((s, k) => { const v = r[k + 1] || 0; const x = L + step * i + step * 0.1 + bw * k; h += `<rect x="${x.toFixed(1)}" y="${Math.min(y(v), y(0)).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${Math.abs(y(v) - y(0)).toFixed(1)}" fill="${PAL[k % PAL.length]}"><title>${esc(r[0])} · ${esc(s)}: ${v}</title></rect>`; })); }
    if (series.length > 1) series.slice(0, 8).forEach((s, k) => { h += `<rect x="${L + k * 110}" y="${H0 - 16}" width="10" height="10" fill="${PAL[k % PAL.length]}"/><text x="${L + k * 110 + 14}" y="${H0 - 7}" class="dxe-cl">${esc(String(s).slice(0, 14))}</text>`; });
    return h + "</svg>";
  }
  AFE.registerPreview("chart", (el, code) => { try { el.innerHTML = chartSvg(chartParse(code)); } catch (e) { el.innerHTML = `<span class="muted">${esc(IT("em.chartErr", "This chart can't be drawn."))}</span>`; } });
  AFE.registerBlockMenu((st, blk) => (blk.tagName === "TABLE" ? [{ icon: "📊", label: IT("em.fromTable", "Chart from table"), run: (s, b) => {
    const rows = [...b.querySelectorAll("tr")].map(tr => [...tr.children].map(td => td.textContent.replace(/[,\n]/g, " ").trim()));
    const md = "```chart\ntype: bar\n" + rows.map(r => r.join(", ")).join("\n") + "\n```";
    const t = document.createElement("template"); t.innerHTML = AFE.mdToHtml(md); b.after(...t.content.childNodes); AFE.commit(s); W.charted = (W.charted || 0) + 1;
  } }] : []));

  /* ---------- drawings ---------- */
  const COLORS = ["#2b2b2b", "#d1495b", "#2e86ab", "#3c9d5d", "#e8a33d", "#8e6cc0"];
  const num = (v, lo, hi) => { const n = +v; return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n * 10) / 10)) : lo; };
  const col = c => (COLORS.includes(c) ? c : COLORS[0]);
  /** A ```drawing block's JSON as a drawing {w, h, items}, sizes and every item checked (unknown fields dropped). */
  function drawParse(md) {
    const body = String(md || "").replace(/^\s*```drawing\s*\n?/, "").replace(/\n?```\s*$/, "");
    const o = SafeJSON.or(body || "{}", {}, { maxBytes: 4194304, maxDepth: 16 }) || {};
    const w = num(o.w || 640, 100, 2000), h = num(o.h || 360, 60, 2000);
    const items = (Array.isArray(o.items) ? o.items : []).slice(0, 2000).map(it => {
      if (!it || typeof it !== "object") return null;
      const c = col(it.c), sw = num(it.sw || 2, 1, 20);
      if (it.t === "path") return { t: "path", c, sw, d: (Array.isArray(it.d) ? it.d : []).slice(0, 4000).map(p => [num(p[0], -50, w + 50), num(p[1], -50, h + 50)]) };
      if (it.t === "rect" || it.t === "ellipse") return { t: it.t, c, sw, x: num(it.x, -50, w), y: num(it.y, -50, h), w: num(it.w, 0, w + 50), h: num(it.h, 0, h + 50) };
      if (it.t === "arrow") return { t: "arrow", c, sw, x1: num(it.x1, -50, w + 50), y1: num(it.y1, -50, h + 50), x2: num(it.x2, -50, w + 50), y2: num(it.y2, -50, h + 50) };
      if (it.t === "text") return { t: "text", c, x: num(it.x, 0, w), y: num(it.y, 0, h), s: String(it.s || "").slice(0, 200), fs: num(it.fs || 16, 8, 72) };
      return null;
    }).filter(Boolean);
    return { v: 1, w, h, items };
  }
  /** One drawing item (path, arrow, rect, ellipse or text) as SVG. @param {object} it @param {number} k its index */
  function itemSvg(it, k) {
    if (it.t === "path") return it.d.length ? `<polyline data-k="${k}" points="${it.d.map(p => p.join(",")).join(" ")}" fill="none" stroke="${it.c}" stroke-width="${it.sw}" stroke-linecap="round" stroke-linejoin="round"/>` : "";
    if (it.t === "rect") return `<rect data-k="${k}" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="4" fill="none" stroke="${it.c}" stroke-width="${it.sw}"/>`;
    if (it.t === "ellipse") return `<ellipse data-k="${k}" cx="${it.x + it.w / 2}" cy="${it.y + it.h / 2}" rx="${it.w / 2}" ry="${it.h / 2}" fill="none" stroke="${it.c}" stroke-width="${it.sw}"/>`;
    if (it.t === "arrow") return `<line data-k="${k}" x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" stroke="${it.c}" stroke-width="${it.sw}" marker-end="url(#dxe-dah)"/>`;
    if (it.t === "text") return `<text data-k="${k}" x="${it.x}" y="${it.y}" fill="${it.c}" font-size="${it.fs}">${esc(it.s)}</text>`;
    return "";
  }
  /** A drawing as SVG (with the arrowhead marker). */
  const drawSvg = d => `<svg class="dxe-svg dxe-draw" viewBox="0 0 ${d.w} ${d.h}" role="img" aria-label="${esc(IT("em.drawingL", "Drawing"))}"><defs><marker id="dxe-dah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs><rect width="${d.w}" height="${d.h}" class="dxe-draw-bg"/>${d.items.map(itemSvg).join("")}</svg>`;
  const drawMd = d => "```drawing\n" + JSON.stringify(d) + "\n```";
  AFE.registerBlock({ id: "drawing", fence: "drawing", render: (md, mode) => drawSvg(drawParse(md)) + (mode === "edit" ? `<button type="button" class="btn sm dxe-draw-edit">${esc(IT("em.editDrawing", "Edit drawing"))}</button>` : "") });
  /* the drawing editor (modal canvas) */
  const DS = { d: null, tool: "pen", c: COLORS[0], undo: [], el: null, st: null, cur: null };
  /** Open the drawing editor for a ```drawing block: tools, colours, undo, and Save writes the block back. */
  function openDrawing(blockEl) {
    const ed = blockEl.closest(".afe-ed"); DS.st = ed ? AFE.state(ed) : null; DS.el = blockEl; DS.d = drawParse(blockEl.dataset.md || ""); DS.undo = []; DS.tool = "pen";
    openModal(`<div class="dxe-de"><h2>${esc(IT("em.editDrawing", "Edit drawing"))}</h2><div class="dxe-tools" role="toolbar">${[["pen", "✎", IT("em.tPen", "Pen")], ["rect", "▭", IT("em.tRect", "Rectangle")], ["ellipse", "◯", IT("em.tEllipse", "Ellipse")], ["arrow", "➝", IT("em.tArrow", "Arrow")], ["text", "T", IT("em.tText", "Text")], ["erase", "⌫", IT("em.tErase", "Eraser")]].map(([t, i, l]) => `<button type="button" class="btn sm dxe-tool ${t === "pen" ? "on" : ""}" data-act="dxe-tool" data-v="${t}" title="${esc(l)}" aria-label="${esc(l)}">${i}</button>`).join("")}<span class="dxe-sep"></span>${COLORS.map((c, i) => `<button type="button" class="dxe-col ${i ? "" : "on"}" data-act="dxe-col" data-v="${c}" style="background:${c}" aria-label="${esc(IT("em.colour", "Colour {n}", { n: i + 1 }))}"></button>`).join("")}<span class="dxe-sep"></span><button type="button" class="btn sm" data-act="dxe-undo">${esc(IT("em.undo", "Undo"))}</button><button type="button" class="btn sm" data-act="dxe-clear">${esc(IT("em.clear", "Clear"))}</button></div><input class="ctl dxe-text" id="dxe-text" placeholder="${esc(IT("em.textPh", "Text to place (then click the drawing)"))}" hidden><div class="dxe-stage">${drawSvg(DS.d)}</div><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("em.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="dxe-save">${esc(IT("em.save", "Save drawing"))}</button></div></div>`);
    const m = $1("#modalWrap .modal"); if (m) m.classList.add("dxe-modal");
    bindStage();
  }
  W.openDrawing = openDrawing;
  function redraw() { const stage = $1("#modalWrap .dxe-stage"); if (stage) { stage.innerHTML = drawSvg(DS.d); bindStage(); } }
  /** The drawing-space point of a pointer event on the drawing stage (clamped a little past the edges). */
  function pt(svg, e) { const r = svg.getBoundingClientRect(); return [num((e.clientX - r.left) / r.width * DS.d.w, -50, DS.d.w + 50), num((e.clientY - r.top) / r.height * DS.d.h, -50, DS.d.h + 50)]; }
  /** The drawing stage's pointer handling: draw with the current tool (pen, arrow, box, ellipse, text) or erase. */
  function bindStage() {
    const svg = $1("#modalWrap .dxe-stage svg"); if (!svg) return;
    svg.addEventListener("pointerdown", e => {
      e.preventDefault(); const p = pt(svg, e);
      if (DS.tool === "erase") { const k = e.target.dataset && e.target.dataset.k; if (k != null) { DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items.splice(+k, 1); redraw(); } return; }
      if (DS.tool === "text") { const s = ($1("#dxe-text") || {}).value || ""; if (!s.trim()) { toast(IT("em.textFirst", "Type the text above first.")); return; } DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items.push({ t: "text", c: DS.c, x: p[0], y: p[1], s: s.trim().slice(0, 200), fs: 18 }); redraw(); return; }
      DS.undo.push(JSON.stringify(DS.d.items));
      DS.cur = DS.tool === "pen" ? { t: "path", c: DS.c, sw: 2.5, d: [p] } : DS.tool === "arrow" ? { t: "arrow", c: DS.c, sw: 2, x1: p[0], y1: p[1], x2: p[0], y2: p[1] } : { t: DS.tool, c: DS.c, sw: 2, x: p[0], y: p[1], w: 0, h: 0, ox: p[0], oy: p[1] };
      DS.d.items.push(DS.cur); svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener("pointermove", e => {
      if (!DS.cur) return; const p = pt(svg, e); const c = DS.cur;
      if (c.t === "path") { const l = c.d[c.d.length - 1]; if (Math.hypot(l[0] - p[0], l[1] - p[1]) > 1.5) c.d.push(p); }
      else if (c.t === "arrow") { c.x2 = p[0]; c.y2 = p[1]; }
      else { c.x = Math.min(c.ox, p[0]); c.y = Math.min(c.oy, p[1]); c.w = Math.abs(p[0] - c.ox); c.h = Math.abs(p[1] - c.oy); }
      const k = DS.d.items.length - 1; const old = svg.querySelector(`[data-k="${k}"]`); const t = document.createElementNS("http://www.w3.org/2000/svg", "g"); t.innerHTML = itemSvg(c, k); const nw = t.firstChild; if (old && nw) old.replaceWith(nw); else if (nw) svg.appendChild(nw);
    });
    const end = () => { if (!DS.cur) return; const c = DS.cur; delete c.ox; delete c.oy; DS.cur = null; if ((c.t === "rect" || c.t === "ellipse") && (c.w < 3 || c.h < 3)) DS.d.items.pop(); redraw(); };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  }
  ACT["dxe-tool"] = (el, e, c) => { DS.tool = c.v; $all("#modalWrap .dxe-tool").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); const t = $1("#dxe-text"); if (t) { t.hidden = c.v !== "text"; if (!t.hidden) t.focus(); } };
  ACT["dxe-col"] = (el, e, c) => { DS.c = col(c.v); $all("#modalWrap .dxe-col").forEach(b => b.classList.toggle("on", b.dataset.v === c.v)); };
  ACT["dxe-undo"] = () => { const u = DS.undo.pop(); if (u) { DS.d.items = JSON.parse(u); redraw(); } };
  ACT["dxe-clear"] = () => { DS.undo.push(JSON.stringify(DS.d.items)); DS.d.items = []; redraw(); };
  ACT["dxe-save"] = () => {
    const md = drawMd(drawParse(JSON.stringify(DS.d)));
    closeModal();
    if (DS.el && DS.el.isConnected && DS.st) { AFE.replaceBlock(DS.st, DS.el, md); W.saved = (W.saved || 0) + 1; }
  };
  document.addEventListener("click", e => { const b = e.target.closest && e.target.closest(".dxe-draw-edit"); if (!b) return; e.preventDefault(); e.stopPropagation(); openDrawing(b.closest(".afe-ext")); }, true);

  /* ---------- slash items ---------- */
  const insertMd = (st, md) => AFE.insertHTML(st, AFE.mdToHtml(md));
  /** The Embed dialog: paste a link from one of the providers (inserted as an embed line at editor st). @param {object} st @param {string} [hint] */
  function embedAsk(st, hint) {
    W.askSt = st;
    openModal(`<form class="stack" data-form="dxe-embed"><h2>${esc(IT("em.title", "Embed"))}</h2><p class="sub">${esc(hint || IT("em.sub", "Paste an address from YouTube, Vimeo, Loom, Figma, Google Maps, OpenStreetMap, Spotify, CodePen or GitHub. Other pages become a link card."))}</p><input class="ctl" name="url" id="dxe-url" type="url" placeholder="https://" required aria-label="${esc(IT("em.url", "Address"))}"><input class="ctl" name="title" placeholder="${esc(IT("em.titlePh", "Title (optional)"))}" aria-label="${esc(IT("em.titleL", "Title"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("em.cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("em.insert", "Insert"))}</button></div></form>`);
    setTimeout(() => { const i = $1("#dxe-url"); if (i) i.focus(); }, 30);
  }
  ACT["form:dxe-embed"] = f => {
    const url = f.url.value.trim(); const title = f.title.value.trim().replace(/[\]\n]/g, ""); const st = W.askSt; closeModal(); if (!st || !/^https:\/\//.test(url)) { if (url) toast(IT("em.https", "Only https addresses can be embedded.")); return; }
    const p = providerOf(url); insertMd(st, p ? `[${title || p.name}](${url} "embed")` : `[${title || url}](${url} "card")`);
  };
  [["dxe-embed", IT("em.title", "Embed"), "embed iframe video map youtube vimeo loom figma github spotify codepen", "▶"], ["dxe-youtube", "YouTube", "video youtube", "▶"], ["dxe-figma", "Figma", "design figma", "◈"], ["dxe-map", IT("em.map", "Map"), "map google openstreetmap location", "🗺"], ["dxe-github", "GitHub", "github repo gist issue", "⌥"]].forEach(([sid, label, kw, icon]) => AFE.registerSlash({ id: sid, label, keywords: kw, icon, run: st => embedAsk(st) }));
  AFE.registerSlash({ id: "dxe-dot", label: () => IT("em.dot", "Graphviz diagram"), keywords: "graphviz dot graph diagram flow", icon: "⎔", run: st => insertMd(st, "```dot\ndigraph {\n  Idea -> Draft -> Review -> Done\n  Review -> Draft [label=\"changes\"]\n}\n```") });
  AFE.registerSlash({ id: "dxe-chart", label: () => IT("em.chart", "Chart"), keywords: "chart bar line pie graph data csv", icon: "📊", run: st => insertMd(st, "```chart\ntype: bar\ntitle: " + IT("em.sampleT", "Tasks done") + "\n" + IT("em.sampleH", "Week, Done") + "\nW1, 4\nW2, 7\nW3, 5\n```") });
  AFE.registerSlash({ id: "dxe-drawing", label: () => IT("em.drawingL", "Drawing"), keywords: "draw sketch whiteboard excalidraw pen", icon: "✎", run: st => { const el = AFE.insertHTML(st, AFE.mdToHtml(drawMd({ v: 1, w: 640, h: 320, items: [] }))); if (el && el.classList && el.classList.contains("afe-ext")) setTimeout(() => openDrawing(el), 30); } });

  addStyle(`
  .afe-ext{margin:6px 0;min-width:0}
  .dxe-embed{border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface-2)}
  .dxe-box{position:relative;width:100%;height:0}.dxe-box[style*="height:"]{height:auto}
  .dxe-box iframe,.dxe-ph{position:absolute;inset:0;width:100%;height:100%;border:0}
  .dxe-box[style*="height:"] iframe,.dxe-box[style*="height:"] .dxe-ph{position:static;height:inherit;min-height:152px}
  .dxe-ph{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;text-align:center}
  .dxe-why{font-size:12px;max-width:420px}.dxe-open{font-size:12px;overflow-wrap:anywhere}
  .dxe-card{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:10px;padding:10px 12px;color:inherit;text-decoration:none;background:var(--surface)}
  .dxe-card:hover{background:var(--surface-2)}.dxe-card-t{display:flex;flex-direction:column;min-width:0}.dxe-card-t b,.dxe-card-t span{overflow:hidden;text-overflow:ellipsis}
  .dxe-gh-ic{width:34px;height:34px;border-radius:8px;background:var(--fg);color:var(--bg);display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex:none}
  .dxe-lp-d{font-size:12px;white-space:normal}
  .afe-pv{margin-top:6px;overflow-x:auto;color:var(--fg)}.dxe-svg{max-width:100%;height:auto;display:block}
  .dxe-node rect,.dxe-node ellipse,.dxe-node circle,.dxe-node path{fill:var(--surface);stroke:currentColor;stroke-width:1.3}
  .dxe-svg text{fill:currentColor;font:13px var(--f-body,system-ui)}.dxe-el,.dxe-cl{font-size:11px!important;fill:var(--muted)!important}.dxe-ct{font-weight:600;font-size:14px!important}
  .dxe-grid{stroke:var(--line);stroke-width:1}
  .dxe-draw{border:1px solid var(--line);border-radius:8px;background:#fff}.dxe-draw-bg{fill:#fff}.afe-ext-drawing .btn{margin-top:4px}
  .modal.dxe-modal{max-width:min(900px,96vw);width:96vw}
  .dxe-tools{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:8px}.dxe-tool.on{background:var(--accent-soft);color:var(--accent)}
  .dxe-col{width:22px;height:22px;border-radius:50%;border:2px solid transparent}.dxe-col.on{border-color:var(--fg)}.dxe-sep{width:8px}
  .dxe-stage svg{touch-action:none;cursor:crosshair;width:100%}.dxe-text{margin-bottom:6px}
  .dxe-kroki{max-width:100%;background:#fff;border-radius:6px}
  `);
  return Object.assign(W, { dot: { parse: dotParse, svg: dotSvg }, chart: { parse: chartParse, svg: chartSvg }, drawing: { parse: drawParse, svg: drawSvg, md: drawMd, open: openDrawing }, kroki, load, fillCards });
})();
const DXE = DocsEmbeds;
