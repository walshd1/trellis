/* Collaboration in shared spaces in the browser (round "collab"; js/spaces/collab.js, server/src/space-collab.js; the
   real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1 serving the app).
   COLL-01 share a project (Todoist 56, MS To Do 21): "Share this project…" on a personal project with sub-tasks and a
           comment: the dialog names the spaces this member may edit; confirming copies the project and its tasks into
           the space as new records (new ids, the space's workspace, relations remapped), moves the personal originals to
           Trash, opens the space's copy; the other member gets it by sync; nothing of it goes to the personal server; a
           plain workspace move into the space is still refused.
   COLL-02 assignees (Todoist 10 / 56, MS To Do 11): a member picked in the drawer is kept by id with the name; a typed
           name of exactly one member gets that member's id, other text stays free text; "+Full Name" in quick add; the
           row shows the member's initials; "Assigned to me" on the assignee's device lists it from the Personal workspace
           (across spaces), and opening it switches to the space.
   COLL-03 the Person property (AppFlowy 108): a typed member name is stored as the member id and shown by the name;
           another name stays text.
   COLL-04 @mentions (AppFlowy 32, AFFiNE 31): "@" in a space page offers the members; a new "@Name" in a task's notes and
           in a page comment sends that member a notice; it lands in their Notifications inbox (opening it opens the item),
           nobody else's, and the mentioner gets none; an edit that does not add a mention sends nothing.
   COLL-05 chat (Anytype 100): a message with a mention, a reply and a reaction; the other member's sidebar counts it as
           unread until the chat is open; the mention becomes a notice; a viewer reads the chat but has no composer and
           its token cannot post; edit and delete own; a message about an item ("Discuss in chat") opens it; chat
           notifications per space on this device (every message / mentions only / nothing).
   COLL-06 end-to-end space: chat messages and mention notices are sealed boxes on the server (no text, no item id, no
           excerpt in chat.json / inbox.json), and the members' devices open them.
   COLL-08 (round-11 FULL-APPFLOWY N2) a page-mention notice carries the page title: Notifications read it before the page syncs.
   COLL-09 the library tie (linkLibrary) takes the server and credential from W6D.syncServer() (the apps keep none in
           w5dServer), runs on join / open / after a sync and never from the poll: a 401 is not retried with the same
           credential, a 5xx or network failure backs off, and a 200 ties the membership on the server.
   COLL-10 invite by e-mail (a wiki's "invite by e-mail"): an invite link that needs the admin's approval has "Send by e-mail",
           which opens the mail program with the space's name as the subject and the link in the text; a link of an
           end-to-end space that lets people in at once carries the space's key and is not offered by e-mail.
   Run: node app/test/collab.smoke.js */
"use strict";
const { browserType: chromium, until } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const { startSyncServer } = require("./sync-server-lib.js");
const { openServedApp } = require("./device-lib.js");
const path = require("path");
const fs = require("fs");
const os = require("os");
const APP_DIR = path.resolve(__dirname, "..");
const TOKEN_A = "collab-smoke-alice-0123456789abcdef", TOKEN_B = "collab-smoke-bob-0123456789abcdef", TOKEN_C = "collab-smoke-carol-0123456789abcdef";
let n = 0; const fails = []; let browser;

async function startServer() {
  return startSyncServer({ tmpPrefix: "collab-smoke-", env: { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B, TOKEN_C].join(","), TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" } });
}
async function device(h, name, token, width = 1280) {
  const { ctx, p } = await openServedApp(browser, h.base, { width });
  await p.evaluate(([u, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url: u, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
async function settle(D) { for (let i = 0; i < 600; i++) { if (!(await D.ev(() => !!_syncInFlight))) return; await D.p.waitForTimeout(10); } throw new Error(D.name + ": sync did not finish"); }
const syncP = async D => { const r = await D.ev(() => syncNow("selfhosted-web").then(x => ({ delta: x.delta || null }), e => ({ err: String((e && (e.message || e.code)) || e) }))); await settle(D); if (r.err) throw new Error(D.name + ": personal sync failed: " + r.err); return r; };
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
const serverData = async (h, token) => { const r = await fetch(h.base + "/v1/data", { headers: { Authorization: "Bearer " + token } }); return r.status === 200 ? r.json() : null; };
const tokenOf = (D, ws) => D.ev(ws => TrellisVault.peek("space:" + ws), ws);
const collab = D => D.ev(() => TrellisSpaces.loadCollab().then(C => { C.test.mentionMs = 80; return true; }));
async function inviteLink(D, ws, role, mode) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  const l = await D.p.inputValue("#spu-link"); await D.ev(() => closeModal()); return l;
}
async function joinWith(D, link, ws) {
  await D.p.goto(link);
  await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && s.status === "active"; }, ws, { timeout: 20000 });
  await D.ev(() => closeModal());
}
/** A creates a space (plain, or e2e from the members screen), B (and C) join it with the given roles. */
async function team(A, others, name, e2e) {
  let ws;
  if (e2e) {
    await A.ev(() => TrellisSpaces.loadUI().then(U => U.open(null))); await A.p.waitForSelector('form[data-form="spu-create"]');
    await A.p.fill('form[data-form="spu-create"] input[name="name"]', name); await A.p.check('form[data-form="spu-create"] input[name="e2e"]');
    await A.p.click('form[data-form="spu-create"] button.primary');
    await A.p.waitForFunction(() => TrellisSpaces.list().some(s => s.e2e && s.genesis), null, { timeout: 20000 });
    ws = await A.ev(() => TrellisSpaces.list().find(s => s.e2e).wsId); await A.ev(() => closeModal());
  } else ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), name);
  await spSync(A, ws);
  for (const [D, role] of others) { await joinWith(D, await inviteLink(A, ws, role, "link"), ws); }
  await A.ev(ws => TrellisSpaces.refresh(ws), ws);
  if (e2e) { for (let i = 0; i < 3; i++) { await A.ev(ws => TrellisSpaces.refresh(ws), ws); await A.p.waitForTimeout(200); } }
  for (const [D] of others) { await D.ev(ws => TrellisSpaces.refresh(ws), ws); await spSync(D, ws); }
  await spSync(A, ws);
  return ws;
}
const T = async (id, fn) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token, w) => { const D = await device(h, name, token, w); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};
const inbox = D => D.ev(() => { try { return JSON.parse(localStorage.getItem("trellis-plx-inbox-v1") || "[]"); } catch (e) { return []; } });
const waitInbox = async (D, pred, ms = 6000) => { for (let i = 0; i < ms / 100; i++) { await D.p.waitForTimeout(100); const b = await inbox(D); if (b.some(pred)) return b; } return inbox(D); };

(async () => {
  browser = await chromium.launch();

  await T("COLL-01", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const t0 = Date.now();
    const ids = await A.ev(() => {
      const p = createProject({ name: "Garden plan" }); saveProject(p);
      const a = createTask({ title: "Buy seeds", status: "next", projectId: p.id, notes: "Ask @Bob Baker which ones" }); a.comments = [{ id: "c1", text: "Organic only", at: Date.now() }]; saveTask(a);
      const b = createTask({ title: "Dig beds", status: "next", projectId: p.id }); b.relations = [{ kind: "blocking", taskId: a.id }]; saveTask(b);
      return { pid: p.id, a: a.id, b: b.id };
    });
    await syncP(A);
    const ws = await team(A, [[B, "editor"]], "Launch team");
    // (a record trashed within 30 s of its last synced version can lose to that version: CONTRACT.md "Deletes")
    await A.p.waitForTimeout(Math.max(0, 31000 - (Date.now() - t0)));
    await collab(A);
    await A.ev(pid => { OrgWs.switchTo("default"); go("project-" + pid); }, ids.pid);
    await A.ev(pid => ACT["sp-share"](null, null, { v: pid }), ids.pid);
    await A.p.waitForSelector("[data-spc-share]", { timeout: 10000 });
    const dlg = await A.p.textContent("[data-spc-share]");
    ok(dlg.includes("Launch team") && /2 tasks/.test(dlg) && /Trash/.test(dlg), "the share dialog names the space, counts the tasks and says the personal project goes to Trash: " + dlg.slice(0, 160));
    await A.p.click('form[data-form="spc-share"] button.primary');
    await A.p.waitForFunction(ws => OrgWs.active() === ws && /^project-/.test(S.route), ws, { timeout: 10000 });
    const after = await A.ev(([ids, ws]) => {
      const all = Object.values(Store.all("tasks")); const np = Object.values(Store.all("projects")).find(p => p.name === "Garden plan" && p.workspaceId === ws);
      const copies = all.filter(t => t.projectId === (np && np.id));
      const a2 = copies.find(t => t.title === "Buy seeds"), b2 = copies.find(t => t.title === "Dig beds");
      return { np: !!np, route: S.route === "project-" + (np && np.id), n: copies.length, newIds: copies.every(t => t.id !== ids.a && t.id !== ids.b), ws: copies.every(t => t.workspaceId === ws && t.createdBy === TrellisSpaces.get(ws).memberId),
        rel: b2 && b2.relations && b2.relations[0] && b2.relations[0].taskId === (a2 && a2.id), cmt: a2 && a2.comments && a2.comments[0] && a2.comments[0].text,
        trashed: !!Store.get("projects", ids.pid).deletedAt && !!Store.get("tasks", ids.a).deletedAt };
    }, [ids, ws]);
    ok(after.np && after.route && after.n === 2 && after.newIds && after.ws, "the space holds a copy with new ids, the space's workspace and the member as creator, and it is open");
    ok(after.rel && after.cmt === "Organic only", "relations inside the project point at the copies; comments came along");
    ok(after.trashed, "the personal project and its tasks are in Trash (restorable)");
    const refused = await A.ev(ws => { OrgWs.switchTo("default"); const p = createProject({ name: "Other" }); saveProject(p); const n = OrgWs.move("project", p.id, ws); const q = Store.get("projects", p.id); OrgWs.switchTo(ws); return { n, ws: q.workspaceId || null }; }, ws);
    ok(refused.n === 0 && !refused.ws, "a plain workspace move into the space is still refused");
    const notices = await A.ev(() => TrellisCollab.T.sent.length);
    ok(notices === 0, "copying text that names a member sends no mention notice");
    await spSync(A, ws); await syncP(A); await spSync(B, ws);
    ok(await B.ev(() => Object.values(Store.all("projects")).some(p => p.name === "Garden plan" && !p.deletedAt) && Object.values(Store.all("tasks")).some(t => t.title === "Dig beds")), "the other member gets the shared project by sync");
    const personal = await serverData(h, TOKEN_A); const space = await serverData(h, await tokenOf(A, ws));
    const live = o => Object.values((o && o.tasks) || {}).filter(t => !t.deletedAt).map(t => t.title);
    ok(!live(personal).includes("Buy seeds") && live(space).includes("Buy seeds"), "the personal server keeps only the trashed originals; the space server has the live copy: " + JSON.stringify([live(personal), live(space)]));
  });

  /* COLL-07 (security review v80): sharing refuses the Inbox project with a clear message; the copy leaves the Inbox mark,
     the publication settings and attachments' device name and Dropbox location behind; the personal publication of the
     moved project is unpublished and the notice says so. */
  await T("COLL-07", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A);
    const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), "Crew"); await spSync(A, ws); await collab(A);
    const ids = await A.ev(() => {
      OrgWs.switchTo("default");
      const ib = createProject({ name: "Inbox box" }); ib.inbox = true; saveProject(ib);
      const p = createProject({ name: "Roadmap" }); p.pubView = { votes: true, layout: "list" }; saveProject(p);
      const t = createTask({ title: "Plan launch", status: "next", projectId: p.id }); t.attachments = [{ id: "a1", name: "deck.key", size: 6e6, type: "application/octet-stream", local: "idb", device: "dev-1", deviceName: "Alice's MacBook", dbx: 1, blob: "f".repeat(64), addedAt: 1 }]; saveTask(t);
      return { ib: ib.id, p: p.id };
    });
    const pubId = await A.ev(pid => DocsPublish.publish("view:project:" + pid).then(it => it && it.id), ids.p);
    ok(!!pubId, "the personal project's view is published");
    await A.ev(id => ACT["sp-share"](null, null, { v: id }), ids.ib); await A.p.waitForTimeout(700);
    ok(await A.ev(() => !document.querySelector("[data-spc-share]") && /Inbox project can't be shared/.test(document.getElementById("toasts").textContent)), "the Inbox project is refused with a clear message");
    await A.ev(pid => { go("project-" + pid); ACT["sp-share"](null, null, { v: pid }); }, ids.p);
    await A.p.waitForSelector("[data-spc-share]", { timeout: 10000 }); await A.p.click('form[data-form="spc-share"] button.primary');
    await A.p.waitForFunction(ws => OrgWs.active() === ws && /^project-/.test(S.route), ws, { timeout: 10000 }); await A.p.waitForTimeout(800);
    const c = await A.ev(ws => { const np = Object.values(Store.all("projects")).find(p => p.name === "Roadmap" && p.workspaceId === ws); const t = Object.values(Store.all("tasks")).find(x => x.projectId === np.id); return { np: Object.assign({}, np), att: t.attachments[0], toast: document.getElementById("toasts").textContent }; }, ws);
    ok(!("inbox" in c.np) && !("pubView" in c.np), "the space's copy has no Inbox mark and no publication settings");
    ok(c.att && c.att.name === "deck.key" && !("deviceName" in c.att) && !("dbx" in c.att) && !("blob" in c.att), "attachments travel without the device name or the Dropbox location: " + JSON.stringify(c.att));
    const items = await fetch(h.base + "/v1/publish", { headers: { Authorization: "Bearer " + TOKEN_A } }).then(r => r.json());
    ok(!items.items.some(x => x.id === pubId), "the personal publication of the moved project is unpublished");
    ok(/Moved into Crew/.test(c.toast) && /public page was unpublished/.test(c.toast), "the notice says what happened: " + c.toast);
  });

  await T("COLL-02", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Ops");
    await collab(B); await collab(A);
    const aId = await A.ev(ws => TrellisSpaces.get(ws).memberId, ws), bId = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    const tid = await B.ev(ws => { OrgWs.switchTo(ws); const t = createTask({ title: "Renew the lease", status: "next" }); saveTask(t); openDrawer(t.id); return t.id; }, ws);
    await B.p.waitForSelector("#spc-asg", { timeout: 5000 });
    const opts = await B.p.$$eval("#spc-asg option", os => os.map(o => o.textContent));
    ok(opts.includes("Alice Archer") && opts.some(o => /Bob Baker \(you\)/i.test(o)), "the drawer offers the space's members: " + opts.join(", "));
    await B.p.selectOption("#spc-asg", aId);
    const t1 = await B.ev(id => { const t = Store.get("tasks", id); return { a: t.assignee, id: t.assigneeId }; }, tid);
    ok(t1.a === "Alice Archer" && t1.id === aId, "a picked member is kept by id, with the name");
    const free = await B.ev(id => { updateTask(id, { assignee: "Zed the plumber" }); const t = Store.get("tasks", id); const r1 = { a: t.assignee, id: t.assigneeId || null }; updateTask(id, { assignee: "alice archer" }); const u = Store.get("tasks", id); return [r1, { a: u.assignee, id: u.assigneeId }]; }, tid);
    ok(free[0].a === "Zed the plumber" && free[0].id === null, "other text stays a free-text person (no member id)");
    ok(free[1].id === aId, "a typed name that exactly one member has gets that member's id");
    const qa = await B.ev(() => { const p = parseQuick("Call the landlord +Alice Archer tomorrow"); const f = fieldsFromParsed(p, {}); const t = createTask(Object.assign(f, { status: "next" })); saveTask(t); return { title: t.title, a: t.assignee, id: t.assigneeId }; });
    ok(qa.a === "Alice Archer" && qa.id === aId && !/Alice/.test(qa.title), "quick add +Full Name assigns the member: " + JSON.stringify(qa));
    await B.ev(() => { closeDrawer(); go("next"); }); await B.p.waitForTimeout(300);
    const chip = await B.p.$eval(`.row[data-id="${tid}"] .spc-asg-chip`, el => el.getAttribute("aria-label")).catch(() => "");
    ok(/Assigned to Alice Archer/.test(chip), "the row shows the member's initials with the name: " + chip);
    await spSync(B, ws); await spSync(A, ws);
    await A.ev(() => { OrgWs.switchTo("default"); go("assigned"); }); await A.p.waitForTimeout(300);
    const body = await A.p.textContent("#viewBody");
    ok(body.includes("Renew the lease") && body.includes("Call the landlord"), "Alice's Assigned to me lists the space's tasks from her Personal workspace");
    const cnt = await A.ev(() => (NAV_EXTRA.find(x => x.route === "assigned") || {}).count());
    ok(Number(cnt) >= 2, "the sidebar counts them: " + cnt);
    await A.p.click(`#viewBody .row[data-id="${tid}"]`); await A.p.waitForTimeout(300);
    ok(await A.ev(ws => OrgWs.active() === ws && S.openId != null, ws), "opening one switches to the space");
    ok((await A.ev(() => TrellisSpaces.isMe(Object.values(Store.all("tasks")).find(t => t.title === "Renew the lease").assigneeId))) === true, "TrellisSpaces.isMe knows Alice's member id");
    ok(bId !== aId, "two members");
  });

  await T("COLL-03", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Data");
    const bId = await B.ev(ws => TrellisSpaces.get(ws).memberId, ws);
    await A.ev(ws => TrellisSpaces.refresh(ws), ws);
    const r = await A.ev(ws => {
      OrgWs.switchTo(ws);
      const p = createProject({ name: "Hiring" }); saveProject(p); const f = AFDB.addField(p, "Owner", "person");
      const t = createTask({ title: "Interview", status: "next", projectId: p.id }); saveTask(t);
      const t2 = createTask({ title: "Offer", status: "next", projectId: p.id }); saveTask(t2);
      AFDB.setV(Store.get("tasks", t.id), f, "Bob Baker"); AFDB.setV(Store.get("tasks", t2.id), f, "An Outsider");
      const v1 = (Store.get("tasks", t.id).cf || {})[f.id], v2 = (Store.get("tasks", t2.id).cf || {})[f.id];
      return { v1, v2, txt: AFDB.textOf(Store.get("tasks", t.id), f), html: PROP_TYPES.person.render(Store.get("tasks", t.id), f), list: document.createElement("div").innerHTML = "" };
    }, ws);
    ok(r.v1 === bId, "a member's name is stored as the member id: " + r.v1);
    ok(r.v2 === "An Outsider", "another name stays text");
    ok(r.txt === "Bob Baker" && /afd-member/.test(r.html) && r.html.includes("Bob Baker"), "the property shows the member by name");
  });

  await T("COLL-04", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B), C = await dev("Cora Chen", TOKEN_C);
    const ws = await team(A, [[B, "editor"], [C, "commenter"]], "Writers");
    for (const D of [A, B, C]) await collab(D);
    // "@" in a space page offers the members
    const pid = await A.ev(ws => { OrgWs.switchTo(ws); const p = AFP.create({ title: "Roadmap", body: "Plan" }); return p.id; }, ws);
    await A.ev(pid => go("page-" + pid), pid); await A.p.waitForSelector("#viewBody .afp-body .afp-seg [contenteditable=true]", { timeout: 10000 });
    await A.p.click("#viewBody .afp-body .afp-seg [contenteditable=true]"); await A.p.keyboard.press("End"); await A.p.keyboard.type(" @");
    await A.p.waitForSelector(".afe-m-date .afe-mi", { timeout: 5000 });
    const menu = await A.p.$$eval(".afe-m-date .afe-mi", els => els.map(e => e.textContent));
    ok(menu.some(t => t.includes("@Bob Baker")) && menu.some(t => t.includes("@Cora Chen")) && !menu.some(t => t.includes("Alice")), "@ in a space page offers the other members first: " + menu.slice(0, 4).join(" | "));
    await A.p.keyboard.press("Escape");
    // a mention in a task's notes → Bob's inbox
    const tid = await A.ev(ws => { const t = createTask({ title: "Draft the brief", status: "next" }); saveTask(t); return t.id; }, ws);
    await A.ev(id => { const t = Store.get("tasks", id); t.notes = "Could @Bob Baker review this?"; saveTask(t); }, tid);
    await A.p.waitForTimeout(400);
    await B.ev(ws => TrellisCollab.pullInbox(ws), ws); await C.ev(ws => TrellisCollab.pullInbox(ws), ws); await A.ev(ws => TrellisCollab.pullInbox(ws), ws);
    const bb = await waitInbox(B, e => e.tid === tid && e.k === "mention");
    const hit = bb.find(e => e.tid === tid);
    ok(hit && hit.by === "Alice Archer" && /review this/.test(hit.text), "Bob's Notifications inbox has Alice's mention with the text: " + JSON.stringify(hit));
    ok(!(await inbox(C)).some(e => e.tid === tid && e.k) && !(await inbox(A)).some(e => e.tid === tid && e.k), "nobody else got a notice (not Cora, not Alice herself)");
    await A.ev(id => { const t = Store.get("tasks", id); t.notes = "Could @Bob Baker review this? Thanks."; saveTask(t); }, tid);
    await A.p.waitForTimeout(400);
    ok((await A.ev(() => TrellisCollab.T.sent.length)) === 1, "an edit that adds no mention sends nothing");
    // a commenter's page comment mentioning Alice → Alice's inbox (through the comments endpoint)
    // the page's writes are batched (W9P): flush them before the sync, and sync Cora's device until the page is there
    // (under load the page had not reached her device yet: "Cannot read properties of undefined (reading 'comments')")
    await A.ev(() => W9P.flush()); await spSync(A, ws);
    for (let i = 0; i < 20 && !(await C.ev(pid => !!Store.get("pages", pid), pid)); i++) { await spSync(C, ws); if (i) await C.p.waitForTimeout(250); }
    await C.ev(([pid]) => { const p = Store.get("pages", pid); const c = (p.comments || []).concat([{ id: "cc1", text: "@Alice Archer I added notes", at: Date.now(), by: "x" }]); AFP.update(pid, { comments: c }); }, [pid]);
    await C.p.waitForTimeout(400);
    await A.ev(ws => TrellisCollab.pullInbox(ws), ws);
    const ab = await waitInbox(A, e => e.pid === pid && e.k === "mention");
    ok(ab.some(e => e.pid === pid && e.by === "Cora Chen"), "a commenter's comment mention reaches Alice");
    // opening the notice opens the item
    await spSync(B, ws); // (the live channel's "changed" would have done it)
    await B.ev(() => go("inbox-notifications")); await B.p.waitForSelector(".plw-n-main", { timeout: 5000 });
    await B.p.click(`.plw-n-main[data-v="${hit.id}"]`); await B.p.waitForTimeout(300);
    ok(await B.ev(id => S.openId === id, tid), "opening Bob's notice opens the task");
  });

  await T("COLL-05", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B), V = await dev("Vera Viewer", TOKEN_C, 400);
    const ws = await team(A, [[B, "editor"], [V, "viewer"]], "Studio");
    for (const D of [A, B, V]) await collab(D);
    await A.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws);
    await A.p.waitForSelector("#spc-text", { timeout: 5000 });
    await A.p.fill("#spc-text", "Morning @Bo"); await A.p.dispatchEvent("#spc-text", "input");
    await A.p.waitForSelector(".spc-msug-o", { timeout: 3000 }); await A.p.click(".spc-msug-o");
    await A.p.type("#spc-text", "the mockups are up");
    await A.p.click('form[data-form="spc-send"] button.primary');
    await A.p.waitForSelector(".spc-msg .spc-mention", { timeout: 5000 });
    ok((await A.p.textContent(".spc-msg .spc-text")).includes("@Bob Baker the mockups are up"), "the message shows with the mention");
    await B.ev(ws => TrellisCollab.loadChat(ws), ws);
    const cnt = await B.ev(() => (NAV_EXTRA.find(x => x.route === "space-chat") || {}).count());
    ok(String(cnt) === "1", "Bob's sidebar counts one unread message: " + cnt);
    // pull until the notice is there: on a slow runner Alice's mention notice can reach the server after a single pull
    let bb = []; for (let i = 0; i < 40 && !bb.some(e => e.rt === "space-chat" && e.k === "mention"); i++) { await B.ev(ws => TrellisCollab.pullInbox(ws), ws); bb = await waitInbox(B, e => e.rt === "space-chat" && e.k === "mention", 300); }
    ok(bb.some(e => e.rt === "space-chat" && e.k === "mention" && e.by === "Alice Archer"), "the chat mention is a notice in Bob's inbox");
    await B.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await B.p.waitForSelector(".spc-msg", { timeout: 5000 }); await B.p.waitForTimeout(200);
    ok(String(await B.ev(() => (NAV_EXTRA.find(x => x.route === "space-chat") || {}).count())) === "", "opening the chat marks it read");
    await B.p.click('[data-act="spc-react-pick"]'); await B.p.click('.spc-pick [data-v="👍"]'); await B.p.waitForSelector(".spc-react.on", { timeout: 5000 });
    await B.p.click('[data-act="spc-reply"]'); await B.p.fill("#spc-text", "On it"); await B.p.click('form[data-form="spc-send"] button.primary');
    await B.p.waitForFunction(() => document.querySelectorAll(".spc-msg").length === 2, null, { timeout: 5000 });
    ok((await B.p.textContent(".spc-msg:last-child .spc-quote")).includes("Reply to Alice Archer"), "a reply quotes the message it answers");
    await A.ev(ws => TrellisCollab.loadChat(ws), ws); await A.p.waitForTimeout(200);
    ok((await A.p.textContent(".spc-msg .spc-react")).includes("👍 1"), "Alice sees Bob's reaction");
    // the viewer reads, has no composer, and its token cannot post
    await V.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await V.p.waitForSelector(".spc-msg", { timeout: 5000 }); await V.p.waitForTimeout(300);
    ok((await V.p.$$(".spc-msg")).length === 2 && !(await V.p.$("#spc-text")) && !!(await V.p.$(".spc-ro")), "the viewer reads the chat, with no composer and the reason shown");
    const wide = await V.ev(() => document.documentElement.scrollWidth <= innerWidth + 1);
    ok(wide, "the chat fits a 400 px window");
    const r = await fetch(h.base + `/v1/spaces/${ws.slice(2)}/chat`, { method: "POST", headers: { Authorization: "Bearer " + (await tokenOf(V, ws)), "Content-Type": "application/json" }, body: JSON.stringify({ op: "msg", id: "msg-viewer1", text: "hi" }) });
    ok(r.status === 403, "the viewer's token cannot post");
    // edit and delete own; discuss an item
    await B.p.click('.spc-msg.mine [data-act="spc-edit"]'); await B.p.fill('form[data-form="spc-edit"] textarea', "On it now"); await B.p.click('form[data-form="spc-edit"] button.primary');
    await B.p.waitForFunction(() => /On it now/.test((document.querySelector(".spc-msg.mine .spc-text") || {}).textContent) && /edited/.test((document.querySelector(".spc-msg.mine") || {}).textContent), null, { timeout: 5000 });
    await B.p.click('.spc-msg.mine [data-act="spc-del"]'); await B.p.click('.spc-msg.mine [data-act="spc-del"]');
    await B.p.waitForFunction(() => /Message deleted/.test((document.querySelector(".spc-msg.mine") || {}).textContent), null, { timeout: 5000 });
    ok(true, "a member edits and deletes its own message");
    const tid = await B.ev(ws => { const t = createTask({ title: "Pick a palette", status: "next" }); saveTask(t); openDrawer(t.id); return t.id; }, ws);
    await B.p.waitForSelector(`[data-act="spc-discuss"]`); await B.p.$eval(`[data-act="spc-discuss"]`, el => el.click()); await B.p.waitForSelector("#spc-text"); await B.p.fill("#spc-text", "Thoughts?"); await B.p.click('form[data-form="spc-send"] button.primary');
    await B.p.waitForSelector(".spc-ref", { timeout: 5000 });
    await B.p.click(".spc-ref"); await B.p.waitForTimeout(200);
    ok(await B.ev(id => S.openId === id, tid), "a message about an item opens it");
    // per-space chat notifications on this device: every message, mentions only (default), nothing
    await B.ev(() => { closeDrawer(); go("space-chat"); }); await B.p.waitForSelector('select[data-act-change="spc-ntf"]');
    ok((await B.p.inputValue('select[data-act-change="spc-ntf"]')) === "mentions", "chat notifications default to mentions only");
    await B.p.selectOption('select[data-act-change="spc-ntf"]', "all"); await B.ev(() => { TrellisCollab.T.announced = 0; go("next"); });
    await A.ev(() => go("space-chat")); await A.p.waitForSelector("#spc-text"); await A.p.fill("#spc-text", "Status update"); await A.p.click('form[data-form="spc-send"] button.primary'); await A.p.waitForTimeout(300);
    // the message may not have reached the space yet on a loaded runner (a fixed 300 ms once fell short): load until announced
    await B.p.waitForFunction(ws => TrellisCollab.loadChat(ws).then(() => TrellisCollab.T.announced > 0, () => false), ws, { timeout: 10000, polling: 500 }).catch(() => {});
    ok((await B.ev(() => TrellisCollab.T.announced)) === 1, "with Every message, a new message from someone else is announced");
    await B.ev(() => go("space-chat")); await B.p.waitForSelector('select[data-act-change="spc-ntf"]'); await B.p.selectOption('select[data-act-change="spc-ntf"]', "none"); await B.ev(() => go("next"));
    await A.p.fill("#spc-text", "Ping @Bob Baker"); await A.p.click('form[data-form="spc-send"] button.primary'); await A.p.waitForTimeout(500);
    await B.ev(ws => TrellisCollab.pullInbox(ws), ws); await B.ev(ws => TrellisCollab.loadChat(ws), ws);
    ok(!(await inbox(B)).some(e => /Ping/.test(e.text || "")) && (await B.ev(() => TrellisCollab.T.announced)) === 1, "with Nothing, neither the message nor its mention notifies");
  });

  await T("COLL-06", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Sealed studio", true);
    for (const D of [A, B]) await collab(D);
    const sid = ws.slice(2);
    await A.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await A.p.waitForSelector("#spc-text", { timeout: 5000 });
    await A.p.fill("#spc-text", "Secret plan for @Bob Baker"); await A.p.click('form[data-form="spc-send"] button.primary');
    await A.p.waitForSelector(".spc-msg", { timeout: 10000 });
    const tid = await A.ev(() => { const t = createTask({ title: "Hidden task", status: "next" }); t.notes = "@Bob Baker sealed note"; saveTask(t); return t.id; });
    await A.p.waitForTimeout(600);
    const files = fs.readdirSync(h.dataDir).map(d => path.join(h.dataDir, d)).filter(d => fs.statSync(d).isDirectory() && fs.existsSync(path.join(d, "space.json")) && JSON.parse(fs.readFileSync(path.join(d, "space.json"), "utf8")).id === sid)[0];
    const chat = fs.readFileSync(path.join(files, "chat.json"), "utf8"), box = fs.readFileSync(path.join(files, "inbox.json"), "utf8");
    ok(!/Secret plan|Bob Baker/.test(chat) && /trellis-space-box/.test(chat), "the server's chat holds sealed boxes only");
    ok(!/sealed note|Hidden task|Bob Baker/.test(box) && !box.includes(tid) && /"sealed"/.test(box), "and its inbox holds no text, item id or excerpt");
    await B.ev(ws => TrellisCollab.loadChat(ws), ws);
    await B.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await B.p.waitForSelector(".spc-msg", { timeout: 10000 });
    ok((await B.p.textContent(".spc-msg .spc-text")).includes("Secret plan for @Bob Baker"), "Bob's device opens the sealed message");
    await B.ev(ws => TrellisCollab.pullInbox(ws), ws);
    const bb = await waitInbox(B, e => e.k === "mention" && /sealed note/.test(e.text || ""));
    ok(bb.some(e => /sealed note/.test(e.text || "") && e.by === "Alice Archer"), "and the sealed mention notice");
  });

  /* COLL-06b (security review v80): a sealed notice binds its recipient in the AAD (the server can't hand it to another
     member); a box opened again is a replay (per-sender counter freshness); boxes under the old AAD still open, flagged
     legacy, and the chat never applies them as edits. */
  await T("COLL-06b", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B), C = await dev("Carol Cole", TOKEN_C);
    const ws = await team(A, [[B, "editor"], [C, "editor"]], "Sealed lab", true);
    for (const D of [A, B, C]) await collab(D);
    const [aId, bId] = await Promise.all([A, B].map(D => D.ev(ws => TrellisSpaces.get(ws).memberId, ws)));
    const box = await A.ev(([ws, b]) => TrellisSpaces.e2eOf(ws).then(h => h.sealBox("note", { kind: "mention", where: "notes", excerpt: "for Bob only" }, b)), [ws, bId]);
    const entry = { n: 1, at: Date.now(), from: aId, sealed: box };
    const forB = await B.ev(([ws, e]) => { window.__seen = {}; return TrellisSpaces.e2eOf(ws).then(h => h.openBox(e, "note", window.__seen)); }, [ws, entry]);
    ok(forB && forB.p.excerpt === "for Bob only" && !forB.legacy, "the recipient opens the notice");
    ok(await C.ev(([ws, e]) => TrellisSpaces.e2eOf(ws).then(h => h.openBox(e, "note", {})), [ws, entry]) === null, "the same box handed to another member is refused (recipient in the AAD)");
    ok(await B.ev(([ws, e]) => TrellisSpaces.e2eOf(ws).then(h => h.openBox(Object.assign({}, e, { n: 9 }), "note", window.__seen)), [ws, entry]) === null, "delivered again (a replay under a new number) it is refused");
    const old = await A.ev(ws => TrellisSpaces.e2eOf(ws).then(h => h.sealBox("note", { kind: "mention", where: "notes", excerpt: "old style" }, null, { v1: true })), ws);
    const ob = await B.ev(([ws, e]) => TrellisSpaces.e2eOf(ws).then(h => h.openBox(e, "note", {})), [ws, { n: 2, from: aId, sealed: old }]);
    ok(ob && ob.legacy === true && ob.p.excerpt === "old style", "a box under the old AAD still opens, flagged legacy");
    // chat: a message, then an edit sealed under the old AAD is not applied
    await A.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await A.p.waitForSelector("#spc-text", { timeout: 20000 });
    await A.p.fill("#spc-text", "Original words"); await A.p.click('form[data-form="spc-send"] button.primary'); await A.p.waitForSelector(".spc-msg", { timeout: 30000 });
    await A.ev(ws => { const c = TrellisCollab.T.chat.get(ws); const id = c.order[c.order.length - 1]; return TrellisSpaces.e2eOf(ws).then(h => h.sealBox("chat", { op: "edit", id, text: "Rewritten by a replay" }, null, { v1: true })).then(sealed => TrellisSpaces.api(ws, "POST", TrellisSpaces.spacePath(ws, "/chat"), { sealed })); }, ws);
    await B.ev(ws => TrellisCollab.loadChat(ws), ws);
    ok(await B.ev(ws => { const c = TrellisCollab.T.chat.get(ws); return [...c.msgs.values()].some(m => m.text === "Original words") && ![...c.msgs.values()].some(m => /Rewritten/.test(m.text)); }, ws), "an old-AAD box is never applied as an edit");
  });

  /* COLL-06c (wave G, FULL-ANYTYPE 100 / 102): attachments in an end-to-end space's chat are sealed with the space key on the
     sender's device: the server stores an opaque "chat/<random>.bin" holding neither the name nor the content, the other
     member's device opens it, and a body changed on the server is refused (the signed message carries its hash). */
  await T("COLL-06c", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Sealed files", true);
    for (const D of [A, B]) await collab(D);
    const sid = ws.slice(2);
    await A.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await A.p.waitForSelector('form[data-form="spc-send"] input[type=file]', { state: "attached", timeout: 20000 });
    // the pick must have taken before the redraw is tested (CI WebKit: an input set as the chat finished drawing came back
    // empty right after the pick, before any redraw of ours); pick again once if it did not
    const pick = () => A.p.setInputFiles('form[data-form="spc-send"] input[type=file]', { name: "secret-plan.txt", mimeType: "text/plain", buffer: Buffer.from("TOP SECRET CONTENT 42") });
    const picked = () => until(A.p, () => { const i = document.querySelector('form[data-form="spc-send"] input[type=file]'); return !!i && i.files.length === 1; }, null, 5000);
    await pick(); if (!(await picked())) { await pick(); await picked(); }
    // a redraw of the chat after the file is picked (its messages loading, a new message: CI WebKit, where the load ended
    // just then) replaces the form; the picked file must survive it, or the message goes without it
    await A.ev(() => { const i = document.querySelector('form[data-form="spc-send"] input[type=file]'); window.__pk = i; window.__steps = ["picked " + (i ? i.files.length : -1)]; });
    await A.p.fill("#spc-text", "The plan is attached");
    await A.ev(() => { const i = document.querySelector('form[data-form="spc-send"] input[type=file]'); window.__steps.push("typed " + (i ? i.files.length : -1) + (i === window.__pk ? " same" : " new") + " old " + (window.__pk ? window.__pk.files.length + (window.__pk.isConnected ? " in" : " out") : "-")); });
    // with the files setter turned off (a browser may refuse it), the composer must keep the picked input itself
    await A.ev(() => { const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files"); window.__filesDesc = d; Object.defineProperty(HTMLInputElement.prototype, "files", { configurable: true, get: d.get, set() { /* ignored */ } }); });
    await A.ev(() => { const i = document.querySelector('form[data-form="spc-send"] input[type=file]'); window.__pre = i ? i.files.length : -1; renderBody(); window.__same = document.querySelector('form[data-form="spc-send"] input[type=file]') === i; });
    await A.ev(() => Object.defineProperty(HTMLInputElement.prototype, "files", window.__filesDesc));
    const kept = await until(A.p, () => { const i = document.querySelector('form[data-form="spc-send"] input[type=file]'); return !!i && i.files.length === 1 && i.files[0].name === "secret-plan.txt"; });
    if (!kept) console.log("  COLL-06c diag (file): " + await A.ev(() => { const fs = document.querySelectorAll('form[data-form="spc-send"] input[type=file]'); const i = fs[0]; let dt = "?"; try { const d = new DataTransfer(); d.items.add(new File(["x"], "x.txt")); dt = "ok " + d.files.length; const p = document.createElement("input"); p.type = "file"; document.body.appendChild(p); p.files = d.files; dt += " set " + p.files.length; p.remove(); dt += " detached " + p.files.length; } catch (e) { dt += " " + String(e && e.name); } return JSON.stringify({ inputs: fs.length, files: i ? i.files.length : -1, route: location.hash, ws: typeof OrgWs === "object" ? OrgWs.active() : null, tabs: typeof TrellisTabs === "object" ? TrellisTabs.state() : null, saveBar: !!document.getElementById("w10u-savebar"), dt, pre: window.__pre, same: window.__same, steps: window.__steps }); }).catch(x => String(x)));
    ok(kept, "a file picked in the composer survives a redraw of the chat");
    ok(await A.ev(() => { const t = document.getElementById("spc-text"); return !!t && t.value === "The plan is attached" && document.activeElement === t; }), "so does the text being typed, with the focus"); await A.p.click('form[data-form="spc-send"] button.primary');
    await A.p.waitForSelector(".spc-msg .spc-file", { timeout: 20000 }).catch(async e => { // (intermittent under load: say what the page saw)
      console.log("  COLL-06c diag: " + await A.ev(() => JSON.stringify({ trust: typeof TrellisTrust === "object" ? { t: TrellisTrust.test, alerts: [...TrellisTrust.alerts] } : null, msgs: document.querySelectorAll(".spc-msg").length, status: (document.querySelector("#viewBody [role=status], .toast") || {}).textContent || "" })).catch(x => String(x))); throw e; });
    const dir = fs.readdirSync(h.dataDir).map(d => path.join(h.dataDir, d)).filter(d => fs.statSync(d).isDirectory() && fs.existsSync(path.join(d, "space.json")) && JSON.parse(fs.readFileSync(path.join(d, "space.json"), "utf8")).id === sid)[0];
    const chat = fs.readFileSync(path.join(dir, "chat.json"), "utf8");
    const files = fs.readdirSync(path.join(dir, "attachments", "chat"));
    ok(files.length === 1 && /^[0-9a-f]{32}\.bin$/.test(files[0]), "the server stores one opaque file: " + files.join(","));
    const body = fs.readFileSync(path.join(dir, "attachments", "chat", files[0]));
    ok(body.slice(0, 4).toString() === "TRF1" && !body.includes(Buffer.from("TOP SECRET")), "its body is sealed");
    ok(!/secret-plan|TOP SECRET|plan is attached/.test(chat) && chat.includes("chat/" + files[0]), "the chat log names only the opaque path");
    await B.ev(ws => TrellisCollab.loadChat(ws), ws);
    const p = "chat/" + files[0];
    const got = await B.ev(([ws, p]) => TrellisCollab.fileBlob(ws, p).then(b => b.text().then(t => ({ t, type: b.type }))), [ws, p]);
    ok(got.t === "TOP SECRET CONTENT 42" && got.type === "text/plain", "Bob's device opens it: " + JSON.stringify(got));
    await B.ev(ws => { OrgWs.switchTo(ws); go("space-chat"); }, ws); await B.p.waitForSelector(".spc-msg .spc-file", { timeout: 10000 });
    ok(/secret-plan\.txt/.test(await B.p.textContent(".spc-msg .spc-file")), "and sees the chip with the real name");
    const bad = Buffer.from(body); bad[bad.length - 1] ^= 1; fs.writeFileSync(path.join(dir, "attachments", "chat", files[0]), bad);
    const err = await B.ev(([ws, p]) => TrellisCollab.fileBlob(ws, p).then(() => "opened", e => String(e && (e.code || e.message))), [ws, p]);
    ok(err === "file_tampered", "a body changed on the server is refused: " + err);
  });

  /* COLL-08 (round-11 FULL-APPFLOWY N2): a page-mention notice carries the page's title, so it reads right before the page has
     synced to the member's device (the server keeps it only for members who may see the item: server/test/space-restricted). */
  await T("COLL-08", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Notes team");
    for (const D of [A, B]) await collab(D);
    const pid = await A.ev(ws => { OrgWs.switchTo(ws); const p = AFP.create({ title: "Meeting", body: "Agenda" }); W9P.flush(); return p.id; }, ws);
    await A.p.waitForTimeout(300);
    await A.ev(pid => { AFP.update(pid, { body: "Agenda for @Bob Baker" }); W9P.flush(); }, pid);
    await A.p.waitForTimeout(500);
    await B.ev(() => { TrellisSpaces.sync = () => Promise.resolve(null); }); // Bob's device does not sync the space before he reads the notice
    await B.ev(ws => TrellisCollab.pullInbox(ws), ws);
    const bb = await waitInbox(B, e => e.pid === pid && e.k === "mention");
    const hit = bb.find(e => e.pid === pid);
    ok(hit && hit.ttl === "Meeting" && await B.ev(pid => !Store.get("pages", pid), pid), "the notice has the title while the page is not on Bob's device yet: " + JSON.stringify(hit));
    await B.ev(() => go("inbox-notifications")); await B.p.waitForSelector(".plw-n-main", { timeout: 5000 });
    const line = await B.p.textContent(`.plw-n-main[data-v="${hit.id}"]`);
    ok(/Meeting/.test(line) && !/deleted item/i.test(line), "Notifications show the page title: " + line);
  });

  /* COLL-09: the library tie. Bob's device keeps no w5dServer (as the desktop and mobile apps, whose credential is in
     TrellisPlatform secrets): W6D.syncServer() gives it. The poll (tick) never posts /link; a 401 is kept for that
     credential, a 500 and a network failure back off; once the backoff is over the next trigger ties it (200). */
  await T("COLL-09", async ({ h, ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A), B = await dev("Bob Baker", TOKEN_B);
    const ws = await team(A, [[B, "editor"]], "Tied team");
    await collab(B);
    const sid = ws.slice(2); const posts = []; let answer = 401;
    // The stub below plays the server's 401 and 500. A real server signs those (docs/SECURITY-MODEL.md 5h stops a network
    // attacker, not the server), so Bob's device meets this server unpinned here: no key document, pin forgotten (an unsigned
    // stand-in answer to a pinned device is an interception and stops syncing with that server).
    await B.p.route("**/.well-known/trellis-server-key", r => r.fulfill({ status: 404, contentType: "application/json", body: "{\"error\":\"not found\"}" }));
    await B.ev(() => localStorage.removeItem("trellis-server-pins"));
    await B.p.route(new RegExp("/v1/spaces/" + sid + "/link$"), r => { posts.push(r.request().headers().authorization || ""); if (answer === "net") return r.abort(); if (answer) return r.fulfill({ status: answer, contentType: "application/json", body: "{}" }); return r.continue(); });
    await B.ev(([ws, base, tok]) => {
      TrellisStorage.meta.set("w5dServer", {}); TrellisStorage.meta.set("ws:" + ws + ":collab", {}); if (TrellisCollab.T.link) TrellisCollab.T.link.clear();
      W6D.syncServer = async () => ({ base, token: tok }); TrellisCollab.test.linkMs = 1500;
    }, [ws, h.base, TOKEN_B]);
    const linkAll = () => B.ev(() => { TrellisCollab.linkAll && TrellisCollab.linkAll(); });
    const ticks = async k => { for (let i = 0; i < k; i++) { await B.ev(() => TrellisCollab.T.tick && TrellisCollab.T.tick()); await B.p.waitForTimeout(60); } };
    const lib = () => B.ev(ws => (TrellisStorage.meta.get("ws:" + ws + ":collab", {}) || {}).lib || null, ws);
    await linkAll(); await B.p.waitForTimeout(300);
    ok(posts.length === 1 && posts[0] === "Bearer " + TOKEN_B, "linkLibrary posts with W6D.syncServer()'s credential although w5dServer is empty: " + JSON.stringify(posts));
    await ticks(3); await linkAll(); await B.ev(() => syncNow("selfhosted-web").catch(() => null)); await B.p.waitForTimeout(300);
    ok(posts.length === 1 && !(await lib()), "after a 401 neither the poll nor a later trigger posts again with that credential: " + posts.length);
    answer = 500; await B.ev(tok => { W6D.syncServer = async () => ({ base: location.origin, token: tok + "-new" }); }, TOKEN_B);
    await linkAll(); await B.p.waitForTimeout(150);
    ok(posts.length === 2, "a new credential is tried: " + posts.length);
    await ticks(3); await linkAll(); await B.p.waitForTimeout(100);
    ok(posts.length === 2, "a 500 backs off: no post from the poll or a trigger within the backoff: " + posts.length);
    answer = "net"; await B.p.waitForTimeout(1700); await linkAll(); await B.p.waitForTimeout(150);
    ok(posts.length === 3, "after the backoff the next trigger retries: " + posts.length);
    await linkAll(); await ticks(2);
    ok(posts.length === 3 && (await B.ev(ws => TrellisCollab.T.link.get(ws).n, ws)) === 2, "a network failure backs off longer (failure 2)");
    answer = 0; await B.ev(tok => { W6D.syncServer = async () => ({ base: location.origin, token: tok }); }, TOKEN_B);
    await B.p.waitForTimeout(3200); await linkAll(); await B.p.waitForTimeout(400);
    ok(posts.length === 4 && (await lib()) === "tied", "then the server's 200 ties it: " + posts.length + " " + (await lib()));
    await linkAll(); await ticks(2);
    ok(posts.length === 4, "a tied membership is not posted again");
  });

  await T("COLL-10", async ({ ok, dev }) => {
    const A = await dev("Alice Archer", TOKEN_A);
    const make = async (ws, mode) => { await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await A.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
      await A.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode); await A.p.click('form[data-form="spu-invite"] button.primary'); await A.p.waitForSelector("#spu-link", { timeout: 10000 });
      return { link: await A.p.inputValue("#spu-link"), mail: await A.p.locator('#modalWrap [data-act="spu-mail"]').count() }; };
    const plain = await team(A, [], "Field & team");
    const i1 = await make(plain, "approve");
    ok(i1.mail === 1, "an invite that waits for approval has Send by e-mail");
    await A.ev(() => { window.__mail = []; document.addEventListener("click", e => { const a = e.target; if (a && a.tagName === "A" && /^mailto:/.test(a.getAttribute("href") || "")) { window.__mail.push(a.getAttribute("href")); e.preventDefault(); } }, true); });
    await A.p.click('#modalWrap [data-act="spu-mail"]'); await A.p.waitForFunction(() => window.__mail.length === 1, null, { timeout: 10000 });
    const m = await A.ev(() => { const u = new URL(window.__mail[0]); return { to: u.pathname, subject: u.searchParams.get("subject"), body: u.searchParams.get("body") }; });
    ok(m.to === "" && m.subject === "Invitation to Field & team on Trellis" && m.body.endsWith("\n\n" + i1.link) && /#join=/.test(i1.link), "the mail program opens with the space's name and the link: " + JSON.stringify(m));
    await A.ev(() => closeModal());
    const sealed = await team(A, [], "Sealed team", true);
    const i2 = await make(sealed, "link");
    ok(i2.mail === 0 && i2.link.split(".").length > i1.link.split(".").length, "a link that carries the space's key is not offered by e-mail");
    const i3 = await make(sealed, "approve");
    ok(i3.mail === 1, "the same space's approval link is");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
