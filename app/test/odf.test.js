/* node test/odf.test.js — lib/docmodel.js + lib/odf.js: OpenDocument text / spreadsheet / presentation writers and the
 * sanitiser the sync server runs before LibreOffice converts a package. IDs ODF-U01…U14.
 * Structure is checked against the ODF 1.3 essentials (test/odf-check.js: strict XML, manifest, styles, namespaces). Where
 * LibreOffice is installed (`soffice` on PATH) ODF-U14 also opens every file in it (converts to text / CSV / PDF). */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const D = require("../lib/docmodel.js");
const O = require("../lib/odf.js");
const { parseXml, readZip, checkOdf, find, findAll, textOf } = require("./odf-check.js");

let n = 0, fails = 0;
const tests = [];
const T = (id, name, fn) => tests.push([id, name, fn]);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const MD = `# Heading one ^ab12cd
Para with **bold**, *it*, <u>under</u>, ~~gone~~, \`code  x\`, [link](https://example.com), [bad](javascript:alert(1)), $x^2$ and a note[^n].

- a
  - b
    1. c
- [x] done
- [ ] todo

3. three
4. four

> quote

> [!TIP] Tip title
> tip body

\`\`\`js
  indented   code
\`\`\`

$$
\\frac{a}{b}
$$

<!-- trellis:table widths=120,0 -->
| H1 | H2 |
|:--|--:|
| x | **y** |

---
![Alt text|50%|center](attachment:img1)
![missing](https://example.com/x.png)
[doc.pdf](attachment:zz "file")

[^n]: Footnote *body*.
`;
const meta = { title: "Export <test> & \"q\"", created: Date.UTC(2026, 10, 18, 9), modified: Date.UTC(2026, 10, 19, 10, 30), keywords: ["gtd", "notes"], refs: ["Ahrens, S. *How to Take Smart Notes*. 2017."], refsHeading: "References" };
const doc = () => D.fromMarkdown(MD, meta);
const odtBytes = () => O.odt(doc(), { images: { "attachment:img1": { bytes: PNG, type: "image/png" } } });
const SHEET = () => D.sheetModel({ title: "Tasks", sheets: [
  { name: "Inbox: all/[x]", columns: [{ label: "Title", type: "text" }, { label: "Due", type: "date" }, { label: "Estimate", type: "number" }, { label: "Done", type: "bool" }, { label: "When", type: "date" }],
    rows: [["=HYPERLINK(\"http://evil.example\")", "2026-11-18", 3.5, true, "2026-11-18T09:30"], ["+cmd|' /C calc'!A0", "", null, false, ""], ["@SUM(1)", "2026-12-01", "12", false, ""], ["-2+3", "not a date", "x", "", ""]] },
  { name: "Inbox: all/[x]", columns: ["Only"], rows: [["plain"]] },
] });

T("ODF-U01", "ZIP layout: mimetype first, stored, no extra field; CRCs and the central directory agree", () => {
  for (const [kind, bytes] of [["odt", odtBytes()], ["ods", O.ods(SHEET())], ["odp", O.odp(D.slidesFromDoc(doc()))]]) {
    const e = readZip(bytes);
    assert.strictEqual(e[0].name, "mimetype"); assert.strictEqual(e[0].method, 0); assert.strictEqual(e[0].extraLen, 0);
    assert.strictEqual(e[0].data.toString(), O.MIME[kind]);
    assert.strictEqual(Buffer.from(bytes).slice(30, 38).toString(), "mimetype", kind + ": the name sits at offset 30 (signature check by file sniffers)");
    assert.strictEqual(Buffer.from(bytes).slice(38, 38 + O.MIME[kind].length).toString(), O.MIME[kind], kind + ": the media type follows at offset 38");
    e.forEach(x => assert.ok(x.crcOk, x.name));
  }
  assert.throws(() => D.zip([{ name: "a", data: "1" }, { name: "a", data: "2" }]), /duplicate/);
  assert.throws(() => D.zip([{ name: "../evil", data: "1" }]), /bad/);
});

T("ODF-U02", "manifest lists every file with its media type; ODF 1.3 essentials hold for all three kinds", () => {
  const r = checkOdf(odtBytes(), "odt");
  assert.ok(r.entries.some(e => e.name === "Pictures/img1.png"), "the image is embedded");
  checkOdf(O.ods(SHEET()), "ods");
  checkOdf(O.odp(D.slidesFromDoc(doc())), "odp");
  const man = find(r.parts["META-INF/manifest.xml"], "manifest:manifest");
  assert.ok(findAll(man, "manifest:file-entry").some(f => f.attrs["manifest:full-path"] === "Pictures/img1.png" && f.attrs["manifest:media-type"] === "image/png"));
  // empty inputs still make valid packages
  checkOdf(O.odt(D.fromMarkdown("", { title: "" })), "odt");
  checkOdf(O.ods(D.sheetModel({ sheets: [] })), "ods");
  checkOdf(O.ods(D.sheetModel({ sheets: [{ name: "E", columns: [], rows: [] }] })), "ods");
  checkOdf(O.odp(D.slideModel({ slides: [] })), "odp");
});

T("ODF-U03", "every XML part is well-formed (strict parser; Python's expat too when present)", () => {
  const all = [odtBytes(), O.ods(SHEET()), O.odp(D.slidesFromDoc(doc()))];
  for (const b of all) for (const e of readZip(b)) if (e.name.endsWith(".xml")) parseXml(e.data.toString("utf8"));
  const py = spawnSync("python3", ["-I", "-c", "import sys,zipfile,io,xml.dom.minidom as M\nfor f in sys.argv[1:]:\n  z=zipfile.ZipFile(f)\n  [M.parseString(z.read(n)) for n in z.namelist() if n.endswith('.xml')]\nprint('ok')"].concat(all.map((b, k) => { const f = path.join(os.tmpdir(), `trellis-odf-u03-${process.pid}-${k}.zip`); fs.writeFileSync(f, b); return f; })), { encoding: "utf8" });
  if (py.error) console.log("    (python3 not available: strict JS parser only)");
  else assert.strictEqual(py.stdout.trim(), "ok", "expat: " + py.stderr);
  // the checker itself rejects broken XML
  for (const bad of ["<a><b></a></b>", "<a x='1' x='2'/>", "<a>&foo;</a>", "<a>x & y</a>", "<!DOCTYPE a><a/>", "<a/><b/>", "<p:a/>", "<a>\u0001</a>", "<a b=c/>"]) assert.throws(() => parseXml(bad), bad);
});

T("ODF-U04", "escaping: markup, quotes, control characters and lone surrogates in user text stay text", () => {
  const evil = `</text:p><text:p>INJECT & "quotes" 'apos' ]]> \u0001\u0008￾ \uD800 <script>`;
  const d = D.fromMarkdown(evil + "\n\n[x](https://e.example/?a=1&b='2')", { title: evil, keywords: [evil] });
  const r = checkOdf(O.odt(d), "odt");
  const ps = findAll(r.parts["content.xml"], "text:p");
  assert.ok(ps.some(p => textOf(p).includes(`</text:p><text:p>INJECT & "quotes" 'apos' ]]>`)), "the text round-trips literally");
  assert.ok(!r.xml["content.xml"].includes("\u0001") && !r.xml["content.xml"].includes("￾") && !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(r.xml["content.xml"]), "illegal characters dropped");
  assert.strictEqual(findAll(r.parts["content.xml"], "text:p").filter(p => textOf(p).startsWith("INJECT")).length, 0, "no paragraph was injected");
  const a = find(r.parts["content.xml"], "text:a"); assert.strictEqual(a.attrs["xlink:href"], "https://e.example/?a=1&b='2'", "attribute escaping round-trips"); assert.ok(r.xml["content.xml"].includes("a=1&amp;b=&apos;2&apos;"));
  assert.ok(textOf(find(r.parts["meta.xml"], "dc:title")).startsWith("</text:p>"), "meta title escaped");
  assert.strictEqual(D.xml("a<b>&c"), "a&lt;b&gt;&amp;c"); assert.strictEqual(D.attr(`"'\n`), "&quot;&apos;&#10;");
  // sheet names and cells
  const s = checkOdf(O.ods(D.sheetModel({ sheets: [{ name: "It's <x>", columns: [{ label: "<b>&" }], rows: [["</table:table-cell>"]] }] })), "ods");
  assert.strictEqual(find(s.parts["content.xml"], "table:table").attrs["table:name"], "It's <x>");
  assert.ok(find(s.parts["content.xml"], "table:database-range").attrs["table:target-range-address"].startsWith("'It''s <x>'.A1"), "quotes doubled in range addresses");
  // links: only http(s), mailto and fragments
  ["javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "vbscript:x", " JaVaScRiPt:x"].forEach(u => assert.strictEqual(D.safeHref(u), "", u));
  ["https://a.b/c?d=e", "mailto:a@b.c", "#sec-1"].forEach(u => assert.strictEqual(D.safeHref(u), u, u));
  assert.ok(!/javascript:/i.test(checkOdf(odtBytes(), "odt").xml["content.xml"]), "javascript: links are dropped (text kept)");
});

T("ODF-U05", "formula injection: = + - @ cells are text cells; no table:formula anywhere", () => {
  const r = checkOdf(O.ods(SHEET()), "ods");
  const cells = findAll(r.parts["content.xml"], "table:table-cell");
  for (const lead of ["=HYPERLINK", "+cmd", "@SUM", "-2+3"]) {
    const c = cells.find(x => textOf(x).startsWith(lead)); assert.ok(c, lead);
    assert.strictEqual(c.attrs["office:value-type"], "string", lead + " is a string cell"); assert.strictEqual(c.attrs["table:formula"], undefined);
  }
  assert.ok(D.guardFormula("=1") && D.guardFormula("+1") && D.guardFormula("-1") && D.guardFormula("@a") && D.guardFormula("\t=1") && !D.guardFormula("a=1"));
  assert.ok(!r.xml["content.xml"].includes("formula"), "nothing formula-like is written");
});

T("ODF-U06", "typed cells: numbers, dates, date-times, booleans, empty; header row bold; widths; autofilter", () => {
  const r = checkOdf(O.ods(SHEET()), "ods"); const c = r.parts["content.xml"];
  const t1 = findAll(c, "table:table")[0]; const rows = findAll(t1, "table:table-row");
  const head = find(t1, "table:table-header-rows"); assert.ok(head, "header row");
  assert.ok(findAll(head, "table:table-cell").every(x => x.attrs["table:style-name"] === "ceHead"));
  const ceHead = findAll(c, "style:style").find(s => s.attrs["style:name"] === "ceHead"); assert.strictEqual(find(ceHead, "style:text-properties").attrs["fo:font-weight"], "bold");
  const r1 = rows[1].children.filter(x => x.name === "table:table-cell");
  assert.deepStrictEqual([r1[1].attrs["office:value-type"], r1[1].attrs["office:date-value"]], ["date", "2026-11-18"]);
  assert.deepStrictEqual([r1[2].attrs["office:value-type"], r1[2].attrs["office:value"]], ["float", "3.5"]);
  assert.deepStrictEqual([r1[3].attrs["office:value-type"], r1[3].attrs["office:boolean-value"]], ["boolean", "true"]);
  assert.deepStrictEqual([r1[4].attrs["office:value-type"], r1[4].attrs["office:date-value"]], ["date", "2026-11-18T09:30:00"]);
  const r2 = rows[2].children.filter(x => x.name === "table:table-cell"); assert.strictEqual(r2[1].attrs["office:value-type"], undefined, "empty date → empty cell"); assert.strictEqual(r2[2].attrs["office:value-type"], undefined);
  const r3 = rows[3].children.filter(x => x.name === "table:table-cell"); assert.strictEqual(r3[2].attrs["office:value"], "12", "numeric text in a number column → number");
  const r4 = rows[4].children.filter(x => x.name === "table:table-cell"); assert.strictEqual(r4[1].attrs["office:value-type"], "string", "unparseable date stays text"); assert.strictEqual(r4[2].attrs["office:value-type"], "string");
  const ds = findAll(c, "style:style").find(s => s.attrs["style:name"] === r1[1].attrs["table:style-name"]); assert.ok(findAll(c, "number:date-style").some(x => x.attrs["style:name"] === ds.attrs["style:data-style-name"]), "dates carry a date data style");
  const cols = findAll(t1, "table:table-column"); assert.strictEqual(cols.length, 5);
  assert.ok(cols.every(col => findAll(c, "style:table-column-properties").length), "column width styles");
  assert.strictEqual(find(c, "table:database-range").attrs["table:target-range-address"], "'Inbox all x'.A1:'Inbox all x'.E5", "filter buttons over the shown rows");
  assert.deepStrictEqual(findAll(c, "table:table").map(t => t.attrs["table:name"]), ["Inbox all x", "Inbox all x (2)"], "sheet names cleaned and unique");
  assert.deepStrictEqual(D.cell(new Date(2026, 10, 18, 7, 5)), { t: "dt", v: "2026-11-18T07:05:00" });
  assert.deepStrictEqual(D.cell(NaN, "number"), { t: "e", v: "" });
  assert.deepStrictEqual(D.cell("1,234.5", "number"), { t: "n", v: 1234.5 });
});

T("ODF-U07", "ODT: headings, marks, links, nested / numbered / checklist lists, quotes, code, math, tables, rules, callouts", () => {
  const r = checkOdf(odtBytes(), "odt"); const c = r.parts["content.xml"]; const x = r.xml["content.xml"];
  const hs = findAll(c, "text:h"); assert.strictEqual(textOf(hs[0]), "Heading one", "block id stripped"); assert.strictEqual(hs[0].attrs["text:outline-level"], "1");
  assert.strictEqual(textOf(findAll(c, "text:p")[0]), meta.title, "title paragraph"); assert.strictEqual(findAll(c, "text:p")[0].attrs["text:style-name"], "Title");
  const spanStyle = txt => { const sp = findAll(c, "text:span").find(s => textOf(s) === txt); const st = findAll(c, "style:style").find(s => s.attrs["style:name"] === sp.attrs["text:style-name"]); return find(st, "style:text-properties").attrs; };
  assert.strictEqual(spanStyle("bold")["fo:font-weight"], "bold"); assert.strictEqual(spanStyle("it")["fo:font-style"], "italic");
  assert.strictEqual(spanStyle("under")["style:text-underline-style"], "solid"); assert.strictEqual(spanStyle("gone")["style:text-line-through-style"], "solid");
  assert.strictEqual(spanStyle("code  x")["style:font-name"], "Liberation Mono", "inline code is monospace (spaces kept)");
  assert.strictEqual(spanStyle("x^2")["style:font-name"], "Liberation Mono", "inline LaTeX as text");
  const links = findAll(c, "text:a"); assert.deepStrictEqual(links.map(a => a.attrs["xlink:href"]), ["https://example.com", "https://example.com/x.png"], "safe links only (the missing image links to its address)");
  // lists
  const lists = findAll(c, "text:list").filter(l => l.attrs["text:style-name"]);
  assert.ok(lists.length >= 2, "top-level lists carry a style");
  const kinds = lists.map(l => findAll(c, "text:list-style").find(s => s.attrs["style:name"] === l.attrs["text:style-name"]));
  assert.ok(find(kinds[0], "text:list-level-style-bullet") && find(kinds[0], "text:list-level-style-number"), "bullets with a numbered level inside");
  const items = findAll(c, "text:list-item"); const done = items.find(i => textOf(i) === "done"), todo = items.find(i => textOf(i) === "todo");
  const bulletOf = it => find(findAll(c, "text:list-style").find(s => s.attrs["style:name"] === it.attrs["text:style-override"]), "text:list-level-style-bullet").attrs["text:bullet-char"];
  assert.strictEqual(bulletOf(done), "☑"); assert.strictEqual(bulletOf(todo), "☐");
  assert.ok(items.some(i => i.attrs["text:start-value"] === "3"), "numbered list keeps its start");
  assert.ok(findAll(c, "text:list").some(l => !l.attrs["text:style-name"] && findAll(l, "text:list").length), "nested lists");
  const pOf = st => findAll(c, "text:p").filter(p => p.attrs["text:style-name"] === st);
  assert.strictEqual(textOf(pOf("Quotations")[0]), "quote");
  assert.ok(textOf(pOf("Callout")[0]).includes("Tip title") && textOf(pOf("Callout")[1]) === "tip body", "callout: framed paragraphs (icon + title, body)");
  assert.strictEqual(textOf(pOf("Preformatted_20_Text")[0]), "  indented   code", "code keeps its spaces"); assert.ok(x.includes('<text:s text:c="2"/>'));
  assert.strictEqual(textOf(pOf("Formula")[0]), "\\frac{a}{b}", "display LaTeX as text");
  assert.strictEqual(pOf("Horizontal_20_Line").length, 1, "rule");
  const tb = find(c, "table:table"); assert.ok(find(tb, "table:table-header-rows"), "table header row");
  assert.deepStrictEqual(findAll(tb, "table:table-cell").map(textOf), ["H1", "H2", "x", "y"]);
  const colW = findAll(tb, "table:table-column").map(col => find(findAll(c, "style:style").find(s => s.attrs["style:name"] === col.attrs["table:style-name"]), "style:table-column-properties").attrs["style:column-width"]);
  assert.strictEqual(colW[0], "3.175cm", "the stored column width (120 px) is kept"); assert.strictEqual(colW[1], "13.825cm", "the automatic column takes the rest");
  const rightCell = findAll(tb, "table:table-cell")[3]; const pst = findAll(c, "style:style").find(s => s.attrs["style:name"] === find(rightCell, "text:p").attrs["text:style-name"]);
  assert.strictEqual(find(pst, "style:paragraph-properties").attrs["fo:text-align"], "end", "column alignment");
});

T("ODF-U08", "ODT: images embedded with size, missing images and attachments as text, footnotes, bibliography, metadata", () => {
  const r = checkOdf(odtBytes(), "odt"); const c = r.parts["content.xml"];
  const fr = find(c, "draw:frame"); assert.strictEqual(fr.attrs["svg:width"], "8.5cm", "50% of the text width"); assert.strictEqual(fr.attrs["svg:height"], "8.5cm", "kept in proportion");
  assert.strictEqual(find(fr, "draw:image").attrs["xlink:href"], "Pictures/img1.png"); assert.strictEqual(textOf(find(fr, "svg:desc")), "Alt text");
  const texts = findAll(c, "text:p").map(textOf);
  assert.ok(texts.includes("Alt text"), "caption"); assert.ok(texts.includes("[missing]"), "an image without bytes becomes a link");
  assert.ok(texts.some(t => t === "📎 doc.pdf"), "an attachment is named");
  const note = find(c, "text:note"); assert.strictEqual(note.attrs["text:note-class"], "footnote"); assert.strictEqual(textOf(find(note, "text:note-citation")), "1"); assert.strictEqual(textOf(find(note, "text:note-body")), "Footnote body.");
  const bib = findAll(c, "text:p").filter(p => p.attrs["text:style-name"] === "Bibliography"); assert.strictEqual(textOf(bib[0]), "Ahrens, S. How to Take Smart Notes. 2017.");
  assert.strictEqual(textOf(findAll(c, "text:h").pop()), "References");
  const m = r.parts["meta.xml"]; assert.strictEqual(textOf(find(m, "meta:creation-date")), "2026-11-18T09:00:00"); assert.strictEqual(textOf(find(m, "dc:date")), "2026-11-19T10:30:00");
  assert.deepStrictEqual(findAll(m, "meta:keyword").map(textOf), ["gtd", "notes"]); assert.strictEqual(textOf(find(m, "meta:generator")), "Trellis");
  // data: URL images are embedded without a resource map; bad bytes are not
  const r2 = checkOdf(O.odt(D.fromMarkdown(`![](data:image/png;base64,${PNG.toString("base64")})\n\n![x](attachment:nope)`), { images: { "attachment:nope": { bytes: Buffer.from("not an image"), type: "image/png" } } }), "odt");
  assert.strictEqual(r2.entries.filter(e => e.name.startsWith("Pictures/")).length, 1);
  // a footnote cited twice is written once; an undefined one stays as text
  const r3 = checkOdf(O.odt(D.fromMarkdown("a[^1] b[^1] c[^none]\n\n[^1]: one")), "odt");
  assert.strictEqual(findAll(r3.parts["content.xml"], "text:note").length, 1); assert.ok(findAll(r3.parts["content.xml"], "text:p").some(p => textOf(p).includes("c[^none]")));
});

T("ODF-U09", "Markdown model: Trellis syntax (block ids, alignment, toggles, columns, galleries, front matter, wiki links)", () => {
  const d = D.fromMarkdown(`---\nid: 1\n---\nCentred <!-- align:center --> ^x1y2z3\n\n<details open>\n<summary><h2>Toggle</h2></summary>\n\ninside\n\n</details>\n\n:::: columns\n::: column\nleft\n:::\n::: column\nright\n:::\n::::\n\n::: gallery\n![a](attachment:i1)\n![b](attachment:i2)\n:::\n\nSee [[page:abc|Other page]] and [[Some note#Part]] @date(2026-11-18) [chip](https://x.example "mention")`);
  assert.deepStrictEqual(d.blocks.map(b => b.t), ["para", "toggle", "columns", "image", "image", "para"]);
  assert.strictEqual(d.blocks[0].align, "center"); assert.strictEqual(D.plain(d.blocks[0].runs), "Centred");
  assert.strictEqual(d.blocks[1].level, 2); assert.strictEqual(D.plain(d.blocks[1].blocks[0].runs), "inside");
  assert.deepStrictEqual(d.blocks[2].cols.map(c => D.plain(c[0].runs)), ["left", "right"]);
  assert.strictEqual(D.plain(d.blocks[5].runs), "See Other page and Some note 2026-11-18 chip");
  const inl = D.inline("a **b *c* d** `x*y` \\*no\\* <mark>m</mark> H~2~O ~~s~~ ==h== <sup>2</sup> https://e.example/x).");
  assert.ok(inl.some(r => r.b && r.i && r.text === "c") && inl.some(r => r.code && r.text === "x*y") && inl.some(r => r.text && r.text.includes("*no*")));
  assert.ok(inl.some(r => r.mark && r.text === "m") && inl.some(r => r.sup && r.text === "2") && inl.some(r => r.href === "https://e.example/x"), JSON.stringify(inl));
  checkOdf(O.odt(d), "odt");
});

T("ODF-U10", "ODP: a slide per heading or outline item, nested bullets, images, notes; long slides continue", () => {
  const s1 = D.slidesFromDoc(D.fromMarkdown("intro\n\n## One\n- a\n  - b\n## Two\ntext"), { title: "Deck" });
  assert.deepStrictEqual(s1.slides.map(s => s.title), ["Deck", "Deck", "One", "Two"]);
  assert.deepStrictEqual(s1.slides[2].bullets.map(b => [D.plain(b.runs), b.level]), [["a", 0], ["b", 1]]);
  const s2 = D.slidesFromDoc(D.fromMarkdown("- Goals\n  - ship\n  - [x] test\n- Risks\n  - time"), { title: "Plan", titleSlide: false });
  assert.deepStrictEqual(s2.slides.map(s => s.title), ["Goals", "Risks"]); assert.deepStrictEqual(s2.slides[0].bullets.map(b => D.plain(b.runs)), ["ship", "☑ test"]);
  const r = checkOdf(O.odp(s1), "odp"); const c = r.parts["content.xml"];
  assert.strictEqual(findAll(c, "draw:page").length, 4);
  const outline = findAll(c, "draw:frame").filter(f => f.attrs["presentation:class"] === "outline");
  assert.ok(outline.some(f => findAll(f, "text:list").length === 2), "nested bullet list");
  const big = D.slideModel({ title: "Frames", slides: [{ title: "Frame", bullets: Array.from({ length: 30 }, (_, k) => "b" + k), notes: "say this", image: { bytes: PNG } }, { title: "Image only", image: { bytes: PNG } }] });
  assert.deepStrictEqual(big.slides.map(s => s.title), ["Frame", "Frame (2)", "Frame (3)", "Image only"], "12 bullets a slide");
  const r2 = checkOdf(O.odp(big), "odp"); const c2 = r2.parts["content.xml"];
  assert.strictEqual(findAll(c2, "draw:image").length, 2, "images on the first part and the image-only slide");
  assert.strictEqual(textOf(find(find(c2, "presentation:notes"), "draw:text-box")), "say this", "speaker notes");
  assert.ok(r2.entries.some(e => e.name === "Pictures/slide1.png"));
});

T("ODF-U11", "image headers: PNG, JPEG, GIF, WebP, BMP sizes; data URLs", () => {
  assert.deepStrictEqual(D.imageInfo(PNG), { type: "image/png", ext: "png", width: 1, height: 1 });
  const gif = Buffer.from("R0lGODlhAgADAIAAAP///wAAACwAAAAAAgADAAACAoRRADs=", "base64"); assert.deepStrictEqual([D.imageInfo(gif).width, D.imageInfo(gif).height], [2, 3]);
  const jpg = Buffer.alloc(40); jpg.set([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 7, 0, 9]); assert.deepStrictEqual([D.imageInfo(jpg).width, D.imageInfo(jpg).height], [9, 7]);
  const bmp = Buffer.alloc(30); bmp.write("BM"); bmp.writeInt32LE(5, 18); bmp.writeInt32LE(-6, 22); assert.deepStrictEqual([D.imageInfo(bmp).width, D.imageInfo(bmp).height], [5, 6]);
  const webp = Buffer.alloc(30); webp.write("RIFF"); webp.write("WEBPVP8X", 8); webp.writeUIntLE(99, 24, 3); webp.writeUIntLE(49, 27, 3); assert.deepStrictEqual([D.imageInfo(webp).width, D.imageInfo(webp).height], [100, 50]);
  assert.strictEqual(D.imageInfo(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>".padEnd(40))), null, "SVG is not embedded (it can reference external files)");
  assert.strictEqual(D.dataUrl("data:image/png;base64," + PNG.toString("base64")).bytes.length, PNG.length); assert.strictEqual(D.dataUrl("data:text/html;base64,AAAA"), null);
});

/* a hostile package: macros, scripts, an OLE object, external images and fonts, a DDE link, a formula that fetches */
function hostile() {
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="${O.NS.office}" xmlns:text="${O.NS.text}" xmlns:draw="${O.NS.draw}" xmlns:xlink="${O.NS.xlink}" xmlns:table="${O.NS.table}" xmlns:script="urn:oasis:names:tc:opendocument:xmlns:script:1.0" xmlns:svg="${O.NS.svg}" xmlns:style="${O.NS.style}" office:version="1.3">`
    + `<office:scripts><office:event-listeners><script:event-listener script:language="ooo:script" script:event-name="dom:load" xlink:href="vnd.sun.star.script:Standard.Module1.Evil?language=Basic&amp;location=document"/></office:event-listeners></office:scripts>`
    + `<office:font-face-decls><style:font-face style:name="X"><svg:font-face-src><svg:font-face-uri xlink:href="https://evil.example/font.ttf"/></svg:font-face-src></style:font-face></office:font-face-decls>`
    + `<office:body><office:text><text:p>Keep <text:a xlink:href="https://ok.example/">this link</text:a> and <text:a xlink:href="file:///etc/passwd">that</text:a></text:p>`
    + `<text:p><draw:frame><draw:image xlink:href="https://evil.example/track.png"/></draw:frame><draw:frame><draw:image xlink:href="Pictures/ok.png"/></draw:frame><draw:frame><draw:object xlink:href="./Object 1"/></draw:frame></text:p>`
    + `<text:section text:name="S"><text:section-source xlink:href="https://evil.example/x.odt"/></text:section><text:p><text:dde-connection text:connection-name="c">dde</text:dde-connection><text:script script:language="js">x()</text:script></text:p>`
    + `<table:table><table:table-row><table:table-cell table:formula="of:=WEBSERVICE(&quot;https://evil.example/&quot;)" office:value-type="float" office:value="1"><text:p>1</text:p></table:table-cell></table:table-row></table:table>`
    + `</office:text></office:body></office:document-content>`;
  return [{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from(content) }, { name: "styles.xml", data: Buffer.from(`<?xml version="1.0"?><office:document-styles xmlns:office="${O.NS.office}" office:version="1.3"/>`) },
    { name: "Basic/Standard/Module1.xml", data: Buffer.from("<script/>") }, { name: "Object 1/content.xml", data: Buffer.from("<x/>") }, { name: "settings.xml", data: Buffer.from("<x/>") },
    { name: "Pictures/ok.png", data: PNG }, { name: "Pictures/fake.png", data: Buffer.from("MZ not a png") }, { name: "META-INF/manifest.xml", data: Buffer.from("<x/>") }];
}
T("ODF-U12", "clean(): macros, scripts, objects, DDE, external links and fonts, formulas and fake pictures are removed", () => {
  const r = O.clean(hostile());
  assert.strictEqual(r.kind, "odt"); assert.strictEqual(r.files[0].name, "mimetype");
  assert.deepStrictEqual(r.removed.sort(), ["Basic/Standard/Module1.xml", "Object 1/content.xml", "Pictures/fake.png", "settings.xml"].sort());
  const ents = readZip(D.zip(r.files)); const x = ents.find(e => e.name === "content.xml").data.toString();
  const chk = { parts: { "META-INF/manifest.xml": parseXml(ents.find(e => e.name === "META-INF/manifest.xml").data.toString()) } };
  ents.filter(e => e.name.endsWith(".xml")).forEach(e => parseXml(e.data.toString()));
  assert.ok(ents.some(e => e.name === "meta.xml"), "a missing meta.xml is written fresh");
  for (const bad of ["office:scripts", "script:event-listener", "evil.example", "file:///", "draw:object", "section-source", "dde-connection", "text:script", "table:formula", "font-face-uri"]) assert.ok(!x.includes(bad), "removed: " + bad);
  assert.ok(x.includes('xlink:href="https://ok.example/"') && x.includes("this link") && x.includes('xlink:href="Pictures/ok.png"') && x.includes('office:value="1"'), "safe content kept");
  assert.deepStrictEqual(findAll(chk.parts["META-INF/manifest.xml"], "manifest:file-entry").map(f => f.attrs["manifest:full-path"]).sort(), ["/", "Pictures/ok.png", "content.xml", "meta.xml", "styles.xml"]);
});

T("ODF-U13", "clean(): refuses non-ODF input, DTDs / entities and malformed XML; Trellis's own files pass unchanged", () => {
  const err = (entries, code) => assert.throws(() => O.clean(entries), e => e.code === code, code);
  err([{ name: "content.xml", data: Buffer.from("<a/>") }], "odf_invalid");
  err([{ name: "mimetype", data: Buffer.from("application/zip") }, { name: "content.xml", data: Buffer.from("<a/>") }], "odf_invalid");
  err([{ name: "mimetype", data: Buffer.from(O.MIME.odt) }], "odf_invalid");
  err([{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><x>&a;</x>') }], "odf_unsafe");
  err([{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from("<a><b></a>") }], "odf_invalid");
  err([{ name: "mimetype", data: Buffer.from(O.MIME.odt) }, { name: "content.xml", data: Buffer.from([0xff, 0xfe, 0x3c]) }], "odf_invalid");
  for (const [kind, bytes] of [["odt", odtBytes()], ["ods", O.ods(SHEET())], ["odp", O.odp(D.slidesFromDoc(doc()))]]) {
    const ents = readZip(bytes); const r = O.clean(ents.map(e => ({ name: e.name, data: e.data })));
    assert.deepStrictEqual(r.removed, [], kind + ": nothing of ours is removed"); assert.strictEqual(r.stripped, 0, kind + ": nothing of ours is stripped");
    const before = ents.find(e => e.name === "content.xml").data.toString(), after = Buffer.from(r.files.find(f => f.name === "content.xml").data).toString();
    assert.strictEqual(after, before, kind + ": content unchanged"); checkOdf(D.zip(r.files), kind);
  }
});

const which = spawnSync("sh", ["-c", "command -v soffice || command -v libreoffice"], { encoding: "utf8" });
const SOFFICE = which.status === 0 ? which.stdout.trim() : "";
T("ODF-U14", "LibreOffice opens every file (text, CSV and PDF conversions) — skipped without soffice", () => {
  if (!SOFFICE) { console.log("    (soffice not installed: the structural checks above stand in for a round trip)"); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-odf-lo-"));
  try {
    const conv = (name, bytes, to) => {
      fs.writeFileSync(path.join(dir, name), bytes);
      const r = spawnSync(SOFFICE, [`-env:UserInstallation=file://${path.join(dir, "profile")}`, "--headless", "--norestore", "--nolockcheck", "--convert-to", to, "--outdir", path.join(dir, "out"), path.join(dir, name)], { encoding: "utf8", timeout: 120000 });
      assert.strictEqual(r.status, 0, "soffice: " + r.stderr);
    };
    conv("t.odt", odtBytes(), "txt:Text (encoded):UTF8");
    const txt = fs.readFileSync(path.join(dir, "out", "t.txt"), "utf8");
    for (const s of ["Heading one", "bold", "Tip title", "indented   code", "\\frac{a}{b}", "Ahrens, S. How to Take Smart Notes", "References", "    3. three", "            i. c", "📎 doc.pdf"]) assert.ok(txt.includes(s), "ODT text has " + s + "\n" + txt);
    conv("t.ods", O.ods(SHEET()), "csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1");
    const csv = fs.readFileSync(path.join(dir, "out", fs.readdirSync(path.join(dir, "out")).find(f => /x\.csv$/.test(f))), "utf8");
    assert.ok(csv.includes('"=HYPERLINK(""http://evil.example"")",2026-11-18,3.5,TRUE,2026-11-18 09:30:00'), "typed values survive and the formula stays text:\n" + csv);
    conv("t.odp", O.odp(D.slidesFromDoc(doc())), "pdf");
    assert.ok(fs.readFileSync(path.join(dir, "out", "t.pdf")).slice(0, 5).toString() === "%PDF-", "ODP → PDF");
    conv("h.odt", D.zip(O.clean(hostile()).files), "pdf");
    assert.ok(fs.statSync(path.join(dir, "out", "h.pdf")).size > 500, "a cleaned hostile package still converts");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

(async () => {
  for (const [id, name, fn] of tests) {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) continue;
    try { await fn(); n++; console.log(`  ok - ${id} ${name}`); } catch (e) { fails++; console.log(`FAIL ${id} ${name}\n${e && e.stack}`); }
  }
  console.log(`${n + fails} checks, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})();
