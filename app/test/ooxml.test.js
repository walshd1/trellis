/* node test/ooxml.test.js — lib/ooxml.js: Word (.docx) and Excel (.xlsx) from the shared document model (lib/docmodel.js),
 * and js/notes/citation-styles.js docxBytes on top of it. IDs OOX-U01…U08. With LibreOffice installed, OOX-U08 opens both formats. */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const D = require("../lib/docmodel.js");
const O = require("../lib/odf.js");
const X = require("../lib/ooxml.js");
const { parseXml, readZip, checkOdf, find, findAll, textOf } = require("./odf-check.js");

let n = 0, fails = 0;
const tests = [];
const T = (id, name, fn) => tests.push([id, name, fn]);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const MD = `# Plan ^ab12cd
Claim [1, p. 5] and [2]. Again [1]. With **bold**, *it*, <u>u</u>, ~~s~~, \`code\`, ==mark==, [site](https://example.com), [bad](javascript:x) and a note[^a].

- one
  - two
    1. three
- [x] done
- [ ] todo

5. five
6. six

> quoted

> [!WARNING] Careful
> body

\`\`\`
  spaced   code
\`\`\`

$$
a^2 + b^2
$$

| A | B |
|---|--:|
| 1 | **2** |

---
![Pic|50%](attachment:p)

[^a]: The *note*.
`;
const META = { title: "Plan & <more>", created: Date.UTC(2026, 10, 18, 9), modified: Date.UTC(2026, 10, 19, 9), keywords: ["k1"], refs: ["[1] J. Clear, *Atomic Habits*. 2018."], refsHeading: "References" };
const docxOf = () => X.docx(D.fromMarkdown(MD, META), { images: { "attachment:p": { bytes: PNG, type: "image/png" } } });

/** OPC essentials: content types cover every part, relationship targets exist, XML strict, returns {entries, xml, parts}. */
function checkOpc(bytes, main) {
  const entries = readZip(bytes); entries.forEach(e => assert.ok(e.crcOk, e.name));
  assert.strictEqual(entries[0].name, "[Content_Types].xml", "content types first");
  const names = new Set(entries.map(e => e.name)); const xml = {}, parts = {};
  for (const e of entries) if (/\.(xml|rels)$/.test(e.name)) { xml[e.name] = e.data.toString("utf8"); parts[e.name] = parseXml(xml[e.name]); }
  const ct = parts["[Content_Types].xml"]; const defaults = new Set(findAll(ct, "Default").map(d => d.attrs.Extension));
  const overrides = new Map(findAll(ct, "Override").map(o => [o.attrs.PartName.slice(1), o.attrs.ContentType]));
  for (const nm of names) if (nm !== "[Content_Types].xml") assert.ok(overrides.has(nm) || defaults.has(nm.split(".").pop()), nm + " has a content type");
  for (const p of overrides.keys()) assert.ok(names.has(p), "override part exists: " + p);
  for (const [nm, tree] of Object.entries(parts)) if (nm.endsWith(".rels")) {
    const base = nm.replace(/_rels\/[^/]*\.rels$/, "");
    findAll(tree, "Relationship").forEach(r => { if (r.attrs.TargetMode === "External") { assert.ok(/^(https?:|mailto:)/.test(r.attrs.Target), "external targets are web / mail links: " + r.attrs.Target); return; } assert.ok(names.has(path.posix.normalize(base + r.attrs.Target)), nm + " → " + r.attrs.Target); });
  }
  assert.ok(findAll(parts["_rels/.rels"], "Relationship").some(r => r.attrs.Target === main && /officeDocument$/.test(r.attrs.Type)), "root relationship to " + main);
  return { entries, xml, parts, names };
}
const relsOf = (parts, nm) => new Map(findAll(parts[nm], "Relationship").map(r => [r.attrs.Id, r.attrs]));

T("OOX-U01", "DOCX package: content types, relationships, strict XML, core properties", () => {
  const r = checkOpc(docxOf(), "word/document.xml");
  for (const p of ["word/document.xml", "word/styles.xml", "word/numbering.xml", "word/settings.xml", "word/footnotes.xml", "docProps/core.xml", "docProps/app.xml", "word/media/image1.png"]) assert.ok(r.names.has(p), p);
  const core = r.parts["docProps/core.xml"]; assert.strictEqual(textOf(find(core, "dc:title")), "Plan & <more>"); assert.strictEqual(textOf(find(core, "dcterms:created")), "2026-11-18T09:00:00Z"); assert.strictEqual(textOf(find(core, "cp:keywords")), "k1");
});

T("OOX-U02", "DOCX content: styles exist, lists numbered, footnotes, hyperlinks, pictures, tables, callouts", () => {
  const r = checkOpc(docxOf(), "word/document.xml"); const doc = r.parts["word/document.xml"]; const x = r.xml["word/document.xml"];
  const styles = new Set(findAll(r.parts["word/styles.xml"], "w:style").map(s => s.attrs["w:styleId"]));
  findAll(doc, "w:pStyle").concat(findAll(doc, "w:rStyle"), findAll(r.parts["word/footnotes.xml"], "w:pStyle"), findAll(r.parts["word/footnotes.xml"], "w:rStyle"), findAll(doc, "w:tblStyle")).forEach(s => assert.ok(styles.has(s.attrs["w:val"]), "style " + s.attrs["w:val"]));
  for (const s of ["Title", "Heading1", "ListParagraph", "Quote", "Code", "Bibliography", "Callout", "Hyperlink", "FootnoteReference", "TableGrid"]) assert.ok(styles.has(s), s);
  assert.ok(x.includes("Claim [1, p. 5] and [2]. Again [1]."), "plain text stays one run (the citation export test reads it)");
  const nums = new Set(findAll(r.parts["word/numbering.xml"], "w:num").map(nm => nm.attrs["w:numId"]));
  const numPrs = findAll(doc, "w:numPr"); assert.ok(numPrs.length >= 7, "list paragraphs"); numPrs.forEach(np => assert.ok(nums.has(find(np, "w:numId").attrs["w:val"]), "numId defined"));
  const lvlOf = txt => { const p = findAll(doc, "w:p").find(q => textOf(q) === txt); return +find(p, "w:ilvl").attrs["w:val"]; };
  assert.deepStrictEqual([lvlOf("one"), lvlOf("two"), lvlOf("three")], [0, 1, 2], "nesting levels");
  const abs = findAll(r.parts["word/numbering.xml"], "w:abstractNum"); const numMap = new Map(findAll(r.parts["word/numbering.xml"], "w:num").map(nm => [nm.attrs["w:numId"], find(nm, "w:abstractNumId").attrs["w:val"]]));
  const lvlDef = (txt, lv) => { const p = findAll(doc, "w:p").find(q => textOf(q) === txt); const a = abs.find(ab => ab.attrs["w:abstractNumId"] === numMap.get(find(p, "w:numId").attrs["w:val"])); return findAll(a, "w:lvl")[lv]; };
  assert.strictEqual(find(lvlDef("three", 2), "w:numFmt").attrs["w:val"], "lowerRoman"); assert.strictEqual(find(lvlDef("done", 0), "w:lvlText").attrs["w:val"], "☑"); assert.strictEqual(find(lvlDef("todo", 0), "w:lvlText").attrs["w:val"], "☐");
  assert.strictEqual(find(lvlDef("five", 0), "w:start").attrs["w:val"], "5", "numbered list start");
  const fnRefs = findAll(doc, "w:footnoteReference").map(f => f.attrs["w:id"]); const fns = findAll(r.parts["word/footnotes.xml"], "w:footnote").filter(f => !f.attrs["w:type"]);
  assert.deepStrictEqual(fnRefs, ["1"]); assert.strictEqual(textOf(fns[0]).trim(), "The note.");
  const rel = relsOf(r.parts, "word/_rels/document.xml.rels");
  const links = findAll(doc, "w:hyperlink"); assert.deepStrictEqual(links.map(l => rel.get(l.attrs["r:id"]).Target), ["https://example.com"], "only the safe link");
  const blip = find(doc, "a:blip"); assert.strictEqual(rel.get(blip.attrs["r:embed"]).Target, "media/image1.png");
  assert.strictEqual(find(doc, "wp:extent").attrs.cx, String(Math.round((21 - 5.08) / 2 * 360000)), "50% of the text width");
  const tbl = find(doc, "w:tbl"); assert.ok(find(tbl, "w:tblHeader"), "header row repeats"); assert.deepStrictEqual(findAll(tbl, "w:tc").map(textOf), ["A", "B", "1", "2"]);
  assert.ok(findAll(doc, "w:p").some(p => find(p, "w:pStyle") && find(p, "w:pStyle").attrs["w:val"] === "Callout" && textOf(p) === "body"), "callout body framed");
  assert.ok(findAll(doc, "w:t").some(t => t.text === "  spaced   code" && t.attrs["xml:space"] === "preserve"), "code keeps spaces");
  assert.ok(findAll(doc, "w:p").some(p => find(p, "w:bottom")), "rule");
  assert.ok(!/javascript:/.test(x) && !/javascript:/.test(r.xml["word/_rels/document.xml.rels"]));
  // schema order inside w:rPr (Word rejects elements out of order)
  const ORDER = ["w:rStyle", "w:rFonts", "w:b", "w:bCs", "w:i", "w:iCs", "w:strike", "w:color", "w:sz", "w:szCs", "w:highlight", "w:u", "w:shd", "w:vertAlign", "w:lang"];
  findAll(doc, "w:rPr").concat(findAll(r.parts["word/styles.xml"], "w:rPr")).forEach(rp => { const idx = rp.children.filter(c => c.name !== "#text").map(c => ORDER.indexOf(c.name)); assert.ok(idx.every((v, k) => v >= 0 && (k === 0 || v > idx[k - 1])), "rPr order: " + rp.children.map(c => c.name)); });
});

T("OOX-U03", "docxBytes keeps its signature and output (citation export)", () => {
  // the same function js/notes/citation-styles.js now exposes as W12N.docxBytes
  const docxBytes = (title, md, refs, heading) => X.docx(D.fromMarkdown(md, { title, refs: refs || [], refsHeading: heading || "References" }));
  const b = docxBytes("Cites", "Claim [1, p. 5] and [2]. Again [1].", ["[1] J. Clear, *Atomic Habits*. 2018."], "References");
  const r = checkOpc(b, "word/document.xml"); const x = r.xml["word/document.xml"];
  assert.ok(x.includes("Claim [1, p. 5] and [2]. Again [1].") && x.includes("[1] J. Clear, ") && x.includes('w:val="Bibliography"'));
  assert.deepStrictEqual(findAll(r.parts["word/document.xml"], "w:p").map(p => (find(p, "w:pStyle") || { attrs: {} }).attrs["w:val"] || ""), ["Title", "", "Heading2", "Bibliography"]);
  assert.ok(r.names.has("word/styles.xml") && r.names.has("[Content_Types].xml"));
  const src = fs.readFileSync(path.join(__dirname, "../js/notes/citation-styles.js"), "utf8");
  assert.ok(/function docxBytes\(title, md, refs, heading\) \{\s*return TrellisOoxml\.docx\(TrellisDocModel\.fromMarkdown\(md, \{ title, refs: refs \|\| \[\], refsHeading: heading \|\| "References" \}\)\);/.test(src), "wave12-notes builds on the shared model");
});

const SHEET = () => D.sheetModel({ title: "Views", created: Date.UTC(2026, 10, 18), sheets: [
  { name: "Board's [view]", columns: [{ label: "Title", type: "text" }, { label: "Due", type: "date" }, { label: "Points", type: "number" }, { label: "Done", type: "bool" }, { label: "At", type: "date" }],
    rows: [["=cmd|' /C calc'!A0", "2026-11-18", 3, true, "2026-11-18T18:00"], ["+1", "", 2.25, false, ""], ["@x", "2026-01-01", null, false, ""], ["-1", "nope", "x", null, ""]] },
  { name: "Empty", columns: [], rows: [] },
] });
T("OOX-U04", "XLSX: typed cells, date serials, booleans, bold frozen header, widths, autofilter, no formulas", () => {
  const r = checkOpc(X.xlsx(SHEET()), "xl/workbook.xml"); const ws = r.parts["xl/worksheets/sheet1.xml"]; const x = r.xml["xl/worksheets/sheet1.xml"];
  assert.ok(!/<f[ >]/.test(x), "no formula element anywhere");
  const cell = ref => findAll(ws, "c").find(c => c.attrs.r === ref);
  for (const ref of ["A2", "A3", "A4", "A5"]) { assert.strictEqual(cell(ref).attrs.t, "inlineStr", ref + " is a string"); }
  assert.deepStrictEqual(["A2", "A3", "A4", "A5"].map(ref => textOf(find(cell(ref), "t"))), ["=cmd|' /C calc'!A0", "+1", "@x", "-1"]);
  assert.deepStrictEqual([cell("B2").attrs.s, textOf(find(cell("B2"), "v"))], ["2", "46344"], "2026-11-18 = serial 46344");
  assert.deepStrictEqual([cell("E2").attrs.s, textOf(find(cell("E2"), "v"))], ["3", "46344.75"], "18:00 = .75");
  assert.deepStrictEqual([cell("C3").attrs.t, textOf(find(cell("C3"), "v"))], [undefined, "2.25"]);
  assert.deepStrictEqual([cell("D2").attrs.t, textOf(find(cell("D2"), "v"))], ["b", "1"]);
  assert.strictEqual(cell("B3"), undefined, "empty cells are left out");
  assert.strictEqual(cell("B5").attrs.t, "inlineStr", "unparseable dates stay text");
  assert.ok(findAll(ws, "c").filter(c => /^[A-E]1$/.test(c.attrs.r)).every(c => c.attrs.s === "1"), "header cells use the bold style");
  const xfs = findAll(find(r.parts["xl/styles.xml"], "cellXfs"), "xf"); assert.strictEqual(xfs[1].attrs.fontId, "1"); assert.ok(find(findAll(r.parts["xl/styles.xml"], "font")[1], "b"));
  assert.strictEqual(findAll(r.parts["xl/styles.xml"], "numFmt").find(f => f.attrs.numFmtId === xfs[2].attrs.numFmtId).attrs.formatCode, "yyyy\\-mm\\-dd");
  assert.strictEqual(find(ws, "pane").attrs.state, "frozen"); assert.strictEqual(find(ws, "autoFilter").attrs.ref, "A1:E5");
  assert.strictEqual(findAll(ws, "col").length, 5);
  const wb = r.parts["xl/workbook.xml"]; assert.deepStrictEqual(findAll(wb, "sheet").map(s => s.attrs.name), ["Board's view", "Empty"]);
  assert.strictEqual(textOf(find(wb, "definedName")), "'Board''s view'!$A$1:$E$5");
  // element order inside a worksheet (Excel is strict)
  const order = ws.children.filter(c => c.name !== "#text").map(c => c.name); assert.deepStrictEqual(order, ["dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData", "autoFilter", "pageMargins"]);
  assert.strictEqual(X.serial({ t: "d", v: "1900-03-01" }), 61); assert.strictEqual(X.serial({ t: "dt", v: "2026-11-18T06:00:00" }), 46344.25);
});

T("OOX-U05", "escaping in DOCX and XLSX: markup and quotes in user text stay text", () => {
  const evil = `</w:t></w:r><w:r><w:t>INJECT & "q" ]]> \u0001 <x:y/>`;
  const r = checkOpc(X.docx(D.fromMarkdown(evil, { title: evil })), "word/document.xml");
  assert.ok(findAll(r.parts["word/document.xml"], "w:p").some(p => textOf(p).startsWith('</w:t></w:r><w:r><w:t>INJECT & "q" ]]>')));
  assert.ok(!r.xml["word/document.xml"].includes("\u0001"));
  const s = checkOpc(X.xlsx(D.sheetModel({ sheets: [{ name: 'a"b<c>', columns: [{ label: "</t>" }], rows: [["</c><c r=\"Z9\"><f>1+1</f>"]] }] })), "xl/workbook.xml");
  assert.strictEqual(find(s.parts["xl/workbook.xml"], "sheet").attrs.name, 'a"b<c>');
  assert.ok(!/<f>/.test(s.xml["xl/worksheets/sheet1.xml"]), "no injected formula");
  assert.strictEqual(textOf(find(findAll(s.parts["xl/worksheets/sheet1.xml"], "c")[1], "t")), "</c><c r=\"Z9\"><f>1+1</f>");
});

T("OOX-U06", "one model, every format: ODT and DOCX carry the same text in the same order", () => {
  const doc = D.fromMarkdown(MD, META); const imgs = { images: { "attachment:p": { bytes: PNG, type: "image/png" } } };
  const odt = checkOdf(O.odt(doc, imgs), "odt"); const docx = checkOpc(X.docx(doc, imgs), "word/document.xml");
  const norm = t => t.replace(/\s+/g, " ").trim();
  const oParas = []; (function walk(nd) { if (nd.name === "text:p" || nd.name === "text:h") { oParas.push(norm(textOf({ name: "x", children: nd.children.filter(c => c.name !== "text:note" && c.name !== "draw:frame") }))); return; } (nd.children || []).forEach(walk); })(find(odt.parts["content.xml"], "office:text"));
  const wParas = findAll(find(docx.parts["word/document.xml"], "w:body"), "w:p").map(p => norm(textOf(p)));
  assert.ok(oParas.length > 10);
  assert.deepStrictEqual(oParas.filter(Boolean), wParas.filter(Boolean), "same paragraphs");
  // and the spreadsheet model feeds ODS and XLSX alike
  const sh = SHEET(); const ods = checkOdf(O.ods(sh), "ods"); const xl = checkOpc(X.xlsx(sh), "xl/workbook.xml");
  const odsTexts = findAll(findAll(ods.parts["content.xml"], "table:table")[0], "table:table-row").map(row => row.children.filter(c => c.name === "table:table-cell").map(c => textOf(c)));
  assert.strictEqual(odsTexts.length, findAll(xl.parts["xl/worksheets/sheet1.xml"], "row").length, "same rows");
});

T("OOX-U07", "empty documents and sheets are valid packages", () => {
  checkOpc(X.docx(D.fromMarkdown("", {})), "word/document.xml");
  const t = checkOpc(X.docx(D.fromMarkdown("| a |\n|---|\n| b |", { titleBlock: false })), "word/document.xml");
  assert.ok(t.xml["word/document.xml"].includes("</w:tbl><w:p/><w:sectPr>"), "a paragraph closes a body that ends with a table");
  checkOpc(X.xlsx(D.sheetModel({ sheets: [] })), "xl/workbook.xml");
});

const which = spawnSync("sh", ["-c", "command -v soffice || command -v libreoffice"], { encoding: "utf8" });
const SOFFICE = which.status === 0 ? which.stdout.trim() : "";
T("OOX-U08", "LibreOffice opens the DOCX and XLSX (text and CSV conversions) — skipped without soffice", () => {
  if (!SOFFICE) { console.log("    (soffice not installed: OPC structure checks only)"); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trellis-ooxml-lo-"));
  try {
    const conv = (name, bytes, to) => { fs.writeFileSync(path.join(dir, name), bytes); const r = spawnSync(SOFFICE, [`-env:UserInstallation=file://${path.join(dir, "profile")}`, "--headless", "--norestore", "--nolockcheck", "--convert-to", to, "--outdir", path.join(dir, "out"), path.join(dir, name)], { encoding: "utf8", timeout: 120000 }); assert.strictEqual(r.status, 0, r.stderr); };
    conv("t.docx", docxOf(), "txt:Text (encoded):UTF8");
    const txt = fs.readFileSync(path.join(dir, "out", "t.txt"), "utf8");
    for (const s of ["Plan & <more>", "Claim [1, p. 5] and [2]. Again [1].", "    5. five", "quoted", "Careful", "  spaced   code", "a^2 + b^2", "[1] J. Clear, Atomic Habits. 2018.", "References"]) assert.ok(txt.includes(s), "DOCX text has " + JSON.stringify(s) + "\n" + txt);
    conv("t.xlsx", X.xlsx(SHEET()), "csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1");
    const csv = fs.readFileSync(path.join(dir, "out", fs.readdirSync(path.join(dir, "out")).find(f => /view\.csv$/.test(f))), "utf8");
    assert.ok(csv.startsWith("Title,Due,Points,Done,At\n=cmd|' /C calc'!A0,2026-11-18,3,TRUE,2026-11-18 18:00:00\n+1,,2.25,FALSE,"), "typed values survive and the formula stays literal text (not evaluated):\n" + csv);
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
