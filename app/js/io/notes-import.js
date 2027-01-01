"use strict";
/* Trellis: import notes from Evernote, Google Keep and a Confluence space (docs/benchmarks/GAPS-INDUSTRY.md row D10).
 *
 * Clean-room: written from the public descriptions of the three export formats and from what such a file holds, not
 * from any tool's code. Not checked against a real export of every version: a file this reader does not know is
 * refused with the usual "couldn't be imported" message and nothing is made.
 * - Evernote: an .enex file (XML). Each <note> has a title, its text as ENML (XHTML with <en-media>, <en-todo> and
 *   <en-crypt>), the times it was made and changed, tags and attachments (<resource>, base64). A note becomes a page
 *   under a page named after the file: pictures inline (matched by the MD5 of their bytes, as ENML names them),
 *   to-do boxes as to-dos, tags as page tags, the source address as a link. Other attachments are named, not kept;
 *   encrypted text is replaced by a notice.
 * - Google Keep: the Keep folder of a Google Takeout archive (.zip), one .json per note, or such .json files. A note
 *   becomes a page under "Google Keep": its text, its list as to-dos, its links, its pictures; labels as page tags;
 *   an archived note is archived (js/notes/page-archive.js), a trashed one is skipped.
 * - Confluence: the HTML export of a space (.zip): index.html and one .html per page. A page's place in the tree
 *   comes from its breadcrumbs, its text from its main content, its pictures from the archive; links between the
 *   pages become page links. Other attachments, comments and page history are not imported.
 * All HTML goes through DXI.htmlToPage (js/notes/docs-io.js: sanitised, then Markdown); imported pages hold their
 * remote images until clicked (importId).
 * What loads it: js/io/io-more-core.js on first use, from Settings → Data ("Evernote, Google Keep, Confluence") and from
 * Pages → Import (.enex, .zip).
 * API: IOP.notes = {md5, when, todoMd, enmlHtml, enexNotes, keepNote, isKeepNote, isZip, importFiles}.
 * Strings: nim.* (lazy). Tests: test/industry-gaps.smoke.js (IG-54), test/industry-gaps.test.js (IGU-47).
 */
(function () {
  const H = IOP._h; // {utf8, base, bin, norm, dec, dataUrl, mark, readZip} of js/io/io-more-core.js
  const T = LXP("nim.");
  const MAX_NOTES = 5000, MAX_RES = 200, MAX_HTML = 4194304;
  const IMG_MIME = /^image\/(png|jpe?g|gif|webp)$/, IMG_EXT = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" };
  const dirOf = p => p.slice(0, p.lastIndexOf("/") + 1);
  const mimeOf = name => IMG_EXT[((/\.([a-z0-9]+)$/i.exec(name) || [])[1] || "").toLowerCase()] || "";

  /** MD5 of bytes as lower-case hex (RFC 1321). Evernote names a note's attachments by it; not used for security. @param {Uint8Array} u8 */
  function md5(u8) {
    const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const n = u8.length, len = ((n + 8) >> 6) * 64 + 64, b = new Uint8Array(len); b.set(u8); b[n] = 0x80;
    const dv = new DataView(b.buffer); dv.setUint32(len - 8, (n * 8) >>> 0, true); dv.setUint32(len - 4, Math.floor(n / 536870912), true);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let o = 0; o < len; o += 64) {
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + dv.getUint32(o + g * 4, true)) | 0; A = D; D = C; C = B; const s = S[(i >> 4) * 4 + (i % 4)]; B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    return [a0, b0, c0, d0].map(x => [0, 8, 16, 24].map(k => ((x >>> k) & 255).toString(16).padStart(2, "0")).join("")).join("");
  }
  /** An Evernote time ("20240102T030405Z") as milliseconds, or 0. */
  const when = s => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(String(s || "").trim()); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : 0; };
  /** Lines that start with a ballot box (☐ or ☑, after an optional list mark) become to-do items. */
  const todoMd = md => String(md || "").replace(/^([ \t]*)(?:[-*+] +)?([☐☑]) */gm, (m, sp, b) => sp + (b === "☑" ? "- [x] " : "- [ ] "));
  /** A web address that may be written into a Markdown link, or "". */
  const webUrl = u => (/^https?:\/\/[^\s<>"]+$/.test(String(u || "")) ? String(u).replace(/[()]/g, c => (c === "(" ? "%28" : "%29")) : "");

  /* ---------------------------------------------------------------- Evernote */
  /** A note's ENML as plain HTML: pictures inline (res: [{hash, url, name, mime}], found by hash, else the next unused
   *  one), a line naming any other attachment, to-do boxes as ☐ / ☑ (todoMd makes them to-dos), encrypted text as a notice. */
  function enmlHtml(enml, res) {
    const used = new Set(), pick = hash => { const r = res.find(x => x.hash === hash && !used.has(x)) || res.find(x => x.hash === hash) || res.find(x => !used.has(x)); if (r) used.add(r); return r; };
    return String(enml || "").replace(/<\?xml(?<!<\?xml[^>]*?<\?xml)[^>]*\?>|<!DOCTYPE(?<!<!DOCTYPE[^>]*?<!DOCTYPE)[^>]*>/gi, "").replace(/<(\/?)en-note\b/gi, "<$1div")
      .replace(/<en-media\b(?<!<en-media\b[^>]*?<en-media\b)([^>]*?)\/?>(\s*<\/en-media>)?/gi, (m, a) => { const r = pick(((/\bhash="([0-9a-f]{32})"/i.exec(a) || [])[1] || "").toLowerCase()); return !r ? "" : r.url ? `<img src="${r.url}" alt="${esc(r.name)}">` : `<p>📎 ${esc(r.name || r.mime)}</p>`; })
      .replace(/<en-todo\b(?<!<en-todo\b[^>]*?<en-todo\b)([^>]*?)\/?>(\s*<\/en-todo>)?/gi, (m, a) => (/checked="true"/i.test(a) ? "☑ " : "☐ "))
      .replace(/<en-crypt\b(?<!<en-crypt\b(?:(?!<\/en-crypt>)[\s\S])*?<en-crypt\b)[\s\S]*?<\/en-crypt>/gi, `<p><em>${esc(T("crypt", "(Encrypted text: decrypt it in Evernote and export again.)"))}</em></p>`);
  }
  /** The notes of an .enex file: [{title, enml, created, tags, source, res: [{mime, name, bytes, hash, url: ""}]}] (url: filled in for a picture on import). Throws when the text is not an Evernote export. */
  function enexNotes(text) {
    const doc = new DOMParser().parseFromString(String(text), "application/xml"), top = doc.documentElement;
    if (!top || top.nodeName !== "en-export" || doc.querySelector("parsererror")) throw new Error("not an Evernote export");
    const kids = (el, n) => (el ? [...el.children].filter(c => c.nodeName === n) : []), txt = (el, n) => { const c = kids(el, n)[0]; return c ? c.textContent.trim() : ""; };
    return kids(top, "note").slice(0, MAX_NOTES).map(n => ({
      title: txt(n, "title").slice(0, 300), enml: txt(n, "content"), created: when(txt(n, "created")), source: txt(kids(n, "note-attributes")[0], "source-url"),
      tags: kids(n, "tag").map(c => c.textContent.trim().slice(0, 80)).filter(Boolean).slice(0, 50),
      res: kids(n, "resource").slice(0, MAX_RES).map(r => { let bytes = new Uint8Array(0); try { bytes = H.bin(atob(txt(r, "data").replace(/[^A-Za-z0-9+/=]/g, ""))); } catch (e) { /* not base64: no bytes */ }
        return { mime: txt(r, "mime").toLowerCase(), name: txt(kids(r, "resource-attributes")[0], "file-name").slice(0, 200), bytes, hash: bytes.length ? md5(bytes) : "", url: "" }; }),
    }));
  }
  /** Import an .enex file: a page named after the file, a page under it for each note. → pages made */
  async function enex(f, parentId) {
    const notes = enexNotes(await TrellisInbound.fileText("import", f));
    const root = AFP.create({ title: f.name.replace(/\.enex$/i, "").trim().slice(0, 200) || "Evernote", parentId: parentId || null, soon: true }), made = [root];
    for (const n of notes) {
      for (const r of n.res) if (IMG_MIME.test(r.mime) && r.bytes.length) r.url = await H.dataUrl(r.bytes, r.mime.replace("jpg", "jpeg"));
      const pg = DXI.htmlToPage(`<title>${esc(n.title)}</title><body>${enmlHtml(n.enml, n.res)}</body>`, n.title, root.id), src = webUrl(n.source);
      AFP.update(pg.id, Object.assign({ body: todoMd(pg.body) + (src ? `\n\n[${src}](${src})` : "") }, n.created ? { createdAt: n.created } : null), true);
      if (n.tags.length) DocsOrg.setTags(pg.id, n.tags);
      made.push(H.mark(pg, "evernote"));
    }
    return made;
  }

  /* ---------------------------------------------------------------- Google Keep */
  const str = (v, n) => (typeof v === "string" ? v : "").slice(0, n), arr = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []); // text and lists of a file, bounded
  /** Whether parsed JSON looks like one Keep note of a Takeout archive. */
  const isKeepNote = j => !!j && typeof j === "object" && !Array.isArray(j) && ("textContent" in j || "listContent" in j) && ("userEditedTimestampUsec" in j || "createdTimestampUsec" in j || "isTrashed" in j);
  /** A Keep note as the page to make: {title, body, tags, created, archived, files} (files: its pictures' paths), or null
   *  for a trashed or empty note. Pure. */
  function keepNote(j) {
    if (!isKeepNote(j) || j.isTrashed) return null;
    const text = str(j.textContent, 200000).replace(/\r\n?/g, "\n").trim();
    const list = arr(j.listContent, 2000).map(i => `- [${i && i.isChecked ? "x" : " "}] ${str(i && i.text, 2000).replace(/(?<!\s)[^\S\n]*\n\s*/g, " ").trim()}`);
    const links = arr(j.annotations, 100).map(a => [webUrl(a && a.url), str(a && a.title, 200).replace(/[[\]\n]/g, " ").trim()]).filter(a => a[0]).map(a => `- [${a[1] || a[0]}](${a[0]})`);
    const files = arr(j.attachments, 50).map(a => str(a && a.filePath, 300)).filter(Boolean);
    const title = str(j.title, 300).trim() || text.split("\n")[0].slice(0, 80) || (list[0] || "").slice(6, 86);
    if (!title && !files.length) return null;
    const us = Number(j.createdTimestampUsec || j.userEditedTimestampUsec);
    return { title: title || "Google Keep", body: [text, list.join("\n"), links.join("\n")].filter(Boolean).join("\n\n"), tags: arr(j.labels, 50).map(l => str(l && l.name, 80).trim()).filter(Boolean),
      created: us > 0 && us < 1e19 ? Math.floor(us / 1000) : 0, archived: j.isArchived === true, files };
  }
  const json = bytes => SafeJSON.or(H.utf8(bytes), null, { maxBytes: MAX_HTML, maxDepth: 32 });
  /** The Keep notes among ZIP entries: [{j, dir}] (the parsed .json files that look like Keep notes). */
  const keepEntries = ents => ents.filter(e => /\.json$/i.test(e.name) && e.data.length <= MAX_HTML).slice(0, MAX_NOTES).map(e => { let j = null; try { j = json(e.data); } catch (x) { j = null; } return { j, dir: dirOf(e.name) }; }).filter(x => isKeepNote(x.j));
  /** Make the pages of Keep notes under a "Google Keep" page; img(path) → a data: URL or "". → pages made */
  async function keepPages(notes, parentId) {
    const root = AFP.create({ title: "Google Keep", parentId: parentId || null, soon: true }), made = [root];
    for (const x of notes) {
      const n = keepNote(x.j); if (!n) continue; const pics = [];
      for (const p of n.files) { const u = await x.img(p); if (u) pics.push(`![](${u})`); }
      const pg = AFP.create({ title: n.title, body: [n.body].concat(pics).filter(Boolean).join("\n\n"), parentId: root.id, soon: true });
      const patch = Object.assign({}, n.created ? { createdAt: n.created } : null, n.archived ? { archivedAt: Date.now(), archivedWith: null } : null);
      if (n.created || n.archived) AFP.update(pg.id, patch, true);
      if (n.tags.length) DocsOrg.setTags(pg.id, n.tags);
      made.push(H.mark(pg, "keep"));
    }
    return made;
  }
  /** A picture among ZIP entries by its path as a data: URL, or "". */
  const zipImg = (by, path) => { const e = by.get(H.norm(H.dec(path)).toLowerCase()), mime = e && mimeOf(e.name); return mime ? H.dataUrl(e.data, mime) : Promise.resolve(""); };

  /* ---------------------------------------------------------------- Confluence (HTML export of a space) */
  /** The folder of a Confluence HTML export among ZIP entries ("" for the top), or null: an index.html beside pages that hold the export's main content. */
  function confDir(ents) {
    for (const ix of ents.filter(e => /(^|\/)index\.html$/i.test(e.name))) {
      const dir = dirOf(ix.name), pages = ents.filter(e => dirOf(e.name) === dir && /\.html$/i.test(e.name) && e !== ix).slice(0, 5);
      if (pages.some(e => /id=["']main-content["']/.test(H.utf8(e.data.subarray(0, 262144))) || /id=["']breadcrumbs["']/.test(H.utf8(e.data.subarray(0, 262144))))) return dir;
    }
    return null;
  }
  /** Import the HTML export of a Confluence space: a page for the space, the pages under it as in their breadcrumbs. → pages made */
  async function confluence(ents, dir, name, parentId) {
    const by = new Map(ents.map(e => [H.norm(e.name).toLowerCase(), e])), P = new DOMParser(), clean = s => String(s || "").replace(/\s+/g, " ").trim();
    const fileOf = href => H.base(H.dec(String(href || "").replace(/\\/g, "").split(/[?#]/)[0])).toLowerCase();
    const recs = []; let space = "";
    for (const e of ents) {
      if (dirOf(e.name) !== dir || !/\.html$/i.test(e.name) || /(^|\/)index\.html$/i.test(e.name) || e.data.length > MAX_HTML || recs.length >= MAX_NOTES) continue;
      const d = P.parseFromString(H.utf8(e.data), "text/html"), main = d.querySelector("#main-content"); if (!main) continue;
      const crumbs = [...d.querySelectorAll("#breadcrumbs a")]; if (!space && crumbs[0]) space = clean(crumbs[0].textContent).slice(0, 200);
      const up = crumbs.map(a => fileOf(a.getAttribute("href"))).filter(x => x && x !== "index.html").pop() || "";
      recs.push({ file: H.base(e.name).toLowerCase(), parent: up, main, title: clean((d.querySelector("#title-text") || d.querySelector("title") || {}).textContent), id: "" });
    }
    if (!recs.length) throw new Error("no Confluence pages");
    const root = AFP.create({ title: space || name.replace(/\.zip$/i, "").slice(0, 200) || "Confluence", parentId: parentId || null, soon: true }), made = [root], byFile = new Map(recs.map(r => [r.file, r]));
    for (const r of recs) { // pictures of the archive inline; the export's small emoticon pictures as their text
      if (space && r.title.startsWith(space + " : ")) r.title = r.title.slice(space.length + 3);
      // a link to another page of the export: the sanitiser drops relative links, so give it an address that says which page (LINK), rewritten below
      for (const a of r.main.querySelectorAll("a[href]")) { const h = a.getAttribute("href"); if (!/^[a-z][a-z0-9+.-]*:/i.test(h) && /\.html?([?#]|$)/i.test(h) && byFile.has(fileOf(h))) a.setAttribute("href", LINK + encodeURIComponent(fileOf(h))); }
      for (const img of r.main.querySelectorAll("img")) {
        if (/\bemoticon\b/.test(img.className)) { img.replaceWith(d0(img.getAttribute("alt"))); continue; }
        const src = img.getAttribute("src") || ""; if (/^[a-z][a-z0-9+.-]*:/i.test(src)) continue;
        const u = await zipImg(by, dir + src.split(/[?#]/)[0]); if (u) img.setAttribute("src", u); else img.remove();
      }
    }
    const make = (r, seen) => { // parents first; a loop in the breadcrumbs ends at the space page
      if (r.id) return r.id; const up = byFile.get(r.parent), pid = up && up !== r && !seen.has(up) ? make(up, seen.add(r)) : root.id;
      const pg = DXI.htmlToPage(`<title>${esc(r.title)}</title><body>${r.main.innerHTML}</body>`, r.title, pid); r.id = pg.id; made.push(H.mark(pg, "confluence")); return r.id;
    };
    recs.forEach(r => make(r, new Set()));
    recs.forEach(r => { const p = AFP.get(r.id); // links between the pages of the export become page links
      const body = p.body.replace(/\[(?<!\[[^\]\n]*?\[)([^\]\n]*)\]\(https:\/\/trellis-import\.invalid\/([^)\s]+)\)/g, (m, label, file) => { const t = byFile.get(H.dec(file)); return t && t.id ? `[[page:${t.id}|${label.replace(/[\]|\\]/g, " ").trim() || t.title}]]` : label; });
      if (body !== p.body) AFP.update(p.id, { body }, true); });
    return made;
  }
  const LINK = "https://trellis-import.invalid/"; // never fetched: .invalid is reserved (RFC 2606)
  /** A text node of the page being built. */
  const d0 = s => document.createTextNode(String(s || ""));

  /** Whether ZIP entries are an export this file reads (a Confluence space or Google Keep notes). */
  const isZip = ents => confDir(ents) !== null || (ents.some(e => /(^|\/)Keep\/[^/]+\.json$/i.test(e.name)) && keepEntries(ents.filter(e => /(^|\/)Keep\/[^/]+\.json$/i.test(e.name)).slice(0, 3)).length > 0);
  /** Import Evernote (.enex), Google Keep (.zip of a Takeout archive, or its .json files) and Confluence (.zip of a
   *  space's HTML export) files. Throws for a file that is none of these. → {pages, projects} */
  async function importFiles(fs, parentId) {
    const pages = [], loose = [];
    for (const f of fs) {
      if (/\.enex$/i.test(f.name)) { pages.push(...await enex(f, parentId)); continue; }
      if (/\.json$/i.test(f.name)) { const j = SafeJSON.or(await TrellisInbound.fileText("import", f), null, { maxBytes: MAX_HTML, maxDepth: 32 }); if (!isKeepNote(j)) throw new Error("not a Keep note"); loose.push({ j, img: () => Promise.resolve("") }); continue; }
      const ents = await H.readZip(f), dir = confDir(ents);
      if (dir !== null) { pages.push(...await confluence(ents, dir, f.name, parentId)); continue; }
      const by = new Map(ents.map(e => [H.norm(e.name).toLowerCase(), e])), notes = keepEntries(ents).map(x => ({ j: x.j, img: p => zipImg(by, x.dir + p) }));
      if (!notes.length) throw new Error("not a known export");
      pages.push(...await keepPages(notes, parentId));
    }
    if (loose.length) pages.push(...await keepPages(loose, parentId));
    return { pages, projects: [] };
  }
  IOP.notes = { md5, when, todoMd, enmlHtml, enexNotes, keepNote, isKeepNote, isZip, importFiles };
})();
