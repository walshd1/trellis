"use strict";
/* Wave 12 (app js/integrations/issue-providers.js, js/integrations/issue-sources-more.js, prefix w12u) on the sync server:
   W12S-01 ClickUp, Trello and Nextcloud Deck sources (local fakes that follow the documented REST shapes and auth): import,
           links, priorities, labels, write-back closing.
   W12S-02 Jira worklogs through the server (POST /v1/integrations/sources/worklog): the tracked time reaches Jira's worklog
           API with the saved token; bad input refused; unknown sources 404; private tracker addresses blocked by the SSRF-safe
           fetcher unless the operator allows them.
   W12S-03 Mindwtr's Jira capture body: props.description becomes the task notes (POST /v1/tasks). */
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { startApp } = require("./helpers");

const b64 = s => Buffer.from(s).toString("base64");
function fakes() {
  const calls = [];
  const cu = {
    tasks: [
      { id: "cu1", custom_id: null, name: "Draft the launch post", text_content: "Outline first", status: { status: "to do", type: "open" }, due_date: String(new Date(2026, 10, 20, 12).getTime()), priority: { id: "2", priority: "high" }, tags: [{ name: "marketing" }], url: "https://app.clickup.com/t/cu1", date_updated: "1763370000000", list: { id: "L1", name: "Launch" } },
      { id: "cu2", name: "Old closed thing", status: { status: "complete", type: "closed" }, date_updated: "1762000000000", list: { id: "L1", name: "Launch" } },
    ],
    statuses: [{ status: "to do", type: "open", orderindex: 0 }, { status: "in progress", type: "custom", orderindex: 1 }, { status: "complete", type: "closed", orderindex: 2 }],
  };
  const tr = {
    cards: [
      { id: "tc1", name: "Book the venue", desc: "Two options", due: "2026-11-22T17:00:00.000Z", dueComplete: false, closed: false, shortUrl: "https://trello.com/c/abc", dateLastActivity: "2026-11-16T10:00:00.000Z", labels: [{ name: "Event", color: "green" }, { name: "", color: "red" }], idBoard: "b1" },
      { id: "tc2", name: "Done card", dueComplete: true, closed: false, dateLastActivity: "2026-11-01T10:00:00.000Z", labels: [], idBoard: "b1" },
    ],
    boards: [{ id: "b1", name: "Offsite" }],
  };
  const deck = {
    boards: [{ id: 3, title: "Household", archived: false }],
    stacks: { 3: [{ id: 30, title: "To do", cards: [
      { id: 301, title: "Fix the gate", description: "Hinge", duedate: "2026-11-23T00:00:00+00:00", labels: [{ title: "Garden" }], assignedUsers: [{ participant: { uid: "alex" } }], archived: false, done: null, lastModified: 1763370000, owner: { uid: "sam" } },
      { id: 302, title: "Someone else's card", assignedUsers: [{ participant: { uid: "sam" } }], archived: false, lastModified: 1763370000, owner: { uid: "sam" } },
    ] }] },
  };
  const jira = { worklogs: [] };
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      const u = new URL(req.url, "http://x"); const P = u.pathname; const A = req.headers.authorization || "";
      calls.push({ method: req.method, path: P, search: u.search, headers: req.headers, body });
      const json = (code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(o === undefined ? "" : JSON.stringify(o)); };
      if (P.startsWith("/cu/")) { // ClickUp API v2: personal token in Authorization (no "Bearer")
        if (A !== "pk_123_secret") return json(401, { err: "Token invalid", ECODE: "OAUTH_025" });
        if (P === "/cu/user") return json(200, { user: { id: 77, username: "alex" } });
        if (P === "/cu/team") return json(200, { teams: [{ id: "900", name: "Acme" }] });
        if (P === "/cu/team/900/task") { if (u.searchParams.get("assignees[]") !== "77") return json(400, { err: "assignee filter missing" }); return json(200, { tasks: +u.searchParams.get("page") ? [] : cu.tasks, last_page: true }); }
        if (P === "/cu/list/L1") return json(200, { id: "L1", statuses: cu.statuses });
        const m = /^\/cu\/task\/(\w+)$/.exec(P);
        if (m && req.method === "PUT") { const t = cu.tasks.find(x => x.id === m[1]); const st = cu.statuses.find(s => s.status === JSON.parse(body).status); if (!t || !st) return json(400, {}); t.status = { status: st.status, type: st.type }; t.date_updated = String(Date.now() + 60000); return json(200, t); }
        return json(404, {});
      }
      if (P.startsWith("/tr/")) { // Trello: OAuth header with the API key and token
        if (A !== 'OAuth oauth_consumer_key="trkey", oauth_token="trtok"') return json(401, { message: "invalid key" });
        if (P === "/tr/members/me/cards") return json(200, tr.cards);
        if (P === "/tr/members/me/boards") return json(200, tr.boards);
        const m = /^\/tr\/cards\/(\w+)$/.exec(P);
        if (m && req.method === "PUT") { const c = tr.cards.find(x => x.id === m[1]); c.dueComplete = !!JSON.parse(body).dueComplete; c.dateLastActivity = new Date(Date.now() + 60000).toISOString(); return json(200, c); }
        return json(404, {});
      }
      if (P.startsWith("/nc/index.php/apps/deck/api/v1.0/")) { // Nextcloud Deck: Basic login:app-password + OCS-APIRequest
        if (A !== "Basic " + b64("alex:app-pass") || req.headers["ocs-apirequest"] !== "true") return json(401, { message: "CORS requires basic auth" });
        const q = P.slice("/nc/index.php/apps/deck/api/v1.0".length);
        if (q === "/boards") return json(200, deck.boards);
        const s = /^\/boards\/(\d+)\/stacks$/.exec(q); if (s) return json(200, deck.stacks[s[1]] || []);
        const c = /^\/boards\/(\d+)\/stacks\/(\d+)\/cards\/(\d+)$/.exec(q);
        if (c && req.method === "PUT") { const b = JSON.parse(body); if (!b.title || b.type !== "plain" || !b.owner) return json(400, { message: "title, type and owner are required" }); const card = deck.stacks[c[1]][0].cards.find(x => x.id === +c[3]); Object.assign(card, { done: b.done, lastModified: Math.floor(Date.now() / 1000) + 60 }); return json(200, card); }
        return json(404, {});
      }
      if (P.startsWith("/jira/")) { // Jira Cloud REST v3 worklog
        if (A !== "Basic " + b64("me@acme.test:jira-tok")) return json(401, { errorMessages: ["Client must be authenticated to access this resource."] });
        const wl = /^\/jira\/rest\/api\/3\/issue\/([A-Z]+-\d+)\/worklog$/.exec(P);
        if (wl && req.method === "POST") { if (wl[1] !== "WEB-7") return json(404, { errorMessages: ["Issue does not exist or you do not have permission to see it."] }); const b = JSON.parse(body); if (!(b.timeSpentSeconds > 0) || !/^\d{4}-\d{2}-\d{2}T12:00:00\.000\+0000$/.test(b.started)) return json(400, { errorMessages: ["Worklog must not be null."] }); jira.worklogs.push(Object.assign({ issue: wl[1] }, b)); return json(201, { id: "w" + jira.worklogs.length }); }
        if (/^\/jira\/rest\/api\/3\/search\/jql$/.test(P)) return json(200, { issues: [], isLast: true });
        return json(404, { errorMessages: ["Issue does not exist"] });
      }
      json(404, {});
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ base: `http://127.0.0.1:${server.address().port}`, calls, cu, tr, deck, jira, close: () => new Promise(c => server.close(c)) })));
}

describe("W12S wave 12 sources, worklogs and Jira capture on the sync server", () => {
  let h, api, now;
  before(async () => { api = await fakes(); now = new Date(2026, 10, 17, 9, 0); h = await startApp({ TRELLIS_SYNC_WEB_DIR: "off", TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" /* local fakes (SSRF allow-list) */ }, { clock: () => new Date(now) }); });
  after(async () => { await h.close(); await api.close(); });
  const tasks = async () => (await h.api("GET", "/v1/tasks?all=1&limit=1000")).json.tasks;
  const bySys = async s => (await tasks()).filter(t => t.ext && t.ext.system === s);

  test("W12S-01 ClickUp, Trello and Nextcloud Deck: listed, assigned items imported with links, closing writes back", async () => {
    const types = (await h.api("GET", "/v1/integrations")).json.sourceTypes;
    for (const t of ["clickup", "trello", "deck"]) assert.ok(types.includes(t), t);
    const p = await h.api("PATCH", "/v1/integrations", { body: { sources: [
      { id: "cu", type: "clickup", baseUrl: `${api.base}/cu`, token: "pk_123_secret", writeBack: true },
      { id: "tr", type: "trello", baseUrl: `${api.base}/tr`, user: "trkey", token: "trtok", writeBack: true },
      { id: "dk", type: "deck", baseUrl: `${api.base}/nc`, user: "alex", token: "app-pass", writeBack: true },
    ] } });
    assert.equal(p.status, 200);
    for (const tk of ["pk_123_secret", "trtok", "app-pass"]) assert.equal(JSON.stringify(p.json).includes(tk), false, "tokens are write-only");
    const r = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.results.map(x => [x.id, x.created, x.error]), [["cu", 1, null], ["tr", 1, null], ["dk", 1, null]]);
    const [c] = await bySys("clickup");
    assert.equal(c.title, "Draft the launch post (cu1)"); assert.equal(c.notes, "Outline first"); assert.equal(c.due, "2026-11-20"); assert.equal(c.priority, 3); assert.deepEqual(c.tags, ["marketing"]);
    assert.equal(c.links[0].url, "https://app.clickup.com/t/cu1");
    const [t] = await bySys("trello");
    assert.equal(t.title, "Book the venue"); assert.equal(t.due, "2026-11-22"); assert.deepEqual(t.tags.sort(), ["event", "red"]); assert.equal(t.links[0].url, "https://trello.com/c/abc");
    const dk = await bySys("deck");
    assert.equal(dk.length, 1, "only cards assigned to the login");
    assert.equal(dk[0].title, "Fix the gate"); assert.equal(dk[0].due, "2026-11-23"); assert.deepEqual(dk[0].tags, ["garden"]);
    assert.equal(dk[0].links[0].url, `${api.base}/nc/index.php/apps/deck/#/board/3/card/301`);
    const projects = (await h.api("GET", "/v1/projects")).json.projects.map(x => x.name);
    for (const n of ["ClickUp tasks", "Trello cards", "Nextcloud Deck cards"]) assert.ok(projects.includes(n), n);
    // complete each here → the next run closes it there
    now = new Date(2026, 10, 17, 9, 10);
    for (const x of [c, t, dk[0]]) assert.equal((await h.api("POST", `/v1/tasks/${x.id}/complete`)).status, 200);
    now = new Date(2026, 10, 17, 9, 15);
    const r2 = await h.api("POST", "/v1/integrations/sources/sync", { body: {} });
    assert.deepEqual(r2.json.results.map(x => [x.id, x.closedRemote || 0, x.error]), [["cu", 1, null], ["tr", 1, null], ["dk", 1, null]]);
    assert.equal(api.cu.tasks[0].status.type, "closed");
    assert.ok(api.calls.some(k => k.method === "PUT" && k.path === "/cu/task/cu1" && JSON.parse(k.body).status === "complete"), "ClickUp gets the list's closed status");
    assert.equal(api.tr.cards[0].dueComplete, true);
    assert.ok(api.deck.stacks[3][0].cards[0].done, "Deck card marked done");
    assert.ok(api.calls.filter(k => k.path.startsWith("/nc/")).every(k => k.headers["ocs-apirequest"] === "true"), "every Deck call sends OCS-APIRequest");
  });

  test("W12S-02 Jira worklog through the server: stored token, ADF comment; input checked; private hosts need the operator allow-list", async () => {
    await h.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "cu", type: "clickup" }, { id: "tr", type: "trello" }, { id: "dk", type: "deck" }, { id: "jr", type: "jira", baseUrl: `${api.base}/jira`, user: "me@acme.test", token: "jira-tok" }] } });
    const ok = await h.api("POST", "/v1/integrations/sources/worklog", { body: { id: "jr", ref: { key: "WEB-7", id: "10003" }, day: "2026-11-16", seconds: 5400, comment: "Logged from Trellis" } });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.deepEqual(ok.json, { ok: true, id: "jr", day: "2026-11-16", seconds: 5400 });
    assert.equal(api.jira.worklogs.length, 1);
    const w = api.jira.worklogs[0];
    assert.equal(w.issue, "WEB-7"); assert.equal(w.timeSpentSeconds, 5400); assert.equal(w.started, "2026-11-16T12:00:00.000+0000");
    assert.equal(w.comment.content[0].content[0].text, "Logged from Trellis");
    for (const [body, code] of [[{ id: "nope", ref: { key: "WEB-7" }, day: "2026-11-16", seconds: 60 }, 404], [{ id: "jr", ref: { key: "WEB-7" }, day: "16.11.2026", seconds: 60 }, 400], [{ id: "jr", ref: { key: "WEB-7" }, day: "2026-11-16", seconds: 0 }, 400], [{ id: "jr", ref: "WEB-7", day: "2026-11-16", seconds: 60 }, 400], [{ id: "cu", ref: { id: "cu1" }, day: "2026-11-16", seconds: 60 }, 400]]) {
      const r = await h.api("POST", "/v1/integrations/sources/worklog", { body });
      assert.equal(r.status, code, JSON.stringify(body) + " → " + JSON.stringify(r.json));
    }
    assert.equal((await h.api("POST", "/v1/integrations/sources/worklog", { token: null, body: { id: "jr" } })).status, 401, "needs the account token");
    assert.equal(api.jira.worklogs.length, 1, "refused requests reach nothing");
    const bad = await h.api("POST", "/v1/integrations/sources/worklog", { body: { id: "jr", ref: { key: "NOPE-1" }, day: "2026-11-16", seconds: 60 } });
    assert.equal(bad.status, 424); assert.match(bad.json.error, /refused the worklog/);
    // without the operator's allow-list the same fake (127.0.0.1) is a private address: blocked
    const h2 = await startApp({ TRELLIS_SYNC_WEB_DIR: "off" });
    try {
      const st = await h2.api("PATCH", "/v1/integrations", { body: { sources: [{ id: "jr", type: "jira", baseUrl: `${api.base}/jira`, user: "me@acme.test", token: "jira-tok" }] } });
      assert.equal(st.status, 400, "a private baseUrl is refused when saved");
      const n = api.jira.worklogs.length;
      const r = await h2.api("POST", "/v1/integrations/sources/worklog", { body: { id: "jr", ref: { key: "WEB-7" }, day: "2026-11-16", seconds: 60 } });
      assert.equal(r.status, 404); assert.equal(api.jira.worklogs.length, n);
    } finally { await h2.close(); }
  });

  test("W12S-03 Mindwtr's Jira capture body: props.description becomes the notes; props.notes still wins", async () => {
    const link = "https://acme.atlassian.net/browse/ABC-123";
    const r = await h.api("POST", "/v1/tasks", { body: { title: "ABC-123 - Fix the \"login\" redirect", props: { status: "inbox", description: link } } });
    assert.equal(r.status, 201, JSON.stringify(r.json));
    assert.equal(r.json.notes, link); assert.equal(r.json.status, "inbox");
    const r2 = await h.api("POST", "/v1/tasks", { body: { title: "Both", props: { notes: "mine", description: "theirs" } } });
    assert.equal(r2.json.notes, "mine");
    const r3 = await h.api("POST", "/v1/tasks", { body: { title: "Odd", props: { description: 42 } } });
    assert.equal(r3.status, 201); assert.equal(r3.json.notes || "", "");
  });
});
