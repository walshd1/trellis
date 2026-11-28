// @ts-check
/* Trellis edgeless whiteboards: pure geometry (CONTRACT.md "Edgeless whiteboards"). No DOM, no globals besides its own
 * name; a classic script in the page and a CommonJS module for tests. Clean-room (behaviour of AFFiNE's edgeless mode
 * only; no code of it is used).
 *
 * World coordinates: x right, y down. An element's box is {x, y, w, h} before rotation; r (degrees, clockwise) turns it
 * about its centre. A view {tx, ty, s}: screen = world * s + t.
 *   rotate(px, py, cx, cy, deg) → [x, y];  corners(el) → [[x, y] × 4];  bbox(el) → axis-aligned box of the rotated element
 *   union(boxes);  contains(outer, inner);  intersects(a, b);  inflate(box, d);  toLocal(el, x, y) → [lx, ly] (unrotated, from x/y)
 *   hitShape(el, x, y, tol);  hitPolyline(pts, x, y, tol);  distSeg(px, py, ax, ay, bx, by);  segBoxHit(a, b, box)
 *   anchorPoint(el, a) → {x, y, dx, dy};  route(mode, start, end) → [{x, y}] (polyline / bezier control points);  pathD(mode, pts)
 *   routeMid(mode, pts, t) → {x, y};  arrowHead(kind, tip, from, size) → SVG path / circle spec
 *   smoothPath(pts flat) → SVG path d (quadratic through midpoints);  simplify(pts flat, eps) → flat (Ramer–Douglas–Peucker)
 *   snapMove(box, others, tol, grid?) → {dx, dy, guides};  align(boxes, how) → [{dx, dy}];  distribute(boxes, axis) → [{dx, dy}]
 *   resize(el, handle, px, py, keepRatio, min) → {x, y, w, h};  angleAt(cx, cy, px, py) → deg
 *   mindLayout(root, kids, sizes, layout) → Map id → {x, y, w, h, side, depth}
 *   zoomAt(view, s, sx, sy);  fit(box, vw, vh, pad, min, max) → view;  toWorld(view, sx, sy);  toScreen(view, wx, wy) */
"use strict";
const TrellisEdgelessGeom = (() => {
  const RAD = Math.PI / 180;
  /** @typedef {{x: number, y: number, w: number, h: number}} Box */
  /** @typedef {{x?: number, y?: number, w?: number, h?: number, r?: number, kind?: string, type?: string}} El */
  const num = (/** @type {any} */ v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const boxOf = (/** @type {El} */ e) => ({ x: num(e.x), y: num(e.y), w: Math.max(0, num(e.w)), h: Math.max(0, num(e.h)) });
  /** @param {number} px @param {number} py @param {number} cx @param {number} cy @param {number} deg @returns {[number, number]} */
  function rotate(px, py, cx, cy, deg) {
    if (!deg) return [px, py];
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD), dx = px - cx, dy = py - cy;
    return [cx + dx * c - dy * s, cy + dx * s + dy * c];
  }
  /** The four corners of the rotated element (nw, ne, se, sw). @param {El} e @returns {[number, number][]} */
  function corners(e) {
    const b = boxOf(e), cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = num(e.r);
    return /** @type {[number, number][]} */ ([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].map(([x, y]) => rotate(x, y, cx, cy, r)));
  }
  /** Axis-aligned bounding box of the rotated element. @param {El} e @returns {Box} */
  function bbox(e) {
    if (!num(e.r)) return boxOf(e);
    const cs = corners(e); const xs = cs.map(c => c[0]), ys = cs.map(c => c[1]);
    const x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  /** @param {Box[]} bs @returns {Box | null} */
  function union(bs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of bs) { if (!b) continue; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
    return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const contains = (/** @type {Box} */ o, /** @type {Box} */ i) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
  const intersects = (/** @type {Box} */ a, /** @type {Box} */ b) => a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  const inflate = (/** @type {Box} */ b, /** @type {number} */ d) => ({ x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d });
  /** A world point in the element's own (unrotated) frame, relative to its top-left. @param {El} e @param {number} x @param {number} y @returns {[number, number]} */
  function toLocal(e, x, y) { const b = boxOf(e); const [lx, ly] = rotate(x, y, b.x + b.w / 2, b.y + b.h / 2, -num(e.r)); return [lx - b.x, ly - b.y]; }
  /** Distance from a point to a segment. */
  function distSeg(/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ ax, /** @type {number} */ ay, /** @type {number} */ bx, /** @type {number} */ by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  /** Whether a polyline (flat [x0, y0, …]) passes within tol of the point. @param {number[]} pts @param {number} x @param {number} y @param {number} tol */
  function hitPolyline(pts, x, y, tol) {
    if (pts.length === 2) return Math.hypot(pts[0] - x, pts[1] - y) <= tol;
    for (let i = 0; i + 3 < pts.length; i += 2) if (distSeg(x, y, pts[i], pts[i + 1], pts[i + 2], pts[i + 3]) <= tol) return true;
    return false;
  }
  /** Inside a convex polygon given as [[x, y], …] (either winding). */
  function inPoly(/** @type {[number, number][]} */ poly, /** @type {number} */ x, /** @type {number} */ y) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
    }
    return inside;
  }
  /** The outline of a shape kind in local coordinates. @param {string} kind @param {number} w @param {number} h @returns {[number, number][] | null} */
  function outline(kind, w, h) {
    if (kind === "triangle") return [[w / 2, 0], [w, h], [0, h]];
    if (kind === "diamond") return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]];
    return null;
  }
  /**
   * Whether the point hits the element's area (a rotated rectangle, ellipse, triangle or diamond), within tol outside it.
   * @param {El} e @param {number} x @param {number} y @param {number} [tol]
   */
  function hitShape(e, x, y, tol = 0) {
    const b = boxOf(e); const [lx, ly] = toLocal(e, x, y);
    if (lx < -tol || ly < -tol || lx > b.w + tol || ly > b.h + tol) return false;
    const k = e.type === "shape" ? e.kind || "rect" : "rect";
    if (k === "ellipse") { const rx = b.w / 2 + tol, ry = b.h / 2 + tol; if (rx <= 0 || ry <= 0) return false; const dx = (lx - b.w / 2) / rx, dy = (ly - b.h / 2) / ry; return dx * dx + dy * dy <= 1; }
    const poly = outline(k, b.w, b.h);
    if (poly) {
      if (inPoly(poly, lx, ly)) return true;
      for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; if (distSeg(lx, ly, p[0], p[1], q[0], q[1]) <= tol) return true; }
      return false;
    }
    return true;
  }
  /** Whether segment a→b touches the box (eraser sweeps). @param {{x: number, y: number}} a @param {{x: number, y: number}} b @param {Box} box */
  function segBoxHit(a, b, box) {
    const inB = (/** @type {{x: number, y: number}} */ p) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;
    if (inB(a) || inB(b)) return true;
    const edges = [[box.x, box.y, box.x + box.w, box.y], [box.x + box.w, box.y, box.x + box.w, box.y + box.h], [box.x, box.y + box.h, box.x + box.w, box.y + box.h], [box.x, box.y, box.x, box.y + box.h]];
    return edges.some(([x1, y1, x2, y2]) => segsCross(a.x, a.y, b.x, b.y, x1, y1, x2, y2));
  }
  function segsCross(/** @type {number[]} */ ...v) {
    const [ax, ay, bx, by, cx, cy, dx, dy] = v;
    const o = (/** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ qx, /** @type {number} */ qy, /** @type {number} */ rx, /** @type {number} */ ry) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
    return o(ax, ay, bx, by, cx, cy) !== o(ax, ay, bx, by, dx, dy) && o(cx, cy, dx, dy, ax, ay) !== o(cx, cy, dx, dy, bx, by);
  }

  /* ---------- connectors ---------- */
  /** @typedef {{x: number, y: number, dx: number, dy: number}} End  dx/dy: the direction the line leaves in (0 = free) */
  /**
   * The world point of anchor a on element e: a = [fx, fy] (fractions of its box, rotated with it) or "auto" (resolved by the
   * caller with autoAnchor). The direction is the outward normal of the nearest side.
   * @param {El} e @param {[number, number]} a @returns {End}
   */
  function anchorPoint(e, a) {
    const b = boxOf(e), cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = num(e.r);
    const fx = Math.max(0, Math.min(1, a[0])), fy = Math.max(0, Math.min(1, a[1]));
    const [x, y] = rotate(b.x + fx * b.w, b.y + fy * b.h, cx, cy, r);
    // outward direction: the side the anchor is closest to
    const ds = [[fy, 0, -1], [1 - fx, 1, 0], [1 - fy, 0, 1], [fx, -1, 0]].sort((p, q) => p[0] - q[0])[0];
    const [dx, dy] = rotate(ds[1], ds[2], 0, 0, r);
    return { x, y, dx, dy };
  }
  /** The side-midpoint anchor of e facing point (tx, ty). @param {El} e @param {number} tx @param {number} ty @returns {[number, number]} */
  function autoAnchor(e, tx, ty) {
    const [lx, ly] = toLocal(e, tx, ty); const b = boxOf(e);
    const nx = b.w ? (lx - b.w / 2) / b.w : 0, ny = b.h ? (ly - b.h / 2) / b.h : 0;
    if (Math.abs(nx) >= Math.abs(ny)) return nx >= 0 ? [1, 0.5] : [0, 0.5];
    return ny >= 0 ? [0.5, 1] : [0.5, 0];
  }
  /**
   * The points of a connector from start to end: straight → [s, e]; curve → [s, c1, c2, e] (cubic Bézier controls along
   * the ends' directions); elbow → an orthogonal polyline that leaves and enters along the ends' directions.
   * @param {string} mode @param {End} s @param {End} e @returns {{x: number, y: number}[]}
   */
  function route(mode, s, e) {
    const P = (/** @type {number} */ x, /** @type {number} */ y) => ({ x, y });
    if (mode === "curve") {
      const d = Math.max(40, Math.hypot(e.x - s.x, e.y - s.y) / 2.5);
      const sd = s.dx || s.dy ? [s.dx, s.dy] : [e.x - s.x, e.y - s.y].map(v => v / (Math.hypot(e.x - s.x, e.y - s.y) || 1));
      const ed = e.dx || e.dy ? [e.dx, e.dy] : [s.x - e.x, s.y - e.y].map(v => v / (Math.hypot(e.x - s.x, e.y - s.y) || 1));
      return [P(s.x, s.y), P(s.x + sd[0] * d, s.y + sd[1] * d), P(e.x + ed[0] * d, e.y + ed[1] * d), P(e.x, e.y)];
    }
    if (mode !== "elbow") return [P(s.x, s.y), P(e.x, e.y)];
    const G = 24; // stub length out of each element
    const horiz = (/** @type {End} */ p, /** @type {End} */ q) => (p.dx || p.dy ? Math.abs(p.dx) >= Math.abs(p.dy) : Math.abs(q.x - p.x) >= Math.abs(q.y - p.y));
    const sh = horiz(s, e), eh = horiz(e, s);
    const sx = s.x + (s.dx || s.dy ? Math.round(s.dx) * G : 0), sy = s.y + (s.dx || s.dy ? Math.round(s.dy) * G : 0);
    const ex = e.x + (e.dx || e.dy ? Math.round(e.dx) * G : 0), ey = e.y + (e.dx || e.dy ? Math.round(e.dy) * G : 0);
    const pts = [P(s.x, s.y), P(sx, sy)];
    if (sh && eh) { const mx = (sx + ex) / 2; pts.push(P(mx, sy), P(mx, ey)); }
    else if (!sh && !eh) { const my = (sy + ey) / 2; pts.push(P(sx, my), P(ex, my)); }
    else if (sh) pts.push(P(ex, sy));
    else pts.push(P(sx, ey));
    pts.push(P(ex, ey), P(e.x, e.y));
    // drop repeated and collinear points
    const out = [];
    for (const p of pts) {
      const n = out.length;
      if (n && Math.abs(out[n - 1].x - p.x) < 1e-9 && Math.abs(out[n - 1].y - p.y) < 1e-9) continue;
      if (n >= 2) { const a = out[n - 2], b = out[n - 1]; if ((Math.abs(a.x - b.x) < 1e-9 && Math.abs(b.x - p.x) < 1e-9) || (Math.abs(a.y - b.y) < 1e-9 && Math.abs(b.y - p.y) < 1e-9)) { out[n - 1] = p; continue; } }
      out.push(p);
    }
    return out;
  }
  const f2 = (/** @type {number} */ v) => String(Math.round(v * 100) / 100);
  /** SVG path data for route()'s points. @param {string} mode @param {{x: number, y: number}[]} pts */
  function pathD(mode, pts) {
    if (!pts.length) return "";
    if (mode === "curve" && pts.length === 4) return `M${f2(pts[0].x)} ${f2(pts[0].y)}C${f2(pts[1].x)} ${f2(pts[1].y)} ${f2(pts[2].x)} ${f2(pts[2].y)} ${f2(pts[3].x)} ${f2(pts[3].y)}`;
    return "M" + pts.map(p => f2(p.x) + " " + f2(p.y)).join("L");
  }
  /** A point at fraction t along the route (bezier: by parameter; polyline: by length). */
  function routeMid(/** @type {string} */ mode, /** @type {{x: number, y: number}[]} */ pts, t = 0.5) {
    if (mode === "curve" && pts.length === 4) { const u = 1 - t; const [a, b, c, d] = pts; return { x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y }; }
    let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    let want = L * t;
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (want <= l || i === pts.length - 1) { const k = l ? Math.min(1, want / l) : 0; return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k }; } want -= l; }
    return pts[0] || { x: 0, y: 0 };
  }
  /** Points to hit-test a route as a polyline (curves sampled). @returns {number[]} */
  function routePolyline(/** @type {string} */ mode, /** @type {{x: number, y: number}[]} */ pts) {
    if (mode === "curve" && pts.length === 4) { const out = []; for (let i = 0; i <= 16; i++) { const p = routeMid(mode, pts, i / 16); out.push(p.x, p.y); } return out; }
    return pts.flatMap(p => [p.x, p.y]);
  }
  /** An arrowhead at tip, pointing away from `from`: {d, closed} (SVG path in world units). size: its length. */
  function arrowHead(/** @type {string} */ kind, /** @type {{x: number, y: number}} */ tip, /** @type {{x: number, y: number}} */ from, size = 12) {
    if (!kind || kind === "none") return null;
    const ang = Math.atan2(tip.y - from.y, tip.x - from.x); const c = Math.cos(ang), s = Math.sin(ang);
    const P = (/** @type {number} */ bx, /** @type {number} */ by) => f2(tip.x + bx * c - by * s) + " " + f2(tip.y + bx * s + by * c);
    if (kind === "arrow") return { d: `M${P(-size, -size * 0.55)}L${P(0, 0)}L${P(-size, size * 0.55)}`, closed: false };
    if (kind === "triangle") return { d: `M${P(0, 0)}L${P(-size, -size * 0.5)}L${P(-size, size * 0.5)}Z`, closed: true };
    if (kind === "diamond") return { d: `M${P(0, 0)}L${P(-size * 0.5, -size * 0.4)}L${P(-size, 0)}L${P(-size * 0.5, size * 0.4)}Z`, closed: true };
    if (kind === "circle") { const r = size * 0.4; const cx = tip.x - c * r, cy = tip.y - s * r; return { d: `M${f2(cx - r)} ${f2(cy)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0Z`, closed: true }; }
    return null;
  }

  /* ---------- freehand strokes ---------- */
  /** A smooth SVG path through the points (flat array): quadratic curves through the midpoints of consecutive points. */
  function smoothPath(/** @type {number[]} */ p) {
    const n = p.length / 2; if (n < 1) return "";
    if (n === 1) return `M${f2(p[0])} ${f2(p[1])}l0.01 0`;
    if (n === 2) return `M${f2(p[0])} ${f2(p[1])}L${f2(p[2])} ${f2(p[3])}`;
    let d = `M${f2(p[0])} ${f2(p[1])}L${f2((p[0] + p[2]) / 2)} ${f2((p[1] + p[3]) / 2)}`;
    for (let i = 1; i < n - 1; i++) { const x = p[i * 2], y = p[i * 2 + 1], nx = p[i * 2 + 2], ny = p[i * 2 + 3]; d += `Q${f2(x)} ${f2(y)} ${f2((x + nx) / 2)} ${f2((y + ny) / 2)}`; }
    return d + `L${f2(p[p.length - 2])} ${f2(p[p.length - 1])}`;
  }
  /** Ramer–Douglas–Peucker simplification of a flat point list (iterative). @param {number[]} p @param {number} eps @returns {number[]} */
  function simplify(p, eps) {
    const n = p.length / 2; if (n <= 2) return p.slice();
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const stack = [[0, n - 1]];
    while (stack.length) {
      const [a, b] = /** @type {number[]} */ (stack.pop()); let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) { const d = distSeg(p[i * 2], p[i * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]); if (d > md) { md = d; mi = i; } }
      if (md > eps && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
    }
    const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
    return out;
  }

  /* ---------- snapping, alignment, distribution ---------- */
  /** @typedef {{x1: number, y1: number, x2: number, y2: number}} Guide */
  /**
   * Snap a moving box to the edges and centres of other boxes (within tol world units), else to the grid (grid > 0).
   * Returns the correction and the guide lines to draw. @param {Box} m @param {Box[]} others @param {number} tol @param {number} [grid]
   * @returns {{dx: number, dy: number, guides: Guide[]}}
   */
  function snapMove(m, others, tol, grid = 0) {
    const xs = [m.x, m.x + m.w / 2, m.x + m.w], ys = [m.y, m.y + m.h / 2, m.y + m.h];
    let bx = null, by = null;
    for (const o of others) {
      const oxs = [o.x, o.x + o.w / 2, o.x + o.w], oys = [o.y, o.y + o.h / 2, o.y + o.h];
      for (const a of xs) for (const b of oxs) { const d = b - a; if (Math.abs(d) <= tol && (!bx || Math.abs(d) < Math.abs(bx.d) - 1e-9)) bx = { d, at: b, o }; }
      for (const a of ys) for (const b of oys) { const d = b - a; if (Math.abs(d) <= tol && (!by || Math.abs(d) < Math.abs(by.d) - 1e-9)) by = { d, at: b, o }; }
    }
    let dx = bx ? bx.d : 0, dy = by ? by.d : 0;
    if (!bx && grid > 0) dx = Math.round(m.x / grid) * grid - m.x;
    if (!by && grid > 0) dy = Math.round(m.y / grid) * grid - m.y;
    /** @type {Guide[]} */ const guides = [];
    if (bx) { const o = bx.o; guides.push({ x1: bx.at, y1: Math.min(m.y + dy, o.y), x2: bx.at, y2: Math.max(m.y + dy + m.h, o.y + o.h) }); }
    if (by) { const o = by.o; guides.push({ x1: Math.min(m.x + dx, o.x), y1: by.at, x2: Math.max(m.x + dx + m.w, o.x + o.w), y2: by.at }); }
    return { dx, dy, guides };
  }
  /** Offsets that align boxes: left | center | right | top | middle | bottom (to the selection's bounds). @param {Box[]} bs @param {string} how */
  function align(bs, how) {
    const u = union(bs); if (!u) return [];
    return bs.map(b => {
      switch (how) {
        case "left": return { dx: u.x - b.x, dy: 0 };
        case "center": return { dx: u.x + u.w / 2 - (b.x + b.w / 2), dy: 0 };
        case "right": return { dx: u.x + u.w - (b.x + b.w), dy: 0 };
        case "top": return { dx: 0, dy: u.y - b.y };
        case "middle": return { dx: 0, dy: u.y + u.h / 2 - (b.y + b.h / 2) };
        case "bottom": return { dx: 0, dy: u.y + u.h - (b.y + b.h) };
        default: return { dx: 0, dy: 0 };
      }
    });
  }
  /** Offsets that space boxes evenly along x ("h") or y ("v"), keeping the outermost two (equal gaps). @param {Box[]} bs @param {string} axis */
  function distribute(bs, axis) {
    const out = bs.map(() => ({ dx: 0, dy: 0 })); if (bs.length < 3) return out;
    const k = axis === "v" ? "y" : "x", s = axis === "v" ? "h" : "w";
    const order = bs.map((b, i) => i).sort((a, b) => bs[a][k] - bs[b][k]);
    const first = bs[order[0]], last = bs[order[order.length - 1]];
    const total = order.reduce((t, i) => t + bs[i][s], 0);
    const gap = (last[k] + last[s] - first[k] - total) / (order.length - 1);
    let at = first[k];
    order.forEach(i => { const d = at - bs[i][k]; if (k === "x") out[i].dx = d; else out[i].dy = d; at += bs[i][s] + gap; });
    return out;
  }

  /* ---------- resize and rotate ---------- */
  const HANDLES = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  /**
   * The new box when handle (nw, n, ne, e, se, s, sw, w) of a rotated element is dragged to world point (px, py): the
   * opposite handle stays put in world coordinates. keepRatio keeps the aspect ratio (corner handles). min: smallest side.
   * @param {El} e @param {string} handle @param {number} px @param {number} py @param {boolean} [keepRatio] @param {number} [min]
   * @returns {Box}
   */
  function resize(e, handle, px, py, keepRatio = false, min = 4) {
    const b = boxOf(e), r = num(e.r); const h = /** @type {[number, number]} */ (HANDLES[/** @type {keyof typeof HANDLES} */ (handle)] || [1, 1]);
    // the fixed point: the opposite handle, in world coordinates
    const [fx, fy] = rotate(b.x + (1 - h[0]) * b.w, b.y + (1 - h[1]) * b.h, b.x + b.w / 2, b.y + b.h / 2, r);
    const [lx, ly] = rotate(px - fx, py - fy, 0, 0, -r); // the pointer relative to it, in the element's own frame
    let w = h[0] === 0.5 ? b.w : Math.max(min, Math.abs(lx)), hh = h[1] === 0.5 ? b.h : Math.max(min, Math.abs(ly));
    if (keepRatio && h[0] !== 0.5 && h[1] !== 0.5 && b.w > 0 && b.h > 0) { const k = Math.max(w / b.w, hh / b.h); w = Math.max(min, b.w * k); hh = Math.max(min, b.h * k); }
    // the centre relative to the fixed point (the box may flip past it), then back to world coordinates
    const cx = h[0] === 0.5 ? 0 : (lx >= 0 ? 1 : -1) * (w / 2), cy = h[1] === 0.5 ? 0 : (ly >= 0 ? 1 : -1) * (hh / 2);
    const [wx, wy] = rotate(cx, cy, 0, 0, r);
    return { x: fx + wx - w / 2, y: fy + wy - hh / 2, w, h: hh };
  }
  /** Rotation (degrees, clockwise from "up") of the pointer around a centre. */
  const angleAt = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ px, /** @type {number} */ py) => (Math.atan2(py - cy, px - cx) / RAD + 90 + 360) % 360;

  /* ---------- mind-map layout ---------- */
  /**
   * Positions of a mind map's nodes. root: {id, x, y} (its top-left); kids: Map parent id → child nodes (in order); sizes:
   * Map id → {w, h}; layout: right | left | balanced | radial. Collapsed nodes' children are left out. Returns Map id →
   * {x, y, w, h, side (1 right, -1 left), depth, parent}.
   * @param {{id: string, x: number, y: number}} root @param {Map<string, {id: string, collapsed?: boolean}[]>} kids @param {Map<string, {w: number, h: number}>} sizes @param {string} layout
   */
  function mindLayout(root, kids, sizes, layout) {
    const HG = 48, VG = 14; const out = new Map();
    const sz = (/** @type {string} */ id) => sizes.get(id) || { w: 120, h: 36 };
    const rs = sz(root.id); out.set(root.id, { x: num(root.x), y: num(root.y), w: rs.w, h: rs.h, side: 0, depth: 0, parent: null });
    const kidsOf = (/** @type {{id: string, collapsed?: boolean}} */ n) => (n.collapsed ? [] : kids.get(n.id) || []);
    const seen = new Set([root.id]);
    /** subtree height (memo) */ const H = new Map();
    const height = (/** @type {{id: string, collapsed?: boolean}} */ n, /** @type {number} */ d) => {
      if (H.has(n.id)) return H.get(n.id);
      const cs = d > 60 ? [] : kidsOf(n).filter(c => !seen.has(c.id)); cs.forEach(c => seen.add(c.id));
      const ch = cs.reduce((t, c, i) => t + height(c, d + 1) + (i ? VG : 0), 0);
      const v = Math.max(sz(n.id).h, ch); H.set(n.id, v); return v;
    };
    const rootNode = { id: root.id };
    const top = kids.get(root.id) || [];
    if (layout === "radial") {
      top.forEach(c => seen.add(c.id));
      const leaves = (/** @type {{id: string, collapsed?: boolean}} */ n, /** @type {number} */ d) => { const cs = d > 60 ? [] : kidsOf(n); return cs.length ? cs.reduce((t, c) => t + leaves(c, d + 1), 0) : 1; };
      const total = top.reduce((t, c) => t + leaves(c, 1), 0) || 1;
      const cx = num(root.x) + rs.w / 2, cy = num(root.y) + rs.h / 2;
      const place = (/** @type {{id: string, collapsed?: boolean}} */ n, /** @type {number} */ a0, /** @type {number} */ a1, /** @type {number} */ depth, /** @type {string} */ parent) => {
        const s = sz(n.id); const a = (a0 + a1) / 2; const R = depth * 170 + Math.max(rs.w, rs.h) / 2;
        const x = cx + Math.cos(a) * R - s.w / 2, y = cy + Math.sin(a) * R - s.h / 2;
        out.set(n.id, { x, y, w: s.w, h: s.h, side: Math.cos(a) >= 0 ? 1 : -1, depth, parent });
        const cs = depth > 60 ? [] : kidsOf(n); const L = cs.reduce((t, c) => t + leaves(c, depth + 1), 0) || 1; let at = a0;
        cs.forEach(c => { const span = ((a1 - a0) * leaves(c, depth + 1)) / L; place(c, at, at + span, depth + 1, n.id); at += span; });
      };
      let at = -Math.PI / 2; top.forEach(c => { const span = (2 * Math.PI * leaves(c, 1)) / total; place(c, at, at + span, 1, root.id); at += span; });
      return out;
    }
    // tree layouts: split the root's children into the right and the left side
    let right = top, left = /** @type {typeof top} */ ([]);
    if (layout === "left") { left = top; right = []; }
    else if (layout === "balanced") {
      top.forEach(c => height(c, 1)); const tot = top.reduce((t, c) => t + H.get(c.id), 0); let acc = 0; right = []; left = [];
      top.forEach(c => { if (acc < tot / 2 || !right.length) { right.push(c); acc += H.get(c.id); } else left.push(c); });
    }
    const side = (/** @type {typeof top} */ list, /** @type {number} */ dir) => {
      list.forEach(c => height(c, 1));
      const tot = list.reduce((t, c, i) => t + H.get(c.id) + (i ? VG : 0), 0);
      let y = num(root.y) + rs.h / 2 - tot / 2;
      const placeKids = (/** @type {typeof top} */ cs, /** @type {{x: number, w: number}} */ pBox, /** @type {number} */ y0, /** @type {number} */ depth, /** @type {string} */ parent) => {
        let yy = y0;
        cs.forEach(c => {
          const s = sz(c.id), hgt = H.get(c.id) || s.h;
          const x = dir > 0 ? pBox.x + pBox.w + HG : pBox.x - HG - s.w;
          const ny = yy + hgt / 2 - s.h / 2; const box = { x, y: ny, w: s.w, h: s.h, side: dir, depth, parent };
          out.set(c.id, box);
          const gc = depth > 60 ? [] : kidsOf(c).filter(k => H.has(k.id));
          const gt = gc.reduce((t, k, i) => t + H.get(k.id) + (i ? VG : 0), 0);
          placeKids(gc, box, yy + hgt / 2 - gt / 2, depth + 1, c.id);
          yy += hgt + VG;
        });
      };
      placeKids(list, { x: num(root.x), w: rs.w }, y, 1, root.id);
    };
    side(right, 1); side(left, -1); void rootNode;
    return out;
  }

  /* ---------- views ---------- */
  /** @typedef {{tx: number, ty: number, s: number}} View */
  const toWorld = (/** @type {View} */ v, /** @type {number} */ sx, /** @type {number} */ sy) => ({ x: (sx - v.tx) / v.s, y: (sy - v.ty) / v.s });
  const toScreen = (/** @type {View} */ v, /** @type {number} */ wx, /** @type {number} */ wy) => ({ x: wx * v.s + v.tx, y: wy * v.s + v.ty });
  /** The view zoomed to scale s keeping the world point under screen point (sx, sy) in place. @param {View} v @param {number} s @param {number} sx @param {number} sy @returns {View} */
  function zoomAt(v, s, sx, sy) { const w = toWorld(v, sx, sy); return { s, tx: sx - w.x * s, ty: sy - w.y * s }; }
  /** The view that shows box inside a vw × vh viewport with pad pixels around it, scale clamped to [min, max]. @param {Box} b @param {number} vw @param {number} vh @param {number} pad @param {number} min @param {number} max @returns {View} */
  function fit(b, vw, vh, pad, min, max) {
    const s = Math.max(min, Math.min(max, Math.min((vw - 2 * pad) / Math.max(1, b.w), (vh - 2 * pad) / Math.max(1, b.h))));
    return { s, tx: vw / 2 - (b.x + b.w / 2) * s, ty: vh / 2 - (b.y + b.h / 2) * s };
  }
  return { rotate, corners, bbox, union, contains, intersects, inflate, toLocal, distSeg, hitPolyline, hitShape, inPoly, outline, segBoxHit, anchorPoint, autoAnchor, route, pathD, routeMid, routePolyline, arrowHead,
    smoothPath, simplify, snapMove, align, distribute, HANDLES, resize, angleAt, mindLayout, toWorld, toScreen, zoomAt, fit, f2 };
})();
if (typeof module === "object" && module) module.exports = TrellisEdgelessGeom;
