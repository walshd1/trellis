/* Pure helpers of the visual regression check (scripts/visual.js): a small PNG decoder and encoder on Node built-ins
 * (zlib), a pixel diff with a diff image, the comparison of two render manifests, and the HTML report and Markdown summary.
 * No browser and no file system here, so scripts/visual.test.js covers all of it on synthetic images.
 * Decoder scope: 8-bit greyscale, grey + alpha, RGB, RGBA and palette images, non-interlaced, all five row filters (what
 * Chromium's screenshots use, and a bit more). Not run on its own: node scripts/visual.js, node scripts/visual.test.js. */
"use strict";
const zlib = require("node:zlib");

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

let crcTable = null;
/** CRC-32 (the PNG / zlib polynomial) of a buffer; the table is built on first use. */
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Paeth predictor (PNG filter type 4). */
function paeth(a, b, c) {
  const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undo the per-row filters: raw = inflated IDAT data, returns the unfiltered rows (stride × height). */
function unfilter(raw, width, height, bpp) {
  const stride = width * bpp, out = Buffer.alloc(stride * height);
  if (raw.length < (stride + 1) * height) throw new Error("PNG: image data too short");
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, prev = dst - stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x], a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[prev + x] : 0, c = y && x >= bpp ? out[prev + x - bpp] : 0;
      let r;
      if (f === 0) r = v; else if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1); else if (f === 4) r = v + paeth(a, b, c);
      else throw new Error("PNG: unknown filter type " + f + " on row " + y);
      out[dst + x] = r & 0xff;
    }
  }
  return out;
}

/** Decode a PNG buffer into {width, height, data} with data as RGBA bytes (Uint8Array, 4 per pixel). Throws on anything
 *  outside the supported scope (bit depth other than 8, interlacing, a bad signature or CRC). */
function decodePNG(buf) {
  buf = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error("PNG: bad signature");
  let pos = 8, hdr = null, palette = null, trns = null; const idat = [];
  while (pos + 8 <= buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString("latin1", pos + 4, pos + 8);
    if (pos + 12 + len > buf.length) throw new Error("PNG: truncated " + type + " chunk");
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (crc32(buf.subarray(pos + 4, pos + 8 + len)) !== buf.readUInt32BE(pos + 8 + len)) throw new Error("PNG: CRC mismatch in " + type);
    if (type === "IHDR") hdr = { width: body.readUInt32BE(0), height: body.readUInt32BE(4), depth: body[8], color: body[9], interlace: body[12] };
    else if (type === "PLTE") palette = body;
    else if (type === "tRNS") trns = body;
    else if (type === "IDAT") idat.push(body);
    else if (type === "IEND") break;
    pos += 12 + len;
  }
  if (!hdr) throw new Error("PNG: no IHDR");
  const ch = CHANNELS[hdr.color];
  if (!ch) throw new Error("PNG: unknown colour type " + hdr.color);
  if (hdr.depth !== 8) throw new Error("PNG: only 8-bit images are supported (got " + hdr.depth + ")");
  if (hdr.interlace) throw new Error("PNG: interlaced images are not supported");
  if (hdr.color === 3 && !palette) throw new Error("PNG: palette image without PLTE");
  const { width, height } = hdr;
  const px = unfilter(zlib.inflateSync(Buffer.concat(idat)), width, height, ch);
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < width * height; i++, j += ch) {
    let r, g, b, a = 255;
    if (hdr.color === 0) { r = g = b = px[j]; }
    else if (hdr.color === 4) { r = g = b = px[j]; a = px[j + 1]; }
    else if (hdr.color === 2) { r = px[j]; g = px[j + 1]; b = px[j + 2]; }
    else if (hdr.color === 6) { r = px[j]; g = px[j + 1]; b = px[j + 2]; a = px[j + 3]; }
    else { const k = px[j]; r = palette[k * 3]; g = palette[k * 3 + 1]; b = palette[k * 3 + 2]; if (trns && k < trns.length) a = trns[k]; }
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = a;
  }
  return { width, height, data };
}

/** One PNG chunk: length, type, body, CRC. */
function chunk(type, body) {
  const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/** Encode {width, height, data (RGBA bytes)} as an 8-bit RGBA PNG. filter: the row filter for every row (0–4, default 0);
 *  the tests use the others to exercise the decoder. */
function encodePNG(img, filter = 0) {
  const { width, height, data } = img, stride = width * 4, raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = filter;
    for (let x = 0; x < stride; x++) {
      const i = y * stride + x, v = data[i], a = x >= 4 ? data[i - 4] : 0, b = y ? data[i - stride] : 0, c = y && x >= 4 ? data[i - stride - 4] : 0;
      const pred = filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0;
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIG, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** Compare two decoded images. A pixel differs when any channel differs by more than `threshold` (default 0: exact), or
 *  when it lies outside the other image (sizes may differ; the diff covers the larger size). Returns {width, height,
 *  diffPixels, total, ratio, sizeChanged, image}: image is the diff picture, the base faded to light grey with the
 *  differing pixels in solid magenta. */
function diffImages(a, b, threshold = 0) {
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height);
  const out = new Uint8Array(width * height * 4); let diffPixels = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4, inA = x < a.width && y < a.height, inB = x < b.width && y < b.height;
      const ia = (y * a.width + x) * 4, ib = (y * b.width + x) * 4;
      let differs = !inA || !inB;
      if (!differs) for (let k = 0; k < 4 && !differs; k++) differs = Math.abs(a.data[ia + k] - b.data[ib + k]) > threshold;
      if (differs) { diffPixels++; out[o] = 255; out[o + 1] = 0; out[o + 2] = 170; out[o + 3] = 255; continue; }
      const g = Math.round(0.299 * a.data[ia] + 0.587 * a.data[ia + 1] + 0.114 * a.data[ia + 2]);
      const v = Math.round(255 - (255 - g) * 0.25);
      out[o] = out[o + 1] = out[o + 2] = v; out[o + 3] = 255;
    }
  }
  const total = width * height;
  return { width, height, diffPixels, total, ratio: total ? diffPixels / total : 0, sizeChanged: a.width !== b.width || a.height !== b.height, image: { width, height, data: out } };
}

/** The key of one shot: view id and viewport name. */
const shotKey = s => s.view + "@" + s.viewport;

/** Pair the shots of a base and a head manifest ({shots: [{view, viewport, file, status, error}]}) into comparison rows
 *  {key, view, viewport, base, head, state}. state: "error" (the head could not render: fails the run), "new" (the base
 *  lacks the view), "base-error" (the base failed for another reason), "pending" (both rendered; the caller diffs them),
 *  "removed" (only in the base). Order: the head's, then base-only rows. */
function pairShots(base, head) {
  const bmap = new Map((base.shots || []).map(s => [shotKey(s), s])), rows = [], seen = new Set();
  for (const h of head.shots || []) {
    const key = shotKey(h), b = bmap.get(key); seen.add(key);
    const state = h.status !== "ok" ? "error" : !b || b.status === "missing" ? "new" : b.status !== "ok" ? "base-error" : "pending";
    rows.push({ key, view: h.view, viewport: h.viewport, base: b || null, head: h, state });
  }
  for (const b of base.shots || []) if (!seen.has(shotKey(b))) rows.push({ key: shotKey(b), view: b.view, viewport: b.viewport, base: b, head: null, state: "removed" });
  return rows;
}

/** A share as a percentage string with enough digits to show a handful of pixels ("0%", "0.0042%", "12.5%"). */
function pct(r) {
  if (!r) return "0%";
  const v = r * 100;
  return (v >= 1 ? v.toFixed(1) : v >= 0.01 ? v.toFixed(3) : v.toPrecision(2)) + "%";
}

/** One-word status of a compared row: unchanged, changed, new, error, base-error or removed. */
function rowStatus(r) {
  if (r.state !== "compared") return r.state;
  return r.diffPixels ? "changed" : "unchanged";
}

const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Markdown table for $GITHUB_STEP_SUMMARY: view, viewport, status and changed-pixel share per row, changed rows first. */
function summaryMarkdown(rows, meta = {}) {
  const order = { error: 0, changed: 1, new: 2, "base-error": 3, removed: 4, unchanged: 5 };
  const sorted = rows.slice().sort((a, b) => order[rowStatus(a)] - order[rowStatus(b)]);
  const n = s => rows.filter(r => rowStatus(r) === s).length;
  const out = ["### Visual regression" + (meta.title ? ": " + meta.title : ""), "",
    `${rows.length} shots: ${n("changed")} changed, ${n("unchanged")} unchanged, ${n("new")} new, ${n("error")} failed to render` +
    (n("base-error") ? `, ${n("base-error")} failed in the base only` : "") + (n("removed") ? `, ${n("removed")} removed` : "") + ".", "",
    "| View | Viewport | Status | Changed pixels |", "|---|---|---|---|"];
  for (const r of sorted) {
    const st = rowStatus(r);
    const share = r.state === "compared" ? pct(r.ratio) + (r.sizeChanged ? " (size changed)" : "") : "";
    const note = st === "error" || st === "base-error" ? " " + String((st === "error" ? r.head : r.base).error || "").replace(/[|\n]/g, " ").slice(0, 120) : "";
    out.push(`| ${r.view} | ${r.viewport} | ${st}${note} | ${share} |`);
  }
  if (meta.footer) out.push("", meta.footer);
  return out.join("\n") + "\n";
}

/** The HTML report: one section per shot with base, head and diff images side by side (relative paths from the report's
 *  folder) and the changed-pixel share; changed and failed shots first. */
function reportHtml(rows, meta = {}) {
  const order = { error: 0, changed: 1, new: 2, "base-error": 3, removed: 4, unchanged: 5 };
  const sorted = rows.slice().sort((a, b) => order[rowStatus(a)] - order[rowStatus(b)]);
  const img = (src, label) => src ? `<figure><figcaption>${label}</figcaption><a href="${escHtml(src)}"><img src="${escHtml(src)}" alt="${label}" loading="lazy"></a></figure>` : `<figure><figcaption>${label}</figcaption><div class="none">none</div></figure>`;
  const sections = sorted.map(r => {
    const st = rowStatus(r), err = st === "error" ? r.head.error : st === "base-error" ? r.base.error : "";
    return `<section class="${st}"><h2>${escHtml(r.view)} <small>${escHtml(r.viewport)}</small> <span class="tag">${st}</span>` +
      (r.state === "compared" ? ` <span class="share">${pct(r.ratio)} changed${r.sizeChanged ? ", size changed" : ""}</span>` : "") + `</h2>` +
      (err ? `<pre>${escHtml(err)}</pre>` : "") +
      `<div class="imgs">${img(r.baseImg, "base")}${img(r.headImg, "head")}${img(r.diffImg, "diff")}</div></section>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Visual regression</title>
<style>:root{color-scheme:light dark;--bg:#fff;--fg:#1d1d1f;--line:#ddd;--chg:#c2185b;--ok:#2e7d32}
@media (prefers-color-scheme:dark){:root{--bg:#18181a;--fg:#eee;--line:#444}}
body{margin:0;padding:16px;font:14px/1.4 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
section{border-top:1px solid var(--line);padding:12px 0}h2{font-size:16px;margin:0 0 8px}small{font-weight:400;opacity:.7}
.tag{font-size:12px;padding:2px 6px;border:1px solid var(--line);border-radius:4px}.changed .tag,.error .tag{color:var(--chg);border-color:var(--chg)}
.unchanged .tag{color:var(--ok)}.share{font-weight:400}.imgs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
figure{margin:0}figcaption{font-size:12px;opacity:.7}img{max-width:100%;max-height:640px;border:1px solid var(--line)}.none{padding:24px;border:1px dashed var(--line);text-align:center;opacity:.6}
pre{white-space:pre-wrap;font-size:12px}@media (max-width:700px){.imgs{grid-template-columns:1fr}}</style></head><body>
<h1>Visual regression</h1><p>${escHtml(meta.title || "")}</p><pre>${escHtml(summaryMarkdown(rows).split("\n")[2] || "")}</pre>
${sections}
</body></html>
`;
}

module.exports = { crc32, decodePNG, encodePNG, diffImages, pairShots, summaryMarkdown, reportHtml, rowStatus, pct, shotKey };
