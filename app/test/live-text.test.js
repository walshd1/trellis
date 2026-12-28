/* Live character merge of one block, done by Yjs (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7): app/lib/live-text.js
   over app/lib/yjs.js. Loaded by nothing; run by scripts/run-tests.js --unit.
   LVT-01 property: 600 seeded rounds of three sites editing one block concurrently (inserts and deletes at random places,
          some ops seen before the next edit, most not), every op then delivered to every site in a random order with
          duplicates: the three texts are identical, and equal to applying the ops in the order they were made
   LVT-02 idempotent: applying every op again changes nothing (all "dup"); a delete applied twice is a no-op
   LVT-03 commutation: concurrent insert/insert, insert/delete and delete/delete pairs give the same text in either order;
          one person's word is never interleaved with another's typed at the same place
   LVT-04 out of order: a delete of characters not known yet waits and applies when their insert arrives; an insert after an
          unknown character waits too; the bytes waiting are bounded ("full" past 65,536)
   LVT-05 relPos: a position keeps its characters across remote inserts and deletes around and at it; a deleted character
          resolves to where it was; start and end positions; a position this document cannot place gives null
   LVT-06 malformed ops are refused ("bad") without throwing and without changing the text; random bytes and every
          one-byte change of a real op either are refused or still pass every check
   LVT-07 what an op may hold: only plain text of the block's text; never typed as the base, never a map, another text,
          a format or an embed; at most 1,024 characters, 64 delete ranges and 4,096 bytes, each bound exactly; the form
          used before Yjs ({i, o, x}, {d}) is refused
   LVT-08 snapshot / load: another site loads a snapshot and converges with later ops; text removed since is still held;
          malformed snapshots, the old form, one that names characters it lacks and one over the limits are refused
   LVT-09 speed: 20,000 ops applied in order, a snapshot and its load, and typing at the end of that block stay well
          under the budget
   LVT-10 diff: common prefix and suffix, never splitting a surrogate pair
   LVT-11 joinMerge: an older copy adds nothing; a copy with text the session never had keeps it in place (and its ops bring
          the others along); a different paragraph is refused; an empty copy removes nothing; allow, chunk, MAX_CELLS;
          property: no character of the copy and none of the session's text is lost
   LVT-12 same-position typing in one session, keystroke by keystroke in any delivery order: both words stay whole
   LVT-13 same-position typing from two sessions (one gives way, joinMerge own): both words whole, no letter lost
   LVT-14 the limits at exactly their values: characters, characters with the deleted ones, items; apply answers "full"
   LVT-15 two-unit characters: a lone half becomes U+FFFD on every site, an insert is never cut inside one, and an edit
          placed inside one moves to its edge
   LVT-16 a session's own log: a new document of the same site that takes its own earlier ops keeps its client id, types
          on after them, and converges with the others
   LVT-17 typeAfter / insertAfter / removeIds: after a known character, after a removed one, at the start, in pieces; an
          unknown id is refused; ids removed once are skipped the second time
   LVT-18 the same base on every member: two devices' documents of one base are byte for byte the same state, and a plain
          Yjs document that takes the ops holds the same text
   Run: node app/test/live-text.test.js */
"use strict";
const assert = require("node:assert");
const LT = require("../lib/live-text.js");
const Y = require("../lib/yjs.js");

let n = 0;
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
/** A small seeded PRNG (mulberry32). */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ALPHA = [..."abcdefghijklmnopqrstuvwxyz ABCDE.,é😀"];
function word(r, max) { let s = ""; const k = 1 + Math.floor(r() * max); for (let i = 0; i < k; i++) s += ALPHA[Math.floor(r() * ALPHA.length)]; return s; }
function shuffle(r, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const clone = o => JSON.parse(JSON.stringify(o));
const L = LT.LIMITS;
const b64 = u => Buffer.from(u).toString("base64");
/** An op made with Yjs directly (client 7 unless fn sets another): what a hostile or broken member could send. */
function raw(fn) { const d = new Y.Doc({ gc: false }); d.clientID = 7; const us = []; d.on("update", u => us.push(u)); fn(d); return { u: b64(us.length === 1 ? us[0] : Y.mergeUpdates(us)) }; }
/** The id of the last character a document's own site typed. */
const lastOwn = d => [d.site, d.stats().clock - 1];

/** One round: three sites, random concurrent edits; returns {docs, all (ops in creation order), base}. */
function round(seed) {
  const r = rng(seed);
  const base = r() < 0.2 ? "" : word(r, 30);
  const sites = ["a" + seed.toString(36), "b" + seed.toString(36), "c" + seed.toString(36)];
  const docs = sites.map(s => LT.create(s, base));
  const all = []; const seen = docs.map(() => 0); // how many of `all` each site has applied (a prefix: a peer that is up to date)
  const steps = 4 + Math.floor(r() * 14);
  for (let k = 0; k < steps; k++) {
    const i = Math.floor(r() * 3), d = docs[i];
    if (r() < 0.3) { for (; seen[i] < all.length; seen[i]++) d.apply(clone(all[seen[i]])); } // sometimes catch up first, mostly not
    const len = d.length(); let ops;
    if (len && r() < 0.35) { const p = Math.floor(r() * len); ops = d.edit(p, 1 + Math.floor(r() * Math.min(6, len - p)), r() < 0.3 ? word(r, 4) : ""); }
    else ops = d.edit(Math.floor(r() * (len + 1)), 0, word(r, 6));
    all.push(...ops.map(clone));
  }
  return { docs, all, base, sites, r };
}

ok("LVT-01 600 rounds of three concurrent sites converge under any delivery order with duplicates", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const { docs, all, base, r } = round(seed);
    for (const d of docs) { const list = shuffle(r, all.concat(all.slice(0, 3)).map(clone)); for (const o of list) assert.notStrictEqual(d.apply(o), "bad"); assert.strictEqual(d.stats().waiting, 0); }
    const ref = LT.create("ref", base); for (const o of all) assert.ok(["ok", "dup"].includes(ref.apply(clone(o))), "in the order made, nothing waits");
    for (const d of docs) assert.strictEqual(d.text(), ref.text(), "seed " + seed);
  }
});

ok("LVT-02 applying the ops again changes nothing", () => {
  for (let seed = 700; seed < 760; seed++) {
    const { docs, all } = round(seed); const d = docs[0]; d.applyAll(all.map(clone)); const t = d.text(), st = JSON.stringify(d.stats());
    const res = d.applyAll(all.map(clone)); assert.strictEqual(res.dup, all.length, JSON.stringify(res)); assert.strictEqual(d.text(), t); assert.strictEqual(JSON.stringify(d.stats()), st);
  }
  const a = LT.create("a", "hello"), b = LT.create("b", "hello"); const del = a.remove(1, 3);
  assert.strictEqual(b.apply(clone(del[0])), "ok"); assert.strictEqual(b.apply(clone(del[0])), "dup"); assert.strictEqual(b.text(), "ho");
  assert.strictEqual(a.apply(clone(del[0])), "dup", "its own op is known already");
});

ok("LVT-03 concurrent pairs commute; words typed at the same place are not interleaved", () => {
  const r = rng(77);
  for (let k = 0; k < 400; k++) {
    const base = word(r, 20); const a = LT.create("a", base), b = LT.create("b", base); const len = a.length();
    const mk = d => { if (len && r() < 0.5) { const p = Math.floor(r() * len); return d.edit(p, 1 + Math.floor(r() * Math.min(4, len - p)), ""); } return d.edit(Math.floor(r() * (len + 1)), 0, word(r, 5)); };
    const oa = mk(a), ob = mk(b);
    const x = LT.create("x", base), y = LT.create("y", base);
    oa.concat(ob).forEach(o => x.apply(clone(o))); ob.concat(oa).forEach(o => y.apply(clone(o)));
    assert.strictEqual(x.text(), y.text(), "pair " + k);
  }
  const a = LT.create("a", "Hi !"), b = LT.create("b", "Hi !");
  const oa = a.edit(3, 0, "Alice"), ob = b.edit(3, 0, "Bob");
  a.applyAll(clone(ob)); b.applyAll(clone(oa));
  assert.strictEqual(a.text(), b.text()); assert.ok(a.text() === "Hi AliceBob!" || a.text() === "Hi BobAlice!", a.text());
  // typed character by character too (each character its own op, in the same place): still not interleaved
  const c = LT.create("c", "[]"), d = LT.create("d", "[]"); const oc = [], od = [];
  for (let i = 0; i < 5; i++) { oc.push(...c.edit(1 + i, 0, "x")); od.push(...d.edit(1 + i, 0, "y")); }
  c.applyAll(clone(od)); d.applyAll(clone(oc));
  assert.strictEqual(c.text(), d.text()); assert.ok(/^\[(x{5}y{5}|y{5}x{5})\]$/.test(c.text()), c.text());
});

ok("LVT-04 out-of-order ops wait for the characters they name; the bytes waiting are bounded", () => {
  const a = LT.create("a", "base"); const i1 = a.insert(4, " one"), i2 = a.insert(8, " two"), del = a.remove(5, 3)[0];
  const b = LT.create("b", "base");
  assert.strictEqual(b.apply(clone(del)), "wait", "a delete of characters not known yet"); assert.strictEqual(b.text(), "base"); assert.ok(b.stats().waiting > 0);
  assert.strictEqual(b.apply(clone(i2)), "wait", "an insert after an unknown character"); assert.strictEqual(b.text(), "base");
  assert.strictEqual(b.apply(clone(i1)), "ok"); assert.strictEqual(b.text(), a.text()); assert.strictEqual(b.text(), "base  two"); assert.strictEqual(b.stats().waiting, 0);
  // a member that never gets the first op of a long run: what waits is bounded
  const src = LT.create("s", ""), c = LT.create("c", ""); src.insert(0, "x"); let res = "wait", sent = 0;
  for (let k = 0; k < 400 && res === "wait"; k++) { res = c.apply(src.insert(1, "y".repeat(1024))); src.remove(1, 1024); sent++; } // (removed again at the source, so the source stays small)
  assert.strictEqual(res, "full", "after " + sent + " ops"); assert.ok(sent > 32 && sent < 80, "about 64 KB: " + sent); assert.strictEqual(c.text(), ""); assert.ok(c.stats().dropped >= 1);
});

ok("LVT-05 relPos keeps its characters across remote inserts and deletes", () => {
  const a = LT.create("a", "hello world"), b = LT.create("b", "hello world");
  const before = a.relPos(6, -1), after = a.relPos(6, 1), start = a.relPos(0, -1), end = a.relPos(11, 1);
  a.applyAll(b.edit(0, 0, ">> ")); assert.strictEqual(a.posOf(before), 9); assert.strictEqual(a.posOf(after), 9); assert.strictEqual(a.posOf(start), 0); assert.strictEqual(a.posOf(end), a.length());
  a.applyAll(b.edit(9, 0, "big ")); // typed right at the position: "before" stays with the space, "after" moves with the w
  assert.strictEqual(a.text(), ">> hello big world"); assert.strictEqual(a.posOf(before), 9); assert.strictEqual(a.posOf(after), 13);
  a.applyAll(b.remove(8, 6)); // the space and "big w" go: both resolve to where their characters were
  assert.strictEqual(a.text(), ">> helloorld"); assert.strictEqual(a.posOf(before), 8); assert.strictEqual(a.posOf(after), 8);
  a.applyAll(b.edit(b.length(), 0, "!")); assert.strictEqual(a.posOf(end), a.length());
  for (const bad of [null, 5, {}, { p: null }, { p: { item: { client: 999, clock: 4 }, assoc: 0 } }, { p: { tname: "other", assoc: 0 } }]) assert.strictEqual(a.posOf(bad), null, JSON.stringify(bad));
  assert.deepStrictEqual(a.relPos(-5, -1), a.relPos(0, -1)); assert.deepStrictEqual(a.relPos(1e9, 1), a.relPos(a.length(), 1));
});

ok("LVT-06 malformed ops are refused without throwing", () => {
  const d = LT.create("a", "steady"); const good = LT.create("b", "steady").insert(3, "XYZ");
  const bad = [null, undefined, 0, "x", [], {}, { u: 5 }, { u: "" }, { u: "****" }, { u: "AAA" }, { u: "AAAA" }, { u: good.u.slice(0, -4) }, { u: good.u + "AAAA" }, { i: ["s", 1], o: null, x: "a" }, { d: [["s", 1, 1]] }, { u: "A".repeat(100000) }, { u: [good.u] }];
  for (const o of bad) { if (o && o.u === good.u + "AAAA") continue; assert.strictEqual(d.apply(o), "bad", String(JSON.stringify(o)).slice(0, 60)); assert.strictEqual(LT.validOp(o), null); }
  assert.strictEqual(d.text(), "steady"); assert.strictEqual(LT.validOps(bad), null); assert.strictEqual(LT.validOps("x"), null); assert.strictEqual(LT.validOps({ length: 0 }), null);
  assert.deepStrictEqual(LT.validOps([]), []); assert.deepStrictEqual(LT.validOps([Object.assign({ junk: "<b>" }, good)]), [{ u: good.u }], "a clean copy: only u");
  assert.deepStrictEqual(d.applyAll("x"), { ok: 0, dup: 0, wait: 0, bad: 1, full: 0 });
  // random bytes, and every one-byte change of a real op: refused, or still within every rule (then applying it never throws)
  const r = rng(5); let passed = 0;
  for (let k = 0; k < 3000; k++) { const u = new Uint8Array(1 + Math.floor(r() * 60)); for (let i = 0; i < u.length; i++) u[i] = Math.floor(r() * 256); const op = { u: b64(u) }; if (LT.validOp(op)) passed++; assert.ok(["ok", "dup", "wait", "bad", "full"].includes(d.apply(op))); }
  const bytes = Buffer.from(good.u, "base64");
  for (let i = 0; i < bytes.length; i++) for (const v of [0, 1, 0x7f, 0x80, 0xff, bytes[i] ^ 1]) { const m = Buffer.from(bytes); m[i] = v; const op = { u: m.toString("base64") }; const res = d.apply(op); assert.ok(["ok", "dup", "wait", "bad", "full"].includes(res)); if (!LT.validOp(op)) assert.strictEqual(res, "bad"); }
  assert.ok(passed < 3000, "random bytes are mostly refused");
  assert.strictEqual(typeof d.text(), "string"); assert.ok(d.length() <= L.MAX_CHARS);
});

ok("LVT-07 an op holds only plain text of the block, within the bounds, each exactly", () => {
  const T = d => d.getText("t");
  assert.ok(LT.validOp(raw(d => T(d).insert(0, "plain"))), "plain text of the block");
  assert.strictEqual(LT.validOp(raw(d => { d.clientID = 1; T(d).insert(0, "as the base"); })), null, "typed as the base client");
  assert.strictEqual(LT.validOp(raw(d => d.getMap("t").set("k", "v"))), null, "a map");
  assert.strictEqual(LT.validOp(raw(d => d.getText("other").insert(0, "x"))), null, "another text");
  assert.strictEqual(LT.validOp(raw(d => T(d).insert(0, "bold", { bold: true }))), null, "a format");
  assert.strictEqual(LT.validOp(raw(d => T(d).insertEmbed(0, { img: "x" }))), null, "an embed");
  assert.strictEqual(LT.validOp(raw(d => d.getArray("t").insert(0, [1, 2]))), null, "an array");
  // JSON content (the one place Yjs parses JSON from an update): refused, applied nowhere, and it sets nothing on Object.prototype
  // (written byte by byte: one client, one item of client 7 at clock 0, content kind 2 = JSON, parent the root "t", one value)
  const hostile = '{"__proto__": {"polluted": 1}, "constructor": {"prototype": {"polluted": 1}}}';
  const json = { u: b64(Buffer.concat([Buffer.from([1, 1, 7, 0, 2, 1, 1, 0x74, 1, hostile.length]), Buffer.from(hostile), Buffer.from([0])])) };
  assert.strictEqual(Y.decodeUpdate(Buffer.from(json.u, "base64")).structs[0].content.constructor, Y.ContentJSON, "Yjs reads it as JSON content");
  assert.strictEqual(LT.validOp(json), null, "JSON content"); const guard = LT.create("g", "safe"); assert.strictEqual(guard.apply(json), "bad"); assert.strictEqual(guard.text(), "safe"); assert.strictEqual({}.polluted, undefined);
  assert.strictEqual(LT.validOp(raw(d => d.getXmlFragment("t").insert(0, [new Y.XmlText("x")]))), null, "a nested type");
  assert.ok(LT.validOp(raw(d => T(d).insert(0, "x".repeat(L.MAX_INSERT)))), "exactly 1,024 characters");
  assert.strictEqual(LT.validOp(raw(d => T(d).insert(0, "x".repeat(L.MAX_INSERT + 1)))), null, "one more");
  assert.strictEqual(LT.validOp(raw(d => { T(d).insert(0, "x".repeat(600)); T(d).insert(0, "y".repeat(600)); })), null, "two items over the bound together");
  // delete ranges: a document of single characters typed by many clients, every second one removed
  const ranges = k => { const src = new Y.Doc({ gc: false }); src.clientID = 9; src.getText("t").insert(0, "ab".repeat(k)); const d = new Y.Doc({ gc: false }); Y.applyUpdate(d, Y.encodeStateAsUpdate(src)); d.clientID = 7; const us = []; d.on("update", u => us.push(u)); d.transact(() => { for (let i = k - 1; i >= 0; i--) d.getText("t").delete(2 * i, 1); }); return { u: b64(us[0]) }; };
  assert.ok(LT.validOp(ranges(L.MAX_RANGES)), "exactly 64 ranges"); assert.strictEqual(LT.validOp(ranges(L.MAX_RANGES + 1)), null, "65 ranges");
  // bytes: 1,024 three-byte characters are 3,072 bytes of text and pass; the base64 length bound is exact
  const three = raw(d => T(d).insert(0, "\u20ac".repeat(L.MAX_INSERT))); assert.ok(Buffer.from(three.u, "base64").length > 3072 && LT.validOp(three));
  const cap = Math.ceil(L.MAX_UPDATE / 3) * 4; assert.strictEqual(LT.validOp({ u: "A".repeat(cap + 4) }), null);
  assert.strictEqual(LT.validOp({ u: Buffer.from([0, 0]).toString("base64") }), null, "an update with nothing to do");
  assert.strictEqual(LT.validOp({ i: ["ab12", 7], o: ["0", 3], x: "hey" }), null, "the form before Yjs"); assert.strictEqual(LT.validOp({ d: [["0", 0, 2]] }), null);
  // what the document itself makes always passes
  const doc = LT.create("a", "some text here"); for (const op of doc.edit(2, 5, "X".repeat(3000), 256)) assert.deepStrictEqual(LT.validOp(op), op);
});

ok("LVT-08 snapshots: load and converge; malformed snapshots refused", () => {
  const a = LT.create("a", "The plan for today"); a.edit(8, 0, " quickly"); a.remove(0, 4); const snap = clone(a.snapshot());
  assert.strictEqual(snap.v, 2); const j = LT.load("j", snap); assert.strictEqual(j.text(), a.text());
  assert.ok(j.runs().some(r => r.d && r.t === "The "), "text removed since is still held: " + JSON.stringify(j.runs()));
  const later = a.edit(a.length(), 0, "!"); const mine = j.edit(0, 0, "Note: ");
  j.applyAll(clone(later)); a.applyAll(clone(mine)); assert.strictEqual(a.text(), j.text()); assert.strictEqual(a.text(), "Note: plan quickly for today!");
  const part = raw(d => { d.getText("t").insert(0, "x"); }), src = LT.create("s", ""); src.insert(0, "one"); const second = src.insert(3, "two");
  for (const bad of [null, "x", {}, { v: 1, k: 0, r: [["0", 0, 1, "x", 0]] }, { v: 2 }, { v: 2, u: 7 }, { v: 2, u: "***" }, { v: 2, u: b64(Buffer.from("not an update at all")) }, { v: 3, u: snap.u },
    { v: 2, u: raw(d => d.getMap("t").set("k", "v")).u }, { v: 2, u: raw(d => d.getText("x").insert(0, "a")).u }, { v: 2, u: second.u }]) assert.strictEqual(LT.load("z", bad), null, JSON.stringify(bad).slice(0, 70));
  assert.ok(LT.load("z", { v: 2, u: part.u }), "any complete plain-text state loads"); assert.strictEqual(LT.load("0", snap), null, "the base's name is nobody's site"); assert.strictEqual(LT.load("Not A Site", snap), null);
  const big = new Y.Doc({ gc: false }); big.clientID = 9; for (let k = 0; k < 9; k++) big.getText("t").insert(0, "x".repeat(8192)); // 73,728 visible characters
  assert.strictEqual(LT.load("z", { v: 2, u: b64(Y.encodeStateAsUpdate(big)) }), null, "over MAX_CHARS");
  const empty = LT.create("e", ""); assert.strictEqual(LT.load("z", clone(empty.snapshot())).text(), "");
});

ok("LVT-09 20,000 ops apply well within the budget", () => {
  const a = LT.create("a", ""); const ops = []; const r = rng(3);
  for (let k = 0; k < 20000 && ops.length < 20000; k++) { if (k % 5 === 4 && a.length() > 2) ops.push(...a.remove(Math.floor(r() * (a.length() - 1)), 1)); else ops.push(a.insert(Math.floor(r() * (a.length() + 1)), "w")); }
  const b = LT.create("b", ""); let t0 = Date.now(); for (const o of ops) b.apply(o); const applyMs = Date.now() - t0;
  assert.strictEqual(b.text(), a.text());
  t0 = Date.now(); const c = LT.load("c", clone(b.snapshot())); const snapMs = Date.now() - t0; assert.strictEqual(c.text(), a.text());
  t0 = Date.now(); for (let k = 0; k < 200; k++) c.insert(c.length(), "z"); const typeMs = Date.now() - t0;
  assert.ok(applyMs < 8000 && snapMs < 3000 && typeMs < 3000, `apply ${applyMs} ms, snapshot and load ${snapMs} ms, 200 keys ${typeMs} ms`);
});

ok("LVT-10 diff: one replacement, surrogate pairs kept whole", () => {
  assert.deepStrictEqual(LT.diff("hello world", "hello brave world"), { pos: 6, del: 0, ins: "brave " });
  assert.deepStrictEqual(LT.diff("abc", "abc"), { pos: 3, del: 0, ins: "" });
  assert.deepStrictEqual(LT.diff("abcdef", "abXef"), { pos: 2, del: 2, ins: "X" });
  assert.deepStrictEqual(LT.diff("", "x"), { pos: 0, del: 0, ins: "x" }); assert.deepStrictEqual(LT.diff("x", ""), { pos: 0, del: 1, ins: "" });
  assert.deepStrictEqual(LT.diff("a😀b", "a😁b"), { pos: 1, del: 2, ins: "😁" }, "the pair's shared first half is not kept");
  assert.deepStrictEqual(LT.diff("😀", "😀😀"), { pos: 2, del: 0, ins: "😀" });
  assert.deepStrictEqual(LT.diff("a\ud83d\ude00", "a\ud83e\ude00"), { pos: 1, del: 2, ins: "\ud83e\ude00" }, "nor its shared second half");
  for (const [x, y] of [["a\ud800\udc00", "a\udbff\udc00"], ["\ud800\udc00z", "\ud800\udfffz"]]) { const d = LT.diff(x, y); assert.strictEqual(d.del, 2); assert.strictEqual(d.ins.length, 2); }
});

ok("LVT-11 joinMerge: a member's own copy joins a session without losing characters", () => {
  // a late joiner whose copy is an older save of the session: nothing to add, the session's text wins
  const a = LT.create("a", "The plan for today");
  a.edit(8, 0, " quickly"); const saved = a.text(); a.edit(a.length(), 0, "!"); a.remove(0, 4);
  const j = LT.load("j", clone(a.snapshot())); let r = LT.joinMerge(j, saved, { minShare: 0.5 });
  assert.ok(r.ok); assert.deepStrictEqual(r.ops, [], "an older copy adds nothing: " + JSON.stringify(r.ops)); assert.strictEqual(j.text(), a.text());
  // a copy with text the session never had (an edit saved elsewhere): typed in at its place, the session's own text kept
  const k = LT.load("k", clone(a.snapshot())); r = LT.joinMerge(k, "The plan quickly for (Bob) today", { minShare: 0.5 });
  assert.ok(r.ok); assert.strictEqual(k.text(), "plan quickly for (Bob) today!", k.text()); assert.strictEqual(r.matched, 26);
  a.applyAll(clone(r.ops)); assert.strictEqual(a.text(), k.text(), "the ops bring the others along");
  // a different paragraph does not line up: refused, nothing changes
  const d = LT.load("d", clone(a.snapshot())); const before = d.text();
  r = LT.joinMerge(d, "Something else entirely, nothing in common", { minShare: 0.5 });
  assert.strictEqual(r.ok, false); assert.deepStrictEqual(r.ops, []); assert.strictEqual(d.text(), before);
  // allow: only some characters are carried over; chunk: typed in pieces
  const e = LT.create("e", "abc"); r = LT.joinMerge(e, "aXbYc", { allow: i => i === 1 }); assert.strictEqual(e.text(), "aXbc");
  const c = LT.create("c", "[]"); r = LT.joinMerge(c, "[0123456789]", { chunk: 4 }); assert.strictEqual(c.text(), "[0123456789]"); assert.strictEqual(r.ops.length, 3, "4 + 4 + 2");
  // empty document / empty copy / not a string
  const f = LT.create("f", ""); r = LT.joinMerge(f, "hello"); assert.strictEqual(f.text(), "hello");
  const g = LT.create("g", "keep me"); r = LT.joinMerge(g, ""); assert.strictEqual(g.text(), "keep me", "an empty copy removes nothing"); assert.deepStrictEqual(LT.joinMerge(g, null), { ok: true, ops: [], matched: 0 });
  // too much to line up: refused before any work
  const h = LT.create("h", "a".repeat(1001)); assert.deepStrictEqual(LT.joinMerge(h, "b".repeat(1000)), { ok: false, ops: [], matched: 0 }); assert.strictEqual(h.length(), 1001);
  // a full document takes no more: ok is false
  const full = LT.create("u", "x".repeat(L.MAX_CHARS)); assert.strictEqual(LT.joinMerge(full, "x".repeat(L.MAX_CHARS) + "Q").ok, false);
  // property: the result always contains the copy's characters in order and the document's visible text in order
  const rr = rng(11);
  for (let t = 0; t < 300; t++) {
    const x = LT.create("x", word(rr, 20)); x.edit(Math.floor(rr() * (x.length() + 1)), 0, word(rr, 5)); if (x.length() > 3) x.remove(1, 2);
    const docText = x.text(); const copy = word(rr, 25);
    const y = LT.load("y", clone(x.snapshot())); const res = LT.joinMerge(y, copy);
    assert.ok(res.ok);
    const sub = (s, w) => { let i = 0; for (const ch of w) { i = s.indexOf(ch, i); if (i < 0) return false; i += ch.length; } return true; };
    assert.ok(sub(y.text(), docText), "the session's text stays (" + t + ")");
    const all = x.runs().map(q => q.t).join("");
    assert.ok([...copy].every(ch => y.text().includes(ch) || all.includes(ch)), "no character of the copy is lost (" + t + ")");
    x.applyAll(clone(res.ops)); assert.strictEqual(x.text(), y.text(), "and the session follows (" + t + ")");
  }
});

ok("LVT-12 same-position typing, one session: keystroke by keystroke in any delivery order, both words stay whole on every replica", () => {
  const WORDS = ["alpha", "beta", "gamma", "delta", "aaa", "ab", "ba", "teeth", "tee"];
  for (let k = 0; k < 400; k++) {
    const r = rng(1000 + k); const base = "Middle line"; const A = LT.create("a", base), B = LT.create("b", base);
    const wa = " " + WORDS[Math.floor(r() * WORDS.length)], wb = " " + WORDS[Math.floor(r() * WORDS.length)];
    const pos = r() < 0.5 ? base.length : Math.floor(r() * base.length);
    const qa = [], qb = []; let ia = 0, ib = 0; // ops in flight from A to B and from B to A
    // each person's caret stays right after their own last letter: the next key goes there
    const start = pos > 0 ? ["0", pos - 1] : null; let ca = start, cb = start;
    const keyA = () => { const op = A.insertAfter(ca, wa[ia]); assert.ok(op); ca = lastOwn(A); qa.push(op); ia++; };
    const keyB = () => { const op = B.insertAfter(cb, wb[ib]); assert.ok(op); cb = lastOwn(B); qb.push(op); ib++; };
    while (ia < wa.length || ib < wb.length || qa.length || qb.length) {
      const c = r();
      if (c < 0.3 && ia < wa.length) keyA();
      else if (c < 0.6 && ib < wb.length) keyB();
      else if (c < 0.8 && qa.length) B.apply(qa.splice(Math.floor(r() * qa.length), 1)[0]);
      else if (qb.length) A.apply(qb.splice(Math.floor(r() * qb.length), 1)[0]);
      else if (qa.length) B.apply(qa.shift());
      else if (ia < wa.length) keyA();
      else if (ib < wb.length) keyB();
    }
    const ta = A.text(); assert.strictEqual(ta, B.text(), "converged");
    const mid = ta.slice(pos, pos + wa.length + wb.length);
    assert.ok(mid === wa + wb || mid === wb + wa, `seed ${k}: ${JSON.stringify(ta)} keeps ${JSON.stringify(wa)} and ${JSON.stringify(wb)} whole`);
  }
});

ok("LVT-13 same-position typing from two sessions (one gives way, joinMerge own): both words whole, no letter lost", () => {
  const WORDS = ["alpha", "beta", "gamma", "delta", "aaa", "ab", "ba", "a", "tea", "eat"];
  for (let k = 0; k < 300; k++) {
    const r = rng(5000 + k); const base = ["End line", "Middle line", "x"][k % 3];
    const pos = r() < 0.6 ? base.length : Math.floor(r() * (base.length + 1));
    const A = LT.create("a", base), B = LT.create("b", base);
    const wa = " " + WORDS[Math.floor(r() * WORDS.length)], wb = " " + WORDS[Math.floor(r() * WORDS.length)];
    for (let i = 0; i < wa.length; i++) A.insert(pos + i, wa[i]);
    for (let i = 0; i < wb.length; i++) B.insert(pos + i, wb[i]);
    const sites = []; A.runs().forEach(x => { if (!x.d) for (let q = 0; q < x.n; q++) sites.push(x.s); });
    const res = LT.joinMerge(B, A.text(), { allow: i => sites[i] === "a" || sites[i] === "0", own: i => sites[i] === "a" });
    assert.ok(res.ok);
    const t = B.text(); const mid = t.slice(pos, pos + wa.length + wb.length);
    assert.ok(mid === wa + wb || mid === wb + wa, `seed ${k}: ${JSON.stringify(t)} keeps ${JSON.stringify(wa)} and ${JSON.stringify(wb)} whole`);
    assert.strictEqual(t.length, base.length + wa.length + wb.length, "no letter lost");
  }
});

ok("LVT-14 the limits at exactly their values", () => {
  assert.strictEqual(LT.create("a", "x".repeat(L.MAX_CHARS + 1)), null); const d = LT.create("a", "x".repeat(L.MAX_CHARS - 1));
  assert.strictEqual(d.insert(0, "ab"), null, "one over"); assert.ok(d.insert(0, "a"), "exactly full"); assert.strictEqual(d.insert(0, "b"), null); assert.strictEqual(d.edit(0, 0, "b"), null);
  assert.strictEqual(d.edit(0, 1, "b").length, 2, "a replacement keeps the size"); assert.strictEqual(d.length(), L.MAX_CHARS);
  assert.strictEqual(d.apply(LT.create("b", "").insert(0, "q")), "full", "a remote character over the size"); assert.strictEqual(d.stats().dropped, 1); assert.strictEqual(d.length(), L.MAX_CHARS);
  assert.strictEqual(d.insert(0, "x".repeat(L.MAX_INSERT + 1)), null); assert.strictEqual(d.insert(0, ""), null); assert.strictEqual(d.insert(0, 5), null);
  // with the deleted ones: type and remove 1,024 characters until the total is reached
  const t = LT.create("t", ""); let made = 0; while (t.stats().total + L.MAX_INSERT <= L.MAX_TOTAL) { assert.ok(t.insert(0, "y".repeat(L.MAX_INSERT))); t.remove(0, L.MAX_INSERT); made++; }
  assert.strictEqual(made, L.MAX_TOTAL / L.MAX_INSERT); assert.strictEqual(t.stats().total, L.MAX_TOTAL); assert.strictEqual(t.length(), 0); assert.strictEqual(t.insert(0, "z"), null, "the deleted ones count");
  assert.strictEqual(t.apply(LT.create("o", "").insert(0, "q")), "full");
  // sites
  for (const s of ["", "0", "A", "has space", "x".repeat(17), 5, null]) assert.strictEqual(LT.create(s, "x"), null, String(s));
  assert.ok(LT.create("x".repeat(16), "")); assert.strictEqual(LT.create("a", 5).text(), "", "a base that is no text is empty");
  assert.deepStrictEqual(Object.keys(L).sort(), ["MAX_CHARS", "MAX_COUNTER", "MAX_INSERT", "MAX_RANGES", "MAX_RUNS", "MAX_STATE", "MAX_TOTAL", "MAX_UPDATE", "MAX_WAIT"]); assert.ok(Object.isFrozen(L));
  // a removal over many separate stretches of ids is split, 64 to an op, and every op passes the checks
  const many = LT.create("m", ""); for (let k = 0; k < 200; k++) many.insert(k === 0 ? 0 : Math.floor(many.length() / 2), "ab"); const before = many.length(); const ops = many.remove(0, before);
  assert.strictEqual(many.text(), ""); assert.ok(ops.length >= 2 && ops.length <= Math.ceil(before / L.MAX_RANGES) + 1, ops.length + " ops"); ops.forEach(op => assert.ok(LT.validOp(op)));
});

ok("LVT-15 two-unit characters stay whole on every site", () => {
  const a = LT.create("a", "x\ud83dy"), b = LT.create("b", "x\ud83dy"); assert.strictEqual(a.text(), "x\ufffdy", "a lone half in the base"); assert.strictEqual(b.text(), a.text());
  const op = a.insert(1, "\ude00lone"); b.apply(clone(op)); assert.strictEqual(a.text(), "x\ufffdlone\ufffdy"); assert.strictEqual(b.text(), a.text(), "what the others get is what the typist holds");
  const c = LT.create("c", ""), d = LT.create("d", ""); const ops = c.edit(0, 0, "😀".repeat(300), 255); // 600 units in pieces of at most 255: never cut inside a pair
  assert.strictEqual(c.text(), "😀".repeat(300)); assert.strictEqual(ops.length, 3); d.applyAll(clone(ops)); assert.strictEqual(d.text(), c.text());
  const e = LT.create("e", "a😀b"), f = LT.create("f", "a😀b");
  f.apply(e.insert(2, "X")); assert.strictEqual(e.text(), "aX😀b", "typed inside a pair: placed before it"); assert.strictEqual(f.text(), e.text());
  f.applyAll(e.remove(3, 1)); assert.strictEqual(e.text(), "aXb", "half removed: the whole character goes"); assert.strictEqual(f.text(), e.text());
  const g = LT.create("g", "😀😀"); g.remove(1, 2); assert.strictEqual(g.text(), "", "a cut through two pairs takes both");
  const out = []; const h = LT.create("h", ""); assert.ok(h.typeAfter(null, "a😀", 1, out)); assert.strictEqual(h.text(), "a😀"); assert.strictEqual(out.length, 2, "a piece of one unit still holds a whole pair");
});

ok("LVT-16 a document that takes its own earlier ops keeps its client id and types on", () => {
  const base = "Shared line"; const mine = LT.create("sme", base), other = LT.create("sot", base); const log = [];
  log.push(...mine.edit(6, 0, " first")); log.push(...other.edit(0, 0, "> ")); log.push(...mine.edit(0, 0, "A"));
  mine.applyAll(clone(log)); other.applyAll(clone(log));
  const again = LT.create("sme", base); assert.deepStrictEqual(again.applyAll(clone(log)), { ok: 3, dup: 0, wait: 0, bad: 0, full: 0 }); // the session's log, own ops included
  assert.strictEqual(again.text(), mine.text()); assert.deepStrictEqual(again.runs(), mine.runs(), "its own typing is still its own");
  const more = again.edit(again.length(), 0, "!"); assert.strictEqual(other.applyAll(clone(more)).ok, 1); assert.strictEqual(mine.applyAll(clone(more)).ok, 1);
  assert.strictEqual(other.text(), again.text()); assert.strictEqual(mine.text(), again.text()); assert.strictEqual(again.text(), "> AShared first line!");
  const loaded = LT.load("sme", clone(other.snapshot())); const tail = loaded.edit(0, 0, "#"); mine.applyAll(clone(tail)); assert.strictEqual(mine.text(), loaded.text(), "from a snapshot that holds its own typing too");
  assert.strictEqual(loaded.runs().filter(r => r.s === "sme").length >= 2, true);
});

ok("LVT-17 typeAfter, insertAfter and removeIds work by character id", () => {
  const a = LT.create("a", "hello world"), b = LT.create("b", "hello world");
  const op = a.insertAfter(["0", 4], ","); assert.strictEqual(a.text(), "hello, world"); b.apply(clone(op));
  assert.deepStrictEqual(lastOwn(a), ["a", 0]); b.apply(a.insertAfter(lastOwn(a), " dear")); assert.strictEqual(b.text(), "hello, dear world");
  b.apply(a.insertAfter(null, ">")); assert.strictEqual(a.text(), ">hello, dear world");
  const gone = a.removeIds([["0", 0, 5]]); assert.strictEqual(a.text(), ">, dear world"); assert.strictEqual(b.apply(clone(gone)), "ok"); assert.strictEqual(b.text(), a.text());
  assert.strictEqual(a.removeIds([["0", 0, 5]]), null, "already removed: nothing to send"); assert.strictEqual(a.removeIds([["0", 3, 4]]).u.length > 0, true, "the part still there goes"); assert.strictEqual(a.text(), ">, dearorld");
  const after = a.insertAfter(["0", 2], "L"); assert.ok(after, "after a removed character: where it was"); assert.strictEqual(a.text(), ">L, dearorld");
  for (const bad of [["0", 99], ["nobody", 0], ["#zzzzzzz", 0], ["0"], "0", ["0", -1], ["0", 1.5]]) { assert.strictEqual(a.insertAfter(bad, "x"), null, JSON.stringify(bad)); const out = []; assert.strictEqual(a.typeAfter(bad, "x", 8, out), false); assert.deepStrictEqual(out, []); }
  assert.strictEqual(a.insertAfter(null, ""), null); assert.strictEqual(a.insertAfter(null, "x".repeat(L.MAX_INSERT + 1)), null);
  for (const bad of [null, "x", [["0", 0]], [["nobody", 0, 1]], [["0", 500, 5]], [[0, 0, 1]]]) assert.strictEqual(a.removeIds(bad), null, JSON.stringify(bad));
  // another member's characters are named "#…" here and work the same way
  const theirs = b.runs().find(r => r.s.startsWith("#")); assert.ok(theirs); const o2 = b.removeIds([[theirs.s, theirs.c, 1]]); assert.ok(o2); a.apply(clone(o2));
  const out = []; assert.ok(a.typeAfter(["0", 10], "0123456789", 4, out)); assert.strictEqual(out.length, 3); assert.ok(a.text().endsWith("d0123456789"));
});

ok("LVT-18 every member builds the same base; a plain Yjs document takes the ops", () => {
  const a = LT.create("a", "The same text"), b = LT.create("b", "The same text");
  assert.strictEqual(a.snapshot().u, b.snapshot().u, "byte for byte"); assert.deepStrictEqual(a.runs(), [{ s: "0", c: 0, n: 13, t: "The same text", d: false }]);
  const ops = [...a.edit(4, 4, "very same"), ...b.edit(13, 0, ".")];
  const plain = new Y.Doc({ gc: false }); Y.applyUpdate(plain, Buffer.from(b.snapshot().u, "base64")); plain.clientID = 424242;
  // (b's snapshot already holds b's op)
  for (const op of ops) Y.applyUpdate(plain, Buffer.from(op.u, "base64"));
  a.applyAll(clone(ops)); b.applyAll(clone(ops)); assert.strictEqual(a.text(), b.text()); assert.strictEqual(plain.getText("t").toString(), a.text()); assert.strictEqual(a.text(), "The very same text.");
  assert.strictEqual(LT.BASE, "0"); assert.ok(LT.SITE_RE.test("s1a2b3c4d5")); assert.strictEqual(a.site, "a");
  assert.deepStrictEqual(Object.keys(a.stats()).sort(), ["chars", "clock", "dropped", "runs", "total", "waiting"]);
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`live-text.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
