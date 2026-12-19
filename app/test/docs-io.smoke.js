/* Import and export for pages (js/notes/docs-io.js + the importer registry in js/notes/pages.js), ids DXI-xx, cited in
   docs/benchmarks/FULL-AFFINE.md (133, 138, 140, 142, 143, 144) and FULL-ANYTYPE.md (117). Files go through the real file
   picker of Pages → Import; fixtures are built here (Markdown ZIP with media, HTML, a Word document, an Obsidian vault).
   Run: node app/test/docs-io.smoke.js */
"use strict";
const { harness, PNG } = require("./docs-lib");
const { settle } = require("./wait-lib.js");
const Zip = require("../js/io/zip.js");
const H = harness("docs-io.smoke.js");
const { T } = H;
const png = Buffer.from(PNG, "base64");
const enc = s => new TextEncoder().encode(s);
const zip = files => Buffer.from(Zip.write(files.map(([name, data]) => ({ name, data: typeof data === "string" ? enc(data) : new Uint8Array(data) }))));
async function importFile(p, ev, wait, name, buffer, mimeType) {
  await ev(() => go("pages")); await wait(300);
  await p.click('#viewHead [data-act="afp-import"], #viewBody [data-act="afp-import"]'); await wait(200);
  await p.setInputFiles('#modalWrap input[type=file]', { name, mimeType, buffer }); await wait(1500);
}
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const run = (t, pr = "") => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const para = (inner, style = "", num = null) => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${num ? `<w:numPr><w:ilvl w:val="${num[1]}"/><w:numId w:val="${num[0]}"/></w:numPr>` : ""}</w:pPr>${inner}</w:p>`;
const DOCX = () => zip([
  ["[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>`],
  ["docProps/core.xml", `<?xml version="1.0"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Quarterly report</dc:title></cp:coreProperties>`],
  ["word/_rels/document.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="${R}/hyperlink" Target="https://example.org/q3" TargetMode="External"/><Relationship Id="rId6" Type="${R}/image" Target="media/image1.png"/></Relationships>`],
  ["word/styles.xml", `<?xml version="1.0"?><w:styles xmlns:w="${W}"><w:style w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:styleId="Heading2"><w:name w:val="heading 2"/></w:style></w:styles>`],
  ["word/numbering.xml", `<?xml version="1.0"?><w:numbering xmlns:w="${W}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num></w:numbering>`],
  ["word/media/image1.png", png],
  ["word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><w:body>`
    + para(run("Summary"), "Heading1") + para(run("Sales were ") + run("up", "<w:b/>") + run(" and costs ") + run("down", "<w:i/>") + run(". See ") + `<w:hyperlink r:id="rId5">${run("the report")}</w:hyperlink>` + run("."))
    + para(run("First point"), "", [1, 0]) + para(run("Detail"), "", [1, 1]) + para(run("Step one"), "", [2, 0])
    + para(run("Numbers"), "Heading2")
    + `<w:tbl><w:tr><w:tc>${para(run("Region"))}</w:tc><w:tc>${para(run("Sales"))}</w:tc></w:tr><w:tr><w:tc>${para(run("North"))}</w:tc><w:tc>${para(run("12"))}</w:tc></w:tr></w:tbl>`
    + para(`<w:r><w:drawing><a:graphic><a:graphicData><a:blip r:embed="rId6"/></a:graphicData></a:graphic></w:drawing></w:r>`)
    + `</w:body></w:document>`],
]);

H.run(async () => {
  /* DXI-01: a Markdown ZIP with an images folder: the pictures are kept as images in the page, not broken relative links. */
  await T("DXI-01", async ({ p, ev, ok, wait }) => {
    await importFile(p, ev, wait, "trip.zip", zip([["Trip.md", "# Trip\n\nOur room:\n\n![bed](images/bed%20room.png)\n\nAnd ![inline](./images/bed%20room.png) too."], ["images/bed room.png", png]]), "application/zip");
    const b = await ev(() => { const pg = AFP.pages().find(x => x.title === "Trip"); return pg && pg.body; });
    ok(b && (b.match(/!\[[^\]]*\]\(data:image\/png;base64,/g) || []).length === 2 && !/images\//.test(b), "both references became data: images: " + JSON.stringify((b || "").slice(0, 80)));
  });

  /* DXI-02: an HTML file: title, headings, lists and links kept as blocks; scripts, handlers and styles dropped. */
  await T("DXI-02", async ({ p, ev, ok, wait }) => {
    const html = `<!doctype html><html><head><title>Field notes</title><style>p{color:red}</style><script>window.__pwn=1</script></head><body><h1>Field notes</h1><h2>Day one</h2><p onclick="window.__pwn=2">We walked <b>far</b> and saw <a href="https://example.org/bird">a bird</a>.</p><ul><li>Water</li><li>Map</li></ul><img src="data:image/png;base64,${PNG}" alt="dot"><iframe src="https://evil.example"></iframe></body></html>`;
    await importFile(p, ev, wait, "notes.html", Buffer.from(html), "text/html");
    const b = await ev(() => { const pg = AFP.pages().find(x => x.title === "Field notes"); return pg && pg.body; });
    ok(b && /^## Day one/m.test(b) && /\*\*far\*\*/.test(b) && /\[a bird\]\(https:\/\/example\.org\/bird\)/.test(b) && /^- Water\n- Map/m.test(b) && /!\[dot\]\(data:image\/png/.test(b), "headings, bold, links, lists and the image are kept: " + JSON.stringify(b));
    ok(!/script|onclick|iframe|color:red/.test(b) && await ev(() => !window.__pwn), "scripts, handlers, frames and styles are dropped");
  });

  /* DXI-03: a Word document: title, headings, bold / italic / link, nested bullets, numbered list, table and picture. */
  await T("DXI-03", async ({ p, ev, ok, wait }) => {
    await importFile(p, ev, wait, "report.docx", DOCX(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const pg = await ev(() => { const x = AFP.pages().find(y => y.title === "Quarterly report"); return x && x.body; });
    ok(!!pg, "the page takes the document's title");
    ok(/^# Summary$/m.test(pg) && /^## Numbers$/m.test(pg), "headings: " + JSON.stringify(pg));
    ok(/Sales were \*\*up\*\* and costs \*down\*\. See \[the report\]\(https:\/\/example\.org\/q3\)\./.test(pg), "bold, italic and the link");
    ok(/^- First point\n {2}- Detail\n1\. Step one$/m.test(pg), "nested bullets and a numbered list");
    ok(/\| Region \| Sales \|\n\| --- \| --- \|\n\| North \| 12 \|/.test(pg), "the table");
    ok(/!\[image\]\(data:image\/png;base64,/.test(pg), "the picture");
  });

  /* DXI-04: an Obsidian vault into ordinary pages: folders as parent pages, wikilinks (alias, heading) as page links, embedded
     images, front matter title and tags. */
  await T("DXI-04", async ({ p, ev, ok, wait }) => {
    await importFile(p, ev, wait, "vault.zip", zip([
      ["Vault/.obsidian/app.json", "{}"],
      ["Vault/Projects/Alpha.md", "---\ntitle: Project Alpha\ntags: [work, q4]\n---\nSee [[Beta|the beta]] and [[Beta#Plan]].\n\n![[pic.png]]"],
      ["Vault/Beta.md", "# Plan\n\nBack to [[Projects/Alpha]]."],
      ["Vault/attachments/pic.png", png],
    ]), "application/zip");
    const r = await ev(() => { const a = AFP.pages().find(x => x.title === "Project Alpha"), b = AFP.pages().find(x => x.title === "Beta"); const f = a && AFP.get(a.parentId); return { a: a && a.body, b: b && b.body, bid: b && b.id, aid: a && a.id, folder: f && f.title, zk: !!(a && a.zk) }; });
    ok(r.folder === "Projects" && !r.zk, "the note sits under a Projects page (an ordinary page, not a slip-box note)");
    ok(r.a.includes(`[[page:${r.bid}|the beta]]`) && r.a.includes(`[[page:${r.bid}#Plan|Beta]]`) && r.b.includes(`[[page:${r.aid}|Project Alpha]]`), "wikilinks became page links: " + JSON.stringify(r.a));
    ok(!/Tags:/.test(r.a) && await ev(id => (AFP.get(id).tags || []).join() === "work,q4", r.aid) && /!\[\]\(data:image\/png;base64,/.test(r.a), "front matter tags became doc tags (round-11 FULL-AFFINE N2) and the embedded image inlined");
  });

  /* DXI-05: More → Copy as Markdown. */
  await T("DXI-05", async ({ p, ev, ok }) => {
    const pid = await ev(() => { const pg = AFP.create({ title: "Memo", body: "Hello **there**" }); W9P.flush(); go("page-" + pg.id); return pg.id; }); await settle(p);
    await p.click('#viewBody [data-act="afp-more"]'); await settle(p); await p.click('#modalWrap [data-act="dxi-copymd"]'); await settle(p);
    ok(await ev(() => DX.copied === "# Memo\n\nHello **there**\n"), "the page is copied as Markdown");
  });
});
