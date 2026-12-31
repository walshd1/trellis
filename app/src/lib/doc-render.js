/* Trellis strict document renderer (docs and sharing wave; prefix dxr). Pure: no DOM, no I/O, no globals besides its own name.
 * A classic script in the app (standalone HTML export, js/notes/docs-publish.js / js/notes/docs-io.js) and a CommonJS module vendored to
 * the sync server (server/vendor/doc-render.js), which renders public pages with it (GET /p/<slug>, src/publish.js).
 *
 * Security model: the input is untrusted Markdown. Nothing of it is ever passed through as HTML: every character of text is
 * escaped, and the output only holds tags this file writes itself from a fixed list (p, h1–h6, ul, ol, li, blockquote, aside,
 * pre, code, table, thead, tbody, tr, th, td, hr, a, strong, em, del, mark, u, sub, sup, br, figure, figcaption, img, details,
 * summary, input[type=checkbox][disabled], span, nav, form controls for forms). Attributes are fixed except:
 *   href   http:, https: or mailto: only (rel="nofollow noopener noreferrer ugc", target="_blank");
 *   src    data:image/png|jpeg|gif|webp;base64 only (no SVG), each at most opts.maxImageBytes, or a key of opts.images;
 *   id     generated from a heading text / a ^block id: [a-z0-9-] only.
 * Raw HTML in the Markdown shows as text, except the editor's own marks (<u>, <sub>, <sup>, coloured <span>/<mark>, toggles
 * <details>/<summary>, alignment comments), which are re-created from the escaped text by fixed patterns.
 *
 *   render(md, {images, maxImageBytes, headingIds}) → HTML fragment
 *   page({title, bodyHTML, lang, nonce, footer, updated}) → a whole HTML document with an inline <style nonce> (no scripts)
 *   table({columns, rows}) → HTML table fragment (cells as text)
 *   form({fields, desc, submit, action, token, honeypot}) → HTML form fragment
 *   esc(s), safeHref(u), safeImg(u, max), slug(text)
 * Loaded on first use (the Lazy group "publish" of js/notes/docs-publish.js, and lzSrc before building a published copy, the AI
 * slide deck or a slip-box note's HTML export), not at start-up; vendored to the server (server/vendor/doc-render.js).
 * Tests: server/test/publish.test.js, app/test/docs-publish.smoke.js. */
/** @param {any} s */
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => (/** @type {Record<string, string>} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));
const MAX_IMG = 2 * 1024 * 1024;
/** @param {any} u */
const safeHref = u => { u = String(u || "").trim(); return /^(https?:\/\/[^\s"'<>`]+|mailto:[^\s"'<>`]+)$/i.test(u) ? u : ""; };
/** A published whiteboard picture: an SVG data URL that is shown only as an <img> (where no script ever runs) and is
 * refused outright if it holds anything active or external (scripts, foreignObject, event attributes, javascript:,
 * links or images other than inline raster pictures, entities, external url()). @param {any} u @param {number} [max] */
function safeSvg(u, max) {
  u = String(u || "").trim(); const m = /^data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)$/.exec(u); if (!m || u.length > (max || 4 * MAX_IMG) * 1.37 + 64) return "";
  let s = ""; try { s = typeof Buffer !== "undefined" ? Buffer.from(m[1], "base64").toString("utf8") : decodeURIComponent(escape(atob(m[1]))); } catch (e) { return ""; }
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(s)) return "";
  if (/<\s*(script|foreignObject|iframe|object|embed|handler|animate|set\b|use\b|style)|<!(ENTITY|DOCTYPE)|\son[a-z]+\s*=|javascript:|url\(\s*(?:['"]\s*)?(https?:|\/\/)/i.test(s)) return "";
  const hrefs = s.match(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*')/gi) || [];
  if (hrefs.some(h => !/=\s*["']data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+["']$/i.test(h))) return "";
  return u;
}
/** The board of a published page: the picture in a box that scrolls (pans) when it is larger than the page. @param {any} u @param {any} [alt] */
const board = (u, alt) => { const s = safeSvg(u); return s ? `<div class="board"><img alt="${esc(alt || "")}" src="${esc(s)}"></div>` : ""; };
/** u when it is a base64 PNG / JPEG / GIF / WebP data URL within max bytes, else "" (the only images a published page carries). @param {string} u @param {number} [max] */
const safeImg = (u, max) => { u = String(u || "").trim(); return /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(u) && u.length <= (max || MAX_IMG) * 1.37 + 64 ? u : ""; };
/** A heading's anchor id: lower-case letters, digits and dashes, at most 60 characters ("h" when nothing is left). @param {any} t */
const slug = t => String(t || "").toLowerCase().split(/<[^>]*>/).join("").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").replace(/[^a-z0-9-]/g, "").slice(0, 60) || "h";

/* ---------- inline ---------- */
/** @param {any} src @param {any} [o] */
function inline(src, o) {
  let s = String(src || "");
  const keep = /** @type {string[]} */ ([]); const K = (/** @type {string} */ h) => { keep.push(h); return "\u0001" + (keep.length - 1) + "\u0002"; };
  s = s.split(/<!--[\s\S]*?-->/).join("").replace(/\u0001|\u0002/g, "");
  // code spans first (their content is never formatted)
  s = s.replace(/(`+)([^`\n]|[^`\n][\s\S]*?[^`\n])\1(?!`)/g, (m, f, c) => K(`<code>${esc(c.replace(/^ (.*) $/, "$1"))}</code>`));
  s = s.replace(/\$([^\s$](?:[^$\n]*?[^\s$\\])?)\$(?![\w$])/g, (m, t) => K(`<code class="math">${esc(t)}</code>`));
  // Trellis tokens: page mentions keep their own label (never another record's data), linked views and the outline drop out
  s = s.replace(/\[\[page:[A-Za-z0-9_-]+(?:#[^|\]\n]*)?\|([^\]\n]*)\]\]/g, (m, l) => K(`<span class="mention">${esc(l)}</span>`)).replace(/\[\[page:[A-Za-z0-9_-][^\]\n]*\]\]/g, "").replace(/\[\[(?:view|prop):[^\]\n]*\]\]/g, "");
  s = s.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (m, t, l) => K(`<span class="mention">${esc(l || t)}</span>`));
  s = s.replace(/@(?:date|remind)\((\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?\)/g, (m, d, t) => K(`<span class="date">${esc(d + (t ? " " + t : ""))}</span>`));
  // images, then links (with a title: file / card / embed links show as links)
  s = s.replace(/!\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g, (m, alt, u) => { const cap = alt.split("|")[0]; const src = imgSrc(u, o); return K(src ? `<img src="${esc(src)}" alt="${esc(cap)}">` : `<span class="img-missing">${esc(cap || "image")}</span>`); });
  s = s.replace(/\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"\n]*")?\)/g, (m, t, u) => { const h = safeHref(u); return K(h ? `<a href="${esc(h)}" rel="nofollow noopener noreferrer ugc" target="_blank">${inlineText(t || h, o)}</a>` : esc(t)); });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>()"'`]+[^\s<>()"'`.,;:!?])/g, (m, p, u) => p + K(`<a href="${esc(u)}" rel="nofollow noopener noreferrer ugc" target="_blank">${esc(u)}</a>`));
  let h = esc(s);
  // the editor's own inline HTML, re-created from its escaped form by fixed patterns
  h = h.replace(/&lt;(u|sub|sup|kbd)&gt;([\s\S]*?)&lt;\/\1&gt;/g, "<$1>$2</$1>")
    .replace(/&lt;span class=&quot;afe-c-[a-z]+&quot;&gt;([\s\S]*?)&lt;\/span&gt;/g, "$1")
    .replace(/&lt;mark class=&quot;afe-bg-[a-z]+&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/g, "<mark>$1</mark>")
    .replace(/@status\([a-z]+\|([^()|\n]{1,60})\)/g, "<mark>$1</mark>") // a status chip (app/js/notes/page-marks.js): its text, already escaped, highlighted
    .replace(/&lt;br\s*\/?&gt;/g, "<br>");
  h = h.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>").replace(/__(?=\S)([\s\S]*?\S)__/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?!\w)/g, "$1<em>$2</em>").replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>").replace(/==(?=[^\s=])([^=\n]*?[^\s=])==/g, "<mark>$1</mark>");
  h = h.replace(/\n/g, "<br>");
  return h.replace(/\u0001(\d+)\u0002/g, (m, i) => keep[+i]);
}
/** @param {any} t @param {any} [o] */
const inlineText = (t, o) => inline(String(t).replace(/!?\[[^\]]*\]\([^)]*\)/g, ""), o);
/** The source of an image in a published page: the page's own image for that reference (o.images), else the data URL itself, through safeImg. @param {any} u @param {any} [o] */
function imgSrc(u, o) {
  if (o && o.images && Object.prototype.hasOwnProperty.call(o.images, u)) return safeImg(o.images[u], o.maxImageBytes);
  return safeImg(u, o && o.maxImageBytes);
}

/* ---------- blocks ---------- */
const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(?:\[([ xX])\]\s+)?(\S.*|)$/;
const SEP = /^\s*(?:\|\s*)?:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*(?:\|\s*)?$/;
const HR = /^\s{0,3}(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
// dup-ok: lib/ module vendored to the server, self-contained; js/notes/editor.js splitRow is the page's copy
/** @param {string} r */
const cells = r => { let x = r.trim(); if (x.startsWith("|")) x = x.slice(1); if (x.endsWith("|") && !x.endsWith("\\|")) x = x.slice(0, -1); return x.split(/(?<!\\)\|/).map((/** @type {string} */ c) => c.trim().replace(/\\\|/g, "|")); };
/** A block's text without its trailing block id and alignment comment (and a leading direction mark). @returns {{t: string, id: string}} @param {string} t */
const stripMeta = t => { const m = /\s\^([a-z0-9]{4,12})\s*$/.exec(t); const id = m ? m[1] : ""; if (m) t = t.slice(0, m.index); return { t: t.replace(/(?<!\s)\s*<!-- align:(left|center|right) -->\s*$/, "").replace(/^[‎‏]/, ""), id }; };
/** @param {string} id */
const idAttr = id => (id ? ` id="b-${esc(id.replace(/[^a-z0-9]/g, ""))}"` : "");
/** Whether line i of L starts a new block (fence, math, heading, rule, quote, list, details, callout, table), ending a paragraph. @param {string[]} L @param {number} i */
function isStart(L, i) { const l = L[i]; return /^\s*(`{3,}|~{3,})/.test(l) || /^\s*\$\$/.test(l) || /^#{1,6}\s/.test(l) || HR.test(l) || /^\s{0,3}>/.test(l) || LIST.test(l) || /^\s*<\/?details\b/i.test(l) || /^:{3,}/.test(l) || (l.includes("|") && i + 1 < L.length && SEP.test(L[i + 1])); }
/** Render lines a..b of the Markdown as HTML blocks (everything escaped; nesting at most 12 deep). @param {string[]} L @param {number} a @param {number} b @param {any} o options @param {number} depth @returns {string} */
function blocks(L, a, b, o, depth) {
  const out = []; let i = a;
  if (depth > 12) return `<p>${esc(L.slice(a, b).join(" "))}</p>`;
  while (i < b) {
    const ln = L[i]; let m;
    if (!ln.trim()) { i++; continue; }
    if ((m = /^\s*(`{3,}|~{3,})\s*(?!\s)([\w+#.-]*)\s*$/.exec(ln))) {
      const f = m[1]; let j = i + 1; const body = []; const close = new RegExp("^\\s*" + (f[0] === "`" ? "`" : "~") + "{" + f.length + ",}\\s*$");
      while (j < b && !close.test(L[j])) body.push(L[j++]);
      out.push(`<pre${m[2] ? ` data-lang="${esc(m[2].toLowerCase())}"` : ""}><code>${esc(body.join("\n"))}</code></pre>`); i = Math.min(j + 1, b); continue;
    }
    if (/^\s*\$\$/.test(ln)) {
      let j = i; const body = [ln.replace(/^\s*\$\$/, "")]; if (!/\$\$\s*$/.test(body[0]) || body[0].trim() === "") { j++; while (j < b && !/\$\$\s*$/.test(L[j])) body.push(L[j++]); if (j < b) body.push(L[j].replace(/\$\$\s*$/, "")); }
      out.push(`<pre class="math"><code>${esc(body.join("\n").replace(/\$\$\s*$/, "").trim())}</code></pre>`); i = j + 1; continue;
    }
    if ((m = /^(#{1,6})\s+(\S.*|)$/.exec(ln))) { const x = stripMeta(m[2].replace(/\s+#+\s*$/, "")); const lv = m[1].length; const id = x.id ? idAttr(x.id) : o.headingIds ? ` id="${esc(o.headingIds(slug(x.t)))}"` : ""; out.push(`<h${lv}${id}>${inline(x.t, o)}</h${lv}>`); i++; continue; }
    if (HR.test(ln)) { out.push(/^\s*\*\s+\*\s+\*\s*$/.test(ln) ? '<hr class="dots">' : "<hr>"); i++; continue; }
    if (/^\s*<details\b/i.test(ln)) {
      let j = i, depthD = 0, summary = ""; const inner = [];
      const sm = /<summary>([\s\S]*?)<\/summary>/i.exec(ln); if (sm) summary = sm[1];
      const one = /<\/details>\s*$/i.test(ln) && sm; if (one) { const rest = ln.replace(/^\s*<details[^>]*>\s*<summary>[\s\S]*?<\/summary>/i, "").replace(/<\/details>\s*$/i, ""); inner.push(rest); j = i + 1; }
      else { j = i + 1; if (!sm && j < b && (m = /^\s*<summary>([\s\S]*?)<\/summary>\s*$/i.exec(L[j]))) { summary = m[1]; j++; } for (; j < b; j++) { if (/^\s*<details\b/i.test(L[j])) depthD++; else if (/^\s*<\/details>\s*$/i.test(L[j])) { if (depthD) depthD--; else { j++; break; } } inner.push(L[j]); } }
      const hm = /^\s*<h([1-6])>([\s\S]*?)<\/h\1>\s*$/i.exec(summary); const st = hm ? hm[2] : summary;
      out.push(`<details open><summary>${hm ? `<span class="h${hm[1]}">${inline(st, o)}</span>` : inline(st, o)}</summary>${blocks(inner, 0, inner.length, o, depth + 1)}</details>`); i = j; continue;
    }
    if (/^\s*<\/details>\s*$/i.test(ln)) { i++; continue; }
    if ((m = /^(:{3,})\s*(?!\s)([a-z]*)\s*$/i.exec(ln))) { // columns / gallery fences: the content, in order
      if (m[2].toLowerCase() === "gallery") { let j = i + 1; const imgs = []; while (j < b && !/^:{3,}\s*$/.test(L[j])) { imgs.push(L[j]); j++; } out.push(`<div class="gallery">${imgs.map(x => inline(x, o)).join("")}</div>`); i = j + 1; continue; }
      i++; continue;
    }
    const tm = /^\s*<!--\s*trellis:table\b([^>]*)-->\s*$/.exec(ln);
    const topt = ((tm && /\bopts=([a-z,]+)/.exec(tm[1])) || ["", ""])[1].split(","); // header column, numbered rows (app/js/notes/editor-tables.js)
    const tcls = (topt.includes("hcol") ? " hc" : "") + (topt.includes("num") ? " nm" : "");
    const h0 = tm ? i + 1 : i;
    if (h0 + 1 < b && L[h0].includes("|") && SEP.test(L[h0 + 1])) {
      const head = cells(L[h0]); const al = cells(L[h0 + 1]).map((/** @type {string} */ c) => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
      let j = h0 + 2; const rows = []; while (j < b && L[j].includes("|") && L[j].trim()) rows.push(cells(L[j++]));
      /** @param {number} k */
      const st = k => (al[k] ? ` style="text-align:${al[k]}"` : "");
      const noHead = head.every((/** @type {string} */ c) => !c);
      /** One cell: a merged cell ("<!-- span:2x1 -->", columns x rows) spans, a cell it covers ("span:0x0") is left out (app/js/notes/editor-tables.js). @param {string} tag @param {string} c @param {number} k */
      const tc = (tag, c, k) => { const s = /^(?:<!-- bg:[a-z]+ -->\s*)?<!-- span:(\d)x(\d) -->/.exec(c); return s && !+s[1] ? "" : `<${tag}${s ? ` colspan="${s[1]}" rowspan="${s[2]}"` : ""}${st(k)}>${inline(s ? c.slice(s[0].length).trim() : c, o)}</${tag}>`; };
      out.push(`<div class="tw"><table${tcls ? ` class="${tcls.trim()}"` : ""}>${noHead ? "" : `<thead><tr>${head.map((c, k) => tc("th", c, k)).join("")}</tr></thead>`}<tbody>${rows.map(r => `<tr>${head.map((_, k) => tc("td", r[k] || "", k)).join("")}</tr>`).join("")}</tbody></table></div>`);
      i = j; continue;
    }
    if (tm) { i++; continue; }
    if (/^\s{0,3}>/.test(ln)) {
      let j = i; const body = []; while (j < b && /^\s{0,3}>/.test(L[j])) body.push(L[j++].replace(/^\s{0,3}> ?/, ""));
      const cm = /^\[!(note|tip|important|warning|caution|info|success|danger|question)\][+-]?\s*(\S.*|)$/i.exec(body[0] || "");
      if (cm) { const rest = [cm[2]].concat(body.slice(1)); out.push(`<aside class="callout c-${esc(cm[1].toLowerCase())}">${blocks(rest, 0, rest.length, o, depth + 1)}</aside>`); }
      else out.push(`<blockquote>${blocks(body, 0, body.length, o, depth + 1)}</blockquote>`);
      i = j; continue;
    }
    if (LIST.test(ln)) { const r = list(L, i, b, o); out.push(r.html); i = r.next; continue; }
    if ((m = /^\s*!\[([^\]\n]*)\]\(([^)\s]+)\)\s*$/.exec(ln))) { const parts = m[1].split("|"); const src = imgSrc(m[2], o); out.push(src ? `<figure><img src="${esc(src)}" alt="${esc(parts[0])}">${parts[0] ? `<figcaption>${esc(parts[0])}</figcaption>` : ""}</figure>` : `<p class="img-missing">${esc(parts[0] || "image")}</p>`); i++; continue; }
    if (/^\s*\[\[toc\]\]\s*$/.test(ln)) { out.push("\u0003TOC\u0003"); i++; continue; }
    const para = [ln]; let j = i + 1; while (j < b && L[j].trim() && !isStart(L, j)) para.push(L[j++]);
    const x = stripMeta(para.join("\n")); if (x.t.trim()) out.push(`<p${idAttr(x.id)}>${inline(x.t, o)}</p>`); i = j;
  }
  return out.join("\n");
}
/** Render the list that starts at line i (nested by indent, to-dos as disabled checkboxes) and say where it ends. @returns {{html: string, next: number}} @param {string[]} L @param {number} i @param {number} b @param {any} o */
function list(L, i, b, o) {
  const items = []; let j = i;
  while (j < b) {
    const m = LIST.exec(L[j]);
    if (m) { const x = stripMeta(m[4]); items.push({ ind: m[1].replace(/\t/g, "    ").length, ord: /\d/.test(m[2]), task: m[3] === undefined ? null : m[3] !== " ", text: x.t, id: x.id, kids: [] }); j++; continue; }
    if (!L[j].trim()) { let k = j + 1; while (k < b && !L[k].trim()) k++; const n = k < b && LIST.exec(L[k]); if (n && n[1].length > 0) { j = k; continue; } break; }
    if (/^\s+\S/.test(L[j]) && items.length) { items[items.length - 1].text += "\n" + L[j].trim(); j++; continue; }
    break;
  }
  const root = { kids: /** @type {any[]} */ ([]) }; const st = [{ ind: -1, node: root }];
  for (const it of items) { while (st.length > 1 && it.ind <= st[st.length - 1].ind) st.pop(); st[st.length - 1].node.kids.push(it); st.push({ ind: it.ind, node: it }); }
  /** @param {any[]} arr */
  const html = arr => { let out = "", k = 0; while (k < arr.length) { const ord = arr[k].ord; let run = ""; while (k < arr.length && arr[k].ord === ord) { const it = arr[k++]; run += `<li${it.task !== null ? ' class="task"' : ""}${idAttr(it.id)}>${it.task !== null ? `<input type="checkbox" disabled${it.task ? " checked" : ""}> ` : ""}${inline(it.text, o)}${it.kids.length ? html(it.kids) : ""}</li>`; } out += ord ? `<ol>${run}</ol>` : `<ul>${run}</ul>`; } return out; };
  return { html: html(root.kids), next: j };
}
/** @param {any} md @param {any} [o] */
function render(md, o = {}) {
  const L = String(md || "").replace(/\r\n?/g, "\n").split("\n");
  const used = new Map(); const ids = (/** @type {string} */ s) => { const n = used.get(s) || 0; used.set(s, n + 1); return n ? s + "-" + n : s; };
  const opts = Object.assign({ maxImageBytes: MAX_IMG }, o, { headingIds: o.headingIds === false ? null : ids });
  let h = blocks(L, 0, L.length, opts, 0);
  if (h.includes("\u0003TOC\u0003")) {
    const hs = [...h.matchAll(/<h([1-6]) id="([a-z0-9-]+)">([\s\S]*?)<\/h\1>/g)];
    const toc = hs.length ? `<nav class="toc"><ol>${hs.map(x => `<li class="l${x[1]}"><a href="#${x[2]}">${x[3].replace(/<a\b[^>]*>|<\/a>/g, "")}</a></li>`).join("")}</ol></nav>` : "";
    h = h.split("\u0003TOC\u0003").join(toc);
  }
  return h;
}
/* ---------- views and forms ---------- */
/** @param {any} v */
function table(v) {
  const cols = /** @type {string[]} */ ((v && Array.isArray(v.columns) ? v.columns : []).slice(0, 40).map(String)); const rows = /** @type {any[]} */ ((v && Array.isArray(v.rows) ? v.rows : []).slice(0, 5000));
  if (!cols.length) return '<p class="muted">Nothing to show.</p>';
  return `<div class="tw"><table class="view"><thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${cols.map((_, k) => `<td>${esc(Array.isArray(r) ? r[k] == null ? "" : r[k] : "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div><p class="muted">${rows.length} ${rows.length === 1 ? "row" : "rows"}</p>`;
}
const FIELD_TYPES = ["text", "textarea", "email", "number", "date", "select", "url"];
/** A published form's HTML (at most 30 fields of the allowed types, each labelled), posting to its action (method post). @param {any} f */
function form(f) {
  const fields = (f && Array.isArray(f.fields) ? f.fields : []).filter((/** @type {any} */ x) => x && FIELD_TYPES.includes(x.type)).slice(0, 30);
  /** @param {any} x @param {number} k */
  const ctl = (x, k) => {
    const name = "f" + k; const req = x.required ? " required" : ""; const lab = `<label for="${name}">${esc(x.label || "Field")}${x.required ? ' <span aria-hidden="true">*</span>' : ""}</label>`;
    if (x.type === "textarea") return lab + `<textarea id="${name}" name="${name}" rows="5" maxlength="4000"${req}></textarea>`;
    if (x.type === "select") return lab + `<select id="${name}" name="${name}"${req}><option value=""></option>${(Array.isArray(x.options) ? x.options : []).slice(0, 50).map((/** @type {any} */ op) => `<option>${esc(op)}</option>`).join("")}</select>`;
    return lab + `<input id="${name}" name="${name}" type="${x.type}" maxlength="${x.type === "text" ? 300 : 1000}"${req}>`;
  };
  return `<form method="post" action="${esc(f.action || "")}" class="pubform" accept-charset="utf-8">${fields.map((/** @type {any} */ x, /** @type {number} */ k) => `<div class="fld">${ctl(x, k)}</div>`).join("")}`
    + `<div class="hp" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>`
    + `<input type="hidden" name="t" value="${esc(f.token || "")}"><button type="submit">${esc(f.submit || "Send")}</button></form>`;
}
const CSS = `:root{color-scheme:light dark;--bg:#fbfaf7;--fg:#1f2421;--muted:#6b726d;--line:#e3e0d8;--accent:#3b6e5a;--soft:#e7efe9;--code:#f2f0ea}
@media (prefers-color-scheme:dark){:root{--bg:#161917;--fg:#e8ebe8;--muted:#9aa29c;--line:#2d322f;--accent:#8fc3a9;--soft:#22302a;--code:#202522}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 16px 64px;overflow-wrap:anywhere}h1.title{font-size:2em;line-height:1.2;margin:0 0 4px}.meta{color:var(--muted);font-size:13px;margin:0 0 24px}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.4em 0 .4em}h4{font-size:1em}h5{font-size:.92em}h6{font-size:.85em;color:var(--muted)}
a{color:var(--accent)}pre{background:var(--code);padding:12px;border-radius:8px;overflow-x:auto}code{background:var(--code);padding:1px 4px;border-radius:4px;font-size:.92em}pre code{background:none;padding:0}
blockquote{margin:1em 0;padding:0 0 0 14px;border-left:3px solid var(--line);color:var(--muted)}.callout{margin:1em 0;padding:10px 14px;border-radius:8px;background:var(--soft)}
hr{border:0;border-top:1px solid var(--line);margin:2em 0}hr.dots{border:0;text-align:center}hr.dots::after{content:"• • •";color:var(--muted);letter-spacing:.6em}
img{max-width:100%;height:auto;border-radius:6px}figure{margin:1em 0}figcaption{color:var(--muted);font-size:13px}.img-missing{color:var(--muted);font-style:italic}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;margin:1em 0}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:var(--soft)}table.hc td:first-child{font-weight:600;background:var(--soft)}table.nm{counter-reset:r}table.nm tbody tr{counter-increment:r}table.nm tbody td:first-child::before{content:counter(r) ". ";color:var(--muted)}
li.task{list-style:none;margin-left:-1.2em}details{margin:.6em 0}summary{cursor:pointer;font-weight:600}mark{background:#f6e7a6;color:inherit}.mention{color:var(--accent)}.muted{color:var(--muted)}
.toc{border:1px solid var(--line);border-radius:8px;padding:8px 14px}.toc ol{margin:0;padding-left:1em}.gallery{display:flex;flex-wrap:wrap;gap:8px}.gallery img{width:160px;height:120px;object-fit:cover}
.pubform{display:flex;flex-direction:column;gap:14px;margin-top:16px}.fld{display:flex;flex-direction:column;gap:4px}.fld label{font-weight:600;font-size:14px}
input,textarea,select{font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:transparent;color:inherit;width:100%}button{font:inherit;padding:10px 16px;border:0;border-radius:8px;background:var(--accent);color:var(--bg);font-weight:600;cursor:pointer;align-self:flex-start}
.hp{position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden}footer{color:var(--muted);font-size:12px;border-top:1px solid var(--line);margin-top:48px;padding-top:12px}
.notice{padding:12px 14px;border-radius:8px;background:var(--soft)}
.board{overflow:auto;max-height:85vh;border:1px solid var(--line);border-radius:8px;margin:1em 0}.board img{display:block;max-width:none;border-radius:0}`;
/** A whole published page: doctype, language, a head with noindex, no-referrer and the one style block (nonce from the server, which sends the CSP), the title and the rendered body. @param {any} o */
function page(o) {
  const n = o.nonce ? ` nonce="${esc(o.nonce)}"` : "";
  return `<!doctype html><html lang="${esc(o.lang || "en")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${esc(o.title || "Untitled")}</title><style${n}>${CSS}</style></head><body><main><h1 class="title">${esc(o.title || "Untitled")}</h1>${o.updated ? `<p class="meta">${esc(o.updated)}</p>` : ""}${o.bodyHTML || ""}${o.footer === false ? "" : `<footer>${esc(o.footer || "Published with Trellis")}</footer>`}</main></body></html>`;
}
export { render, page, table, form, board, esc, safeHref, safeImg, safeSvg, slug, CSS, FIELD_TYPES, MAX_IMG };
export default { render, page, table, form, board, esc, safeHref, safeImg, safeSvg, slug, CSS, FIELD_TYPES, MAX_IMG };
