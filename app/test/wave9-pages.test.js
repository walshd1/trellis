/* Wave 9 builder B unit tests (W9P-Uxx): page merge units and block-level merge (js/sync/sync.js), the pages collection in the
   storage backends (js/core/storage.js) and the built-in PDF writer (js/io/pdf-writer.js). Run: node test/wave9-pages.test.js */
"use strict";
const assert = require("node:assert");
let n = 0; const ok = (c, m) => { n++; assert.ok(c, m); console.log("  ok - " + m); };
const LS = {}; global.localStorage = { getItem: k => (k in LS ? LS[k] : null), setItem: (k, v) => { LS[k] = String(v); }, removeItem: k => { delete LS[k]; } };
const TSY = require("../js/sync/sync.js");
const TS = require("../js/core/storage.js");
const W9 = require("../js/io/pdf-writer.js");

(async () => {
  /* W9P-U01: merge units */
  const body = "# Title ^ab12\n\nPara one\nline two\n\n- a\n- b\n  more\n- c ^x1234\n\n```js\ncode\n\nstill code\n```\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\n<details>\n<summary>More</summary>\n\nhidden\n\n</details>\n\nlast";
  const us = TSY.pageUnits(body);
  ok(TSY.joinUnits(us) === body, "W9P-U01: splitting a page into merge units and joining them gives the body back");
  ok(us[0].id === "bab12" && us.find(u => u.id === "bx1234").md === "- c ^x1234", "W9P-U01: ` ^id` blocks are identified by their block id");
  ok(us.some(u => u.md.startsWith("```js") && u.md.endsWith("```")) && us.some(u => u.md.startsWith("<details>")) && us.filter(u => /^- /.test(u.md)).length === 3, "W9P-U01: code fences and toggles stay one unit; each list item is a unit");
  ok(TSY.pageUnits("same\n\nsame").map(u => u.id).join() !== TSY.pageUnits("same").map(u => u.id).join() + "," + TSY.pageUnits("same").map(u => u.id).join(), "W9P-U01: repeated blocks get distinct ids (occurrence number)");

  /* W9P-U02: block-level merge */
  const base = "# Plan\n\nIntro text\n\n- one\n- two\n\nOutro";
  const p0 = { id: "pg1", title: "Plan", body: base, createdAt: 1000, updatedAt: 1000, deletedAt: null };
  const edit = (b, at, extra = {}) => Object.assign({}, p0, extra, { body: b, updatedAt: at, blk: TSY.stampPageBlocks(base, b, {}, at) });
  const A = edit(base.replace("Intro text", "Intro edited on A"), 3000, { title: "Plan (A)" });
  const B = edit(base.replace("- two", "- two\n- three from B").replace("Outro", "Outro by B"), 2000);
  const m1 = TSY.mergeSnapshots({ pages: { pg1: A } }, { pages: { pg1: B } }, { now: 9000 }).snapshot.pages.pg1;
  const m2 = TSY.mergeSnapshots({ pages: { pg1: B } }, { pages: { pg1: A } }, { now: 9000 }).snapshot.pages.pg1;
  ok(/Intro edited on A/.test(m1.body) && /three from B/.test(m1.body) && /Outro by B/.test(m1.body) && !/Intro text/.test(m1.body), "W9P-U02: two devices editing different blocks of one page both keep their edits: " + JSON.stringify(m1.body));
  ok(JSON.stringify(m1) === JSON.stringify(m2), "W9P-U02: the merge is symmetric (every device converges on the same page)");
  ok(m1.title === "Plan (A)" && m1.updatedAt === 3000, "W9P-U02: other fields come from the newer copy");
  const C = edit(base.replace("Intro text", "Intro rewritten on C"), 2500);
  const m3 = TSY.mergeSnapshots({ pages: { pg1: A } }, { pages: { pg1: C } }, { now: 9000 }).snapshot.pages.pg1;
  ok(m3.body === A.body, "W9P-U02: the same block rewritten on both devices falls back to the newest whole page");
  const D = edit(base.replace("\n\nOutro", ""), 3000);
  ok(!/Outro/.test(TSY.mergeSnapshots({ pages: { pg1: D } }, { pages: { pg1: p0 } }, { now: 9000 }).snapshot.pages.pg1.body), "W9P-U02: a block deleted on one device stays deleted when merged with an older copy");
  ok(TSY.mergeSnapshots({ pages: { pg1: Object.assign({}, p0, { body: "x", updatedAt: 5 }) } }, { pages: { pg1: Object.assign({}, p0, { body: "y", updatedAt: 6 }) } }, { now: 9000 }).snapshot.pages.pg1.body === "y", "W9P-U02: copies without block stamps keep the newest whole page");
  const ib = "Alpha ^aaaa11\n\nBeta ^bbbb22";
  const X = Object.assign({}, p0, { body: "Alpha changed ^aaaa11\n\nBeta ^bbbb22", updatedAt: 4000, blk: TSY.stampPageBlocks(ib, "Alpha changed ^aaaa11\n\nBeta ^bbbb22", {}, 4000) });
  const Y = Object.assign({}, p0, { body: "Alpha ^aaaa11\n\nBeta later ^bbbb22", updatedAt: 3000, blk: TSY.stampPageBlocks(ib, "Alpha ^aaaa11\n\nBeta later ^bbbb22", {}, 3000) });
  ok(TSY.mergeSnapshots({ pages: { pg1: X } }, { pages: { pg1: Y } }, { now: 9000 }).snapshot.pages.pg1.body === "Alpha changed ^aaaa11\n\nBeta later ^bbbb22", "W9P-U02: blocks with ` ^id` merge by id (each side's edited block kept)");

  /* W9P-U03: snapshots, apply plans and tombstones */
  const snap = TSY.buildSnapshotFrom({ tasks: {}, projects: {}, pages: { pg1: p0 }, settings: {} }, { deviceId: "A" }, 5000).snapshot;
  ok(snap.pages && snap.pages.pg1 && snap.pages.pg1.body === base, "W9P-U03: snapshots carry the pages collection");
  const plan = TSY.planApply({ tasks: {}, projects: {}, pages: { gone: { id: "gone" } } }, { tasks: {}, projects: {}, pages: { pg1: p0 }, tombstones: { gone: 7 } });
  ok(plan.putPages.length === 1 && plan.delPages.length === 1 && plan.delPages[0][1] === 7, "W9P-U03: apply plans put and delete pages");
  const tm = TSY.mergeSnapshots({ pages: { pg1: p0 } }, { pages: {}, tombstones: { pg1: 999999 } }, { now: 1000000 }).snapshot;
  ok(!tm.pages.pg1 && tm.tombstones.pg1, "W9P-U03: a purged page's tombstone removes older copies");
  ok(TSY.parseSnapshot({ format: "trellis-sync", version: 1, tasks: {} }).pages && TSY.SYNC_KEYS.includes("pages"), "W9P-U03: snapshots without pages parse; the legacy settings.pages key still syncs (for the migration)");

  /* W9P-U04: storage backends store pages */
  const ls = TS.LocalStorageStorage({ getState: () => ({ tasks: {}, projects: {}, pages: { pg1: p0 }, settings: {} }) });
  ls.putPage(p0); ls.flush();
  ok((await TS.LocalStorageStorage().init()).pages.pg1.title === "Plan", "W9P-U04: localStorage backend saves and loads pages");
  const dt = Date.now(); ls.deletePage("pgX", dt);
  ok(TS.meta.get("tombstones", {}).pgX === dt, "W9P-U04: deleting a page records a tombstone");
  const remote = { tasks: {}, projects: {}, pages: { pg9: { id: "pg9", title: "Remote page", updatedAt: 5 } } }; const writes = [];
  const docRef = (path, coll, id) => ({ path, set: d => { writes.push(["set", path]); if (coll) coll[id] = d; return Promise.resolve(); }, delete: () => { writes.push(["del", path]); if (coll) delete coll[id]; return Promise.resolve(); } });
  const col = (base2, coll) => ({ doc: id => docRef(base2 + "/" + id, coll, id), onSnapshot: cb => setTimeout(() => cb({ docs: Object.keys(coll).map(id => ({ id, data: () => coll[id] })) }), 0) });
  const db = { doc: path => (path.endsWith("/ws") ? { collection: name => col(path + "/" + name, remote[name]) } : Object.assign(docRef(path), { onSnapshot: cb => setTimeout(() => cb({ exists: false }), 0) })) };
  const cs = TS.ClaudeDbStorage({ db, uid: "w9" }); const st = await cs.init();
  ok(st.pages.pg9 && st.pages.pg9.title === "Remote page", "W9P-U04: claude.ai db backend loads the pages collection");
  cs.putPage({ id: "pg10", title: "New", updatedAt: 9 }); await new Promise(r => setTimeout(r, 5));
  ok(writes.some(w => w[0] === "set" && /ws\/pages\/pg10$/.test(w[1])) && remote.pages.pg10, "W9P-U04: and writes pages to ws/pages");
  const db2 = { doc: path => (path.endsWith("/ws") ? { collection: name => (name === "pages" ? { doc: id => docRef("x/" + id), onSnapshot: (cb, err) => setTimeout(() => err(new Error("no such collection")), 0) } : col(path + "/" + name, remote[name])) } : Object.assign(docRef(path), { onSnapshot: cb => setTimeout(() => cb({ exists: false }), 0) })) };
  const st2 = await TS.ClaudeDbStorage({ db: db2, uid: "w9b" }).init();
  ok(st2 && st2.pages && !Object.keys(st2.pages).length, "W9P-U04: a db without the pages collection still loads (pages empty)");

  /* W9P-U05: PDF writer */
  const PDF = W9.PDF;
  const long = Array.from({ length: 140 }, (_, i) => `Paragraph ${i + 1} with **bold** text, *italic* text and \`code\`.`).join("\n\n");
  const r = PDF.build("Meeting “notes”", "# Agenda\n\n- [x] done item\n- open item\n\n> a quote\n\n```\nconst x = 1;\n```\n\n" + long + "\n\nParty 🎉 time ^abcd12\n\n[[page:pgA|Linked page]]", { titleOf: id => (id === "pgA" ? "Linked page" : "") });
  const s = Buffer.from(r.bytes).toString("latin1");
  ok(s.startsWith("%PDF-1.4") && s.trimEnd().endsWith("%%EOF"), "W9P-U05: writes a PDF file");
  const xref = +/startxref\n(\d+)/.exec(s)[1]; const lines = s.slice(xref).split("\n"); const count = +lines[1].split(" ")[1];
  let offsOk = true; for (let i = 1; i < count; i++) { const off = +lines[2 + i].slice(0, 10); if (!s.startsWith(i + " 0 obj", off)) offsOk = false; }
  ok(offsOk && /\/Type \/Catalog/.test(s), "W9P-U05: the cross-reference table points at every object");
  ok(r.pages >= 3 && new RegExp(`/Count ${r.pages}`).test(s) && s.includes(`(${r.pages} / ${r.pages})`), "W9P-U05: long pages flow onto several A4 pages with page numbers (" + r.pages + ")");
  ok(s.includes("\x93notes\x94") && s.includes("/Helvetica-Bold") && s.includes("/Courier") && s.includes("(Linked page)") && !s.includes("^abcd12") && r.bad.length === 0, "W9P-U05: WinAnsi quotes, bold / code fonts, page mentions as text; emoji and block ids left out");
  const ru = PDF.build("Заметки", "Привет мир");
  ok(ru.bad.length > 0, "W9P-U05: text the standard fonts can't draw is reported (the app then opens the print dialog)");
  const words = PDF.blocks("## Head\n\n1. first\n   - nested\n\n---\n\n| a | b |\n| --- | --- |\n| 1 | 2 |");
  ok(words[0].k === "h" && words[0].level === 2 && words[1].k === "li" && words[1].mark === "1." && words[2].level === 1 && words[3].k === "hr" && words.filter(b => b.table).length === 2, "W9P-U05: Markdown blocks: headings, numbered and nested lists, rules, tables");

  console.log(`\n${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
