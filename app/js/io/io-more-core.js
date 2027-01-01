/* Bear / OneNote import, whole-space Markdown export, CSV as a collection and the web clipper: the part loaded on first use
 * (prefix iop; js/io/export-zip.js loads it; CONTRACT.md "Space export, clipper and wallpaper"). Clean-room, from the audit rows'
 * behaviour only. Sets IOP: {act, isBearZip, importFile, bear, onenote, mht, exportSpace, buildSpaceZip, csvOpen,
 * csvGuess, csvCreate, bookmarklet, clipDialog, clipMd, clipSave, test}. Tests: test/io-more.smoke.js (IOP-xx). */
"use strict";
const IOP = (() => {
  if (!globalThis.document || !IOPS) return null;
  const IT = LXP("iop.");
  const W = { act: {}, test: {} };
  const utf8 = b => new TextDecoder("utf-8").decode(b).replace(/^\uFEFF/, "");
  const IMG = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
  const ext = n => ((/\.([a-z0-9]+)$/i.exec(n) || [])[1] || "").toLowerCase();
  const base = n => String(n).split("/").pop();
  const norm = Zip.normPath, dec = Zip.decodePath; // js/io/zip.js
  const hash = s => { let h = 5381; s = String(s); for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const dataUrl = (bytes, mime) => (DXI._h ? DXI._h.dataUrlOf(bytes, mime) : Promise.resolve("data:" + mime + ";base64," + DX.b64(bytes)));
  /** After an import: save pages now, toast the counts, open what was made and redraw. */
  const done = r => { try { PagesStore.flush(); } catch (e) { /* saved later */ } toast(LX("afp.imported", "Imported {pages, plural, one {# page} other {# pages}} and {projects, plural, one {# project} other {# projects}}.", { pages: r.pages.length, projects: 0 })); if (r.pages[0]) go("page-" + r.pages[0].id); return r; };
  const fail = e => { console.error(e); toast(LX("afp.importErr", "Those files couldn't be imported.")); };
  const files = el => { const f = [...((el && el.files) || [])]; if (el) el.value = ""; return f; };
  // imported text holds its remote images until clicked (js/security/client-hardening.js RTC.ext: importId)
  const mark = (p, src) => { AFP.update(p.id, { importId: src + ":" + hash(p.title + "|" + p.createdAt + "|" + p.id) }, true); return p; };
  W._h = { utf8, base, norm, dec, dataUrl, mark, readZip: f => readZip(f), bin: s => bin(s) }; // for js/io/notes-import.js

  /* ================================================================ Bear */
  /* Bear exports: a backup (.bear2bk: a ZIP of TextBundles), TextPack (.textpack: one zipped TextBundle), TextBundle /
     .bearnote folders inside a ZIP (text.md or text.markdown, info.json, assets/), or plain Markdown. Tags (#tag,
     #nested/tag, #multi word#) become the page's tags; a note is filed under its first tag (nested tags = nested pages)
     inside a "Bear" page; images in assets/ (and Bear 1's [image:…]) become images in the page. Trashed notes are skipped. */
  const zips = new WeakMap();
  const readZip = async f => { if (!zips.has(f)) zips.set(f, await Zip.read(f)); return zips.get(f); };
  const bundleRe = /^(.*?\.(?:textbundle|bearnote))\//i;
  /** Whether a ZIP file is a Bear backup. */
  const bearZip = async f => { const ents = await readZip(f); return ents.some(e => bundleRe.test(e.name)) || ents.some(e => /(^|\/)info\.json$/.test(e.name) && /net\.shinyfrog\.bear/.test(utf8(e.data).slice(0, 4000))); };
  /* Evernote, Google Keep and Confluence exports: js/io/notes-import.js, loaded when one may be at hand */
  const more = () => lzJS("io/notes-import").then(() => W.notes);
  // the start-up part (js/io/export-zip.js) asks this for every .zip given to Pages → Import: also true for the ZIPs notes-import.js reads
  W.isBearZip = async f => (await bearZip(f)) || (await more()).isZip(await readZip(f));
  const TAG_RE = /(^|[\s(])#([^\s#][^#\n]*?[^\s#\\])#(?=[\s.,;:!?)]|$)|(^|[\s(])#([\p{L}\p{N}_\-/]*[\p{L}\p{N}_\-])(?=[\s.,;:!?)]|$)/gu;
  /** Bear #tags in a note (nested ones as #a/b), skipping code, headings and links. */
  function bearTags(md) {
    const out = []; let fence = false;
    md.split("\n").forEach(l => { if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; } if (fence || /^\s{0,3}#{1,6}\s/.test(l)) return; l.replace(/`[^`]*`/g, "").replace(/\]\((?<!\]\([^)]*?\]\()[^)]*\)|https?:\/\/\S+/g, "").replace(TAG_RE, (m, a, multi, b, one) => { const t = (multi || one || "").trim(); if (t && !/^\d+$/.test(t)) out.push(t); return m; }); });
    return [...new Set(out)];
  }
  /** One note → {title, body, tags, created, trashed} with images resolved by asset(name) → data URL | "". */
  async function bearNote(text, name, asset, info) {
    let md = String(text).replace(/\r\n?/g, "\n"); let title = "";
    const h = /^\s*#\s+(.+)\n?/.exec(md); if (h) { title = h[1].trim(); md = md.slice(h[0].length); } else { const first = md.split("\n").find(l => l.trim()); title = first ? first.trim().slice(0, 120) : ""; }
    title = title || String(name).replace(/\.(md|markdown|txt)$/i, "") || LX("sub.untitled", "Untitled");
    const tags = bearTags(md);
    for (const m of [...md.matchAll(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\(<?([^)\s>]+)>?\)/g)]) { if (/^[a-z]+:/i.test(m[2])) continue; const u = await asset(dec(m[2])); md = md.split(m[0]).join(u ? `![${m[1]}](${u})` : `*${m[1] || base(dec(m[2]))}*`); }
    for (const m of [...md.matchAll(/\[(image|file):([^\]\n]+)\]/g)]) { const u = m[1] === "image" ? await asset(m[2]) : ""; md = md.split(m[0]).join(u ? `![](${u})` : `*${base(m[2])}*`); }
    const bi = (info && (info["net.shinyfrog.bear"] || info)) || {};
    const ts = v => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
    return { title, body: md.replace(/^\n+/, "").trim(), tags, created: ts(bi.creationDate), trashed: !!(bi.trashed === true || bi.trashed === 1) };
  }
  /** Notes → pages under a "Bear" page; first tag path = parent pages. */
  function bearPages(notes, parentId) {
    const made = []; const root = AFP.create({ title: "Bear", parentId: parentId || null, soon: true }); made.push(root);
    const folders = new Map();
    const folder = path => { if (!path) return root.id; if (folders.has(path)) return folders.get(path); const par = folder(path.split("/").slice(0, -1).join("/")); const pg = AFP.create({ title: path.split("/").pop(), parentId: par, soon: true }); made.push(pg); folders.set(path, pg.id); return pg.id; };
    notes.filter(n => !n.trashed).forEach(n => {
      const pg = AFP.create({ title: n.title, body: n.body, parentId: folder((n.tags[0] || "").split("/").filter(Boolean).join("/")), soon: true });
      if (n.created) AFP.update(pg.id, { createdAt: n.created }, true);
      if (n.tags.length) DocsOrg.setTags(pg.id, n.tags.map(t => t.split("/").pop()).concat(n.tags.filter(t => t.includes("/"))));
      made.push(mark(pg, "bear"));
    });
    return { pages: made, projects: [] };
  }
  /** Import a Bear backup (.bear2bk TextBundles) or Markdown files: tags become doc tags and file the pages, pictures come along. → {pages} */
  async function bear(fs, parentId) {
    const notes = [];
    for (const f of fs) {
      if (/\.(md|markdown|txt)$/i.test(f.name)) { notes.push(await bearNote(await TrellisInbound.fileText("import", f), f.name, async () => "", null)); continue; }
      const ents = await readZip(f); const by = new Map(ents.map(e => [norm(e.name).toLowerCase(), e]));
      const roots = new Set(); ents.forEach(e => { const m = bundleRe.exec(e.name); if (m) roots.add(m[1] + "/"); else if (/^(text\.(md|markdown|txt))$/i.test(e.name)) roots.add(""); });
      if (!roots.size) ents.filter(e => /\.(md|markdown)$/i.test(e.name)).forEach(e => roots.add({ md: e }));
      for (const r of roots) {
        if (typeof r === "object") { const dir = r.md.name.split("/").slice(0, -1).join("/"); notes.push(await bearNote(utf8(r.md.data), base(r.md.name), n => img(by, ents, (dir ? dir + "/" : "") + n), null)); continue; }
        const t = ents.find(e => e.name.toLowerCase() === (r + "text.md").toLowerCase() || e.name.toLowerCase() === (r + "text.markdown").toLowerCase() || e.name.toLowerCase() === (r + "text.txt").toLowerCase()); if (!t) continue;
        let info = null; const ie = by.get(norm(r + "info.json").toLowerCase()); if (ie) { try { info = SafeJSON.or(utf8(ie.data), null, { maxBytes: 4194304, maxDepth: 32 }); } catch (e) { info = null; } }
        notes.push(await bearNote(utf8(t.data), base(r.replace(/\/$/, "")).replace(/\.(textbundle|bearnote)$/i, ""), n => img(by, ents, r + n, r), info));
      }
    }
    W.test.lastBear = notes;
    return bearPages(notes, parentId);
  }
  /** A picture of an imported note (a ZIP entry by path, relative to its note) as a data: URL, or null. */
  async function img(by, ents, path, root) {
    let e = by.get(norm(path).toLowerCase());
    if (!e) { const b = base(path).toLowerCase(); e = ents.find(x => (!root || x.name.startsWith(root)) && base(x.name).toLowerCase() === b); }
    const mime = e && IMG[ext(e.name)]; return mime ? dataUrl(e.data, mime) : "";
  }
  W.bear = bear; W.bearTags = bearTags;

  /* ================================================================ OneNote */
  /* OneNote for Windows exports a page or section as a Single File Web Page (.mht: MIME multipart/related, HTML plus its
     images) or as Word (.docx). .mht is unpacked here (base64 / quoted-printable, charset, images by Content-Location or
     cid:) and imported like an HTML file (sanitised, js/notes/docs-io.js); .docx and .html go to the existing readers. */
  const latin1 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };
  const bin = s => { const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i) & 255; return o; };
  const qp = s => bin(s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))));
  /** MIME part headers (folded lines joined) as {lower-case name: value}. */
  function headers(block) { const h = {}; block.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach(l => { const i = l.indexOf(":"); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }); return h; }
  /** .mht bytes → {html, title?} with the images as data: URLs. */
  async function mht(bytes) {
    const raw = latin1(bytes); const cut = raw.search(/\r?\n\r?\n/); const top = headers(raw.slice(0, cut));
    const bm = /boundary="?([^";]+)"?/i.exec(top["content-type"] || "");
    const body = p => { const k = p.search(/\r?\n\r?\n/); return { h: headers(p.slice(0, k)), b: p.slice(k).replace(/^\r?\n\r?\n/, "") }; };
    const decode = x => { const enc = String(x.h["content-transfer-encoding"] || "").toLowerCase(); return enc === "base64" ? bin(atob(x.b.replace(/[^A-Za-z0-9+/=]/g, ""))) : enc === "quoted-printable" ? qp(x.b) : bin(x.b); };
    const text = (x, u8) => { const cs = (/charset="?([^";]+)"?/i.exec(x.h["content-type"] || "") || [])[1] || "utf-8"; try { return new TextDecoder(cs).decode(u8); } catch (e) { return utf8(u8); } };
    if (!bm) { const x = body(raw); return { html: text(x, decode(x)) }; }
    const parts = raw.split("--" + bm[1]).slice(1).filter(p => !/^--/.test(p)).map(p => body(p.replace(/^\r?\n/, "")));
    const page = parts.find(x => /text\/html/i.test(x.h["content-type"] || "")); if (!page) throw new Error("no HTML");
    let html = text(page, decode(page));
    for (const x of parts) {
      const ct = String(x.h["content-type"] || "").split(";")[0].trim().toLowerCase(); if (!/^image\/(png|jpe?g|gif|webp)$/.test(ct)) continue;
      const u = await dataUrl(decode(x), ct.replace("jpg", "jpeg"));
      const keys = [x.h["content-location"], x.h["content-id"] && "cid:" + x.h["content-id"].replace(/[<>]/g, "")].filter(Boolean);
      keys.forEach(k => { [k, base(k)].forEach(v => { const esc2 = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); html = html.replace(new RegExp(`(src=["']?)(?:[^"'\\s>]*/)?${esc2}(?=["'\\s>])`, "g"), "$1" + u); }); });
    }
    return { html };
  }
  /** Import OneNote pages saved as a Single File Web Page (.mht): quoted-printable HTML and embedded pictures, sanitised; remote images held until clicked. → {pages} */
  async function onenote(fs, parentId) {
    const pages = [];
    for (const f of fs) {
      if (/\.docx$/i.test(f.name)) pages.push(await DXI.importDocx(f, parentId));
      else if (/\.html?$/i.test(f.name)) pages.push(DXI.htmlToPage(await TrellisInbound.fileText("import", f), f.name, parentId));
      else { const r = await mht(new Uint8Array(await f.arrayBuffer())); pages.push(DXI.htmlToPage(r.html, f.name.replace(/\.mht(ml)?$/i, ""), parentId)); }
    }
    pages.forEach(p => mark(p, "onenote"));
    return { pages, projects: [] };
  }
  W.onenote = onenote; W.mht = mht;
  W.importFile = async (f, parentId) => (/\.canvas$/i.test(f.name) ? lzSrc("lib/edgeless-model.js").then(() => lzJS("io/json-canvas")).then(() => AFP.jsonCanvas.importFile(f, parentId)) : /\.(mht|mhtml)$/i.test(f.name) ? onenote([f], parentId) : /\.enex$/i.test(f.name) || (/\.zip$/i.test(f.name) && !(await bearZip(f))) ? (await more()).importFiles([f], parentId) : bear([f], parentId));
  W.act["iop-notes"] = el => { const fs = files(el); if (fs.length) return more().then(m => m.importFiles(fs, null)).then(done, fail); };
  W.act["iop-bear"] = el => { const fs = files(el); if (fs.length) return bear(fs, null).then(done, fail); };
  W.act["iop-onenote"] = el => { const fs = files(el); if (fs.length) return onenote(fs, null).then(done, fail); };

  /* ================================================================ whole-space Markdown export */
  /* Every object of the open workspace as one Markdown file in a folder per type (Pages/, Tasks/, Projects/, Notes/, a
     custom type's name …): YAML front matter (id, type, dates, tags, status, dates and every property value as text),
     links between objects ([[page:…]] mentions, the task's project, a page's parent, a collection's members) rewritten as
     relative paths, data: images and attached files written to files/ and linked relatively. */
  const yq = v => JSON.stringify(String(v)); // a YAML double-quoted scalar
  const fname = s => String(s || "Untitled").replace(/[\\/:*?"<>|#\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80).replace(/^\.+$/, "_") || "Untitled";
  /** The whole space as Markdown in a ZIP: pages in their folders with front matter, tasks per project, attachments as files. → Uint8Array */
  async function buildSpaceZip() {
    const z = await lzJS("io/export-zip-core").then(() => W9D._z);
    const seen = new Set(); const rows = [];
    const add = (id, coll, rec) => { if (rec && !rec.deletedAt && !seen.has(id)) { seen.add(id); rows.push({ id, coll, rec }); } };
    OM.objects().forEach(r => add(r.id, r.coll, r.rec));
    AFP.pages().forEach(p => add(p.id, "pages", p));
    Object.values(S.projects).forEach(p => add(p.id, "projects", p));
    Object.values(S.tasks).forEach(t => add(t.id, "tasks", t));
    const typeName = r => { const t = OM.type(OM.typeIdOf(r.rec, r.coll)); return fname((t && (t.plural || t.name)) || r.coll); };
    const path = {}; const used = new Set();
    rows.forEach(r => { const dir = typeName(r); let n = fname(r.coll === "projects" ? r.rec.name : r.rec.title); let p = dir + "/" + n; if (used.has(p.toLowerCase())) p += " " + r.id.slice(-5); used.add(p.toLowerCase()); path[r.id] = p + ".md"; });
    const rel = (from, to) => { const a = from.split("/").slice(0, -1), b = to.split("/"); let i = 0; while (i < a.length && a[i] === b[i]) i++; return "../".repeat(a.length - i) + b.slice(i).map(encodeURIComponent).join("/"); };
    const out = []; const missing = [];
    const titleOf = id => { const r = rows.find(x => x.id === id); return r ? (r.coll === "projects" ? r.rec.name : r.rec.title) || "" : ""; };
    const link = (from, id, label) => (path[id] ? `[${String(label || titleOf(id)).replace(/[[\]]/g, "")}](${rel(from, path[id])})` : label || "");
    let nImg = 0;
    for (const r of rows) {
      const me = path[r.id]; const rec = r.rec; const fm = [["id", rec.id], ["type", typeName(r)], ["title", r.coll === "projects" ? rec.name : rec.title]];
      if (rec.createdAt) fm.push(["created", new Date(rec.createdAt).toISOString()]); if (rec.updatedAt) fm.push(["updated", new Date(rec.updatedAt).toISOString()]);
      ["status", "due", "start", "context", "assignee", "priority"].forEach(k => { if (rec[k] != null && rec[k] !== "" && r.coll !== "pages") fm.push([k, rec[k]]); });
      if (rec.done || rec.completedAt) fm.push(["done", rec.completedAt ? new Date(rec.completedAt).toISOString() : true]);
      if (rec.projectId && path[rec.projectId]) fm.push(["project", rel(me, path[rec.projectId])]);
      if (rec.parentId && path[rec.parentId]) fm.push(["parent", rel(me, path[rec.parentId])]);
      const tags = r.coll === "pages" ? DocsOrg.tagsOf(rec) : rec.tags || [];
      const props = [];
      OM.propsOf(rec, r.coll).forEach(id => { const f = OM.prop(id); const v = OM.val(r, "cf:" + id).value; if (!f || v == null || v === "" || (Array.isArray(v) && !v.length)) return; const d = PROP_TYPES[f.type]; let s = ""; try { s = d && d.text ? d.text(v, f) : String(v); } catch (e) { s = String(v); } if (f.type === "object" && Array.isArray(v)) s = v.map(x => (path[x] ? rel(me, path[x]) : titleOf(x))).join(", "); if (s !== "") props.push([f.name, s]); });
      let y = "---\n" + fm.map(([k, v]) => `${k}: ${typeof v === "boolean" || typeof v === "number" ? v : yq(v)}`).join("\n") + "\n";
      if (tags && tags.length) y += "tags:\n" + tags.map(t => "  - " + yq(t)).join("\n") + "\n";
      if (props.length) y += "properties:\n" + props.map(([k, v]) => `  ${yq(k)}: ${yq(v)}`).join("\n") + "\n";
      y += "---\n\n";
      let body = r.coll === "pages" && !rec.otype ? AFP.pageMd(rec, q => (path[q.id] ? "@@iop/" + q.id : "")) : `# ${(r.coll === "projects" ? rec.name : rec.title) || ""}\n\n${rec.notes || rec.body || ""}\n`;
      body = body.replace(/\[(?<!\[[^\]]*?\[)([^\]]*)\]\(@@iop\/([^)\]]+)\)/g, (m, t, id) => link(me, id, t)).replace(/\[\[page:([^\]|]+)(?:\|([^\]]*))?\]\]/g, (m, id, l) => link(me, id, l) || l || "");
      const fdir = "files/" + fname(r.id);
      body = body.replace(/!\[(?<!!\[[^\]\n]*?!\[)([^\]\n]*)\]\((data:image\/(png|jpe?g|gif|webp);base64,[^)\s]+)\)/g, (m, alt, u, e2) => { const b = z.dataUrlBytes(u); if (!b) return m; const p = `${fdir}/image-${++nImg}.${e2.replace("jpeg", "jpg")}`; out.push({ name: p, data: b }); return `![${alt}](${rel(me, p)})`; });
      if (rec.otype === "collection" || rec.otype === "set") { const ids = rec.otype === "collection" ? DocsOrg.memberIds(rec) : OM.setRows(rec).map(x => x.id); body += "\n" + ids.map(id => "- " + (link(me, id) || titleOf(id))).filter(x => x !== "- ").join("\n") + "\n"; }
      if (r.coll === "projects") { const ts = rows.filter(x => x.coll === "tasks" && x.rec.projectId === rec.id); if (ts.length) body += "\n" + ts.map(x => `- [${x.rec.done || x.rec.completedAt ? "x" : " "}] ${link(me, x.id)}`).join("\n") + "\n"; }
      const atts = (rec.attachments || []).filter(a => a && a.id && a.kind !== "link"); const lines = [];
      for (const a of atts) {
        const b = await z.attBytes(a).catch(() => null); const p = `${fdir}/${fname(a.id).slice(0, 24)}-${fname(a.name || "file")}`;
        if (!b) { missing.push({ owner: rec.id, id: a.id, name: a.name || "" }); lines.push(`- ${a.name || a.id}`); continue; }
        out.push({ name: p, data: b }); lines.push(`- [${String(a.name || "file").replace(/[[\]]/g, "")}](${rel(me, p)})`);
        body = body.split(`(attachment:${a.id})`).join(`(${rel(me, p)})`);
      }
      (rec.attachments || []).filter(a => a && a.kind === "link" && a.url).forEach(a => lines.push(`- [${String(a.name || a.url).replace(/[[\]]/g, "")}](${a.url})`));
      if (lines.length) body += "\n## " + LX("plx.f.attachments", "Attachments") + "\n\n" + lines.join("\n") + "\n";
      out.push({ name: me, data: y + body });
    }
    W.test.lastPaths = path;
    return { bytes: Zip.write(out), count: rows.length, files: out.length - rows.length, missing };
  }
  W.buildSpaceZip = buildSpaceZip;
  W.act["iop-exp"] = async () => {
    try { const r = await buildSpaceZip(); let ws = ""; try { ws = OrgWs.multi() ? "-" + fname((OrgWs.list().find(w => w.id === OrgWs.active()) || {}).name || "") : ""; } catch (e) { /* one workspace */ } DX.deliver(`trellis-space${ws}-${today()}.zip`.replace(/\s+/g, "-"), r.bytes, "application/zip"); return r; }
    catch (e) { console.error(e); toast(String((e && e.message) || e).slice(0, 200)); }
  };

  /* ================================================================ CSV → collection */
  /* Each row becomes an object of the chosen type in a new collection with a grid view; each column (except the title
     column) a new library property whose type is guessed from its values (number, date, checkbox, URL, e-mail, select,
     multi-select, text) and can be changed. Options: header row, delimiter, transpose. Parsing: Importers (RFC 4180). */
  const CK = { checkbox: /^(true|false|yes|no|y|n|x|0|1|✓|✔|checked|unchecked|on|off)$/i, number: /^[-+]?(\d{1,3}([ ,.']\d{3})*|\d+)([.,]\d+)?%?$/, date: /^(\d{4}-\d{1,2}-\d{1,2}([ T]\d{1,2}:\d{2}(:\d{2})?)?|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})$/, url: /^(https?:\/\/|www\.)\S+$/i, email: /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/ };
  /** A property type for a CSV column from its values: checkbox, date, number, url, email, multi-select, select or text. */
  function csvGuess(vals) {
    const v = vals.map(x => String(x == null ? "" : x).trim()).filter(Boolean); if (!v.length) return "text";
    for (const k of ["checkbox", "date", "number", "url", "email"]) if (v.every(x => CK[k].test(x)) && (k !== "checkbox" || new Set(v.map(x => x.toLowerCase())).size <= 2)) return k === "email" && !PROP_TYPES.email ? "text" : k;
    const parts = v.flatMap(x => x.split(/(?:(?<!\s)\s+)?[,;]\s*/).filter(Boolean)); const dist = new Set(parts.map(x => x.toLowerCase()));
    if (v.some(x => /[,;]/.test(x)) && dist.size <= Math.max(3, parts.length / 3) && dist.size <= 40) return "multi";
    const d1 = new Set(v.map(x => x.toLowerCase())); if (v.length >= 3 && d1.size <= Math.min(20, Math.ceil(v.length / 2))) return "select";
    return "text";
  }
  W.csvGuess = csvGuess;
  const C = W.csv = { st: null };
  /** The CSV being imported as {head, data} with the options applied (delimiter, header row, transpose; at most 5,000 rows). */
  function csvTable() {
    const s = C.st; let rows = Importers.parseCSV(s.text, s.delim || undefined).filter(r => r.some(c => String(c).trim()));
    if (s.tr) { const n = Math.max(0, ...rows.map(r => r.length)); rows = Array.from({ length: n }, (_, i) => rows.map(r => r[i] == null ? "" : r[i])); }
    const w = Math.max(0, ...rows.map(r => r.length)); const head = s.hdr && rows.length ? rows[0].map((h, i) => String(h).trim() || I7s("Column") + " " + (i + 1)) : Array.from({ length: w }, (_, i) => I7s("Column") + " " + (i + 1));
    return { head: Array.from({ length: w }, (_, i) => head[i] || I7s("Column") + " " + (i + 1)), data: (s.hdr ? rows.slice(1) : rows).slice(0, 5000) };
  }
  /** The CSV's columns with their guessed (or chosen) property types; reset guesses again. */
  function csvCols(reset) {
    const t = csvTable(); const s = C.st;
    if (reset || !s.cols || s.cols.length !== t.head.length) { s.cols = t.head.map((h, i) => ({ name: h.slice(0, 120), ptype: csvGuess(t.data.slice(0, 500).map(r => r[i])), on: true })); s.title = Math.max(0, s.cols.findIndex(c => c.ptype === "text")); }
    return t;
  }
  const PT = ["text", "number", "date", "checkbox", "url", "email", "select", "multi"].filter(k => PROP_TYPES[k]);
  const ptName = k => (PROP_TYPES[k] && PROP_TYPES[k].label ? PROP_TYPES[k].label() : k);
  const pageTypes = () => OM.types({ noPlane: true }).filter(t => t.id !== "project" && t.layout !== "set" && t.layout !== "collection" && t.id !== "file");
  /** The CSV import dialog: options, a type per column and a preview of the first rows. */
  function csvHTML() {
    const s = C.st; const t = csvCols(false); const sel = (v, opts, act, lab) => `<select class="ctl" data-act-change="${act}" aria-label="${esc(lab)}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(v) === String(k) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    const sw = (on, act, lab) => `<label class="switch"><input type="checkbox" data-act-change="${act}" ${on ? "checked" : ""}><span>${esc(lab)}</span></label>`;
    const cell = (r, i) => esc(String(r[i] == null ? "" : r[i]).slice(0, 60));
    return `<h2>${esc(I7s("Import CSV"))}</h2><p class="sub">${esc(s.name)} · ${esc(I7p(t.data.length, "row", "rows"))}</p>
      <div class="iop-g"><label class="lbl">${esc(IT("delim", "Delimiter"))}${sel(s.delim, [["", LX("gx.auto", "Auto")], [",", ","], [";", ";"], ["\t", "Tab"], ["|", "|"]], "iop-csv-delim", IT("delim", "Delimiter"))}</label>
      <label class="lbl">${esc(LX("plx.type", "Type"))}${sel(s.type, pageTypes().map(x => [x.id, x.name]), "iop-csv-type", LX("plx.type", "Type"))}</label>
      <label class="lbl">${esc(LX("dx.org.coll", "Collection"))}<input class="ctl" value="${esc(s.coll)}" data-act-change="iop-csv-coll" aria-label="${esc(LX("dx.org.coll", "Collection"))}"></label></div>
      <div class="hstack iop-w">${sw(s.hdr, "iop-csv-hdr", IT("hdr", "Header row"))}${sw(s.tr, "iop-csv-tr", IT("tr", "Transpose (rows ↔ columns)"))}</div>
      <div class="io-scroll"><table class="io-table"><thead><tr><th>${esc(I7s("Column"))}</th><th>${esc(LX("sort.title", "Title"))}</th><th>${esc(LX("afd.rollTarget", "Property"))}</th><th>${esc(LX("plx.type", "Type"))}</th><th>${esc(I7s("Example"))}</th></tr></thead><tbody>
      ${s.cols.map((c, i) => `<tr><td><label><input type="checkbox" data-act-change="iop-csv-on" data-i="${i}" ${c.on || i === s.title ? "checked" : ""} ${i === s.title ? "disabled" : ""} aria-label="${esc(t.head[i])}"> ${esc(t.head[i])}</label></td><td><input type="radio" name="iop-title" data-act-change="iop-csv-title" data-i="${i}" ${i === s.title ? "checked" : ""} aria-label="${esc(LX("sort.title", "Title"))}: ${esc(t.head[i])}"></td>
        <td>${i === s.title ? "" : `<input class="ctl sm" value="${esc(c.name)}" data-act-change="iop-csv-name" data-i="${i}" aria-label="${esc(LX("afd.rollTarget", "Property"))}">`}</td><td>${i === s.title ? "" : sel(c.ptype, PT.map(k => [k, ptName(k)]), "iop-csv-pt", ptName(c.ptype)).replace("<select", `<select data-i="${i}"`)}</td><td class="muted">${cell(t.data[0] || [], i)}</td></tr>`).join("")}</tbody></table></div>
      <div class="io-scroll"><table class="io-table iop-prev"><thead><tr>${t.head.map((h, i) => (i === s.title || s.cols[i].on ? `<th>${esc(i === s.title ? h : s.cols[i].name)}</th>` : "")).join("")}</tr></thead><tbody>${t.data.slice(0, 5).map(r => `<tr>${t.head.map((h, i) => (i === s.title || s.cols[i].on ? `<td>${cell(r, i)}</td>` : "")).join("")}</tr>`).join("")}</tbody></table></div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="iop-csv-go" ${t.data.length ? "" : "disabled"}>${esc(IT("csvGo", "Create {count, plural, one {# object} other {# objects}}", { count: t.data.length }))}</button></div>`;
  }
  const reCsv = () => { const b = document.querySelector("#modalWrap .iop-csvm"); if (b) b.innerHTML = csvHTML(); };
  /** Start importing a CSV file as a collection (or a page with a table): read it and show the dialog. */
  function csvOpen(text, name) {
    C.st = { text: String(text).replace(/^\uFEFF/, ""), name: name || "CSV", delim: "", hdr: true, tr: false, type: "page", coll: String(name || "CSV").replace(/\.(csv|tsv|txt)$/i, ""), cols: null };
    if (/\.tsv$/i.test(name || "")) C.st.delim = "\t";
    csvCols(true); openModal(`<div class="iop-csvm">${csvHTML()}</div>`);
  }
  W.csvOpen = csvOpen;
  const ix = el => +el.dataset.i;
  Object.assign(ACT, {
    "iop-csv-delim": el => { C.st.delim = el.value; csvCols(true); reCsv(); }, "iop-csv-hdr": el => { C.st.hdr = el.checked; csvCols(true); reCsv(); }, "iop-csv-tr": el => { C.st.tr = el.checked; csvCols(true); reCsv(); },
    "iop-csv-type": el => { C.st.type = el.value; }, "iop-csv-coll": el => { C.st.coll = el.value; }, "iop-csv-on": el => { C.st.cols[ix(el)].on = el.checked; reCsv(); },
    "iop-csv-title": el => { C.st.title = ix(el); reCsv(); }, "iop-csv-name": el => { C.st.cols[ix(el)].name = el.value.trim().slice(0, 120) || C.st.cols[ix(el)].name; reCsv(); }, "iop-csv-pt": el => { C.st.cols[ix(el)].ptype = el.value; reCsv(); },
    "iop-csv-go": () => { const r = csvCreate(); closeModal(); if (r) { toast(IT("csvDone", "Created {count, plural, one {# object} other {# objects}}", { count: r.objects.length })); go("coll-" + r.coll); } },
  });
  /** Values in one column → ISO dates (the date order is detected over the column, Importers.detectDateFormat). */
  function isoDates(vals) {
    const fmt = Importers.detectDateFormat ? Importers.detectDateFormat(vals.filter(v => /^\d{1,2}[/.-]/.test(v)), C.st.delim || ",") : "DMY";
    return v => { const s = String(v || "").trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(s); const p2 = n => String(n).padStart(2, "0");
      if (m) return `${m[1]}-${p2(m[2])}-${p2(m[3])}` + (m[4] ? `T${p2(m[4])}:${m[5]}` : "");
      m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s); if (!m) return null; const y = m[3].length === 2 ? "20" + m[3] : m[3]; const [d, mo] = fmt === "MDY" ? [m[2], m[1]] : [m[1], m[2]];
      return +mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31 ? `${y}-${p2(mo)}-${p2(d)}` : null; };
  }
  /** Values in one column → numbers, with a decimal comma when the column uses one (1,5 · 3,25); thousands separators dropped. */
  function nums(vals) {
    const comma = vals.some(v => /^[-+]?\d+,\d+%?$/.test(v) && !/^[-+]?\d{1,3},\d{3}$/.test(v)) || (vals.some(v => /,\d{1,2}%?$/.test(v)) && !vals.some(v => /\.\d{1,2}%?$/.test(v)));
    return v => { const c = String(v).replace(/[\s'% ]/g, ""); const n = parseFloat(comma ? c.replace(/\./g, "").replace(",", ".") : c.replace(/,/g, "")); return Number.isFinite(n) ? n : null; };
  }
  /** Create the collection (an object type with a property per column and an item per row) or the table page from the CSV. */
  function csvCreate() {
    const s = C.st; const t = csvCols(false); if (!t.data.length) return null;
    const cols = s.cols.map((c, i) => Object.assign({ i }, c)).filter(c => c.i !== s.title && c.on);
    const props = cols.map(c => {
      const vals = t.data.map(r => String(r[c.i] == null ? "" : r[c.i]).trim()).filter(Boolean); let options;
      if (c.ptype === "select" || c.ptype === "multi") { const names = []; const seen = new Set(); vals.flatMap(v => (c.ptype === "multi" ? v.split(/(?:(?<!\s)\s+)?[,;]\s*/) : [v])).forEach(n => { const k = n.toLowerCase(); if (n && !seen.has(k) && names.length < 200) { seen.add(k); names.push(n.slice(0, 80)); } }); options = names.map((n, k) => ({ id: "o" + hash(n + k) + k, name: n, color: ["#4a78c2", "#3d8a5f", "#d9822b", "#8b5fbf", "#c8463d", "#2b8a8a", "#d0629b", "#5b6b7a"][k % 8] })); }
      const f = OM.createProp({ name: c.name, ptype: c.ptype, options }); return { c, f: OM.prop(f.id) || f, toDate: c.ptype === "date" ? isoDates(vals) : c.ptype === "number" ? nums(vals) : null };
    });
    const objects = [];
    const run = () => t.data.forEach((r, n) => {
      const ttl = String(r[s.title] == null ? "" : r[s.title]).trim() || LX("sub.untitled", "Untitled") + " " + (n + 1);
      const rw = OM.createObject(s.type, { title: ttl.slice(0, 300) }); objects.push(rw.id);
      const cf = Object.assign({}, (rw.rec && rw.rec.cf) || {});
      props.forEach(({ c, f, toDate }) => { const raw = String(r[c.i] == null ? "" : r[c.i]).trim(); if (!raw) return; let v; try { v = toDate ? toDate(raw) : c.ptype === "email" ? raw : PROP_TYPES[c.ptype].parse(raw, f); } catch (e) { v = null; } if (v == null || v === "" || (Array.isArray(v) && !v.length)) { if (c.ptype !== "checkbox") v = null; } if (v != null && v !== false) cf[f.id] = v; });
      const patch = { cf, lprops: props.map(x => x.f.id) };
      if (rw.coll === "tasks") updateTask(rw.id, patch); else AFP.update(rw.id, patch, true);
    });
    if (Store.batch) Store.batch(run); else run();
    const coll = OM.createObject("collection", { title: s.coll || s.name });
    AFP.update(coll.id, { members: objects.slice(), views: [{ id: "v" + hash(coll.id), kind: "grid", title: LX("om.v.grid", "Grid"), cols: ["title"].concat(props.map(x => "cf:" + x.f.id)) }] });
    try { PagesStore.flush(); } catch (e) { /* later */ }
    S.ui.dxoObjView = "views"; // the new collection opens on its grid of imported columns (FULL-ANYTYPE bug 3), not the plain list
    W.test.lastCsv = { coll: coll.id, objects, props: props.map(x => x.f.id) };
    return { coll: coll.id, objects, props };
  }
  W.csvCreate = csvCreate;
  W.act["iop-csv"] = async el => { const [f] = files(el); if (!f) return; let t; try { t = await TrellisInbound.fileText("import", f); } catch (e) { toast(e.message); return; } await Lazy.use("importers"); csvOpen(t, f.name); }; // Importers.parseCSV (Lazy group "importers")

  /* ================================================================ web clipper */
  /* The bookmarklet (Settings → Data) runs on the page being read: the selection, else the main element (<article>,
     <main>, role=main, else the block with the most paragraph text) as HTML, with the title and address. It opens this
     app with ?clip=1 and a random nonce in the fragment (#clip=…), and posts the clip with that nonce to the window it opened
     once that window asks; the app takes only the first message carrying its nonce and the dialog names the sender's origin
     (js/io/export-zip.js; security review v80: another site opening ?clip=1 can't post or swap the content). Here the HTML
     is sanitised (DOMPurify, else the app's sanitiser), links and images made absolute against the page address, turned
     into Markdown by the editor's converter, and saved as an object of the chosen type, optionally in a collection, with
     the Source property and an importId, so its remote images stay held until clicked (RTC hold). Nothing is fetched. */
  W.bookmarklet = () => { const u = String(location.href).split(/[?#]/)[0]; return `javascript:(function(){var u=${JSON.stringify(u).replace(/%/g, "%25")};var d=document,s=getSelection(),h='',x=0,e;if(s&&s.rangeCount&&!s.isCollapsed){e=d.createElement('div');for(var i=0;i<s.rangeCount;i++)e.appendChild(s.getRangeAt(i).cloneContents());h=e.innerHTML;x=1}else{e=d.querySelector('article,main,[role=main]');if(!e){var b=0;[].forEach.call(d.querySelectorAll('div,section,td'),function(n){var c=0;[].forEach.call(n.children,function(p){if(p.tagName=='P')c+=p.textContent.length});if(c>b){b=c;e=n}})}h=(e||d.body).innerHTML}var n=[].map.call(crypto.getRandomValues(new Uint32Array(4)),function(v){return v.toString(36)}).join('')+'trellis',p={trellisClip:{title:d.title,url:location.href,html:h.slice(0,3e6),sel:x,n:n}},o=/^https?:/.test(u)?u.split('/').slice(0,3).join('/'):'*',w=window.open(u+'?clip=1&ct='+encodeURIComponent(d.title.slice(0,200))+'&cu='+encodeURIComponent(location.href.slice(0,1500))+'#clip='+n,'_blank');addEventListener('message',function f(m){if(m.source===w&&m.data==='trellis-clip-ready'){w.postMessage(p,o);removeEventListener('message',f)}})})();`; };
  W.act["iop-bm"] = () => toast(L("iop.clipS"));
  const httpUrl = u => /^https?:\/\//i.test(String(u || "")) ? String(u) : "";
  /** Clip HTML → Markdown (sanitised; relative links and images resolved against the page address). */
  function clipMd(html, pageUrl) {
    const clean = window.DOMPurify ? DOMPurify.sanitize(String(html || ""), { FORBID_TAGS: ["style", "script", "form", "input", "button", "select", "textarea", "iframe", "object", "embed", "svg", "math", "nav", "footer", "aside", "noscript"], FORBID_ATTR: ["style", "class", "id", "srcset"] }) : TrellisSanitize.html(String(html || ""));
    const box = document.implementation.createHTMLDocument("").createElement("div"); box.innerHTML = clean; // an inert document: no image is fetched while it is read
    const abs = v => { try { const x = new URL(v, httpUrl(pageUrl) || undefined); return /^https?:$/.test(x.protocol) ? x.href : ""; } catch (e) { return ""; } };
    box.querySelectorAll("img").forEach(i => { const s = i.getAttribute("src") || ""; const a = /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(s) ? s : abs(s); if (a) { i.dataset.src = a; i.dataset.alt = i.getAttribute("alt") || ""; i.removeAttribute("src"); } else i.remove(); });
    box.querySelectorAll("a[href]").forEach(a => { const h = abs(a.getAttribute("href")); if (h) a.setAttribute("href", h); else a.removeAttribute("href"); });
    return AFE.htmlToMd(box).replace(/\n{3,}/g, "\n\n").trim().slice(0, 500000);
  }
  W.clipMd = clipMd;
  /** The web clipper dialog: URL, title, selection or page text and where it goes. */
  function clipDialog() {
    const c = IOPS.clip; if (!c) return;
    const md = c.html ? clipMd(c.html, c.url) : ""; W.clipNow = { title: c.title || httpUrl(c.url) || LX("sub.untitled", "Untitled"), url: httpUrl(c.url), md };
    const colls = DocsOrg.collections();
    const preview = md ? RTC.hold({ importId: "clip" }, () => notesMarkdownHTML(md.slice(0, 20000))) : `<p class="muted">${esc(IT("clipNone", "Only the title and address arrived."))}</p>`;
    openModal(`<h2>${esc(IT("clipB", "Clip to Trellis"))}</h2><form class="stack" data-form="iop-clip" autocomplete="off">
      <label class="lbl">${esc(LX("sort.title", "Title"))}<input class="ctl" name="title" value="${esc(W.clipNow.title)}" required></label>
      ${W.clipNow.url ? `<p class="muted iop-s">${esc(LX("om.bp.sp-source", "Source"))}: ${esc(W.clipNow.url)}</p>` : ""}${c.from ? `<p class="muted iop-s" data-iop-from>${esc(IT("clipFrom", "Sent by the page at {origin}", { origin: c.from === "null" ? "file://" : c.from }))}</p>` : ""}
      <div class="iop-g"><label class="lbl">${esc(LX("plx.type", "Type"))}<select class="ctl" name="type">${pageTypes().filter(t => t.layout !== "task").map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>
      <label class="lbl">${esc(LX("dx.org.coll", "Collection"))}<select class="ctl" name="coll"><option value="">${esc(LX("ux.bgNone", "None"))}</option>${colls.map(x => `<option value="${esc(x.id)}">${esc(x.title || "")}</option>`).join("")}<option value="+">${esc(LX("dx.org.newColl", "New collection"))}</option></select></label></div>
      <div class="md-notes iop-clipv">${preview}</div>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("drawer.save", "Save"))}</button></div></form>`);
    const sel = document.querySelector('#modalWrap select[name="type"]'); const bmT = pageTypes().find(t => t.layout === "bookmark"); if (sel && bmT && !md) sel.value = bmT.id;
  }
  W.clipDialog = clipDialog;
  /** Save the clip → the page row. */
  function clipSave(o) {
    const c = W.clipNow || { title: "", url: "", md: "" }; const title = String(o.title || c.title).trim().slice(0, 300) || LX("sub.untitled", "Untitled");
    const rw = OM.createObject(o.type || "page", { title });
    const body = (c.url ? `${LX("om.bp.sp-source", "Source")}: <${c.url}>\n\n` : "") + c.md;
    AFP.update(rw.id, { body: ((rw.rec && rw.rec.body) ? rw.rec.body + "\n\n" : "") + body, importId: "clip:" + hash(c.url + "|" + Date.now()) });
    const src = OM.prop("sp-source"); if (c.url && src) OM.setVal("pages", rw.id, src.id, c.url);
    let coll = o.coll || ""; if (coll === "+") coll = OM.createObject("collection", { title: LX("dx.org.newColl", "New collection") }).id;
    if (coll) DocsOrg.add(coll, rw.id);
    try { PagesStore.flush(); } catch (e) { /* later */ }
    IOPS.clip = null; W.test.lastClip = { id: rw.id, coll };
    return rw;
  }
  W.clipSave = clipSave;
  ACT["form:iop-clip"] = f => { const rw = clipSave({ title: f.title.value, type: f.type.value, coll: f.coll.value }); closeModal(); go("page-" + rw.id); };

  addStyle(`.iop-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:8px 0}
  .iop-prev td,.iop-prev th{white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis}
  .modal:has(.iop-csvm),.modal:has(.iop-clipv){max-width:min(920px,calc(100vw - 24px))}
  .iop-clipv{max-height:320px;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px 12px;background:var(--surface)}`);
  return W;
})();
