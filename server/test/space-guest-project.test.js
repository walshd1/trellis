"use strict";
/* G11 (Plane 123): guest access to one project in a plain shared space (src/space-share.js guest-projects, project-shares;
   src/space-authz.js GUEST; docs/SECURITY-MODEL.md "WS4: spaces and people", G11).
   GP-01 a guest invite carries a project share; the guest lists and reads that project only, with a fixed field list (no
         relations, links, attachments, assignee, clocks)
   GP-02 every other id answers 404 (another project, a task of another project by comment, a page, a missing id), the same
         answer for "exists" and "missing"
   GP-03 levels: view reads only (comment 403, intake 403); comment comments on the project's tasks and the project; intake
         adds a task that lands in the project's Triage section, created by the guest, and is rate limited
   GP-04 negative boundary: the guest reaches no other route (sync, delta, REST, search, pages, attachments, chat, inbox, audit,
         live, publish, roster, keys, exports, members' lists, shares, invites), nor another space's id
   GP-05 only admins set project shares, only for guests; a member (non-guest) can't use the guest routes; removing the share
         or the guest ends access at once (old token 401); a guest promoted to a member loses its project shares
   GP-06 an end-to-end encrypted space refuses project shares and guest-project routes (409) */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startSpaces, task } = require("./helpers");

const plainSnap = (c = {}) => ({ format: "trellis-sync", version: 1, deviceId: "d", savedAt: Date.now(), tasks: c.tasks || {}, projects: c.projects || {}, pages: c.pages || {}, settings: {}, tombstones: {} });

describe("G11: a guest's access to one project", () => {
  let h, s, ed, ad, gu, gu2;
  const P = sub => `/v1/spaces/${s.spaceId}${sub}`;
  const api = (m, p, token, body) => h.api(m, p, { token, body });
  async function guestJoin(level, project = "pA", token = s.token) {
    const inv = await api("POST", P("/invites"), token, { role: "guest", mode: "link", share: { project, level } });
    assert.equal(inv.status, 201, inv.text);
    const j = await h.api("POST", "/v1/join", { body: { spaceId: s.spaceId, secret: inv.json.secret, name: "Gus " + level, node: "g" + level.slice(0, 3) + Math.floor(Math.random() * 1e6) } });
    assert.equal(j.status, 201, j.text); assert.equal(j.json.role, "guest");
    return { token: j.json.token, memberId: j.json.memberId };
  }
  before(async () => {
    h = await startSpaces({ TRELLIS_SYNC_LIVE: "1" });
    s = await h.mkSpace("Client work", { node: "own1" });
    ed = await h.member(s.spaceId, "editor", { node: "edi1" });
    ad = await h.member(s.spaceId, "admin", { node: "adm1" });
    const T0 = Date.now() - 60000;
    const seed = plainSnap({
      projects: {
        pA: { id: "pA", name: "Website", status: "active", notes: "for the client", sections: [{ id: "sTri", title: "Triage" }, { id: "sDo", title: "Doing" }], updatedAt: T0, createdAt: T0 },
        pB: { id: "pB", name: "Internal budget", status: "active", updatedAt: T0, createdAt: T0 },
      },
      tasks: {
        tA1: task("tA1", "Homepage copy", { projectId: "pA", createdBy: s.memberId, assignee: "Olive", assigneeId: s.memberId, links: [{ url: "https://intra.example/secret" }], relations: [{ kind: "blocks", taskId: "tB1" }], attachments: [{ path: "tA1/x.pdf" }], updatedAt: T0, createdAt: T0 }),
        tA2: task("tA2", "Logo", { projectId: "pA", sectionId: "sDo", createdBy: s.memberId, updatedAt: T0, createdAt: T0 }),
        tB1: task("tB1", "Salaries 2027", { projectId: "pB", createdBy: s.memberId, updatedAt: T0, createdAt: T0 }),
        tIn: task("tIn", "No project", { createdBy: s.memberId, updatedAt: T0, createdAt: T0 }),
      },
      pages: { pgA: { id: "pgA", title: "Website brief", body: "page in project A", projectId: "pA", createdBy: s.memberId, updatedAt: T0, createdAt: T0 } },
    });
    const p = await api("PUT", "/v1/data", s.token, seed);
    assert.equal(p.status, 200, p.text);
    gu = await guestJoin("view");
    gu2 = await guestJoin("intake");
  });
  after(() => h.close());

  test("GP-01 the guest lists and reads its project only, by a fixed field list", async () => {
    const l = await api("GET", P("/guest-projects"), gu.token);
    assert.equal(l.status, 200, l.text);
    assert.deepEqual(l.json.projects.map(p => [p.id, p.level]), [["pA", "view"]]);
    const r = await api("GET", P("/guest-projects/pA"), gu.token);
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.level, "view");
    assert.deepEqual(r.json.tasks.map(t => t.id).sort(), ["tA1", "tA2"]);
    assert.deepEqual(r.json.project.sections.map(x => x.name), ["Triage", "Doing"]);
    const text = JSON.stringify(r.json);
    for (const leak of ["tB1", "Salaries", "Internal budget", "intra.example", "x.pdf", "assigneeId", "relations", "_clk", "Website brief", "tIn"]) assert.ok(!text.includes(leak), "the answer leaks " + leak);
    const v = await api("GET", P(""), gu.token);
    assert.equal(v.status, 200); assert.equal(v.json.myRole, "guest"); assert.equal(v.json.myGuestProjects, 1);
    assert.deepEqual(v.json.members.map(m => m.id), [gu.memberId], "a guest sees no member list");
  });

  test("GP-02 another project's ids, pages and missing ids all answer the same 404", async () => {
    for (const pid of ["pB", "nope", "tA1", "pgA"]) {
      const r = await api("GET", P("/guest-projects/" + pid), gu.token);
      assert.equal(r.status, 404, pid + " " + r.text);
      assert.equal(r.json.error, "no such project shared with you");
    }
    // comments: a task of another project, a task without a project, a page in the project, a missing id: 404 alike
    for (const [coll, id] of [["tasks", "tB1"], ["tasks", "tIn"], ["pages", "pgA"], ["tasks", "missing1"], ["projects", "pB"]]) {
      const c = await api("POST", P("/comments"), gu2.token, { coll, id, op: "add", comment: { text: "hi" } });
      assert.equal(c.status, 404, coll + "/" + id + " " + c.text);
      assert.equal(c.json.error, "not found");
    }
    const i = await api("POST", P("/guest-projects/pB/intake"), gu2.token, { title: "x" });
    assert.equal(i.status, 404, i.text);
  });

  test("GP-03 levels: view reads, comment comments, intake adds to the Triage section", async () => {
    // view: no comment, no intake
    const c0 = await api("POST", P("/comments"), gu.token, { coll: "tasks", id: "tA1", op: "add", comment: { text: "looks good" } });
    assert.equal(c0.status, 403, c0.text); assert.equal(c0.json.code, "scope_forbidden");
    const i0 = await api("POST", P("/guest-projects/pA/intake"), gu.token, { title: "x" });
    assert.equal(i0.status, 403, i0.text);
    // comment level (made by an admin's invite this time)
    const gc = await guestJoin("comment", "pA", ad.token);
    const c1 = await api("POST", P("/comments"), gc.token, { coll: "tasks", id: "tA1", op: "add", comment: { text: "please shorten" } });
    assert.equal(c1.status, 201, c1.text);
    const c2 = await api("POST", P("/comments"), gc.token, { coll: "projects", id: "pA", op: "add", comment: { text: "on the project" } });
    assert.equal(c2.status, 201, c2.text);
    const own = await api("GET", P("/guest-projects/pA"), gc.token);
    const t1 = own.json.tasks.find(t => t.id === "tA1");
    assert.equal(t1.comments.at(-1).text, "please shorten"); assert.equal(own.json.names[gc.memberId], "Gus comment");
    assert.equal((await api("POST", P("/guest-projects/pA/intake"), gc.token, { title: "x" })).status, 403);
    // intake: a new task in the Triage section, created by the guest
    const forged = await api("POST", P("/guest-projects/pA/intake"), gu2.token, { title: "x", projectId: "pB", sectionId: "sDo", status: "next", createdBy: s.memberId });
    assert.equal(forged.status, 400, "fields beyond title and notes are refused: " + forged.text);
    const i1 = await api("POST", P("/guest-projects/pA/intake"), gu2.token, { title: "Broken link on /about", notes: "found by the client" });
    assert.equal(i1.status, 201, i1.text);
    const data = (await api("GET", "/v1/data", s.token)).json;
    const nt = data.tasks[i1.json.task.id];
    assert.equal(nt.projectId, "pA"); assert.equal(nt.sectionId, "sTri"); assert.equal(nt.status, "inbox"); assert.equal(nt.createdBy, gu2.memberId);
    assert.equal(nt.title, "Broken link on /about");
    assert.equal((await api("POST", P("/guest-projects/pA/intake"), gu2.token, {})).status, 400, "a title is needed");
    // the guest may not edit the task it added (no write route), nor comment-edit someone else's comment
    const ce = await api("POST", P("/comments"), gu2.token, { coll: "tasks", id: "tA1", op: "edit", comment: { id: c1.json.comment.id, text: "changed" } });
    assert.equal(ce.status, 403, ce.text);
  });

  test("GP-04 the guest reaches nothing else of the space, nor another space", async () => {
    const other = await h.mkSpace("Other", { node: "oth1" });
    const tries = [
      ["GET", "/v1/data"], ["PUT", "/v1/data"], ["POST", "/v1/delta"], ["GET", "/v1/tasks"], ["GET", "/v1/tasks/tA1"], ["POST", "/v1/tasks"], ["PATCH", "/v1/tasks/tA1"],
      ["GET", "/v1/projects"], ["GET", "/v1/projects/pA"], ["GET", "/v1/sections"], ["GET", "/v1/pages"], ["GET", "/v1/search?q=Salaries"], ["GET", "/v1/attachments/tA1/x.pdf"],
      ["GET", "/v1/live"], ["POST", "/v1/live"], ["GET", "/v1/events"], ["GET", "/v1/publish"], ["POST", "/v1/publish"], ["GET", "/v1/people"], ["GET", "/v1/calendar-feed"], ["POST", "/v1/import"],
      ["GET", P("/chat")], ["POST", P("/chat")], ["GET", P("/inbox")], ["POST", P("/notify")], ["GET", P("/audit")], ["GET", P("/invites")], ["POST", P("/invites")],
      ["GET", P("/shares")], ["GET", P("/project-roles")], ["GET", P("/project-shares")], ["POST", P("/project-shares")], ["GET", P("/roster")], ["GET", P("/keys/mine")],
      ["POST", P("/members/" + ed.memberId)], ["DELETE", P("/members/" + ed.memberId)], ["PATCH", P("")], ["DELETE", P("")], ["POST", P("/transfer")], ["GET", P("/comments")],
      ["POST", P("/nodes")], ["POST", P("/rejoin")], ["POST", P("/keys")], ["POST", P("/convert")],
    ];
    const wrong = [];
    for (const [m, p] of tries) { const r = await api(m, p, gu2.token, m === "GET" ? undefined : {}); if (r.status !== 403) wrong.push(`${m} ${p}: ${r.status}`); }
    assert.deepEqual(wrong, []);
    for (const p of [`/v1/spaces/${other.spaceId}/guest-projects`, `/v1/spaces/${other.spaceId}/guest-projects/pA`]) assert.equal((await api("GET", p, gu2.token)).status, 404, p);
    assert.equal((await api("POST", `/v1/spaces/${other.spaceId}/guest-projects/pA/intake`, gu2.token, { title: "x" })).status, 404);
  });

  test("GP-05 only admins share projects, with guests only; revocation applies at once", async () => {
    assert.equal((await api("POST", P("/project-shares"), ed.token, { project: "pB", member: gu.memberId, level: "view" })).status, 403, "an editor can't share");
    const nm = await api("POST", P("/project-shares"), s.token, { project: "pB", member: ed.memberId, level: "view" });
    assert.equal(nm.status, 400); assert.equal(nm.json.code, "not_a_guest");
    assert.equal((await api("POST", P("/project-shares"), s.token, { project: "missing", member: gu.memberId, level: "view" })).status, 404);
    assert.equal((await api("POST", P("/project-shares"), s.token, { project: "pB", member: gu.memberId, level: "edit" })).status, 400, "no edit level");
    assert.equal((await api("POST", P("/invites"), s.token, { role: "viewer", share: { project: "pA", level: "view" } })).status, 400, "a project share goes with a guest invite only");
    assert.equal((await api("GET", P("/guest-projects"), ed.token)).status, 403, "members don't use the guest routes");
    // an admin shares pB with the guest, then takes it away
    assert.equal((await api("POST", P("/project-shares"), ad.token, { project: "pB", member: gu.memberId, level: "view" })).status, 200);
    assert.equal((await api("GET", P("/guest-projects/pB"), gu.token)).status, 200);
    const list = await api("GET", P("/project-shares"), s.token); assert.equal(list.json.projectShares.pB[gu.memberId], "view");
    assert.equal((await api("POST", P("/project-shares"), ad.token, { project: "pB", member: gu.memberId, level: null })).status, 200);
    assert.equal((await api("GET", P("/guest-projects/pB"), gu.token)).status, 404, "removed share: 404 at once");
    // promoted to a member: the project shares go (members use project roles)
    const g3 = await guestJoin("comment");
    assert.equal((await api("POST", P("/members/" + g3.memberId), s.token, { role: "viewer" })).status, 200);
    const sh = (await api("GET", P("/project-shares"), s.token)).json.projectShares;
    assert.ok(!Object.values(sh).some(m => Object.hasOwn(m, g3.memberId)), "a promoted guest keeps no project share");
    // removed: its token is refused everywhere (the old key)
    assert.equal((await api("DELETE", P("/members/" + gu2.memberId), s.token)).status, 200);
    for (const p of [P("/guest-projects"), P("/guest-projects/pA"), P("")]) assert.equal((await api("GET", p, gu2.token)).status, 401, p);
    assert.equal((await api("POST", P("/guest-projects/pA/intake"), gu2.token, { title: "after removal" })).status, 401);
    // leaving drops the share as well
    const g4 = await guestJoin("view");
    assert.equal((await api("DELETE", P("/members/" + g4.memberId), g4.token)).status, 200);
    assert.ok(!Object.values((await api("GET", P("/project-shares"), s.token)).json.projectShares).some(m => Object.hasOwn(m, g4.memberId)));
  });

  test("GP-06 an end-to-end encrypted space has no project guests", async () => {
    const e = await h.mkSpace("Sealed", { e2e: true });
    const inv = await api("POST", `/v1/spaces/${e.spaceId}/invites`, e.token, { role: "guest", share: { project: "pA", level: "view" } });
    assert.equal(inv.status, 409);
    assert.equal((await api("POST", `/v1/spaces/${e.spaceId}/project-shares`, e.token, { project: "pA", member: "m0000000000000000", level: "view" })).status, 409);
  });
});
