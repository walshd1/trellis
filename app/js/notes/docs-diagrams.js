/* Built-in diagram renderers of js/notes/docs-embeds.js (prefix dxe), loaded on first use: lzJS("notes/docs-diagrams") when a
 * page or preview first shows a ```dot / ```graphviz or ```chart block. The Graphviz DOT subset (parse, layered layout, SVG) and
 * the charts (bar, line, pie from CSV / TSV / pipe rows). docs-embeds.js keeps the previews' registrations, Kroki, the slash
 * items and "Chart from table", hands this file IT and esc as DocsEmbeds._h and reads DocsEmbeds._dg.
 * Tests: test/docs-embeds.smoke.js (DXE-xx). */
"use strict";
(() => {
  const { IT, esc } = DocsEmbeds._h;
  /* ---------- Graphviz DOT (subset) ---------- */
  function dotParse(src) {
    const s = String(src || "").replace(/\/\*(?<!(?<!\*)\/\*(?!\/)(?:(?!\*\/)[\s\S])*?(?<!\*)\/\*(?!\/))[\s\S]*?\*\//g, "").replace(/(^|\n(?<!\n\s*?\n))\s*(\/\/|#)[^\n]*/g, "$1");
    const g = { directed: /^\s*(strict\s+)?digraph\b/i.test(s), lr: /rankdir\s*=\s*"?(LR|RL)"?/i.test(s), nodes: new Map(), edges: [] };
    const body = (/\{(?<!\{[\s\S]*?\{)([\s\S]*)\}/.exec(s) || [null, s])[1];
    const attrs = a => { const o = {}; String(a || "").replace(/(?<![A-Za-z_])([A-Za-z_]+)\s*=\s*("([^"\\]|\\.)*"|[^,\];\s]+)/g, (m, k, v) => { o[k.toLowerCase()] = v.replace(/^"|"$/g, "").replace(/\\n/g, "\n").replace(/\\"/g, '"'); return m; }); return o; };
    const node = (n, a) => { n = n.replace(/^"|"$/g, ""); if (!n || /^(graph|node|edge|subgraph|digraph|strict)$/i.test(n)) return null; const cur = g.nodes.get(n) || { id: n, label: n, shape: "box" }; if (a) { if (a.label != null) cur.label = a.label; if (a.shape) cur.shape = a.shape.toLowerCase(); } g.nodes.set(n, cur); return cur; };
    body.split(/;|\n/).forEach(st => {
      st = st.trim(); if (!st || /^(rankdir|graph|node|edge|label|size|ratio|splines|bgcolor|fontname|fontsize|compound)\b/i.test(st) || /^subgraph\b/i.test(st) || /^[{}]$/.test(st)) return;
      const am = /\[(?<!\[[\s\S]*?\[)([\s\S]*)\]\s*$/.exec(st); const a = am ? attrs(am[1]) : null; const core = am ? st.slice(0, am.index).trim() : st;
      const parts = core.split(/(?:(?<!\s)\s+)?(->|--)\s*/).filter((x, i) => i % 2 === 0).map(x => x.trim().replace(/^\{|\}$/g, "").trim()).filter(Boolean);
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
  const PAL = ["#4f7cac", "#e07a5f", "#81b29a", "#f2cc8f", "#9b72aa", "#5fa8d3", "#c46b6b", "#6c757d"];
  /** A ```chart block's text as {type, title, head, rows} (a type / title line, then label and numbers per row, the first row naming the columns). */
  function chartParse(src) {
    const o = { type: "bar", title: "", head: [], rows: [] };
    const lines = String(src || "").split("\n").map(l => l.trim()).filter(Boolean);
    const data = [];
    lines.forEach(l => { const m = /^(type|title)\s*:\s*(?!\s)(.*)$/i.exec(l); if (m && !data.length) { if (m[1].toLowerCase() === "type" && /^(bar|line|pie)$/i.test(m[2].trim())) o.type = m[2].trim().toLowerCase(); else if (m[1].toLowerCase() === "title") o.title = m[2].trim(); return; } if (/^\|?\s*:?-{3,}/.test(l)) return; data.push(l); });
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
  DocsEmbeds._dg = { dotParse, dotSvg, chartParse, chartSvg };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/notes/docs-embeds.js until 2026-12).
addStyle(`
  .dxe-node rect,.dxe-node ellipse,.dxe-node circle,.dxe-node path{fill:var(--surface);stroke:currentColor;stroke-width:1.3}
  .dxe-el,.dxe-cl{font-size:11px!important;fill:var(--muted)!important}
  .dxe-ct{font-weight:600;font-size:14px!important}
  .dxe-grid{stroke:var(--line);stroke-width:1}
`);
