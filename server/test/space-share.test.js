"use strict";
/* Page shares, guests and project roles in plain shared spaces (round 10; src/space-share.js, src/space-content.js scope,
   src/space-authz.js GUEST and scoped entries, src/live.js editRec).
   SH-01 a guest (invited with the guest role) reaches nothing of the space but its shared pages: no data, delta, live, chat,
         REST, member list, attachments; shared list and page by level; view → no comment, no edit; comment → comments, no
         edit; edit → PUT writes the page (the owner sees it, stamped with the guest's node); unshared pages are 404; a
         guest cannot share or set roles; removing the share removes the access
   SH-02 a page share raises a viewer on that page only: it edits that page (PUT, and by delta), nothing else (403
         scope_forbidden); stale base → 409 page_changed; anything not shared with the guest answers 404, like a missing id (S11-01)
   SH-03 a project role lowers an editor: tasks of that project are refused on delta, PUT /v1/data and REST, also moving a
         task into it; other tasks pass; comments on it need commenter; live ops on it are refused; settings still pass
   SH-04 a project role raises a viewer: REST and delta writes to that project pass, everything else is refused; settings
         are refused
   SH-06 a guest invite carries a page share
   SH-08 ownership can't be transferred to a guest (S11-02)
   SH-07 chat attachments (FULL-ANYTYPE gap 7): an editor uploads to chat/…, posts a message with files and no text; malformed
         or too many files are refused; members read them; the orphan sweep keeps files the chat names
   SH-05 only admins set shares and project roles; admins/owner need none; an end-to-end space has no guests, shares or
         project roles (409 encrypted); removing a member drops its grants */
const { test, describe, before, after } = require("node:test");
const LT = require("../vendor/live-text.js");
/** One valid live-text op: text typed at the start of a block (base) by an editing session (site). */
const typed = (site, text, base = "") => LT.create(site, base).insert(0, text);
const assert = require("node:assert/strict");
const { startSpaces, task } = require("./helpers");
const DL = require("../vendor/sync-delta.js");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const plainSnap = (c = {}, extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: {} }, extra);
/** A record with current per-field clocks written by node at ms. */
const clocked = (base, node, ms) => { const clk = { "@": ms }; Object.keys(base).forEach(k => { if (!["id", "updatedAt", "createdAt"].includes(k)) clk[k] = hlc(ms, node); }); return Object.assign({}, base, { updatedAt: ms, createdAt: ms - 10, _clk: clk }); };
const ctask = (id, title, node, ms, extra = {}) => clocked(task(id, title, extra), node, ms);
const cproject = (id, name, node, ms) => clocked({ id, name, status: "active" }, node, ms);
const cpage = (id, title, body, node, ms, extra = {}) => clocked(Object.assign({ id, title, body }, extra), node, ms);

describe("shared spaces: page shares, guests, project roles (round 10)", () => {
  let h, s, ed, vw, gu, ad, epoch, T0;
  const P = sub => `/v1/spaces/${s.spaceId}${sub}`;
  const data = async (token = s.token) => (await h.api("GET", "/v1/data", { token })).json;
  const del = (who, node, key, body) => h.api("POST", "/v1/delta", { token: who.token, body: Object.assign({ v: 1, node, key, epoch, vector: {} }, body) });
  const share = (page, member, level, token = s.token) => h.api("POST", P("/shares"), { token, body: { page, member, level } });
  const role = (project, member, r, token = s.token) => h.api("POST", P("/project-roles"), { token, body: { project, member, role: r } });
  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" });
    s = await h.mkSpace("Shares", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    vw = await h.member(s.spaceId, "viewer", { node: "vie1" });
    ad = await h.member(s.spaceId, "admin", { node: "adm1" });
    // a guest joins through an invite link with the guest role
    const inv = await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", mode: "link" } });
    assert.equal(inv.status, 201, inv.text);
    const j = await h.api("POST", "/v1/join", { body: { spaceId: s.spaceId, secret: inv.json.secret, name: "Gina Guest", node: "gue1" } });
    assert.equal(j.status, 201, j.text); assert.equal(j.json.role, "guest"); gu = { token: j.json.token, memberId: j.json.memberId };
    T0 = Date.now() - 60000;
    const seed = plainSnap({
      projects: { pX: cproject("pX", "Secret project", "own1", T0), pY: cproject("pY", "Open project", "own1", T0) },
      tasks: { tX: ctask("tX", "Task in X", "own1", T0, { projectId: "pX", createdBy: s.memberId }), tY: ctask("tY", "Task in Y", "own1", T0, { projectId: "pY", createdBy: s.memberId }) },
      pages: { pg1: cpage("pg1", "Shared plan", "First line\n\nSecond line", "own1", T0, { createdBy: s.memberId }), pg2: cpage("pg2", "Private notes", "Nobody else", "own1", T0, { createdBy: s.memberId }) },
    });
    const p = await h.api("PUT", "/v1/data?delta=own1:0&dk=owner-key-000000000001", { token: s.token, body: seed });
    assert.equal(p.status, 200, p.text);
    for (const [who, node, key] of [[ed, "edi1", "editor-key-00000000001"], [vw, "vie1", "viewer-key-00000000001"]]) {
      const pe = await h.api("PUT", `/v1/data?delta=${node}:0&dk=${key}`, { token: who.token, body: plainSnap() });
      if (who === ed) { assert.equal(pe.status, 200, pe.text); epoch = pe.json.delta.epoch; }
    }
  });
  after(() => h.close());

  test("SH-01 a guest reaches only the pages shared with it, by level", async () => {
    const none = {
      data: await h.api("GET", "/v1/data", { token: gu.token }),
      delta: await h.api("POST", "/v1/delta", { token: gu.token, body: { v: 1, node: "gue1" } }),
      tasks: await h.api("GET", "/v1/tasks", { token: gu.token }),
      pages: await h.api("GET", "/v1/pages", { token: gu.token }),
      search: await h.api("GET", "/v1/search?q=Secret", { token: gu.token }),
      chat: await h.api("GET", P("/chat"), { token: gu.token }),
      inbox: await h.api("GET", P("/inbox"), { token: gu.token }),
      audit: await h.api("GET", P("/audit"), { token: gu.token }),
      attachment: await h.api("GET", "/v1/attachments/pg1/a.txt", { token: gu.token }),
      shares: await share("pg1", gu.memberId, "edit", gu.token),
      roles: await role("pX", gu.memberId, "editor", gu.token),
      invite: await h.api("POST", P("/invites"), { token: gu.token, body: { role: "viewer" } }),
    };
    for (const [k, r] of Object.entries(none)) assert.equal(r.status, 403, `${k}: ${r.status} ${r.text}`);
    const live = await fetch(h.base + "/v1/live?space=" + s.spaceId, { headers: { Authorization: "Bearer " + gu.token } });
    assert.equal(live.status, 403, "no live channel"); await live.body?.cancel?.();
    const v = (await h.api("GET", P(""), { token: gu.token })).json;
    assert.equal(v.myRole, "guest"); assert.equal(v.members.length, 1, "the guest sees itself only: " + JSON.stringify(v.members));
    assert.deepEqual((await h.api("GET", P("/shared"), { token: gu.token })).json.pages, [], "nothing shared yet");
    assert.equal((await h.api("GET", P("/shared/pg1"), { token: gu.token })).status, 404);
    // view
    assert.equal((await share("pg1", gu.memberId, "view")).status, 200);
    const list = (await h.api("GET", P("/shared"), { token: gu.token })).json.pages;
    assert.deepEqual(list.map(x => [x.id, x.title, x.level]), [["pg1", "Shared plan", "view"]]);
    const rd = await h.api("GET", P("/shared/pg1"), { token: gu.token });
    assert.equal(rd.status, 200); assert.match(rd.json.page.body, /Second line/); assert.equal(rd.json.level, "view");
    assert.equal((await h.api("GET", P("/shared/pg2"), { token: gu.token })).status, 404, "another page stays hidden");
    const base = rd.json.page.updatedAt;
    assert.equal((await h.api("PUT", P("/shared/pg1"), { token: gu.token, body: { body: "hacked", base } })).status, 403, "view: no edit");
    assert.equal((await h.api("POST", P("/comments"), { token: gu.token, body: { coll: "pages", id: "pg1", op: "add", comment: { text: "hi" } } })).status, 403, "view: no comment");
    // comment
    await share("pg1", gu.memberId, "comment");
    const c = await h.api("POST", P("/comments"), { token: gu.token, body: { coll: "pages", id: "pg1", op: "add", comment: { text: "Looks good" } } });
    assert.equal(c.status, 201, c.text); assert.equal(c.json.comment.by, gu.memberId);
    // S11-01: anything not shared with the guest answers 404, exactly like an id that doesn't exist (no existence oracle)
    const gc = (coll, id) => h.api("POST", P("/comments"), { token: gu.token, body: { coll, id, op: "add", comment: { text: "x" } } });
    const missing = await gc("tasks", "no-such-task");
    assert.equal(missing.status, 404, missing.text);
    for (const [coll, id, what] of [["pages", "pg2", "another page"], ["tasks", "tX", "a task"], ["projects", "pX", "a project"]]) {
      const r = await gc(coll, id);
      assert.equal(r.status, 404, `not on ${what}: ${r.text}`); assert.deepEqual(r.json, missing.json, `${what}: the same answer as a missing id`);
    }
    const rd2 = (await h.api("GET", P("/shared/pg1"), { token: gu.token })).json;
    assert.equal(rd2.page.comments.length, 1); assert.equal(rd2.names[gu.memberId], "Gina Guest");
    assert.equal((await h.api("PUT", P("/shared/pg1"), { token: gu.token, body: { body: "hacked", base: rd2.page.updatedAt } })).status, 403, "comment: no edit");
    // edit
    await share("pg1", gu.memberId, "edit");
    const w = await h.api("PUT", P("/shared/pg1"), { token: gu.token, body: { title: "Shared plan v2", body: "First line\n\nSecond line\n\nAdded by Gina", base: rd2.page.updatedAt } });
    assert.equal(w.status, 200, w.text);
    const pg = (await data()).pages.pg1;
    assert.equal(pg.title, "Shared plan v2"); assert.match(pg.body, /Added by Gina/); assert.equal(pg.modifiedBy, gu.memberId);
    assert.ok(Object.values(pg._clk).some(x => typeof x === "string" && x.includes("gue1")), "stamped with the guest's node");
    assert.equal(pg.comments.length, 1, "the comment stays");
    assert.equal((await h.api("PUT", P("/shared/pg2"), { token: gu.token, body: { body: "x", base: 0 } })).status, 403);
    // unshare
    await share("pg1", gu.memberId, null);
    assert.equal((await h.api("GET", P("/shared/pg1"), { token: gu.token })).status, 404, "unshared: gone");
    assert.deepEqual((await h.api("GET", P("/shared"), { token: gu.token })).json.pages, []);
  });

  test("SH-02 a page share raises a viewer on that page only", async () => {
    assert.equal((await share("pg2", vw.memberId, "edit")).status, 200);
    // with an editor grant the viewer becomes a delta node of its own (a snapshot exchange)
    const pe = await h.api("PUT", "/v1/data?delta=vie1:0&dk=viewer-key-00000000001", { token: vw.token, body: plainSnap() });
    assert.equal(pe.status, 200, pe.text);
    const rd = (await h.api("GET", P("/shared/pg2"), { token: vw.token })).json;
    assert.equal(rd.level, "edit");
    assert.equal((await h.api("PUT", P("/shared/pg2"), { token: vw.token, body: { body: "x", base: rd.page.updatedAt - 5 } })).status, 409, "a stale base is refused");
    const w = await h.api("PUT", P("/shared/pg2"), { token: vw.token, body: { body: "Nobody else\n\nViewer was here", base: rd.page.updatedAt } });
    assert.equal(w.status, 200, w.text);
    // by delta: the shared page passes, a task does not
    const cur = (await data()).pages.pg2;
    const mine = Object.assign({}, cur, { title: "Private notes (edited)", updatedAt: cur.updatedAt + 10, _clk: Object.assign({}, cur._clk, { title: hlc(cur.updatedAt + 10, "vie1"), "@": cur.updatedAt + 10 }) });
    const ok = await del(vw, "vie1", "viewer-key-00000000001", { full: [{ coll: "pages", id: "pg2", rec: mine }] });
    assert.equal(ok.status, 200, ok.text);
    assert.equal((await data()).pages.pg2.title, "Private notes (edited)");
    const t = (await data()).tasks.tY; const tk = Object.assign({}, t, { title: "viewer edit", updatedAt: t.updatedAt + 10, _clk: Object.assign({}, t._clk, { title: hlc(t.updatedAt + 10, "vie1"), "@": t.updatedAt + 10 }) });
    const no = await del(vw, "vie1", "viewer-key-00000000001", { full: [{ coll: "tasks", id: "tY", rec: tk }] });
    assert.equal(no.status, 403, no.text); assert.equal(no.json.code, "scope_forbidden");
    assert.equal((await h.api("PATCH", "/v1/tasks/tY", { token: vw.token, body: { title: "x" } })).status, 403, "REST outside the share");
    assert.equal((await h.api("PUT", P("/shared/pg1"), { token: vw.token, body: { body: "x", base: 0 } })).status, 403, "another page");
    await share("pg2", vw.memberId, null);
  });

  test("SH-03 a project role lowers an editor on that project", async () => {
    assert.equal((await role("pX", ed.memberId, "viewer")).status, 200);
    const v = (await h.api("GET", P(""), { token: ed.token })).json; assert.deepEqual(v.myProjects, { pX: "viewer" });
    const d = await data();
    const edit = (rec, f, val, node, dt = 20) => Object.assign({}, rec, { [f]: val, updatedAt: rec.updatedAt + dt, _clk: Object.assign({}, rec._clk, { [f]: hlc(rec.updatedAt + dt, node), "@": rec.updatedAt + dt }) });
    const r1 = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "tX", rec: edit(d.tasks.tX, "title", "editor edit", "edi1") }] });
    assert.equal(r1.status, 403, r1.text); assert.equal(r1.json.code, "scope_forbidden");
    const r1e = await del(ed, "edi1", "editor-key-00000000001", { entries: [{ id: hlc(Date.now(), "edi1"), at: Date.now(), node: "edi1", seq: 1, ops: [DL.opFor("tasks", "tX", d.tasks.tX, edit(d.tasks.tX, "title", "entry edit", "edi1"))] }] });
    assert.equal(r1e.status, 403, "delta entries too: " + r1e.text);
    const r2 = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "tY", rec: edit(d.tasks.tY, "title", "Y by editor", "edi1") }] });
    assert.equal(r2.status, 200, r2.text);
    const moved = await del(ed, "edi1", "editor-key-00000000001", { full: [{ coll: "tasks", id: "tY", rec: edit((await data()).tasks.tY, "projectId", "pX", "edi1") }] });
    assert.equal(moved.status, 403, "moving a task into the project: " + moved.text);
    const put = await h.api("PUT", "/v1/data?delta=edi1:0", { token: ed.token, body: plainSnap({ tasks: { tX: edit(d.tasks.tX, "title", "via PUT", "edi1") } }) });
    assert.equal(put.status, 403, "PUT /v1/data: " + put.text);
    assert.equal((await h.api("PATCH", "/v1/tasks/tX", { token: ed.token, body: { title: "REST" } })).status, 403, "REST edit");
    assert.equal((await h.api("POST", "/v1/tasks", { token: ed.token, body: { title: "new in X", props: { projectId: "pX" } } })).status, 403, "REST create in X");
    assert.equal((await h.api("POST", "/v1/tasks", { token: ed.token, body: { title: "new in Y", props: { projectId: "pY" } } })).status, 201, "REST create in Y");
    assert.equal((await h.api("POST", P("/comments"), { token: ed.token, body: { coll: "tasks", id: "tX", op: "add", comment: { text: "x" } } })).status, 403, "viewer on X: no comments");
    await role("pX", ed.memberId, "commenter");
    assert.equal((await h.api("POST", P("/comments"), { token: ed.token, body: { coll: "tasks", id: "tX", op: "add", comment: { text: "ok" } } })).status, 201, "commenter on X: comments");
    const op = await h.api("POST", "/v1/live", { token: ed.token, body: { kind: "op", tab: "t1", rec: { coll: "tasks", id: "tX" }, field: "notes", seg: 0, block: "b1", base: "abc", q: 1, ops: [typed("edi1", "a")] } });
    assert.equal(op.status, 403, "a live op on X: " + op.text);
    const opY = await h.api("POST", "/v1/live", { token: ed.token, body: { kind: "op", tab: "t1", rec: { coll: "tasks", id: "tY" }, field: "notes", seg: 0, block: "b1", base: "abc", q: 1, ops: [typed("edi1", "a")] } });
    assert.notEqual(opY.status, 403, "a live op on Y is not refused for the role: " + opY.text);
    assert.equal((await data()).tasks.tX.title, "Task in X", "nothing reached X");
    await role("pX", ed.memberId, null);
    assert.equal((await h.api("PATCH", "/v1/tasks/tX", { token: ed.token, body: { title: "back to editor" } })).status, 200, "the override removed: the space role again");
  });

  test("SH-04 a project role raises a viewer on that project", async () => {
    assert.equal((await role("pY", vw.memberId, "editor")).status, 200);
    assert.equal((await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "viewer in Y", props: { projectId: "pY" } } })).status, 201, "REST create in Y");
    assert.equal((await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "viewer loose" } })).status, 403, "outside Y");
    assert.equal((await h.api("PATCH", "/v1/tasks/tX", { token: vw.token, body: { title: "x" } })).status, 403, "X stays read-only");
    const d = await data(); const t = d.tasks.tY;
    const tk = Object.assign({}, t, { notes: "viewer notes", updatedAt: t.updatedAt + 30, _clk: Object.assign({}, t._clk, { notes: hlc(t.updatedAt + 30, "vie1"), "@": t.updatedAt + 30 }) });
    const r = await del(vw, "vie1", "viewer-key-00000000001", { full: [{ coll: "tasks", id: "tY", rec: tk }] });
    assert.equal(r.status, 200, r.text); assert.equal((await data()).tasks.tY.notes, "viewer notes");
    const st = await del(vw, "vie1", "viewer-key-00000000001", { settings: { tagColors: { v: { a: "#fff" }, m: Date.now() } } });
    assert.equal(st.status, 403, "settings need the space's editor role: " + st.text);
    await role("pY", vw.memberId, null);
    assert.equal((await h.api("POST", "/v1/tasks", { token: vw.token, body: { title: "again", props: { projectId: "pY" } } })).status, 403, "removed: a viewer again");
  });

  test("SH-06 a guest invite can carry a page share", async () => {
    const inv = await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", mode: "link", share: { page: "pg1", level: "comment" } } });
    assert.equal(inv.status, 201, inv.text);
    const j = await h.api("POST", "/v1/join", { body: { spaceId: s.spaceId, secret: inv.json.secret, name: "Hal Guest", node: "gue2" } });
    assert.equal(j.status, 201, j.text);
    const list = (await h.api("GET", P("/shared"), { token: j.json.token })).json.pages;
    assert.deepEqual(list.map(x => [x.id, x.level]), [["pg1", "comment"]]);
    assert.equal((await h.api("POST", P("/invites"), { token: s.token, body: { role: "guest", share: { page: "pg1", level: "own" } } })).status, 400);
  });

  test("SH-08 a guest can't be made the owner (S11-02)", async () => {
    const tr = await h.api("POST", P("/transfer"), { token: s.token, body: { to: gu.memberId } });
    assert.equal(tr.status, 409, tr.text); assert.equal(tr.json.code, "guest_owner");
    const v = (await h.api("GET", P(""), { token: s.token })).json;
    assert.equal(v.myRole, "owner", "the owner keeps the space");
    assert.equal((await h.api("GET", P(""), { token: gu.token })).json.myRole, "guest", "the guest stays a guest");
  });

  test("SH-07 chat messages carry attachments", async () => {
    const up = await h.api("PUT", "/v1/attachments/chat/msg123456-plan.txt", { token: ed.token, raw: "the plan", headers: { "Content-Type": "text/plain" } });
    assert.ok(up.status === 200 || up.status === 201, up.text);
    const f = { p: "chat/msg123456-plan.txt", name: "plan.txt", size: 8, type: "text/plain" };
    const m = await h.api("POST", P("/chat"), { token: ed.token, body: { op: "msg", id: "msg123456", text: "", files: [f] } });
    assert.equal(m.status, 201, m.text);
    for (const bad of [[{ p: "../x", name: "x", size: 1 }], [{ p: "chat/../../data.json", name: "x", size: 1 }], [f, f, f, f, f], "nope"]) {
      const r = await h.api("POST", P("/chat"), { token: ed.token, body: { op: "msg", id: "msg" + Math.random().toString(36).slice(2, 10), text: "x", files: bad } });
      assert.equal(r.status, 400, JSON.stringify(bad).slice(0, 60) + ": " + r.text);
    }
    const c = (await h.api("GET", P("/chat"), { token: vw.token })).json;
    const got = c.ops.find(o => o.id === "msg123456");
    assert.deepEqual(got.files, [f], "the viewer reads the message with its file");
    assert.equal((await h.api("GET", "/v1/attachments/chat/msg123456-plan.txt", { token: vw.token })).status, 200, "and the file");
    assert.equal((await h.api("PUT", "/v1/attachments/chat/x-y.txt", { token: vw.token, raw: "x", headers: { "Content-Type": "text/plain" } })).status, 403, "a viewer uploads nothing");
    const orph = await h.api("POST", "/v1/attachments/orphans", { token: s.token });
    assert.ok(!(orph.json.orphans || []).includes("chat/msg123456-plan.txt"), "the sweep keeps it: " + orph.text);
  });

  test("SH-05 who manages grants; e2e spaces have none; removal drops them", async () => {
    assert.equal((await share("pg1", vw.memberId, "view", ed.token)).status, 403, "an editor cannot share");
    assert.equal((await role("pX", vw.memberId, "editor", ed.token)).status, 403, "nor set project roles");
    assert.equal((await share("pg1", ad.memberId, "view")).status, 400, "admins need no share");
    assert.equal((await share("pg1", vw.memberId, "admin", ad.token)).status, 400, "no such level");
    assert.equal((await share("nope", vw.memberId, "view", ad.token)).status, 404, "no such page");
    assert.equal((await role("pX", gu.memberId, "editor", ad.token)).status, 400, "guests get pages, not projects");
    assert.equal((await share("pg1", vw.memberId, "comment", ad.token)).status, 200, "an admin shares");
    const e = await h.mkSpace("Sealed", { e2e: true });
    const gi = await h.api("POST", `/v1/spaces/${e.spaceId}/invites`, { token: e.token, body: { role: "guest" } });
    assert.equal(gi.status, 409, "an e2e space has no guests: " + gi.text);
    assert.equal((await h.api("POST", `/v1/spaces/${e.spaceId}/shares`, { token: e.token, body: { page: "pg1", member: e.memberId, level: "view" } })).status, 409);
    assert.equal((await h.api("GET", `/v1/spaces/${e.spaceId}/shared`, { token: e.token })).status, 409);
    await share("pg1", gu.memberId, "view");
    assert.equal((await h.api("DELETE", P("/members/" + gu.memberId), { token: s.token })).status, 200);
    const sh = (await h.api("GET", P("/shares"), { token: s.token })).json.shares;
    assert.ok(!JSON.stringify(sh).includes(gu.memberId), "the removed guest's shares are gone");
    assert.equal((await h.api("GET", P("/shared"), { token: gu.token })).status, 401, "its token is revoked");
  });
});
