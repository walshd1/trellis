"use strict";
/* Restricted projects: the read side of project roles (round "d-collab"; src/space-share.js viewOf / hiddenKeys, src/service.js,
   src/delta.js, src/handlers/attachments.js attachmentSeen, src/space-collab.js, src/live.js; docs/SECURITY-MODEL.md 5b‴).
   RP-01 only admins restrict a project or give "none"; admins and the owner see everything; GET /project-roles names the
         restricted projects; an end-to-end space refuses both (409 encrypted)
   RP-02 GET /v1/data leaves out what the member may not see: a restricted project without a role on it, a project of role
         "none", their tasks, subtasks of hidden tasks (also in other projects), their pages and child pages; a page shared
         with the member stays; the copy is marked scoped and its ETag changes when the member's access changes; a role on
         the project shows it again
   RP-03 REST reads and search leave it out (404 for one record); REST writes and comments on it answer 404; moving a task
         into it answers as for a missing project
   RP-04 delta pulls: no op of a hidden record; a task moved into the restricted project comes as `hide` (with its subtask),
         without its content; moved back out, it comes back whole in `wanted` (with its subtask); no digest; a change of
         access sends the member's devices to the snapshot exchange (fallback epoch)
   RP-05 pushes: a stale copy of a hidden record (delta `full`, PUT /v1/data, a tombstone) and a new record in a hidden
         project are taken out unmerged and named in `hide`; the server's copies do not change
   RP-06 attachments only hidden records name: 404 (read, replace, delete); chat references to hidden items go; notices about
         them are not delivered
   RP-07 live: presence naming a hidden record reaches only members who may see it, also in a new stream's hello */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startSpaces, task } = require("./helpers");

const pad36 = (n, w) => { const s = Math.max(0, Math.floor(n)).toString(36); return s.length >= w ? s.slice(-w) : "0".repeat(w - s.length) + s; };
const hlc = (ms, node, ctr = 0) => pad36(ms, 9) + pad36(ctr, 4) + node;
const plainSnap = (c = {}, extra = {}) => Object.assign({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: c.tombstones || {} }, extra);
const clocked = (base, node, ms) => { const clk = { "@": ms }; Object.keys(base).forEach(k => { if (!["id", "updatedAt", "createdAt"].includes(k)) clk[k] = hlc(ms, node); }); return Object.assign({}, base, { updatedAt: ms, createdAt: ms - 10, _clk: clk }); };
const ctask = (id, title, node, ms, extra = {}) => clocked(task(id, title, extra), node, ms);
const cproject = (id, name, node, ms) => clocked({ id, name, status: "active" }, node, ms);
const cpage = (id, title, body, node, ms, extra = {}) => clocked(Object.assign({ id, title, body }, extra), node, ms);
const sub = parent => ({ relations: [{ kind: "parenttask", taskId: parent }] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const keys = o => Object.keys(o || {}).sort();

function openLive(base, token, tab = "t1") {
  return new Promise((resolve, reject) => {
    const u = new URL(base + "/v1/live?tab=" + tab);
    const out = { events: [] }; let waiters = [];
    const check = () => { waiters = waiters.filter(w => { const e = out.events.find(w.pred); if (e) { clearTimeout(w.t); w.res(e); return false; } return true; }); };
    out.wait = (pred, ms = 2000) => new Promise((res, rej) => { const w = { pred, res, t: setTimeout(() => { waiters = waiters.filter(x => x !== w); rej(new Error("timed out; got " + JSON.stringify(out.events.map(e => e.event)))); }, ms) }; waiters.push(w); check(); });
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", headers: { Authorization: "Bearer " + token, Accept: "text/event-stream" } }, res => {
      let buf = ""; res.setEncoding("utf8");
      res.on("data", c => {
        buf += c; let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2); let ev = "message", data = "";
          for (const l of block.split("\n")) { if (l.startsWith("event:")) ev = l.slice(6).trim(); else if (l.startsWith("data:")) data += l.slice(5).trim(); }
          if (data) { try { out.events.push({ event: ev, data: JSON.parse(data) }); } catch { /* bad */ } check(); }
        }
      });
      out.close = () => { try { req.destroy(); } catch { /* closed */ } };
      out.wait(e => e.event === "hello").then(() => resolve(out), reject);
    });
    req.on("error", reject); req.end();
  });
}

describe("shared spaces: restricted projects (the read side of project roles)", () => {
  let h, s, ed, ed2, vw, ad, T0;
  const P = x => `/v1/spaces/${s.spaceId}${x}`;
  const data = async (token = s.token) => h.api("GET", "/v1/data", { token });
  const role = (project, member, r, token = s.token) => h.api("POST", P("/project-roles"), { token, body: { project, member, role: r } });
  const restrict = (project, on, token = s.token) => h.api("POST", P("/project-roles"), { token, body: { project, restricted: on } });
  const dl = { epoch: null, vector: {} }; // the editor's delta position (node edi1)
  const pull = (body = {}) => h.api("POST", "/v1/delta", { token: ed.token, body: Object.assign({ v: 1, node: "edi1", key: "editor-key-00000000001", epoch: dl.epoch, vector: dl.vector, digest: true }, body) });
  const opsOf = r => (r.json.entries || []).flatMap(e => e.ops.map(o => o.coll + "/" + o.id));
  const ids = list => (list || []).map(x => x.coll + "/" + x.id).sort();

  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" });
    s = await h.mkSpace("Restricted", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    ed2 = await h.member(s.spaceId, "editor", { node: "edj1" });
    vw = await h.member(s.spaceId, "viewer", { node: "vie1" });
    ad = await h.member(s.spaceId, "admin", { node: "adm1" });
    T0 = Date.now() - 60000;
    const seed = plainSnap({
      projects: { pR: cproject("pR", "Secret merger", "own1", T0), pO: cproject("pO", "Open project", "own1", T0), pN: cproject("pN", "Payroll", "own1", T0) },
      tasks: {
        tR1: ctask("tR1", "Secret task", "own1", T0, { projectId: "pR", notes: "see att/secret.txt", createdBy: s.memberId }),
        tR2: ctask("tR2", "Secret subtask", "own1", T0, Object.assign({ projectId: "pO", createdBy: s.memberId }, sub("tR1"))),
        tO1: ctask("tO1", "Open task", "own1", T0, { projectId: "pO", notes: "see att/open.txt", createdBy: s.memberId }),
        tM: ctask("tM", "Mover", "own1", T0, { projectId: "pO", createdBy: s.memberId }),
        tM2: ctask("tM2", "Mover's subtask", "own1", T0, Object.assign({ projectId: "pO", createdBy: s.memberId }, sub("tM"))),
        tN: ctask("tN", "Salary sheet", "own1", T0, { projectId: "pN", createdBy: s.memberId }),
      },
      pages: {
        gR: cpage("gR", "Secret plan", "Merger details", "own1", T0, { projectId: "pR", createdBy: s.memberId }),
        gR2: cpage("gR2", "Secret child", "More", "own1", T0, { parentId: "gR", createdBy: s.memberId }),
        gS: cpage("gS", "Shared brief", "For the editor", "own1", T0, { projectId: "pR", createdBy: s.memberId }),
        gO: cpage("gO", "Open notes", "Hello", "own1", T0, { projectId: "pO", createdBy: s.memberId }),
      },
    });
    const p = await h.api("PUT", "/v1/data?delta=own1:0&dk=owner-key-000000000001", { token: s.token, body: seed });
    assert.equal(p.status, 200, p.text);
    // pR restricted (ed2 keeps a viewer role on it); vw has no access to pN; gS is shared with ed
    assert.equal((await restrict("pR", true)).status, 200);
    assert.equal((await role("pR", ed2.memberId, "viewer")).status, 200);
    assert.equal((await role("pN", vw.memberId, "none")).status, 200);
    assert.equal((await h.api("POST", P("/shares"), { token: s.token, body: { page: "gS", member: ed.memberId, level: "view" } })).status, 200);
    const pe = await h.api("PUT", "/v1/data?delta=edi1:0&dk=editor-key-00000000001", { token: ed.token, body: plainSnap() });
    assert.equal(pe.status, 200, pe.text); dl.epoch = pe.json.delta.epoch; dl.vector = pe.json.delta.vector;
  });
  after(() => h.close());

  test("RP-01 only admins restrict or give none; admins see all; the list names restricted projects; e2e refuses", async () => {
    assert.equal((await restrict("pO", true, ed.token)).status, 403, "an editor cannot restrict");
    assert.equal((await role("pO", vw.memberId, "none", ed.token)).status, 403);
    assert.equal((await role("pO", ad.memberId, "none")).status, 400, "admins need no role");
    assert.equal((await role("pO", vw.memberId, "nobody")).status, 400);
    const list = await h.api("GET", P("/project-roles"), { token: s.token });
    assert.deepEqual(list.json.restricted, { pR: true }); assert.equal(list.json.projectRoles.pN[vw.memberId], "none");
    for (const tok of [s.token, ad.token]) { const d = (await data(tok)).json; assert.deepEqual(keys(d.projects), ["pN", "pO", "pR"]); assert.equal(d.scoped, undefined); }
    const me = await h.api("GET", P(""), { token: vw.token });
    assert.equal(me.json.myProjects.pN, undefined, "no access is not listed as a role");
    const e = await h.mkSpace("Sealed", { e2e: true });
    assert.equal((await h.api("POST", `/v1/spaces/${e.spaceId}/project-roles`, { token: e.token, body: { project: "p1", restricted: true } })).status, 409);
  });

  test("RP-02 GET /v1/data leaves out hidden projects, their tasks, subtasks, pages and child pages", async () => {
    const r = await data(ed.token); const d = r.json;
    assert.equal(d.scoped, true);
    assert.deepEqual(keys(d.projects), ["pN", "pO"]);
    assert.deepEqual(keys(d.tasks), ["tM", "tM2", "tN", "tO1"], "tR1 and its subtask tR2 (in an open project) are hidden");
    assert.deepEqual(keys(d.pages), ["gO", "gS"], "gR and its child gR2 are hidden; gS is shared with the editor");
    assert.ok(!r.text.includes("Secret") && !r.text.includes("Merger"), "nothing of the restricted project in the answer");
    const v = (await data(vw.token)).json;
    assert.deepEqual(keys(v.projects), ["pO"]); assert.ok(!v.tasks.tN && !v.pages.gS, "role none hides pN; gS is not shared with the viewer");
    const e2 = (await data(ed2.token)).json;
    assert.deepEqual(keys(e2.projects), ["pN", "pO", "pR"]); assert.ok(e2.tasks.tR1 && e2.tasks.tR2 && e2.pages.gR2, "a role on the restricted project shows it");
    // the ETag carries the view: 304 for the same view, a new copy once access changes
    const tag = r.headers.get("etag"); assert.notEqual(tag, (await data(s.token)).headers.get("etag"));
    assert.equal((await h.api("GET", "/v1/data", { token: ed.token, headers: { "If-None-Match": tag } })).status, 304);
    assert.equal((await role("pR", ed.memberId, "viewer")).status, 200);
    const r2 = await h.api("GET", "/v1/data", { token: ed.token, headers: { "If-None-Match": tag } });
    assert.equal(r2.status, 200); assert.ok(r2.json.tasks.tR1, "a role shows the project again");
    assert.equal((await role("pR", ed.memberId, null)).status, 200);
    assert.ok(!(await data(ed.token)).json.tasks.tR1, "hidden again");
  });

  test("RP-03 REST reads, search, writes and comments treat hidden records as missing", async () => {
    const list = (await h.api("GET", "/v1/tasks?all=1", { token: ed.token })).json.tasks.map(t => t.id).sort();
    assert.ok(!list.includes("tR1") && !list.includes("tR2") && list.includes("tO1"), JSON.stringify(list));
    assert.equal((await h.api("GET", "/v1/tasks/tR1", { token: ed.token })).status, 404);
    assert.equal((await h.api("GET", "/v1/tasks/tR1", { token: ad.token })).status, 200);
    assert.equal((await h.api("GET", "/v1/projects/pR", { token: ed.token })).status, 404);
    const projs = (await h.api("GET", "/v1/projects", { token: ed.token })).json;
    // compare ids, not the JSON text: a random id or timestamp elsewhere in the answer can contain "pR" (flaked once in wave K)
    const projIds = (Array.isArray(projs) ? projs : (projs.items || projs.projects || projs.data || [])).map(p => p && p.id);
    assert.ok(projIds.length > 0 && !projIds.includes("pR"), JSON.stringify(projs));
    const pages = (await h.api("GET", "/v1/pages", { token: ed.token })).json.pages.map(p => p.id).sort();
    assert.deepEqual(pages, ["gO", "gS"]);
    assert.equal((await h.api("GET", "/v1/pages/gR2", { token: ed.token })).status, 404);
    const sr = await h.api("GET", "/v1/search?q=Secret", { token: ed.token });
    assert.equal(sr.json.taskTotal, 0); assert.equal(sr.json.projectTotal, 0);
    assert.equal((await h.api("PATCH", "/v1/tasks/tR1", { token: ed.token, body: { title: "x" } })).status, 404);
    const ghost = await h.api("PATCH", "/v1/tasks/tO1", { token: ed.token, body: { projectId: "pGhost" } });
    const into = await h.api("PATCH", "/v1/tasks/tO1", { token: ed.token, body: { projectId: "pR" } });
    assert.equal(into.status, ghost.status, "moving into a hidden project answers as for a missing one: " + into.text); assert.ok(into.status >= 400);
    assert.equal(into.json.error, ghost.json.error.replace("pGhost", "pR"));
    assert.equal((await h.api("DELETE", "/v1/tasks/tR1", { token: ed.token })).status, 404);
    const c = await h.api("POST", P("/comments"), { token: ed.token, body: { coll: "tasks", id: "tR1", op: "add", comment: { text: "hi" } } });
    assert.equal(c.status, 404, c.text);
    assert.equal((await h.api("POST", P("/comments"), { token: ed.token, body: { coll: "tasks", id: "tO1", op: "add", comment: { text: "hi" } } })).status, 201);
    const own = (await data(s.token)).json.tasks.tR1; assert.equal(own.title, "Secret task"); assert.ok(!own.deletedAt);
  });

  test("RP-04 delta pulls: no ops of hidden records; moves in come as hide, moves out as wanted; no digest", async () => {
    let r = await pull();
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true, r.text); assert.equal(r.json.digest, undefined, "no digest for a filtered copy");
    dl.vector = r.json.vector;
    // the owner edits the hidden task: the editor's pull carries nothing of it
    assert.equal((await h.api("PATCH", "/v1/tasks/tR1", { token: s.token, body: { title: "Secret task v2" } })).status, 200);
    r = await pull(); assert.ok(!opsOf(r).includes("tasks/tR1"), JSON.stringify(r.json)); assert.ok(!r.text.includes("Secret"), "nothing of it"); dl.vector = r.json.vector;
    // the owner moves tM into the restricted project: tM and its subtask tM2 are to be dropped, without content
    assert.equal((await h.api("PATCH", "/v1/tasks/tM", { token: s.token, body: { projectId: "pR", title: "Mover (now secret)" } })).status, 200);
    r = await pull();
    assert.deepEqual(ids(r.json.hide), ["tasks/tM", "tasks/tM2"]);
    assert.ok(!r.text.includes("now secret"), "the moved task's new content is not sent");
    dl.vector = r.json.vector;
    // and back out: both come whole (the device had dropped them)
    assert.equal((await h.api("PATCH", "/v1/tasks/tM", { token: s.token, body: { projectId: "pO" } })).status, 200);
    r = await pull();
    const w = ids((r.json.wanted || []).filter(x => x.rec)); assert.ok(w.includes("tasks/tM") && w.includes("tasks/tM2"), JSON.stringify(r.json.wanted));
    dl.vector = r.json.vector;
    // a change of access: the old epoch is no longer the member's (snapshot exchange)
    assert.equal((await role("pR", ed.memberId, "viewer")).status, 200);
    r = await pull(); assert.equal(r.json.fallback, "epoch", r.text);
    assert.equal((await role("pR", ed.memberId, null)).status, 200);
    r = await pull(); assert.equal(r.json.ok, true, "the same view, the same epoch: " + r.text);
    // an unfiltered member's pull keeps its digest
    const pa = await h.api("PUT", "/v1/data?delta=adm1:0&dk=admin-key-000000000001", { token: ad.token, body: plainSnap() });
    const ra = await h.api("POST", "/v1/delta", { token: ad.token, body: { v: 1, node: "adm1", key: "admin-key-000000000001", epoch: pa.json.delta.epoch, vector: pa.json.delta.vector, digest: true } });
    assert.ok(ra.json.digest, "an admin's pull has its digest"); assert.notEqual(pa.json.delta.epoch, dl.epoch);
  });

  test("RP-05 pushes of hidden records are taken out unmerged and named in hide", async () => {
    const before = (await data(s.token)).json;
    const stale = Object.assign({}, before.tasks.tR1, { title: "Overwritten?" });
    let r = await pull({ full: [{ coll: "tasks", id: "tR1", rec: stale }, { coll: "tasks", id: "tNew", rec: ctask("tNew", "Sneaky", "edi1", Date.now(), { projectId: "pR", createdBy: ed.memberId }) }] });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.ok, true, r.text);
    assert.deepEqual(ids(r.json.hide), ["tasks/tNew", "tasks/tR1", "tasks/tR2"], "with the hidden subtask below tR1"); dl.vector = r.json.vector;
    let after = (await data(s.token)).json; assert.equal(after.tasks.tR1.title, before.tasks.tR1.title); assert.ok(!after.tasks.tNew);
    // a snapshot upload with a stale hidden copy and a tombstone of a hidden record
    const up = plainSnap({ tasks: { tR1: stale, tO1: before.tasks.tO1 }, tombstones: { tR2: Date.now() } });
    const p = await h.api("PUT", "/v1/data?delta=edi1:" + (dl.vector.edi1 || 0) + "&dk=editor-key-00000000001", { token: ed.token, body: up });
    assert.equal(p.status, 200, p.text); assert.deepEqual(ids(p.json.hide), ["tasks/tR1", "tasks/tR2"]);
    assert.notEqual(p.json.delta.epoch, undefined);
    after = (await data(s.token)).json; assert.equal(after.tasks.tR1.title, before.tasks.tR1.title); assert.ok(after.tasks.tR2 && !after.tasks.tR2.deletedAt);
    dl.epoch = p.json.delta.epoch; dl.vector = p.json.delta.vector;
    r = await pull(); assert.equal(r.json.ok, true, "the snapshot exchange's epoch continues: " + r.text);
  });

  test("RP-06 attachments, chat references and notices of hidden records", async () => {
    for (const [f, t] of [["att/secret.txt", "secret"], ["att/open.txt", "open"]]) assert.equal((await h.api("PUT", "/v1/attachments/" + f, { token: s.token, raw: t, headers: { "Content-Type": "text/plain" } })).status, 201);
    assert.equal((await h.api("GET", "/v1/attachments/att/secret.txt", { token: ed.token })).status, 404);
    assert.equal((await h.api("DELETE", "/v1/attachments/att/secret.txt", { token: ed.token })).status, 404);
    assert.equal((await h.api("PUT", "/v1/attachments/att/secret.txt", { token: ed.token, raw: "x", headers: { "Content-Type": "text/plain" } })).status, 404);
    assert.equal((await h.api("GET", "/v1/attachments/att/open.txt", { token: ed.token })).status, 200);
    const sa = await h.api("GET", "/v1/attachments/att/secret.txt", { token: ad.token }); assert.equal(sa.status, 200); assert.equal(sa.text, "secret");
    // chat: the owner links the hidden task; the editor reads the message without the link
    assert.equal((await h.api("POST", P("/chat"), { token: s.token, body: { op: "msg", id: "msg001", text: "look at this", ref: { coll: "tasks", id: "tR1" } } })).status, 201);
    const ce = (await h.api("GET", P("/chat"), { token: ed.token })).json.ops.find(o => o.id === "msg001");
    assert.equal(ce.text, "look at this"); assert.equal(ce.ref, undefined);
    assert.deepEqual((await h.api("GET", P("/chat"), { token: ad.token })).json.ops.find(o => o.id === "msg001").ref, { coll: "tasks", id: "tR1" });
    // a mention about the hidden task reaches the admin only
    const n = await h.api("POST", P("/notify"), { token: s.token, body: { to: [ed.memberId, ad.memberId], kind: "mention", coll: "tasks", id: "tR1", title: "Hidden plan title", excerpt: "Secret stuff" } });
    assert.equal(n.status, 201, n.text);
    assert.ok(!/tR1|Hidden plan title/.test(JSON.stringify((await h.api("GET", P("/inbox"), { token: ed.token })).json)), "nor its title (round-11 FULL-APPFLOWY N2)");
    assert.ok(JSON.stringify((await h.api("GET", P("/inbox"), { token: ad.token })).json).includes("tR1"));
  });

  test("RP-07 live presence naming a hidden record reaches only members who may see it", async () => {
    const le = await openLive(h.base, ed.token, "e1"), la = await openLive(h.base, ad.token, "a1");
    try {
      assert.equal((await h.api("POST", "/v1/live", { token: s.token, body: { kind: "presence", tab: "o1", view: "task", rec: { coll: "tasks", id: "tR1" } } })).status, 202);
      assert.equal((await h.api("POST", "/v1/live", { token: s.token, body: { kind: "presence", tab: "o2", view: "task", rec: { coll: "tasks", id: "tO1" } } })).status, 202);
      await la.wait(e => e.event === "presence" && e.data.rec && e.data.rec.id === "tR1");
      await le.wait(e => e.event === "presence" && e.data.rec && e.data.rec.id === "tO1");
      await sleep(100);
      assert.ok(!le.events.some(e => e.event === "presence" && e.data.rec && e.data.rec.id === "tR1"), "the editor never hears of tR1");
      const le2 = await openLive(h.base, ed.token, "e2");
      try {
        const hello = le2.events.find(e => e.event === "hello").data;
        assert.ok(hello.peers.some(p => p.rec && p.rec.id === "tO1") && !hello.peers.some(p => p.rec && p.rec.id === "tR1"), JSON.stringify(hello.peers));
      } finally { le2.close(); }
    } finally { le.close(); la.close(); }
  });
});
