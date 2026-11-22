/* Red team R16 on the server (end-to-end encrypted spaces; src/space-e2e.js, src/delta.js, vendor/roster.js).
   R16S-08 (R16-08) a roster POST past the daily budget is refused before any signature is verified (the stored roster is
           verified once and kept per space); a member's refused roster POSTs are limited per minute (429 roster_rate)
   Run: cd server && node --test test/redteam-r16.test.js */
"use strict";
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSpaces } = require("./helpers");
const Roster = require("../vendor/roster.js");

const signer = keys => ({ kid: keys.kid, sign: bytes => new Uint8Array(crypto.sign("sha256", Buffer.from(bytes), { key: keys.signKey, dsaEncoding: "ieee-p1363" })) });
let hlcN = 0;
const hlc = (ms = Date.now()) => (ms.toString(36).padStart(9, "0") + (++hlcN % 1679616).toString(36).padStart(4, "0")) + "srvtest";
const WRAP = k => "w1." + Buffer.from("wrap-for-" + k).toString("base64url") + ".aaaa.bbbb";

describe("red team R16: end-to-end encrypted spaces on the server", () => {
  let h, n = 0;
  before(async () => { h = await startSpaces(); });
  after(() => h.close());
  const roster = (sp, token) => h.api("GET", `/v1/spaces/${sp.spaceId}/roster`, { token });
  const post = (sp, token, ops) => h.api("POST", `/v1/spaces/${sp.spaceId}/roster`, { token, body: { ops } });
  const op = (sp, keys, body, parents, at) => Roster.signOp({ ch: "space:" + sp.spaceId, parents, at: at || hlc(), op: body }, signer(keys));
  async function space(name) {
    const sp = await h.mkSpace(name, { e2e: true, node: "r16own" + (++n) });
    const gen = await op(sp, sp.keys, { type: "genesis", admin: sp.kid, signPub: sp.keys.signPub, dhPub: sp.keys.dhPub, name, kind: "space", nodes: [sp.node], wrap: WRAP(sp.kid) }, []);
    const r = await post(sp, sp.token, [gen]); assert.equal(r.status, 201, r.text);
    sp.gen = gen; sp.heads = async () => (await roster(sp, sp.token)).json.heads; sp.ops = async () => (await roster(sp, sp.token)).json.ops;
    return sp;
  }
  const addOp = (m, role) => ({ type: "add", kid: m.kid, signPub: m.keys.signPub, dhPub: m.keys.dhPub, role, nodes: [m.node], name: role, wrap: WRAP(m.kid) });
  async function team(name) {
    const sp = await space(name); const adm = await h.member(sp.spaceId, "admin"); const ed = await h.member(sp.spaceId, "editor");
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(adm, "admin"), await sp.heads())])).status, 201);
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(ed, "editor"), await sp.heads())])).status, 201);
    return { sp, adm, ed };
  }
  async function flood(sp, who, count, body) {
    let heads = await sp.heads(), posted = 0;
    while (posted < count) {
      const batch = []; for (let i = 0; i < 16 && posted + batch.length < count; i++) { const x = await op(sp, who.keys, body(posted + i), heads); batch.push(x); heads = [x.id]; }
      const r = await post(sp, who.token, batch); if (r.status !== 201) return [posted, r];
      posted += batch.length;
    }
    return [posted, null];
  }

  test("R16S-08 (R16-08) past the daily budget a roster POST is refused before any verification; refused POSTs are rate-limited per member", async () => {
    const { sp, adm, ed } = await team("Rate");
    const [pa, ra] = await flood(sp, adm, 400, i => ({ type: "role", kid: ed.kid, role: i % 2 ? "editor" : "viewer" }));
    assert.ok(ra && ra.status === 429 && ra.json.code === "roster_budget", `the admin's budget is spent (${pa})`);
    const create = Roster.create; let made = 0; Roster.create = (...a) => { made++; return create(...a); };
    const codes = [];
    try {
      for (let i = 0; i < 40; i++) { const r = await post(sp, adm.token, [await op(sp, adm.keys, { type: "role", kid: ed.kid, role: "viewer" }, await sp.heads())]); codes.push(r.json && r.json.code); }
    } finally { Roster.create = create; }
    assert.equal(made, 0, "no roster rebuilt (no signature verified again) for a POST past the budget");
    const refused = codes.filter(c => c), first = codes.indexOf("roster_rate");
    assert.ok(refused.slice(0, 19).every(c => c === "roster_budget") && first >= 0, JSON.stringify(codes));
    assert.equal(codes.slice(0, first).filter(c => c === "roster_budget").length, 19, "after 20 refused POSTs in a minute (the flood's and 19 more) the next is rate-limited");
    // the owner is not held back by the admin's refusals
    const v = await h.member(sp.spaceId, "viewer");
    assert.equal((await post(sp, sp.token, [await op(sp, sp.keys, addOp(v, "viewer"), await sp.heads())])).status, 201);
  });
});
