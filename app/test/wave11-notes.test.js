/* Wave 11 notes, pure part (js/notes/note-text.js W11NCore): date formats, template variables, fuzzy matching, link targets,
   headings / sections / blocks. Test ids W11N-Uxx. Run: node test/wave11-notes.test.js */
"use strict";
const assert = require("node:assert");
const path = require("path");
const C = require(path.join(__dirname, "..", "js", "notes", "note-text.js"));
let n = 0; const t = (id, fn) => { fn(); n++; console.log("  ok - " + id); };

t("W11N-U01 formatDate tokens and [literal] text", () => {
  const d = new Date(2026, 0, 4, 15, 7, 9);
  assert.strictEqual(C.formatDate(d, "YYYY-MM-DD HH:mm:ss"), "2026-01-04 15:07:09");
  assert.strictEqual(C.formatDate(d, "YY/M/D h:mm a"), "26/1/4 3:07 pm");
  assert.strictEqual(C.formatDate(d, "dddd D MMMM YYYY", "en"), "Sunday 4 January 2026");
  assert.strictEqual(C.formatDate(d, "ddd MMM [week] ww"), "Sun Jan week 01");
  assert.strictEqual(C.formatDate(new Date(2026, 11, 31), "ww"), "53");
  assert.strictEqual(C.formatDate(new Date("x"), "YYYY"), "");
});
t("W11N-U02 expand: variables, one cursor, unknown names kept", () => {
  const r = C.expand("# {{title}}\n{{ID}} {{date}} {{time}} {{date:D.M.YY}} {{time:h A}}\n{{cursor}}x{{cursor}} {{foo}}", { date: new Date(2026, 10, 17, 8, 30), title: "T", id: "42" });
  assert.strictEqual(r.text, "# T\n42 2026-11-17 08:30 17.11.26 8 AM\nx {{foo}}");
  assert.strictEqual(r.cursor, r.text.indexOf("x"));
  assert.strictEqual(r.marked.replace(C.CUR, "|"), "# T\n42 2026-11-17 08:30 17.11.26 8 AM\n|x {{foo}}");
  assert.strictEqual(C.expand("no vars").cursor, -1);
});
t("W11N-U03 fuzzy: prefix > word start > substring > subsequence; scattered letters do not match", () => {
  const s = q => C.fuzzy(q, "Supplier contacts");
  assert.ok(s("sup") > s("con") && s("con") > s("ppl") && s("ppl") > s("sppl") && s("sppl") > 0);
  assert.strictEqual(C.fuzzy("brand new", "Luhmann's slip box"), -1);
  assert.ok(C.fuzzy("zettel", "Zettelkästen") > 0 && C.fuzzy("kasten", "Zettelkästen") > 0, "diacritics fold");
  assert.strictEqual(C.fuzzy("", "x"), 1);
});
t("W11N-U04 splitTarget", () => {
  assert.deepStrictEqual(C.splitTarget("Note#Heading|shown"), { base: "Note", heading: "Heading", block: "", alias: "shown", frag: "Heading" });
  assert.deepStrictEqual(C.splitTarget("202611171000 Title#^ab12cd"), { base: "202611171000 Title", heading: "", block: "ab12cd", alias: "", frag: "^ab12cd" });
  assert.deepStrictEqual(C.splitTarget("page:pg1#A#B|T"), { base: "page:pg1", heading: "B", block: "", alias: "T", frag: "A#B" });
  assert.strictEqual(C.splitTarget("#Local").base, "");
});
const BODY = "Intro ^intro1\n\n## Why it *matters* <!-- align:center -->\n\nBecause.\n\n### Detail\n\nMore\n\n```\n## not a heading\n```\n\n## Next\n\n- item one ^item01\n  - child\n- item two\n\nLine a\nline b ^para01";
t("W11N-U05 headings and sections (code skipped, sub-headings included, marks / comments ignored)", () => {
  assert.deepStrictEqual(C.headingsOf(BODY).map(h => h.level + h.text), ["2Why it matters", "3Detail", "2Next"]);
  assert.strictEqual(C.sectionOf(BODY, "why it matters"), "## Why it *matters* <!-- align:center -->\n\nBecause.\n\n### Detail\n\nMore\n\n```\n## not a heading\n```");
  assert.strictEqual(C.sectionOf(BODY, "Detail"), "### Detail\n\nMore\n\n```\n## not a heading\n```");
  assert.strictEqual(C.sectionOf(BODY, "Missing"), null);
});
t("W11N-U06 blocks: list items bring children, paragraphs span lines, ids stripped; addBid", () => {
  assert.strictEqual(C.blockOf(BODY, "item01"), "- item one\n  - child");
  assert.strictEqual(C.blockOf(BODY, "para01"), "Line a\nline b");
  assert.strictEqual(C.blockOf(BODY, "intro1"), "Intro");
  assert.strictEqual(C.blockOf(BODY, "nope00"), null);
  const bs = C.blocksOf(BODY); assert.deepStrictEqual(bs.filter(b => b.bid).map(b => b.bid), ["intro1", "item01", "para01"]);
  const two = bs.find(b => b.text === "item two"); assert.ok(two && !two.bid);
  assert.ok(/- item two \^zz9911$/m.test(C.addBid(BODY, two.line, "zz9911")));
  assert.strictEqual(C.addBid("a ^abcd12", 0, "zz9911"), "a ^abcd12", "a block keeps its id");
});
console.log(`\nAll ${n} unit tests passed`);
