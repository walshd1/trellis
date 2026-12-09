/* Taskwarrior: the last three partial rows (docs/benchmarks/FULL-TASKWARRIOR.md "Remaining partial rows"). Ids TW4S-xx.
   TW4S-01 row 19: plug-ins keep their own attributes (task.uda) — written into their namespace, read back, refused when
           invalid (prototype keys, non-JSON, sizes), kept by the JSON backup export / import; lib/uda.js loads on first use.
   TW4S-02 row 194: user shortcuts — a slot bound to a script (quick-add changes) and a key action; Alt+n by default unless
           taken (conflict check); acts on the selected task; plug-in commands and palette commands as targets; settings UI;
           js/taskwarrior/shortcuts.js loads on first use.
   TW4S-03 row 203: issue providers load on first use (no startup script): Settings → Integrations lists them, adding one
           and syncing loads the module; a web page hands them to the sync server.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/taskwarrior-r4.smoke.js   (ONLY=TW4S-01 runs one). */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 }).then(() => p.evaluate(() => Promise.all([Lazy.load("importers"), Lazy.load("plugins")]))); // Importers and plug-ins (Lazy groups "importers", "plugins")
const until = async (p, fn, arg, ms = 6000) => { try { await p.waitForFunction(fn, arg, { timeout: ms }); return true; } catch (e) { return false; } };
const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").some(x => id.startsWith(x))) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  if (o.init) await ctx.addInitScript(o.init);
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.scripts = [];
    p.on("pageerror", e => p.errs.push(e.message + " " + (e.stack || "").split("\n").slice(1, 3).join(" ")));
    p.on("request", r => { if (r.resourceType() === "script") p.scripts.push(r.url().replace(/^.*\/app\//, "")); });
    await p.route(/^https?:\/\//, r => r.abort());
    await p.clock.install({ time: new Date("2026-11-16T10:00:00") });
    await p.goto(APP + "#inbox"); await ready(p);
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms); const go = r => ev(r => go(r), r).then(() => wait(300));
    await fn({ p, ctx, ev, wait, ok, go });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};

const UDA_PLUGIN = `
const rec = (title) => trellis.tasks.add({ title });
trellis.command("uda-go", "UDA go", async () => {
  const t = await trellis.tasks.add({ title: "Sprint task", uda: { sprint: "S12", points: 3, meta: { tags: ["a", "b"] } } });
  await rec("ADD " + JSON.stringify(t.uda));
  const u = await trellis.tasks.update(t.id, { uda: { points: null, owner: "sam" } });
  await rec("UPD " + JSON.stringify(u.uda));
  const rt = await trellis.tasks.update(u.id, Object.assign({}, u, { notes: "round trip" }));
  await rec("RT " + JSON.stringify(rt.uda));
  const plain = await trellis.tasks.add({ title: "Plain" });
  try { const p2 = await trellis.tasks.update(plain.id, Object.assign({}, plain, { notes: "x" })); await rec("RT0 " + JSON.stringify(p2.uda)); } catch (e) { await rec("RT0 ERR " + e.message); }
  for (const [label, f] of [["proto", JSON.parse('{"uda": {"__proto__": 1}}')], ["ctor", { uda: { x: { constructor: 1 } } }], ["date", { uda: { d: new Date() } }], ["big", { uda: { s: "x".repeat(5000) } }], ["name", { uda: { "bad name": 1 } }], ["shape", { uda: [1] }]]) {
    try { await trellis.tasks.update(t.id, f); await rec("NOERR " + label); } catch (e) { await rec("ERR " + label + ": " + e.message); }
  }
  const many = await trellis.tasks.updateMany([{ id: t.id, fields: { uda: { lane: "fast" } } }]);
  await rec("MANY " + JSON.stringify(many[0].uda));
  const list = await trellis.tasks.list("");
  await rec("LIST " + JSON.stringify(list.find(x => x.id === t.id).uda));
});`;

(async () => {
  browser = await chromium.launch();

  /* ---------------- row 19: plug-in attributes ---------------- */
  await T("TW4S-01", async ({ p, ev, ok, wait }) => {
    ok(!p.scripts.some(s => /lib\/uda\.js/.test(s)) && await ev(() => !window.TrellisUda), "lib/uda.js is not loaded at start");
    await ev(code => { localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "pl-acme.sprint", name: "Sprint", code, on: true }] })); OrgPlugins.sync(); }, UDA_PLUGIN);
    ok(await until(p, () => W7D.cmdList().some(c => c.id === "uda-go")), "plug-in running");
    await ev(() => W7D.runCommand("pl-acme.sprint", "uda-go"));
    ok(await until(p, () => all().some(t => /^LIST /.test(t.title)), null, 10000), "plug-in finished");
    const titles = await ev(() => all().map(t => t.title));
    const get = pre => (titles.find(t => t.startsWith(pre + " ")) || "").slice(pre.length + 1);
    const ns = "pl-acme_sprint";
    ok(get("ADD") === JSON.stringify({ [ns]: { sprint: "S12", points: 3, meta: { tags: ["a", "b"] } } }), "tasks.add stores the attributes in the plug-in's namespace and returns them: " + get("ADD"));
    ok(get("UPD") === JSON.stringify({ [ns]: { sprint: "S12", meta: { tags: ["a", "b"] }, owner: "sam" } }), "tasks.update merges (null removes): " + get("UPD"));
    ok(get("RT") === get("UPD") && get("RT0") === "null", "a task read from the API and sent back (the read view, or uda null) changes nothing: " + get("RT") + " / " + get("RT0"));
    for (const k of ["proto", "ctor", "date", "big", "name", "shape"]) ok(titles.some(t => t.startsWith("ERR " + k + ": ")), "refused: " + (titles.find(t => t.startsWith("ERR " + k + ":")) || titles.find(t => t.startsWith("NOERR " + k)) || k));
    const err = k => titles.find(t => t.startsWith("ERR " + k + ": ")) || "";
    // proto / ctor: refused at the inbound boundary (js/integrations/plugin-runner.js, lib/inbound.js) before lib/uda.js sees them
    ok(/that name isn't allowed/.test(err("proto")) && /isn't allowed/.test(err("ctor")) && /JSON/.test(err("date")) && /4096 bytes/.test(err("big")), "with the reason");
    ok(get("MANY").includes('"lane":"fast"') && get("LIST").includes('"owner":"sam"'), "updateMany and tasks.list carry them too");
    const stored = await ev(() => { const t = all().find(x => x.title === "Sprint task"); return t.uda; });
    ok(JSON.stringify(stored) === JSON.stringify({ [ns + ".sprint"]: "S12", [ns + ".meta"]: { tags: ["a", "b"] }, [ns + ".owner"]: "sam", [ns + ".lane"]: "fast" }), "stored flat on the task: " + JSON.stringify(stored));
    ok(await ev(() => !!window.TrellisUda) && p.scripts.some(s => /lib\/uda\.js/.test(s)), "lib/uda.js loaded on the first call that sent uda");
    ok(await ev(() => ({}).polluted === undefined && Object.prototype.constructor === Object), "no prototype pollution");
    // JSON backup export → import keeps them; the red-team record cleaning still runs on them (script URLs dropped)
    const back = await ev(() => { const t = all().find(x => x.title === "Sprint task"); const rec = Store.get("tasks", t.id); rec.uda = Object.assign({}, rec.uda, { "x.link": { url: "javascript:alert(1)", ok: 1 } }); Store.put("tasks", rec);
      const after = Store.get("tasks", t.id).uda["x.link"]; const d = allWorkspacesData(); const r = Importers.backup(JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings })); const bt = r.ok && r.data.tasks.find(x => x.id === t.id); return { after, ok: r.ok, uda: bt && bt.uda }; });
    ok(JSON.stringify(back.after) === '{"ok":1}', "cleanData still drops a script URL inside attributes: " + JSON.stringify(back.after));
    ok(back.ok && back.uda && back.uda[ns + ".sprint"] === "S12" && back.uda[ns + ".owner"] === "sam", "the JSON backup export / import keeps them");
  });

  /* ---------------- row 194: user shortcuts ---------------- */
  await T("TW4S-02", async ({ p, ev, ok, wait, go }) => {
    ok(!p.scripts.some(s => /tw-shortcuts\.js/.test(s)), "js/taskwarrior/shortcuts.js is not loaded at start");
    const ids = await ev(() => [createTask({ title: "Call the plumber", status: "next" }).id, createTask({ title: "Second task", status: "next", tags: ["next"] }).id]);
    await go("settings/keyboard"); await wait(400);
    ok(await until(p, () => !!document.querySelector('[data-act="tw4u"][data-op="add"]')), "Settings → Keyboard → User shortcuts (module loaded on first use)");
    await p.click('[data-act="tw4u"][data-op="sadd"]'); await wait(250);
    const sid = await ev(() => S.settings.userShortcuts.scripts[0].id);
    await p.fill(`input[data-op="sname"][data-id="${sid}"]`, "Waiting on phone"); await p.dispatchEvent(`input[data-op="sname"][data-id="${sid}"]`, "change"); await wait(150);
    await p.fill(`input[data-op="smod"][data-id="${sid}"]`, "/waiting @phone #followup -#next"); await p.dispatchEvent(`input[data-op="smod"][data-id="${sid}"]`, "change"); await wait(150);
    await p.click('[data-act="tw4u"][data-op="add"]'); await wait(250);
    ok(await ev(() => S.settings.keyMap["usc.1"] === "Alt+1" && UX.effKey("usc.1") === "Alt+1"), "slot 1 gets Alt+1 (free in the Standard preset)");
    await p.selectOption('select[data-op="target"][data-n="1"]', "script:" + sid); await wait(250);
    await p.click('[data-act="tw4u"][data-op="add"]'); await wait(250);
    await p.selectOption('select[data-op="target"][data-n="2"]', "key:star"); await wait(250);
    const opts = await ev(() => [...document.querySelectorAll('select[data-op="target"][data-n="1"] optgroup')].map(g => g.label + ":" + g.children.length).concat(document.querySelectorAll('select[data-op="target"]').length ? [] : [location.hash, JSON.stringify(S.settings.userShortcuts)]));
    ok(opts.some(o => /^Scripts:1$/.test(o)) && opts.some(o => /^Keyboard actions:/.test(o)) && opts.some(o => /^Command palette:/.test(o)), "the picker offers scripts, key actions and palette commands: " + opts.join(", "));
    ok(await ev(() => /User shortcut 1: Waiting on phone/.test(document.querySelector('#viewBody').innerText)), "Customise shortcuts lists the slot with its key");
    // run: keyboard cursor on the second task, Alt+1
    await go("next"); await p.mouse.click(5, 400);
    await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id); render(); }, ids[1]); await wait(200);
    await p.keyboard.press("Alt+1"); await wait(400);
    const t2 = await ev(id => { const t = S.tasks[id]; return { status: t.status, tags: t.tags, contexts: t.contexts }; }, ids[1]);
    ok(t2.status === "waiting" && t2.contexts.includes("phone") && t2.tags.includes("followup") && !t2.tags.includes("next"), "Alt+1 runs the script on the selected task: " + JSON.stringify(t2));
    ok(await ev(id => S.tasks[id].status === "next", ids[0]), "the other task is unchanged");
    await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(r => r.dataset.id === id); render(); }, ids[0]); await wait(200);
    await p.keyboard.press("Alt+2"); await wait(300);
    ok(await ev(id => !!S.tasks[id].starred, ids[0]), "Alt+2 (a key action) stars the selected task");
    // a conflict: the Things preset already uses Alt+3 → the new slot gets no key and says so
    await ev(() => { S.settings.keyPreset = "things"; saveSettings(); go("settings/keyboard"); }); await wait(400);
    await p.click('[data-act="tw4u"][data-op="add"]'); await wait(300);
    ok(await ev(() => !S.settings.keyMap["usc.3"] && !(UX.conflicts()["usc.3"])), "slot 3: Alt+3 is the Things preset's, so no key is taken");
    ok(await ev(() => /Alt\+3 is already in use/.test(document.body.innerText)), "and the toast says to record another key");
    // a plug-in command as a target, with the selected task
    await ev(() => { localStorage.setItem("trellis-plugins-v1", JSON.stringify({ enabled: true, list: [{ id: "plk", name: "Keys", code: 'trellis.command("tagit", "Tag it", async t => { if (t) await trellis.tasks.update(t.id, { tags: (t.tags || []).concat(["plugged"]) }); }, { context: "task" });', on: true }] })); OrgPlugins.sync(); });
    ok(await until(p, () => W7D.cmdList().some(c => c.id === "tagit")), "plug-in command registered");
    const r = await ev(id => { closeDrawer && closeDrawer(); S.openId = id; return TW4U.run("plg:plk|tagit"); }, ids[0]);
    ok(r !== false && await until(p, id => (S.tasks[id].tags || []).includes("plugged"), ids[0]), "a plug-in command target runs with the task");
    // a palette command that needs an open task ("Set status: …"): opened first
    await ev(() => { closeDrawer(); S.openId = null; }); await go("next");
    await ev(id => { const rows = [...document.querySelectorAll("#viewBody .row[data-id]")]; S.kb = rows.findIndex(x => x.dataset.id === id); render(); }, ids[0]); await wait(200);
    const r2 = await ev(() => TW4U.run("cmd:Set status: Someday / Maybe"));
    ok(r2 && await ev(id => S.tasks[id].status === "someday", ids[0]), "a palette command for the open task acts on the selected one");
    ok(await ev(() => TW4U.run("cmd:No such command") === false && TW4U.run("script:nope") === false), "missing targets say so and do nothing");
    ok(await ev(() => TrellisSync.SYNC_KEYS.includes("userShortcuts")), "user shortcuts sync with the settings (their keys in keyMap)");
  });

  /* ---------------- row 203: Bugwarrior's trackers, loaded on first use ---------------- */
  await T("TW4S-03", async ({ p, ev, ok, wait, go }) => {
    ok(!p.scripts.some(s => /wave12-sources\.js|bw-sources\.js/.test(s)) && await ev(() => typeof TrellisBwSources === "undefined"), "no provider module is loaded at start");
    await go("settings/integrations"); await wait(300);
    const opts = await ev(() => [...document.querySelectorAll('form[data-form="gx-src-add"] select[name=type] option')].map(o => o.value));
    const nine = ["youtrack", "bugzilla", "pagure", "taiga", "phabricator", "todoist", "kanboard", "shortcut", "trac"];
    ok(nine.every(k => opts.includes(k)) && opts.length >= 23, opts.length + " source types offered: " + opts.join(", "));
    ok(await ev(() => /YouTrack: assigned to me/.test(document.querySelector('form[data-form="gx-src-add"] select[name=type]').innerText) && /YouTrack, Bugzilla, Pagure/.test(document.querySelector(".w12u-src-hint").textContent)), "labels and a hint");
    ok(!p.scripts.some(s => /bw-sources\.js/.test(s)), "listing them loads nothing");
    // a web page without a sync server: a plain message, nothing fetched
    const e = await ev(async () => { try { await GXUI.serverRunner({ id: "y1", type: "youtrack", token: "perm:x", baseUrl: "https://yt.example" }); return "no error"; } catch (x) { return x.code + ": " + x.message; } });
    ok(/needs_server: YouTrack doesn't accept requests from a web page/.test(e), "a web page hands them to the sync server: " + e);
  });
  await T("TW4S-04", async ({ p, ev, ok, wait }) => {
    // the desktop / mobile apps call the trackers directly: a fake fetch (no network) stands in for YouTrack
    const r = await ev(async () => {
      const calls = [];
      const UPD = Date.now() - 3600e3; GXUI.fetch = async (url, o) => { calls.push([o.method || "GET", url, (o.headers || {}).Authorization]); const body = /\/api\/issues/.test(url) ? (/\$skip=0/.test(url) ? [{ id: "2-1", idReadable: "WEB-1", summary: "Fix login", updated: UPD, resolved: null, project: { name: "Web" }, customFields: [{ name: "Priority", value: { name: "Major" } }] }] : []) : {}; return { ok: true, status: 200, text: async () => JSON.stringify(body), headers: new Headers() }; };
      TrellisStorage.meta.set("gxSources", [{ id: "yt1", type: "youtrack", token: "perm:tok", baseUrl: "https://yt.example", writeBack: true }]);
      const stub = GX.SOURCES.youtrack.stub;
      await GXUI.syncSources(["yt1"], true);
      const t = all().find(x => x.ext && x.ext.system === "youtrack");
      if (!t) return { err: JSON.stringify([TrellisStorage.meta.get("gxSources"), GXUI.msg.src, calls]) };
      await new Promise(res => setTimeout(res, 60)); completeTask(t.id);
      await GXUI.syncSources(["yt1"], true);
      return { stub, loaded: !GX.SOURCES.youtrack.stub && typeof TrellisBwSources === "object", title: t.title, prio: t.priority, link: t.links && t.links[0].url, calls, err: TrellisStorage.meta.get("gxSources")[0].lastError };
    });
    ok(r.stub && r.loaded, "the stand-in loaded lib/bw-sources.js on the first sync " + (r.err || ""));
    ok(r.title === "Fix login (WEB-1)" && r.prio === 3 && r.link === "https://yt.example/issue/WEB-1" && !r.err, "the issue became a task with its link: " + JSON.stringify([r.title, r.prio, r.link, r.err]));
    ok(r.calls.every(c => c[2] === "Bearer perm:tok") && r.calls.some(c => c[0] === "POST" && /\/api\/commands$/.test(c[1])), "through the app's own fetch path, and completing it closes it there: " + JSON.stringify(r.calls.map(c => c[0] + " " + c[1].replace(/\?.*/, ""))));
    ok(p.scripts.some(s => /lib\/bw-sources\.js/.test(s)) && p.scripts.some(s => /js\/integrations\/issue-sources-more\.js/.test(s)), "both modules fetched on demand");
  }, { init: () => { window.TRELLIS_PLATFORM = "desktop"; window.TRELLIS_PLATFORM_AUTOSYNC = false; } });

  await browser.close();
  console.log(`\n${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})();
