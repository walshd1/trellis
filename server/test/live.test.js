"use strict";
/* The live channel of shared spaces (src/live.js, docs/P2P-MULTIUSER-PLAN.md 2.7, step S6).

   LV-01  a viewer receives the stream and may send presence and cursors, never ops or "changed" (403 live_forbidden); an
          editor's op reaches the others; the sender's own member never gets its own messages; member and name come from
          space.json, not from the message
   LV-02  malformed, oversized and over-nested messages are refused before anything is relayed (400 / 413); unknown fields are
          dropped and strings cleaned
   LV-03  the per-member rate cap (429 live_rate) and the per-member stream cap
   LV-04  removing a member closes its streams at once (bye), the others get `member` and `leave`; it cannot reconnect;
          deleting the space closes every stream
   LV-05  nothing is persisted: DATA_DIR is byte-identical after a burst of messages, and the snapshot's ETag too
   LV-06  no cross-space leakage: a message, presence memory and "changed" stay in their own space
   LV-07  a write to the space (REST, delta, snapshot) sends "changed" naming the member who wrote; an editor's "changed"
          message is relayed (coalesced)
   LV-08  hello carries the others' last presence and cursors (30 s memory); a server token, an API token and
          TRELLIS_SYNC_LIVE=0 get no stream; end-to-end spaces relay no plain presence (403 live_e2e)
  LV-09  (red team R9-01/02) opening streams is rate-limited per member (live_open_rate); leave fan-out stays bounded
  LV-10  (red team R9-03) an end-to-end space shares no online/offline signal: no peers in hello, no leave
  LV-11  (step S7) live co-editing: "op" and "sync" need the editor role (viewer and commenter 403 live_forbidden, also for a
         malformed message); ops are checked with the vendored lib/live-text.js (Yjs updates of the block's text) and rebuilt from it; a sync request
         reaches the others, a sync answer only the member and tab it names
  LV-12  (step S7) op and sync messages have their own per-member budget (TRELLIS_SYNC_LIVE_OP_RATE), separate from presence
         and cursors; each budget caps its own kind; size caps stay (4 KB body, 200 ops, 3,600-character sync pieces)
  LV-13  (step S7) end-to-end spaces: no op or sync is relayed (403 live_e2e, nothing fanned out) until step S8
  LV-14  (pentest 2026-12) a throw or rejection in the keep-alive ping's member check is caught and logged */
const { test, describe, before, after } = require("node:test");
const LT = require("../vendor/live-text.js");
/** One valid live-text op: text typed at the start of a block (base) by an editing session (site). */
const typed = (site, text, base = "") => LT.create(site, base).insert(0, text);
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { startSpaces, TOKEN_A } = require("./helpers");

/** An SSE client: {events, wait(pred, ms), close(), ended} (events: {event, data}). */
function openLive(base, token, tab = "t1") {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab);
    const out = { events: [], status: 0, endedFlag: false };
    let waiters = [];
    const check = () => { waiters = waiters.filter(w => { const e = out.events.find(w.pred); if (e) { clearTimeout(w.t); w.res(e); return false; } return true; }); };
    out.wait = (pred, ms = 2000) => new Promise((res, rej) => { const w = { pred, res, t: setTimeout(() => { waiters = waiters.filter(x => x !== w); rej(new Error("timed out waiting; got " + JSON.stringify(out.events.map(e => e.event)))); }, ms) }; waiters.push(w); check(); });
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      out.status = res.statusCode; out.res = res;
      out.ended = new Promise(r => { res.on("end", () => { out.endedFlag = true; r(); }); res.on("close", () => { out.endedFlag = true; r(); }); });
      if (!/event-stream/.test(res.headers["content-type"] || "")) { let t = ""; res.on("data", c => { t += c; }); res.on("end", () => { try { out.json = JSON.parse(t); } catch { out.json = null; } resolve(out); }); return; }
      let buf = ""; res.setEncoding("utf8");
      res.on("data", c => {
        buf += c; let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          let ev = "message", data = "";
          for (const l of block.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); }
          if (data) { try { out.events.push({ event: ev, data: JSON.parse(data) }); } catch { /* bad */ } check(); }
        }
      });
      out.close = () => { try { req.destroy(); } catch { /* closed */ } };
      out.wait(e => e.event === "hello").then(() => resolve(out), reject);
    });
    req.on("error", e => { if (!out.status) reject(e); });
    req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** POST /v1/live with a raw body (string) or a JSON value. */
async function say(h, token, body, headers = {}) {
  const r = await h.api("POST", "/v1/live", { token, raw: typeof body === "string" ? body : JSON.stringify(body), headers: Object.assign({ "Content-Type": "application/json" }, headers) });
  return r;
}
const cursor = (id = "p1", o = 3) => ({ kind: "cursor", tab: "t1", rec: { coll: "pages", id }, field: "body", seg: 0, a: { b: "habc-0", n: 0, i: 2, o, pre: "hel" }, h: { b: "habc-0", n: 0, i: 2, o: o + 2 } });
/** Every file under dir with its size and sha256 (DATA_DIR before / after). */
function tree(dir) {
  const out = {};
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"); } })(dir);
  return out;
}

describe("live channel of shared spaces", () => {
  let h, sp, ed, vw, cm;
  const open = [];
  const live = async (tok, tab) => { const s = await openLive(h.base, tok, tab); open.push(s); return s; };
  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE_RATE: "50" });
    sp = await h.mkSpace("Live");
    ed = await h.member(sp.spaceId, "editor");
    vw = await h.member(sp.spaceId, "viewer");
    cm = await h.member(sp.spaceId, "commenter");
  });
  after(async () => { open.forEach(s => s.close && s.close()); await h.close(); });

  test("LV-01 viewers send presence and cursors, not ops; editors send ops; nobody hears itself; names come from the space", async () => {
    const so = await live(sp.token), se = await live(ed.token), sv = await live(vw.token);
    assert.equal(sv.status, 200);
    assert.equal(sv.events[0].data.me, vw.memberId);
    // speaking as another member: the message schema refuses the fields (inbound gate, src/inbound-routes.js MESSAGES)
    let r = await say(h, vw.token, { kind: "presence", tab: "t1", view: "page", rec: { coll: "pages", id: "p1" }, member: sp.memberId, name: "Olive (fake)" });
    assert.equal(r.status, 400, r.text); assert.equal(r.json.reason, "unknown_key");
    r = await say(h, vw.token, { kind: "presence", tab: "t1", view: "page", rec: { coll: "pages", id: "p1" } });
    assert.equal(r.status, 202, r.text);
    const pe = await so.wait(e => e.event === "presence" && e.data.member === vw.memberId);
    assert.equal(pe.data.name, "viewer", "the name is space.json's, not the message's");
    assert.deepEqual(pe.data.rec, { coll: "pages", id: "p1" });
    r = await say(h, vw.token, cursor());
    assert.equal(r.status, 202);
    const ce = await se.wait(e => e.event === "cursor" && e.data.member === vw.memberId);
    assert.deepEqual(ce.data.a, { b: "habc-0", n: 0, i: 2, o: 3, pre: "hel" });
    r = await say(h, vw.token, { kind: "op", tab: "t1", rec: { coll: "pages", id: "p1" }, block: "o2", base: "x", q: 1, ops: [typed("s1", "a")] });
    assert.equal(r.status, 403); assert.equal(r.json.code, "live_forbidden");
    r = await say(h, cm.token, { kind: "op", tab: "t1", rec: { coll: "pages", id: "p1" }, block: "o2", base: "x", ops: [] });
    assert.equal(r.status, 403, "commenters send no ops");
    r = await say(h, vw.token, { kind: "changed" });
    assert.equal(r.status, 403); assert.equal(r.json.code, "live_forbidden");
    r = await say(h, ed.token, { kind: "op", tab: "t1", rec: { coll: "pages", id: "p1" }, block: "o2", base: "x", q: 1, ops: [typed("s1", "a")] });
    assert.equal(r.status, 202);
    await sv.wait(e => e.event === "op" && e.data.member === ed.memberId);
    await sleep(100);
    assert.ok(!sv.events.some(e => e.data.member === vw.memberId && e.event !== "hello"), "the viewer never gets its own messages");
    assert.ok(!se.events.some(e => e.event === "op"), "nor the editor");
  });

  test("LV-02 malformed, oversized and over-nested messages are refused; unknown fields are dropped", async () => {
    const so = await live(sp.token, "t2");
    const before = so.events.length;
    const cases = [
      ["not json", "{nope", 400],
      ["array", "[1,2]", 400],
      ["unknown kind", { kind: "chat", text: "hi" }, 400],
      ["cursor without record", { kind: "cursor", tab: "t1", a: { b: "x", i: 0, o: 0 } }, 400],
      ["bad record id", { kind: "cursor", rec: { coll: "pages", id: "<img src=x>" }, a: null }, 400],
      ["bad collection", { kind: "cursor", rec: { coll: "settings", id: "a" }, a: null }, 400],
      ["bad position", { kind: "cursor", rec: { coll: "pages", id: "p1" }, a: { b: "a b", i: 0, o: 0 } }, 400],
      ["negative offset", { kind: "cursor", rec: { coll: "pages", id: "p1" }, a: { b: "ab", i: 0, o: -1 } }, 400],
      ["canvas NaN", { kind: "cursor", rec: { coll: "pages", id: "p1" }, canvas: { x: "1", y: 2 } }, 400],
      ["deep", '{"kind":"presence","x":' + "[".repeat(20) + "]".repeat(20) + "}", 400],
      ["oversized", { kind: "presence", pad: "x".repeat(5000) }, 413],
    ];
    for (const [name, body, want] of cases) { const r = await say(h, vw.token, body); assert.equal(r.status, want, name + ": " + r.text); }
    // a body larger than its Content-Length says (chunked: no length at all) is cut off at 4 KB too
    const big = await new Promise((resolve, reject) => {
      const u = new URL(h.base + "/v1/live");
      const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: "POST", headers: { Authorization: "Bearer " + vw.token, "Content-Type": "application/json", "Transfer-Encoding": "chunked" } }, res => { res.resume(); resolve(res.statusCode); });
      req.on("error", reject); for (let i = 0; i < 10; i++) req.write("x".repeat(1000)); req.end();
    });
    assert.equal(big, 413);
    await sleep(80);
    assert.equal(so.events.length, before, "nothing refused was relayed");
    // unknown fields are refused (the message schema); line breaks and bidi characters are removed from the context text
    const u = await say(h, vw.token, Object.assign(cursor("p2"), { html: "<script>", style: "x", a: { b: "hq-1", n: 1, i: 0, o: 0, pre: "a\u202eb\nc", evil: 1 } }));
    assert.equal(u.status, 400); assert.equal(u.json.code, "live_bad_message"); assert.equal(u.json.reason, "unknown_key");
    const r = await say(h, vw.token, Object.assign(cursor("p2"), { a: { b: "hq-1", n: 1, i: 0, o: 0, pre: "a\u202eb\nc" } }));
    assert.equal(r.status, 202);
    const e = await so.wait(x => x.event === "cursor" && x.data.rec.id === "p2");
    assert.equal(e.data.html, undefined); assert.equal(e.data.style, undefined); assert.equal(e.data.a.evil, undefined);
    assert.equal(e.data.a.pre, "abc");
    assert.deepEqual(Object.keys(e.data).sort(), ["a", "at", "field", "h", "member", "name", "rec", "seg", "tab"]);
    // a whiteboard cursor (step S9): canvas, sel and out (only true) pass; anything else is dropped
    // (an unknown field or a wrong type is refused by the message schema)
    assert.equal((await say(h, vw.token, { kind: "cursor", rec: { coll: "pages", id: "b0" }, canvas: { x: 1, y: 1 }, z: 1 })).status, 400);
    assert.equal((await say(h, vw.token, { kind: "cursor", rec: { coll: "pages", id: "b0" }, canvas: { x: 1, y: 1 }, out: "yes" })).status, 400);
    for (const [id, out] of [["b1", true], ["b2", false]]) {
      assert.equal((await say(h, vw.token, { kind: "cursor", rec: { coll: "pages", id }, canvas: { x: 12.34, y: -5 }, sel: ["e1", "<x>"], out })).status, 202);
      const b = await so.wait(x => x.event === "cursor" && x.data.rec.id === id);
      assert.deepEqual(b.data.canvas, { x: 12.3, y: -5 }); assert.deepEqual(b.data.sel, ["e1"]); assert.equal(b.data.z, undefined);
      assert.equal(b.data.out, out === true ? true : undefined, "out only as true");
    }
  });

  test("LV-03 the rate cap per member, and the stream cap per member", async () => {
    // the token bucket refills with the app's clock: frozen here (moved by hand below), so a burst that is slow on a loaded
    // machine is not topped up while it runs (16 sends taking over a second let 13 through)
    const T0 = Date.now(); let off = 0;
    const h2 = await startSpaces({ TRELLIS_SYNC_LIVE_RATE: "5" }, { clock: () => new Date(T0 + off) });
    try {
      const s2 = await h2.mkSpace("Rate");
      const v2 = await h2.member(s2.spaceId, "viewer");
      const codes = [];
      for (let i = 0; i < 16; i++) codes.push((await say(h2, v2.token, cursor("p1", i))).status);
      assert.ok(codes.filter(c => c === 202).length >= 9 && codes.filter(c => c === 202).length <= 11, "a burst of twice the rate: " + codes);
      const r = await say(h2, v2.token, cursor());
      assert.equal(r.status, 429); assert.equal(r.json.code, "live_rate"); assert.ok(r.json.retryAfterMs > 0);
      assert.equal((await say(h2, s2.token, cursor())).status, 202, "another member has its own budget");
      off += 450;
      assert.equal((await say(h2, v2.token, cursor())).status, 202, "the budget refills");
      const streams = [];
      for (let i = 0; i < 4; i++) streams.push(await openLive(h2.base, v2.token, "s" + i));
      const fifth = await openLive(h2.base, v2.token, "s9");
      assert.equal(fifth.status, 429);
      streams.forEach(s => s.close());
    } finally { await h2.close(); }
  });

  test("LV-04 removal closes the member's streams at once; it cannot reconnect; deleting the space closes all", async () => {
    const x = await h.member(sp.spaceId, "editor");
    const sx = await live(x.token, "a"), sx2 = await live(x.token, "b"), so = await live(sp.token, "t4");
    await say(h, x.token, { kind: "presence", tab: "a", view: "page" });
    await so.wait(e => e.event === "presence" && e.data.member === x.memberId);
    const t0 = Date.now();
    const r = await h.api("DELETE", `/v1/spaces/${sp.spaceId}/members/${x.memberId}`, { token: sp.token });
    assert.equal(r.status, 200);
    const bye = await sx.wait(e => e.event === "bye");
    assert.equal(bye.data.reason, "removed");
    await Promise.race([Promise.all([sx.ended, sx2.ended]), sleep(1000).then(() => { throw new Error("streams still open"); })]);
    assert.ok(Date.now() - t0 < 1000);
    await so.wait(e => e.event === "member" && e.data.member === x.memberId && e.data.event === "removed");
    await so.wait(e => e.event === "leave" && e.data.member === x.memberId);
    const again = await openLive(h.base, x.token);
    assert.equal(again.status, 401, "the token is gone");
    assert.equal((await say(h, x.token, cursor())).status, 401);
    // a member who leaves gets "left"
    const y = await h.member(sp.spaceId, "viewer");
    const sy = await live(y.token, "y");
    assert.equal((await h.api("DELETE", `/v1/spaces/${sp.spaceId}/members/${y.memberId}`, { token: y.token })).status, 200);
    assert.equal((await sy.wait(e => e.event === "bye")).data.reason, "left");
    // deleting the space: every stream gets bye "deleted" and ends
    const s3 = await h.mkSpace("Doomed"); const e3 = await h.member(s3.spaceId, "editor");
    const a = await live(s3.token, "o"), b = await live(e3.token, "e");
    assert.equal((await h.api("DELETE", `/v1/spaces/${s3.spaceId}`, { token: s3.token })).status, 200);
    assert.equal((await a.wait(e => e.event === "bye")).data.reason, "deleted");
    assert.equal((await b.wait(e => e.event === "bye")).data.reason, "deleted");
    await Promise.all([a.ended, b.ended]);
    assert.equal(h.app.live.stats().remembered >= 0, true);
  });

  test("LV-05 nothing is persisted", async () => {
    const s5 = await h.mkSpace("Quiet"); const v5 = await h.member(s5.spaceId, "viewer"); const e5 = await h.member(s5.spaceId, "editor");
    const so = await live(s5.token, "q");
    const tag0 = (await h.api("GET", "/v1/data", { token: s5.token })).headers.get("etag");
    await sleep(150);
    const t0 = tree(h.dataDir);
    let last = null;
    for (let i = 0; i < 20; i++) {
      await say(h, v5.token, { kind: "presence", tab: "t1", view: "page", rec: { coll: "pages", id: "p" + i } });
      await say(h, v5.token, cursor("p" + i, i));
      await say(h, e5.token, { kind: "op", tab: "t1", rec: { coll: "pages", id: "p1" }, block: "b1", base: "h", ops: [last = typed("s1", "z" + i)] });
    }
    await so.wait(e => e.event === "op" && e.data.ops[0].u === last.u);
    await sleep(150);
    assert.deepEqual(tree(h.dataDir), t0, "DATA_DIR unchanged");
    assert.equal((await h.api("GET", "/v1/data", { token: s5.token })).headers.get("etag"), tag0);
  });

  test("LV-06 no cross-space leakage", async () => {
    const A = await h.mkSpace("A"), B = await h.mkSpace("B");
    const ea = await h.member(A.spaceId, "editor"), eb = await h.member(B.spaceId, "editor");
    const sa = await live(A.token, "a"), sb = await live(B.token, "b");
    await say(h, ea.token, { kind: "presence", tab: "t1", view: "page", rec: { coll: "pages", id: "secretA" } });
    await say(h, ea.token, cursor("secretA"));
    await say(h, ea.token, { kind: "op", tab: "t1", rec: { coll: "pages", id: "secretA" }, block: "b1", base: "h", ops: LT.create("s1", "hey").remove(1, 1) });
    await sa.wait(e => e.event === "op");
    // a write in A
    assert.equal((await h.api("POST", "/v1/tasks", { token: ea.token, body: { title: "only A" } })).status, 201);
    await sa.wait(e => e.event === "changed", 3000);
    await sleep(300);
    assert.ok(!sb.events.some(e => e.event !== "hello" && e.event !== "ping"), "space B heard nothing: " + JSON.stringify(sb.events));
    const late = await live(eb.token, "late");
    assert.deepEqual(late.events[0].data.peers, []); assert.deepEqual(late.events[0].data.cursors, []);
    assert.ok(!JSON.stringify(late.events).includes("secretA"));
  });

  test("LV-07 writes send changed naming the writer; an editor's changed message is relayed", async () => {
    const s7 = await h.mkSpace("Changes"); const e7 = await h.member(s7.spaceId, "editor"); const v7 = await h.member(s7.spaceId, "viewer");
    const sv = await live(v7.token, "v");
    const t0 = Date.now();
    assert.equal((await h.api("POST", "/v1/tasks", { token: e7.token, body: { title: "hello" } })).status, 201);
    const c = await sv.wait(e => e.event === "changed", 2000);
    assert.equal(c.data.by, e7.memberId);
    assert.ok(Date.now() - t0 < 1000, "within a second: " + (Date.now() - t0));
    // the same data again changes nothing: no second nudge from a no-op snapshot
    const n = sv.events.filter(e => e.event === "changed").length;
    assert.equal((await say(h, e7.token, { kind: "changed" })).status, 202);
    assert.equal((await say(h, e7.token, { kind: "changed" })).status, 202);
    await sleep(400);
    assert.equal(sv.events.filter(e => e.event === "changed").length, n + 1, "two nudges in 250 ms become one");
    assert.equal(sv.events.filter(e => e.event === "changed").pop().data.by, e7.memberId);
  });

  test("LV-09 red team R9-01/02: opening streams has its own per-member rate (live_open_rate), so churn can't fan leave out", async () => {
    const h3 = await startSpaces();
    try {
      const s3 = await h3.mkSpace("Churn");
      const v3 = await h3.member(s3.spaceId, "viewer");
      const watcher = await openLive(h3.base, s3.token, "w");
      const codes = [];
      for (let i = 0; i < 16; i++) { const s = await openLive(h3.base, v3.token, "c" + i); codes.push(s.status); if (s.close) s.close(); await sleep(15); }
      assert.equal(codes.filter(c => c === 200).length, 12, "12 openings a minute per member: " + codes);
      const last = await openLive(h3.base, v3.token, "c99");
      assert.equal(last.status, 429); assert.equal(last.json.code, "live_open_rate"); assert.ok(last.json.retryAfterMs > 0);
      await sleep(150);
      const leaves = watcher.events.filter(e => e.event === "leave").length;
      assert.ok(leaves <= 12, "leave fan-out is bounded by the opening rate: " + leaves);
      watcher.close();
    } finally { await h3.close(); }
  });

  test("LV-10 red team R9-03: an end-to-end space shares no online/offline signal (no peers in hello, no leave)", async () => {
    const e2e = await h.mkSpace("Sealed2", { e2e: true });
    const m2 = await h.member(e2e.spaceId, "editor");
    const watcher = await live(e2e.token, "w");
    const other = await openLive(h.base, m2.token, "o");
    assert.equal(other.status, 200);
    assert.deepEqual(other.events.find(e => e.event === "hello").data.peers, []);
    other.close(); await sleep(200);
    assert.equal(watcher.events.filter(e => e.event === "leave").length, 0, "no leave in an e2e space: " + JSON.stringify(watcher.events.map(e => e.event)));
  });

  test("LV-08 hello remembers 30 s of presence; tokens other than members get no stream; off and e2e", async () => {
    const s8 = await h.mkSpace("Hello"); const e8 = await h.member(s8.spaceId, "editor");
    await say(h, e8.token, { kind: "presence", tab: "t1", view: "task", rec: { coll: "tasks", id: "t9" } });
    await say(h, e8.token, cursor("t9"));
    const so = await live(s8.token, "h");
    const hello = so.events[0].data;
    assert.equal(hello.peers.length, 1); assert.equal(hello.peers[0].member, e8.memberId); assert.deepEqual(hello.peers[0].rec, { coll: "tasks", id: "t9" });
    assert.equal(hello.cursors.length, 1);
    await say(h, e8.token, { kind: "presence", tab: "t1", on: false });
    await so.wait(e => e.event === "presence" && e.data.on === false);
    const so2 = await live(s8.token, "h2");
    assert.deepEqual(so2.events[0].data.peers, [], "leaving clears the memory");
    const full = await openLive(h.base, TOKEN_A); assert.equal(full.status, 404);
    const api = (await h.api("POST", "/v1/api-tokens", { body: { label: "r", scopes: ["read"] } })).json.token;
    assert.equal((await openLive(h.base, api)).status, 403);
    // end-to-end spaces: only "changed"
    const e2e = await h.mkSpace("Sealed", { e2e: true });
    const r = await say(h, e2e.token, { kind: "presence", tab: "t1", view: "page" });
    assert.equal(r.status, 403); assert.equal(r.json.code, "live_e2e");
    // TRELLIS_SYNC_LIVE=0: no live channel at all
    const h3 = await startSpaces({ TRELLIS_SYNC_LIVE: "0" });
    try { const s3 = await h3.mkSpace("Off"); assert.equal((await openLive(h3.base, s3.token)).status, 404); assert.equal((await say(h3, s3.token, cursor())).status, 404); }
    finally { await h3.close(); }
  });

  const OP = (ops, extra = {}) => Object.assign({ kind: "op", tab: "t1", rec: { coll: "pages", id: "p7" }, field: "body", seg: 0, block: "o3", base: "k1abc", q: 4, ops }, extra);
  const SYNC = (extra = {}) => Object.assign({ kind: "sync", tab: "t1", rec: { coll: "pages", id: "p7" }, field: "body", seg: 0, block: "o3", base: "k1abc" }, extra);
  test("LV-11 S7: op and sync need the editor role; ops are shape-checked; sync answers reach one member's tab", async () => {
    const s11 = await h.mkSpace("CoEdit"); const e11 = await h.member(s11.spaceId, "editor"); const v11 = await h.member(s11.spaceId, "viewer"); const c11 = await h.member(s11.spaceId, "commenter");
    const so = await live(s11.token, "o1"), se1 = await live(e11.token, "e1"), se2 = await live(e11.token, "e2"), sv = await live(v11.token, "v1");
    const good = [Object.assign(typed("ab12", "hey", "base"), { junk: "<b>" }), LT.create("ab12", "base").remove(0, 2)[0]];
    // updates Yjs reads but a live session may not hold: typed as the base, another type than the block's text, too long
    const Y = require("../vendor/yjs.js"), raw = fn => { const d = new Y.Doc({ gc: false }); d.clientID = 7; let u = null; d.on("update", x => { u = x; }); fn(d); return { u: Buffer.from(u).toString("base64") }; };
    const asBase = raw(d => { d.clientID = 1; d.getText("t").insert(0, "base site"); }), aMap = raw(d => d.getMap("t").set("k", "v")), other = raw(d => d.getText("x").insert(0, "a")), long = raw(d => d.getText("t").insert(0, "x".repeat(1025)));
    assert.ok(LT.validOp(raw(d => d.getText("t").insert(0, "x".repeat(1024)))), "exactly 1,024 characters is one op");
    for (const [who, tok] of [["viewer", v11.token], ["commenter", c11.token]]) {
      for (const body of [OP(good), SYNC({ want: true }), SYNC({ to: s11.memberId, nonce: "n1", part: 0, parts: 1, state: "{}" }), OP([{ ins: "bad shape" }])]) {
        const r = await say(h, tok, body);
        assert.equal(r.status, 403, who + " " + body.kind + ": " + r.text); assert.equal(r.json.code, "live_forbidden");
      }
    }
    for (const ops of [[{ ins: "a" }], [asBase], [], [{ u: "" }], [{ u: "not base64!" }], [{ u: "AAAA" }], [aMap], [other], [long], [{ i: ["s", 1], o: null, x: "the form before Yjs" }], Array.from({ length: 201 }, () => good[1]), "nope"]) {
      const r = await say(h, e11.token, OP(ops));
      assert.equal(r.status, Array.isArray(ops) && ops.length === 201 && JSON.stringify(OP(ops)).length > 4096 ? 413 : 400, JSON.stringify(ops).slice(0, 80) + " → " + r.status);
    }
    for (const extra of [{ block: "<b>" }, { base: "UPPER" }, { base: "" }, { rec: { coll: "settings", id: "x" } }, { q: -1 }]) assert.equal((await say(h, e11.token, OP(good, extra))).status, 400, JSON.stringify(extra));
    let r = await say(h, e11.token, OP(good));
    assert.equal(r.status, 202, r.text); assert.equal(r.json.delivered, 2, "the owner and the viewer (never the sender's own tabs)");
    const op = await so.wait(e => e.event === "op" && e.data.member === e11.memberId);
    assert.deepEqual(op.data.ops, [{ u: good[0].u }, { u: good[1].u }], "ops rebuilt from their known fields");
    assert.deepEqual([op.data.block, op.data.base, op.data.q, op.data.field, op.data.seg], ["o3", "k1abc", 4, "body", 0]);
    await sv.wait(e => e.event === "op", 1000);
    // a sync request reaches everyone else; the answer only the asking member's tab
    r = await say(h, e11.token, SYNC({ want: true, tab: "e1" }));
    assert.equal(r.status, 202);
    const want = await so.wait(e => e.event === "sync" && e.data.want === true);
    assert.equal(want.data.member, e11.memberId); assert.equal(want.data.tab, "e1");
    const snap = JSON.stringify({ v: 1, k: 9, r: [["0", 0, 5, "hello"]] });
    r = await say(h, s11.token, SYNC({ to: e11.memberId, toTab: "e1", nonce: "abc", part: 0, parts: 1, state: snap, extra: "x" }));
    assert.equal(r.status, 400, "an unknown field is refused");
    r = await say(h, s11.token, SYNC({ to: e11.memberId, toTab: "e1", nonce: "abc", part: 0, parts: 1, state: snap }));
    assert.equal(r.status, 202); assert.equal(r.json.delivered, 1, "one stream: the member's asking tab");
    const ans = await se1.wait(e => e.event === "sync" && e.data.to === e11.memberId);
    assert.equal(ans.data.state, snap); assert.equal(ans.data.extra, undefined); assert.equal(ans.data.member, s11.memberId);
    await sleep(150);
    assert.ok(!se2.events.some(e => e.event === "sync"), "the member's other tab gets no answer");
    assert.ok(!sv.events.some(e => e.event === "sync" && e.data.to), "nor does anyone else");
    assert.equal((await say(h, s11.token, SYNC({ to: s11.memberId, nonce: "abc", part: 0, parts: 1, state: snap }))).json.delivered, 0, "an answer to oneself goes nowhere");
    for (const extra of [{ to: "nobody", nonce: "a", part: 0, parts: 1, state: "" }, { to: e11.memberId, nonce: "a", part: 1, parts: 1, state: "" }, { to: e11.memberId, nonce: "a", part: 0, parts: 65, state: "" }, { to: e11.memberId, nonce: "A!", part: 0, parts: 1, state: "" }, { to: e11.memberId, nonce: "a", part: 0, parts: 1, state: "s".repeat(3601) }, { to: e11.memberId, nonce: "a", part: 0, parts: 1 }])
      assert.equal((await say(h, s11.token, SYNC(extra))).status, 400, JSON.stringify(extra).slice(0, 80));
  });

  test("LV-12 S7: op and sync messages have their own per-member budget; size caps stay", async () => {
    // The budgets refill with time: on the server's real clock a busy machine (the 24 requests taking long enough to earn a
    // few tokens back) let extra messages through. The server's clock is pinned here and only moves when the test says so.
    let at = Date.now(); const tick = ms => { at += ms; };
    const h4 = await startSpaces({ TRELLIS_SYNC_LIVE_RATE: "5", TRELLIS_SYNC_LIVE_OP_RATE: "10" }, { clock: () => new Date(at) });
    try {
      const s4 = await h4.mkSpace("Budget"); const e4 = await h4.member(s4.spaceId, "editor");
      const codes = [];
      for (let i = 0; i < 12; i++) codes.push((await say(h4, e4.token, cursor("p1", i))).status);
      assert.ok(codes.includes(429), "the cursor budget runs out: " + codes);
      const opCodes = [];
      for (let i = 0; i < 24; i++) opCodes.push((await say(h4, e4.token, OP([typed("s1", "a")]))).status);
      const okOps = opCodes.filter(c => c === 202).length;
      assert.ok(okOps >= 19 && okOps <= 22, "typing still goes through on its own budget (a burst of twice 10): " + opCodes);
      const r = await say(h4, e4.token, OP([typed("s1", "a")]));
      assert.equal(r.status, 429); assert.equal(r.json.code, "live_rate"); assert.ok(r.json.retryAfterMs > 0);
      assert.equal((await say(h4, e4.token, SYNC({ want: true }))).status, 429, "sync counts against the op budget");
      assert.equal((await say(h4, e4.token, cursor("p1", 1))).status, 429, "over both budgets: refused before the body is read");
      tick(250);
      assert.equal((await say(h4, e4.token, OP([typed("s1", "a")]))).status, 202, "the op budget refills");
      const big = OP([typed("s1", "y".repeat(1000)), typed("s1", "y".repeat(1000)), typed("s1", "y".repeat(1000)), typed("s1", "y".repeat(1000))]);
      tick(150);
      assert.equal((await say(h4, e4.token, big)).status, 413, "the 4 KB body cap applies to ops");
    } finally { await h4.close(); }
  });

  test("LV-13 S7: an end-to-end space relays no op or sync (step S8 seals them)", async () => {
    const e2e = await h.mkSpace("SealedOps", { e2e: true }); const m = await h.member(e2e.spaceId, "editor");
    const watcher = await live(e2e.token, "w");
    for (const body of [OP([typed("s1", "secret")]), SYNC({ want: true })]) {
      const r = await say(h, m.token, body);
      assert.equal(r.status, 403, body.kind); assert.equal(r.json.code, "live_e2e");
    }
    await sleep(150);
    assert.ok(!watcher.events.some(e => e.event === "op" || e.event === "sync"), "nothing fanned out: " + JSON.stringify(watcher.events.map(e => e.event)));
  });
});

/* LV-14 (pentest 2026-12): the keep-alive ping re-checks the member on every tick; a throw anywhere in that check (the space
   lookup, ending the stream, writing) is caught and logged, never an unhandled rejection that the process-wide policy
   (src/process-guard.js) would have to log as a bug. Unit test: createLive with a fake spaces object and mocked timers. */
test("LV-14 a failing ping check is caught and logged, not an unhandled rejection; a load failure skips one ping", async t => {
  const { EventEmitter } = require("node:events");
  const { createLive } = require("../src/live");
  const warns = [];
  let mode = "throw-lookup";
  const spaces = {
    load: async () => { if (mode === "reject-load") throw new Error("disk gone"); return { members: {} }; },
    lookup: () => { if (mode === "throw-lookup") throw new Error("lookup exploded"); return { status: "active", m: { tokenId: "tok1" } }; },
  };
  const unhandled = [];
  const onUnhandled = e => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  t.mock.timers.enable({ apis: ["setInterval"] });
  const settle = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
  try {
    const live = createLive({ spaces, config: {}, logger: { warn: (m, f) => warns.push([m, f]), debug() {} } });
    const req = Object.assign(new EventEmitter(), { headers: {}, socket: null });
    const written = [];
    const res = Object.assign(new EventEmitter(), { writableLength: 0, writeHead() {}, write: s => { written.push(s); return true; }, end() {}, socket: null });
    await live.route(req, res, { M: "GET", auth: { kind: "member", ns: "a".repeat(64), memberId: "m1", id: "tok1", rank: 0 }, q: { tab: "t1" }, send() {} });
    t.mock.timers.tick(25000); await settle();
    assert.ok(warns.some(([m, f]) => /ping check failed/.test(m) && /lookup exploded/.test(f.err)), JSON.stringify(warns));
    mode = "reject-load"; warns.length = 0;
    t.mock.timers.tick(25000); await settle();
    assert.ok(warns.some(([, f]) => /disk gone/.test(f.err)), "a load failure is logged and the stream stays");
    mode = "ok"; const before = written.length;
    t.mock.timers.tick(25000); await settle();
    assert.ok(written.slice(before).some(s => /event: ping/.test(s)), "the next ping goes out");
    assert.equal(unhandled.length, 0, String(unhandled[0]));
    live.closeAll();
  } finally { process.removeListener("unhandledRejection", onUnhandled); }
});
