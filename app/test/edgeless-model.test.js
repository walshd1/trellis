/* lib/edgeless-model.js: the whiteboard element schema, caps against malicious canvases, order keys, frames → slides,
   mind-map outlines, id remapping, templates and the JPEG PDF writer (CONTRACT.md "Edgeless whiteboards").
   Run: node app/test/edgeless-model.test.js */
"use strict";
const assert = require("node:assert");
const M = require("../lib/edgeless-model.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const shape = (id, o = {}) => Object.assign({ id, type: "shape", kind: "rect", x: 0, y: 0, w: 100, h: 50, z: "a" }, o);

ok("EM-01 every element type validates with its own keys; unknown types and keys are refused", () => {
  const good = [
    shape("s1", { style: { fill: "blue", stroke: "#123456", sw: 2, dash: "dash", fs: 18, font: "serif", align: "left", op: 0.5, color: "white" }, text: "Hello\nworld", r: 30, locked: true, group: "g1" }),
    { id: "c1", type: "connector", from: { id: "s1", a: "auto" }, to: { x: 5, y: 6 }, mode: "elbow", sa: "none", ea: "triangle", lp: 0.5, text: "yes" },
    { id: "k1", type: "stroke", tool: "highlighter", pts: [0, 0, 1, 1, 2, 2], x: 1, y: 1, w: 2, h: 2, style: { stroke: "yellow", sw: 12 } },
    { id: "t1", type: "text", text: "Note", x: 0, y: 0 }, { id: "n1", type: "sticky", text: "x", style: { fill: "yellow" } },
    { id: "i1", type: "image", att: "a1", alt: "cat" }, { id: "f1", type: "frame", title: "Intro", fo: "a0" }, { id: "g1", type: "group", title: "" },
    { id: "o1", type: "note", md: "# Doc\n\ntext" }, { id: "o2", type: "note", doc: "pgabc" }, { id: "e1", type: "embed", doc: "pgxyz" },
    { id: "m1", type: "mindmap", text: "Root", layout: "radial", ms: 2 }, { id: "m2", type: "mmnode", map: "m1", parent: "m1", ord: "V", collapsed: false, text: "child" },
  ];
  good.forEach(e => assert.strictEqual(M.validateElement(e), null, e.type + ": " + M.validateElement(e)));
  assert.strictEqual(M.validateBoard(good), null);
  const bad = [
    [{ id: "x", type: "script" }, /type/], [shape("x", { onclick: "alert(1)" }), /unknown key/], [shape("x", { kind: "star" }), /kind/],
    [{ id: "x", type: "image", href: "javascript:alert(1)" }, /unknown key/], [shape("x", { style: { fill: "url(javascript:x)" } }), /colour/],
    [shape("x", { style: { fill: "red;background:url(https://evil)" } }), /colour/], [shape("x", { style: { behaviour: 1 } }), /style key/],
    [shape("x", { id: "../../x" }), /id/], [shape("__proto__"), null], [Object.assign(Object.create({ evil: 1 }), shape("x")), /object/],
  ];
  bad.forEach(([e, re]) => { const err = M.validateElement(e); if (re) assert.ok(err && re.test(err), JSON.stringify(e) + " → " + err); });
});

ok("EM-02 malicious canvases: non-finite and huge numbers, over-long text, point floods, element floods and duplicates are refused; usable() never throws and keeps the valid rest", () => {
  const nasty = [NaN, Infinity, -Infinity, 1e308, "10", null, {}];
  nasty.forEach(v => { assert.ok(M.validateElement(shape("x", { x: v })), "x " + v); assert.ok(M.validateElement(shape("x", { w: v })), "w " + v); });
  assert.ok(M.validateElement(shape("x", { w: -5 })), "negative size");
  assert.ok(M.validateElement(shape("x", { r: 1e9 })), "rotation");
  assert.ok(M.validateElement(shape("x", { text: "a".repeat(M.MAX_TEXT + 1) })), "text cap");
  assert.ok(M.validateElement(shape("x", { text: "bad\u0000char" })), "control characters");
  assert.ok(M.validateElement(shape("x", { z: "a".repeat(65) })), "order key cap");
  assert.ok(M.validateElement({ id: "k", type: "stroke", pts: new Array(M.MAX_POINTS * 2 + 2).fill(1) }), "points per stroke");
  assert.ok(M.validateElement({ id: "k", type: "stroke", pts: [1, 2, 3] }), "odd point list");
  assert.ok(M.validateElement({ id: "k", type: "stroke", pts: [1, NaN] }), "NaN point");
  assert.ok(M.validateElement({ id: "c", type: "connector", from: { id: "s", a: [2, 0] } }), "anchor out of range");
  assert.ok(M.validateElement({ id: "c", type: "connector", from: { a: "auto" } }), "anchor without a target");
  assert.ok(M.validateElement({ id: "m", type: "mindmap", ms: 9 }), "style range");
  assert.match(M.validateBoard(Array.from({ length: M.MAX_ELEMENTS + 1 }, (_, i) => shape("s" + i))), /more than 2000/);
  assert.match(M.validateBoard([shape("a"), shape("a")]), /duplicate/);
  const flood = Array.from({ length: 101 }, (_, i) => ({ id: "k" + i, type: "stroke", pts: new Array(M.MAX_POINTS * 2).fill(1) }));
  assert.match(M.validateBoard(flood), /stroke points/);
  assert.match(M.validateBoard("nope"), /array/);
  // usable(): renders what is valid, drops the rest, never throws, never exceeds the caps
  const mixed = [shape("a"), null, 7, "x", { id: "b", type: "nope" }, shape("a"), shape("c", { x: NaN }), shape("d"), ...flood];
  const u = M.usable(mixed); assert.deepStrictEqual(u.slice(0, 2).map(e => e.id), ["a", "d"]);
  assert.ok(u.filter(e => e.type === "stroke").length === 100, "point budget keeps the first 100 full strokes");
  assert.deepStrictEqual(M.usable(undefined), []);
  // page fields (server)
  assert.match(M.validatePage({ id: "p", mode: "<script>" }), /mode/); assert.match(M.validatePage({ id: "p", edgelessTheme: "neon" }), /edgelessTheme/);
  assert.strictEqual(M.validatePage({ id: "p", mode: "edgeless", edgeless: [shape("a")], edgelessTheme: "dark" }), null);
  assert.match(M.validatePage({ id: "p", edgeless: [{ id: "x", type: "shape", x: "1e999" }] }), /element 0/);
});

ok("EM-03 order keys: keyBetween is strictly between its bounds in string order, never ends in 0; long keys re-number with spread()", () => {
  let lo = "", hi = null; const ks = [];
  for (let i = 0; i < 50; i++) { const k = M.keyBetween(lo, hi); assert.ok(k > lo && (hi === null || k < hi) && !/0$/.test(k), k); ks.push(k); lo = k; }
  let a = "a", b = "b"; for (let i = 0; i < 1000; i++) { const k = M.keyBetween(a, b); assert.ok(k > a && k < b, `${a} < ${k} < ${b}`); b = k; }
  assert.ok(b.length > M.MAX_KEY, "inserting again and again at one spot grows keys past the cap (" + b.length + "): the app re-numbers with spread()");
  for (const cnt of [1, 7, 62, 2000]) { const sp = M.spread(cnt); assert.strictEqual(sp.length, cnt); assert.ok(sp.every((k, i) => !/0$/.test(k) && k.length <= 4 && (i === 0 || sp[i - 1] < k)), "spread " + cnt); }
  assert.ok(M.keyBetween("", "1") < "1" && M.keyBetween("z", null) > "z");
  assert.ok(M.keyBetween("b", "a") > "b", "bad bounds go above a");
  const s = M.sortByZ([shape("x", { z: "b" }), { id: "f", type: "frame", z: "z" }, shape("y", { z: "a" }), shape("w", { z: "a" })]);
  assert.deepStrictEqual(s.map(e => e.id), ["f", "w", "y", "x"], "frames first, then z, then id");
});

ok("EM-04 framesToSlides: frames in presentation order with the elements whose centre lies inside (frames, groups and mind-map nodes left out)", () => {
  const els = [{ id: "f2", type: "frame", title: "Two", x: 500, y: 0, w: 400, h: 300, fo: "b", z: "a" }, { id: "f1", type: "frame", x: 0, y: 0, w: 400, h: 300, fo: "a", z: "b" },
    shape("in1", { x: 10, y: 10, z: "c" }), shape("in2", { x: 600, y: 100, z: "d" }), shape("edge", { x: 420, y: 10, w: 200, z: "e" }), shape("out", { x: 2000, y: 0, z: "f" }),
    { id: "bad", type: "shape", x: NaN }];
  const sl = M.framesToSlides(els);
  assert.deepStrictEqual(sl.map(s => [s.id, s.title, s.elementIds]), [["f1", "Frame 1", ["in1"]], ["f2", "Two", ["in2", "edge"]]]);
  assert.deepStrictEqual([sl[1].x, sl[1].y, sl[1].w, sl[1].h], [500, 0, 400, 300]);
  assert.deepStrictEqual(M.framesToSlides("junk"), []);
});

ok("EM-05 mind maps: children in sibling order, orphans and cycles hang off the root; outline round trip", () => {
  const els = [{ id: "r", type: "mindmap", text: "Trip" }, { id: "a", type: "mmnode", map: "r", parent: "r", ord: "b", text: "Gear" }, { id: "b", type: "mmnode", map: "r", parent: "r", ord: "a", text: "Food" },
    { id: "c", type: "mmnode", map: "r", parent: "a", ord: "a", text: "Tent" }, { id: "x", type: "mmnode", map: "r", parent: "gone", text: "Orphan" },
    { id: "p", type: "mmnode", map: "r", parent: "q", text: "P" }, { id: "q", type: "mmnode", map: "r", parent: "p", text: "Q" }];
  const k = M.mindChildren(els, "r");
  assert.deepStrictEqual(k.get("r").map(n => n.id).sort(), ["a", "b", "p", "q", "x"].sort());
  assert.deepStrictEqual(k.get("r").filter(n => n.ord).map(n => n.id), ["b", "a"], "sibling order");
  assert.deepStrictEqual(k.get("a").map(n => n.id), ["c"]);
  assert.deepStrictEqual(M.subtree(k, "a"), ["a", "c"]);
  const md = M.toOutline(els.slice(0, 4), "r"); assert.strictEqual(md, "- Trip\n  - Food\n  - Gear\n    - Tent");
  const t = M.fromOutline(md); assert.strictEqual(t.length, 1); assert.strictEqual(t[0].text, "Trip"); assert.deepStrictEqual(t[0].children.map(c => c.text), ["Food", "Gear"]); assert.strictEqual(t[0].children[1].children[0].text, "Tent");
  const t2 = M.fromOutline("1. One\n\t- [x] Two\n* Three"); assert.deepStrictEqual(t2.map(x => x.text), ["One", "Three"]); assert.strictEqual(t2[0].children[0].text, "Two");
});

ok("EM-06 remap gives fresh ids and keeps references inside the copied set; outside references are dropped", () => {
  let i = 0; const nid = () => "n" + ++i;
  const els = [shape("a", { group: "g" }), { id: "g", type: "group" }, { id: "c", type: "connector", from: { id: "a" }, to: { id: "zz", x: 9, y: 9 } }, { id: "r", type: "mindmap" }, { id: "m", type: "mmnode", map: "r", parent: "r" }, { id: "lost", type: "mmnode", map: "other", parent: "other" }];
  const out = M.remap(els, nid, { dx: 10, dy: 20 });
  assert.strictEqual(out.length, 5, "a node without its root does not travel");
  const by = Object.fromEntries(out.map(e => [e.type + (e.type === "shape" ? "" : ""), e]));
  assert.strictEqual(out[0].group, out[1].id); assert.strictEqual(out[0].x, 10); assert.strictEqual(out[0].y, 20);
  assert.strictEqual(out[2].from.id, out[0].id); assert.deepStrictEqual(out[2].to, { x: 19, y: 29 });
  assert.strictEqual(out[4].map, out[3].id); assert.strictEqual(out[4].parent, out[3].id);
  assert.ok(out.every(e => !["a", "g", "c", "r", "m"].includes(e.id))); void by;
});

ok("EM-07 templates produce valid boards (kanban, flowchart, mind map, retrospective)", () => {
  let i = 0; const o = { newId: () => "t" + ++i, z: "a", x: 0, y: 0 };
  for (const name of Object.keys(M.TEMPLATES)) { const els = M.template(name, o); assert.ok(els.length >= 4, name); assert.strictEqual(M.validateBoard(els), null, name + ": " + M.validateBoard(els)); }
  assert.ok(M.template("kanban", o).filter(e => e.type === "frame").length === 3);
  assert.deepStrictEqual(M.template("nope", o), []);
});

ok("EM-08 the PDF writer: a well-formed PDF 1.4 with one page per JPEG, image XObjects, titles as text, a correct xref", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const b = M.pdf([{ jpeg, px: 200, py: 100, w: 400, h: 200, title: "Intro (1)" }, { jpeg, px: 10, py: 10, w: 100, h: 100 }]);
  const s = Buffer.from(b).toString("latin1");
  assert.ok(s.startsWith("%PDF-1.4") && s.trimEnd().endsWith("%%EOF"));
  assert.strictEqual((s.match(/\/Type \/Page /g) || []).length, 2); assert.strictEqual((s.match(/\/Subtype \/Image/g) || []).length, 2);
  assert.ok(s.includes("(Intro \\(1\\)) Tj"), "escaped title");
  const xref = +/startxref\n(\d+)/.exec(s)[1]; assert.ok(s.slice(xref).startsWith("xref"));
  const offs = s.slice(xref).split("\n").slice(3).filter(l => /^\d{10} 00000 n/.test(l)).map(l => +l.slice(0, 10));
  offs.forEach((o, i) => assert.ok(s.slice(o).startsWith((i + 1) + " 0 obj"), "xref entry " + (i + 1)));
});

console.log(`edgeless-model.test.js: ${n} checks passed`);
