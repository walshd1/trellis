"use strict";
/* Wave Q (builder qa): Nextcloud, CalDAV accounts, Talk and Matrix notices, openDesk / La Suite presets (src/int-nextcloud.js,
   src/int-dav.js, src/int-dav-sync.js, src/int-chat-notify.js, src/int-suites.js). Every provider is a local fake
   (test/fakes/nextcloud.js and a Matrix homeserver below); never a real service or real credentials.

   QA-01  Login Flow v2: start, pending, approve, connected; discovery through /.well-known/caldav; the app password is never
          returned; the connection is audited
   QA-02  tasks two-way over CalDAV: import into a project named after the list, push new / changed tasks (If-None-Match /
          If-Match), incremental sync-collection, remote edit, newest-wins conflict, remote and local deletion, an unknown sync
          token falls back to a full listing, a server without sync-collection works
   QA-03  events two-way through the calendar engine: a dated task becomes a VEVENT; a remote edit comes back to the task
   QA-04  files: list, /f/<id> link, public share link, fetch to attach; traversal refused
   QA-05  backups to a Nextcloud folder, keeping the newest N
   QA-06  Nextcloud Deck source made from the account (token kept server-side)
   QA-07  disconnect revokes the app password and is audited
   QA-08  Nextcloud Talk: signed bot messages (test, reminders, digest); a wrong secret is refused by Talk (424)
   QA-09  Matrix: alias resolved, m.notice sent with the access token; reminders through the scheduler
   QA-10  another CalDAV account (Open-Xchange style: address, user, password)
   QA-11  security: private addresses blocked without an allow-list; API tokens refused; secrets never in answers; inputs checked
   QA-12  OIDC presets (ProConnect, Keycloak, Nextcloud): scopes, acr_values and the claims request; bad values refused
   QA-13  /v1/suites checklist
   QA-15  a list whose project is archived, deleted or changed: nothing is deleted on the server
   QA-16  a listing cut short is read to its end; many items missing at once wait for a second listing
   Run: cd server && node --test test/nextcloud.test.js */
const { timeLimit } = require("./helpers"); // TST-14
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { startApp } = require("./helpers");
const { startFakeNextcloud } = require("./fakes/nextcloud");
const { parseXml, decodeEntities } = require("../src/int-dav");
const { verifyTalk, talkSign } = require("../src/int-chat-notify");
const { rewriteEvent, normEvent } = require("../src/int-dav-sync");

const ALLOW = { TRELLIS_SYNC_SOURCE_ALLOW_HOSTS: "127.0.0.1" };
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const stamp = ms => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const vtodo = (uid, summary, { lm = Date.now(), status = "NEEDS-ACTION", due = null } = {}) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fake//EN", "BEGIN:VTODO", `UID:${uid}`, `DTSTAMP:${stamp(lm)}`, `LAST-MODIFIED:${stamp(lm)}`, `SUMMARY:${summary}`, `STATUS:${status}`, ...(due ? [`DUE;VALUE=DATE:${due.replace(/-/g, "")}`] : []), "X-FAKE-ORDER:3", "END:VTODO", "END:VCALENDAR", ""].join("\r\n");

async function connect(h, nc) {
  const s = await h.api("POST", "/v1/nextcloud/login", { body: { server: nc.base } });
  assert.equal(s.status, 200, s.text);
  nc.approve();
  const p = await h.api("POST", "/v1/nextcloud/login/poll", { body: { flowId: s.json.flowId } });
  assert.equal(p.status, 200, p.text); assert.equal(p.json.status, "connected");
  return p.json.account;
}
const tasks = async h => Object.values((await h.api("GET", "/v1/data")).json.tasks || {});
const projects = async h => Object.values((await h.api("GET", "/v1/data")).json.projects || {});

describe("wave Q: Nextcloud", () => {
  let h, nc;
  before(async () => { nc = await startFakeNextcloud(); h = await startApp(ALLOW); });
  after(async () => { await h.close(); await nc.close(); });

  test("QA-01 Login Flow v2 connects without a typed password; discovery; no secret returned; audited", async () => {
    const s = await h.api("POST", "/v1/nextcloud/login", { body: { server: nc.base } });
    assert.equal(s.status, 200, s.text);
    assert.equal(s.json.loginUrl, `${nc.base}/index.php/login/v2/flow/abc`);
    assert.equal((await h.api("POST", "/v1/nextcloud/login/poll", { body: { flowId: s.json.flowId } })).json.status, "pending");
    assert.equal((await h.api("POST", "/v1/nextcloud/login/poll", { body: { flowId: "nope" } })).status, 404);
    nc.approve();
    const p = await h.api("POST", "/v1/nextcloud/login/poll", { body: { flowId: s.json.flowId } });
    assert.equal(p.json.status, "connected", p.text);
    const a = p.json.account;
    assert.equal(a.kind, "nextcloud"); assert.equal(a.user, nc.loginName); assert.equal(a.hasSecret, true);
    assert.deepEqual(a.calendars.map(c => [c.name, c.comps.join()]), [["Errands", "VTODO"], ["Personal", "VEVENT"]]);
    assert.ok(nc.calls.some(c => c.path === "/.well-known/caldav"), "discovery starts at /.well-known/caldav");
    const all = await h.api("GET", "/v1/nextcloud");
    assert.ok(!all.text.includes(nc.appPassword), "the app password is never returned");
    assert.equal((await h.api("POST", "/v1/nextcloud/login/poll", { body: { flowId: s.json.flowId } })).status, 404, "a flow is used once");
    const log = fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8");
    assert.ok(log.includes("integration.connect") && log.includes("nextcloud"));
    assert.ok(!log.includes(nc.appPassword));
    await h.api("DELETE", `/v1/nextcloud/accounts/${a.id}`); nc.revoked = false;
  });

  test("QA-02 tasks two-way: import, push, incremental pull, conflicts, deletions, token fallback", async () => {
    nc.putItem("tasks", "remote-1.ics", vtodo("remote-1", "Buy stamps", { due: "2026-12-10" }));
    const a = await connect(h, nc);
    const errands = a.calendars.find(c => c.name === "Errands");
    const pt = await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [{ url: errands.url, mode: "tasks" }] } });
    assert.equal(pt.status, 200, pt.text);
    assert.equal((await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [{ url: errands.url, mode: "events" }] } })).status, 400, "a VTODO-only list can't hold events");
    let r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.results[0].tasks[0].created, 1, JSON.stringify(r.json));
    const proj = (await projects(h)).find(p => p.name === "Errands");
    assert.ok(proj, "a project named after the list");
    let t = (await tasks(h)).find(x => x.title === "Buy stamps");
    assert.equal(t.projectId, proj.id); assert.equal(t.due, "2026-12-10");
    assert.ok(t.ext.ncdav.href.endsWith("/remote-1.ics"));
    // a new local task in the project is written remotely (If-None-Match: *); unknown properties survive
    const c = await h.api("POST", "/v1/tasks", { body: { title: "Post the parcel", props: { projectId: proj.id } } });
    assert.equal(c.status, 201, c.text);
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal(r.json.results[0].tasks[0].createdRemote, 1, JSON.stringify(r.json));
    const put = nc.calls.filter(k => k.method === "PUT" && k.path.endsWith(`/${c.json.id}.ics`));
    assert.equal(put[0].headers["if-none-match"], "*");
    assert.ok(nc.col("tasks").items.get(put[0].path).data.includes("SUMMARY:Post the parcel"));
    // a remote edit arrives through an incremental sync-collection
    nc.putItem("tasks", "remote-1.ics", vtodo("remote-1", "Buy stamps and envelopes", { lm: Date.now() + 1000 }));
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    const syncs = nc.calls.filter(k => k.method === "REPORT" && k.body.includes("sync-collection"));
    assert.ok(/sync\/\d+/.test(syncs[syncs.length - 1].body), "the stored sync token is sent");
    t = (await tasks(h)).find(x => x.id === t.id);
    assert.equal(t.title, "Buy stamps and envelopes");
    // a local edit goes out with If-Match on the stored ETag; the remote's own properties are kept
    await h.api("PATCH", `/v1/tasks/${t.id}`, { body: { title: "Buy stamps (first class)" } });
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal(r.json.results[0].tasks[0].pushed, 1, JSON.stringify(r.json));
    const upd = nc.calls.filter(k => k.method === "PUT" && k.path.endsWith("/remote-1.ics")).pop();
    assert.ok(upd.headers["if-match"], "If-Match sent");
    const stored = nc.col("tasks").items.get(upd.path).data;
    assert.ok(stored.includes("SUMMARY:Buy stamps (first class)") && stored.includes("X-FAKE-ORDER:3") && stored.includes("UID:remote-1"));
    // completing remotely completes here
    nc.putItem("tasks", "remote-1.ics", vtodo("remote-1", "Buy stamps (first class)", { lm: Date.now() + 2000, status: "COMPLETED" }));
    await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal((await tasks(h)).find(x => x.id === t.id).status, "done");
    // both changed: the newer change wins (remote newer here)
    await h.api("PATCH", `/v1/tasks/${c.json.id}`, { body: { title: "Local title" } });
    const href2 = put[0].path;
    nc.putItem("tasks", href2.split("/").pop(), vtodo(`${c.json.id}@trellis`, "Remote title", { lm: Date.now() + 60000 }));
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok(r.json.results[0].tasks[0].conflicts >= 1);
    assert.equal((await tasks(h)).find(x => x.id === c.json.id).title, "Remote title");
    // both changed, local newer: ours is written back
    nc.putItem("tasks", href2.split("/").pop(), vtodo(`${c.json.id}@trellis`, "Old remote", { lm: Date.now() - 3600000 }));
    await h.api("PATCH", `/v1/tasks/${c.json.id}`, { body: { title: "Newest local" } });
    await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok(nc.col("tasks").items.get(href2).data.includes("SUMMARY:Newest local"));
    // a remote deletion deletes the task; a local deletion deletes the remote item
    nc.removeItem("tasks", nc.col("tasks").items.has(href2) ? href2 : href2);
    await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok((await tasks(h)).find(x => x.id === c.json.id).deletedAt, "deleted remotely → deleted here");
    const d = await h.api("POST", "/v1/tasks", { body: { title: "Short-lived", props: { projectId: proj.id } } });
    await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    const dHref = [...nc.col("tasks").items.keys()].find(k => k.endsWith(`/${d.json.id}.ics`));
    assert.ok(dHref);
    await h.api("DELETE", `/v1/tasks/${d.json.id}`);
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok(!nc.col("tasks").items.has(dHref), "deleted here → deleted remotely");
    // an unknown sync token: a full listing again, nothing duplicated
    const acc = (await h.api("GET", "/v1/nextcloud")).json.accounts.find(x => x.id === a.id);
    const file = path.join(h.dataDir, require("node:crypto").createHash("sha256").update("token-alpha-0123456789abcdef").digest("hex"), "dav-accounts.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8")); raw.accounts.find(x => x.id === acc.id).calendars.find(x => x.mode === "tasks").syncToken = "bogus-token"; fs.writeFileSync(file, JSON.stringify(raw));
    const before = (await tasks(h)).filter(x => !x.deletedAt).length;
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok(!r.json.results[0].tasks[0].error, JSON.stringify(r.json));
    assert.equal((await tasks(h)).filter(x => !x.deletedAt).length, before, "no duplicates after the fallback");
    // a server without sync-collection: calendar-query listing
    nc.noSyncCollection = true;
    nc.putItem("tasks", "remote-3.ics", vtodo("remote-3", "From a plain CalDAV server"));
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.ok((await tasks(h)).some(x => x.title === "From a plain CalDAV server"), JSON.stringify(r.json));
    nc.noSyncCollection = false;
    await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [{ url: errands.url, mode: "off" }] } });
  });

  test("QA-03 events two-way: a dated task becomes an event; a remote edit comes back", async () => {
    const a = (await h.api("GET", "/v1/nextcloud")).json.accounts[0];
    const personal = a.calendars.find(c => c.name === "Personal");
    const p = await h.api("POST", "/v1/projects", { body: { name: "Appointments" } });
    const day = ymd(new Date(Date.now() + 3 * 864e5));
    const t = await h.api("POST", "/v1/tasks", { body: { title: "Dentist", props: { projectId: p.json.id, start: `${day}T09:30`, estimate: 45 } } });
    assert.equal((await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [{ url: personal.url, mode: "events" }], events: { projects: [p.json.id] } } })).status, 200);
    let r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal(r.json.results[0].events.created, 1, JSON.stringify(r.json));
    const [href, item] = [...nc.col("personal").items.entries()][0];
    assert.ok(item.data.includes("BEGIN:VEVENT") && item.data.includes("SUMMARY:Dentist") && item.data.includes(`DTSTART:${day.replace(/-/g, "")}T093000`) && item.data.includes("trellis:task/" + t.json.id));
    // moved and renamed in Nextcloud
    const moved = item.data.replace("SUMMARY:Dentist", "SUMMARY:Dentist (moved)").replace(`DTSTART:${day.replace(/-/g, "")}T093000`, `DTSTART:${day.replace(/-/g, "")}T110000`).replace(`DTEND:${day.replace(/-/g, "")}T101500`, `DTEND:${day.replace(/-/g, "")}T113000`).replace(/LAST-MODIFIED:[0-9TZ]+/, `LAST-MODIFIED:${stamp(Date.now() + 120000)}`);
    nc.putItem("personal", href.split("/").pop(), moved);
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    const back = (await tasks(h)).find(x => x.id === t.json.id);
    assert.equal(back.title, "Dentist (moved)"); assert.equal(back.start, `${day}T11:00`); assert.equal(back.estimate, 30);
    assert.ok(back.ext.nccal && back.ext.nccal.id.endsWith(href), "mapping kept in ext.nccal");
    assert.ok(!back.gxCal, "Google / Outlook mapping untouched");
    // completing the task removes its event
    await h.api("PATCH", `/v1/tasks/${t.json.id}`, { body: { status: "done" } });
    r = await h.api("POST", "/v1/nextcloud/sync", { body: {} });
    assert.equal(nc.col("personal").items.size, 0, JSON.stringify(r.json));
    await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [{ url: personal.url, mode: "off" }] } });
  });

  test("QA-04 files: list, link, public share, fetch; traversal refused", async () => {
    const a = (await h.api("GET", "/v1/nextcloud")).json.accounts[0];
    const l = await h.api("GET", `/v1/nextcloud/accounts/${a.id}/files?path=/Documents`);
    assert.equal(l.status, 200, l.text);
    assert.deepEqual(l.json.items.map(x => [x.name, x.dir, x.path]), [["Plan A.pdf", false, "/Documents/Plan A.pdf"]]);
    const k = await h.api("POST", `/v1/nextcloud/accounts/${a.id}/files/link`, { body: { path: "/Documents/Plan A.pdf" } });
    assert.equal(k.status, 200, k.text); assert.match(k.json.url, /\/index\.php\/f\/\d+$/);
    const pub = await h.api("POST", `/v1/nextcloud/accounts/${a.id}/files/link`, { body: { path: "/Documents/Plan A.pdf", public: true } });
    assert.equal(pub.json.url, `${nc.base}/s/AbCdEf`); assert.equal(nc.shares[0].shareType, "3"); assert.equal(nc.shares[0].path, "/Documents/Plan A.pdf");
    const f = await h.api("GET", `/v1/nextcloud/accounts/${a.id}/files/content?path=${encodeURIComponent("/Documents/Plan A.pdf")}`);
    assert.equal(f.status, 200); assert.equal(f.text, "%PDF-1.4 fake"); assert.equal(f.headers.get("content-type"), "application/pdf"); assert.match(f.headers.get("content-disposition"), /^attachment/);
    for (const bad of ["/../../etc/passwd", "/Documents/..", "/a\\b"]) assert.equal((await h.api("GET", `/v1/nextcloud/accounts/${a.id}/files?path=${encodeURIComponent(bad)}`)).status, 400, bad);
  });

  test("QA-05 backups to a Nextcloud folder keep the newest N", async () => {
    const a = (await h.api("GET", "/v1/nextcloud")).json.accounts[0];
    assert.equal((await h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { backup: { on: true, folder: "Backups/Trellis", keep: 1 } } })).status, 200);
    const root = `/remote.php/dav/files/${nc.user}/Backups/Trellis/`;
    nc.files.set(root.replace("Trellis/", ""), { dir: true, id: 900 }); nc.files.set(root, { dir: true, id: 901 });
    nc.files.set(root + "trellis-backup-2020-01-01.json", { dir: false, id: 902, type: "application/json", body: Buffer.from("{}") });
    const r = await h.api("POST", `/v1/nextcloud/accounts/${a.id}/backup`, { body: {} });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.removed, 1);
    const saved = nc.files.get(root + r.json.name);
    assert.ok(saved && JSON.parse(saved.body.toString()).tasks, "the library is in the folder");
    assert.ok(!nc.files.has(root + "trellis-backup-2020-01-01.json"), "older copies beyond keep removed");
    // the scheduler runs a daily backup
    // tomorrow at 04:00 local time: the daily backup runs from 03:00 (now + 28 h fell before 03:00 when run after 20:00)
    const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(4, 0, 0, 0);
    const out = await h.app.nextcloud.tick(at);
    assert.equal(out.backups, 1);
  });

  test("QA-06 the Nextcloud Deck source reuses the app password, kept server-side", async () => {
    const a = (await h.api("GET", "/v1/nextcloud")).json.accounts[0];
    const r = await h.api("POST", `/v1/nextcloud/accounts/${a.id}/deck`, { body: {} });
    assert.equal(r.status, 200, r.text);
    const i = await h.api("GET", "/v1/integrations");
    const src = i.json.sources.find(s => s.id === r.json.sourceId);
    assert.equal(src.type, "deck"); assert.equal(src.baseUrl, nc.base); assert.equal(src.user, nc.loginName); assert.equal(src.hasToken, true);
    assert.ok(!i.text.includes(nc.appPassword));
  });

  test("QA-07 disconnect revokes the app password and removes the Deck source", async () => {
    const a = (await h.api("GET", "/v1/nextcloud")).json.accounts[0];
    const r = await h.api("DELETE", `/v1/nextcloud/accounts/${a.id}`);
    assert.equal(r.status, 200); assert.equal(r.json.revoked, true); assert.equal(nc.revoked, true);
    assert.equal((await h.api("GET", "/v1/nextcloud")).json.accounts.length, 0);
    assert.ok(!(await h.api("GET", "/v1/integrations")).json.sources.some(s => s.type === "deck"));
    assert.ok(fs.readFileSync(path.join(h.dataDir, "_audit.log"), "utf8").includes("integration.disconnect"));
    nc.revoked = false;
  });

  test("QA-10 another CalDAV account (Open-Xchange style)", async () => {
    const bad = await h.api("POST", "/v1/nextcloud/accounts", { body: { url: `${nc.base}/remote.php/dav/`, user: nc.loginName, password: "wrong" } });
    assert.equal(bad.status, 401, bad.text);
    const r = await h.api("POST", "/v1/nextcloud/accounts", { body: { url: `${nc.base}/remote.php/dav/`, user: nc.loginName, password: nc.appPassword, label: "OX App Suite" } });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.kind, "caldav"); assert.equal(r.json.files, false); assert.equal(r.json.calendars.length, 2);
    assert.equal((await h.api("GET", `/v1/nextcloud/accounts/${r.json.id}/files`)).status, 400, "files are a Nextcloud feature");
    await h.api("DELETE", `/v1/nextcloud/accounts/${r.json.id}`);
  });
});

describe("wave Q: Talk and Matrix notices", () => {
  let h, nc, mx;
  const matrix = { sent: [], token: "syt_fake_token" };
  before(async () => {
    nc = await startFakeNextcloud();
    mx = http.createServer((req, res) => {
      let b = ""; req.on("data", c => (b += c)); req.on("end", () => {
        const u = new URL(req.url, "http://x"); const json = (s, o) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
        if (req.headers.authorization !== `Bearer ${matrix.token}`) return json(401, { errcode: "M_UNKNOWN_TOKEN", error: "Unknown token" });
        if (u.pathname === `/_matrix/client/v3/directory/room/${encodeURIComponent("#team:example.org")}`) return json(200, { room_id: "!abc:example.org", servers: ["example.org"] });
        const m = /^\/_matrix\/client\/v3\/rooms\/([^/]+)\/send\/m\.room\.message\/([^/]+)$/.exec(u.pathname);
        if (m && req.method === "PUT") { matrix.sent.push({ room: decodeURIComponent(m[1]), txn: m[2], body: JSON.parse(b) }); return json(200, { event_id: "$ev" + matrix.sent.length }); }
        json(404, { errcode: "M_UNRECOGNIZED" });
      });
    });
    await new Promise(r => mx.listen(0, "127.0.0.1", r));
    matrix.base = `http://127.0.0.1:${mx.address().port}`;
    h = await startApp(ALLOW);
  });
  after(async () => { await h.close(); await nc.close(); await new Promise(r => mx.close(r)); });

  test("QA-08 Nextcloud Talk: signed test, digest and reminders; a wrong secret is refused", async () => {
    const bad = await h.api("PATCH", "/v1/chat-notify", { body: { talk: { server: nc.base, conversation: "abc123xy", secret: "short" } } });
    assert.equal(bad.status, 400);
    const ok = await h.api("PATCH", "/v1/chat-notify", { body: { talk: { server: nc.base, conversation: "abc123xy", secret: "t".repeat(48), reminders: true, digest: true, digestTime: "07:00" } } });
    assert.equal(ok.status, 200, ok.text); assert.equal(ok.json.talk.hasSecret, true); assert.ok(!ok.text.includes("t".repeat(48)));
    const r = await h.api("POST", "/v1/chat-notify/test", { body: { channel: "talk" } });
    assert.equal(r.status, 200, r.text);
    assert.equal(nc.talk.length, 1); assert.equal(nc.talk[0].token, "abc123xy"); assert.match(nc.talk[0].referenceId, /^[0-9a-f]{64}$/);
    const now = new Date(); const at = `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    await h.api("POST", "/v1/tasks", { body: { title: "Call the plumber", props: { due: ymd(now), reminders: [{ id: "r1", type: "abs", at }] } } });
    const d = await h.api("POST", "/v1/chat-notify/digest", { body: { channel: "talk" } });
    assert.equal(d.status, 200, d.text); assert.ok(nc.talk[1].message.includes("Call the plumber"));
    const tk = await h.app.nextcloud.tick(new Date(now.getTime() + 60000));
    assert.ok(tk.chat >= 1, JSON.stringify(tk));
    assert.ok(nc.talk.some(m => m.message && m.message.startsWith("Reminder: ") && m.message.includes("Call the plumber")));
    const n = nc.talk.length; await h.app.nextcloud.tick(new Date(now.getTime() + 120000));
    assert.equal(nc.talk.filter(m => m.message && m.message.startsWith("Reminder")).length, nc.talk.slice(0, n).filter(m => m.message && m.message.startsWith("Reminder")).length, "a reminder is posted once");
    await h.api("PATCH", "/v1/chat-notify", { body: { talk: { secret: "w".repeat(48) } } });
    const refused = await h.api("POST", "/v1/chat-notify/test", { body: { channel: "talk" } });
    assert.equal(refused.status, 424, refused.text); assert.ok(nc.talk.pop().refused);
    // the signature helpers: our signing matches the documented scheme and the checker is strict
    const random = "r".repeat(64); const sig = talkSign("s".repeat(40), random, "body");
    assert.ok(verifyTalk("s".repeat(40), random, "body", sig)); assert.ok(!verifyTalk("s".repeat(40), random, "body2", sig)); assert.ok(!verifyTalk("s".repeat(40), "short", "body", sig));
    await h.api("PATCH", "/v1/chat-notify", { body: { talk: null } });
  });

  test("QA-09 Matrix: alias resolved once, m.notice with the access token, reminders", async () => {
    assert.equal((await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: matrix.base, room: "not a room", accessToken: matrix.token } } })).status, 400);
    const ok = await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: matrix.base, room: "#team:example.org", accessToken: matrix.token, reminders: true } } });
    assert.equal(ok.status, 200, ok.text); assert.ok(!ok.text.includes(matrix.token));
    const r = await h.api("POST", "/v1/chat-notify/test", { body: { channel: "matrix" } });
    assert.equal(r.status, 200, r.text); assert.equal(r.json.roomId, "!abc:example.org");
    assert.equal(matrix.sent[0].room, "!abc:example.org"); assert.equal(matrix.sent[0].body.msgtype, "m.notice");
    const now = new Date(); const at = `${ymd(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    await h.api("POST", "/v1/tasks", { body: { title: "Renew the passport", props: { reminders: [{ id: "r2", type: "abs", at }] } } });
    await h.app.nextcloud.tick(new Date(now.getTime() + 60000));
    assert.ok(matrix.sent.some(s => s.body.body.includes("Renew the passport")));
    matrix.token = "rotated";
    assert.equal((await h.api("POST", "/v1/chat-notify/test", { body: { channel: "matrix" } })).status, 424);
  });
});

describe("wave Q: security, presets, suites", () => {
  test("QA-11 private addresses blocked without an allow-list; API tokens refused; input checks", async () => {
    const nc = await startFakeNextcloud(); const h = await startApp();
    try {
      const r = await h.api("POST", "/v1/nextcloud/login", { body: { server: nc.base.replace("http:", "https:") } });
      assert.equal(r.status, 400, r.text); assert.match(r.json.error, /private network/);
      assert.match((await h.api("POST", "/v1/nextcloud/login", { body: { server: nc.base } })).json.error, /https/, "plain http only for allowed hosts");
      assert.equal(nc.calls.length, 0, "nothing was requested");
      const m = await h.api("PATCH", "/v1/chat-notify", { body: { matrix: { homeserver: "http://127.0.0.1:1", room: "!a:b.c", accessToken: "x" } } });
      assert.equal(m.status, 200); // saved; sending is refused by the SSRF-safe fetcher
      assert.equal((await h.api("POST", "/v1/chat-notify/test", { body: { channel: "matrix" } })).status, 424);
      const tok = await h.api("POST", "/v1/api-tokens", { body: { label: "ro", scopes: ["read", "write"] } });
      assert.equal(tok.status, 201, tok.text);
      for (const p of ["/v1/nextcloud", "/v1/chat-notify", "/v1/suites"]) assert.equal((await h.api("GET", p, { token: tok.json.token })).status, 403, p);
      assert.equal((await h.api("POST", "/v1/nextcloud/login", { body: { server: "ftp://x" } })).status, 400);
      assert.equal((await h.api("PATCH", "/v1/nextcloud/accounts/nope", { body: {} })).status, 404);
    } finally { await h.close(); await nc.close(); }
    const off = await startApp({ TRELLIS_SYNC_NEXTCLOUD: "0" });
    try { assert.equal((await off.api("GET", "/v1/nextcloud")).status, 404); } finally { await off.close(); }
  });

  test("QA-12 OIDC presets: ProConnect scopes, acr_values and claims; Keycloak; bad values refused", async () => {
    const { loadConfig } = require("../src/config");
    const { createOidc, amrCheck } = require("../src/oidc");
    const base = { TRELLIS_SYNC_TOKENS: "token-alpha-0123456789abcdef" };
    const pc = loadConfig(Object.assign({ TRELLIS_SYNC_OIDC_PRESET: "proconnect" }, base));
    assert.match(pc.oidcScopes, /usual_name/); assert.deepEqual(pc.oidcRequireAcr, ["eidas1"]); assert.deepEqual(pc.oidcClaims, { id_token: { amr: { essential: true } } });
    const own = loadConfig(Object.assign({ TRELLIS_SYNC_OIDC_PRESET: "proconnect", TRELLIS_SYNC_OIDC_SCOPES: "openid", TRELLIS_SYNC_OIDC_REQUIRE_ACR: "eidas2" }, base));
    assert.equal(own.oidcScopes, "openid"); assert.deepEqual(own.oidcRequireAcr, ["eidas2"]);
    assert.equal(loadConfig(Object.assign({ TRELLIS_SYNC_OIDC_PRESET: "keycloak" }, base)).oidcScopes, "openid email profile");
    assert.throws(() => loadConfig(Object.assign({ TRELLIS_SYNC_OIDC_PRESET: "nope" }, base)), /TRELLIS_SYNC_OIDC_PRESET/);
    assert.throws(() => loadConfig(Object.assign({ TRELLIS_SYNC_OIDC_CLAIMS: "[1]" }, base)), /TRELLIS_SYNC_OIDC_CLAIMS/);
    // the authorization request carries acr_values and claims (a local fake discovery document)
    const srv = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ issuer: ISS, authorization_endpoint: ISS + "/authorize", token_endpoint: ISS + "/token", jwks_uri: ISS + "/jwks" })); });
    await new Promise(r => srv.listen(0, "127.0.0.1", r)); const ISS = `http://127.0.0.1:${srv.address().port}/api/v2`;
    try {
      const o = createOidc({ config: Object.assign({}, pc, { oidcIssuer: ISS, oidcClientId: "trellis", oidcAllowHosts: ["127.0.0.1"] }) });
      const st = await o.start({ redirectUri: "https://trellis.example/admin/oidc/callback" });
      const u = new URL(st.url);
      assert.equal(u.searchParams.get("acr_values"), "eidas1"); assert.deepEqual(JSON.parse(u.searchParams.get("claims")), { id_token: { amr: { essential: true } } });
      assert.equal(u.searchParams.get("scope"), pc.oidcScopes);
      assert.equal(amrCheck({ amr: ["pwd"], acr: "eidas1" }, pc, false), null); assert.equal(amrCheck({ amr: [], acr: "eidas0" }, pc, false), "acr");
    } finally { await new Promise(r => srv.close(r)); }
  });

  test("QA-13 /v1/suites shows the openDesk and La Suite checklist", async () => {
    const h = await startApp(Object.assign({ TRELLIS_SYNC_OIDC_PRESET: "keycloak", TRELLIS_SYNC_OIDC_ISSUER: "https://id.example.org/realms/opendesk", TRELLIS_SYNC_OIDC_CLIENT_ID: "trellis" }, ALLOW));
    try {
      await h.api("PATCH", "/v1/integrations", { body: { sources: [{ type: "openproject", baseUrl: "https://op.example.org", token: "op-key" }] } }).catch(() => null);
      const r = await h.api("GET", "/v1/suites");
      assert.equal(r.status, 200, r.text); assert.equal(r.json.oidcPreset, "keycloak");
      const od = Object.fromEntries(r.json.status.opendesk.map(p => [p.id, p.done]));
      assert.equal(od.signin, true); assert.equal(od.nextcloud, false); assert.equal(od.matrix, false);
      assert.ok(r.json.status.lasuite.some(p => p.id === "signin")); assert.ok(r.json.presets.oidc.proconnect.acr.includes("eidas1"));
    } finally { await h.close(); }
  });

  test("QA-14 XML and iCalendar helpers: no entity expansion, linear parsing, event rewrite keeps other properties", () => {
    assert.throws(() => parseXml('<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x "y">]><d:a xmlns:d="DAV:">&x;</d:a>'), /DOCTYPE/);
    const el = parseXml('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/a&amp;b</d:href></d:response></d:multistatus>');
    assert.equal(el.children[0].children[0].text, "/a&b");
    assert.equal(decodeEntities("&lt;&#65;&#x42;&unknown;"), "<AB&unknown;");
    const t0 = Date.now(); parseXml("<a>" + "<b>".repeat(60) + "x" + "</b>".repeat(60) + "</a>"); parseXml("<a " + "x='1' ".repeat(20000) + "/>"); assert.ok(Date.now() - t0 < timeLimit(1000));
    const ev = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:u1", "SUMMARY:Old", "DTSTART:20261210T090000", "DTEND:20261210T100000", "SEQUENCE:2", "ATTENDEE:mailto:sam@example.org", "BEGIN:VALARM", "TRIGGER:-PT10M", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const out = rewriteEvent(ev, { title: "New" }, Date.UTC(2026, 11, 5));
    assert.ok(out.includes("SUMMARY:New") && !out.includes("SUMMARY:Old") && out.includes("SEQUENCE:3") && out.includes("ATTENDEE:mailto:sam@example.org") && out.includes("TRIGGER:-PT10M") && out.includes("DTSTART:20261210T090000"));
    assert.equal(normEvent("/x", ev.replace("UID:u1", "UID:u1\r\nRRULE:FREQ=DAILY")), null, "repeating events are left alone");
  });
});

/* Silent deletions (two-way sync check, January 2027): each used to empty the list on the server, or the project here. */
describe("CalDAV task lists: nothing is deleted without a deletion", () => {
  /** A list of n items synced once → what the tests below use. */
  async function synced(n, opts = {}) {
    const nc = await startFakeNextcloud(), h = await startApp(ALLOW); nc.pageSize = opts.pageSize || 0;
    const close = async () => { await h.close(); await nc.close(); };
    try { return await setUp(nc, h, n, close); } catch (e) { await close(); throw e; }
  }
  async function setUp(nc, h, n, close) {
    for (let i = 0; i < n; i++) nc.putItem("tasks", `r${i}.ics`, vtodo("r" + i, "Task " + i));
    const a = await connect(h, nc), url = a.calendars.find(c => c.name === "Errands").url;
    const set = c => h.api("PATCH", `/v1/nextcloud/accounts/${a.id}`, { body: { calendars: [Object.assign({ url }, c)] } });
    assert.equal((await set({ mode: "tasks" })).status, 200);
    const sync = async () => { const r = (await h.api("POST", "/v1/nextcloud/sync", { body: {} })).json.results[0].tasks[0]; assert.ok(!r.error, r.error); return r; };
    await sync();
    const x = { nc, h, set, sync, remote: () => nc.col("tasks").items.size, live: async () => (await tasks(h)).filter(t => !t.deletedAt), pid: (await projects(h)).find(p => p.name === "Errands").id, close };
    assert.equal((await x.live()).length, n); return x;
  }
  const other = async (x, name) => (await x.h.api("POST", "/v1/projects", { body: { name } })).json.id;

  for (const [what, act] of [["archived", x => x.h.api("PATCH", `/v1/projects/${x.pid}`, { body: { status: "archived" } })], ["deleted", x => x.h.api("DELETE", `/v1/projects/${x.pid}`)]]) test(`QA-15 the project of a list is ${what}: the list waits, then goes on with the project chosen next`, async () => {
    const x = await synced(4);
    try {
      await act(x);
      for (let i = 0; i < 2; i++) { const r = await x.sync(); assert.equal(r.paused, "project"); assert.equal(r.deletedRemote, 0); }
      assert.equal(x.remote(), 4); assert.equal((await projects(x.h)).length, 1, "no new project either");
      const q = await other(x, "Chosen"); await x.set({ projectId: q });
      const r = await x.sync(); assert.equal(r.deletedRemote, 0); assert.equal(x.remote(), 4);
      assert.deepEqual((await x.live()).map(t => t.projectId), [q, q, q, q], "the tasks go along, none twice");
      const t = (await x.live())[0]; await x.h.api("DELETE", `/v1/tasks/${t.id}`); await x.sync(); assert.equal(x.remote(), 3, "a deletion still carries over");
    } finally { await x.close(); }
  });

  test("QA-15 another project for a live list, and tasks trashed with their project: the server keeps every item", async () => {
    const x = await synced(3);
    try {
      const q = await other(x, "Q"); await x.set({ projectId: q });
      assert.equal((await x.sync()).deletedRemote, 0); assert.equal(x.remote(), 3); assert.ok((await x.live()).every(t => t.projectId === q));
      // the app's "move the tasks to Trash too"
      const d = (await x.h.api("GET", "/v1/data")).json, now = Date.now() + 5; d.projects[q].deletedAt = d.projects[q].updatedAt = now; for (const t of Object.values(d.tasks)) Object.assign(t, { deletedAt: now, updatedAt: now, trashedWith: q });
      assert.ok((await x.h.api("PUT", "/v1/data", { body: d })).status < 300);
      assert.equal((await x.sync()).paused, "project"); assert.equal(x.remote(), 3);
      const z = await other(x, "Z"); await x.set({ projectId: z }); await x.sync();
      assert.equal(x.remote(), 3); assert.equal((await x.live()).filter(t => t.projectId === z).length, 3, "the list is read into the new project");
    } finally { await x.close(); }
  });

  test("QA-16 a listing cut short (507) is read to its end; nothing counts as deleted", async () => {
    const x = await synced(9, { pageSize: 2 });
    try { await x.set({ projectId: null }); await x.set({ projectId: x.pid }); const r = await x.sync(); assert.equal(r.deleted, 0); assert.equal((await x.live()).length, 9); } finally { await x.close(); }
  });

  test("QA-16 many items missing from a full listing wait for a second one that says the same; a few are deletions", async () => {
    const x = await synced(5); x.nc.noSyncCollection = true;
    try {
      const col = x.nc.col("tasks"), kept = [...col.items]; await x.sync();
      col.items.clear(); let r = await x.sync(); assert.equal(r.held, 5); assert.equal((await x.live()).length, 5);
      for (const [k, v] of kept) col.items.set(k, v); r = await x.sync(); assert.equal(r.held, undefined); assert.equal((await x.live()).length, 5, "the list was back");
      col.items.delete(kept[0][0]); await x.sync(); assert.equal((await x.live()).length, 4, "one missing item is a deletion");
      col.items.clear(); await x.sync(); await x.sync(); assert.equal((await x.live()).length, 0, "missing twice: deleted here, in the Trash");
    } finally { await x.close(); }
  });
});
