/* Import for pages, the part loaded on first use (prefix dxi; js/notes/docs-io.js loads it): the .docx reader (word/document.xml,
 * numbering, relationships, media to Markdown), the .odt reader (content.xml, styles, pictures) and the Obsidian vault import into ordinary pages. Sets DXI._r; uses the helpers
 * docs-io.js shares as DXI._h. Lazy (lzJS from docs-io.js on the first .docx or vault import).
 * Tests: test/docs-io.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const W = DocsIO;
  const { IT } = DX;
  const { utf8, IMG_EXT, extOf, norm, dirOf, dec, dataUrlOf } = W._h;

  /* ---------- .docx ---------- */
  const NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const xml = s => new DOMParser().parseFromString(s, "application/xml");
  const kids = (el, local) => [...el.childNodes].filter(n => n.nodeType === 1 && (!local || n.localName === local));
  const attr = (el, name) => (el ? el.getAttributeNS(NS_W, name) || el.getAttribute("w:" + name) || "" : "");
  const first = (el, local) => (el ? [...el.getElementsByTagNameNS("*", local)][0] || null : null);
  const mdEsc = s => String(s); // the editor shows the text as typed; no Markdown escapes needed for plain Word text
  /** A .docx file as Markdown: paragraphs, headings by style, lists from numbering, bold / italic / links, tables and embedded images (as data URLs). @param {Uint8Array} bytes @returns {Promise<{title: string, md: string}>} */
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
          if (t.trim() && !/^!\[/.test(t)) { const lead = t.match(/^\s*/)[0], trail = t.match(/(?<!\s)\s*$/)[0]; let core0 = t.trim(); if (on("strike")) core0 = `~~${core0}~~`; if (on("u")) core0 = `<u>${core0}</u>`; if (on("i")) core0 = `*${core0}*`; if (on("b")) core0 = `**${core0}**`; t = lead + core0 + trail; }
          out += t;
        } else if (n.localName === "hyperlink") {
          const rid = n.getAttribute("r:id") || n.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"); const href = rid && rels[rid] ? rels[rid].target : "";
          const inner = await runs(n); out += /^(https?:|mailto:)/i.test(href) ? `[${inner.replace(/[[\]]/g, "")}](${href.replace(/[()\s]/g, encodeURIComponent)})` : inner;
        } else if (n.localName === "ins" || n.localName === "smartTag" || n.localName === "sdt" || n.localName === "sdtContent") out += await runs(n);
      }
      return out.replace(/(?<!<br>)(<br>)+$/, "");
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
        const rows = []; for (const tr of kids(el, "tr")) { const cells = []; for (const tc of kids(tr, "tc")) { const ps = []; for (const p of kids(tc, "p")) { const t = (await runs(p)).trim(); if (t) ps.push(t.split("|").join("\\|")); } cells.push(ps.join("<br>")); } rows.push(cells); }
        if (rows.length) { const w = Math.max(...rows.map(r => r.length)); const line = r => "| " + Array.from({ length: w }, (_, k) => r[k] || "").join(" | ") + " |"; lines.push(line(rows[0]), "| " + Array(w).fill("---").join(" | ") + " |", ...rows.slice(1).map(line), ""); }
      }
    }
    return { title: title.replace(/\\(.)/g, "$1"), md: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }
  /** Import a .docx file as a new page under parentId. @param {File} f @param {string|null} [parentId] @returns {Promise<object>} the page */
  async function importDocx(f, parentId) {
    const r = await docxToMd(new Uint8Array(await f.arrayBuffer()));
    return AFP.create({ title: r.title || f.name.replace(/\.docx$/i, ""), body: r.md, parentId: parentId || null });
  }

  /* ---------- .odt (OpenDocument text, from the public OASIS ODF 1.3 specification; the XWiki comparison row 14) ----------
     content.xml's office:text in order: text:h (its outline level), text:p, text:list (bulleted or numbered by the list
     style of each level, nested), table:table, and text:section / text:index-body walked into. Inline: text:span with an
     automatic or named text style (bold, italic, underline, strike-through), text:a links, text:line-break, text:tab,
     text:s (spaces) and draw:frame/draw:image pictures from the package (data: images); notes and change marks are left
     out. The title is meta.xml's dc:title, else a paragraph in the Title style. Test: wiki-tools.smoke.js WKT-10. */
  const NS_ODF = { text: "urn:oasis:names:tc:opendocument:xmlns:text:1.0", style: "urn:oasis:names:tc:opendocument:xmlns:style:1.0", fo: "urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0", table: "urn:oasis:names:tc:opendocument:xmlns:table:1.0", xlink: "http://www.w3.org/1999/xlink" };
  const oa = (el, ns, name) => (el ? el.getAttributeNS(NS_ODF[ns], name) || "" : "");
  /** An .odt file as Markdown (headings, paragraphs, lists, tables, inline styles, links, pictures). @param {Uint8Array} bytes @returns {Promise<{title: string, md: string}>} */
  async function odtToMd(bytes) {
    const ents = await Zip.read(bytes); const get = n => ents.find(e => e.name === n);
    const cE = get("content.xml"); if (!cE) throw new Error(IT("io.notOdt", "This file is not an OpenDocument text."));
    const content = xml(utf8(cE.data)); const sE = get("styles.xml"); const styles = sE ? xml(utf8(sE.data)) : null;
    const txt = {}, para = {}, lists = {};
    [content, styles].filter(Boolean).forEach(d => {
      [...d.getElementsByTagNameNS(NS_ODF.style, "style")].forEach(s => {
        const n = oa(s, "style", "name"); const tp = [...s.getElementsByTagNameNS(NS_ODF.style, "text-properties")][0];
        if (oa(s, "style", "family") === "paragraph") para[n] = { parent: oa(s, "style", "parent-style-name"), display: (oa(s, "style", "display-name") || n).toLowerCase() };
        if (tp) txt[n] = { b: /^(bold|[6-9]00)$/.test(oa(tp, "fo", "font-weight")), i: /^(italic|oblique)$/.test(oa(tp, "fo", "font-style")), u: !!oa(tp, "style", "text-underline-style") && oa(tp, "style", "text-underline-style") !== "none", s: !!oa(tp, "style", "text-line-through-style") && oa(tp, "style", "text-line-through-style") !== "none" };
      });
      [...d.getElementsByTagNameNS(NS_ODF.text, "list-style")].forEach(ls => { lists[oa(ls, "style", "name")] = kids(ls).map(l => [+oa(l, "text", "level") || 1, l.localName === "list-level-style-number"]); });
    });
    const styleOf = (n, seen = 0) => (para[n] ? (/^title$/.test(para[n].display) ? "title" : para[n].parent && seen < 8 ? styleOf(para[n].parent, seen + 1) : "") : "");
    let title = ""; const mE = get("meta.xml"); if (mE) { const t = first(xml(utf8(mE.data)), "title"); title = t ? t.textContent.trim() : ""; }
    const images = new Map();
    async function picture(href) { const path = norm(dec(String(href || "").replace(/^\.\//, ""))); if (images.has(path)) return images.get(path); const e = get(path); const mime = IMG_EXT[extOf(path)]; const u = e && mime ? await dataUrlOf(e.data, mime) : ""; images.set(path, u); return u; }
    /** The inline content of a paragraph or heading (or a span or link inside one) as Markdown. */
    async function inline(el) {
      let out = "";
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { out += n.nodeValue; continue; }
        if (n.nodeType !== 1) continue;
        const k = n.localName;
        if (k === "span") { const st = txt[oa(n, "text", "style-name")] || {}; const t = await inline(n); if (!t.trim()) { out += t; continue; } const lead = t.match(/^\s*/)[0], trail = t.match(/(?<!\s)\s*$/)[0]; let c = t.trim(); if (st.s) c = `~~${c}~~`; if (st.u) c = `<u>${c}</u>`; if (st.i) c = `*${c}*`; if (st.b) c = `**${c}**`; out += lead + c + trail; }
        else if (k === "a") { const href = oa(n, "xlink", "href"); const t = await inline(n); out += /^(https?:|mailto:)/i.test(href) ? `[${t.replace(/[[\]]/g, "")}](${href.replace(/[()\s]/g, encodeURIComponent)})` : t; }
        else if (k === "line-break") out += "<br>";
        else if (k === "tab") out += " ";
        else if (k === "s") out += " ".repeat(Math.min(40, +oa(n, "text", "c") || 1));
        else if (k === "frame") { const im = [...n.getElementsByTagNameNS("*", "image")][0]; const u = im ? await picture(oa(im, "xlink", "href")) : ""; if (u) out += `![image](${u})`; }
        else if (k === "note" || k === "tracked-changes" || k === "change" || k === "change-start" || k === "change-end" || k === "bookmark" || k === "bookmark-start" || k === "bookmark-end" || k === "soft-page-break") continue;
        else out += await inline(n); // other wrappers (text:meta, text:ruby-base, fields) keep their text
      }
      return out.replace(/(?<!<br>)(<br>)+$/, "");
    }
    const lines = [];
    const gap = () => { if (lines.length && lines[lines.length - 1] !== "") lines.push(""); };
    async function list(el, depth, styleName) {
      const sn = oa(el, "text", "style-name") || styleName; const lv = (lists[sn] || []).find(([l]) => l === depth + 1);
      for (const it of kids(el)) {
        if (it.localName !== "list-item" && it.localName !== "list-header") continue;
        let firstP = true;
        for (const c of kids(it)) {
          if (c.localName === "list") { await list(c, depth + 1, sn); continue; }
          if (c.localName !== "p" && c.localName !== "h") continue;
          const t = (await inline(c)).trim(); if (!t) continue;
          lines.push("  ".repeat(depth) + (firstP ? (lv && lv[1] ? "1. " : "- ") : "  ") + t.replace(/<br>/g, " ")); firstP = false;
        }
      }
    }
    async function block(el) {
      for (const c of kids(el)) {
        const k = c.localName;
        if (k === "h") { const t = (await inline(c)).trim(); if (t) { gap(); lines.push("#".repeat(Math.min(6, Math.max(1, +oa(c, "text", "outline-level") || 1))) + " " + t.replace(/<br>/g, " "), ""); } }
        else if (k === "p") { const t = (await inline(c)).trim(); if (!t) continue; if (styleOf(oa(c, "text", "style-name")) === "title") { if (!title) { title = t.replace(/<br>/g, " "); continue; } gap(); lines.push("# " + t, ""); continue; } gap(); lines.push(t.replace(/<br>/g, "\n"), ""); }
        else if (k === "list") { gap(); await list(c, 0, ""); lines.push(""); }
        else if (k === "table") {
          const rows = []; const walk = async e => { for (const r of kids(e)) { if (r.localName === "table-row") { const cells = []; for (const cell of kids(r)) { if (cell.localName !== "table-cell" && cell.localName !== "covered-table-cell") continue; const ps = []; for (const p of kids(cell)) if (p.localName === "p" || p.localName === "h") { const t = (await inline(p)).trim(); if (t) ps.push(t.split("|").join("\\|")); } const rep = Math.min(50, +oa(cell, "table", "number-columns-repeated") || 1); for (let i = 0; i < rep; i++) cells.push(ps.join("<br>")); } while (cells.length && !cells[cells.length - 1]) cells.pop(); if (cells.length) rows.push(cells); } else if (/^table-(header-rows|rows|row-group)$/.test(r.localName)) await walk(r); } };
          await walk(c);
          if (rows.length) { gap(); const w = Math.max(...rows.map(r => r.length)); const line = r => "| " + Array.from({ length: w }, (_, i) => r[i] || "").join(" | ") + " |"; lines.push(line(rows[0]), "| " + Array(w).fill("---").join(" | ") + " |", ...rows.slice(1).map(line), ""); }
        }
        else if (k === "section" || k === "index-body" || k === "table-of-content" || k === "alphabetical-index") await block(c);
      }
    }
    const body = [...content.getElementsByTagNameNS("urn:oasis:names:tc:opendocument:xmlns:office:1.0", "text")][0];
    if (body) await block(body);
    return { title, md: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() };
  }
  /** Import an .odt file as a new page under parentId. @param {File} f @param {string|null} [parentId] @returns {Promise<object>} the page */
  async function importOdt(f, parentId) {
    const r = await odtToMd(new Uint8Array(await f.arrayBuffer()));
    return AFP.create({ title: r.title || f.name.replace(/\.odt$/i, ""), body: r.md, parentId: parentId || null });
  }

  /* ---------- Obsidian vault to ordinary pages ---------- */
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
      if (fm) { text = text.slice(fm[0].length); const tm = /^title:(?:\s*(?!\s)|\s*(?=\s$))(.+)$/m.exec(fm[1]); if (tm) { let v = tm[1]; if (v.length > 1 && /^["']/.test(v)) v = v.slice(1); v = v.trimEnd(); title = (v.length > 1 && /["']$/.test(v) ? v.slice(0, -1) : v).trim(); } const tg = /^tags?:[ \t]*(?:\[(.*)\]|(\S.*))$/m.exec(fm[1]); if (tg) (tg[1] || tg[2]).split(/[,\s]+/).map(x => x.replace(/^["'#]+|(?<!["'])["']+$/g, "")).filter(Boolean).forEach(x => tags.push(x)); const list = /^tags?:[ \t]*\n((?:[ \t]*-.+(?:\n|$))+)/m.exec(fm[1] + "\n"); if (list) list[1].split("\n").map(x => x.replace(/^\s*-\s*/, "").replace(/^["'#]+|(?<!["'])["']+$/g, "").trim()).filter(Boolean).forEach(x => tags.push(x)); }
      const pg = AFP.create({ title, body: "", parentId: folderPage(dirOf(rel)), soon: true }); made.push(pg);
      notes.push({ pg, text, tags, dir: dirOf(e.name), key: title.toLowerCase(), file: rel.replace(/\.md$/i, "").toLowerCase() });
    }
    const find = name => { const n = String(name).trim().toLowerCase().replace(/\.md$/, ""); return notes.find(x => x.key === n || x.file === n || x.file.endsWith("/" + n)) || null; };
    const imgUrl = async (name, dir) => { const n = dec(String(name).trim()); const e = byFull.get(norm((dir ? dir + "/" : "") + n).toLowerCase()) || assets.get(n.split("/").pop().toLowerCase()); const mime = e && IMG_EXT[extOf(e.name)]; return mime ? dataUrlOf(e.data, mime) : ""; };
    for (const x of notes) {
      let t = x.text;
      for (const m of [...t.matchAll(/!\[\[([^\]|#\n]+\.(?:png|jpe?g|gif|webp))(?:\|([^\]\n]*))?\]\]/gi)]) { const u = await imgUrl(m[1], x.dir); t = t.split(m[0]).join(u ? `![${(m[2] || "").replace(/^\d+$/, "")}](${u})` : `*${m[1]}*`); }
      for (const m of [...t.matchAll(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\(<?([^)\s>]+\.(?:png|jpe?g|gif|webp))>?\)/gi)]) { if (/^[a-z]+:/i.test(m[2])) continue; const u = await imgUrl(m[2], x.dir); if (u) t = t.split(m[0]).join(`![${m[1]}](${u})`); }
      t = t.replace(/(^|[^!])\[\[(?<![^!]\[\[[^\]|#\n]*?\[\[)([^\]|#\n]+)(#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, (m, a, name, frag, alias) => { const q = find(name); if (!q) return m; return `${a}[[page:${q.pg.id}${frag || ""}|${String(alias || q.pg.title).replace(/[\]|\n]/g, "")}]]`; });
      if (x.tags.length) x.pg.tags = [...new Set(x.tags)]; // front-matter tags (tags: [a, b] / a YAML list / tag:) are doc tags (docs-org.js page.tags; FULL-AFFINE N2, test/g-notes.smoke.js GN-06)
      x.pg.body = t.trim();
    }
    try { PagesStore.flush(); } catch (e) { /* pages saved later */ }
    return { pages: made, projects: [] };
  }
  W._r = { docxToMd, importDocx, odtToMd, importOdt, obsidian };
})();
