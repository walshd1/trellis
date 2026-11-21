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
