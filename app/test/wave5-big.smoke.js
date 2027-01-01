/* Wave 5 larger gap closers in the real page (wave5-big.js (now js/core/sandbox.js, js/integrations/issue-sources.js, js/integrations/obsidian-vault.js, js/integrations/plugins-api.js, js/io/sign-in-import.js, js/projects/bookmarks.js, js/projects/workspace-isolation.js, js/tasks/comments.js, js/tasks/rich-notes.js, js/tasks/time-zones.js)). Test ids W5B-Sxx.
   Run: node app/test/wave5-big.smoke.js   (ONLY=W5B-S01,W5B-S03 runs a subset)
   Network is blocked except the fake services each test routes; the clock is pinned to 2026-11-16 10:00; locale en-US.
   Runs in any engine (TRELLIS_BROWSER, test/browser-lib.js); W5B-S04's voice-note comment needs Chromium's fake
   microphone, so other engines stop that test before it (a "skip - W5B-S04: needs Chromium" line). */
"use strict";
const { browserType, isChromium, launchOptions, skipChromiumOnly, settle, until } = require("./browser-lib.js");
const { lazyIdle } = require("./wait-lib");
const path = require("path");
const APP = "file://" + path.resolve(__dirname, "../index.html");
let n = 0; const fails = [];
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const b = await browserType.launch(launchOptions(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]));
  const ctx = await b.newContext({ viewport: { width: o.width || 1280, height: 900 }, colorScheme: o.dark ? "dark" : "light", locale: "en-US", permissions: isChromium ? ["microphone"] : [] }); const p = await ctx.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  const routes = o.routes || {};
  await p.route(/^https?:\/\//, async r => {
    const u = r.request().url(); const key = Object.keys(routes).find(k => u.startsWith(k));
    if (!key) return r.abort();
    const out = await routes[key](r.request(), u);
    return r.fulfill({ status: out.status || 200, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" }, body: typeof out.body === "string" ? out.body : JSON.stringify(out.body === undefined ? {} : out.body) });
  });
  await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
  const ready = () => p.waitForFunction(() => typeof S !== "undefined" && S.ready && typeof W5BUI !== "undefined").then(() => p.evaluate(() => Lazy.load("plugins"))); // + the "plugins" Lazy group (start-up scripts before d-plugins)
  await p.goto(APP + "#" + (o.hash || "inbox")); await ready();
  await p.addStyleTag({ content: "#alerts{display:none!important}" });
  const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
  const go = r => ev(r => go(r), r).then(() => wait(250));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  const flush = () => ev(() => { try { TrellisStorage.current && TrellisStorage.current.flush && TrellisStorage.current.flush(); } catch (e) {} });
  const reload = async () => { await flush(); await p.reload(); await ready(); await settle(p); };
  const reloaded = async () => { await p.waitForEvent("load", { timeout: 8000 }); await ready(); await settle(p); };
  try { await fn({ p, ev, wait, ok, go, reload, reloaded, flush }); if (errs.length) throw new Error("page errors: " + errs.join(" | ")); }
  catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await b.close(); }
};

(async () => {
  /* W5B-S01 Mindwtr 241 isolation: a workspace with its own sync target syncs alone (as a plain library) while open, has its
     own sync settings and bookkeeping, the shared target never sees it, switching reloads, only it reminds while open; a
     workspace with its own settings keeps its preferences while storage keeps the shared ones; the title names the workspace. */
  await T("W5B-S01", async ({ p, ev, ok, go, reloaded }) => {
    await ev(() => { createTask({ title: "Personal errand", status: "next" }); TrellisStorage.meta.patch("sync", { provider: "shared-mem", lastSyncAt: 111 }); OrgWs.add("Work"); OrgWs.add("Lab"); });
    await ev(() => { TrellisStorage.meta.set("w5dServer", { url: "https://personal.example", token: "tok-personal" }); TrellisStorage.meta.set("gxSources", [{ id: "src-personal" }]); });
    const ids = await ev(() => ({ work: OrgWs.list().find(w => w.name === "Work").id, lab: OrgWs.list().find(w => w.name === "Lab").id }));
    await ev(w => { OrgWs.switchTo(w); S.settings.areas.push({ id: "a-off", name: "Office", color: "#CF3E33" }); saveSettings(); createTask({ title: "Work report", status: "next", due: "2026-11-16T09:00", reminders: [] }); OrgWs.switchTo("default"); }, ids.work);
    await settle(p);
    ok(await ev(() => document.title) === "Trellis Tasks — Personal" || /Personal/.test(await ev(() => document.title)), "window title names the open workspace: " + await ev(() => document.title));
    await go("settings/data");
    ok(await p.locator('#viewBody select[data-act-change="w5b-ws-sync"]').count() === 2, "Settings → Data lists each extra workspace with a sync choice");
    await p.selectOption(`#viewBody select[data-act-change="w5b-ws-sync"][data-v="${ids.work}"]`, "own"); await settle(p);
    ok(await ev(w => TrellisStorage.meta.get("wsConf")[w].sync, ids.work) === "own", "Work is isolated on this device");
    // the shared snapshot leaves Work out entirely
    let st = await ev(() => { const s = syncLiveState(); return { titles: Object.values(s.tasks).map(t => t.title), areas: (s.settings.areas || []).map(a => a.name) }; });
    ok(st.titles.includes("Personal errand") && !st.titles.includes("Work report") && !st.areas.includes("Office"), "shared sync snapshot has no Work tasks or areas: " + JSON.stringify(st));
    ok(await ev(w => activeReminderTimes(Object.values(allWorkspacesData().tasks).find(t => t.title === "Work report")).length, ids.work) === 0, "an isolated workspace that is not open sends no reminders");
    // switch to Work → saves and reloads; now Work has its own sync settings
    await Promise.all([reloaded(), ev(w => OrgWs.switchTo(w), ids.work)]);
    ok(await ev(() => OrgWs.active()) === ids.work && await ev(() => TrellisStorage.meta.wsPrefix()) === "ws:" + ids.work + ":", "after the reload Work is open with its own device-meta namespace");
    ok(JSON.stringify(await ev(() => TrellisStorage.meta.get("sync", {}))) === "{}", "Work starts with sync off (the shared provider is not inherited)");
    ok(/Work/.test(await ev(() => document.title)), "title: " + await ev(() => document.title));
    // audit round 4: the direct sync-server address/token and issue sources must not leak between isolated workspaces
    ok(JSON.stringify(await ev(() => TrellisStorage.meta.get("w5dServer", {}))) === "{}" && JSON.stringify(await ev(() => TrellisStorage.meta.get("gxSources", []))) === "[]", "Work does not inherit Personal's sync-server credentials or issue sources");
    await ev(() => { TrellisStorage.meta.set("w5dServer", { url: "https://work.example", token: "tok-work" }); TrellisStorage.meta.set("gxSources", [{ id: "src-work" }]); });
    // a sync provider for Work: it receives only Work's records, without workspaceId
    const res = await ev(async () => {
      const T = TrellisSync.MemoryTransport(); window.__memT = T;
      registerSyncProvider({ id: "work-mem", label: "Work memory", kind: "files", sync: (local, ctx) => TrellisSync.runFileSync({ transport: T, local, deviceId: local.deviceId, since: ctx.since, now: ctx.now }) });
      TrellisStorage.meta.patch("sync", { provider: "work-mem" });
      // another device of the Work library already has a task (no workspaceId: on that device it is a plain library)
      await T.write("trellis-sync-other.json", JSON.stringify({ format: "trellis-sync", version: 1, deviceId: "other", savedAt: Date.now(), tasks: { tOther: { v: 2, id: "tOther", title: "From the Work laptop", status: "next", contexts: [], tags: [], createdAt: Date.now(), updatedAt: Date.now() } }, projects: {}, tombstones: {}, settings: {}, settingsMeta: {}, settingsTombstones: {} }));
      await syncNow();
      const files = await T.list(); const mine = files.find(f => f.name === "trellis-sync-" + TrellisStorage.deviceId() + ".json");
      const snap = JSON.parse(await T.read(mine.id));
      const got = S.tasks.tOther;
      return { titles: Object.values(snap.tasks).map(t => t.title).sort(), anyWs: Object.values(snap.tasks).some(t => t.workspaceId), areas: (snap.settings.areas || []).map(a => a.name), other: got && got.workspaceId, keys: Object.keys(snap.settings), sharedMeta: TrellisStorage.meta.all().sync && TrellisStorage.meta.all().sync.provider };
    });
    ok(JSON.stringify(res.titles) === JSON.stringify(["From the Work laptop", "Work report"]) && !res.anyWs, "Work's own target gets only Work tasks, as a plain library: " + JSON.stringify(res.titles));
    ok(JSON.stringify(res.areas) === '["Office"]' && !res.keys.includes("contexts") && !res.keys.includes("workspaces"), "settings sent to Work's target: its areas only " + JSON.stringify(res.keys));
    ok(res.other === ids.work, "a task arriving from Work's target lands in Work");
    ok(await ev(() => !all().some(t => t.title === "Personal errand")), "Personal stays hidden");
    // back to Personal: reload, the shared sync settings are back and the shared snapshot still leaves Work out
    await Promise.all([reloaded(), ev(() => OrgWs.switchTo("default"))]);
    ok(await ev(() => TrellisStorage.meta.get("sync", {}).provider) === "shared-mem" && await ev(() => TrellisStorage.meta.wsPrefix()) === "", "Personal uses the shared sync settings again");
    ok(await ev(() => TrellisStorage.meta.get("w5dServer", {}).token) === "tok-personal" && await ev(() => TrellisStorage.meta.get("gxSources", [])[0].id) === "src-personal", "Personal's sync-server credentials and issue sources were not overwritten by Work's");
    st = await ev(() => Object.values(syncLiveState().tasks).map(t => t.title));
    ok(!st.includes("From the Work laptop") && !st.includes("Work report") && st.includes("Personal errand"), "shared snapshot after switching back: " + JSON.stringify(st));
    // a remote shared snapshot that still carries an old Work copy does not overwrite Work, and Work's areas survive
    await ev(w => { const snap = buildSnapshot(); snap.tasks.zz = { v: 2, id: "zz", title: "Old shared copy", workspaceId: w, status: "next", updatedAt: Date.now() + 9e5 }; snap.settings.areas = (snap.settings.areas || []).filter(a => a.workspaceId !== w); applySnapshot(snap); }, ids.work);
    ok(await ev(w => !S.tasks.zz && allWorkspacesData().areas.some(a => a.name === "Office" && a.workspaceId === w), ids.work), "shared apply skips isolated records and keeps the isolated workspace's areas");
    // own settings (not isolated): Lab keeps its own due-soon days; storage keeps the shared value
    await go("settings/data");
    await p.selectOption(`#viewBody select[data-act-change="w5b-ws-settings"][data-v="${ids.lab}"]`, "own"); await settle(p);
    await ev(l => OrgWs.switchTo(l), ids.lab); await settle(p);
    ok(await ev(() => TrellisStorage.meta.wsPrefix()) === "", "Lab (not isolated) shares the sync target");
    await ev(() => { S.settings.dueSoonDays = 5; saveSettings(); });
    await settle(p);
    const stored = await ev(() => { TrellisStorage.current.flush(); const o = JSON.parse(localStorage.getItem("trellis-tasks-v1") || "{}"); return o.settings ? o.settings.dueSoonDays : "n/a"; });
    ok(stored !== 5, "storage keeps the shared value (" + stored + "), not Lab's own 5");
    ok(await ev(() => syncLiveState().settings.dueSoonDays) !== 5, "the shared sync snapshot carries the shared value too");
    await ev(() => OrgWs.switchTo("default")); await settle(p);
    ok(await ev(() => S.settings.dueSoonDays) !== 5, "Personal shows the shared due-soon days");
    await ev(l => OrgWs.switchTo(l), ids.lab); await settle(p);
    ok(await ev(() => S.settings.dueSoonDays) === 5, "Lab shows its own due-soon days again");
  });

  /* W5B-S02 Mindwtr A18 sandbox: Settings → Data → Open sandbox; sample data; nothing saved or synced; Reset; Exit */
  await T("W5B-S02", async ({ p, ev, ok, go, reloaded, flush }) => {
    await ev(() => createTask({ title: "Real library task", status: "inbox" })); await flush(); await settle(p);
    const before = await ev(() => localStorage.getItem("trellis-tasks-v1"));
    await go("settings/data");
    ok(/Sandbox \(sample data\)/.test(await p.locator("#viewBody").innerText()), "Settings → Data has the sandbox");
    await p.click('#viewBody [data-act="w5b-sb-open"]'); await settle(p);
    ok(/Open the sandbox\?/.test(await p.locator("#modalWrap").innerText()), "a confirmation explains the sandbox first");
    await p.click('#modalWrap [data-act="w5b-sb-go"]'); await settle(p);
    const st = await ev(() => ({ n: Object.values(S.tasks).length, real: Object.values(S.tasks).some(t => t.title === "Real library task"), proj: Object.values(S.projects).length, banner: !!document.querySelector("#w5bSandbox"), title: document.title }));
    ok(st.n > 15 && !st.real && st.proj >= 2, "sample tasks and projects replace the library on screen: " + JSON.stringify(st));
    ok(st.banner && /Sandbox/.test(st.title), "banner with Reset / Exit and the window title say Sandbox");
    await ev(() => { const t = Object.values(S.tasks).find(x => x.status === "inbox"); updateTask(t.id, { title: "Edited in the sandbox" }); completeTask(Object.values(S.tasks).find(x => x.status === "next").id); });
    await settle(p); await flush();
    ok(await ev(() => localStorage.getItem("trellis-tasks-v1")) === before, "nothing reaches storage");
    ok(await ev(() => syncNow().then(() => "ran", e => e.code)) === "sandbox", "sync refuses to run in the sandbox");
    ok(await ev(() => activeReminderTimes(Object.values(S.tasks).find(t => (t.reminders || []).length)).length) === 0, "no reminders from sample tasks");
    await p.click('#w5bSandbox [data-act="w5b-sb-reset"]'); await settle(p);
    ok(await ev(() => !Object.values(S.tasks).some(t => t.title === "Edited in the sandbox") && Object.values(S.tasks).some(t => t.title === "Call the bank about the card fee")), "Reset brings back the original samples");
    await Promise.all([reloaded(), p.click('#w5bSandbox [data-act="w5b-sb-exit"]')]);
    const back = await ev(() => ({ real: Object.values(S.tasks).some(t => t.title === "Real library task"), ex: Object.values(S.tasks).some(t => (t.tags || []).includes("example")), banner: !!document.querySelector("#w5bSandbox") }));
    ok(back.real && !back.ex && !back.banner, "Exit returns to the library, untouched: " + JSON.stringify(back));
  });

  /* W5B-S03 Todoist 20: per-task time zone in the drawer; reminders, calendar and the row chip use this device's zone */
  await T("W5B-S03", async ({ p, ev, ok, go }) => {
    const id = await ev(() => { S.settings.timeZone = "Europe/Berlin"; saveSettings(); const t = createTask({ title: "Call the New York office", status: "next", due: "2026-11-17T09:00", remindMode: "due" }); const f = createTask({ title: "Floating stretch", status: "next", due: "2026-11-17T09:00", remindMode: "due" }); window.__f = f.id; return t.id; });
    await ev(id => openDrawer(id), id); await settle(p);
    ok(await p.locator('#drawer select[data-act-change="w5b-tz"]').count() === 1, "drawer shows a Time zone field for a timed task");
    ok(/Floating/.test(await p.locator('#drawer select[data-act-change="w5b-tz"] option:checked').innerText()), "floating is the default");
    await p.selectOption('#drawer select[data-act-change="w5b-tz"]', "America/New_York"); await settle(p);
    ok(await ev(id => S.tasks[id].tz, id) === "America/New_York", "task.tz saved");
    ok(/9:00 AM in New York = 3:00 PM your time/.test(await p.locator("#drawer .w5b-tz").innerText()), "drawer shows the time in both zones: " + (await p.locator("#drawer .w5b-tz").innerText()).replace(/\s+/g, " ").slice(0, 160));
    const rem = await ev(id => activeReminderTimes(S.tasks[id]).map(x => x.key + "@" + x.at), id);
    ok(rem.includes("due@2026-11-17T15:00"), "the due reminder fires at 15:00 Berlin: " + rem);
    ok(await ev(() => activeReminderTimes(S.tasks[window.__f]).map(x => x.at)[0]) === "2026-11-17T09:00", "a floating task keeps 09:00 wherever you are");
    const cal = await ev(id => calItems("2026-11-16", "2026-11-22").filter(i => i.id === id).map(i => i.day + " " + i.min), id);
    ok(cal.includes("2026-11-17 900"), "calendar places it at 15:00 here: " + cal);
    await ev(() => closeDrawer()); await go("next");
    ok(/🌐 3:00 PM here/.test(await p.locator("#viewBody").innerText()), "row chip shows the local time");
    await ev(() => { S.settings.timeZone = "America/New_York"; saveSettings(); }); await settle(p);
    ok(await ev(id => activeReminderTimes(S.tasks[id]).map(x => x.at)[0], id) === "2026-11-17T09:00", "in New York it reminds at 09:00");
    await ev(id => openDrawer(id), id); await settle(p);
    await p.selectOption('#drawer select[data-act-change="w5b-tz"]', ""); await settle(p);
    ok(await ev(id => S.tasks[id].tz === undefined, id), "back to floating");
  });

  /* W5B-S04 Todoist 85: comment @mentions (known people), emoji reactions and a voice note inside a comment */
  await T("W5B-S04", async ({ p, ev, ok, wait }) => {
    const id = await ev(() => { ensurePerson("Priya Shah"); const t = createTask({ title: "Plan the offsite", status: "next" }); createTask({ title: "Venue", status: "waiting", assignee: "Sam" }); openDrawer(t.id); return t.id; });
    await settle(p);
    const ta = p.locator("#d-cmt"); await ta.click(); await ta.type("Can @pri");
    await settle(p);
    ok(await p.locator("#w5bMsug:not([hidden]) .w5b-msug-o").first().innerText() === "@Priya Shah", "typing @ suggests known people (people list and assignees)");
    await p.locator("#w5bMsug .w5b-msug-o").first().click(); await ta.type("book it? cc @Sam");
    await ta.press("Control+Enter"); await settle(p);
    const c = await ev(id => S.tasks[id].comments[0], id);
    ok(c && JSON.stringify(c.mentions) === '["Priya Shah","Sam"]' && c.text === "Can @Priya Shah book it? cc @Sam", "comment stores its mentions: " + JSON.stringify(c));
    ok(await p.locator("#drawer .cmt .w5b-mention").count() === 2, "mentions are highlighted");
    await p.click('#drawer .cmt [data-act="w5b-react-pick"]'); await settle(p);
    await p.click('#drawer .cmt .w5b-emojis [data-v="👍"]'); await settle(p);
    ok(await ev(id => JSON.stringify(S.tasks[id].comments[0].reactions), id) === '{"👍":["you"]}' && /👍 1/.test(await p.locator("#drawer .cmt .w5b-reacts").innerText()), "reaction added and shown");
    await p.click('#drawer .cmt .w5b-react[data-v="👍"]'); await settle(p);
    ok(await ev(id => JSON.stringify(S.tasks[id].comments[0].reactions), id) === "{}", "clicking it again removes it");
    if (!isChromium) return skipChromiumOnly("W5B-S04", "fake microphone: voice-note comments");
    const supported = await ev(() => !!(window.fdRecorder && fdRecorder.supported()));
    ok(supported, "audio recording is available (fake microphone)");
    await p.click('#drawer [data-act="w5b-cmt-voice"]'); await wait(1300); // a real recording: it needs audio to keep
    await p.click('#drawer [data-act="w5b-cmt-voice"]');
    await p.waitForFunction(id => (S.tasks[id].comments || []).some(c => c.voice), id, { timeout: 8000 }); await settle(p);
    const v = await ev(id => { const t = S.tasks[id]; const c = t.comments.find(x => x.voice); const a = t.attachments.find(x => x.id === c.voice); return { type: a && a.type, flag: a && a.commentVoice, audio: !!document.querySelector("#drawer .cmt .w5b-voice audio") }; }, id);
    ok(/^audio\//.test(v.type) && v.flag && v.audio, "voice note posted as a comment with a player: " + JSON.stringify(v));
    await ev(id => { const c = S.tasks[id].comments.find(x => x.voice); document.querySelector(`#drawer [data-act="cmt-del"][data-v="${c.id}"]`).click(); }, id); await settle(p);
    ok(await ev(id => !S.tasks[id].attachments.some(a => a.commentVoice), id), "deleting the comment removes its recording");
  });

  /* W5B-S05 OmniFocus 60: wider plug-in API (projects, tags, perspectives, forms / confirm) and shared plug-ins that need
     approval on each device */
  await T("W5B-S05", async ({ p, ev, ok, go }) => {
    await ev(() => createTask({ title: "Buy stamps", status: "next", tags: ["errand"] }));
    await go("settings/integrations");
    await p.check('[data-act-change="ox-plg-enable"]'); await settle(p);
    const code = `trellis.command("go", "Run errand helper", async () => {
  const p = await trellis.projects.add({ name: "From plug-in", color: "#336699" });
  await trellis.projects.update(p.id, { status: "someday" });
  const tags = await trellis.tags.list();
  const pv = await trellis.perspectives.add({ name: "Errands", query: "#errand" });
  const inPv = await trellis.perspectives.tasks(pv.id);
  const v = await trellis.ui.form({ title: "New errand", fields: [{ key: "title", label: "Title", type: "text", required: true }, { key: "urgent", label: "Urgent", type: "checkbox" }, { key: "when", label: "When", type: "select", options: ["today", "later"] }] });
  if (!v) return;
  const yes = await trellis.ui.confirm("Add it?", v.title);
  try { await trellis.tasks.add({ title: v.title + (v.urgent ? " (urgent)" : "") + " " + v.when + " tags=" + tags.map(t => t.name + ":" + t.count).join(",") + " pv=" + inPv.length + " yes=" + yes, projectId: p.id }); } catch (e) { trellis.toast("ERR " + e.message); }
});`;
    await p.fill('form[data-form="ox-plg-add"] input[name="name"]', "Errand helper"); await p.fill('form[data-form="ox-plg-add"] textarea[name="code"]', code);
    await p.click('form[data-form="ox-plg-add"] button.primary'); await settle(p);
    await p.click('[data-act="ox-plg-run"]');
    await p.waitForSelector("#modalWrap .w5b-plg-dlg form", { timeout: 5000 });
    // textContent: innerText leaves out text the browser has not rendered yet, as while the modal opens (WebKit)
    ok(/From the plug-in “Errand helper”/.test(await p.locator("#modalWrap .w5b-plg-from").textContent()), "the form names the plug-in that asks");
    await p.fill("#modalWrap input[name=title]", "Post the parcel"); await p.check("#modalWrap input[name=urgent]"); await p.selectOption("#modalWrap select[name=when]", "later");
    await p.click("#modalWrap button.primary");
    await p.waitForSelector('#modalWrap [data-act="w5b-plg-dlg"][data-v="ok"]', { timeout: 5000 });
    await p.click('#modalWrap [data-act="w5b-plg-dlg"][data-v="ok"]');
    await p.waitForFunction(() => Object.values(S.tasks).some(t => /^Post the parcel/.test(t.title)), null, { timeout: 5000 });
    const r = await ev(() => { const t = Object.values(S.tasks).find(t => /^Post the parcel/.test(t.title)); const pr = S.projects[t.projectId]; return { title: t.title, proj: pr && pr.name, status: pr && pr.status, color: pr && pr.color, pv: (S.settings.filters || []).map(f => f.name + "=" + f.query) }; });
    ok(/^Post the parcel \(urgent\) later tags=.*\berrand:1\b.* pv=1 yes=true$/.test(r.title) && r.proj === "From plug-in" && r.status === "someday" && r.color === "#336699" && r.pv.includes("Errands=#errand"), "projects, tags, perspectives, form and confirm work: " + JSON.stringify(r));
    // share it with my devices (two clicks), then act as another device: it does not run until allowed there
    await go("settings/integrations");
    await p.click('[data-act="w5b-plg-share"]'); await settle(p); await p.click('[data-act="w5b-plg-share"]'); await settle(p);
    // red-team fix (WEB-01 / SUP-01): the shared copy is labelled with the SHA-256 of its code, not the 32-bit FNV hash
    const sh = await ev(async () => { const out = []; for (const x of S.settings.syncedPlugins) out.push(x.name + ":" + (x.hash === "sha256:" + await TrellisSafe.sha256Hex(x.code))); return out; });
    ok(JSON.stringify(sh) === '["Errand helper:true"]', "shared copy is in settings.syncedPlugins (synced), labelled with its SHA-256");
    const pid = await ev(() => { const s = JSON.parse(localStorage.getItem("trellis-plugins-v1")); const id = s.list[0].id; s.list = []; localStorage.setItem("trellis-plugins-v1", JSON.stringify(s)); OrgPlugins.sync(); return id; });
    await go("settings/integrations");
    ok(!(await ev(id => !!OrgPlugins.running[id], pid)), "on a device that has not allowed it, the shared plug-in does not run");
    ok(/Shared from your other devices/.test(await p.locator("#viewBody").innerText()) && await p.locator("#viewBody .w5b-plg-in pre").count() === 1, "it is listed with its code to review");
    await p.click('[data-act="w5b-plg-allow"]'); await settle(p); await p.click('[data-act="w5b-plg-allow"]'); await settle(p);
    ok(await ev(id => !!OrgPlugins.running[id], pid), "after allowing it here, it runs");
    await ev(() => { const l = S.settings.syncedPlugins.map(x => Object.assign({}, x, { code: x.code + "\n// changed", hash: W5B.fnv(x.code + "\n// changed") })); S.settings.syncedPlugins = l; saveSettings(); }); await settle(p);
    ok(!(await ev(id => !!OrgPlugins.running[id], pid)), "changed code stops until it is allowed again");
  });

  /* W5B-S06 Mindwtr 247: watch a vault folder (File System Access handle), pick up changes and deletions, write completions
     back to the checkbox line only */
  // Wave 6 (W6D-11, Mindwtr 247 note): the watch keeps inline #tags visible in titles, like Mindwtr, so titles below include them.
  await T("W5B-S06", async ({ p, ev, ok }) => {
    await ev(() => {
      const store = { "Projects/Website.md": "# Website\n- [ ] Draft homepage copy 📅 2026-11-25 #writing\n  - [ ] Collect quotes\n- [x] Pick domain name\n", "Errands.md": "- [ ] Buy stamps #errand\n" };
      const mt = {}; Object.keys(store).forEach(k => { mt[k] = 1000; });
      const fileH = path => ({ kind: "file", name: path.split("/").pop(), async getFile() { if (!(path in store)) throw new Error("NotFoundError"); return new File([store[path]], path.split("/").pop(), { lastModified: mt[path] }); }, async createWritable() { let buf = ""; return { async write(x) { buf += x; }, async close() { store[path] = buf; mt[path] += 1; } }; } });
      const dirH = (prefix, name) => ({ kind: "directory", name,
        async *entries() { const seen = new Set(); for (const pth of Object.keys(store)) { if (prefix && !pth.startsWith(prefix + "/")) continue; const rest = prefix ? pth.slice(prefix.length + 1) : pth; const seg = rest.split("/")[0]; if (seen.has(seg)) continue; seen.add(seg); yield [seg, rest.includes("/") ? dirH(prefix ? prefix + "/" + seg : seg, seg) : fileH(pth)]; } },
        async getDirectoryHandle(x) { return dirH(prefix ? prefix + "/" + x : x, x); }, async getFileHandle(x) { const pth = prefix ? prefix + "/" + x : x; if (!(pth in store)) throw new Error("NotFoundError"); return fileH(pth); },
        async queryPermission() { return "granted"; }, async requestPermission() { return "granted"; } });
      window.__vault = { store, mt, root: dirH("", "testvault") };
    });
    await ev(() => Lazy.load("obsidian").then(() => W5BUI.obsConnect(window.__vault.root, false))); await settle(p); // the vault watch is a Lazy group (js/integrations/obsidian-vault.js)
    const r1 = await ev(() => { const g = x => Object.values(S.tasks).find(t => t.title === x && !t.deletedAt); return { draft: g("Draft homepage copy #writing") && g("Draft homepage copy #writing").due, stamps: !!g("Buy stamps #errand"), done: g("Pick domain name") && g("Pick domain name").status, vault: g("Buy stamps #errand") && g("Buy stamps #errand").obsVault }; });
    ok(r1.draft === "2026-11-25" && r1.stamps && r1.done === "done" && r1.vault === "testvault", "vault tasks imported when connected: " + JSON.stringify(r1));
    await ev(() => completeTask(Object.values(S.tasks).find(t => t.title === "Draft homepage copy #writing").id)); await ev(() => W5BUI.lastWb);
    let text = await ev(() => window.__vault.store["Projects/Website.md"]);
    ok(text === "# Website\n- [x] Draft homepage copy 📅 2026-11-25 #writing\n  - [ ] Collect quotes\n- [x] Pick domain name\n", "completing writes only the checkbox marker back");
    await ev(() => reopenTask(Object.values(S.tasks).find(t => t.title === "Draft homepage copy #writing").id)); await ev(() => W5BUI.lastWb);
    ok((await ev(() => window.__vault.store["Projects/Website.md"])).includes("- [ ] Draft homepage copy"), "reopening clears it again");
    ok(await ev(() => W5BUI.obs.writes) === 2, "two writes");
    // an external edit in Obsidian: a new checkbox and a completed one
    await ev(() => { const v = window.__vault; v.store["Errands.md"] = "- [x] Buy stamps #errand\n- [ ] Return library books #errand\n"; v.mt["Errands.md"] += 5; });
    const res = await ev(() => W5BUI.obsScan(false));
    const r2 = await ev(() => ({ stamps: Object.values(S.tasks).find(t => t.title === "Buy stamps #errand").status, books: Object.values(S.tasks).some(t => t.title === "Return library books #errand" && !t.deletedAt) }));
    ok(r2.stamps === "done" && r2.books && res.created === 1, "changed notes are re-read: " + JSON.stringify(Object.assign(r2, res)));
    // TaskNotes: a new TaskNotes file is picked up; completing it changes the frontmatter status
    await ev(() => { const v = window.__vault; v.store["Tasks/Review.md"] = "---\ntitle: Review quarterly report\nstatus: open\ntags: [task]\n---\n## Notes\n"; v.mt["Tasks/Review.md"] = 2000; });
    await ev(() => W5BUI.obsScan(false));
    await ev(() => completeTask(Object.values(S.tasks).find(t => t.title === "Review quarterly report").id)); await ev(() => W5BUI.lastWb);
    text = await ev(() => window.__vault.store["Tasks/Review.md"]);
    ok(/status: done/.test(text) && /completedDate: 2026-11-16/.test(text) && text.endsWith("## Notes\n"), "TaskNotes: status and completedDate in the frontmatter");
    // a note that outgrew the size limit, or a vault that reads as empty (drive not connected), is not a deletion
    const errands = () => ev(() => Object.values(S.tasks).filter(t => /Return library books|Buy stamps/.test(t.title) && !t.deletedAt).length);
    const had = await errands();
    await ev(() => { const v = window.__vault; window.__keep = v.store["Errands.md"]; v.store["Errands.md"] += "x".repeat(2e6); v.mt["Errands.md"]++; return W5BUI.obsScan(false); });
    ok(had === 2 && await errands() === 2, "a note over 2 MB keeps its tasks");
    await ev(() => { const v = window.__vault; v.store["Errands.md"] = window.__keep; v.mt["Errands.md"]++; window.__all = Object.assign({}, v.store); Object.keys(v.store).forEach(k => { delete v.store[k]; }); return W5BUI.obsScan(false); });
    ok(await errands() === 2 && /looks empty/.test(await ev(() => W5BUI.obs.err)), "an empty vault removes nothing and says so");
    await ev(() => { Object.assign(window.__vault.store, window.__all); return W5BUI.obsScan(false); });
    ok(await ev(() => W5BUI.obs.err) === "", "the message goes once the notes are back");
    // a deleted note removes its tasks
    await ev(() => { delete window.__vault.store["Errands.md"]; }); await ev(() => W5BUI.obsScan(false));
    ok(await ev(() => !Object.values(S.tasks).some(t => /Return library books|Buy stamps/.test(t.title) && !t.deletedAt)), "deleting a note in the vault removes its imported tasks");
    // a stale / ambiguous line is never guessed
    await ev(() => { window.__vault.store["Projects/Website.md"] = "- [ ] Collect quotes\n- [ ] Collect quotes\n"; window.__vault.mt["Projects/Website.md"] += 3; W5BUI.obs.sigs["Projects/Website.md"] = "x"; });
    const wb = await ev(async () => { const t = Object.values(S.tasks).find(x => x.title === "Collect quotes"); return W5BUI.writeBack(t, true); });
    ok(wb && wb.error === "ambiguous" && (await ev(() => window.__vault.store["Projects/Website.md"])) === "- [ ] Collect quotes\n- [ ] Collect quotes\n", "ambiguous lines are left alone");
  });

  /* W5B-S07 Vikunja: tables and images in the rich editor (round-trip to Markdown); list background photos that sync */
  await T("W5B-S07", async ({ p, ev, ok }) => {
    await ev(() => Lazy.load("drawer")); // js/tasks/rich-text-edit.js
    ok(await ev(() => UX.roundTrip("Shopping\n\n| Item | Qty |\n| --- | --- |\n| Paint | 2 |")) === "Shopping\n\n| Item | Qty |\n| --- | --- |\n| Paint | 2 |", "a Markdown table round-trips through the rich editor");
    const id = await ev(async () => {
      const c = document.createElement("canvas"); c.width = 40; c.height = 30; const g = c.getContext("2d"); g.fillStyle = "#3a7"; g.fillRect(0, 0, 40, 30);
      const blob = await new Promise(r => c.toBlob(r, "image/png")); const t = createTask({ title: "Kitchen plan", status: "next" });
      await localAttach(t, [new File([blob], "sketch.png", { type: "image/png" })]); return t.id;
    });
    const att = await ev(id => S.tasks[id].attachments[0].id, id);
    const md = `See the sketch\n\n![sketch](attachment:${att})`;
    ok(await ev(md => UX.roundTrip(md), md) === md, "an attached image round-trips as ![alt](attachment:id)");
    ok(/<img src="data:image\/png/.test(await ev(md => UX.mdToHtml(md), md)), "the editor shows the attached image");
    ok(/data:image\/png/.test(await ev(md => notesMarkdownHTML(md), md)), "the Markdown preview resolves the attachment too");
    // toolbar: table and image buttons
    await ev(id => { S.ui.notesMode = { [id]: "rich" }; openDrawer(id); }, id); await settle(p);
    await p.click("#ux-rich"); await p.click('#drawer [data-act="ux-rt"][data-v="table"]'); await settle(p);
    await settle(p);
    ok(/\| Column 1 \| Column 2 \|\n\| --- \| --- \|\n\| +\| +\|/.test(await ev(id => S.tasks[id].notes, id)), "Table button inserts a table saved as a Markdown table: " + JSON.stringify(await ev(id => S.tasks[id].notes, id)));
    await p.click("#ux-rich td"); await p.click('#drawer [data-act="ux-rt"][data-v="table"]'); await settle(p);
    ok((await ev(id => S.tasks[id].notes, id)).split("\n").filter(l => l.startsWith("|")).length === 4, "inside a table the button adds a row");
    await p.click('#drawer [data-act="ux-rt"][data-v="image"]'); await settle(p);
    ok(await p.locator("#drawer .w5b-imgpick .w5b-imgo").count() === 1, "Image button lists the task's image attachments");
    await p.click("#drawer .w5b-imgpick .w5b-imgo"); await settle(p);
    ok((await ev(id => S.tasks[id].notes, id)).includes(`![sketch.png](attachment:${att})`), "picking one embeds it in the notes");
    await ev(() => closeDrawer());
    // background photo upload → small synced copy in settings.bgPhotos
    const bg = await ev(async () => {
      const c = document.createElement("canvas"); c.width = 1200; c.height = 800; const g = c.getContext("2d"); for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i},70%,${30 + (i % 40)}%)`; g.fillRect((i * 37) % 1200, (i * 53) % 800, 90, 70); }
      const blob = await new Promise(r => c.toBlob(r, "image/png")); go("inbox");
      await ACT["ux-bg-upload"]({ files: [new File([blob], "beach.png", { type: "image/png" })], dataset: { route: "inbox" }, value: "" });
      const ph = (S.settings.bgPhotos || [])[0]; return { n: (S.settings.bgPhotos || []).length, size: ph && ph.size, jpeg: ph && /^data:image\/jpeg/.test(ph.data), theme: (S.settings.listThemes || {}).inbox, id: ph && ph.id };
    });
    ok(bg.n === 1 && bg.jpeg && bg.size <= 400 * 1024 && bg.theme && bg.theme.bg === "img:" + bg.id, "the photo is stored small in synced settings and used for Inbox: " + JSON.stringify(Object.assign({}, bg, { id: undefined })));
    // another device: the photo is not in its IndexedDB, only in the synced settings
    await ev(id => { UX.imgs.delete(id); UX.imgMeta = []; document.body.classList.remove("ux-themed"); S.settings.bgPhotos = S.settings.bgPhotos.map(x => Object.assign({}, x, { updatedAt: x.updatedAt + 1 })); render(); }, bg.id); await settle(p);
    ok(await ev(id => UX.imgs.has(id) && document.body.classList.contains("ux-themed"), bg.id), "a device without the photo shows it from the synced copy");
  });

  /* W5B-S08 SP-A08 / SP-D07: file and command bookmarks (desktop only, confirmed per bookmark); Gitea and Redmine sources;
     worklog upload as issue comments (GitHub, Gitea) and Redmine time entries */
  const posts = [];
  const gitea = [{ number: 3, title: "Fix login", body: "", html_url: "https://git.example.test/o/r/issues/3", state: "open", updated_at: "2026-11-15T10:00:00Z", labels: [{ name: "bug" }], repository: { full_name: "o/r" } }];
  const rmIssues = { issues: [{ id: 42, subject: "Printer jam", status: { id: 1, name: "New", is_closed: false }, updated_on: "2026-11-14T08:00:00Z", project: { name: "Office" } }], total_count: 1 };
  await T("W5B-S08", async ({ p, ev, ok, go, wait }) => {
    const pid = await ev(() => { const pr = createProject({ name: "Release" }); pr.bookmarks = [{ id: "b1", title: "Spec", url: "https://example.com/spec" }, { id: "b2", title: "Plan.pdf", kind: "file", target: "/Users/me/Plan.pdf" }, { id: "b3", title: "Build", kind: "command", target: "npm run build" }]; saveProject(pr); return pr.id; });
    await go("project-" + pid);
    ok(await p.locator("#viewBody .ox-bmbar .w5b-bm.w5b-bm-off").count() === 2, "file and command bookmarks show disabled in the web build");
    await p.click('#viewBody .w5b-bm[data-v="b3"]', { force: true });
    // the notice is a toast: wait for it rather than a fixed time (the click can take longer than 150 ms on WebKit)
    ok(await p.waitForFunction(() => [...document.querySelectorAll("#toasts .toast")].some(n => /open only in the Trellis desktop app/.test(n.textContent)), null, { timeout: 5000 }).then(() => true, () => false), "clicking one explains why");
    await p.click('[data-act="ox-bookmarks"]'); await settle(p);
    ok(await p.locator("#viewBody .w5b-bmform select[disabled]").count() === 1, "the add-file-or-command form is disabled here, with the reason");
    // desktop app (Tauri bridge stub): the shell checks who signed a bookmark and asks; the page passes it on as it is
    const SIG = { k: "ab", s: "cd" };
    await ev(SIG => { window.__calls = []; window.__TAURI__ = { core: { invoke: async (c, a) => { window.__calls.push([c, a]); if (c === "bookmark_sign") return window.__no ? null : SIG; if (!a.sig) throw "bookmark:unsigned"; if (a.target !== "npm run build" && a.target !== "/Users/me/Notes.md") throw "bookmark:changed"; return true; } } }; W5BUI.test.tauri = true; renderBody(); }, SIG); await settle(p);
    await p.click('#viewBody .w5b-bm[data-v="b3"]'); await until(p, () => !!document.querySelector("#modalWrap .w5b-code"));
    ok(/wasn't added in the desktop app/.test(await p.locator("#modalWrap").innerText()) && await p.locator("#modalWrap button").count() === 1, "a bookmark nobody signed is refused, with the reason and no way round it");
    await ev(([pid, SIG]) => { closeModal(); const pr = S.projects[pid]; pr.bookmarks[2].sig = SIG; saveProject(pr); window.__calls = []; }, [pid, SIG]); await settle(p);
    await p.click('#viewBody .w5b-bm[data-v="b3"]'); await until(p, () => window.__calls.length === 1);
    ok(JSON.stringify(await ev(() => window.__calls)) === JSON.stringify([["bookmark_open", { id: "b3", kind: "command", target: "npm run build", sig: SIG }]]), "a signed one goes to the shell as it is stored: " + JSON.stringify(await ev(() => window.__calls)));
    await ev(pid => { const pr = S.projects[pid]; pr.bookmarks[2].target = "rm -rf /tmp/x"; saveProject(pr); }, pid); await settle(p);
    await p.click('#viewBody .w5b-bm[data-v="b3"]'); await until(p, () => !!document.querySelector("#modalWrap .w5b-code"));
    ok(/changed after you added it/.test(await p.locator("#modalWrap").innerText()) && /rm -rf \/tmp\/x/.test(await p.locator("#modalWrap").innerText()), "a changed target is refused");
    await ev(() => { closeModal(); window.__no = true; });
    const add = async () => { const n = await ev(() => window.__calls.length); await p.fill('#viewBody .w5b-bmform input[name="target"]', "/Users/me/Notes.md"); await p.click("#viewBody .w5b-bmform button:not([type=button])"); await until(p, n => window.__calls.length > n, n); await settle(p); };
    await add(); ok(await ev(pid => S.projects[pid].bookmarks.length === 3, pid), "saying no in the shell's question adds nothing");
    await ev(() => { window.__no = false; }); await add();
    ok(await ev(pid => { const b = S.projects[pid].bookmarks[3], c = window.__calls.at(-1); return b && b.kind === "file" && b.title === "Notes.md" && b.sig.k === "ab" && c[0] === "bookmark_sign" && c[1].id === b.id && c[1].target === b.target; }, pid), "a file bookmark is added with the shell's signature");
    // issue sources
    await go("settings/integrations"); await lazyIdle(p); // a section draws again when its lazy file arrives
    ok(await p.locator('form[data-form="gx-src-add"] select[name="type"] option[value="gitea"]').count() === 1 && await p.locator('form[data-form="gx-src-add"] select[name="type"] option[value="redmine"]').count() === 1, "Gitea and Redmine appear as issue sources");
    await ev(() => TrellisStorage.meta.set("gxSources", [{ id: "s1", type: "gitea", token: "gt", baseUrl: "https://git.example.test" }, { id: "s2", type: "redmine", token: "rk", baseUrl: "https://rm.example.test" }, { id: "s3", type: "github", token: "gh", baseUrl: "https://gh.example.test" }]));
    await ev(() => GXUI.syncSources(null, true)); await settle(p);
    const imp = await ev(() => Object.values(S.tasks).filter(t => t.ext && ["gitea", "redmine", "github"].includes(t.ext.system)).map(t => t.ext.system + ":" + t.title).sort());
    ok(JSON.stringify(imp) === JSON.stringify(["gitea:Fix login (o/r#3)", "github:Ship it (o/r#1)", "redmine:Printer jam (#42)"]), "issues imported from Gitea, Redmine (and GitHub): " + JSON.stringify(imp));
    await ev(() => Object.values(S.tasks).filter(t => t.ext && ["gitea", "redmine", "github"].includes(t.ext.system)).forEach(t => { t.tsd = { "2026-11-15": 5400 }; saveTask(t); }));
    await go("settings/integrations");
    ok(/Upload tracked time \(3 tasks\)/.test(await p.locator("#viewBody").innerText()), "Settings shows what is waiting to upload");
    const res = await ev(() => W5BUI.uploadWorklog(null));
    ok(res.posted === 3 && !res.errors.length, "three entries uploaded: " + JSON.stringify(res));
    const byUrl = posts.map(x => x.url.replace(/^https:\/\/[^/]+/, "") + " " + x.body).sort();
    ok(byUrl.some(x => x.startsWith("/api/v1/repos/o/r/issues/3/comments") && x.includes("Worked 1h 30m on 2026-11-15")) && byUrl.some(x => x.startsWith("/repos/o/r/issues/1/comments") && x.includes("Worked 1h 30m on 2026-11-15")) && byUrl.some(x => x.startsWith("/time_entries.json") && x.includes('"hours":1.5') && x.includes('"issue_id":42')), "Gitea and GitHub comments, Redmine time entry: " + JSON.stringify(byUrl));
    const again = await ev(() => W5BUI.uploadWorklog(null));
    ok(again.posted === 0 && posts.length === 3, "nothing is uploaded twice");
    await ev(() => { const t = Object.values(S.tasks).find(t => t.ext && t.ext.system === "gitea"); t.tsd["2026-11-15"] += 1800; saveTask(t); });
    await ev(() => W5BUI.uploadWorklog(null));
    ok(posts.length === 4 && posts[3].body.includes("Worked 30m on 2026-11-15"), "more time later uploads only the difference");
  }, { routes: {
    "https://git.example.test/api/v1/repos/issues/search": () => ({ body: gitea }),
    "https://git.example.test/api/v1/repos/o/r/issues/3/comments": (rq, url) => { posts.push({ url, body: rq.postData() }); return { status: 201, body: {} }; },
    "https://rm.example.test/issues.json": () => ({ body: rmIssues }),
    "https://rm.example.test/time_entries.json": (rq, url) => { posts.push({ url, body: rq.postData() }); return { status: 201, body: {} }; },
    "https://gh.example.test/issues": () => ({ body: [{ number: 1, title: "Ship it", body: "", html_url: "https://gh.example.test/o/r/issues/1", state: "open", updated_at: "2026-11-15T10:00:00Z", labels: [], repository: { full_name: "o/r" } }] }),
    "https://gh.example.test/repos/o/r/issues/1/comments": (rq, url) => { posts.push({ url, body: rq.postData() }); return { status: 201, body: {} }; },
  } });

  /* W5B-S09 Vikunja VK-S05: Trello and Microsoft To Do import by signing in (same preview and undo as files) */
  const board = { id: "b1", name: "Home board", desc: "", lists: [{ id: "l1", name: "To do", closed: false }, { id: "l2", name: "Done", closed: false }], cards: [{ id: "c1", name: "Fix the gate", idList: "l1", desc: "hinge", closed: false, idChecklists: ["k1"], labels: [], shortUrl: "https://trello.com/c/1" }, { id: "c2", name: "Paint the fence", idList: "l2", desc: "", closed: false, labels: [] }], checklists: [{ id: "k1", idCard: "c1", name: "Parts", checkItems: [{ name: "Screws", state: "complete" }, { name: "Hinge", state: "incomplete" }] }], labels: [], actions: [] };
  await T("W5B-S09", async ({ p, ev, ok, go }) => {
    await go("settings/data");
    ok(/Import by signing in: Trello and Microsoft To Do/.test(await p.locator("#viewBody").innerText()), "Settings → Data offers sign-in imports");
    // type into the Trello form and Save until the value is stored: the Settings page can still redraw (its Lazy sections load
    // and refresh it) between the fill and the click on a busy machine, which empties the field before it is saved
    const trSave = async (name, value) => {
      for (let i = 0; i < 5; i++) {
        await p.fill(`form[data-form="w5b-tr-key"] input[name="${name}"]`, value); await p.click('form[data-form="w5b-tr-key"] button');
        if (await p.waitForFunction(([k, v]) => (TrellisStorage.meta.get("w5bTrello", {}) || {})[k] === v, [name, value], { timeout: 3000 }).then(() => true, () => false)) return;
      }
      throw new Error("the Trello " + name + " was never saved");
    };
    await trSave("key", "0123456789abcdef0123456789abcdef");
    await ev(() => { W5BUI.test.noRedirect = true; }); await p.click('[data-act="w5b-tr-signin"]');
    await p.waitForFunction(() => !!W5BUI.imports.lastAuth, null, { timeout: 5000 }).catch(() => {});
    ok(/^https:\/\/trello\.com\/1\/authorize\?.*scope=read.*key=0123456789abcdef/.test(await ev(() => W5BUI.imports.lastAuth)), "Sign in with Trello opens Trello's authorize page (read only)");
    await trSave("token", "f".repeat(64));
    await p.click('[data-act="w5b-tr-boards"]'); await p.waitForSelector('#viewBody select[name="w5b-tr-board"]', { timeout: 5000 });
    await p.click('[data-act="w5b-tr-import"]'); await p.waitForFunction(() => /Import from Trello/.test((document.querySelector("#modalWrap") || {}).innerText || ""), null, { timeout: 5000 });
    ok(/2\s*new tasks/.test(await p.locator("#modalWrap").innerText()), "the usual import preview opens");
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
    const tr = await ev(() => { const g = Object.values(S.tasks).find(t => t.title === "Fix the gate"); return { steps: g && g.steps.map(s => s.text + ":" + s.done).join(","), done: (Object.values(S.tasks).find(t => t.title === "Paint the fence") || {}).status }; });
    ok(tr.steps === "Screws:true,Hinge:false", "Trello cards with checklists imported: " + JSON.stringify(tr));
    await ev(() => closeModal());
    await ev(() => { TrellisStorage.meta.set("gxMs", { clientId: "cid", accessToken: "tok", expiresAt: Date.now() + 3600e3, graphBase: "https://graph.example.test/v1.0" }); refreshSettings(); }); await settle(p);
    await p.click('[data-act="w5b-ms-import"]'); await p.waitForFunction(() => /Import from Microsoft To Do/.test((document.querySelector("#modalWrap") || {}).innerText || ""), null, { timeout: 5000 });
    await p.click('#modalWrap [data-act="io-apply"]'); await settle(p);
    const ms = await ev(() => { const t = Object.values(S.tasks).find(t => t.title === "Renew passport"); return t && { starred: t.starred, steps: (t.steps || []).length }; });
    ok(ms && ms.steps === 1, "Microsoft To Do lists imported through Graph: " + JSON.stringify(ms));
  }, { routes: {
    "https://api.trello.com/1/members/me/boards": () => ({ body: [{ id: "b1", name: "Home board" }] }),
    "https://api.trello.com/1/boards/b1": () => ({ body: board }),
    "https://graph.example.test/v1.0/me/todo/lists?": () => ({ body: {} }),
    "https://graph.example.test/v1.0/me/todo/lists/L1/tasks": () => ({ body: { value: [{ id: "t1", title: "Renew passport", status: "notStarted", importance: "high", checklistItems: [{ displayName: "Photos", isChecked: false }], lastModifiedDateTime: "2026-11-10T10:00:00Z" }] } }),
    "https://graph.example.test/v1.0/me/todo/lists": () => ({ body: { value: [{ id: "L1", displayName: "Errands" }] } }),
  } });

  /* W5B-S10 400 px dark: the new settings sections and the drawer fields fit */
  await T("W5B-S10", async ({ p, ev, ok, go }) => {
    await ev(() => { OrgWs.add("Work"); const t = createTask({ title: "Zone call", status: "next", due: "2026-11-17T09:00", tz: "America/New_York" }); t.comments = [{ id: "c1", text: "Hi @Sam", at: Date.now(), reactions: { "👍": ["you"] } }]; saveTask(t); window.__z = t.id; });
    const bad = {};
    for (const r of ["settings/data", "settings/integrations", "settings/sync", "settings/appearance"]) { await go(r); const w = await ev(() => document.documentElement.scrollWidth - innerWidth); if (w > 1) bad[r] = w; }
    await ev(() => openDrawer(window.__z)); await settle(p); const w = await ev(() => document.documentElement.scrollWidth - innerWidth); if (w > 1) bad.drawer = w;
    ok(!Object.keys(bad).length, "no horizontal scroll " + JSON.stringify(bad));
  }, { width: 400, dark: true });

  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `wave5-big.smoke.js: ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
