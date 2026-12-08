#!/usr/bin/env node
/* Tests for the visual regression check's pure parts (scripts/visual-lib.js: PNG decoder and encoder, pixel diff, shot
 * pairing, summary and report; scripts/visual-views.js: the view list) on small synthetic images. No browser.
 * Run: node scripts/visual.test.js */
"use strict";
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const V = require("./visual-lib.js");
const { VIEWS, VIEWPORTS } = require("./visual-views.js");

let n = 0; const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

/** A width × height RGBA test image whose bytes follow a fixed pattern (seeded so every filter sees varied data). */
function pattern(width, height, seed = 7) {
  const data = new Uint8Array(width * height * 4); let s = seed;
  for (let i = 0; i < data.length; i++) { s = (s * 1103515245 + 12345) >>> 0; data[i] = (s >>> 16) & 0xff; }
  return { width, height, data };
}

/** A hand-built PNG chunk (length, type, body, CRC), independent of visual-lib's encoder. */
function chunk(type, body) {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(V.crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** A PNG from raw (already filtered) scanlines: colour type, bit depth, interlace, extra chunks before IDAT; the image
 *  data can be split over several IDAT chunks. */
function rawPng({ width, height, color, depth = 8, interlace = 0, rows, extra = [], split = 1 }) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = depth; ihdr[9] = color; ihdr[12] = interlace;
  const z = zlib.deflateSync(Buffer.from(rows)), parts = [], step = Math.ceil(z.length / split);
  for (let i = 0; i < z.length; i += step) parts.push(chunk("IDAT", z.subarray(i, i + step)));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), ...extra, ...parts, chunk("IEND", Buffer.alloc(0))]);
}
const px = (img, x, y) => Array.from(img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4));

t("VIS-01 CRC-32 matches the standard check value", () => {
  assert.equal(V.crc32(Buffer.from("123456789")), 0xcbf43926);
  assert.equal(V.crc32(Buffer.alloc(0)), 0);
});

t("VIS-02 encode → decode round-trips with each of the five row filters", () => {
  const img = pattern(7, 5);
  for (const f of [0, 1, 2, 3, 4]) {
    const back = V.decodePNG(V.encodePNG(img, f));
    assert.equal(back.width, 7); assert.equal(back.height, 5);
    assert.deepEqual(Buffer.from(back.data), Buffer.from(img.data), "filter " + f);
  }
});

t("VIS-03 decodes RGB, greyscale, grey + alpha and palette images (hand-built, mixed filters, split IDAT)", () => {
  // RGB 2×2: row 0 filter None, row 1 filter Up (adds the row above)
  const rgb = V.decodePNG(rawPng({ width: 2, height: 2, color: 2, split: 3, rows: [0, 255, 0, 0, 0, 255, 0, 2, 0, 0, 255, 0, 0, 1] }));
  assert.deepEqual(px(rgb, 0, 0), [255, 0, 0, 255]); assert.deepEqual(px(rgb, 1, 0), [0, 255, 0, 255]);
  assert.deepEqual(px(rgb, 0, 1), [255, 0, 255, 255]); assert.deepEqual(px(rgb, 1, 1), [0, 255, 1, 255]);
  // greyscale 3×1 with Sub (each byte adds the one to its left)
  const g = V.decodePNG(rawPng({ width: 3, height: 1, color: 0, rows: [1, 10, 20, 30] }));
  assert.deepEqual([px(g, 0, 0), px(g, 1, 0), px(g, 2, 0)], [[10, 10, 10, 255], [30, 30, 30, 255], [60, 60, 60, 255]]);
  // grey + alpha 1×2 with Average on row 1: (left 0 + up) >> 1
  const ga = V.decodePNG(rawPng({ width: 1, height: 2, color: 4, rows: [0, 100, 200, 3, 10, 0] }));
  assert.deepEqual(px(ga, 0, 0), [100, 100, 100, 200]); assert.deepEqual(px(ga, 0, 1), [60, 60, 60, 100]);
  // palette 2×1 with tRNS on entry 1; Paeth on row 0 behaves like Sub
  const pal = V.decodePNG(rawPng({ width: 2, height: 1, color: 3, rows: [4, 0, 1], extra: [chunk("PLTE", Buffer.from([9, 8, 7, 1, 2, 3])), chunk("tRNS", Buffer.from([255, 40]))] }));
  assert.deepEqual(px(pal, 0, 0), [9, 8, 7, 255]); assert.deepEqual(px(pal, 1, 0), [1, 2, 3, 40]);
});

t("VIS-04 rejects what it does not support, with a reason", () => {
  const good = V.encodePNG(pattern(2, 2));
  assert.throws(() => V.decodePNG(Buffer.from("not a png at all")), /signature/);
  const bad = Buffer.from(good); bad[bad.length - 20] ^= 0xff; // inside IDAT
  assert.throws(() => V.decodePNG(bad), /CRC/);
  assert.throws(() => V.decodePNG(rawPng({ width: 1, height: 1, color: 0, depth: 16, rows: [0, 1, 2] })), /8-bit/);
  assert.throws(() => V.decodePNG(rawPng({ width: 1, height: 1, color: 0, interlace: 1, rows: [0, 1] })), /interlaced/);
  assert.throws(() => V.decodePNG(rawPng({ width: 1, height: 1, color: 0, rows: [9, 1] })), /filter type 9/);
  assert.throws(() => V.decodePNG(rawPng({ width: 4, height: 4, color: 6, rows: [0, 1, 2] })), /too short/);
});

t("VIS-05 diff: identical, one pixel, tolerance, size change", () => {
  const a = pattern(6, 4), same = V.diffImages(a, { width: 6, height: 4, data: a.data.slice() });
  assert.equal(same.diffPixels, 0); assert.equal(same.ratio, 0); assert.equal(same.sizeChanged, false);
  const b = { width: 6, height: 4, data: a.data.slice() }; b.data[(2 * 6 + 3) * 4 + 1] ^= 3; // pixel (3, 2), green ± a little
  const one = V.diffImages(a, b);
  assert.equal(one.diffPixels, 1); assert.equal(one.total, 24); assert.equal(one.ratio, 1 / 24);
  assert.deepEqual(px(one.image, 3, 2), [255, 0, 170, 255], "the differing pixel is magenta in the diff image");
  assert.notDeepEqual(px(one.image, 0, 0), [255, 0, 170, 255]);
  assert.equal(V.diffImages(a, b, 3).diffPixels, 0, "a per-channel tolerance of 3 ignores it");
  const alpha = { width: 6, height: 4, data: a.data.slice() }; alpha.data[3] ^= 0x80;
  assert.equal(V.diffImages(a, alpha).diffPixels, 1, "alpha counts");
  const big = V.diffImages(a, pattern(7, 5));
  assert.equal(big.width, 7); assert.equal(big.height, 5); assert.equal(big.sizeChanged, true);
  assert.ok(big.diffPixels >= 7 * 5 - 6 * 4, "pixels outside the smaller image count as changed");
});

t("VIS-06 diff image of an unchanged area is the base faded to light grey", () => {
  const a = { width: 1, height: 1, data: new Uint8Array([0, 0, 0, 255]) };
  const d = V.diffImages(a, a);
  assert.deepEqual(px(d.image, 0, 0), [191, 191, 191, 255]);
  assert.deepEqual(Buffer.from(V.decodePNG(V.encodePNG(d.image)).data), Buffer.from(d.image.data), "the diff image encodes");
});

t("VIS-07 pairing base and head shots: new, error, base-error, removed, pending", () => {
  const ok = (view, vp = "desktop") => ({ view, viewport: vp, file: view + ".png", status: "ok" });
  const base = { shots: [ok("a"), ok("b"), { view: "c", viewport: "desktop", status: "missing", error: "MISSING x" }, { view: "d", viewport: "desktop", status: "error", error: "boom" }, ok("gone")] };
  const head = { shots: [ok("a"), { view: "b", viewport: "desktop", status: "error", error: "head broke" }, ok("c"), ok("d"), ok("e")] };
  const rows = V.pairShots(base, head), st = Object.fromEntries(rows.map(r => [r.view, r.state]));
  assert.deepEqual(st, { a: "pending", b: "error", c: "new", d: "base-error", e: "new", gone: "removed" });
  assert.deepEqual(rows.map(r => r.view), ["a", "b", "c", "d", "e", "gone"], "head order, base-only rows last");
  assert.equal(V.pairShots(base, { shots: [ok("a", "phone")] })[0].state, "new", "viewports pair separately");
});

t("VIS-08 summary table and HTML report", () => {
  const rows = [
    { view: "inbox", viewport: "desktop", state: "compared", diffPixels: 0, ratio: 0, headImg: "head/inbox@desktop.png", baseImg: "base/inbox@desktop.png" },
    { view: "next", viewport: "phone", state: "compared", diffPixels: 42, ratio: 42 / 328000, sizeChanged: false, headImg: "head/n.png", baseImg: "base/n.png", diffImg: "diff/n.png" },
    { view: "new<view>", viewport: "desktop", state: "new", head: { status: "ok" }, headImg: "head/x.png" },
    { view: "broken", viewport: "desktop", state: "error", head: { status: "error", error: "Timeout | 30000ms" } },
  ];
  assert.deepEqual(rows.map(V.rowStatus), ["unchanged", "changed", "new", "error"]);
  const md = V.summaryMarkdown(rows, { title: "main → PR" });
  assert.match(md, /4 shots: 1 changed, 1 unchanged, 1 new, 1 failed to render/);
  const lines = md.split("\n").filter(l => l.startsWith("| ") && !l.startsWith("| View"));
  assert.match(lines[0], /^\| broken \| desktop \| error Timeout {3}30000ms \| {2}\|$/, "failures first, pipes removed from messages");
  assert.match(lines[1], /^\| next \| phone \| changed \| 0\.013% \|$/);
  assert.match(md, /\| inbox \| desktop \| unchanged \| 0% \|/);
  const html = V.reportHtml(rows, { title: "main → PR" });
  assert.match(html, /<title>Visual regression<\/title>/);
  assert.ok(html.includes('src="diff/n.png"') && html.includes('src="base/n.png"') && html.includes('src="head/n.png"'));
  assert.ok(html.includes("new&lt;view&gt;") && !html.includes("new<view>"), "names are escaped");
  assert.ok(html.indexOf("broken") < html.indexOf(">next "), "failed shots come first");
  assert.equal(V.pct(0), "0%"); assert.equal(V.pct(0.125), "12.5%"); assert.equal(V.pct(0.00002), "0.0020%");
});

t("VIS-09 the view list covers the agreed views at both viewports", () => {
  const ids = VIEWS.map(v => v.id);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
  for (const id of ["inbox", "next", "project", "today", "calendar-month", "page-editor", "whiteboard", "settings", "task-drawer", "modal", "inbox-dark", "next-rtl"]) assert.ok(ids.includes(id), id);
  assert.deepEqual(Object.keys(VIEWPORTS), ["desktop", "phone"]);
  assert.ok(VIEWS.every(v => typeof v.setup === "function" && !v.viewports), "every view renders at both sizes");
  assert.equal(VIEWS.find(v => v.id === "inbox-dark").context.colorScheme, "dark");
  assert.equal(VIEWS.find(v => v.id === "next-rtl").context.locale, "ar");
});

console.log(`visual.test.js: ${n} tests passed`);
