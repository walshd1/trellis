"use strict";
/* Collaboration inside a shared space (round "collab"; src/space-collab.js): chat, notices (mentions), push to members.

   COL-01  every new route × role (pending, viewer, commenter, editor, admin, owner): default deny at the gate, and what each
           role gets past it (viewers read the chat and their inbox, commenters and up post and notify; pending: nothing)
   COL-02  chat rules: ids unique, text required, edit own only, delete own (admins any), replies to known messages, reactions
           one emoji; the live channel announces each operation by its number only
   COL-03  notices: active members other than the sender only, each member reads only its own inbox, the live channel tells
           the recipient alone
   COL-04  end-to-end spaces: plain chat and notices refused, a box of another kid or a future epoch refused, sealed boxes
           stored as they are; a plain space refuses sealed ones
   COL-04b end-to-end chat attachments (wave G): a sealed post names its opaque attachment paths in clear (validated, stored as
           att), viewers read the sealed body, the orphan sweep keeps it
   COL-05  rate limits like the neighbours: chat operations and notices per member token per minute (429 collab_rate)
   COL-06  push: a member registers its device; a notice pushes the excerpt, but only generic words when the device asked
           for private previews (app lock) or the space is end-to-end encrypted; removed members get nothing
   Run: cd server && node --test test/space-collab.test.js */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const WP = require("../src/webpush");
const { startSpaces } = require("./helpers");

function openLive(base, token, tab = "t1") {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab);
    const out = { events: [] };
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      let buf = ""; res.setEncoding("utf8");
      res.on("data", c => { buf += c; let i; while ((i = buf.indexOf("\n\n")) >= 0) { const b = buf.slice(0, i); buf = buf.slice(i + 2); let ev = "message", data = ""; for (const l of b.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); } if (data) { try { out.events.push({ event: ev, data: JSON.parse(data) }); } catch { /* bad */ } } } });
      out.close = () => req.destroy();
      setTimeout(() => resolve(out), 80);
    });
    req.on("error", reject); req.end();
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const box = (sp, kid, k, extra = {}) => Object.assign({ format: "trellis-space-box", v: 1, k, ch: "space:" + sp.spaceId, epoch: 1, kid, ctr: Date.now(), iv: "AAAAAAAAAAAAAAAA", data: "c2VhbGVk", sig: "A".repeat(86) + "==" }, extra);

function fakePush() {
  const got = [];
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys(); const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => { const ch = []; req.on("data", c => ch.push(c)); req.on("end", () => { let p = null; try { p = JSON.parse(WP.decrypt(Buffer.concat(ch), { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString("utf8")); } catch { p = null; } got.push({ path: req.url, payload: p }); res.writeHead(201); res.end(); }); });
  return new Promise(r => server.listen(0, "127.0.0.1", () => { const base = `http://127.0.0.1:${server.address().port}`; r({ got, sub: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) }); }));
}

describe("collaboration in shared spaces (src/space-collab.js)", () => {
  let h, sp, tok = {}, mem = {}, push;
  before(async () => {
    push = await fakePush();
    h = await startSpaces({ TRELLIS_SYNC_HOOK_ALLOW_HOSTS: "127.0.0.1", TRELLIS_SYNC_CHAT_RATE: "1000", TRELLIS_SYNC_NOTIFY_RATE: "1000" });
    sp = await h.mkSpace("Collab");
    tok.owner = sp.token; mem.owner = sp.memberId;
    for (const role of ["pending", "viewer", "commenter", "editor", "admin"]) { const m = await h.member(sp.spaceId, role); tok[role] = m.token; mem[role] = m.memberId; }
  });
  after(async () => { await h.close(); await push.close(); });
  const P = (sub, t, method = "GET", body) => h.api(method, `/v1/spaces/${sp.spaceId}/${sub}`, { token: t, body });

  test("COL-01 every new route × role: the gate denies by default, each role gets only its share", async () => {
    const ROLES = ["pending", "viewer", "commenter", "editor", "admin", "owner"];
    const want = { "GET chat": "viewer", "POST chat": "commenter", "POST notify": "commenter", "GET inbox": "viewer", "GET push": "viewer", "DELETE push": "viewer" };
    const rank = r => ROLES.indexOf(r);
    let i = 0;
    for (const [k, min] of Object.entries(want)) {
      const [M, sub] = k.split(" ");
      for (const role of ROLES) {
        const body = sub === "chat" && M === "POST" ? { op: "msg", id: "msg" + role + (++i) + "x", text: "hi from " + role } : sub === "notify" ? { to: [role === "owner" ? mem.editor : mem.owner], kind: "mention", coll: "tasks", id: "t1", where: "notes", excerpt: "x" } : undefined;
        const r = await P(sub, tok[role], M, body);
        if (rank(role) >= rank(min)) assert.ok(r.status < 300, `${role} ${k}: ${r.status} ${r.text}`);
        else { assert.equal(r.status, 403, `${role} ${k}`); assert.equal(r.json.code, "space_forbidden", `${role} ${k}`); }
      }
    }
    // methods and sub-paths no entry names stay denied, for every role
    for (const role of ROLES) for (const [M, sub] of [["PUT", "chat"], ["DELETE", "chat"], ["GET", "notify"], ["POST", "inbox"], ["GET", "chat/x1"], ["PATCH", "push"]]) {
      const r = await P(sub, tok[role], M, M === "GET" ? undefined : {}); assert.equal(r.status, 403, `${role} ${M} ${sub}`);
    }
    // no member token, or a server token: not a member route
    assert.equal((await h.api("GET", `/v1/spaces/${sp.spaceId}/chat`, { token: null })).status, 401);
    assert.equal((await h.api("GET", `/v1/spaces/${sp.spaceId}/chat`)).status, 403, "a server token is not a member");
    // another space's member cannot read this space's chat (its token works in its own space only)
    const other = await h.mkSpace("Other");
    assert.equal((await h.api("GET", `/v1/spaces/${sp.spaceId}/chat`, { token: other.token })).status, 404);
  });

  test("COL-02 chat rules, and the live channel announces operations by number only", async () => {
    const lv = await openLive(h.base, tok.viewer, "v");
    let r = await P("chat", tok.editor, "POST", { op: "msg", id: "m-alpha1", text: "  Hello‮ team  " });
    assert.equal(r.status, 201); const n1 = r.json.n;
    assert.equal((await P("chat", tok.editor, "POST", { op: "msg", id: "m-alpha1", text: "again" })).json.code, "msg_exists");
    assert.equal((await P("chat", tok.editor, "POST", { op: "msg", id: "m-empty1", text: "   " })).status, 400);
    assert.equal((await P("chat", tok.editor, "POST", { op: "msg", id: "m-reply1", text: "re", reply: "m-nobody" })).status, 400);
    assert.equal((await P("chat", tok.commenter, "POST", { op: "msg", id: "m-reply2", text: "re", reply: "m-alpha1" })).status, 201);
    assert.equal((await P("chat", tok.commenter, "POST", { op: "edit", id: "m-alpha1", text: "mine now" })).json.code, "own_message");
    assert.equal((await P("chat", tok.commenter, "POST", { op: "del", id: "m-alpha1" })).json.code, "own_message");
    assert.equal((await P("chat", tok.editor, "POST", { op: "edit", id: "m-alpha1", text: "Hello all" })).status, 201);
    assert.equal((await P("chat", tok.commenter, "POST", { op: "react", id: "m-alpha1", emoji: "<b>" })).status, 400);
    assert.equal((await P("chat", tok.commenter, "POST", { op: "react", id: "m-alpha1", emoji: "👍" })).status, 201);
    assert.equal((await P("chat", tok.admin, "POST", { op: "del", id: "m-reply2" })).status, 201, "admins delete any message");
    assert.equal((await P("chat", tok.editor, "POST", { op: "msg", id: "m-ref001", text: "see", ref: { coll: "tasks", id: "t1" } })).status, 201);
    assert.equal((await P("chat", tok.editor, "POST", { op: "msg", id: "m-ref002", text: "see", ref: { coll: "people", id: "t1" } })).status, 400);
    assert.equal((await P("chat", tok.editor, "POST", { sealed: box(sp, "a".repeat(26), "chat") })).json.code, "e2e_only");
    const g = await P("chat?since=" + (n1 - 1), tok.viewer);
    assert.equal(g.status, 200);
    const first = g.json.ops.find(o => o.n === n1);
    assert.equal(first.text, "Hello team"); assert.equal(first.by, mem.editor); assert.equal(first.op, "msg");
    assert.deepEqual(g.json.ops.map(o => o.op), ["msg", "msg", "edit", "react", "del", "msg"]);
    await sleep(60);
    const ev = lv.events.filter(e => e.event === "chat");
    assert.ok(ev.length >= 6, "a chat event per operation"); assert.deepEqual(Object.keys(ev[0].data).sort(), ["at", "by", "n"], "no text on the live channel");
    lv.close();
  });

  test("COL-03 notices: members only, never yourself, each member reads its own inbox, the live channel tells the recipient alone", async () => {
    const lvE = await openLive(h.base, tok.editor, "e"), lvC = await openLive(h.base, tok.commenter, "c");
    assert.equal((await P("notify", tok.owner, "POST", { to: [mem.owner], kind: "mention", coll: "tasks", id: "t1" })).status, 400);
    assert.equal((await P("notify", tok.owner, "POST", { to: [mem.pending], kind: "mention", coll: "tasks", id: "t1" })).json.code, "not_member", "a pending member gets no notices");
    assert.equal((await P("notify", tok.owner, "POST", { to: ["m0000000000000000"], kind: "mention", coll: "tasks", id: "t1" })).status, 404);
    assert.equal((await P("notify", tok.owner, "POST", { to: [mem.editor], kind: "mention" })).status, 400, "a notice names an item or a message");
    assert.equal((await P("notify", tok.owner, "POST", { to: Array(21).fill(mem.editor), kind: "mention", coll: "tasks", id: "t1" })).status, 201, "duplicates collapse");
    // a control character is refused by the inbound gate (it was stripped by the handler before the gate)
    const bel = await P("notify", tok.commenter, "POST", { to: [mem.editor], kind: "mention", coll: "pages", id: "p1", title: "Meeting\u0007 notes", where: "comment", excerpt: "@editor look\u0007 here" });
    assert.equal(bel.status, 400); assert.equal(bel.json.reason, "control_char");
    const r = await P("notify", tok.commenter, "POST", { to: [mem.editor], kind: "mention", coll: "pages", id: "p1", title: "Meeting notes", where: "comment", excerpt: "@editor look here" });
    assert.equal(r.status, 201);
    const mine = await P("inbox", tok.editor); const theirs = await P("inbox", tok.commenter);
    const it = mine.json.items.find(x => x.n === r.json.n[0]);
    assert.deepEqual([it.from, it.to, it.coll, it.id, it.title, it.where, it.excerpt], [mem.commenter, mem.editor, "pages", "p1", "Meeting notes", "comment", "@editor look here"]); // the title too (round-11 FULL-APPFLOWY N2)
    assert.ok(!theirs.json.items.some(x => x.to !== mem.commenter), "nobody reads another member's notices");
    assert.equal((await P("inbox?since=" + it.n, tok.editor)).json.items.length, 0);
    await sleep(60);
    assert.ok(lvE.events.some(e => e.event === "notify" && e.data.n === it.n)); assert.ok(!lvC.events.some(e => e.event === "notify" && e.data.n === it.n));
    lvE.close(); lvC.close();
  });

  test("COL-04 end-to-end spaces: sealed boxes only, of the member's own kid, under a known epoch", async () => {
    const e = await h.mkSpace("Sealed", { e2e: true });
    const c = await h.member(e.spaceId, "commenter"); const v = await h.member(e.spaceId, "viewer");
    const E = (sub, t, method = "GET", body) => h.api(method, `/v1/spaces/${e.spaceId}/${sub}`, { token: t, body });
    assert.equal((await E("chat", c.token, "POST", { op: "msg", id: "m-plain1", text: "hi" })).json.code, "e2e_sealed");
    assert.equal((await E("notify", c.token, "POST", { to: [e.memberId], kind: "mention", coll: "tasks", id: "t1" })).json.code, "e2e_sealed");
    assert.equal((await E("chat", c.token, "POST", { sealed: box(e, e.kid, "chat") })).json.code, "roster_signer", "another member's kid");
    assert.equal((await E("chat", c.token, "POST", { sealed: box(e, c.kid, "note") })).json.code, "e2e_sealed", "a notice box is not a chat op");
    assert.equal((await E("chat", c.token, "POST", { sealed: box(e, c.kid, "chat", { epoch: 9 }) })).json.code, "e2e_epoch");
    assert.equal((await E("chat", c.token, "POST", { sealed: box(e, c.kid, "chat", { extra: 1 }) })).status, 400);
    assert.equal((await E("chat", c.token, "POST", { sealed: box(sp, c.kid, "chat") })).status, 400, "a box of another space");
    const ok = await E("chat", c.token, "POST", { sealed: box(e, c.kid, "chat") }); assert.equal(ok.status, 201);
    const n = await E("notify", c.token, "POST", { to: [v.memberId], sealed: box(e, c.kid, "note") }); assert.equal(n.status, 201);
    const g = await E("chat", v.token); assert.equal(g.json.ops[0].sealed.data, "c2VhbGVk"); assert.equal(g.json.ops[0].text, undefined);
    const ib = await E("inbox", v.token); assert.equal(ib.json.items[0].sealed.k, "note"); assert.equal(ib.json.items[0].excerpt, undefined);
    assert.equal((await E("notify", v.token, "POST", { to: [c.memberId], sealed: box(e, v.kid, "note") })).status, 403, "viewers send no notices");
  });

  test("COL-04b end-to-end chat attachments (wave G): sealed bodies under opaque paths, named in clear only by path, kept by the orphan sweep", async () => {
    const e = await h.mkSpace("Sealed files", { e2e: true });
    const ed = await h.member(e.spaceId, "editor"); const v = await h.member(e.spaceId, "viewer");
    const E = (sub, t, method = "GET", body) => h.api(method, `/v1/spaces/${e.spaceId}/${sub}`, { token: t, body });
    const p = "chat/" + "ab".repeat(16) + ".bin";
    assert.equal((await h.api("PUT", "/v1/attachments/" + p, { token: ed.token, raw: Buffer.from("TRF1sealed-bytes"), headers: { "Content-Type": "application/octet-stream" } })).status, 201, "an editor uploads the sealed body");
    for (const bad of ["chat/x.bin", ["../x"], ["chat/../data.json"], [p, p, p, p, p], [7]]) {
      const r = await E("chat", ed.token, "POST", { sealed: box(e, ed.kid, "chat"), files: bad });
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60) + ": " + r.text);
    }
    assert.equal((await E("chat", ed.token, "POST", { sealed: box(e, ed.kid, "chat"), files: [p] })).status, 201);
    const g = await E("chat", v.token); const op = g.json.ops[g.json.ops.length - 1];
    assert.deepEqual(op.att, [p], "the path is stored next to the sealed box"); assert.equal(op.files, undefined);
    assert.equal((await h.api("GET", "/v1/attachments/" + p, { token: v.token })).status, 200, "a viewer reads the sealed body");
    const fs = require("node:fs"), path = require("node:path");
    const dir = fs.readdirSync(h.dataDir).map(d => path.join(h.dataDir, d)).find(d => fs.existsSync(path.join(d, "attachments", p)));
    const old = (Date.now() - 10 * 60000) / 1000; fs.utimesSync(path.join(dir, "attachments", p), old, old);
    const orph = await h.api("POST", "/v1/attachments/orphans", { token: e.token });
    assert.equal(orph.status, 200, orph.text);
    assert.ok(!(orph.json.orphans || []).includes(p), "the sweep keeps it: " + orph.text);
  });

  test("COL-05 rate limits per member token (429 collab_rate)", async () => {
    const h2 = await startSpaces({ TRELLIS_SYNC_CHAT_RATE: "3", TRELLIS_SYNC_NOTIFY_RATE: "2" });
    try {
      const s2 = await h2.mkSpace("Busy"); const ed = await h2.member(s2.spaceId, "editor");
      const C = (t, body, sub = "chat") => h2.api("POST", `/v1/spaces/${s2.spaceId}/${sub}`, { token: t, body });
      for (let i = 0; i < 3; i++) assert.equal((await C(ed.token, { op: "msg", id: "msg-rate" + i, text: "x" })).status, 201);
      const r = await C(ed.token, { op: "msg", id: "msg-rate9", text: "x" }); assert.equal(r.status, 429); assert.equal(r.json.code, "collab_rate");
      assert.equal((await C(s2.token, { op: "msg", id: "msg-ownr1", text: "x" })).status, 201, "another member's budget is its own");
      assert.equal((await C(ed.token, { to: [s2.memberId], kind: "mention", coll: "tasks", id: "t1" }, "notify")).status, 201);
      assert.equal((await C(ed.token, { to: [s2.memberId], kind: "mention", coll: "tasks", id: "t1" }, "notify")).status, 201);
      assert.equal((await C(ed.token, { to: [s2.memberId], kind: "mention", coll: "tasks", id: "t1" }, "notify")).json.code, "collab_rate");
    } finally { await h2.close(); }
  });

  test("COL-06 push: excerpts for plain devices, generic words with private previews or in e2e spaces, none after removal", async () => {
    const g = await P("push", tok.editor); assert.equal(g.status, 200); assert.equal(WP.unb64u(g.json.publicKey).length, 65); assert.equal(g.json.registered, 0);
    assert.equal((await P("push", tok.editor, "POST", { subscription: { endpoint: "http://push.example.com/x", keys: push.sub("x").keys } })).status, 400, "push services over https only");
    assert.equal((await P("push", tok.editor, "POST", { subscription: push.sub("ed"), labels: { mention: "Erwähnung", private: "Neue Mitteilung" } })).status, 201);
    assert.equal((await P("push", tok.commenter, "POST", { subscription: push.sub("cm"), private: true, labels: { private: "Something new" } })).status, 201);
    assert.equal((await P("push", tok.editor)).json.registered, 1);
    push.got.length = 0;
    await P("notify", tok.owner, "POST", { to: [mem.editor, mem.commenter], kind: "mention", coll: "tasks", id: "t1", where: "notes", excerpt: "Secret launch plan" });
    for (let i = 0; i < 50 && push.got.length < 2; i++) await sleep(20);
    const ed = push.got.find(x => x.path === "/push/ed"), cm = push.got.find(x => x.path === "/push/cm");
    assert.ok(ed && cm, JSON.stringify(push.got));
    assert.match(ed.payload.title, /^Erwähnung · Collab$/); assert.match(ed.payload.body, /Secret launch plan/); assert.match(ed.payload.body, /^Olive: /);
    assert.equal(cm.payload.body, "Something new"); assert.equal(cm.payload.title, "Trellis"); assert.ok(!JSON.stringify(cm.payload).includes("Secret"), "private previews: no task text");
    // an end-to-end space never pushes text, whatever the device asked for
    const e = await h.mkSpace("Sealed push", { e2e: true }); const em = await h.member(e.spaceId, "editor");
    assert.equal((await h.api("POST", `/v1/spaces/${e.spaceId}/push`, { token: em.token, body: { subscription: push.sub("e2e"), labels: { mention: "M", private: "Private" } } })).status, 201);
    push.got.length = 0;
    assert.equal((await h.api("POST", `/v1/spaces/${e.spaceId}/notify`, { token: e.token, body: { to: [em.memberId], sealed: box(e, e.kid, "note") } })).status, 201);
    for (let i = 0; i < 50 && !push.got.length; i++) await sleep(20);
    assert.equal(push.got[0].payload.body, "Private"); assert.equal(push.got[0].payload.private, true);
    // DELETE removes the device; a removed member is no longer a recipient at all
    assert.equal((await P("push", tok.commenter, "DELETE")).json.removed, 1);
    assert.equal((await h.api("DELETE", `/v1/spaces/${sp.spaceId}/members/${mem.editor}`, { token: tok.owner })).status, 200);
    assert.equal((await P("notify", tok.owner, "POST", { to: [mem.editor], kind: "mention", coll: "tasks", id: "t1" })).json.code, "not_member");
    assert.equal((await P("chat", tok.editor)).status, 401, "a removed member's token is revoked: it reads nothing");
  });
});
