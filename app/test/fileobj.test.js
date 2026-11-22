/* lib/fileobj.js: the Files library index over attachment lists (no copies), file records, uses / backlinks, kinds,
   filter and sort (CONTRACT.md "Files as objects"). Run: node app/test/fileobj.test.js */
"use strict";
const assert = require("node:assert");
const F = require("../lib/fileobj.js");
let n = 0;
const ok = (name, fn) => { fn(); n++; console.log("  ok - " + name); };
const att = (id, name, type, size, extra) => Object.assign({ id, name, type, size, addedAt: 1000 + size }, extra || {});

const data = () => ({
  tasks: {
    t1: { id: "t1", title: "Report", attachments: [att("a1", "chart.png", "image/png", 300), att("a2", "notes.txt", "text/plain", 20)], notes: "" },
    t2: { id: "t2", title: "Gone", deletedAt: 5, attachments: [att("a9", "old.pdf", "application/pdf", 9)] },
    t3: { id: "t3", title: "Uses chart", notes: "See ![c](attachment:a1)", cf: { f1: [{ id: "x", name: "s.mp3", url: "att:a3" }] } },
  },
  projects: { p1: { id: "p1", name: "Launch", attachments: [att("a3", "song.mp3", "audio/mpeg", 4000)], workspaceId: "spX" } },
  pages: {
    g1: { id: "g1", title: "Board", body: "", edgeless: [{ id: "e1", type: "image", att: "a2" }] },
    g2: { id: "g2", title: "Doc", body: "<img data-att=\"a1\">" },
    fo1: { id: "fo-a1", otype: "file", att: "a1", title: "Chart (final)", tags: ["q4", 3] },
    fo4: { id: "fo-a4", otype: "file", att: "a4", title: "", createdAt: 77, attachments: [att("a4", "clip.mp4", "video/mp4", 50, { addedAt: 0 })] },
    gx: { id: "gx", title: "Trashed", deletedAt: 1, body: "attachment:a2" },
  },
});

ok("FOU-01 kinds for previews", () => {
  assert.deepStrictEqual(["image/png", "application/pdf", "audio/ogg", "video/webm", "text/markdown", "application/json", "application/zip", ""].map(t => F.kindOf(t, "")),
    ["image", "pdf", "audio", "video", "text", "text", "other", "other"]);
  assert.strictEqual(F.kindOf("", "a.PDF"), "pdf"); assert.strictEqual(F.kindOf("application/octet-stream", "x.csv"), "text"); assert.strictEqual(F.recId("a1"), "fo-a1");
});
ok("FOU-02 index: every attachment of a live task, project or page, once; trashed owners left out; nothing copied", () => {
  const d = data(); const list = F.index(d);
  assert.deepStrictEqual(list.map(e => e.id).sort(), ["a1", "a2", "a3", "a4"]);
  const a1 = list.find(e => e.id === "a1");
  assert.strictEqual(a1.att, d.tasks.t1.attachments[0], "the entry points at the attachment itself");
  assert.deepStrictEqual(a1.owner, { coll: "tasks", id: "t1" }); assert.strictEqual(a1.kind, "image"); assert.strictEqual(a1.size, 300);
  assert.strictEqual(list.find(e => e.id === "a3").ws, "spX", "the owner's workspace (shared space)");
});
ok("FOU-03 file records: name and tags from the record; a file added in the library is its own holder", () => {
  const list = F.index(data()); const a1 = list.find(e => e.id === "a1"); const a4 = list.find(e => e.id === "a4");
  assert.strictEqual(a1.name, "Chart (final)"); assert.deepStrictEqual(a1.tags, ["q4"]); assert.strictEqual(a1.rec.id, "fo-a1");
  assert.strictEqual(a4.owner, null); assert.strictEqual(a4.name, "clip.mp4"); assert.strictEqual(a4.addedAt, 77); assert.deepStrictEqual(a4.uses, []);
  assert.deepStrictEqual(a4.holders, [{ coll: "pages", id: "fo-a4" }]);
});
ok("FOU-04 uses (backlinks): the holder, text references, property values and whiteboard images; not trashed records", () => {
  const list = F.index(data()); const u = id => list.find(e => e.id === id).uses.map(x => x.coll + ":" + x.id + ":" + x.how).sort();
  assert.deepStrictEqual(u("a1"), ["pages:g2:linked", "tasks:t1:attached", "tasks:t3:linked"]);
  assert.deepStrictEqual(u("a2"), ["pages:g1:linked", "tasks:t1:attached"]);
  assert.deepStrictEqual(u("a3"), ["projects:p1:attached", "tasks:t3:linked"]);
});
ok("FOU-05 one attachment held by two records: both are holders and uses", () => {
  const d = data(); d.projects.p2 = { id: "p2", name: "Copy", attachments: [Object.assign({}, d.tasks.t1.attachments[0])] };
  const a1 = F.index(d).find(e => e.id === "a1");
  assert.deepStrictEqual(a1.holders.map(h => h.id), ["t1", "p2"]); assert.ok(a1.uses.some(x => x.id === "p2" && x.how === "attached"));
});
ok("FOU-06 filter by name, kind and tag; sort by name, size, date and uses", () => {
  const list = F.index(data());
  assert.deepStrictEqual(F.filter(list, { q: "CHART" }).map(e => e.id), ["a1"]);
  assert.deepStrictEqual(F.filter(list, { kind: "audio" }).map(e => e.id), ["a3"]);
  assert.deepStrictEqual(F.filter(list, { tag: "q4" }).map(e => e.id), ["a1"]);
  assert.deepStrictEqual(F.sortBy(list, "size", -1).map(e => e.id), ["a3", "a1", "a4", "a2"]);
  assert.deepStrictEqual(F.sortBy(list, "name", 1).map(e => e.name), ["Chart (final)", "clip.mp4", "notes.txt", "song.mp3"]);
  assert.strictEqual(F.sortBy(list, "uses", -1)[0].id, "a1");
});
console.log(`fileobj.test.js: ${n} checks passed`);
