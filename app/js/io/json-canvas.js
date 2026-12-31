"use strict";
/* Trellis: whiteboards as JSON Canvas files, both ways (docs/benchmarks/GAPS-INDUSTRY.md row D14).
 *
 * JSON Canvas 1.0 is an open format for boards (.canvas): {nodes: [text | file | link | group], edges: [...]}, written
 * here from its public specification (jsoncanvas.org/spec/1.0); no code of any other tool is used.
 * Out (toCanvas): shapes, texts, sticky notes and notes become text nodes; a note or card that shows a page becomes a
 * file node "<page title>.md"; a frame becomes a group; a mind map becomes one text node holding its outline; a
 * connector attached at both ends becomes an edge (its side from its anchor, its arrowheads as none / arrow). Pen
 * strokes, pictures, groups and connectors with a free end have no form in the format: they are left out and counted.
 * In (fromCanvas): a text node becomes a note with its Markdown; a file node becomes a card of the page with that name
 * when there is one, else a note naming the file; a link node becomes a note with the address (http and https only
 * become links); a group becomes a frame; an edge becomes a connector. Every element is checked by the board model
 * (lib/edgeless-model.js validateElement) and an invalid one is left out; at most MAX_ELEMENTS elements are made.
 * Nothing is fetched and no file path is opened: a file node is only matched by name against the pages.
 * What loads it: lzJS("io/json-canvas") from js/whiteboard/edgeless-export.js (Export → Board as JSON Canvas) and
 * js/io/io-more-core.js (Pages → Import, a .canvas file → a new whiteboard page).
 * API: AFP.jsonCanvas = {toCanvas(elements, o) → {canvas, skipped}, fromCanvas(data, o) → {elements, skipped},
 * importFile(file, parentId) → {pages: [page]}, MAX_BYTES}. Strings: jcv.* (lazy).
 * Tests: test/industry-gaps.smoke.js (IG-57), test/industry-gaps.test.js (IGU-50).
 */
(function () {
  const M = TrellisEdgeless; // lib/edgeless-model.js (loaded before this file)
  const MAX_BYTES = 5e6, SIDES = { top: [0.5, 0], right: [1, 0.5], bottom: [0.5, 1], left: [0, 0.5] };
  const PRESET = { red: "1", orange: "2", yellow: "3", green: "4", teal: "5", blue: "5", purple: "6" }, NAMED = [null, "red", "orange", "yellow", "green", "teal", "purple"];
  const int = v => Math.round(Number(v) || 0);
  /** One of our colours (a palette name or #rgb / #rrggbb) as a canvas colour, or undefined. */
  const colorOut = c => { if (PRESET[c]) return PRESET[c]; const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || "")); return m ? "#" + (m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1]).toUpperCase() : undefined; };
  /** A canvas colour (a preset "1" to "6" or a hex colour) as one of ours, or undefined. */
  const colorIn = c => (typeof c === "string" && NAMED[+c] && c.length === 1 ? NAMED[+c] : typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : undefined);
  /** The side of a box an anchor [fx, fy] is nearest to; undefined for "auto" or none. */
  const sideOf = a => { if (!Array.isArray(a)) return undefined; const d = { left: a[0], right: 1 - a[0], top: a[1], bottom: 1 - a[1] }; return Object.keys(d).sort((p, q) => d[p] - d[q])[0]; };
  const fileName = t => String(t || "Untitled").replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "Untitled";

  /** A board's elements as a JSON Canvas document. o.title(pageId) names a page. @returns {{canvas: {nodes: any[], edges: any[]}, skipped: number}} */
  function toCanvas(elements, o = {}) {
    const list = M.sortByZ((elements || []).filter(Boolean)), nodes = [], edges = [], made = new Set(); let skipped = 0;
    const title = id => fileName(o.title ? o.title(id) : id) + ".md";
    const node = (e, type, more) => { const c = colorOut((e.style || {})[e.type === "text" ? "color" : e.type === "frame" ? "stroke" : "fill"]); made.add(e.id);
      nodes.push(Object.assign({ id: e.id, type, x: int(e.x), y: int(e.y), width: Math.max(1, int(e.w || 240)), height: Math.max(1, int(e.h || 120)) }, c ? { color: c } : {}, more)); };
    for (const e of list) {
      if (e.type === "frame") node(e, "group", e.title ? { label: String(e.title) } : {});
      else if (e.type === "shape" || e.type === "text" || e.type === "sticky") node(e, "text", { text: String(e.text || "") });
      else if (e.type === "note") { if (e.doc) node(e, "file", { file: title(e.doc) }); else node(e, "text", { text: String(e.md || "") }); }
      else if (e.type === "embed") { if (e.doc) node(e, "file", { file: title(e.doc) }); else skipped++; }
      else if (e.type === "mindmap") node(e, "text", { text: M.toOutline(list, e.id) || String(e.text || "") });
      else if (e.type !== "connector" && e.type !== "mmnode") skipped++; // pen strokes, pictures, groups
    }
    for (const e of list) {
      if (e.type !== "connector") continue; const a = e.from || {}, b = e.to || {};
      if (!made.has(a.id) || !made.has(b.id)) { skipped++; continue; }
      const c = colorOut((e.style || {}).stroke), fs = sideOf(a.a), ts = sideOf(b.a);
      edges.push(Object.assign({ id: e.id, fromNode: a.id }, fs ? { fromSide: fs } : {}, { fromEnd: e.sa && e.sa !== "none" ? "arrow" : "none", toNode: b.id }, ts ? { toSide: ts } : {}, { toEnd: e.ea === "none" ? "none" : "arrow" }, c ? { color: c } : {}, e.text ? { label: String(e.text) } : {}));
    }
    return { canvas: { nodes, edges }, skipped };
  }

  /** A JSON Canvas document as board elements. o.newId() makes an id; o.pageByFile(path) finds a page id for a file node (or null).
   *  Unknown nodes, edges to missing nodes and anything the board model refuses are left out and counted. @returns {{elements: any[], skipped: number}} */
  function fromCanvas(data, o = {}) {
    const plain = v => !!v && typeof v === "object" && !Array.isArray(v), str = (v, n) => (typeof v === "string" ? v : "").slice(0, n);
    if (!plain(data) || (data.nodes !== undefined && !Array.isArray(data.nodes)) || (data.edges !== undefined && !Array.isArray(data.edges)) || (!data.nodes && !data.edges)) throw new Error("not a JSON Canvas file");
    const out = [], ids = new Map(), newId = o.newId; let skipped = 0;
    const lim = (v, m) => Math.max(-m, Math.min(m, Math.round(v)));
    const add = el => { if (out.length >= M.MAX_ELEMENTS) return false; el.z = "V"; if (M.validateElement(el)) { if (!el.style) return false; delete el.style; if (M.validateElement(el)) return false; } out.push(el); return true; };
    for (const n of data.nodes || []) {
      if (!plain(n) || typeof n.id !== "string" || ids.has(n.id) || ![n.x, n.y, n.width, n.height].every(Number.isFinite)) { skipped++; continue; }
      const box = { id: newId(), x: lim(n.x, M.MAX_COORD), y: lim(n.y, M.MAX_COORD), w: Math.max(1, lim(n.width, M.MAX_SIZE)), h: Math.max(1, lim(n.height, M.MAX_SIZE)) }, c = colorIn(n.color);
      let el = null;
      if (n.type === "text") el = Object.assign(box, { type: "note", md: str(n.text, M.MAX_MD) });
      else if (n.type === "group") el = Object.assign(box, { type: "frame", title: str(n.label, M.MAX_TITLE) });
      else if (n.type === "link") { const u = str(n.url, 2000); el = Object.assign(box, { type: "note", md: /^https?:\/\/[^\s<>]+$/i.test(u) ? "<" + u + ">" : "`" + u.replace(/[`\n\r]/g, " ") + "`" }); }
      else if (n.type === "file") { const f = str(n.file, 500), pid = o.pageByFile ? o.pageByFile(f) : null; el = pid ? Object.assign(box, { type: "embed", doc: pid }) : Object.assign(box, { type: "note", md: "`" + (f + str(n.subpath, 200)).replace(/[`\n\r]/g, " ") + "`" }); }
      if (el && c && el.type !== "embed") el.style = el.type === "frame" ? { stroke: c } : { fill: c };
      if (el && add(el)) ids.set(n.id, el.id); else skipped++;
    }
    for (const e of data.edges || []) {
      if (!plain(e) || !ids.has(e.fromNode) || !ids.has(e.toNode)) { skipped++; continue; }
      const end = (id, side) => Object.assign({ id: ids.get(id) }, SIDES[side] ? { a: SIDES[side] } : { a: "auto" }), c = colorIn(e.color), label = str(e.label, M.MAX_TEXT);
      const el = Object.assign({ id: newId(), type: "connector", from: end(e.fromNode, e.fromSide), to: end(e.toNode, e.toSide), mode: "curve", sa: e.fromEnd === "arrow" ? "arrow" : "none", ea: e.toEnd === "none" ? "none" : "arrow" }, label ? { text: label } : {}, c ? { style: { stroke: c } } : {});
      if (!add(el)) skipped++;
    }
    M.spread(out.length).forEach((z, i) => { out[i].z = z; }); // the file's order is the stacking order; short keys however many there are
    return { elements: out, skipped };
  }

  /** A .canvas file as a new whiteboard page under parentId (a file node is matched to a page by its file name without folder and extension). */
  async function importFile(f, parentId) {
    const T = LXP("jcv."), data = SafeJSON.or(await TrellisInbound.fileText("import", f), null, { maxBytes: MAX_BYTES, maxDepth: 8 });
    const byName = new Map(AFP.pages({ all: true }).map(p => [AFP.titleOf(p).trim().toLowerCase(), p.id]));
    const r = fromCanvas(data, { newId, pageByFile: path => byName.get(String(path).split("/").pop().replace(/\.md$/i, "").trim().toLowerCase()) || null });
    const err = M.validateBoard(r.elements); if (err) throw new Error(err);
    const p = AFP.create({ title: String(f.name || "").replace(/\.canvas$/i, "").slice(0, 300), parentId: parentId || null }); AFP.update(p.id, { mode: "edgeless", edgeless: r.elements });
    if (r.skipped) toast(T("skippedIn", "{n} items of the file could not be read and were left out.", { n: r.skipped }));
    return { pages: [p] };
  }
  AFP.jsonCanvas = { toCanvas, fromCanvas, importFile, MAX_BYTES };
})();
