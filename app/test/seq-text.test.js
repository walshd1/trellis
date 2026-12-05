/* Live character merge of one block (docs/P2P-MULTIUSER-PLAN.md 2.8 option A, step S7): app/lib/seq-text.js.
   ST-01 property: 600 seeded rounds of three sites editing one block concurrently (inserts and deletes at random places,
         some ops seen before the next edit, most not), every op then delivered to every site in a random order with
         duplicates: the three texts are identical, and equal to applying the ops in the order they were made
   ST-02 idempotent: applying every op again changes nothing (all "dup"); a delete applied twice is a no-op
   ST-03 commutation: concurrent insert/insert, insert/delete and delete/delete pairs give the same text in either order;
         one person's word is never interleaved with another's typed at the same place
   ST-04 out of order: a delete of characters not known yet waits and applies when their insert arrives; an insert after an
         unknown character waits too; the wait buffer is bounded (1,000 ops, then "full")
   ST-05 RelPos: a position keeps its characters across remote inserts and deletes around and at it; a deleted character
         resolves to where it was; start and end positions
   ST-06 malformed ops are refused ("bad") without throwing and without changing the text; validOp / validOps clean shapes
   ST-07 limits: an insert over 1,024 characters, a text past 65,536 characters and more than 20,000 runs are refused
   ST-08 snapshot / load: another site loads a snapshot and converges with later ops; malformed or overlapping snapshots
         are refused
   ST-09 speed: 20,000 runs applied in order, a snapshot and its load, and typing at the end of a 20,000-run block all stay
         well under a second
   ST-10 diff: common prefix and suffix, never splitting a surrogate pair
   ST-11 joinMerge: an older copy adds nothing; a copy with text the session never had keeps it in place (and its ops bring
         the others along); a different paragraph is refused; an empty copy removes nothing; property: no character of the
         copy and none of the session's text is lost
   Run: node app/test/seq-text.test.js */
"use strict";
const assert = require("node:assert");
const ST = require("../lib/seq-text.js");

let n = 0;
const tests = [];
const ok = (name, fn) => tests.push([name, fn]);
/** A small seeded PRNG (mulberry32). */
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ALPHA = "abcdefghijklmnopqrstuvwxyz ABCDE.,é😀";
function word(r, max) { let s = ""; const k = 1 + Math.floor(r() * max); for (let i = 0; i < k; i++) { const ch = [...ALPHA][Math.floor(r() * [...ALPHA].length)]; s += ch; } return s; }
function shuffle(r, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const clone = o => JSON.parse(JSON.stringify(o));

/** One round: three sites, random concurrent edits; returns {docs, ops (in creation order), base}. */
function round(seed) {
  const r = rng(seed);
  const base = r() < 0.2 ? "" : word(r, 30);
  const sites = ["a" + seed.toString(36), "b" + seed.toString(36), "c" + seed.toString(36)];
  const docs = sites.map(s => ST.create(s, base));
  const all = []; // ops in creation order
  const seen = docs.map(() => 0); // how many of `all` each site has applied (a prefix: a peer that is up to date)
  const steps = 4 + Math.floor(r() * 14);
  for (let k = 0; k < steps; k++) {
    const i = Math.floor(r() * 3), d = docs[i];
    // sometimes catch up on what others did first (partial causality), mostly not (concurrent)
    if (r() < 0.3) { for (; seen[i] < all.length; seen[i]++) d.apply(clone(all[seen[i]])); }
    const len = d.length(); let ops;
    if (len && r() < 0.35) { const p = Math.floor(r() * len); ops = d.edit(p, 1 + Math.floor(r() * Math.min(6, len - p)), r() < 0.3 ? word(r, 4) : ""); }
    else ops = d.edit(Math.floor(r() * (len + 1)), 0, word(r, 6));
    assert.ok(ops, "a local edit makes ops");
    ops.forEach(o => all.push(clone(o)));
    if (seen[i] === all.length - ops.length) seen[i] = all.length; // its own ops, when it was up to date
  }
  return { docs, all, base, sites, r };
}

ok("ST-01 600 rounds of three concurrent sites converge under any delivery order with duplicates", () => {
  for (let seed = 1; seed <= 600; seed++) {
    const { docs, all, base, r } = round(seed);
    for (const d of docs) {
      const deliveries = shuffle(r, all.map(clone).concat(all.filter(() => r() < 0.4).map(clone)));
      for (const op of deliveries) { const res = d.apply(op); assert.ok(res === "ok" || res === "dup" || res === "wait", "seed " + seed + ": " + res); }
      assert.strictEqual(d.stats().waiting, 0, "seed " + seed + ": nothing left waiting");
    }
    const ref = ST.create("zz", base); all.forEach(o => assert.ok(["ok", "dup"].includes(ref.apply(clone(o))), "in creation order every op applies"));
    const t = docs.map(d => d.text());
    assert.strictEqual(t[0], t[1], "seed " + seed); assert.strictEqual(t[1], t[2], "seed " + seed); assert.strictEqual(t[0], ref.text(), "seed " + seed + ": same as creation order");
    assert.strictEqual(docs[0].length(), t[0].length);
  }
});

ok("ST-02 applying the ops again changes nothing", () => {
  for (let seed = 1000; seed < 1100; seed++) {
    const { docs, all } = round(seed);
    for (const d of docs) all.forEach(o => d.apply(clone(o)));
    const before = docs[0].text();
    const res = docs[0].applyAll(all.map(clone));
    assert.strictEqual(docs[0].text(), before, "seed " + seed);
    assert.strictEqual(res.ok, 0, "seed " + seed + ": every op is a duplicate now");
  }
  const d = ST.create("q", "hello"); const del = d.remove(1, 2)[0];
  assert.strictEqual(d.apply(clone(del)), "dup"); assert.strictEqual(d.text(), "hlo");
});

ok("ST-03 concurrent pairs commute; words typed at the same place are not interleaved", () => {
  const r = rng(77);
  for (let k = 0; k < 400; k++) {
    const base = word(r, 20);
    const a = ST.create("a", base), b = ST.create("b", base);
    const len = base.length;
    const mk = (d) => { if (len && r() < 0.5) { const p = Math.floor(r() * len); return d.edit(p, 1 + Math.floor(r() * Math.min(4, len - p)), ""); } return d.edit(Math.floor(r() * (len + 1)), 0, word(r, 5)); };
    const oa = mk(a), ob = mk(b);
    const x = ST.create("x", base), y = ST.create("y", base);
    oa.concat(ob).forEach(o => x.apply(clone(o))); ob.concat(oa).forEach(o => y.apply(clone(o)));
    assert.strictEqual(x.text(), y.text(), "pair " + k);
  }
  const a = ST.create("a", "Hi !"), b = ST.create("b", "Hi !");
  const oa = a.edit(3, 0, "Alice"), ob = b.edit(3, 0, "Bob");
  a.applyAll(clone(ob)); b.applyAll(clone(oa));
  assert.strictEqual(a.text(), b.text());
  assert.ok(a.text() === "Hi AliceBob!" || a.text() === "Hi BobAlice!", a.text());
  // typed character by character too (each character its own op, in the same place): still not interleaved
  const c = ST.create("c", "[]"), d = ST.create("d", "[]"); const oc = [], od = [];
  for (let i = 0; i < 5; i++) { oc.push(...c.edit(1 + i, 0, "xxxxx"[i])); od.push(...d.edit(1 + i, 0, "yyyyy"[i])); }
  c.applyAll(clone(od)); d.applyAll(clone(oc));
  assert.strictEqual(c.text(), d.text()); assert.ok(/^\[(x{5}y{5}|y{5}x{5})\]$/.test(c.text()), c.text());
});

ok("ST-04 out-of-order ops wait for the characters they name; the wait buffer is bounded", () => {
  const a = ST.create("a", "abc"), b = ST.create("b", "abc");
  const ins = a.edit(3, 0, "XYZ"); const del = a.remove(3, 2);
  const ins2 = a.edit(1, 0, "-")[0];
  assert.strictEqual(b.apply(clone(del[0])), "wait", "a delete of unknown characters waits");
  assert.strictEqual(b.text(), "abc");
  const after = a.edit(a.length(), 0, "!")[0]; // typed after Z: waits for Z
  assert.strictEqual(b.apply(clone(after)), "wait");
  assert.strictEqual(b.apply(clone(ins2)), "ok");
  assert.strictEqual(b.apply(clone(ins[0])), "ok");
  assert.strictEqual(b.text(), a.text(), "the waiting delete and insert applied once their characters arrived");
  assert.strictEqual(b.stats().waiting, 0);
  // bounded
  const c = ST.create("c", "");
  let full = 0, waits = 0;
  for (let i = 0; i < 1100; i++) { const res = c.apply({ i: ["z", 10 + i], o: ["y", i], x: "q" }); if (res === "full") full++; else if (res === "wait") waits++; }
  assert.strictEqual(waits, 1000); assert.strictEqual(full, 100); assert.strictEqual(c.stats().dropped, 100);
  assert.strictEqual(c.text(), "");
});

ok("ST-05 RelPos keeps its characters across remote inserts and deletes", () => {
  const r = rng(5);
  for (let k = 0; k < 300; k++) {
    const base = word(r, 25) + "0123456789";
    const a = ST.create("a", base), b = ST.create("b", base);
    const p = 1 + Math.floor(r() * (base.length - 1));
    const left = a.relPos(p, -1), right = a.relPos(p, 1);
    // b edits around (never removing the two characters next to p)
    for (let j = 0; j < 4; j++) {
      const len = b.length(); const lp = b.posOf(left), rp = b.posOf(right);
      if (r() < 0.5 && len > 4) { let q = Math.floor(r() * len); if (q === lp - 1 || q === rp) continue; a.applyAll(clone(b.edit(q, 1, ""))); }
      else a.applyAll(clone(b.edit(Math.floor(r() * (len + 1)), 0, word(r, 3))));
    }
    const lp = a.posOf(left), rp = a.posOf(right);
    assert.deepStrictEqual(a.relPos(lp, -1).id, left.id, "assoc -1 stays after its character (" + k + ")");
    assert.deepStrictEqual(a.relPos(rp, 1).id, right.id, "assoc 1 stays before its character (" + k + ")");
    assert.ok(rp >= lp, "the two sides keep their order");
  }
  const d = ST.create("d", "abcdef"); const rel = d.relPos(3, -1); // after "c"
  d.remove(2, 1); assert.strictEqual(d.posOf(rel), 2, "a deleted character resolves to where it was");
  d.edit(0, 0, "XX"); assert.strictEqual(d.posOf(rel), 4);
  assert.strictEqual(d.posOf(d.relPos(0, -1)), 0); assert.strictEqual(d.posOf(d.relPos(d.length(), 1)), d.length());
  d.edit(d.length(), 0, "!"); assert.strictEqual(d.posOf({ id: null, assoc: 1 }), d.length(), "end stays the end");
  assert.strictEqual(d.posOf({ id: ["nobody", 3], assoc: 1 }), null, "an unknown id resolves to null");
  assert.strictEqual(d.posOf({ id: "x", assoc: 1 }), null);
});

ok("ST-06 malformed ops are refused without throwing", () => {
  const d = ST.create("a", "hello");
  const bad = [null, undefined, 1, "x", [], {}, { i: ["A", 1], o: null, x: "q" }, { i: ["0", 9], o: null, x: "q" }, { i: ["b", -1], o: null, x: "q" }, { i: ["b", 1.5], o: null, x: "q" },
    { i: ["b", 1], o: null, x: "" }, { i: ["b", 1], o: null, x: 5 }, { i: ["b", 1], o: ["c"], x: "q" }, { i: ["b", 1], x: "q" }, { i: ["b", 1], o: null, x: "q".repeat(1025) },
    { i: ["b", 2147483647], o: null, x: "qq" }, { d: [] }, { d: [["b", 1, 0]] }, { d: [["b", 1]] }, { d: "x" }, { d: Array.from({ length: 257 }, (_, k) => ["b", k * 2, 1]) },
    { i: ["b", 1], o: null, x: "q", d: [["b", 1, 1]] }, { i: ["toolongsitename17", 1], o: null, x: "q" }, JSON.parse('{"__proto__": {"i": 1}}'), { i: { 0: "b", 1: 1, length: 2 }, o: null, x: "q" }];
  for (const op of bad) assert.strictEqual(d.apply(op), "bad", JSON.stringify(op));
  assert.strictEqual(d.text(), "hello");
  const res = d.applyAll([null, { i: ["b", 10], o: null, x: "Oh " }, "junk"]);
  assert.deepStrictEqual([res.ok, res.bad], [1, 2], "the good op of a mixed batch applies"); assert.strictEqual(d.text(), "Oh hello");
  assert.deepStrictEqual(d.applyAll("nope").bad, 1);
  assert.strictEqual(ST.validOps([{ i: ["b", 1], o: null, x: "q", extra: 1 }])[0].extra, undefined, "unknown fields dropped");
  assert.strictEqual(ST.validOps([{ i: ["b", 1], o: null, x: "q" }, {}]), null);
  assert.strictEqual(ST.validOps("x"), null);
  assert.strictEqual(ST.create("0", "x"), null, "site 0 is the base"); assert.strictEqual(ST.create("Bad", "x"), null);
});

ok("ST-07 limits: insert size, text size, run count", () => {
  const d = ST.create("a", "");
  assert.strictEqual(d.insert(0, "x".repeat(1025)), null);
  assert.strictEqual(d.edit(0, 0, "y".repeat(3000)).length, 3, "edit splits a long text into inserts of at most 1,024");
  assert.strictEqual(d.text().length, 3000);
  const big = ST.create("b", "z".repeat(65536)); assert.ok(big);
  assert.strictEqual(big.edit(0, 0, "!"), null, "past 65,536 characters nothing is added");
  assert.strictEqual(ST.create("b", "z".repeat(65537)), null);
  assert.strictEqual(big.apply({ i: ["c", 70000], o: null, x: "q" }), "full");
  const e = ST.create("e", "");
  let prev = null, full = 0;
  for (let k = 0; k < 20005; k++) { const s = k % 2 ? "p" : "q"; const res = e.apply({ i: [s, k + 1], o: prev, x: "x" }); if (res === "full") full++; else prev = [s, k + 1]; }
  assert.ok(e.stats().runs <= 20000 && full > 0, "runs stop at 20,000: " + JSON.stringify(e.stats()));
});

ok("ST-08 snapshots: load and converge; malformed snapshots refused", () => {
  const { docs, all } = round(4242);
  docs.forEach(d => all.forEach(o => d.apply(clone(o))));
  const snap = clone(docs[0].snapshot());
  const late = ST.load("late", snap); assert.ok(late); assert.strictEqual(late.text(), docs[0].text());
  const more = docs[1].edit(1, 0, "LATE"); more.forEach(o => { late.apply(clone(o)); docs[0].apply(clone(o)); });
  const mine = late.edit(late.length(), 0, "tail"); mine.forEach(o => { docs[0].apply(clone(o)); docs[1].apply(clone(o)); });
  assert.strictEqual(late.text(), docs[0].text()); assert.strictEqual(docs[1].text(), docs[0].text());
  assert.ok(late.stats().clock >= docs[0].stats().clock - 4, "the loaded clock is past every counter");
  for (const s of [null, {}, { v: 2, r: [] }, { v: 1, r: "x" }, { v: 1, r: [["a", 0, 2, "abc", 0]] }, { v: 1, r: [["a", 0, 3, "abc", 0], ["a", 2, 1, "x", 0]] }, { v: 1, r: [["A", 0, 1, "x", 0]] }, { v: 1, r: [["a", -1, 1, "x", 0]] }, { v: 1, r: [["a", 0, 0, "", 0]] }, { v: 1, r: [["a", 0, 1, "x"]] }, { v: 1, r: [["a", 0, 1, null, 1]] }, { v: 1, r: [["a", 0, 1, "x", 2]] }])
    assert.strictEqual(ST.load("s", s), null, JSON.stringify(s));
  const dl = ST.load("s", { v: 1, r: [["a", 0, 3, "abc", 1], ["b", 4, 2, "hi", 0]] });
  assert.strictEqual(dl.text(), "hi", "deleted runs keep their text but do not show it"); assert.deepStrictEqual(dl.runs().map(r => r.t), ["abc", "hi"]);
});

ok("ST-11 joinMerge: a member's own copy joins a session without losing characters", () => {
  // a late joiner whose copy is an older save of the session: nothing to add, the session's text wins
  const a = ST.create("a", "The plan for today");
  const o1 = a.edit(8, 0, " quickly"); const saved = a.text(); a.edit(a.length(), 0, "!"); a.remove(0, 4);
  const j = ST.load("j", a.snapshot()); let r = ST.joinMerge(j, saved, { minShare: 0.5 });
  assert.ok(r.ok); assert.deepStrictEqual(r.ops, [], "an older copy adds nothing: " + JSON.stringify(r.ops)); assert.strictEqual(j.text(), a.text());
  // a copy with text the session never had (an edit saved elsewhere): typed in at its place, the session's own text kept
  const k = ST.load("k", a.snapshot()); r = ST.joinMerge(k, "The plan quickly for (Bob) today", { minShare: 0.5 });
  assert.ok(r.ok); assert.strictEqual(k.text(), "plan quickly for (Bob) today!", k.text());
  a.applyAll(clone(r.ops)); assert.strictEqual(a.text(), k.text(), "the ops bring the others along");
  void o1;
  // a different paragraph does not line up: refused, nothing changes
  const d = ST.load("d", a.snapshot()); const before = d.text();
  r = ST.joinMerge(d, "Something else entirely, nothing in common", { minShare: 0.5 });
  assert.strictEqual(r.ok, false); assert.strictEqual(d.text(), before);
  // allow: only some characters are carried over
  const e = ST.create("e", "abc"); r = ST.joinMerge(e, "aXbYc", { allow: i => i === 1 });
  assert.strictEqual(e.text(), "aXbc");
  // empty document / empty copy
  const f = ST.create("f", ""); r = ST.joinMerge(f, "hello"); assert.strictEqual(f.text(), "hello");
  const g = ST.create("g", "keep me"); r = ST.joinMerge(g, ""); assert.strictEqual(g.text(), "keep me", "an empty copy removes nothing");
  // property: the result always contains the copy's characters in order and the document's visible text in order
  const rr = rng(11);
  for (let t = 0; t < 300; t++) {
    const x = ST.create("x", word(rr, 20)); x.edit(Math.floor(rr() * (x.length() + 1)), 0, word(rr, 5)); if (x.length() > 3) x.remove(1, 2);
    const docText = x.text(); const copy = word(rr, 25);
    const y = ST.load("y", x.snapshot()); const res = ST.joinMerge(y, copy);
    assert.ok(res.ok);
    const sub = (s, w) => { let i = 0; for (const ch of w) { i = s.indexOf(ch, i); if (i < 0) return false; i++; } return true; };
    assert.ok(sub(y.text(), docText), "the session's text stays (" + t + ")");
    // every character of the copy is in the result or in the document's history (deleted)
    const all = x.runs().map(q => q.t).join("");
    assert.ok([...copy].every(ch => y.text().includes(ch) || all.includes(ch)), "no character of the copy is lost (" + t + ")");
  }
});

ok("ST-09 20,000 runs apply well under a second", () => {
  const ops = []; let prev = null;
  for (let k = 0; k < 19990; k++) { const s = k % 2 ? "p" : "q"; ops.push({ i: [s, k + 1], o: prev, x: "ab"[k % 2] }); prev = [s, k + 1]; }
  const d = ST.create("d", "");
  let t = process.hrtime.bigint();
  for (const o of ops) assert.strictEqual(d.apply(o), "ok");
  const applyMs = Number(process.hrtime.bigint() - t) / 1e6;
  assert.strictEqual(d.stats().runs, 19990); assert.strictEqual(d.text().length, 19990);
  // concurrent: every other run from a third site inserted at the start (each scan passes the earlier ones)
  t = process.hrtime.bigint();
  const snap = d.snapshot(); const e = ST.load("e", snap);
  const loadMs = Number(process.hrtime.bigint() - t) / 1e6;
  assert.strictEqual(e.text(), d.text());
  t = process.hrtime.bigint();
  for (let k = 0; k < 200; k++) e.edit(e.length(), 0, "z");
  e.edit(0, 0, "start"); e.remove(5000, 100);
  const typeMs = Number(process.hrtime.bigint() - t) / 1e6;
  // deletes of every tenth character, in order
  t = process.hrtime.bigint();
  for (let k = 0; k < ops.length; k += 10) assert.ok(["ok", "dup"].includes(d.apply({ d: [[ops[k].i[0], ops[k].i[1], 1]] })));
  const delMs = Number(process.hrtime.bigint() - t) / 1e6;
  console.log(`    (20k runs: apply ${applyMs.toFixed(0)} ms, snapshot+load ${loadMs.toFixed(0)} ms, 202 local edits ${typeMs.toFixed(0)} ms, 1,999 deletes ${delMs.toFixed(0)} ms)`);
  assert.ok(applyMs < 1000, "apply " + applyMs); assert.ok(loadMs < 1000, "load " + loadMs); assert.ok(typeMs < 1000, "typing " + typeMs); assert.ok(delMs < 1000, "deletes " + delMs);
});

ok("ST-10 diff: one replacement, surrogate pairs kept whole", () => {
  assert.deepStrictEqual(ST.diff("abc", "abXc"), { pos: 2, del: 0, ins: "X" });
  assert.deepStrictEqual(ST.diff("abc", "ac"), { pos: 1, del: 1, ins: "" });
  assert.deepStrictEqual(ST.diff("aaa", "aaaa"), { pos: 3, del: 0, ins: "a" });
  assert.deepStrictEqual(ST.diff("", "x"), { pos: 0, del: 0, ins: "x" });
  assert.deepStrictEqual(ST.diff("same", "same"), { pos: 4, del: 0, ins: "" });
  const d = ST.diff("a😀b", "a😁b"); assert.deepStrictEqual(d, { pos: 1, del: 2, ins: "😁" });
  const e = ST.diff("😀", "😀😀"); assert.ok(!/[\ud800-\udbff]$/.test("😀😀".slice(0, e.pos)) && e.ins.length % 2 === 0, JSON.stringify(e));
  for (let k = 0; k < 2000; k++) { const r = rng(k); const a = word(r, 8), b = word(r, 8); const x = ST.diff(a, b); assert.strictEqual(a.slice(0, x.pos) + x.ins + a.slice(x.pos + x.del), b); }
});

/* round 10, FULL-PLANE bug 3: two people typing different words at the very same spot */
ok("SQ-R10a same-position typing, one session: keystroke by keystroke in any delivery order, both words stay whole on every replica", () => {
  const WORDS = ["alpha", "beta", "gamma", "delta", "aaa", "ab", "ba", "teeth", "tee"];
  for (let k = 0; k < 400; k++) {
    const r = rng(1000 + k); const base = "Middle line"; const A = ST.create("a", base), B = ST.create("b", base);
    const wa = " " + WORDS[Math.floor(r() * WORDS.length)], wb = " " + WORDS[Math.floor(r() * WORDS.length)];
    const pos = r() < 0.5 ? base.length : Math.floor(r() * base.length);
    const qa = [], qb = []; let ia = 0, ib = 0; // ops in flight from A to B and from B to A
    // each person's caret stays right after their own last letter (a RelPos in the editor): the next key goes there
    const start = pos > 0 ? ["0", pos - 1] : null; let ca = start, cb = start;
    const keyA = () => { const op = A.insertAfter(ca, wa[ia]); ca = [op.i[0], op.i[1]]; qa.push(op); ia++; };
    const keyB = () => { const op = B.insertAfter(cb, wb[ib]); cb = [op.i[0], op.i[1]]; qb.push(op); ib++; };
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
ok("SQ-R10b same-position typing from two sessions (one gives way, joinMerge own): both words whole, no letter lost", () => {
  const WORDS = ["alpha", "beta", "gamma", "delta", "aaa", "ab", "ba", "a", "tea", "eat"];
  for (let k = 0; k < 300; k++) {
    const r = rng(5000 + k); const base = ["End line", "Middle line", "x"][k % 3];
    const pos = r() < 0.6 ? base.length : Math.floor(r() * (base.length + 1));
    const A = ST.create("a", base), B = ST.create("b", base);
    const wa = " " + WORDS[Math.floor(r() * WORDS.length)], wb = " " + WORDS[Math.floor(r() * WORDS.length)];
    for (let i = 0; i < wa.length; i++) A.insert(pos + i, wa[i]);
    for (let i = 0; i < wb.length; i++) B.insert(pos + i, wb[i]);
    const sites = []; A.runs().forEach(x => { if (!x.d) for (let q = 0; q < x.n; q++) sites.push(x.s); });
    const res = ST.joinMerge(B, A.text(), { allow: i => sites[i] === "a" || sites[i] === "0", own: i => sites[i] === "a" });
    assert.ok(res.ok);
    const t = B.text(); const mid = t.slice(pos, pos + wa.length + wb.length);
    assert.ok(mid === wa + wb || mid === wb + wa, `seed ${k}: ${JSON.stringify(t)} keeps ${JSON.stringify(wa)} and ${JSON.stringify(wb)} whole`);
    assert.strictEqual(t.length, base.length + wa.length + wb.length, "no letter lost");
  }
});

(async () => {
  for (const [name, fn] of tests) { await fn(); n++; console.log("  ok - " + name); }
  console.log(`seq-text.test.js: ${n} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
