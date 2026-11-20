/* Import and export for pages (prefix dxi; FULL-AFFINE 133, 138, 140, 142, 143, 144; FULL-ANYTYPE 117). Clean-room.
 * Plugs into the page importer (js/appflowy-pages.js AFP.importers; Pages → Import, or Import here in a page's More menu):
 *  - Markdown ZIP (and Notion export) with media: images next to the Markdown files (relative paths, URL-encoded or not)
 *    become data: images in the pages (shrunk to at most 1600 px when large) instead of broken links.
 *  - HTML files (.html / .htm): sanitised (DOMPurify, else the app's allow-list sanitiser), then turned into blocks by the
 *    editor's own HTML → Markdown converter; title from <title> or the first heading; inline data: images kept.
 *  - Word documents (.docx): a small pure-JS reader of the OOXML package (word/document.xml, numbering, relationships, media):
 *    headings (Heading 1–6, Title), paragraphs with bold / italic / underline / strike / links / line breaks, bulleted and
 *    numbered lists with levels, tables, and pictures (data: images).
 *  - Obsidian vaults (.zip with a .obsidian/ folder, or wiki-linked Markdown without Notion ids) into ordinary pages: folders
 *    become parent pages, notes pages; [[Note]], [[Note|alias]], [[Note#Heading]] become page links; ![[image.png]] and
 *    ![](image.png) become images; front matter's title and tags are kept (tags as a "Tags:" line). The slip-box importer
 *    (js/zettel.js) still imports a vault as notes.
 * Export: "Export as standalone HTML" (js/docs-publish.js) and "Copy as Markdown" (page More menu). ODF / DOCX / XLSX writers
 * belong to app/lib/odf.js (another wave) and are not touched here.
 * API: DXI = {docxToMd(bytes) → Promise<{title, md}>, htmlToPage(text, name, parentId), importDocx(file, parentId),
 *   obsidian(entries, parentId), inlineZipImages(entries), test}. Tests: test/docs-io.smoke.js (DXI-xx). */
"use strict";
const DocsIO = (() => {
  if (!globalThis.document) return {};
  const { IT, esc } = DX;
  const W = { test: {} };
  const utf8 = b => new TextDecoder("utf-8").decode(b).replace(/^﻿/, "");
  const IMG_EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
  const extOf = n => (/\.([a-z0-9]+)$/i.exec(n) || [])[1] ? (/\.([a-z0-9]+)$/i.exec(n))[1].toLowerCase() : "";
  const norm = s => { const out = []; String(s).split("/").forEach(x => { if (x === "..") out.pop(); else if (x && x !== ".") out.push(x); }); return out.join("/"); };
  const dirOf = p => p.split("/").slice(0, -1).join("/");
  const dec = s => { try { return decodeURIComponent(s); } catch (e) { return s; } };
  async function dataUrlOf(bytes, mime) {
    const blob = new Blob([bytes], { type: mime });
    if (bytes.length > 400 * 1024) { try { return await DX.shrinkImage(blob, 1600, "image/jpeg", 0.82); } catch (e) { /* keep the original */ } }
    return "data:" + mime + ";base64," + DX.b64(bytes);
  }

  /* ---------- Markdown ZIP: images next to the Markdown ---------- */
  async function inlineZipImages(entries) {
    const byPath = new Map(entries.map(e => [norm(e.name).toLowerCase(), e]));
    const cache = new Map(); let n = 0;
    const out = [];
    for (const e of entries) {
      if (!/\.md$/i.test(e.name)) { out.push(e); continue; }
      let text = e.text != null ? e.text : utf8(e.data); const here = dirOf(norm(e.name));
      const refs = [...text.matchAll(/!\[([^\]\n]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)];
      for (const m of refs) {
        const u = m[2]; if (/^[a-z]+:/i.test(u)) continue;
        const p = norm((here ? here + "/" : "") + dec(u)).toLowerCase(); const img = byPath.get(p); const mime = IMG_EXT[extOf(p)];
        if (!img || !mime) continue;
        if (!cache.has(p)) cache.set(p, await dataUrlOf(img.data, mime));
        text = text.split(m[0]).join(`![${m[1]}](${cache.get(p)})`); n++;
      }
      out.push({ name: e.name, text, data: e.data });
    }
    W.lastInlined = n; return out;
  }
  AFP.importers.push({ prepZip: inlineZipImages });

  /* ---------- HTML files ---------- */
  function cleanHTML(html) {
    if (window.DOMPurify) return DOMPurify.sanitize(html, { WHOLE_DOCUMENT: false, FORBID_TAGS: ["style", "form", "input", "button", "select", "textarea", "iframe", "object", "embed", "svg", "math"], FORBID_ATTR: ["style", "class", "id"] });
    try { return TrellisSanitize.html(html); } catch (e) { return String(html).replace(/<[^>]*>/g, " "); }
  }
  function htmlToPage(text, name, parentId) {
    const doc = new DOMParser().parseFromString(String(text), "text/html");
    const t = (doc.querySelector("title") || {}).textContent || ""; const h1 = doc.querySelector("h1");
    const title = (t || (h1 && h1.textContent) || String(name || "").replace(/\.html?$/i, "")).trim().slice(0, 300) || IT("untitled", "Untitled");
    if (h1 && h1.textContent.trim() === title) h1.remove();
    const holder = document.createElement("div"); holder.innerHTML = cleanHTML((doc.body || doc.documentElement).innerHTML);
    holder.querySelectorAll("img").forEach(img => { const s = img.getAttribute("src") || ""; if (!/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(s) && !/^https:\/\//.test(s)) img.remove(); });
    const md = AFE.htmlToMd(holder);
    return AFP.create({ title, body: md, parentId: parentId || null });
  }
  W.htmlToPage = htmlToPage;
  AFP.importers.push({ match: f => /\.html?$/i.test(f.name), run: async (f, parentId) => ({ pages: [htmlToPage(await f.text(), f.name, parentId)] }) });

  /* ---------- .docx ---------- */
  const NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const kids = (el, local) => [...el.childNodes].filter(n => n.nodeType === 1 && (!local || n.localName === local));
  const attr = (el, name) => (el ? el.getAttributeNS(NS_W, name) || el.getAttribute("w:" + name) || "" : "");
  const first = (el, local) => (el ? [...el.getElementsByTagNameNS("*", local)][0] || null : null);
  const mdEsc = s => String(s); // the editor shows the text as typed; no Markdown escapes needed for plain Word text
  async function docxToMd(bytes) {
    const ents = await Zip.read(bytes); const get = n => ents.find(e => e.name === n);
    const docE = get("word/document.xml"); if (!docE) throw new Error(IT("io.notDocx", "This file is not a Word document."));
    const rels = {}; const relE = get("word/_rels/document.xml.rels");
    if (relE) [...xml(utf8(relE.data)).getElementsByTagName("Relationship")].forEach(r => { rels[r.getAttribute("Id")] = { target: r.getAttribute("Target") || "", mode: r.getAttribute("TargetMode") || "" }; });
    const numFmt = {}; const numE = get("word/numbering.xml");
    if (numE) { const nx = xml(utf8(numE.data)); const abs = {}; [...nx.getElementsByTagNameNS(NS_W, "abstractNum")].forEach(a => { const lv = {}; kids(a, "lvl").forEach(l => { lv[attr(l, "ilvl")] = attr(first(l, "numFmt"), "val"); }); abs[attr(a, "abstractNumId")] = lv; }); [...nx.getElementsByTagNameNS(NS_W, "num")].forEach(n => { numFmt[attr(n, "numId")] = abs[attr(first(n, "abstractNumId"), "val")] || {}; }); }
    const styleName = {}; const stE = get("word/styles.xml");
    if (stE) [...xml(utf8(stE.data)).getElementsByTagNameNS(NS_W, "style")].forEach(s => { styleName[attr(s, "styleId")] = (attr(first(s, "name"), "val") || "").toLowerCase(); });
    let title = ""; const core = get("docProps/core.xml"); if (core) { const t = first(xml(utf8(core.data)), "title"); title = t ? t.textContent.trim() : ""; }
    const images = new Map();
    async function picture(rid) { const r = rels[rid]; if (!r) return ""; const path = norm("word/" + r.target.replace(/^\/word\//, "").replace(/^\//, "")); if (images.has(path)) return images.get(path); const e = get(path); const mime = IMG_EXT[extOf(path)]; const u = e && mime ? await dataUrlOf(e.data, mime) : ""; images.set(path, u); return u; }
    async function runs(p) {
      let out = "";
      for (const n of kids(p)) {
        if (n.localName === "r") {
          const pr = first(n, "rPr"); const on = k => { const e = pr && kids(pr, k)[0]; return !!e && attr(e, "val") !== "0" && attr(e, "val") !== "false"; };
          let t = "";
          for (const c of kids(n)) {
            if (c.localName === "t") t += mdEsc(c.textContent); else if (c.localName === "tab") t += " "; else if (c.localName === "br") t += "<br>";
            else if (c.localName === "drawing" || c.localName === "pict") { const b = first(c, "blip"); const rid = b ? b.getAttribute("r:embed") || b.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "embed") : ""; const u = rid ? await picture(rid) : ""; if (u) t += `![image](${u})`; }
          }
          if (t.trim() && !/^!\[/.test(t)) { const lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0]; let core0 = t.trim(); if (on("strike")) core0 = `~~${core0}~~`; if (on("u")) core0 = `<u>${core0}</u>`; if (on("i")) core0 = `*${core0}*`; if (on("b")) core0 = `**${core0}**`; t = lead + core0 + trail; }
          out += t;
        } else if (n.localName === "hyperlink") {
          const rid = n.getAttribute("r:id") || n.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"); const href = rid && rels[rid] ? rels[rid].target : "";
          const inner = await runs(n); out += /^(https?:|mailto:)/i.test(href) ? `[${inner.replace(/[[\]]/g, "")}](${href.replace(/[()\s]/g, encodeURIComponent)})` : inner;
        } else if (n.localName === "ins" || n.localName === "smartTag" || n.localName === "sdt" || n.localName === "sdtContent") out += await runs(n);
      }
      return out.replace(/(<br>)+$/, "");
    }
    const lines = []; let listRun = false;
    const body = first(xml(utf8(docE.data)), "body");
    for (const el of kids(body)) {
      if (el.localName === "p") {
        const ppr = first(el, "pPr"); const sid = attr(ppr && kids(ppr, "pStyle")[0], "val"); const sname = styleName[sid] || String(sid || "").toLowerCase();
        const text = (await runs(el)).trim();
        const hm = /^(?:heading\s*|heading)(\d)$/.exec(sname.replace(/\s+/g, " ")) || /^heading(\d)$/i.exec(sid || "");
        const numPr = ppr && kids(ppr, "numPr")[0];
        if (!text) { listRun = false; continue; }
        if (sname === "title" || /^title$/i.test(sid)) { if (!title) title = text.replace(/\\/g, ""); else lines.push("# " + text, ""); listRun = false; continue; }
        if (hm) { if (listRun) lines.push(""); lines.push("#".repeat(Math.min(6, +hm[1])) + " " + text, ""); listRun = false; continue; }
        if (numPr) { const lvl = +attr(kids(numPr, "ilvl")[0], "val") || 0; const fmt = (numFmt[attr(kids(numPr, "numId")[0], "val")] || {})[String(lvl)] || "bullet"; if (!listRun && lines.length && lines[lines.length - 1] !== "") lines.push(""); lines.push("  ".repeat(lvl) + (fmt === "bullet" || fmt === "none" ? "- " : "1. ") + text.replace(/<br>/g, " ")); listRun = true; continue; }
        if (listRun) lines.push(""); listRun = false;
        lines.push(text.replace(/<br>/g, "\n"), "");
      } else if (el.localName === "tbl") {
        if (listRun) lines.push(""); listRun = false;
        const rows = []; for (const tr of kids(el, "tr")) { const cells = []; for (const tc of kids(tr, "tc")) { const ps = []; for (const p of kids(tc, "p")) { const t = (await runs(p)).trim(); if (t) ps.push(t.replace(/\|/g, "\\|")); } cells.push(ps.join("<br>")); } rows.push(cells); }
        if (rows.length) { const w = Math.max(...rows.map(r => r.length)); const line = r => "| " + Array.from({ length: w }, (_, k) => r[k] || "").join(" | ") + " |"; lines.push(line(rows[0]), "| " + Array(w).fill("---").join(" | ") + " |", ...rows.slice(1).map(line), ""); }
      }
    }
    return { title: title.replace(/\\(.)/g, "$1"), md: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }
  async function importDocx(f, parentId) {
    const r = await docxToMd(new Uint8Array(await f.arrayBuffer()));
    return AFP.create({ title: r.title || f.name.replace(/\.docx$/i, ""), body: r.md, parentId: parentId || null });
  }
  AFP.importers.push({ match: f => /\.docx$/i.test(f.name), run: async (f, parentId) => ({ pages: [await importDocx(f, parentId)] }) });

  /* ---------- Obsidian vault → ordinary pages ---------- */
  const isVault = ents => ents.some(e => /(^|\/)\.obsidian\//.test(e.name)) || (!ents.some(e => /\.csv$/i.test(e.name)) && !ents.some(e => /\s[0-9a-f]{32}\.md$/i.test(e.name)) && ents.some(e => /\.md$/i.test(e.name) && /\[\[[^\]]+\]\]/.test(utf8(e.data).slice(0, 200000))));
  async function obsidian(ents, parentId) {
    ents = ents.filter(e => !/(^|\/)(\.obsidian|\.trash|__MACOSX)\//.test(e.name));
    const md = ents.filter(e => /\.md$/i.test(e.name)); const assets = new Map(ents.filter(e => IMG_EXT[extOf(e.name)]).map(e => [e.name.split("/").pop().toLowerCase(), e]));
    const byFull = new Map(ents.map(e => [norm(e.name).toLowerCase(), e]));
    const root = (() => { const tops = new Set(md.map(e => e.name.split("/")[0])); return tops.size === 1 && md.every(e => e.name.includes("/")) ? [...tops][0] + "/" : ""; })();
    const folders = new Map(); const made = [];
    const folderPage = dir => { if (!dir) return parentId || null; if (folders.has(dir)) return folders.get(dir).id; const par = folderPage(dirOf(dir)); const pg = AFP.create({ title: dir.split("/").pop(), parentId: par, soon: true }); folders.set(dir, pg); made.push(pg); return pg.id; };
    const notes = [];
    for (const e of md) {
      const rel = e.name.slice(root.length); let text = utf8(e.data); let title = rel.split("/").pop().replace(/\.md$/i, ""); const tags = [];
      const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
      if (fm) { text = text.slice(fm[0].length); const tm = /^title:\s*["']?(.+?)["']?\s*$/m.exec(fm[1]); if (tm) title = tm[1].trim(); const tg = /^tags:\s*(?:\[(.*)\]|(.+))$/m.exec(fm[1]); if (tg) (tg[1] || tg[2]).split(/[,\s]+/).map(x => x.replace(/^["'#]+|["']+$/g, "")).filter(Boolean).forEach(x => tags.push(x)); const list = /^tags:\s*\n((?:\s*-\s*.+\n?)+)/m.exec(fm[1] + "\n"); if (list) list[1].split("\n").map(x => x.replace(/^\s*-\s*/, "").replace(/^["'#]+|["']+$/g, "").trim()).filter(Boolean).forEach(x => tags.push(x)); }
      const pg = AFP.create({ title, body: "", parentId: folderPage(dirOf(rel)), soon: true }); made.push(pg);
      notes.push({ pg, text, tags, dir: dirOf(e.name), key: title.toLowerCase(), file: rel.replace(/\.md$/i, "").toLowerCase() });
    }
    const find = name => { const n = String(name).trim().toLowerCase().replace(/\.md$/, ""); return notes.find(x => x.key === n || x.file === n || x.file.endsWith("/" + n)) || null; };
    const imgUrl = async (name, dir) => { const n = dec(String(name).trim()); const e = byFull.get(norm((dir ? dir + "/" : "") + n).toLowerCase()) || assets.get(n.split("/").pop().toLowerCase()); const mime = e && IMG_EXT[extOf(e.name)]; return mime ? dataUrlOf(e.data, mime) : ""; };
    for (const x of notes) {
      let t = x.text;
      for (const m of [...t.matchAll(/!\[\[([^\]|#\n]+\.(?:png|jpe?g|gif|webp))(?:\|([^\]\n]*))?\]\]/gi)]) { const u = await imgUrl(m[1], x.dir); t = t.split(m[0]).join(u ? `![${(m[2] || "").replace(/^\d+$/, "")}](${u})` : `*${m[1]}*`); }
      for (const m of [...t.matchAll(/!\[([^\]\n]*)\]\(<?([^)\s>]+\.(?:png|jpe?g|gif|webp))>?\)/gi)]) { if (/^[a-z]+:/i.test(m[2])) continue; const u = await imgUrl(m[2], x.dir); if (u) t = t.split(m[0]).join(`![${m[1]}](${u})`); }
      t = t.replace(/(^|[^!])\[\[([^\]|#\n]+)(#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, (m, a, name, frag, alias) => { const q = find(name); if (!q) return m; return `${a}[[page:${q.pg.id}${frag || ""}|${String(alias || q.pg.title).replace(/[\]|\n]/g, "")}]]`; });
      if (x.tags.length) t = IT("io.tags", "Tags") + ": " + [...new Set(x.tags)].map(s => "#" + s).join(" ") + "\n\n" + t.replace(/^\n+/, "");
      x.pg.body = t.trim();
    }
    try { W9P.flush(); } catch (e) { /* pages saved later */ }
    return { pages: made, projects: [] };
  }
  W.obsidian = obsidian;
  AFP.importers.push({ match: async f => { if (!/\.zip$/i.test(f.name)) return false; const ents = await Zip.read(f); W.zipCache = { f, ents }; return isVault(ents); }, run: async (f, parentId) => obsidian(W.zipCache && W.zipCache.f === f ? W.zipCache.ents : await Zip.read(f), parentId) });

  /* ---------- export: Copy as Markdown ---------- */
  AFP.moreItems.push((p, b) => b("dxi-copymd", "copy", IT("io.copyMd", "Copy as Markdown")));
  ACT["dxi-copymd"] = (el, e, c) => { closeModal(); const p = DX.page(c.v); if (p) DX.copy(AFP.pageMd(p), IT("io.copiedMd", "Copied the page as Markdown")); };

  return Object.assign(W, { docxToMd, importDocx, inlineZipImages, isVault, esc });
})();
const DXI = DocsIO;
