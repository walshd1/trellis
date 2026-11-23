"use strict";
/* Shared spaces, content enforcement on plain spaces (src/space-content.js, src/spaces.js comments; docs/P2P-MULTIUSER-PLAN.md
   2.3, step S4).
   SE-01 a viewer's write attempts through every path fail and change nothing: delta entries, records and settings, a sealed
         batch, PUT /v1/data, REST (tasks, projects, areas, sections), attachments and blobs, capture, comments, publishing,
         MCP (no address can be made; the member token is no MCP secret), CalDAV (Basic and Bearer)
   SE-02 a commenter: editing a title is refused on every path (delta, PUT /v1/data, REST); comments are its only write: add,
         edit and delete its own (by = its member id, stamped with its own node), not another's; admins delete any
   SE-03 clock ownership: a pushed clock naming another member's node is refused (403 forged_clock) by delta records, delta
         patch entries and PUT /v1/data; the pusher's own node passes; a clock the server already holds passes; a copy
         without current clocks cannot replace one with them
   SE-04 createdBy: a new record names its own pusher; it never changes; REST creates get the member's id
   SE-05 the settings allow-list: allowed keys pass, others (syncedPlugins, workspaces, areas by default) are refused on
         delta, PUT /v1/data and REST; PATCH settingsAllow widens it (never with syncedPlugins)
   SE-06 publishing a space's content: admins and the owner only
   SE-07 a plain space takes no encrypted envelope or sealed batch
   SE-08 a commenter's comment and an editor's concurrent comment (by delta) both survive the merge */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { startSpaces, task, TOKEN_A } = require("./helpers");
const DL = require("../vendor/sync-delta.js");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const plainSnap = (tasks = {}, extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks, projects: {}, pages: {}, settings: {}, tombstones: {} }, extra);
/** A task with current per-field clocks written by node at ms. */
const ctask = (id, title, node, ms, extra = {}) => { const fields = Object.assign({ title }, extra); const clk = { "@": ms }; Object.keys(fields).forEach(k => { clk[k] = hlc(ms, node); }); return task(id, title, Object.assign({}, extra, { updatedAt: ms, createdAt: ms - 10, _clk: clk })); };

describe("shared spaces: content enforcement (S4)", () => {
  let h, s, ed, vw, cm, ad, ns, epoch;
  const T0 = Date.now();
  const data = async (token = s.token) => (await h.api("GET", "/v1/data", { token })).json;
  const del = async (who, node, key, body) => h.api("POST", "/v1/delta", { token: who.token, body: Object.assign({ v: 1, node, key, epoch, vector: {} }, body) });
  before(async () => {
    h = await startSpaces();
    s = await h.mkSpace("Enforce", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    vw = await h.member(s.spaceId, "viewer", { node: "vie1" });
    cm = await h.member(s.spaceId, "commenter", { node: "com1" });
    ad = await h.member(s.spaceId, "admin", { node: "adm1" });
    ns = crypto.createHash("sha256").update("space:" + s.spaceId).digest("hex");
    // the owner seeds the space; the editor becomes a known delta node (snapshot exchange)
    const seed = plainSnap({ t1: ctask("t1", "Seeded", "own1", T0, { createdBy: s.memberId, comments: [] }) });
    const p = await h.api("PUT", "/v1/data?delta=own1:0&dk=owner-key-000000000001", { token: s.token, body: seed });
    assert.equal(p.status, 200, p.text);
    const pe = await h.api("PUT", "/v1/data?delta=edi1:0&dk=editor-key-00000000001", { token: ed.token, body: plainSnap() });
    assert.equal(pe.status, 200, pe.text); epoch = pe.json.delta.epoch;
  });
  after(() => h.close());

  test("SE-01 a viewer's writes fail on every path and change nothing", async () => {
    const before = JSON.stringify(await data());
    const tk = ctask("v1", "by a viewer", "vie1", T0 + 100);
    const tries = {
      "delta records": await del(vw, "vie1", "viewer-key-0000000001", { full: [{ coll: "tasks", id: "v1", rec: tk }] }),
      "delta entries": await del(vw, "vie1", "viewer-key-0000000001", { entries: [{ id: hlc(T0 + 100, "vie1"), at: T0 + 100, node: "vie1", seq: 1, ops: [DL.opFor("tasks", "v1", undefined, tk)] }] }),
      "delta settings": await del(vw, "vie1", "viewer-key-0000000001", { settings: { tagColors: { v: { a: "#fff" }, m: T0 } } }),
      "sealed batch": await h.api("POST", "/v1/delta", { token: vw.token, body: { v: 1, enc: true, node: "vie1", epoch, batch: { format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2" }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==", node: "vie1", seq: 1 } } }),
      "PUT /v1/data": await h.api("PUT", "/v1/data", { token: vw.token, body: plainSnap({ v1: tk }) }),
      "REST task create": await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "x" } }),
      "REST task edit": await h.api("PATCH", "/v1/tasks/t1", { token: vw.token, body: { title: "x" } }),
      "REST task delete": await h.api("DELETE", "/v1/tasks/t1", { token: vw.token }),
      "REST project": await h.api("POST", "/v1/projects", { token: vw.token, body: { name: "x" } }),
      "REST area": await h.api("POST", "/v1/areas", { token: vw.token, body: { name: "x" } }),
      "REST section": await h.api("POST", "/v1/sections", { token: vw.token, body: { name: "x" } }),
      "attachment": await h.api("PUT", "/v1/attachments/t1/a.txt", { token: vw.token, raw: "hello", headers: { "Content-Type": "text/plain" } }),
      "blob": await h.api("PUT", "/v1/attachments/blobs/" + "a".repeat(64), { token: vw.token, raw: "hello", headers: { "Content-Type": "application/octet-stream" } }),
      "capture": await h.api("POST", "/v1/capture", { token: vw.token, body: { text: "x" } }),
      "comments": await h.api("POST", `/v1/spaces/${s.spaceId}/comments`, { token: vw.token, body: { coll: "tasks", id: "t1", op: "add", comment: { text: "hi" } } }),
      "publish": await h.api("POST", "/v1/publish", { token: vw.token, body: { kind: "page", ref: "t1", title: "x", doc: { md: "x" } } }),
      "MCP address": await h.api("POST", "/v1/mcp-url", { token: vw.token }),
      "CalDAV address": await h.api("POST", "/v1/calendar-feed", { token: vw.token }),
    };
    for (const [k, r] of Object.entries(tries)) assert.equal(r.status, 403, `${k}: ${r.status} ${r.text}`);
    const mcp = await fetch(h.base + "/mcp/" + vw.token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    assert.equal(mcp.status, 404, "the member token is no MCP secret");
    for (const auth of ["Basic " + Buffer.from("x:" + vw.token).toString("base64"), "Bearer " + vw.token]) {
      const r = await fetch(h.base + "/dav/", { method: "PROPFIND", headers: { Authorization: auth, Depth: "1" } }); assert.equal(r.status, 401, "CalDAV refuses the member token (" + auth.split(" ")[0] + ")");
    }
    assert.equal(JSON.stringify(await data()), before, "the space is unchanged");
  });

  test("SE-02 a commenter cannot edit a title (any path); comments are its only write, its own only", async () => {
    const t1 = (await data()).tasks.t1;
    const edited = Object.assign({}, t1, { title: "Commenter's title", updatedAt: t1.updatedAt + 5, _clk: Object.assign({}, t1._clk, { title: hlc(t1.updatedAt + 5, "com1"), "@": t1.updatedAt + 5 }) });
    const r1 = await del(cm, "com1", "commenter-key-000001", { full: [{ coll: "tasks", id: "t1", rec: edited }] });
    assert.equal(r1.status, 403, "delta: " + r1.text);
    assert.equal((await h.api("PUT", "/v1/data", { token: cm.token, body: plainSnap({ t1: edited }) })).status, 403, "PUT /v1/data");
    assert.equal((await h.api("PATCH", "/v1/tasks/t1", { token: cm.token, body: { title: "x" } })).status, 403, "REST");
    const c = p => h.api("POST", `/v1/spaces/${s.spaceId}/comments`, p);
    const add = await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "add", comment: { text: "Looks good" } } });
    assert.equal(add.status, 201, add.text); assert.equal(add.json.comment.by, cm.memberId);
    let rec = (await data()).tasks.t1;
    assert.equal(rec.title, "Seeded", "the title did not change");
    assert.equal(rec.comments.length, 1); assert.equal(rec.comments[0].text, "Looks good");
    assert.ok(rec._clk["@"] === rec.updatedAt && rec._clk.comments.endsWith("com1"), "stamped with the commenter's own node: " + rec._clk.comments);
    assert.ok(Object.keys(rec._clk).some(k => k.startsWith("comments.") && rec._clk[k].endsWith("com1")), "per-item clock of the comment");
    const cid = add.json.comment.id;
    const edit = await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "edit", comment: { id: cid, text: "Looks great" } } });
    assert.equal(edit.status, 200, edit.text); assert.equal((await data()).tasks.t1.comments[0].text, "Looks great");
    // another's comment: the editor adds one through the endpoint; the commenter may not touch it
    const other = await c({ token: ed.token, body: { coll: "tasks", id: "t1", op: "add", comment: { text: "Editor note" } } });
    assert.equal(other.status, 201);
    const e2 = await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "edit", comment: { id: other.json.comment.id, text: "hijacked" } } });
    assert.equal(e2.status, 403); assert.equal(e2.json.code, "own_comment");
    const d2 = await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "delete", comment: { id: other.json.comment.id } } });
    assert.equal(d2.status, 403); assert.equal(d2.json.code, "own_comment");
    assert.equal((await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "delete", comment: { id: cid } } })).status, 200, "deletes its own");
    assert.equal((await c({ token: ad.token, body: { coll: "tasks", id: "t1", op: "delete", comment: { id: other.json.comment.id } } })).status, 200, "an admin deletes any");
    rec = (await data()).tasks.t1; assert.equal(rec.comments.length, 0);
    assert.equal((await c({ token: cm.token, body: { coll: "tasks", id: "nope", op: "add", comment: { text: "x" } } })).status, 404);
    assert.equal((await c({ token: cm.token, body: { coll: "settings", id: "t1", op: "add", comment: { text: "x" } } })).status, 400);
    assert.equal((await c({ token: cm.token, body: { coll: "tasks", id: "t1", op: "add", comment: { text: "" } } })).status, 400);
  });

  test("SE-03 clock ownership: a clock naming another member's node is refused on every push path", async () => {
    const t1 = (await data()).tasks.t1; const m = t1.updatedAt + 1000;
    const forged = Object.assign({}, t1, { title: "Forged as the owner", updatedAt: m, _clk: Object.assign({}, t1._clk, { title: hlc(m, "own1"), "@": m }) });
    const r1 = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "t1", rec: forged }] });
    assert.equal(r1.status, 403, r1.text); assert.equal(r1.json.code, "forged_clock");
    const op = DL.opFor("tasks", "t1", JSON.stringify(t1), forged);
    const r2 = await del(ed, "edi1", "editor-key-00000000001", { entries: [{ id: hlc(m, "edi1"), at: m, node: "edi1", seq: 1, ops: [op] }] });
    assert.equal(r2.status, 403, "a patch entry: " + r2.text); assert.equal(r2.json.code, "forged_clock");
    const r3 = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap({ t1: forged }) });
    assert.equal(r3.status, 403, "PUT /v1/data: " + r3.text); assert.equal(r3.json.code, "forged_clock");
    const n = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "n1", rec: ctask("n1", "new, forged node", "zzz9", m) }] });
    assert.equal(n.json && n.status === 403 ? n.json.code : n.status, "forged_clock", "a new record's clocks must be the pusher's too");
    assert.equal((await data()).tasks.t1.title, "Seeded", "nothing was applied");
    // the editor's own node passes, keeping the clocks the server already holds (the owner's) as they are
    const mine = Object.assign({}, t1, { title: "Edited by the editor", updatedAt: m, _clk: Object.assign({}, t1._clk, { title: hlc(m, "edi1"), "@": m }) });
    const ok = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "t1", rec: mine }] });
    assert.equal(ok.status, 200, ok.text); assert.ok(ok.json.ok);
    assert.equal((await data()).tasks.t1.title, "Edited by the editor");
    // an older clock of another node the server holds a newer one for: harmless, passes
    const cur = (await data()).tasks.t1; const m2 = m + 10;
    const stale = Object.assign({}, cur, { status: "waiting", updatedAt: m2, _clk: Object.assign({}, cur._clk, { title: hlc(T0 - 5000, "own1"), status: hlc(m2, "edi1"), "@": m2 }) });
    const st = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "t1", rec: stale }] });
    assert.equal(st.status, 200, st.text); assert.equal((await data()).tasks.t1.title, "Edited by the editor", "the server's newer title clock wins");
    // dropping the clocks (the whole-record rule) cannot replace a record that has them
    const bare = Object.assign({}, (await data()).tasks.t1, { title: "No clocks, newer", updatedAt: m2 + 100000 }); delete bare._clk;
    const b = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap({ t1: bare }) });
    assert.equal(b.status, 403, b.text); assert.equal(b.json.code, "forged_clock");
  });

  test("SE-04 createdBy is the pusher's own member id and never changes", async () => {
    const m = T0 + 5000;
    const bad = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "c1", rec: ctask("c1", "Claims the owner made it", "edi1", m, { createdBy: s.memberId }) }] });
    assert.equal(bad.status, 403, bad.text); assert.equal(bad.json.code, "created_by");
    const good = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "c1", rec: ctask("c1", "Made by the editor", "edi1", m, { createdBy: ed.memberId }) }] });
    assert.equal(good.status, 200, good.text);
    const c1 = (await data()).tasks.c1; assert.equal(c1.createdBy, ed.memberId);
    const change = Object.assign({}, c1, { createdBy: s.memberId, updatedAt: m + 10, _clk: Object.assign({}, c1._clk, { createdBy: hlc(m + 10, "edi1"), "@": m + 10 }) });
    const r = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap({ c1: change }) });
    assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "created_by");
    const rest = await h.api("POST", "/v1/tasks", { token: ed.token, body: { title: "Over REST" } });
    assert.equal(rest.status, 201, rest.text);
    assert.equal((await data()).tasks[rest.json.id].createdBy, ed.memberId, "a REST create by a member gets its id");
  });

  test("SE-05 the settings allow-list", async () => {
    const ok = await del(ed, "edi1", "editor-key-00000000001", { settings: { tagColors: { v: { urgent: "#e00" }, m: Date.now() } } });
    assert.equal(ok.status, 200, ok.text);
    const sp = await del(ed, "edi1", "editor-key-00000000001", { settings: { syncedPlugins: { v: [{ id: "evil", code: "x" }], m: Date.now() } } });
    assert.equal(sp.status, 403, sp.text); assert.equal(sp.json.code, "setting_not_allowed");
    const ws = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap({}, { settings: { workspaces: [{ id: "x", name: "x" }] }, settingsMeta: { workspaces: Date.now() } }) });
    assert.equal(ws.status, 403, ws.text); assert.equal(ws.json.code, "setting_not_allowed");
    const ar = await h.api("POST", "/v1/areas", { token: ed.token, body: { name: "Area by REST" } });
    assert.equal(ar.status, 403, ar.text); assert.equal(ar.json.code, "setting_not_allowed");
    const st = await data(); assert.ok(!st.settings.syncedPlugins && !st.settings.workspaces); assert.deepEqual(st.settings.tagColors, { urgent: "#e00" });
    assert.equal((await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: s.token, body: { settingsAllow: ["tagColors", "areas"] } })).status, 200);
    assert.equal((await h.api("POST", "/v1/areas", { token: ed.token, body: { name: "Area by REST" } })).status, 201, "areas allowed now");
    assert.equal((await h.api("PATCH", "/v1/spaces/" + s.spaceId, { token: s.token, body: { settingsAllow: ["syncedPlugins"] } })).status, 400, "never syncedPlugins");
  });

  test("SE-06 publishing a space's content: admins and the owner only", async () => {
    const doc = { kind: "page", ref: "t1", title: "Public plan", doc: { md: "# Plan\n\nHello" } };
    const e = await h.api("POST", "/v1/publish", { token: ed.token, body: doc }); assert.equal(e.status, 403); assert.equal(e.json.code, "space_forbidden");
    assert.equal((await h.api("GET", "/v1/publish", { token: ed.token })).status, 403, "editors cannot list either");
    const a = await h.api("POST", "/v1/publish", { token: ad.token, body: doc }); assert.equal(a.status, 201, a.text);
    const page = await fetch(h.base + a.json.path); assert.equal(page.status, 200); assert.match(await page.text(), /Hello/);
    const list = await h.api("GET", "/v1/publish", { token: s.token }); assert.equal(list.status, 200); assert.equal(list.json.items.length, 1, "the owner sees the space's published items");
    const mine = await h.api("GET", "/v1/publish", { token: TOKEN_A }); assert.equal(mine.json.items.length, 0, "the owner's personal library has none of them");
    assert.equal((await h.api("DELETE", "/v1/publish/" + a.json.id, { token: s.token })).status, 200);
  });

  test("SE-07 a plain space takes no encrypted envelope or sealed batch", async () => {
    const env = { format: "trellis-sync-enc", v: 2, kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 310000 }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==" };
    const p = await h.api("PUT", "/v1/data", { token: ed.token, body: env, headers: { "If-Match": "*" } });
    assert.equal(p.status, 403, p.text); assert.equal(p.json.code, "encrypted_not_allowed");
    const b = await h.api("POST", "/v1/delta", { token: ed.token, body: { v: 1, enc: true, node: "edi1", epoch: null, batch: { format: "trellis-sync-enc", v: 3, kdf: { name: "PBKDF2" }, salt: "c2FsdA==", iv: "aXY=", data: "ZGF0YQ==", node: "edi1", seq: 1 } } });
    assert.equal(b.status, 403, b.text); assert.equal(b.json.code, "encrypted_not_allowed");
    assert.equal((await data()).format, "trellis-sync", "still plain");
  });

  test("SE-08 a commenter's comment and an editor's concurrent one both survive", async () => {
    const t1 = (await data()).tasks.t1;
    // the editor's copy (made before the commenter's comment), with its own comment stamped by its own node
    const m = Math.max(Date.now(), t1.updatedAt) + 50;
    const items = [{ id: "ced1", text: "Editor's thought", at: m, by: ed.memberId }];
    const SM = require("../vendor/sync-merge.js"); const CF = SM.CF;
    const mine = JSON.parse(JSON.stringify(t1)); const clk = Object.assign({}, mine._clk); const h1 = hlc(m, "edi1", 5);
    mine.comments = items; clk.comments = h1; CF.stamp("tasks", "comments", t1.comments, mine, clk, h1, { newId: () => "x" + Math.random().toString(36).slice(2), now: m }); clk["@"] = m; mine._clk = clk; mine.updatedAt = m;
    const add = await h.api("POST", `/v1/spaces/${s.spaceId}/comments`, { token: cm.token, body: { coll: "tasks", id: "t1", op: "add", comment: { text: "Commenter's thought" } } });
    assert.equal(add.status, 201, add.text);
    const r = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "t1", rec: mine }] });
    assert.equal(r.status, 200, r.text);
    const texts = (await data()).tasks.t1.comments.map(c => c.text).sort();
    assert.deepEqual(texts, ["Commenter's thought", "Editor's thought"], "both comments survive (per-item merge)");
    assert.ok(ns && epoch);
  });
});

/* Red team round 8 (R8-01, R8-02): the two exceptions of the clock-ownership rule admitted clocks naming another member into
   the stored copy. Each of SE-09…SE-12 failed before the fix (the PoCs of the report, run against the real server).
   SE-09 R8-01: a fabricated tombstone for an id the space never held, then a "revival" whose clocks all name another
         member (up to the purge): refused on delta and PUT, nothing stored; a purge of a never-held id without a writing
         node (PUT without ?delta=) is refused, with the pusher's own node it passes
   SE-10 R8-02: a whole-record copy that removes another member's checklist item (no per-item clock on the server) with a
         removal clock naming that member: refused, the item stays; the editor's own removal passes
   SE-11 the unit probe of both exceptions (check → merge against reference → verify): a foreign clock up to the purge that
         would revive a record, a foreign tombstone for an item the server does not hold: refused; the same with the
         pusher's node passes; a collected tombstone the server remembers passes; an outdated copy trashed whole passes
         with the value the server once held under that clock, and is refused with another value or unremembered
   SE-12 a value under another member's clock: the same clock as the server's with another value (it would win the merge by
         operation time), a field changed without a clock, a server copy without current clocks taken over without an edit
         of one's own, a clockless copy naming another member in modifiedBy: refused
   SE-13 honest devices keep syncing: a device that had not seen a purge revives the record with an edit of its own,
         carrying another member's clocks it got from the server (the server's own entries), even older ones (the server's
         newer value wins); a device's own removal and stale-copy takeover pass */
describe("shared spaces: red team R8 (foreign clocks never land)", () => {
  const CF = require("../vendor/sync-merge.js").CF;
  let h, s, ed, vic, epoch;
  const T = Date.now() - 600000; // every clock below in the past (no clamping)
  const data = async () => (await h.api("GET", "/v1/data", { token: s.token })).json;
  const del = async (who, node, key, body) => h.api("POST", "/v1/delta", { token: who.token, body: Object.assign({ v: 1, node, key, epoch, vector: {} }, body) });
  const EK = "editor-key-00000000001", VK = "victim-key-00000000001", OK_ = "owner-key-000000000001";
  const tclk = (rec, extra) => Object.assign({}, rec._clk, extra);
  before(async () => {
    h = await startSpaces();
    s = await h.mkSpace("R8", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    vic = await h.member(s.spaceId, "editor", { node: "vic1", name: "Victor" });
    let r = await h.api("PUT", "/v1/data?delta=own1:0&dk=" + OK_, { token: s.token, body: plainSnap() }); assert.equal(r.status, 200, r.text);
    r = await h.api("PUT", "/v1/data?delta=vic1:0&dk=" + VK, { token: vic.token, body: plainSnap() }); assert.equal(r.status, 200, r.text);
    r = await h.api("PUT", "/v1/data?delta=edi1:0&dk=" + EK, { token: ed.token, body: plainSnap() }); assert.equal(r.status, 200, r.text);
    epoch = r.json.delta.epoch;
  });
  after(() => h.close());

  test("SE-09 R8-01: no revival of a fabricated tombstone with another member's clocks", async () => {
    const tomb = T + 1000;
    const p = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "R", tomb }] });
    assert.equal(p.status, 200, "a purge from the pusher's own node: " + p.text);
    const clk = { "@": tomb + 1, title: hlc(tomb - 1, "vic1"), notes: hlc(tomb - 1, "vic1") };
    const forged = task("R", "I, Victor, approve wiring $50k", { notes: "attributed to Victor", createdBy: ed.memberId, updatedAt: tomb + 1, createdAt: T, _clk: clk });
    const r = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "R", rec: forged }] });
    assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "forged_clock");
    const q = await h.api("PUT", "/v1/data?delta=edi1:0&dk=" + EK, { token: ed.token, body: plainSnap({ R: forged }, { tombstones: { R: tomb } }) });
    assert.equal(q.status, 403, "PUT: " + q.text); assert.equal(q.json.code, "forged_clock");
    assert.ok(!(await data()).tasks.R, "nothing stored");
    // a purge carries no body: for an id the space never held it must name one of the pusher's devices
    const np = await h.api("PUT", "/v1/data", { token: ed.token, body: plainSnap({}, { tombstones: { never1: T + 2000 } }) });
    assert.equal(np.status, 403, "PUT without ?delta=: " + np.text); assert.equal(np.json.code, "forged_clock");
    const wp = await h.api("PUT", "/v1/data?delta=edi1:0&dk=" + EK, { token: ed.token, body: plainSnap({}, { tombstones: { never1: T + 2000 } }) });
    assert.equal(wp.status, 200, "with the pusher's own node: " + wp.text);
  });

  test("SE-10 R8-02: no removal of another member's item under that member's name", async () => {
    const rec = task("L", "Victor's list", { createdBy: vic.memberId, updatedAt: T, createdAt: T - 10, steps: [{ id: "s1", text: "ship the release" }, { id: "s2", text: "pay the invoice" }], _clk: { "@": T, title: hlc(T, "vic1") } });
    const v = await del(vic, "vic1", VK, { full: [{ coll: "tasks", id: "L", rec }] }); assert.equal(v.status, 200, v.text);
    const cur = (await data()).tasks.L;
    const forged = Object.assign({}, cur, { steps: [{ id: "s2", text: "pay the invoice" }], updatedAt: T + 1, _clk: tclk(cur, { "@": T + 1, "steps.s1": "~" + hlc(T - 1, "vic1") }) });
    const r = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "L", rec: forged }] });
    assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "forged_clock");
    const q = await h.api("PUT", "/v1/data?delta=edi1:0&dk=" + EK, { token: ed.token, body: plainSnap({ L: forged }) });
    assert.equal(q.status, 403, "PUT: " + q.text);
    assert.deepEqual((await data()).tasks.L.steps.map(x => x.id), ["s1", "s2"], "the item stays");
    // the editor's own removal is an editor's right, under its own name
    const mine = Object.assign({}, cur, { steps: [{ id: "s2", text: "pay the invoice" }], updatedAt: T + 2 }); const mc = tclk(cur, { "@": T + 2, steps: hlc(T + 2, "edi1") });
    CF.stamp("tasks", "steps", cur.steps, mine, mc, hlc(T + 2, "edi1"), { newId: () => "n" + Math.random().toString(36).slice(2), now: T + 2 }); mine._clk = mc; // as js/sync/crdt.js stamps it
    const ok = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "L", rec: mine }] });
    assert.equal(ok.status, 200, ok.text);
    const after = (await data()).tasks.L; assert.deepEqual(after.steps.map(x => x.id), ["s2"]); assert.equal(after._clk["steps.s1"].slice(14), "edi1");
  });

  test("SE-11 the exceptions admit a foreign clock only where it loses (unit)", () => {
    const { createContentCheck } = require("../src/space-content.js"); const { mergeSnapshots } = require("../src/merge.js");
    const cc = createContentCheck({ memberId: "mEDITOR0000000001", nodes: ["edi1"], settingsAllow: [] });
    const sn = (tasks, tombs) => ({ tasks: tasks || {}, projects: {}, pages: {}, tombstones: tombs || {} });
    const push = (A, B, ctx) => { cc.check(A, B, [], ctx); if (!cc.verify) return "accepted"; const M = mergeSnapshots(cc.reference ? cc.reference(A) : A, B, { now: T + 1e6 }).snapshot; cc.verify(M); return "accepted"; };
    const refused = (A, B, ctx) => { try { return push(A, B, ctx); } catch (e) { return e.extra && e.extra.code; } };
    const P = T + 100000;
    // pre-purge: a purged record revived with a clock naming another node, up to the purge
    const rev = node => sn({ R: { id: "R", title: "forged", updatedAt: P + 5000, createdAt: 1, _clk: { "@": P + 5000, title: hlc(P - 1000, node) } } });
    assert.equal(refused(sn({}, { R: P }), rev("vic1")), "forged_clock", "a foreign clock up to the purge that would revive the record");
    assert.equal(refused(sn({}, { R: P }), rev("edi1")), "accepted", "the pusher's own");
    const old = sn({ R: { id: "R", title: "old", updatedAt: P - 60000, createdAt: 1, _clk: { "@": P - 60000, title: hlc(P - 60000, "vic1") } } });
    assert.equal(refused(sn({}, { R: P }), old), "accepted", "a pre-purge copy the purge wins against (nothing lands)");
    // old removal: a tombstone for an item the server holds no entry for, older than its newest write
    const srv = { id: "R2", title: "t", updatedAt: P, createdAt: 1, steps: [{ id: "s1", text: "victim item" }], _clk: { "@": P, title: hlc(P, "own1"), steps: hlc(P - 5000, "vic1") } };
    CF.stamp("tasks", "steps", [], srv, srv._clk, hlc(P - 5000, "vic1"), { newId: () => "n1", now: P - 5000 }); // per-item entries and their digest
    const ghost = node => sn({ R2: Object.assign({}, srv, { _clk: Object.assign({}, srv._clk, { "steps.ghost": "~" + hlc(P - 1, node) }) }) });
    assert.equal(refused(sn({ R2: srv }), ghost("vic1")), "forged_clock", "a foreign tombstone for an item the server does not hold");
    assert.equal(refused(sn({ R2: srv }), ghost("edi1")), "accepted", "the pusher's own");
    const { fingerprint } = require("../src/space-content.js"); const g = ghost("vic1");
    const collected = { p: {}, seen: new Set([fingerprint("tasks", "R2", g.tasks.R2, "steps.ghost")]) }; // src/space-grave.js seen.json
    assert.equal(refused(sn({ R2: srv }), g, { grave: collected }), "accepted", "a tombstone the server collected (its own entry)");
    // an older version of another member's write, trashed whole: with the value the server held under that clock it is the
    // server's own entry; with another value it is refused
    const live = { id: "R3", title: "v2", updatedAt: P, createdAt: 1, _clk: { "@": P, title: hlc(P, "vic1") } };
    const oldV = { id: "R3", title: "v1", updatedAt: P - 90000, createdAt: 1, _clk: { "@": P - 90000, title: hlc(P - 90000, "vic1") } };
    const trash = t => sn({ R3: Object.assign({}, oldV, { title: t, deletedAt: P + 60000, updatedAt: P + 60000, _clk: Object.assign({}, oldV._clk, { "@": P + 60000 }) }) });
    const was = { p: {}, seen: new Set([fingerprint("tasks", "R3", oldV, "title")]) };
    assert.equal(refused(sn({ R3: live }), trash("v1"), { grave: was }), "accepted", "an outdated copy trashed whole, with the server's earlier entry");
    assert.equal(refused(sn({ R3: live }), trash("Victor approves"), { grave: was }), "forged_clock", "the same clock with another value");
    assert.equal(refused(sn({ R3: live }), trash("v1")), "forged_clock", "an earlier entry the server does not remember");
  });

  test("SE-12 a value under another member's clock is refused", async () => {
    const base = task("V", "Victor's title", { createdBy: vic.memberId, updatedAt: T + 3000, createdAt: T, notes: "Victor's notes", _clk: { "@": T + 3000, title: hlc(T + 3000, "vic1"), notes: hlc(T + 3000, "vic1") } });
    assert.equal((await del(vic, "vic1", VK, { full: [{ coll: "tasks", id: "V", rec: base }] })).status, 200);
    const cur = (await data()).tasks.V;
    // the same clock as the server's, another value, a newer operation time (the per-field tie goes to the newer copy)
    const same = Object.assign({}, cur, { title: "Victor approves", updatedAt: cur.updatedAt + 10, _clk: tclk(cur, { "@": cur.updatedAt + 10 }) });
    const r = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "V", rec: same }] });
    assert.equal(r.status, 403, r.text); assert.equal(r.json.code, "forged_clock");
    // a field changed without a clock (the record's newest clock, Victor's, would stay its "last edited by")
    const bare = Object.assign({}, cur, { status: "waiting", updatedAt: cur.updatedAt + 20, _clk: tclk(cur, { "@": cur.updatedAt + 20 }) });
    const b = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "V", rec: bare }] });
    assert.equal(b.status, 403, b.text); assert.equal(b.json.code, "forged_clock");
    assert.equal((await data()).tasks.V.title, "Victor's title");
    // a server copy without current clocks (a REST edit), taken over whole with every clock still Victor's
    const pt = await h.api("PATCH", "/v1/tasks/V", { token: s.token, body: { notes: "edited over REST" } }); assert.equal(pt.status, 200, pt.text);
    const st = (await data()).tasks.V; assert.notEqual(st._clk["@"], st.updatedAt, "stale clocks");
    const take = Object.assign({}, cur, { title: "Victor approves", updatedAt: st.updatedAt + 100, _clk: tclk(cur, { "@": st.updatedAt + 100 }) });
    const tk = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "V", rec: take }] });
    assert.equal(tk.status, 403, tk.text); assert.equal(tk.json.code, "forged_clock");
    const stale2 = Object.assign({}, cur, { title: "Victor approves", updatedAt: st.updatedAt + 50 }); // clocks stale as well
    const tk2 = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "V", rec: stale2 }] });
    assert.equal(tk2.status, 403, "a stale copy over a stale copy: " + tk2.text); assert.equal(tk2.json.code, "forged_clock");
    const own =Object.assign({}, take, { title: "The editor's title", _clk: tclk(cur, { "@": st.updatedAt + 100, title: hlc(st.updatedAt + 100, "edi1") }) });
    const ok = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "V", rec: own }] });
    assert.equal(ok.status, 200, "an edit of its own takes a stale copy over: " + ok.text);
    // a clockless new record shows modifiedBy as its "last edited by": only the pusher's own
    const mb = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "W", rec: task("W", "Victor wrote this", { modifiedBy: vic.memberId, updatedAt: T }) }] });
    assert.equal(mb.status, 403, mb.text); assert.equal(mb.json.code, "modified_by");
  });

  test("SE-13 honest devices: a revival after a purge with the server's own clocks, older ones too", async () => {
    // Victor writes the title twice; the editor's device saw only the first version
    const v1 = task("H", "first", { createdBy: vic.memberId, updatedAt: T + 10000, createdAt: T, notes: "n", _clk: { "@": T + 10000, title: hlc(T + 10000, "vic1"), notes: hlc(T + 10000, "vic1") } });
    assert.equal((await del(vic, "vic1", VK, { full: [{ coll: "tasks", id: "H", rec: v1 }] })).status, 200);
    const seen = (await data()).tasks.H;
    const v2 = Object.assign({}, seen, { title: "second", updatedAt: T + 20000, _clk: tclk(seen, { "@": T + 20000, title: hlc(T + 20000, "vic1") }) });
    assert.equal((await del(vic, "vic1", VK, { full: [{ coll: "tasks", id: "H", rec: v2 }] })).status, 200);
    // the owner purges it (more than the delete window after the last write)
    const tomb = T + 100000;
    assert.equal((await del(s, "own1", OK_, { full: [{ coll: "tasks", id: "H", tomb }] })).status, 200);
    assert.ok(!(await data()).tasks.H, "purged");
    // the editor's device had not seen the purge and edits the notes (within the delete window: the edit survives)
    const mine = Object.assign({}, seen, { notes: "the editor's notes", updatedAt: tomb + 5000, _clk: tclk(seen, { "@": tomb + 5000, notes: hlc(tomb + 5000, "edi1") }) });
    const r = await del(ed, "edi1", EK, { full: [{ coll: "tasks", id: "H", rec: mine }] });
    assert.equal(r.status, 200, r.text);
    const back = (await data()).tasks.H;
    assert.ok(back, "revived by the edit");
    assert.equal(back.title, "second", "the server's newer value (and Victor's clock) win over the device's older one");
    assert.equal(back._clk.title, v2._clk.title); assert.equal(back.notes, "the editor's notes"); assert.equal(back.createdBy, vic.memberId);
  });
});

/* Round-3 audit fix (FULL-PLANE round 3, bug 1): a member published the space's content with their own server token.
   SE-14 a server-token publish of a shared space's item is refused (403 space_content): the copy names the space's
          workspace, or its ref names a record a space on this server holds that the caller's library does not; the
          caller's own items still publish; the space's admins publish into the space's namespace. Failed before the fix. */
describe("shared spaces: a server token cannot publish a space's content (R3)", () => {
  let h, s, ed;
  before(async () => {
    h = await startSpaces();
    s = await h.mkSpace("Publish guard", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    const T0 = Date.now(); const ws = "sp" + s.spaceId;
    const seed = plainSnap({}, { projects: { spproj1: { id: "spproj1", name: "Space project", workspaceId: ws, updatedAt: T0, _clk: { "@": T0, name: hlc(T0, "own1") } } }, pages: { sppage1: { id: "sppage1", title: "Space page", body: "Login screen", workspaceId: ws, updatedAt: T0, _clk: { "@": T0, title: hlc(T0, "own1"), body: hlc(T0, "own1") } } } });
    const r = await h.api("PUT", "/v1/data", { token: s.token, body: seed, headers: { "If-Match": "*" } }); assert.equal(r.status, 200, r.text);
    const p = await h.api("PUT", "/v1/data", { token: TOKEN_A, body: plainSnap({}, { pages: { mine1: { id: "mine1", title: "Mine", body: "Personal", updatedAt: T0 } } }), headers: { "If-Match": "*" } }); assert.equal(p.status, 200, p.text);
  });
  after(async () => { await h.close(); });
  test("SE-14 a server token cannot publish a space's item; its own items and the space's admins can", async () => {
    const ws = "sp" + s.spaceId;
    const a = await h.api("POST", "/v1/publish", { body: { kind: "view", ref: "view:project:spproj1", title: "Space project", workspaceId: ws, doc: { columns: ["Task"], rows: [["Login screen"]] } } });
    assert.equal(a.status, 403, a.text); assert.equal(a.json.code, "space_content", "a copy that names the space's workspace");
    const b = await h.api("POST", "/v1/publish", { body: { kind: "page", ref: "page:sppage1", title: "Space page", doc: { md: "Login screen" } } });
    assert.equal(b.status, 403, b.text); assert.equal(b.json.code, "space_content", "a ref naming a record the space holds and the caller's library does not");
    const m = await h.api("POST", "/v1/publish", { body: { kind: "page", ref: "page:mine1", title: "Mine", workspaceId: "default", doc: { md: "Personal" } } });
    assert.equal(m.status, 201, "the caller's own page publishes: " + m.text);
    const up = await h.api("PUT", "/v1/publish/" + m.json.id, { body: { workspaceId: ws, doc: { md: "Login screen" } } });
    assert.equal(up.status, 403, "an update cannot turn it into space content either"); assert.equal(up.json.code, "space_content");
    const e = await h.api("POST", "/v1/publish", { token: ed.token, body: { kind: "view", ref: "view:project:spproj1", title: "x", workspaceId: ws, doc: { columns: ["Task"], rows: [] } } });
    assert.equal(e.status, 403, "an editor's member token is refused (S4)"); assert.equal(e.json.code, "space_forbidden");
    const o = await h.api("POST", "/v1/publish", { token: s.token, body: { kind: "view", ref: "view:project:spproj1", title: "Space project", workspaceId: ws, doc: { columns: ["Task"], rows: [["Login screen"]] } } });
    assert.equal(o.status, 201, "the owner publishes with the member token, into the space: " + o.text);
    assert.equal((await h.api("GET", "/v1/publish")).json.items.length, 1, "the personal namespace holds only the caller's own page");
  });
});
