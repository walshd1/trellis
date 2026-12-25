/* js/plane/home-analytics.js pure parts (Plane gap 8): the X × segment analytics table and the XLSX writer. Ids PLB-8x.
   Run: node test/home-analytics.test.js */
"use strict";
const assert = require("node:assert");
const PLH = require("../js/plane/home-analytics.js");
const Zip = require("../js/io/zip.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };

ok("PLB-80 segment table: rows per X key, cells per segment, totals count each item once; a multi-valued segment counts in each cell", () => {
  const tasks = [{ g: "a", p: [1] }, { g: "a", p: [2] }, { g: "b", p: [1, 2] }];
  const keys = (t, ax) => (ax === "g" ? [[t.g, t.g.toUpperCase()]] : t.p.map(v => ["p" + v, "P" + v]));
  const tb = PLH.segmentTable(tasks, keys, "g", "p", () => 1);
  assert.deepStrictEqual(tb.rows.map(r => [r.key, r.total, r.cells]), [["a", 2, { p1: 1, p2: 1 }], ["b", 1, { p1: 1, p2: 1 }]]);
  assert.deepStrictEqual(tb.cols.map(c => c.label), ["P1", "P2"]);
  const flat = PLH.segmentTable(tasks, keys, "g", "", t => t.p.length);
  assert.deepStrictEqual(flat.rows.map(r => r.total), [2, 2]);
});

ok("PLB-81 XLSX: a valid package (content types, workbook, sheet) with numbers as numbers and escaped strings", () => {
  const files = PLH.xlsxFiles([["State", "Count"], ["In <Progress> & co", 3], ["Done", 5]], "Analytics");
  const zip = Zip.write(files);
  const names = Zip.entries(zip).map(e => e.name).sort();
  assert.deepStrictEqual(names, ["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]);
  const sheet = files.find(f => f.name.endsWith("sheet1.xml")).data;
  assert.ok(sheet.includes('<c r="B2"><v>3</v></c>') && sheet.includes("In &lt;Progress&gt; &amp; co") && sheet.includes('r="A3"'));
  globalThis.Importers = require("../js/io/importers.js"); // the CSV writer the export shares (the app loads its Lazy group first)
  assert.strictEqual(PLH.csvOf([["a,b", 1], ["=1+1", -2]]), '"a,b",1\r\n\'=1+1,-2\r\n');
});

console.log(`home-analytics.test.js: ${n} checks passed`);
