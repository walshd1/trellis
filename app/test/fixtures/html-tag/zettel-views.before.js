/* Fixture for app/test/html-tag.smoke.js (HT-25): js/notes/zettel-views.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the
 * same markup. Never loaded by the app. The original header follows. */
/* Slip-box views (prefix zk; the Lazy group "zkview" of js/notes/zettel.js). Tests: test/zettel.smoke.js (ZK-xx).
 * Split out of js/notes/zettel.js for the start-up weight: the graph (canvas, force-directed layout, colour groups), the
 * slip box's tabs and their bodies (BODY.zk: notes, inbox, graph, sequences, review, tags), the note page's head, panel and
 * [[link]] chips (the body:afp-page layer zettel.js keeps in its place calls ZK._page), the live word count, hover previews,
 * the kept editor selection and every slip-box ACT handler. The notes model, the link index, import / export, routes, the
 * sidebar, task rows, the drawer section, Settings, the palette and the keys stay at start-up in zettel.js, which hands
 * this file its private helpers as ZK._h. Loads at boot while Zettelkasten mode is on (in any workspace), else on first use. */
"use strict";
(() => {
  const { $q, $qa, ATT_MAX, C, G, IT, IW, SORTS, TYPES, TYPE_COL, W, addToBox, backlinks, cfg, createNote, dot, exportZip, extOf, extra, firstLine, gui, hiddenPath, importFiles, index, isNote, isNoteFile, ixDirty, lineToTask, linkMention, linkText, merge, newRelated, noOutgoing, noteRow, noteTasks, on, openNote, orphans, plainR, prevAttr, randomNote, search, setCfg, setType, setZk, sortList, tagTree, taskLines, titleOf, tree, treeParent, typeChip, typeLabel, typeOf, unlinked, unrevisited, words } = ZK._h;
  /** A stable colour for a string (tag or cluster) from the palette. */
  const hashCol = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; const P = typeof PALETTE !== "undefined" ? PALETTE : ["#2C6A55", "#3570C6", "#8E5BB5", "#C2477A", "#CF3E33", "#DA7B12"]; return P[h % P.length]; };
  /* Colour groups by search (FULL-ZETTELKASTEN 50, as Obsidian's graph groups): each group is a slip-box search
     ("tag:ai", "type:literature", words …) with a colour, kept in settings.zk.gGroups (synced); a note takes the colour of the
     first group it matches, else grey. */
  const GREY = "#8A8F98";
  const gGroups = () => (Array.isArray(cfg().gGroups) ? cfg().gGroups : []).filter(g => g && typeof g.q === "string");
  /** A note → its colour under the query groups (each group's search runs once per graph build). */
  function queryColours() {
    const sets = gGroups().filter(g => g.q.trim()).map(g => { let ids = new Set(); try { ids = new Set(W.search(g.q).map(p => p.id)); } catch (e) { /* a bad query matches nothing */ } return { ids, color: /^#[0-9a-f]{6}$/i.test(g.color || "") ? g.color : hashCol(g.q) }; });
    return p => { const g = sets.find(x => x.ids.has(p.id)); return g ? g.color : GREY; };
  }
  /** The group editor shown under the graph bar when colouring by search. */
  const groupsHTML = () => `<div class="zk-ggroups" role="group" aria-label="${esc(IW("gGroups", "Colour groups"))}">${gGroups().map((g, i) => `<div class="zk-ggrp"><input type="color" class="zk-gcol" data-act-change="zk-gg-col" data-v="${i}" value="${esc(/^#[0-9a-f]{6}$/i.test(g.color || "") ? g.color : hashCol(g.q))}" aria-label="${esc(IW("gGroupCol", "Group colour"))}"><input type="search" class="ctl sm" data-act-change="zk-gg-q" data-v="${i}" value="${esc(g.q)}" placeholder="${esc(IW("gGroupPh", "Search, e.g. tag:ai or type:literature"))}" aria-label="${esc(IW("gGroupQ", "Group search"))}"><button type="button" class="icon-btn sm" data-act="zk-gg-del" data-v="${i}" aria-label="${esc(IW("gGroupDel", "Remove group"))}">×</button></div>`).join("")}<button type="button" class="btn sm" data-act="zk-gg-add">${esc(IW("gGroupAdd", "Add colour group"))}</button><span class="muted zk-small">${esc(IW("gGroupHelp", "A note takes the colour of the first group it matches."))}</span></div>`;
  const setGroups = list => { setCfg({ gGroups: list.slice(0, 20) }); renderBody(); };
  ACT["zk-gg-add"] = () => setGroups(gGroups().concat([{ q: "", color: hashCol(String(gGroups().length + 1)) }]));
  ACT["zk-gg-del"] = el => setGroups(gGroups().filter((g, i) => i !== +el.dataset.v));
  ACT["zk-gg-q"] = el => setGroups(gGroups().map((g, i) => (i === +el.dataset.v ? Object.assign({}, g, { q: String(el.value || "").slice(0, 200) }) : g)));
  ACT["zk-gg-col"] = el => setGroups(gGroups().map((g, i) => (i === +el.dataset.v ? Object.assign({}, g, { color: el.value }) : g)));
  /** Graph data for the current filters: {nodes:[{p, color}], edges:[[a,b]]}; a local graph keeps the centre note and depth 1–2. */
  function graphData() {
    if (G.mode === "all") return W.objGraph ? W.objGraph(gui()) : { nodes: [], edges: [], bi: [], center: null };
    const ix = index(); const u = gui(); const offT = TYPES.filter(t => u.types[t] === false);
    let list = ix.ns.filter(p => !offT.includes(typeOf(p)));
    if (u.tag) list = list.filter(p => (ix.tags.get(p.id) || []).some(t => t === u.tag || t.startsWith(u.tag + "/")));
    if (u.orphans === false) list = list.filter(p => ix.out.get(p.id).size || ix.inn.get(p.id).size);
    const gq = String(u.q || "").trim().toLowerCase(); const c0 = u.center && ix.byPid.get(u.center);
    if (gq) list = list.filter(p => (c0 && p === c0) || (p.zk.id + " " + titleOf(p) + " " + (ix.tags.get(p.id) || []).map(t => "#" + t).join(" ")).toLowerCase().includes(gq));
    let keep = new Set(list.map(p => p.id));
    const c = u.center && ix.byPid.get(u.center);
    if (c) {
      const near = new Set([c.id]); let front = [c.id];
      for (let d = 0; d < Math.max(1, Math.min(5, Math.round(+u.depth) || 1)); d++) { const nx = []; front.forEach(id => { [...ix.out.get(id), ...ix.inn.get(id)].forEach(q => { if (!near.has(q) && keep.has(q)) { near.add(q); nx.push(q); } }); }); front = nx; }
      keep = near;
    }
    const nodes = ix.ns.filter(p => keep.has(p.id)); const at = new Map(nodes.map((p, i) => [p.id, i])); const edges = []; const seen = new Map();
    // edges[k] = [from, to] in link direction; bi[k]: the notes link both ways (arrows at both ends)
    const bi = []; nodes.forEach((p, i) => ix.out.get(p.id).forEach(q => { const j = at.get(q); if (j == null) return; const k = i < j ? i + ":" + j : j + ":" + i; if (!seen.has(k)) { seen.set(k, edges.length); edges.push([i, j]); bi.push(false); } else if (edges[seen.get(k)][0] !== i) bi[seen.get(k)] = true; }));
    const deg = new Array(nodes.length).fill(0); edges.forEach(([a, b]) => { deg[a]++; deg[b]++; });
    const qc = u.color === "query" ? queryColours() : null;
    return { nodes: nodes.map((p, i) => ({ p, deg: deg[i], color: qc ? qc(p) : u.color === "tag" ? ((ix.tags.get(p.id) || [])[0] ? hashCol((ix.tags.get(p.id) || [])[0].split("/")[0]) : "#8A8F98") : TYPE_COL[typeOf(p)] })), edges, bi, center: c ? c.id : null };
  }
  /** Lay out the graph (force-directed, cached per node set and settings) → {nodes, edges, x, y}. */
  function computeGraph() {
    const d = graphData(); const u = gui(); const lo = { rep: +u.rep || 1, dist: +u.dist || 1 };
    const key = d.nodes.map(n => n.p.id).join(",") + "|" + d.edges.length + "|" + d.center + "|" + lo.rep + "|" + lo.dist;
    if (G.cache && key === G.key) { G.cache.nodes = d.nodes; G.cache.bi = d.bi; return G.cache; }
    const prev = G.cache ? new Map(G.cache.nodes.map((n, i) => [n.p.id, [G.cache.x[i], G.cache.y[i]]])) : null;
    const relayout = G.cache && G.lo && (G.lo.rep !== lo.rep || G.lo.dist !== lo.dist); G.lo = lo; if (relayout) G.pins = new Map();
    const init = prev && !relayout ? d.nodes.map(n => (G.pins && G.pins.get(n.p.id)) || prev.get(n.p.id)) : null;
    const pin = L => { if (G.pins && G.pins.size) d.nodes.forEach((n, i) => { const q = G.pins.get(n.p.id); if (q) { L.x[i] = q[0]; L.y[i] = q[1]; } }); return L; }; // dragged notes stay where they were put
    // wave 11: a large graph is laid out in a worker (1.6 s for 5,000 notes would freeze the page); a quick
    // provisional layout shows at once and the canvas redraws when the worker answers
    if (d.nodes.length > 600 && typeof W11P !== "undefined" && typeof W11P.layoutAsync === "function") {
      const t0 = performance.now(); const L0 = pin(C.layout(d.nodes.length, d.edges, Object.assign({ init, iterations: 8 }, lo))); W.perf.layout = performance.now() - t0;
      G.cache = Object.assign(d, { x: L0.x, y: L0.y, pending: true }); G.key = key;
      W11P.layoutAsync(C.layout, d.nodes.length, d.edges, Object.assign({ init }, lo)).then(L => {
        if (!L || G.key !== key || !G.cache) return; pin(L); G.cache.x = L.x; G.cache.y = L.y; G.cache.pending = false; G.viewKey = ""; W.perf.layoutAsync = L.ms;
        const cv = $q("#zk-canvas"); if (cv) drawGraph(cv);
      });
      return G.cache;
    }
    const t0 = performance.now(); const L = pin(C.layout(d.nodes.length, d.edges, Object.assign({ init }, lo))); W.perf.layout = performance.now() - t0;
    G.cache = Object.assign(d, { x: L.x, y: L.y }); G.key = key; return G.cache;
  }
  const cssVar = (n, fb) => { try { return getComputedStyle(document.body).getPropertyValue(n).trim() || fb; } catch (e) { return fb; } };
  /** The scale and offset that fit the laid-out graph into a w × h canvas. */
  function fitView(g, w, h) {
    if (!g.nodes.length) return { s: 1, tx: w / 2, ty: h / 2 };
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < g.nodes.length; i++) { a = Math.min(a, g.x[i]); b = Math.min(b, g.y[i]); c = Math.max(c, g.x[i]); d = Math.max(d, g.y[i]); }
    const s = Math.min(4, Math.min((w - 40) / Math.max(1, c - a), (h - 40) / Math.max(1, d - b))); return { s, tx: w / 2 - ((a + c) / 2) * s, ty: h / 2 - ((b + d) / 2) * s };
  }
  /** Draw the graph on its canvas: edges, nodes sized by links, colours by type / tag / cluster, labels at enough zoom, the hovered node and its neighbours highlighted. */
  function drawGraph(cv) {
    const g = G.cache; if (!cv || !g) return; const t0 = performance.now();
    const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth || 300, h = cv.clientHeight || 300;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    if (!G.view || G.viewKey !== G.key) { G.view = fitView(g, w, h); G.viewKey = G.key; }
    const v = G.view; const x = cv.getContext("2d"); if (!x) return;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    const u = gui(); const ns = Math.max(0.3, Math.min(3, +u.size || 1)), lw = Math.max(0.3, Math.min(4, +u.link || 1)); const rad = n => Math.min(10, 3 + Math.sqrt(n.deg) * 1.4) * ns;
    x.strokeStyle = cssVar("--muted", "#888"); x.globalAlpha = g.nodes.length > 400 ? 0.25 : 0.45; x.lineWidth = lw;
    const hid = k => g.nodes[g.edges[k][0]].hub || g.nodes[g.edges[k][1]].hub; // cluster hubs (mode "all") are not drawn
    [false, true].forEach(dash => { x.beginPath(); x.setLineDash(dash ? [4, 3] : []); g.edges.forEach(([a, b], k) => { if (hid(k) || !!(g.rel && g.rel[k]) !== dash) return; x.moveTo(g.x[a] * v.s + v.tx, g.y[a] * v.s + v.ty); x.lineTo(g.x[b] * v.s + v.tx, g.y[b] * v.s + v.ty); }); x.stroke(); });
    x.setLineDash([]);
    if (u.arrows && g.edges.length <= 4000) { // arrowheads at the linked note (both ends when the notes link each other)
      x.fillStyle = cssVar("--muted", "#888"); x.beginPath();
      const head = (a, b) => { const ax = g.x[a] * v.s + v.tx, ay = g.y[a] * v.s + v.ty, bx = g.x[b] * v.s + v.tx, by = g.y[b] * v.s + v.ty; const L = Math.hypot(bx - ax, by - ay); if (L < 1) return; const ux = (bx - ax) / L, uy = (by - ay) / L; const r = rad(g.nodes[b]) + 1.5, hs = 4 + lw * 1.5; const tx = bx - ux * r, ty = by - uy * r; x.moveTo(tx, ty); x.lineTo(tx - ux * hs - uy * hs * 0.55, ty - uy * hs + ux * hs * 0.55); x.lineTo(tx - ux * hs + uy * hs * 0.55, ty - uy * hs - ux * hs * 0.55); x.closePath(); };
      g.edges.forEach(([a, b], k) => { if (hid(k)) return; head(a, b); if (g.bi && g.bi[k]) head(b, a); }); x.fill();
    }
    x.globalAlpha = 1;
    const fg = cssVar("--fg", "#222"), acc = cssVar("--accent", "#2C6A55"); const labels = u.titles !== false && (g.nodes.length <= 60 || v.s > 1.6);
    x.font = "11px " + (cssVar("--f-body", "sans-serif") || "sans-serif"); x.textAlign = "left"; x.textBaseline = "alphabetic";
    const cand = [];
    g.nodes.forEach((n, i) => {
      const sx = g.x[i] * v.s + v.tx, sy = g.y[i] * v.s + v.ty; if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) return;
      if (n.hub) return;
      const r = rad(n); x.beginPath(); x.arc(sx, sy, r, 0, Math.PI * 2); x.fillStyle = n.color; x.fill();
      if (u.icons && n.icon) { x.save(); x.font = Math.round(Math.max(10, r * 1.7)) + "px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(n.icon, sx, sy + 0.5); x.restore(); }
      const hot = n.p.id === g.center || n.p.id === G.hover; if (hot) { x.lineWidth = 2; x.strokeStyle = acc; x.stroke(); }
      if (labels || hot) cand.push({ n, sx, sy, r, pri: n.p.id === G.hover ? 2 : n.p.id === g.center ? 1 : 0 });
    });
    // Labels (wave 11 audit fix, w11s): most important first (hover, centre, then most linked); a label that would overlap one
    // already placed is skipped; long titles end in "…" (the hovered note shows its full title, also in the tooltip); every
    // label is shifted to stay inside the canvas instead of being cut at the edge.
    const fit = (t, max) => { if (x.measureText(t).width <= max) return t; let lo = 0, hi = t.length; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (x.measureText(t.slice(0, mid).trimEnd() + "…").width <= max) lo = mid; else hi = mid - 1; } return t.slice(0, lo).trimEnd() + "…"; };
    cand.sort((a, b) => b.pri - a.pri || b.n.deg - a.n.deg);
    const placed = []; const maxW = Math.max(40, Math.min(150, w - 8));
    cand.forEach(c => {
      const full = String(titleOf(c.n.p) || ""); if (!full) return;
      const t = fit(full, c.pri === 2 ? w - 8 : maxW); const tw = x.measureText(t).width;
      const x0 = Math.max(4, Math.min(c.sx - tw / 2, w - 4 - tw)), y1 = Math.min(h - 3, c.sy + c.r + 13), box = { x0: x0 - 2, x1: x0 + tw + 2, y0: y1 - 11, y1: y1 + 2 };
      if (c.pri < 2 && placed.some(o => box.x0 < o.x1 && box.x1 > o.x0 && box.y0 < o.y1 && box.y1 > o.y0)) return;
      if (c.pri === 2) { x.fillStyle = cssVar("--surface", "#fff"); x.globalAlpha = 0.9; x.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); x.globalAlpha = 1; }
      x.fillStyle = fg; x.fillText(t, x0, y1); placed.push(Object.assign(box, { id: c.n.p.id, text: t, full }));
    });
    W.perf.labels = placed; W.perf.draw = performance.now() - t0;
  }
  /** The graph node under a canvas point, or -1. */
  function nodeAt(cv, px, py) {
    const g = G.cache, v = G.view; if (!g || !v) return -1; let best = -1, bd = 144;
    for (let i = 0; i < g.nodes.length; i++) { if (g.nodes[i].hub) continue; const dx = g.x[i] * v.s + v.tx - px, dy = g.y[i] * v.s + v.ty - py; const d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  W.graph = () => G; W.computeGraph = computeGraph; W.graphData = graphData;
  /** Screen position of a node's dot (for tests and keyboard focus). */
  W.nodePos = pid => { const g = G.cache, v = G.view; if (!g || !v) return null; const i = g.nodes.findIndex(n => n.p.id === pid); if (i < 0) return null; const cv = $q("#zk-canvas"); const r = cv.getBoundingClientRect(); return { x: r.left + g.x[i] * v.s + v.tx, y: r.top + g.y[i] * v.s + v.ty }; };
  /** Pointer, wheel and keyboard handling on the graph canvas (pan, zoom, drag a node, hover, click to open), bound once. */
  function bindCanvas(cv) {
    if (!cv || cv.dataset.zkBound) return; cv.dataset.zkBound = "1"; let drag = null;
    cv.addEventListener("pointerdown", e => { const r = cv.getBoundingClientRect(); const ni = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); drag = { x: e.clientX, y: e.clientY, tx: G.view.tx, ty: G.view.ty, moved: false, node: ni }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} });
    cv.addEventListener("pointermove", e => {
      const r = cv.getBoundingClientRect();
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true; if (!drag.moved) return;
        if (drag.node >= 0 && G.cache && G.cache.nodes[drag.node]) { // drag a note (it stays there, also when the graph is laid out again)
          const v = G.view, i = drag.node; const nx = (e.clientX - r.left - v.tx) / v.s, ny = (e.clientY - r.top - v.ty) / v.s; G.cache.x[i] = nx; G.cache.y[i] = ny;
          if (!G.pins) G.pins = new Map(); G.pins.set(G.cache.nodes[i].p.id, [nx, ny]); cv.style.cursor = "grabbing"; drawGraph(cv); return;
        }
        G.view.tx = drag.tx + dx; G.view.ty = drag.ty + dy; drawGraph(cv); return;
      }
      const i = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); const id = i >= 0 ? G.cache.nodes[i].p.id : null; if (id !== G.hover) { G.hover = id; cv.style.cursor = id ? "pointer" : "grab"; cv.title = id ? titleOf(G.cache.nodes[i].p) : ""; drawGraph(cv); }
    });
    cv.addEventListener("pointerup", e => { const d = drag; drag = null; if (!d || d.moved) return; const r = cv.getBoundingClientRect(); const i = nodeAt(cv, e.clientX - r.left, e.clientY - r.top); if (i >= 0) { const n = G.cache.nodes[i]; if (n.route) { S.search = ""; go(n.route); } else openNote(n.p.id); } });
    cv.addEventListener("wheel", e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(cv, e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    cv.addEventListener("keydown", e => { const k = e.key; const st = 40; if (k === "+" || k === "=") zoomAt(cv, 1.2); else if (k === "-") zoomAt(cv, 1 / 1.2); else if (k === "ArrowLeft") G.view.tx += st; else if (k === "ArrowRight") G.view.tx -= st; else if (k === "ArrowUp") G.view.ty += st; else if (k === "ArrowDown") G.view.ty -= st; else return; e.preventDefault(); drawGraph(cv); });
  }
  /** Zoom the graph view by a factor around a point (the centre by default). */
  function zoomAt(cv, f, px, py) { const v = G.view; if (!v) return; if (px == null) { px = (cv.clientWidth || 300) / 2; py = (cv.clientHeight || 300) / 2; } const ns = Math.max(0.02, Math.min(20, v.s * f)); const k = ns / v.s; v.tx = px - (px - v.tx) * k; v.ty = py - (py - v.ty) * k; v.s = ns; drawGraph(cv); }
  W.zoomAt = f => zoomAt($q("#zk-canvas"), f);
  window.addEventListener("resize", () => { const cv = $q("#zk-canvas"); if (cv) drawGraph(cv); });

  /* ======================================================================
     RENDERING
     ====================================================================== */
  /** A list of notes (at most lim rows, then a count of the rest). */
  const listOf = (ps, lim = 200) => (ps.length ? `<div class="list zk-list">${ps.slice(0, lim).map(p => noteRow(p)).join("")}</div>${ps.length > lim ? `<p class="muted zk-small">${esc(IT("moreN", "{count, plural, one {# more note} other {# more notes}}. Search to narrow the list.", { count: ps.length - lim }))}</p>` : ""}` : `<p class="muted zk-small">${esc(IT("none", "No notes here."))}</p>`);
  /** The slip box tabs (route, label). */
  const TABS = () => [["zk", IT("tabNotes", "Notes")], ["zk-inbox", IT("tabInbox", "Inbox")], ["zk-graph", IT("tabGraph", "Graph")], ["zk-tree", IT("tabTree", "Sequences")], ["zk-review", IT("tabReview", "Review")], ["zk-tags", IT("tabTags", "Tags")]].concat(W.tabs.map(t => [t.r, t.label()]));
  /** The slip box tab bar, with the current tab marked. */
  const tabsHTML = r => `<nav class="zk-tabs" aria-label="${esc(IT("box", "Slip box"))}">${TABS().map(([k, l]) => `<button type="button" class="zk-tab ${k === r ? "on" : ""}" data-act="nav" data-route="${k}" ${k === r ? 'aria-current="page"' : ""}>${esc(l)}</button>`).join("")}</nav>`;

  BODY.zk = m => { G.mode = m.zk === "graph" ? "all" : "notes"; if (G.mode === "all") { try { return graphBody(); } catch (e) { console.error(e); return ""; } } try { return tabsHTML(m.zk) + ({ zk: listBody, "zk-inbox": inboxBody, "zk-graph": graphBody, "zk-tree": treeBody, "zk-review": reviewBody, "zk-tags": tagsBody }[m.zk] || (W.tabs.find(t => t.r === m.zk) || {}).body || listBody)(); } catch (e) { console.error(e); return ""; } };
  bodyLayers("zk");

  /** The Notes tab: search, type and tag filters with counts, sort, and the paged result list. */
  function listBody() {
    const u = S.ui; const type = u.zkType || ""; const tag = u.zkTag || ""; const ix = index();
    const counts = {}; TYPES.forEach(t => { counts[t] = ix.ns.filter(p => typeOf(p) === t).length; });
    const seg = `<div class="seg zk-seg" role="radiogroup" aria-label="${esc(IT("type", "Type"))}"><button type="button" role="radio" aria-checked="${!type}" class="${type ? "" : "on"}" data-act="zk-ftype" data-v="">${esc(IT("allTypes", "All"))} <span class="muted">${ix.ns.length}</span></button>${TYPES.map(t => `<button type="button" role="radio" aria-checked="${type === t}" class="${type === t ? "on" : ""}" data-act="zk-ftype" data-v="${t}">${dot(t)}${esc(typeLabel(t))} <span class="muted">${counts[t]}</span></button>`).join("")}</div>`;
    const c = cfg(); const sortSel = `<span class="zk-sort"><select class="ctl sm" data-act-change="zk-sort" aria-label="${esc(IW("sortBy", "Sort notes by"))}">${[["", IW("sortDefault", "Modified (newest first)")], ["created", IW("sortCreated", "Created (newest first)")], ["id", IW("sortId", "ID")], ["title", IW("sortTitle", "Title (A–Z)")], ["links", IW("sortLinks", "Most links")]].map(([k, l]) => `<option value="${k}" ${(c.sort || "") === k ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><button type="button" class="icon-btn sm${c.sortRev ? " on" : ""}" data-act="zk-sort-rev" aria-pressed="${!!c.sortRev}" aria-label="${esc(IW("sortRev", "Reverse the order"))}" title="${esc(IW("sortRev", "Reverse the order"))}">⇅</button></span>`;
    return `<div class="zk-bar"><input id="zk-q" class="ctl" type="search" value="${esc(u.zkQ || "")}" placeholder="${esc(IW("omniPh", "Search or create a note"))}" aria-label="${esc(IW("omniAria", "Search the slip box; Enter opens the note with this title or creates it"))}" enterkeyhint="go">${sortSel}${tag ? `<button type="button" class="chip on" data-act="zk-ftag" data-v="">#${esc(tag)} ×</button>` : ""}</div>${seg}<div id="zk-results">${resultsHTML()}</div>`;
  }
  W.noteRow = noteRow;
  /* The main list pages through the whole box (wave 12, w12n): 200 rows, then "Show more" (also when it scrolls into view). */
  const PAGE = 200;
  const pageLim = () => Math.max(PAGE, +S.ui.zkLim || PAGE);
  /** The Show more button under a paged list, with how many remain. */
  const moreBox = rest => (rest > 0 ? `<div class="zk-more"><button type="button" class="btn sm" data-act="zk-more">${esc(IW("showMore", "Show {n} more", { n: Math.min(PAGE, rest) }))}</button><span class="muted zk-small">${esc(IW("moreLeft", "{count, plural, one {# more note} other {# more notes}}", { count: rest }))}</span></div>` : "");
  /** A paged list of notes (the page size grows with Show more). */
  const pagedList = ps => { W.lastList = ps; const lim = pageLim(); return ps.length ? `<div class="list zk-list">${ps.slice(0, lim).map(p => noteRow(p)).join("")}</div>${moreBox(ps.length - lim)}` : `<p class="muted zk-small">${esc(IT("none", "No notes here."))}</p>`; };
  /** "Create note “query”" (The Archive Omnibar): offered while no note has exactly this title. */
  const exactNote = q => { const t = String(q || "").trim().toLowerCase(); return t ? index().ns.find(p => String(titleOf(p)).trim().toLowerCase() === t) || null : null; };
  /** The "Create note …" button for a search that matches no note title exactly. */
  const omniHTML = q => { const t = String(q || "").trim(); if (!t || exactNote(t)) return ""; return `<button type="button" class="zk-omni" data-act="zk-omni">${ic("plus")}<span>${esc(IW("omniCreate", "Create note “{title}”", { title: t.slice(0, 200) }))}</span><kbd>Enter</kbd></button>`; };
  /** The Notes tab's results for the current search and filters (a registered results renderer may take over). */
  const resultsHTML = () => { const q = S.ui.zkQ || "", o = { type: S.ui.zkType || "", tag: S.ui.zkTag || "" }; W.lastList = null; let h = null; if (typeof window.zkResultsHTML === "function") { try { h = window.zkResultsHTML(q, o, { noteRow, lim: pageLim(), moreHTML: moreBox, sort: hits => sortList(hits, x => x.p) }); } catch (e) { console.error(e); } } return omniHTML(q) + (h != null ? h : pagedList(search(q, o))); };
  /** Enter in the search: open the note titled with the query, or create it (and open it ready to write). */
  function omni(q) {
    const t = String(q || "").trim().slice(0, 300); if (!t) return null; const ex = exactNote(t);
    if (ex) { S.ui.zkQ = ""; openNote(ex.id); return ex; }
    const p = createNote({ title: t }); S.ui.zkQ = ""; S.ui.zkLim = 0; openNote(p.id); toast(IW("omniMade", "Created “{title}”.", { title: t.slice(0, 60) }));
    setTimeout(() => { const ed = $q(`.afp-doc[data-afp-page="${CSS.escape(p.id)}"] .afp-seg [contenteditable="true"]`); if (ed) ed.focus(); }, 120); return p;
  }
  W.omni = omni; W.pageLim = pageLim; // advanced search + snippets: js/notes/search.js
  /** The Inbox tab: fleeting notes oldest first with Process / Delete, the type counts and the processing hints. */
  function inboxBody() {
    const ix = index(); const fl = ix.ns.filter(p => typeOf(p) === "fleeting").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    const counts = `<div class="zk-counts">${TYPES.map(t => `<div class="zk-count card"><b>${ix.ns.filter(p => typeOf(p) === t).length}</b><span>${dot(t)}${esc(typeLabel(t))}</span></div>`).join("")}</div>`;
    const skip = S.ui.zkSkip || []; const cur = fl.find(p => !skip.includes(p.id)) || fl[0];
    if (!cur) return counts + (typeof emptyHTML === "function" ? emptyHTML("done", IT("inboxEmpty", "Slip-box inbox is empty"), IT("inboxEmptySub", "Every fleeting note has been turned into a literature or permanent note, or let go.")) : "");
    const ageD = Math.floor((Date.now() - (cur.createdAt || Date.now())) / 864e5); const src = cur.zk.src || {};
    const srcForm = S.ui.zkLit === cur.id ? `<div class="zk-src card"><div class="zk-src-g">${SRC_FIELDS().map(([k, l]) => `<label>${esc(l)}<input class="ctl" data-zk-inbox-src="${k}" value="${esc(src[k] || "")}" ${k === "year" ? 'inputmode="numeric"' : ""}></label>`).join("")}</div><div class="row-btns"><button type="button" class="btn primary" data-act="zk-proc-lit" data-v="${esc(cur.id)}">${esc(IT("saveLit", "Save as literature note"))}</button></div></div>` : "";
    return counts + `<p class="muted zk-small">${esc(IT("inboxHelp", "Process each fleeting note within a day or two: rewrite it in your own words as a literature note (with its source) or a permanent note, file it as a structure note, or let it go."))}</p>
      <article class="card zk-proc"${prevAttr(cur)}><div class="zk-proc-h"><span class="zk-id mono">${esc(cur.zk.id)}</span><b>${esc(titleOf(cur))}</b><span class="${ageD > 2 ? "warnchip" : "chip"}">${esc(IT("ageD", "{count, plural, =0 {today} one {# day old} other {# days old}}", { count: ageD }))}</span><span class="muted zk-small">${esc(IT("leftN", "{count, plural, one {# left} other {# left}}", { count: fl.length }))}</span></div>
      <div class="zk-proc-b">${esc(plainR(cur.body).trim().slice(0, 700)) || `<span class="muted">${esc(IT("empty", "No text yet."))}</span>`}</div>
      <div class="zk-proc-acts"><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="literature">${dot("literature")}${esc(IT("toLit", "Literature note"))}</button><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="permanent">${dot("permanent")}${esc(IT("toPerm", "Permanent note"))}</button><button type="button" class="btn" data-act="zk-proc" data-v="${esc(cur.id)}" data-to="structure">${dot("structure")}${esc(IT("toStruct", "Structure note"))}</button><button type="button" class="btn" data-act="zk-open" data-v="${esc(cur.id)}">${esc(IT("rewrite", "Open and rewrite"))}</button><button type="button" class="btn" data-act="zk-skip" data-v="${esc(cur.id)}">${esc(IT("skip", "Skip"))}</button><button type="button" class="btn danger" data-act="zk-proc-del" data-v="${esc(cur.id)}">${esc(IT("letGo", "Let go"))}</button></div>${srcForm}</article>`;
  }
  /** The source fields of a literature note (author, title, year, URL, page). */
  const SRC_FIELDS = () => [["author", IT("sAuthor", "Author")], ["title", IT("sTitle", "Source title")], ["year", IT("sYear", "Year")], ["url", IT("sUrl", "URL")], ["page", IT("sPage", "Page")]];
  /** The Graph tab: local or whole-box graph with its controls (depth, colours, filters, layout), or the object graph in "all" mode. */
  function graphBody() {
    if (G.mode === "all") {
      const u = gui(); if (!W.objGraph) { try { OM.ui().then(() => renderBody()); } catch (e) { /* objects module missing */ } return `<p class="muted">${esc(IT("loading", "Loading…"))}</p>`; }
      const g = graphData();
      return W.objGraphBar(u) + `<div class="zk-gwrap"><canvas id="zk-canvas" class="zk-canvas" tabindex="0" role="img" aria-label="${esc(LX("om.graphAria", "Graph of {count, plural, one {# object} other {# objects}}", { count: g.nodes.filter(n => !n.hub).length }))}"></canvas></div>`;
    }
    const u = gui(); const ix = index(); const c = u.center && ix.byPid.get(u.center);
    const tagOpts = Object.keys(tagTree()).sort();
    const filt = `<div class="zk-gbar"><div class="zk-gtypes" role="group" aria-label="${esc(IT("type", "Type"))}">${TYPES.map(t => `<label class="zk-gt"><input type="checkbox" data-act-change="zk-g-type" data-v="${t}" ${u.types[t] === false ? "" : "checked"}>${dot(t)}${esc(typeLabel(t))}</label>`).join("")}</div>
      <label class="zk-gl">${esc(IT("tag", "Tag"))}<select class="ctl sm" data-act-change="zk-g-tag"><option value="">${esc(IT("anyTag", "Any tag"))}</option>${tagOpts.map(t => `<option value="${esc(t)}" ${u.tag === t ? "selected" : ""}>#${esc(t)}</option>`).join("")}</select></label>
      <label class="zk-gl">${esc(IT("colourBy", "Colour by"))}<select class="ctl sm" data-act-change="zk-g-color"><option value="type" ${u.color !== "tag" && u.color !== "query" ? "selected" : ""}>${esc(IT("type", "Type"))}</option><option value="tag" ${u.color === "tag" ? "selected" : ""}>${esc(IT("tag", "Tag"))}</option><option value="query" ${u.color === "query" ? "selected" : ""}>${esc(IW("gBySearch", "Search groups"))}</option></select></label>
      <input type="search" class="ctl sm zk-gq" data-zk-gq value="${esc(u.q || "")}" placeholder="${esc(IW("gFilter", "Filter notes"))}" aria-label="${esc(IW("gFilterAria", "Show only notes whose title, ID or tags contain this text"))}">
      <label class="zk-gt"><input type="checkbox" data-act-change="zk-g-orphans" ${u.orphans === false ? "" : "checked"}>${esc(IW("gOrphans", "Orphans"))}</label>
      ${c ? `<label class="zk-gl">${esc(IT("depth", "Depth"))}<select class="ctl sm" data-act-change="zk-g-depth">${[1, 2, 3, 4, 5].map(d => `<option value="${d}" ${(Math.round(+u.depth) || 1) === d ? "selected" : ""}>${d}</option>`).join("")}</select></label><span class="chip">${esc(IT("localOf", "Local graph of {title}", { title: titleOf(c) }))}</span><button type="button" class="btn sm" data-act="zk-g-global">${esc(IT("global", "Global graph"))}</button>` : ""}
      <span class="zk-gzoom"><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="1.25" aria-label="${esc(IT("zoomIn", "Zoom in"))}">+</button><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="0.8" aria-label="${esc(IT("zoomOut", "Zoom out"))}">−</button><button type="button" class="btn sm" data-act="zk-g-fit">${esc(IT("fit", "Fit"))}</button></span></div>
      ${u.color === "query" ? groupsHTML() : ""}<details class="zk-gset"${S.ui.zkGset ? " open" : ""}><summary data-act="zk-g-setopen">${esc(IW("gDisplay", "Display and forces"))}</summary><div class="zk-gset-g">${[["size", IW("gSize", "Node size"), 0.4, 3, 0.1], ["link", IW("gLink", "Link thickness"), 0.4, 4, 0.1], ["rep", IW("gRep", "Repel force"), 0.2, 4, 0.1], ["dist", IW("gDist", "Link distance"), 0.4, 3, 0.1]].map(([k, l, a, b, st]) => `<label class="zk-gl">${esc(l)}<input type="range" min="${a}" max="${b}" step="${st}" value="${esc(String(+u[k] || 1))}" data-act-change="zk-g-set" data-k="${k}"></label>`).join("")}<label class="zk-gt"><input type="checkbox" data-act-change="zk-g-arrows" ${u.arrows ? "checked" : ""}>${esc(IW("gArrows", "Arrows"))}</label><button type="button" class="btn sm" data-act="zk-g-reset">${esc(IW("gReset", "Reset"))}</button></div></details>`;
    const g = graphData();
    const legend = u.color === "tag" ? "" : `<div class="zk-legend">${TYPES.map(t => `<span>${dot(t)}${esc(typeLabel(t))}</span>`).join("")}</div>`;
    return filt + `<div class="zk-gwrap"><canvas id="zk-canvas" class="zk-canvas" tabindex="0" role="img" aria-label="${esc(IT("graphAria", "Graph of {nodes, plural, one {# note} other {# notes}} and {edges, plural, one {# link} other {# links}}. Click a note to open it; drag to pan, scroll or +/− to zoom.", { nodes: g.nodes.length, edges: g.edges.length }))}"></canvas></div>${legend}`;
  }
  /** The Sequences tab: the Folgezettel tree as nested lists. */
  function treeBody() {
    const t = tree(); const seen = new Set();
    const li = (p, d) => { if (seen.has(p.id) || d > 40) return ""; seen.add(p.id); const ks = t.kids.get(p.id) || []; return `<li><button type="button" class="zk-tnode" data-act="zk-open" data-v="${esc(p.id)}"${prevAttr(p)}><span class="zk-id mono">${esc(p.zk.id)}</span>${dot(typeOf(p))}<span>${esc(titleOf(p))}</span></button>${ks.length ? `<ul>${ks.map(k => li(k, d + 1)).join("")}</ul>` : ""}</li>`; };
    return t.roots.length ? `<p class="muted zk-small">${esc(IT("treeHelp", "Notes in Folgezettel order. “New note after this” continues a sequence; “New branch from this” starts a branch under a note."))}</p><ul class="zk-tree">${t.roots.map(r => li(r, 0)).join("")}</ul>` : `<p class="muted">${esc(IT("none", "No notes here."))}</p>`;
  }
  /** The Review tab: orphans, fleeting notes to process, notes without links and stale notes. */
  function reviewBody() {
    const sec = (title, sub, ps) => `<section class="zk-sec"><h3>${esc(title)} <span class="muted">${ps.length}</span></h3><p class="muted zk-small">${esc(sub)}</p>${listOf(ps, 20)}</section>`;
    return `<div class="hstack zk-wrap"><button type="button" class="btn" data-act="zk-random">${ic("zkdice")}${esc(IT("random", "Random note"))}</button></div>`
      + sec(IT("noOut", "Notes without outgoing links"), IT("noOutSub", "Connect each note to at least one other note."), noOutgoing())
      + sec(IT("oldest", "Oldest unrevisited"), IT("oldestSub", "Notes you haven't opened for the longest time."), unrevisited().slice(0, 20))
      + sec(IT("orphans", "Orphan notes"), IT("orphansSub", "No links in or out."), orphans());
  }
  /** The Tags tab: the #tag/subtag tree with counts. */
  function tagsBody() {
    const c = tagTree(); const keys = Object.keys(c).sort((a, b) => a.localeCompare(b));
    if (!keys.length) return `<p class="muted">${esc(IT("noTags", "No tags yet. Write #tag or #topic/subtopic in a note."))}</p>`;
    return `<ul class="zk-tagtree">${keys.map(k => { const d = k.split("/").length - 1; return `<li style="--d:${d}"><button type="button" class="zk-tagb" data-act="zk-ftag" data-v="${esc(k)}">#${esc(k.split("/").pop())}<span class="muted">${c[k]}</span></button></li>`; }).join("")}</ul>`;
  }

  /* ---------- the note page: ID in the title area, toolbar, panels ---------- */
  function headHTML(p) {
    const wc = words(p.body); const lim = +cfg().wordLimit || 0; const z = p.zk; const src = z.src || {};
    let h = `<div class="zk-head" data-zk-note="${esc(p.id)}"><span class="zk-id zk-id-big mono" title="${esc(IT("idTip", "Note ID. Link to this note with [[{id}]] or [[{id} Title]]", { id: z.id }))}">${esc(z.id)}</span>`
      + `<select class="ctl sm zk-type" data-act-change="zk-type" data-v="${esc(p.id)}" aria-label="${esc(IT("type", "Type"))}">${TYPES.map(t => `<option value="${t}" ${typeOf(p) === t ? "selected" : ""}>${esc(typeLabel(t))}</option>`).join("")}</select>`
      + `<span class="zk-wc ${lim && wc > lim ? "warn" : ""}" data-zk-wc="${esc(p.id)}" title="${esc(IT("wcTip", "Keep notes atomic: one idea per note. Soft limit {limit} words.", { limit: lim }))}">${esc(wcText(wc, lim))}</span>${extra(W.headExtra, p)}</div>`;
    if (typeOf(p) === "literature") h += `<div class="zk-src-g zk-srcbox">${SRC_FIELDS().map(([k, l]) => `<label>${esc(l)}<input class="ctl sm" data-zk-src="${k}" data-v="${esc(p.id)}" value="${esc(src[k] || "")}"></label>`).join("")}</div>`;
    const b = (act, icon, label, keep) => `<button type="button" class="btn sm ${keep ? "zk-keepsel" : ""}" data-act="${act}" data-v="${esc(p.id)}">${ic(icon)}<span>${esc(label)}</span></button>`;
    h += `<div class="zk-tools" role="toolbar" aria-label="${esc(IT("noteTools", "Note tools"))}">${b("zk-after", "plus", IT("after", "New note after this"))}${b("zk-branch", "zktree", IT("branch", "New branch from this"))}${b("zk-link-note", "link", IT("linkNote", "Link a note"), true)}${b("zk-split", "copy", IT("split", "Split selection into new note"), true)}${b("zk-merge", "zkbox", IT("merge", "Merge notes"))}${b("zk-task", "done", IT("makeTask", "Make a task from a line"))}${b("zk-local", "zkgraph", IT("local", "Local graph"))}</div>`;
    return h;
  }
  /** Outgoing links of a note: resolved targets (in order, once each) and names that match no note yet (row 31). */
  function outgoing(pid) {
    const p = AFP.get(pid); if (!isNote(p)) return { to: [], missing: [] }; const ix = index(); const to = [], missing = [], seen = new Set();
    C.parseLinks(p.body).forEach(l => { const q = ix.resolve(l); if (q) { if (q !== p && !seen.has(q.id)) { seen.add(q.id); to.push(q); } return; } if (l.kind !== "wiki") return; const n = l.inner; if (/\.[A-Za-z0-9]{2,5}$/.test(n) || seen.has("?" + n.toLowerCase())) return; seen.add("?" + n.toLowerCase()); missing.push(n); });
    return { to, missing };
  }
  W.outgoing = outgoing;
  /** A word count text (with the limit when it is exceeded). */
  const wcText = (n, lim) => (lim && n > lim ? IT("wcOver", "{count, plural, one {# word} other {# words}}, over the {limit}-word limit", { count: n, limit: lim }) : IT("wc", "{count, plural, one {# word} other {# words}}", { count: n }));
  /** The note panel beside a note: id, type, source, sequence (parent, siblings, children), backlinks with context, outgoing links, unlinked mentions and the word count. */
  function panelHTML(p) {
    const ix = index(); const t = tree(); const par = treeParent(p, ix); const kids = t.kids.get(p.id) || [];
    const sibs = par ? t.kids.get(par.id) || [] : /^\d{1,6}$/.test(String(p.zk.id)) ? t.roots.filter(x => /^\d{1,6}$/.test(String(x.zk.id))) : []; const i = sibs.indexOf(p); const prev = i > 0 ? sibs[i - 1] : null, next = i >= 0 && i < sibs.length - 1 ? sibs[i + 1] : null;
    const nb = (x, l) => (x ? `<button type="button" class="zk-nb" data-act="zk-open" data-v="${esc(x.id)}"${prevAttr(x)}><span class="muted zk-small">${esc(l)}</span><span class="zk-id mono">${esc(x.zk.id)}</span> ${esc(titleOf(x))}</button>` : "");
    let h = `<section class="zk-panel">` + extra(W.panelTop, p);
    if (par || prev || next || kids.length) h += `<div class="zk-sub"><h3>${esc(IT("sequence", "Sequence"))}</h3><div class="zk-nbs">${nb(par, IT("up", "Up"))}${nb(prev, IT("prev", "Previous"))}${nb(next, IT("next", "Next"))}</div>${kids.length ? `<div class="zk-small muted">${esc(IT("branches", "Branches"))}</div><div class="zk-nbs">${kids.map(k => nb(k, "↳")).join("")}</div>` : ""}</div>`;
    const bl = backlinks(p.id);
    h += `<div class="zk-sub"><h3>${esc(IT("backlinks", "Backlinks"))} <span class="muted">${bl.length}</span></h3>${bl.length ? bl.map(b => `<button type="button" class="zk-bl" data-act="zk-open" data-v="${esc(b.p.id)}"${prevAttr(b.p, b.ctx)}><b><span class="zk-id mono">${esc(b.p.zk.id)}</span> ${esc(titleOf(b.p))}</b>${b.ctx ? `<span class="zk-ctx">${esc(b.ctx)}</span>` : ""}</button>`).join("") : `<p class="muted zk-small">${esc(IT("noBacklinks", "No other note links here yet."))}</p>`}</div>`;
    const og = outgoing(p.id); // outgoing links, unresolved ones dashed (click: create the note; js/notes/wikilinks.js w11n-create)
    h += `<div class="zk-sub zk-out"><h3>${esc(IW("outgoing", "Outgoing links"))} <span class="muted">${og.to.length + og.missing.length}</span></h3>${og.to.length || og.missing.length ? og.to.map(q => `<button type="button" class="zk-bl zk-ol" data-act="zk-open" data-v="${esc(q.id)}"${prevAttr(q)}><b><span class="zk-id mono">${esc(q.zk.id)}</span> ${esc(titleOf(q))}</b></button>`).join("") + og.missing.map(n => `<button type="button" class="zk-bl zk-ol zk-unres" data-act="w11n-create" data-t="${esc(n)}" title="${esc(IW("unresTip", "No note has this name yet. Click to create it."))}"><b>${esc(n)}</b><span class="zk-ctx">${esc(IW("unres", "Not created yet"))}</span></button>`).join("") : `<p class="muted zk-small">${esc(IW("noOutgoing", "This note links to no other note yet."))}</p>`}</div>`;
    const um = unlinked(p.id);
    if (um.length) h += `<div class="zk-sub"><h3>${esc(IT("unlinked", "Unlinked mentions"))} <span class="muted">${um.length}</span></h3>${um.map(u => `<div class="zk-um"><button type="button" class="zk-bl" data-act="zk-open" data-v="${esc(u.p.id)}"${prevAttr(u.p, u.ctx)}><b>${esc(titleOf(u.p))}</b><span class="zk-ctx">${esc(u.ctx)}</span></button><button type="button" class="btn sm" data-act="zk-link-mention" data-v="${esc(u.p.id)}" data-to="${esc(p.id)}">${esc(IT("link", "Link"))}</button></div>`).join("")}</div>`;
    const outN = ix.out.get(p.id).size, inN = ix.inn.get(p.id).size;
    if (!outN && !inN) h += `<p class="zk-orphan">${esc(IT("orphanNote", "This note is an orphan: link it to a related note."))}</p>`;
    const ts = noteTasks(p.id);
    h += `<div class="zk-sub"><h3>${esc(IT("openTasks", "Open tasks"))} <span class="muted">${ts.length}</span></h3>${ts.length ? rowsList(esc(IT("openTasks", "Open tasks")), ts) : `<p class="muted zk-small">${esc(IT("noTasks", "No open tasks from this note."))}</p>`}</div>`;
    return h + extra(W.panelEnd, p) + `</section>`;
  }
  // the body:afp-page layer itself stays in js/notes/zettel.js at its old place in the chain and calls this once loaded
  W._page = (args, inner) => {
    const m = args[0]; let h = inner(args);
    try {
      if (!on()) return h; const p = AFP.get(m.pageId); if (!p) return h;
      if (p.zk && p.zk.box) { const x = `<div class="zk-boxlink"><button type="button" class="btn sm primary" data-act="nav" data-route="zk">${ic("zkbox")}${esc(IT("openBox", "Open the slip box"))}</button></div>`; return h.replace(/<div class="afp-tools"/, m0 => x + m0); }
      if (!isNote(p)) { if (p.deletedAt) return h; const x = `<div class="zk-boxlink"><button type="button" class="btn sm" data-act="zk-add" data-v="${esc(p.id)}">${ic("zkbox")}${esc(IT("addToBox", "Add to slip box"))}</button></div>`; return h.replace(/<div class="afp-tools"/, m0 => x + m0); }
      h = h.replace(/<section class="afp-back">[\s\S]*?<\/section>/, "");
      const hh = headHTML(p); h = h.replace(/<div class="afp-tools"/, m0 => hh + m0);
      const k = h.lastIndexOf("</article>"); if (k >= 0) h = h.slice(0, k) + panelHTML(p) + h.slice(k);
    } catch (e) { console.error(e); }
    return h;
  };

  /* Links inside the editor: [[ID]] / [[ID Title]] / [[Title]] text becomes a non-editable link chip that keeps its Markdown. */
  function atomize(root) {
    if (!root) return 0; const ix = index(); const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,textarea,a")) continue; if (/\[\[[^\]\n]+\]\]/.test(nd.nodeValue)) nodes.push(nd); }
    let n = 0;
    nodes.forEach(t => {
      const v = t.nodeValue; let h = "", last = 0, hit = false; const re = /\[\[([^\]\n]+)\]\]/g; let m;
      while ((m = re.exec(v))) { if (v[m.index - 1] === "!" || /#/.test(m[1].split("|")[0])) continue; /* embeds and heading / block links: js/notes/wikilinks.js */ const l = C.parseLinks(m[0])[0]; const q = l && l.kind === "wiki" ? ix.resolve(l) : null; if (!q) continue; hit = true; n++; h += esc(v.slice(last, m.index)) + `<span class="afe-atom zk-atom" contenteditable="false" data-md="${esc(m[0])}" data-act="nav" data-route="page-${esc(q.id)}" data-zk-prev="${esc(q.id)}" title="${esc(q.zk.id + (l.alias ? " " + titleOf(q) : ""))}">${esc(l.alias || titleOf(q))}</span>`; last = m.index + m[0].length; }
      if (!hit) return; h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    return n;
  }
  W.atomize = atomize;
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page" || !on()) return; const p = AFP.get(m.pageId); if (!isNote(p)) return;
    $qa("#viewBody .afp-seg").forEach(atomize);
    if (!p.zk.seen || Date.now() - p.zk.seen > 36e5) setTimeout(() => { const q = AFP.get(p.id); if (isNote(q) && String(S.route) === "page-" + q.id) setZk(q.id, { seen: Date.now() }); }, 50);
  });
  AFTER.push(m => { if (m && m.kind === "zk" && m.zk === "zk") watchMore(); });
  AFTER.push(m => {
    if (!m || m.kind !== "zk" || (m.zk !== "zk-graph" && m.zk !== "graph")) return; const cv = $q("#zk-canvas"); if (!cv) return;
    computeGraph(); bindCanvas(cv); fitRoom(cv); drawGraph(cv);
  });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (seg && on() && $q("#viewBody .zk-head")) setTimeout(() => atomize(seg), 0); });
  // live word count
  let wcT = null;
  document.addEventListener("input", e => {
    const el = e.target; if (!el || !el.closest) return;
    if (el.id === "zk-q") { S.ui.zkQ = el.value; S.ui.zkLim = 0; const box = $q("#zk-results"); if (box) { box.innerHTML = resultsHTML(); watchMore(); } return; }
    const doc = el.closest(".afp-doc[data-afp-page]"); if (!doc || !on()) return; clearTimeout(wcT);
    wcT = setTimeout(() => { const p = AFP.get(doc.dataset.afpPage); const wc = $q(`[data-zk-wc="${CSS.escape(doc.dataset.afpPage)}"]`); if (!p || !wc) return; const n = words(p.body), lim = +cfg().wordLimit || 0; wc.textContent = wcText(n, lim); wc.classList.toggle("warn", !!lim && n > lim); }, 250);
  });
  // literature source fields
  document.addEventListener("change", e => {
    const el = e.target; if (!el || !el.dataset) return;
    if (el.dataset.zkSrc) { const p = AFP.get(el.dataset.v); if (!isNote(p)) return; const src = Object.assign({}, p.zk.src || {}); const v = el.value.trim().slice(0, 300); if (v) src[el.dataset.zkSrc] = v; else delete src[el.dataset.zkSrc]; setZk(p.id, { src: Object.keys(src).length ? src : undefined }); }
  });

  /* ---------- hover preview (target note, or the link's context in a backlink) ---------- */
  let popT = null;
  /** Show the hover preview of a note next to a link or row. */
  function showPop(el) {
    const id = el.dataset.zkPrev || (/^page-(.+)$/.exec(el.dataset.route || "") || [])[1]; const p = id && AFP.get(id); if (!p || p.deletedAt) return;
    let pop = $q("#zk-pop"); if (!pop) { pop = document.createElement("div"); pop.id = "zk-pop"; pop.className = "zk-pop"; pop.setAttribute("role", "tooltip"); document.body.appendChild(pop); }
    const ctx = el.dataset.zkCtx; const prev = plainR(p.body).replace(/\s+/g, " ").trim().slice(0, 320);
    pop.innerHTML = `<div class="zk-pop-h">${p.zk && p.zk.id ? `<span class="zk-id mono">${esc(p.zk.id)}</span>` : ""}<b>${esc(titleOf(p))}</b>${isNote(p) ? typeChip(p) : ""}</div>${ctx ? `<div class="zk-pop-ctx">${esc(ctx)}</div>` : ""}${ctx && prev.startsWith(ctx.slice(0, 200)) ? "" : `<div class="zk-pop-b">${esc(prev) || `<span class="muted">${esc(IT("empty", "No text yet."))}</span>`}</div>`}`;
    const r = el.getBoundingClientRect(); const pw = Math.min(320, window.innerWidth - 16); pop.style.width = pw + "px";
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.left)) + "px"; pop.hidden = false;
    const ph = pop.offsetHeight; pop.style.top = (r.bottom + ph + 8 > window.innerHeight ? Math.max(8, r.top - ph - 6) : r.bottom + 6) + "px";
    W.lastPop = { id: p.id, ctx: ctx || "" };
  }
  const hidePop = () => { const pop = $q("#zk-pop"); if (pop) pop.hidden = true; };
  const popTarget = t => t && t.closest && t.closest("[data-zk-prev], .afp-mention[data-route^='page-']");
  document.addEventListener("mouseover", e => { const el = popTarget(e.target); if (!el || !on()) return; clearTimeout(popT); popT = setTimeout(() => showPop(el), W.test.popDelay != null ? W.test.popDelay : 350); });
  document.addEventListener("mouseout", e => { const el = popTarget(e.target); if (!el) return; clearTimeout(popT); popT = setTimeout(hidePop, 120); });
  document.addEventListener("focusin", e => { const el = popTarget(e.target); if (el && on() && el.matches("button,[tabindex]")) showPop(el); else hidePop(); });
  document.addEventListener("click", () => hidePop(), true);
  W.showPop = showPop;

  /* ---------- keep the editor selection while toolbar buttons are pressed ---------- */
  let lastSel = null;
  document.addEventListener("selectionchange", () => { const s = getSelection(); if (!s || !s.rangeCount) return; const r = s.getRangeAt(0); const seg = r.startContainer && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement); if (seg && seg.closest && seg.closest(".afp-doc[data-afp-page] .afp-seg")) lastSel = r.cloneRange(); });
  document.addEventListener("mousedown", e => { if (e.target && e.target.closest && e.target.closest(".zk-keepsel")) e.preventDefault(); }, true);
  /** The selection range when it is inside the note's editor (else the last one saved there). */
  const liveRange = pid => { const s = getSelection(); let r = s && s.rangeCount ? s.getRangeAt(0) : null; const ok = x => x && !x.collapsed && document.contains(x.startContainer) && (x.startContainer.nodeType === 1 ? x.startContainer : x.startContainer.parentElement).closest(`.afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg [contenteditable="true"], .afp-doc[data-afp-page="${CSS.escape(pid)}"] .afp-seg textarea`); if (!ok(r)) r = ok(lastSel) ? lastSel : null; return r; };
  /** Insert text at the last caret position in a note's editor (else at the end of its body). */
  function insertAtCaret(pid, text) {
    const r = lastSel && document.contains(lastSel.startContainer) ? lastSel : null; const ed = r && (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest(`.afp-doc[data-afp-page="${CSS.escape(pid)}"] [contenteditable="true"]`);
    if (ed) { ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); if (document.execCommand("insertText", false, text)) return true; }
    const p = AFP.get(pid); AFP.update(pid, { body: String(p.body || "").replace(/\s+$/, "") + (p.body ? "\n\n" : "") + text }); return true;
  }

  /* ======================================================================
     ACTIONS
     ====================================================================== */
  const toastT = (k, fb, v) => toast(IT(k, fb, v));
  /** Create a note and open it with its title focused. */
  function newNoteAndOpen(f) { const p = createNote(f || {}); openNote(p.id); setTimeout(() => { const t = $q(`[data-afp-title="${CSS.escape(p.id)}"]`); if (t) t.focus(); }, 80); return p; }
  ACT["zk-new"] = () => newNoteAndOpen({});
  ACT["zk-open"] = (el, e, c) => openNote(c.v);
  ACT["zk-random"] = (el, e) => { if (e) e.stopPropagation(); const cur = (/^page-(.+)$/.exec(String(S.route)) || [])[1]; const p = randomNote(cur); if (!p) { toastT("noNotes", "The slip box has no notes yet."); return; } openNote(p.id); };
  ACT["zk-add"] = (el, e, c) => { addToBox(c.v); ixDirty(); scheduleRender(); };
  ACT["zk-type"] = el => { setType(el.dataset.v, el.value); renderBody(); };
  ACT["zk-after"] = (el, e, c) => { const n = newRelated(c.v, "seq"); if (n) openNote(n.id); };
  ACT["zk-branch"] = (el, e, c) => { const n = newRelated(c.v, "branch"); if (n) openNote(n.id); };
  ACT["zk-local"] = (el, e, c) => { const u = gui(); u.center = c.v; go("zk-graph"); };
  ACT["zk-ftype"] = (el, e, c) => { S.ui.zkType = c.v || ""; S.ui.zkLim = 0; renderBody(); };
  ACT["zk-sort"] = el => { S.ui.zkLim = 0; setCfg({ sort: SORTS.includes(el.value) && el.value !== "modified" ? el.value : "" }); renderBody(); };
  ACT["zk-sort-rev"] = () => { S.ui.zkLim = 0; setCfg({ sortRev: !cfg().sortRev }); renderBody(); };
  ACT["zk-omni"] = () => omni(S.ui.zkQ || ($q("#zk-q") || {}).value || "");
  ACT["zk-more"] = () => {
    const lim = pageLim(); S.ui.zkLim = lim + PAGE; const list = $q("#zk-results .zk-list"); const ps = W.lastList;
    if (!ps || !list) { const box = $q("#zk-results"); if (box) { box.innerHTML = resultsHTML(); watchMore(); } return; } // search results: render again with the larger limit
    list.insertAdjacentHTML("beforeend", ps.slice(lim, lim + PAGE).map(p => noteRow(p)).join("")); const mb = $q("#zk-results .zk-more"); if (mb) mb.outerHTML = moreBox(ps.length - lim - PAGE); watchMore();
  };
  // the "Show more" row loads the next page when it scrolls into view
  let moreIO = null;
  /** Load the next page of results when the Show more button scrolls into view. */
  function watchMore() { const mb = $q("#zk-results .zk-more"); if (moreIO) moreIO.disconnect(); if (!mb || !window.IntersectionObserver || W.test.noAutoMore) return; moreIO = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) { moreIO.disconnect(); ACT["zk-more"](); } }, { rootMargin: "300px 0px" }); moreIO.observe(mb); }
  document.addEventListener("keydown", e => { const el = e.target; if (!el || el.id !== "zk-q" || e.key !== "Enter" || e.isComposing || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return; if (!String(el.value || "").trim()) return; e.preventDefault(); omni(el.value); });
  ACT["zk-ftag"] = (el, e, c) => { S.ui.zkTag = c.v || ""; S.ui.zkLim = 0; if (S.route !== "zk") go("zk"); else renderBody(); };
  ACT["zk-skip"] = (el, e, c) => { S.ui.zkSkip = (S.ui.zkSkip || []).concat(c.v); S.ui.zkLit = null; renderBody(); };
  ACT["zk-proc"] = (el, e, c) => { const to = el.dataset.to; if (to === "literature") { S.ui.zkLit = c.v; renderBody(); setTimeout(() => { const f = $q("[data-zk-inbox-src]"); if (f) f.focus(); }, 30); return; } setType(c.v, to); toastT("processed", "Note type: {type}.", { type: typeLabel(to) }); renderBody(); };
  ACT["zk-proc-lit"] = (el, e, c) => { const src = {}; $qa("[data-zk-inbox-src]").forEach(i => { const v = i.value.trim().slice(0, 300); if (v) src[i.dataset.zkInboxSrc] = v; }); setZk(c.v, Object.keys(src).length ? { src } : {}); setType(c.v, "literature"); S.ui.zkLit = null; toastT("processed", "Note type: {type}.", { type: typeLabel("literature") }); renderBody(); };
  ACT["zk-proc-del"] = (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = 1; el.textContent = IT("confirmLetGo", "Move to Trash"); setTimeout(() => { if (el.isConnected) delete el.dataset.confirm; }, 3500); return; } AFP.trash(c.v); ixDirty(); toast(IT("trashed", "Moved the note to the Trash."), () => { AFP.restore(c.v); ixDirty(); }); renderBody(); };
  ACT["zk-link-mention"] = (el, e, c) => { if (linkMention(c.v, el.dataset.to)) toastT("linked", "Linked."); renderBody(); };
  ACT["zk-g-type"] = el => { const u = gui(); u.types = Object.assign({}, u.types, { [el.dataset.v]: el.checked ? undefined : false }); renderBody(); };
  ACT["zk-g-tag"] = el => { gui().tag = el.value; renderBody(); };
  ACT["zk-g-color"] = el => { gui().color = el.value; renderBody(); };
  ACT["zk-g-depth"] = el => { gui().depth = Math.max(1, Math.min(5, +el.value || 1)); renderBody(); };
  ACT["zk-g-orphans"] = el => { gui().orphans = !!el.checked; renderBody(); };
  ACT["zk-g-arrows"] = el => { gui().arrows = !!el.checked; drawGraph($q("#zk-canvas")); };
  ACT["zk-g-set"] = el => { const k = el.dataset.k; if (!["size", "link", "rep", "dist"].includes(k)) return; gui()[k] = Math.round((+el.value || 1) * 10) / 10; if (k === "rep" || k === "dist") { G.viewKey = ""; renderBody(); } else drawGraph($q("#zk-canvas")); };
  ACT["zk-g-reset"] = () => { Object.assign(gui(), { size: 1, link: 1, rep: 1, dist: 1, arrows: false }); G.pins = new Map(); G.key = ""; G.viewKey = ""; renderBody(); };
  ACT["zk-g-setopen"] = () => { setTimeout(() => { const d = $q(".zk-gset"); S.ui.zkGset = !!(d && d.open); }, 0); };
  // graph text filter: redraw as you type, keeping the focus in the field
  let gqT = null;
  document.addEventListener("input", e => { const el = e.target; if (!el || !el.matches || !el.matches("[data-zk-gq]")) return; gui().q = el.value; clearTimeout(gqT); gqT = setTimeout(() => { const cv = $q("#zk-canvas"); if (!cv) return; computeGraph(); G.viewKey = ""; drawGraph(cv); const g = G.cache; cv.setAttribute("aria-label", IT("graphAria", "Graph of {nodes, plural, one {# note} other {# notes}} and {edges, plural, one {# link} other {# links}}. Click a note to open it; drag to pan, scroll or +/− to zoom.", { nodes: g.nodes.length, edges: g.edges.length })); }, W.test.gqDelay != null ? W.test.gqDelay : 120); });
  ACT["zk-g-global"] = () => { gui().center = null; renderBody(); };
  ACT["zk-g-zoom"] = (el, e, c) => zoomAt($q("#zk-canvas"), +c.v);
  /** Fit the canvas to the window (FULL-ZETTELKASTEN round-11 bug 2): its height becomes the room left below its top
   *  (320–640 px) and it is scrolled into view, so a fitted graph is wholly on screen (test/g-notes.smoke.js GN-05). */
  function fitRoom(cv) {
    if (!cv) return; const top = cv.getBoundingClientRect().top, vh = window.innerHeight;
    cv.style.height = Math.max(320, Math.min(640, Math.floor(vh - Math.max(0, top) - 12))) + "px";
    const r = cv.getBoundingClientRect(); if (r.top < 0 || r.bottom > vh) cv.scrollIntoView({ block: "nearest" });
  }
  ACT["zk-g-fit"] = () => { const cv = $q("#zk-canvas"); fitRoom(cv); G.viewKey = ""; drawGraph(cv); };
  ACT["zk-split"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return; const r = liveRange(p.id);
    if (!r) { toastT("selectFirst", "Select some text in the note first."); return; }
    const div = document.createElement("div"); div.appendChild(r.cloneContents());
    let md = ""; try { md = window.AFE && AFE.htmlToMd ? AFE.htmlToMd(div) : div.textContent; } catch (x) { md = div.textContent; } md = String(md || r.toString()).trim(); if (!md) return;
    const n = createNote({ title: firstLine(md), body: md, type: typeOf(p), up: p.zk.id, rel: "branch", parentId: p.parentId || null });
    const before = AFP.get(p.id).body; const ed = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).closest('[contenteditable="true"]');
    let ok = false; if (ed) { ed.focus(); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ok = document.execCommand("insertText", false, linkText(n)); }
    setTimeout(() => {
      const q = AFP.get(p.id); if (!ok || q.body === before || !q.body.includes(String(n.zk.id))) { const plainSel = r.toString().trim(); const b = q.body.includes(md) ? q.body.replace(md, linkText(n)) : plainSel && q.body.includes(plainSel) ? q.body.replace(plainSel, linkText(n)) : q.body.replace(/\s+$/, "") + "\n\n" + linkText(n); AFP.update(p.id, { body: b }); }
      ixDirty(); lastSel = null; toast(IT("splitDone", "Moved the selection to note {id}.", { id: n.zk.id })); scheduleRender();
    }, 500);
  };
  /** A note picker dialog (search the slip box, pick one) for linking, merging and moving. */
  function pickNote(opts) {
    openModal(`<h2>${esc(opts.title)}</h2>${opts.sub ? `<p class="sub">${esc(opts.sub)}</p>` : ""}<input id="zk-pick-q" class="ctl" type="search" placeholder="${esc(IT("searchPh", "Search the slip box"))}" aria-label="${esc(IT("searchPh", "Search the slip box"))}" data-act-ex="${esc(opts.except || "")}" data-pick-act="${esc(opts.act)}" data-pick-v="${esc(opts.v)}"><div class="stack zk-picks" id="zk-pick-res">${pickRes("", opts.except, opts.act, opts.v)}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  }
  /** The picker's results for a query (the note itself left out). */
  const pickRes = (q, except, act, v) => search(q).filter(p => p.id !== except).slice(0, 30).map(p => `<button type="button" class="choice zk-pick" data-act="${esc(act)}" data-v="${esc(v)}" data-to="${esc(p.id)}"><span class="zk-id mono">${esc(p.zk.id)}</span><b>${esc(titleOf(p))}</b></button>`).join("") || `<p class="muted">${esc(IT("none", "No notes here."))}</p>`;
  document.addEventListener("input", e => { const el = e.target; if (!el || el.id !== "zk-pick-q") return; const box = $q("#zk-pick-res"); if (box) box.innerHTML = pickRes(el.value, el.dataset.actEx, el.dataset.pickAct, el.dataset.pickV); });
  ACT["zk-merge"] = (el, e, c) => pickNote({ title: IT("mergeTitle", "Merge a note into this one"), sub: IT("mergeSub", "Its text is added at the end, links to it point here, and it moves to the Trash."), act: "zk-merge-do", v: c.v, except: c.v });
  ACT["zk-merge-do"] = (el, e, c) => { closeModal(); if (merge(c.v, el.dataset.to)) toastT("merged", "Merged the notes."); scheduleRender(); };
  ACT["zk-link-note"] = (el, e, c) => pickNote({ title: IT("linkNote", "Link a note"), act: "zk-link-do", v: c.v, except: c.v });
  ACT["zk-link-do"] = (el, e, c) => { closeModal(); const q = AFP.get(el.dataset.to); if (!isNote(q)) return; insertAtCaret(c.v, linkText(q)); ixDirty(); setTimeout(scheduleRender, 500); };
  ACT["zk-task"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return; const ls = taskLines(p.body); const made = new Set(noteTasks(p.id, { done: true }).map(t => t.title));
    openModal(`<h2>${esc(IT("makeTask", "Make a task from a line"))}</h2><p class="sub">${esc(IT("makeTaskSub", "The task goes to your Inbox and links back to this note."))}</p><div class="stack zk-picks">${ls.length ? ls.map(l => `<button type="button" class="choice" data-act="zk-task-do" data-v="${esc(p.id)}" data-i="${l.i}" ${made.has(l.text.slice(0, 500)) ? "disabled" : ""}><b>${esc(l.text)}</b>${made.has(l.text.slice(0, 500)) ? `<span>${esc(IT("already", "Already a task"))}</span>` : ""}</button>`).join("") : `<p class="muted">${esc(IT("noLines", "Write something in the note first."))}</p>`}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  };
  ACT["zk-task-do"] = (el, e, c) => { closeModal(); const t = lineToTask(c.v, el.dataset.i); if (t) toastT("taskMade", "Added “{title}” to the Inbox.", { title: t.title.slice(0, 40) }); };
  ACT["zk-import"] = () => openModal(`<h2>${esc(IT("importTitle", "Import a slip box"))}</h2><p class="sub">${esc(IT("importSub", "Markdown files from Obsidian, Zettlr or The Archive. IDs come from file names (“202011171000 Title.md”) or front matter, tags from front matter and #tags; [[links]] keep working."))}</p><div class="hstack zk-wrap"><label class="btn primary">${esc(IT("pickFiles", "Choose files"))}<input type="file" multiple accept=".md,.markdown,.txt,.zip,image/*,.pdf" hidden data-act-change="zk-import-files"></label><label class="btn">${esc(IT("pickFolder", "Choose a folder"))}<input type="file" webkitdirectory multiple hidden data-act-change="zk-import-files"></label></div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
  ACT["zk-import-files"] = async el => {
    const fs = [...(el.files || [])]; el.value = ""; if (!fs.length) return; closeModal();
    try {
      const list = [];
      // Markdown as text; other files (images, PDFs … that notes embed) as bytes for importFiles' attachments
      for (const f of fs) {
        if (/\.zip$/i.test(f.name) && typeof Zip !== "undefined") { (await Zip.read(f)).forEach(x => { if (hiddenPath(x.name) || /\/$/.test(x.name)) return; if (isNoteFile(x.name)) list.push({ name: x.name, text: new TextDecoder().decode(x.data) }); else if (extOf(x.name)) list.push({ name: x.name, data: x.data }); }); }
        else if (isNoteFile(f.name)) list.push({ name: f.webkitRelativePath || f.name, text: await f.text() });
        else if (extOf(f.name) && !hiddenPath(f.webkitRelativePath || f.name)) list.push({ name: f.webkitRelativePath || f.name, data: f.size > ATT_MAX && !(window.W7D && W7D.files && f.size <= W7D.files.capMB() * 1048576) ? { length: f.size } : new Uint8Array(await f.arrayBuffer()), type: f.type || "" });
      }
      const made = importFiles(list); const li = W.lastImport || {};
      toast([IT("imported", "{count, plural, one {Imported # note} other {Imported # notes}}.", { count: made.length }), li.attachments ? IT("attImported", "{count, plural, one {# attachment} other {# attachments}} added to the notes.", { count: li.attachments }) : "", li.skipped ? IW("attSkipped", "{count, plural, one {# file is} other {# files are}} too large for this device's file storage and stayed out.", { count: li.skipped }) : ""].filter(Boolean).join(" ")); go("zk");
      if (li.stored) await li.stored;
    } catch (x) { console.error(x); toast(x && x.code === "zip_limit" && x.message ? x.message : IT("importErr", "Those files couldn't be imported.")); }
  };
  actLayers("zk-import", "zk-import-files");
  ACT["zk-export"] = () => { exportZip(); };
  /* the rules only these views use (the rest stay in js/notes/zettel.js: rows, the drawer and other slip-box files use them) */
  addStyle(`
  .zk-id-big{font-size:13px;padding:2px 6px}
  .zk-wc{font-size:12px;color:var(--muted)}
  .zk-wc.warn{color:var(--warn);font-weight:600}
  .zk-wc.warn::before{content:"⚠ "}
  .zk-src-g label{display:flex;flex-direction:column;font-size:12px;color:var(--muted);gap:2px;min-width:0}
  .zk-src-g .ctl{min-width:0;width:100%}
  .zk-nb{flex-direction:row;align-items:center;gap:6px;flex-wrap:wrap}
  .zk-ctx{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .zk-nbs{display:flex;flex-direction:column}
  .zk-um{display:flex;align-items:center;gap:6px}
  .zk-orphan{font-size:13px;color:var(--warn);margin:0}
  .zk-pop{position:fixed;z-index:80;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:10px 12px;font-size:13px;pointer-events:none;max-height:260px;overflow:hidden;text-align:start}
  .zk-pop-h{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px}
  .zk-pop-ctx{background:var(--accent-soft);border-radius:6px;padding:4px 6px;margin-bottom:6px;font-size:12px}
  .zk-pop-b{color:var(--muted);overflow-wrap:anywhere}
  .zk-proc-h{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
  .zk-proc-b{white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto}
  .zk-proc-acts{display:flex;flex-wrap:wrap;gap:6px}
  .zk-src{display:flex;flex-direction:column;gap:8px}
  .zk-ggroups{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-bottom:8px}.zk-ggrp{display:inline-flex;align-items:center;gap:4px;min-width:0}.zk-ggrp .ctl{width:min(240px,60vw)}.zk-gcol{width:28px;height:28px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}
  .zk-gtypes{display:flex;flex-wrap:wrap;gap:8px}
  .zk-canvas{display:block;width:100%;height:min(70vh,640px);min-height:320px;cursor:grab;touch-action:none}
  .zk-legend{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--muted);margin-top:6px}
  .zk-legend span{display:inline-flex;align-items:center}
  .zk-tnode{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:6px;text-align:start;max-width:100%;min-width:0}
  .zk-tnode span:last-child{overflow:hidden;text-overflow:ellipsis}
  .zk-tnode:hover{background:var(--surface-2)}
  .zk-tagtree{list-style:none;margin:0;padding:0}
  .zk-tagtree li{padding-inline-start:calc(var(--d) * 18px)}
  .zk-picks{max-height:50vh;overflow-y:auto;gap:4px;margin-top:8px}
  .zk-pick{display:flex;align-items:center;gap:8px;text-align:start}
  .zk-boxlink{display:flex;gap:6px}
  .zk-gset{margin-bottom:8px;font-size:13px}
  .zk-gset summary{cursor:pointer;color:var(--muted)}
  .zk-gset-g{display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding-top:6px}
  .zk-gset input[type=range]{width:110px}
  .zk-unres b{font-weight:500;border-bottom:1px dashed var(--muted);color:var(--muted)}
  `);
})();
