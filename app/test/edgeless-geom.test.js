/* lib/edgeless-geom.js: hit testing, bounding boxes under rotation, connector anchoring and routing, snapping, align /
   distribute, resize of rotated boxes, stroke smoothing, mind-map layouts and view maths. Run: node app/test/edgeless-geom.test.js */
"use strict";
const assert = require("node:assert");
const G = require("../lib/edgeless-geom.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const near = (a, b, eps = 1e-6, m = "") => assert.ok(Math.abs(a - b) <= eps, `${m} ${a} ≈ ${b}`);

ok("EG-01 bounding boxes under rotation: 0°, 90°, 45° and union / contains / intersects", () => {
  const e = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepStrictEqual(G.bbox(e), { x: 0, y: 0, w: 100, h: 50 });
  const b90 = G.bbox(Object.assign({ r: 90 }, e)); near(b90.x, 25); near(b90.y, -25); near(b90.w, 50); near(b90.h, 100);
  const b45 = G.bbox(Object.assign({ r: 45 }, e)); const d = (100 + 50) / Math.SQRT2; near(b45.w, d); near(b45.h, d); near(b45.x + b45.w / 2, 50); near(b45.y + b45.h / 2, 25);
  assert.deepStrictEqual(G.union([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: -5, w: 5, h: 5 }]), { x: 0, y: -5, w: 25, h: 15 });
  assert.strictEqual(G.union([]), null);
  assert.ok(G.contains({ x: 0, y: 0, w: 10, h: 10 }, { x: 1, y: 1, w: 2, h: 2 }) && !G.contains({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 1, w: 2, h: 2 }));
  assert.ok(G.intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 }) && !G.intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 0, w: 1, h: 1 }));
  assert.deepStrictEqual(G.bbox({ x: NaN, y: "x", w: -3 }), { x: 0, y: 0, w: 0, h: 0 }, "junk never yields NaN");
});

ok("EG-02 hit testing: rectangle, ellipse, triangle, diamond (rotated too), polylines with tolerance", () => {
  const r = { type: "shape", kind: "rect", x: 0, y: 0, w: 100, h: 50 };
  assert.ok(G.hitShape(r, 50, 25) && !G.hitShape(r, 101, 25) && G.hitShape(r, 103, 25, 4));
  const el = Object.assign({}, r, { kind: "ellipse" });
  assert.ok(G.hitShape(el, 50, 25) && !G.hitShape(el, 3, 3), "ellipse corners are outside");
  const tri = Object.assign({}, r, { kind: "triangle" }); assert.ok(G.hitShape(tri, 50, 40) && !G.hitShape(tri, 5, 5));
  const dia = Object.assign({}, r, { kind: "diamond" }); assert.ok(G.hitShape(dia, 50, 25) && !G.hitShape(dia, 5, 5) && G.hitShape(dia, 5, 5, 20));
  const rot = Object.assign({}, r, { r: 90 }); assert.ok(G.hitShape(rot, 50, -20) && !G.hitShape(rot, 95, 25), "rotated 90°: tall");
  assert.ok(G.hitPolyline([0, 0, 100, 0], 50, 3, 4) && !G.hitPolyline([0, 0, 100, 0], 50, 6, 4) && G.hitPolyline([5, 5], 6, 6, 2));
  assert.ok(G.segBoxHit({ x: -10, y: 5 }, { x: 20, y: 5 }, { x: 0, y: 0, w: 10, h: 10 }) && !G.segBoxHit({ x: -10, y: 20 }, { x: 20, y: 20 }, { x: 0, y: 0, w: 10, h: 10 }));
});

ok("EG-03 connectors: anchors follow rotation, auto anchors face the other end, routes for straight / elbow / curve, label midpoint, arrowheads", () => {
  const a = { x: 0, y: 0, w: 100, h: 50 }, b = { x: 300, y: 40, w: 100, h: 50 };
  const e = G.anchorPoint(a, [1, 0.5]); assert.deepStrictEqual([e.x, e.y, e.dx, e.dy], [100, 25, 1, 0]);
  const r = G.anchorPoint(Object.assign({ r: 90 }, a), [1, 0.5]); near(r.x, 50); near(r.y, 75); near(r.dx, 0); near(r.dy, 1);
  assert.deepStrictEqual(G.autoAnchor(a, 350, 65), [1, 0.5]); assert.deepStrictEqual(G.autoAnchor(a, 350, 225), [0.5, 1], "normalised by the box: far below wins"); assert.deepStrictEqual(G.autoAnchor(a, 50, 500), [0.5, 1]); assert.deepStrictEqual(G.autoAnchor(a, -400, 25), [0, 0.5]);
  const s = G.anchorPoint(a, G.autoAnchor(a, 350, 65)), t = G.anchorPoint(b, G.autoAnchor(b, 50, 25));
  assert.deepStrictEqual(G.route("straight", s, t), [{ x: 100, y: 25 }, { x: 300, y: 65 }]);
  const el = G.route("elbow", s, t);
  assert.deepStrictEqual(el[0], { x: 100, y: 25 }); assert.deepStrictEqual(el[el.length - 1], { x: 300, y: 65 });
  for (let i = 1; i < el.length; i++) assert.ok(el[i].x === el[i - 1].x || el[i].y === el[i - 1].y, "orthogonal segment " + i);
  assert.ok(el[1].x > 100, "leaves rightwards");
  const cv = G.route("curve", s, t); assert.strictEqual(cv.length, 4); assert.ok(cv[1].x > s.x && cv[2].x < t.x, "controls along the end directions");
  assert.match(G.pathD("curve", cv), /^M100 25C/); assert.match(G.pathD("elbow", el), /^M100 25L/);
  const mid = G.routeMid("straight", [{ x: 0, y: 0 }, { x: 10, y: 0 }]); assert.deepStrictEqual(mid, { x: 5, y: 0 });
  near(G.routeMid("elbow", [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }]).x, 10);
  assert.strictEqual(G.routePolyline("curve", cv).length, 34);
  for (const k of ["arrow", "triangle", "circle", "diamond"]) assert.ok(G.arrowHead(k, { x: 10, y: 0 }, { x: 0, y: 0 }).d.startsWith("M"), k);
  assert.strictEqual(G.arrowHead("none", { x: 0, y: 0 }, { x: 1, y: 0 }), null);
  // following moved elements: the same anchor on a moved box moves with it
  const moved = G.anchorPoint(Object.assign({}, a, { x: 40 }), [1, 0.5]); assert.strictEqual(moved.x, 140);
});

ok("EG-04 snapping to other elements' edges and centres (with guides), else to the grid; align and distribute", () => {
  const s = G.snapMove({ x: 103, y: 50, w: 50, h: 20 }, [{ x: 0, y: 0, w: 100, h: 40 }], 5);
  assert.strictEqual(s.dx, -3, "left edge snaps to the other's right edge"); assert.strictEqual(s.guides.length, 1); assert.strictEqual(s.guides[0].x1, 100);
  const c = G.snapMove({ x: 26, y: 200, w: 50, h: 20 }, [{ x: 0, y: 0, w: 100, h: 40 }], 2); assert.strictEqual(c.dx, -1, "centre to centre (51 → 50)");
  const g = G.snapMove({ x: 33, y: 47, w: 10, h: 10 }, [], 5, 20); assert.deepStrictEqual([g.dx, g.dy], [7, -7]);
  const none = G.snapMove({ x: 500, y: 500, w: 1, h: 1 }, [{ x: 0, y: 0, w: 10, h: 10 }], 5); assert.deepStrictEqual([none.dx, none.dy, none.guides.length], [0, 0, 0]);
  const bs = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 20, w: 30, h: 10 }, { x: 20, y: 60, w: 10, h: 40 }];
  assert.deepStrictEqual(G.align(bs, "left").map(d => d.dx), [0, -50, -20]);
  assert.deepStrictEqual(G.align(bs, "right").map(d => d.dx), [70, 0, 50]);
  assert.deepStrictEqual(G.align(bs, "center").map(d => d.dx), [35, -25, 15]);
  assert.deepStrictEqual(G.align(bs, "top").map(d => d.dy), [0, -20, -60]);
  assert.deepStrictEqual(G.align(bs, "bottom").map(d => d.dy), [90, 70, 0]);
  assert.deepStrictEqual(G.align(bs, "middle").map(d => d.dy), [45, 25, -30]);
  const dist = G.distribute([{ x: 0, y: 0, w: 10, h: 1 }, { x: 15, y: 0, w: 10, h: 1 }, { x: 90, y: 0, w: 10, h: 1 }], "h");
  assert.deepStrictEqual(dist.map(d => d.dx), [0, 30, 0], "equal gaps (35)");
});

ok("EG-05 resize keeps the opposite handle fixed, also when rotated; keep-ratio; flipping past it; rotation angles", () => {
  const e = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepStrictEqual(G.resize(e, "se", 150, 80), { x: 0, y: 0, w: 150, h: 80 });
  assert.deepStrictEqual(G.resize(e, "nw", -20, -10), { x: -20, y: -10, w: 120, h: 60 });
  assert.deepStrictEqual(G.resize(e, "e", 140, 999), { x: 0, y: 0, w: 140, h: 50 }, "edge handle changes one side");
  assert.deepStrictEqual(G.resize(e, "se", -50, 80), { x: -50, y: 0, w: 50, h: 80 }, "flips past the fixed corner");
  const k = G.resize(e, "se", 200, 60, true); assert.deepStrictEqual([k.w, k.h], [200, 100], "keeps 2:1");
  const r = Object.assign({ r: 90 }, e); const before = G.corners(r)[0]; // nw corner stays when se moves
  const nb = G.resize(r, "se", -100, 300); const after = G.corners(Object.assign({ r: 90 }, nb))[0];
  near(after[0], before[0], 1e-6, "x"); near(after[1], before[1], 1e-6, "y");
  near(G.angleAt(0, 0, 0, -10), 0); near(G.angleAt(0, 0, 10, 0), 90); near(G.angleAt(0, 0, 0, 10), 180);
});

ok("EG-06 strokes: smoothing makes a valid path through every point count; simplification keeps the shape", () => {
  assert.match(G.smoothPath([1, 2]), /^M1 2l/); assert.strictEqual(G.smoothPath([0, 0, 10, 10]), "M0 0L10 10");
  const d = G.smoothPath([0, 0, 10, 0, 20, 10, 30, 10]); assert.match(d, /^M0 0L5 0Q10 0 15 5Q20 10 25 10L30 10$/);
  const line = []; for (let i = 0; i <= 100; i++) line.push(i, i % 2 ? 0.1 : 0);
  assert.deepStrictEqual(G.simplify(line, 0.5), [0, 0, 100, 0], "a noisy straight line → two points");
  const corner = [0, 0, 50, 0, 100, 0, 100, 50, 100, 100]; assert.deepStrictEqual(G.simplify(corner, 1), [0, 0, 100, 0, 100, 100]);
});

ok("EG-07 mind-map layouts: right, left, balanced and radial; collapsed branches hide their children; no overlap between siblings", () => {
  const root = { id: "r", x: 0, y: 0 };
  const kids = new Map([["r", [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }]], ["a", [{ id: "a1" }, { id: "a2" }]]]);
  const sizes = new Map([["r", { w: 120, h: 40 }]]);
  const R = G.mindLayout(root, kids, sizes, "right");
  ["a", "b", "c", "d", "a1", "a2"].forEach(id => assert.ok(R.get(id).x > 120, id + " is right of the root"));
  assert.ok(R.get("a1").x > R.get("a").x + R.get("a").w, "grandchildren further right");
  const ys = ["a", "b", "c", "d"].map(id => R.get(id)); for (let i = 1; i < ys.length; i++) assert.ok(ys[i].y >= ys[i - 1].y + ys[i - 1].h, "siblings do not overlap");
  const L = G.mindLayout(root, kids, sizes, "left"); ["a", "b", "c", "d"].forEach(id => assert.ok(L.get(id).x + L.get(id).w < 0, id + " left"));
  const B = G.mindLayout(root, kids, sizes, "balanced"); const sides = ["a", "b", "c", "d"].map(id => B.get(id).side);
  assert.ok(sides.includes(1) && sides.includes(-1), "both sides used: " + sides);
  const Q = G.mindLayout(root, kids, sizes, "radial"); const c = { x: 60, y: 20 };
  const dist = id => Math.hypot(Q.get(id).x + Q.get(id).w / 2 - c.x, Q.get(id).y + Q.get(id).h / 2 - c.y);
  near(dist("a"), dist("c"), 1e-6, "first ring"); assert.ok(dist("a1") > dist("a") + 100, "second ring");
  const col = new Map(kids); col.set("r", [{ id: "a", collapsed: true }, { id: "b" }]);
  const C = G.mindLayout(root, col, sizes, "right"); assert.ok(!C.has("a1") && C.has("a"), "collapsed: children hidden");
  // cycles in the child map are cut, never loop forever
  const cyc = new Map([["r", [{ id: "x" }]], ["x", [{ id: "y" }]], ["y", [{ id: "x" }]]]);
  assert.ok(G.mindLayout(root, cyc, sizes, "right").has("y"));
});

ok("EG-08 views: zoom keeps the point under the cursor; fit centres a box; screen ↔ world", () => {
  const v = { tx: 10, ty: 20, s: 1 }; const w = G.toWorld(v, 110, 120); assert.deepStrictEqual(w, { x: 100, y: 100 });
  const z = G.zoomAt(v, 2, 110, 120); const s = G.toScreen(z, 100, 100); near(s.x, 110); near(s.y, 120); assert.strictEqual(z.s, 2);
  const f = G.fit({ x: 0, y: 0, w: 200, h: 100 }, 800, 600, 50, 0.1, 4); near(f.s, 3.5); const c = G.toScreen(f, 100, 50); near(c.x, 400); near(c.y, 300);
  assert.strictEqual(G.fit({ x: 0, y: 0, w: 1, h: 1 }, 800, 600, 0, 0.1, 4).s, 4, "clamped to max");
});

console.log(`edgeless-geom.test.js: ${n} checks passed`);
