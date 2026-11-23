/* node desktop/src-tauri/testdata/regenerate.js — the app's own files, passed through clean() exactly as js/platform/platform.js does before office_convert. office.rs tests check that check_package accepts every one. */
const W = require("path").join(__dirname, "../../..");
const fs = require("fs"), path = require("path");
const D = require(W + "/app/lib/docmodel.js"), O = require(W + "/app/lib/odf.js");
const { readZip } = require(W + "/app/test/odf-check.js");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAAABJRU5ErkJggg==", "base64");
const MD = "# Report\n\nSome **bold**, *it*, a [link](https://example.com/?a=1&b=2) and `code`.\n\n- a\n  - b\n- [x] done\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> [!NOTE] Note\n> body\n\n![pic|50%](attachment:img1)\n\nA note[^n].\n\n[^n]: foot";
const doc = D.fromMarkdown(MD, { title: "Report", author: "Trellis" });
const out = path.join(W, "desktop/src-tauri/testdata"); fs.mkdirSync(out, { recursive: true });
const files = {
  "trellis.odt": O.odt(doc, { images: { "attachment:img1": { bytes: PNG, type: "image/png" } }, date: new Date(Date.UTC(2026, 0, 2)) }),
  "trellis.ods": O.ods(D.sheetModel({ title: "Tasks", sheets: [{ name: "Inbox", columns: [{ label: "Task" }, { label: "Due", type: "date" }, { label: "Est", type: "number" }, { label: "Done", type: "bool" }], rows: [["Write", "2026-11-18", 2, false], ["=HYPERLINK(\"http://evil.example\")", "2026-11-19", 1, true]], filter: true }] }), { date: new Date(Date.UTC(2026, 0, 2)) }),
  "trellis.odp": O.odp(D.slideModel({ title: "Deck", slides: [{ title: "One", bullets: ["a", { text: "b", level: 1 }], notes: "say", image: { bytes: PNG } }, { title: "Two", bullets: ["c"] }] }), { date: new Date(Date.UTC(2026, 0, 2)) }),
};
for (const [n, bytes] of Object.entries(files)) {
  const cleaned = O.clean(readZip(bytes).map(e => ({ name: e.name, data: e.data })));
  if (cleaned.stripped) throw new Error(n + " stripped " + cleaned.stripped);
  fs.writeFileSync(path.join(out, n), D.zip(cleaned.files, { date: new Date(Date.UTC(2026, 0, 2)) }));
  console.log(n, fs.statSync(path.join(out, n)).size);
}
