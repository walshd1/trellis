/* Red-team round-12 fixes in the browser (js/io/import-ui.js, js/projects/workspaces.js, js/core/main.js, js/taskwarrior/undo.js, js/io/recovery-snapshots.js,
   js/taskwarrior/taskwarrior.js, js/taskwarrior/virtual-tags-and-timers.js, js/core/parse.js; the real Trellis Sync server as a child process with TRELLIS_SYNC_SPACES=1
   for the space case). Every test failed before its fix.
   R12F-01  (R12-01) the import progress dialog survives Escape, Ctrl+G and a click outside; switching workspace is refused
            while an import applies; the whole import lands in the workspace open when it started.
   R12F-01b (R12-01) a progress dialog closed by other means leaves a progress chip with Cancel; every record the import
            creates is filed in the captured workspace (a record carrying another workspaceId too); the journal action is
            in that workspace's journal.
   R12F-02  (R12-02) Cancel after a synced edit arrived mid-import keeps the edit and puts back only the import's fields.
   R12F-02b (R12-02) Ctrl+Z on an import after a synced edit: an imported task changed since goes to the Trash (no
            tombstone), an updated task keeps the synced field and gets the others back.
   R12F-02d (R12-02) "Undo import" (this session's own undo) after local edits: unchanged imported tasks go, an edited one
            goes to the Trash, an updated task keeps its edited field; the report says what was kept.
   R12F-02c (R12-02) after the next sync the import's own undo is gone: Ctrl+Z uses the checked generic steps (added tasks
            to the Trash); a record moved to another workspace since is left alone.
   R12F-04  (R12-04) a page closed mid-import: the journal action exists with the applied steps; the next start offers to
            undo it, and undo trashes what was applied; a large library's "Before import" snapshot is kept in IndexedDB.
   R12F-05  (R12-05) the occurrences-ahead hand-over stays in the carrier's workspace.
   R12F-06  (R12-06) a restore refused by a later interceptor keeps the timer log entry; an accepted one moves it.
   R12F-07  (info) long "not not …" chains compile in linear time without a stack overflow; deep ( … ) nesting is a clear
            filter error.
   R12S-01  (R12-01, shared space) Alice's personal import, Escape and a switch to a shared space: nothing lands in the
            space and Bob (viewer) receives nothing.
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/r12.smoke.js   (ONLY=R12F-01,… runs some) */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const path = require("path");
const fs = require("fs");
const os = require("os");
const net = require("net");
const { spawn } = require("child_process");
const APP_DIR = path.resolve(__dirname, "..");
const APP = "file://" + path.join(APP_DIR, "index.html");
const SERVER = path.resolve(__dirname, "../../server/src/server.js");
const TOKEN_A = "r12fix-alice-0123456789abcdef01", TOKEN_B = "r12fix-bob-0123456789abcdef0123";
let n = 0; const fails = []; let browser;
const only = id => !process.env.ONLY || process.env.ONLY.split(",").some(x => id === x);
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });

/* ---------- file:// page ---------- */
const T = async (id, fn) => {
  if (!only(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  let p;
  try {
    p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.route(/^https?:\/\//, r => r.abort());
    await p.goto(APP + "#inbox"); await ready(p); await p.addStyleTag({ content: "#alerts{display:none!important}" }); await p.waitForTimeout(500);
    const ev = (f, a) => p.evaluate(f, a);
    await fn({ p, ev, ok });
    if (p.errs.length) throw new Error("page errors: " + p.errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { await ctx.close(); }
};
const u = i => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const file = (count, desc = i => "Big " + i, proj = true) => { const out = []; for (let i = 0; i < count; i++) { const r = { uuid: u(i), description: desc(i), status: "pending", entry: "20261101T090000Z", tags: ["t" + (i % 3)] }; if (proj) r.project = "Big.P" + (i % 5); out.push(r); } return JSON.stringify(out); };
/** Open the Taskwarrior import with json, optionally "update", arm a trigger at a progress value, click Import. */
async function startImport(p, ev, json, { update = false, at = 0, action = "" } = {}) {
  await ev(async json => { await ACT["io-import-taskwarrior"]({ dataset: {}, files: [new File([json], "tw.json", { type: "application/json" })], value: "" }); }, json);
  await p.waitForSelector('#modalWrap [data-act="io-apply"]');
  if (update) await ev(() => ACT["io-dupes"]({ dataset: { v: "update" } }));
  await ev(([at, action]) => {
    window.__fired = false; window.__act = action; window.__actErr = null;
    if (!at) return;
    const mo = new MutationObserver(() => { const b = document.getElementById("io-prog"); const c = document.querySelector("#io-chip .io-chip-t"); const v = b ? +b.value : -1; if (v >= at && !window.__fired) { window.__fired = true; mo.disconnect(); try { if (window.__act && window[window.__act]) window[window.__act](); } catch (e) { window.__actErr = String(e); } } void c; });
    mo.observe(document.getElementById("modalWrap"), { subtree: true, childList: true, attributes: true, characterData: true });
  }, [at, action]);
  await p.click('#modalWrap [data-act="io-apply"]');
}
const settle = async (p, ev) => { await ev(async () => { if (IOXUI.lastRun) await IOXUI.lastRun; if (IOXUI.undoing) await IOXUI.undoing; }); await p.waitForTimeout(250); };
const byWs = ev => ev(() => { const by = {}; Store.records("tasks").filter(t => /^Big \d+/.test(t.title) && !t.deletedAt).forEach(t => { const w = OrgWs.of(t); by[w] = (by[w] || 0) + 1; }); return by; });

/* ---------- shared spaces (server) ---------- */
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const pt = s.address().port; s.close(() => r(pt)); }); });
async function startServer() {
  const port = await freePort(); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "r12-smoke-"));
  const env = Object.assign({}, process.env, { TRELLIS_SYNC_TOKENS: [TOKEN_A, TOKEN_B].join(","), TRELLIS_SYNC_PORT: String(port), TRELLIS_SYNC_HOST: "127.0.0.1", TRELLIS_SYNC_DATA_DIR: dataDir,
    TRELLIS_SYNC_WEB_DIR: APP_DIR, TRELLIS_SYNC_LOG_LEVEL: "error", TRELLIS_SYNC_RATE_MAX: "0", TRELLIS_SYNC_SPACES: "1", TRELLIS_SYNC_TOKEN_RATE_MAX: "0" });
  const ch = spawn(process.execPath, [SERVER], { env, stdio: ["ignore", "pipe", "pipe"] }); let log = ""; ch.stdout.on("data", d => (log += d)); ch.stderr.on("data", d => (log += d));
  const base = `http://127.0.0.1:${port}`; let up = false;
  for (let i = 0; i < 100 && !up; i++) { up = !!(await fetch(base + "/index.html").catch(() => null)); if (!up) await new Promise(r => setTimeout(r, 100)); }
  if (!up) throw new Error("sync server did not start: " + log);
  return { base, close: () => { ch.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
}
async function device(h, name, token) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
  const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  await p.route(/^https?:\/\//, r => (r.request().url().startsWith(h.base) ? r.continue() : r.abort()));
  await p.goto(h.base + "/index.html#next");
  await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 });
  await p.evaluate(([url, t, nm]) => { TrellisStorage.meta.set("w5dServer", { url, token: t }); TrellisStorage.meta.patch("sync", { provider: "selfhosted-web" }); TrellisStorage.meta.set("deviceName", nm); S.settings.myName = nm; saveSettings(); TrellisSpaces.test.noTimers = true; TrellisSpaces.test.noLive = true; TrellisSpaces.test.debounceMs = 60000; }, [h.base, token, name]);
  return { p, ctx, name, token, ev: (f, a) => p.evaluate(f, a) };
}
const spSync = async (D, ws) => { const r = await D.ev(ws => TrellisSpaces.sync(ws).then(x => x, e => ({ err: String((e && (e.message || e.code)) || e) })), ws); if (r && r.err) throw new Error(D.name + ": space sync failed: " + r.err); return r; };
async function inviteLink(D, ws, role, mode) {
  await D.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws);
  await D.p.waitForSelector('form[data-form="spu-invite"]', { timeout: 10000 });
  await D.p.selectOption('form[data-form="spu-invite"] select[name="role"]', role);
  await D.p.selectOption('form[data-form="spu-invite"] select[name="mode"]', mode);
  await D.p.click('form[data-form="spu-invite"] button.primary');
  await D.p.waitForSelector("#spu-link", { timeout: 10000 });
  const link = await D.p.inputValue("#spu-link"); await D.ev(() => closeModal()); return link;
}
async function joinWith(D, link, ws) {
  await D.p.goto(link); await D.p.waitForSelector("[data-spu-name]", { timeout: 15000 });
  await D.p.click('form[data-form="spu-join"] button.primary');
  await D.p.waitForFunction(ws => { const s = TrellisSpaces.get(ws); return !!s && (s.status === "active" || s.status === "pending"); }, ws, { timeout: 15000 });
  await D.ev(() => closeModal());
}
const TS = async (id, fn) => {
  if (!only(id)) return;
  const h = await startServer(); const devs = [];
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    await fn({ h, ok, dev: async (name, token) => { const D = await device(h, name, token); devs.push(D); return D; } });
    const errs = [].concat(...devs.map(D => D.p.errs)); if (errs.length) throw new Error("page errors: " + errs.join(" | "));
  } catch (e) { fails.push(id + ": " + e.message); console.log("FAIL " + id + ": " + e.message); }
  finally { for (const D of devs) await D.ctx.close().catch(() => {}); h.close(); }
};

(async () => {
  /* R12F-07 runs in Node: js/core/parse.js is a UMD library */
  if (only("R12F-07")) {
    const ok = (c, m) => { n++; if (!c) { fails.push("R12F-07: " + m); console.log("FAIL R12F-07: " + m); } else console.log("  ok - R12F-07: " + m); };
    const F = require(path.join(APP_DIR, "js/core/parse.js")).Filter; const now = new Date("2026-11-20T10:00:00");
    const t = { id: "a", title: "a", status: "done", completedAt: 1 };
    let t0 = Date.now(); const deep = F.compile("done = false && " + "not ".repeat(16000) + "done = true", { now }); const ms1 = Date.now() - t0;
    ok(!deep.errors.length && deep.test(t) === false && ms1 < 1000, `16,000 "not" in a row compile in ${ms1} ms with no error (an even run is no negation)`);
    t0 = Date.now(); const val = F.compile("title = x " + "not ".repeat(16000) + "y", { now }); const ms2 = Date.now() - t0;
    ok(!(val.errors || []).some(e => /call stack/i.test(e)) && ms2 < 1000, `a 16,000-word "not" value reads in ${ms2} ms (was quadratic)`);
    ok(F.compile("not not done = true", { now }).test(t) === true && F.compile("! ! ! done = true", { now }).test(t) === false && F.compile("not done = true", { now }).test(t) === false, "negation runs fold by parity");
    const nest = F.compile("(".repeat(500) + "done = true" + ")".repeat(500), { now });
    ok(nest.errors.some(e => /more than 100 levels/.test(e)), "deep nesting is a clear error: " + nest.errors[0]);
    ok(F.compile("(".repeat(50) + "done = true" + ")".repeat(50), { now }).test(t) === true, "50 levels still work");
  }

  browser = await chromium.launch();

  await T("R12F-01", async ({ p, ev, ok }) => {
    const work = await ev(() => OrgWs.add("Work").id);
    await ev(work => { window.__c1 = () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "g", code: "KeyG", ctrlKey: true, bubbles: true }));
      const mw = document.getElementById("modalWrap"); mw.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      window.__open = !mw.hidden && !!document.getElementById("io-prog");
      window.__sw = OrgWs.switchTo(work); window.__wsNow = OrgWs.active(); window.__toast = (document.querySelector(".toast, #toast") || {}).textContent || "";
    }; }, work);
    await startImport(p, ev, file(3000, i => "Big " + i, false), { at: 250, action: "__c1" });
    await settle(p, ev);
    const s = await ev(() => ({ open: window.__open, sw: window.__sw, wsNow: window.__wsNow, err: window.__actErr, toast: window.__toast }));
    ok(s.open, "Escape, Ctrl+G and a click outside leave the progress dialog open");
    ok(s.sw === false && s.wsNow === "default", "switching workspace is refused while the import applies: " + JSON.stringify(s));
    const by = await byWs(ev);
    ok(Object.keys(by).length === 1 && by.default === 3000, "the whole import is in the workspace open when it started: " + JSON.stringify(by));
    const sw = await ev(work => { OrgWs.switchTo(work); return OrgWs.active(); }, work);
    ok(sw === work, "switching works again once the import is done");
  });

  await T("R12F-01b", async ({ p, ev, ok }) => {
    const work = await ev(() => OrgWs.add("Work").id);
    await ev(work => { window.__c1b = () => {
      closeModal(); // closed by other means: a chip with Cancel appears at the next slice
      const mo = new MutationObserver(() => { const b = document.querySelector('#io-chip [data-act="io-cancel"]'); if (!b || window.__chip) return; window.__chip = true; mo.disconnect(); window.__sw = OrgWs.switchTo(work); window.__wsNow = OrgWs.active(); b.click(); });
      mo.observe(document.body, { childList: true, subtree: true });
    }; }, work);
    await startImport(p, ev, file(3000, i => "Big " + i, false), { at: 150, action: "__c1b" });
    await settle(p, ev);
    const sw = await ev(() => ({ chip: window.__chip, r: window.__sw, now: window.__wsNow }));
    ok(sw.chip && sw.r === false && sw.now === "default", "with the dialog closed a progress chip shows, and switching is still refused: " + JSON.stringify(sw));
    const after = await ev(() => ({ chip: !!document.getElementById("io-chip"), h2: (document.querySelector("#modalWrap h2") || {}).textContent || "", big: Store.records("tasks").filter(t => /^Big \d+/.test(t.title) && !t.deletedAt).length, running: TrellisStorage.meta.get("ioImportRunning", null) }));
    ok(!after.chip && /cancelled/i.test(after.h2) && after.big === 0 && !after.running, "the chip's Cancel undid the import and the chip went away: " + JSON.stringify(after));
    // a plan record that names another workspace is filed in the captured one; the journal action is in that workspace's journal
    const r = await ev(work => {
      const plan = { src: "Test", tasks: [{ key: "a", title: "Big homed", status: "next", workspaceId: work }, { key: "b", title: "Big homed 2", status: "next" }], projects: [{ key: "p", name: "Homed project", workspaceId: work }], warnings: [], counts: {} };
      plan.tasks[0].projectKey = "p";
      const rec = IOXUI.applyPlan(plan, { src: "Test" });
      const ws = rec.tasks.map(id => OrgWs.of(Store.get("tasks", id))).concat(rec.projects.map(id => OrgWs.of(Store.get("projects", id))));
      const inDefault = TWJ.find(rec.journalId, "default"); const inWork = TWJ.find(rec.journalId, work);
      return { ws, inDefault: !!inDefault, inWork: !!inWork, entryWs: inDefault && inDefault.ws };
    }, work);
    ok(r.ws.every(w => w === "default") && r.inDefault && !r.inWork && r.entryWs === "default", "every created record and the journal action are in the captured workspace: " + JSON.stringify(r));
  });

  await T("R12F-02", async ({ p, ev, ok }) => {
    await startImport(p, ev, file(3000)); await settle(p, ev); await ev(() => closeModal());
    await ev(() => { window.__c2 = () => {
      const t = Store.records("tasks").find(x => x.title === "Big 0 v2"); window.__seen = !!t;
      if (t) Store.withOrigin("remote", () => { const c = JSON.parse(JSON.stringify(t)); c.notes = "PHONE EDIT: call the bank before Friday"; c.updatedAt = Date.now(); Store.put("tasks", c); });
      setTimeout(() => document.querySelector('[data-act="io-cancel"]').click(), 0); }; });
    await startImport(p, ev, file(3000, i => "Big " + i + " v2"), { update: true, at: 350, action: "__c2" });
    await settle(p, ev);
    const s = await ev(() => { const t = Store.records("tasks").find(x => x.ext && x.ext.id === "00000000-0000-4000-8000-000000000000"); const t9 = Store.records("tasks").find(x => x.ext && x.ext.id === "00000000-0000-4000-8000-000000000009"); return { seen: window.__seen, title: t && t.title, notes: t && t.notes, t9: t9 && t9.title, h2: (document.querySelector("#modalWrap h2") || {}).textContent }; });
    ok(s.seen && /PHONE EDIT/.test(s.notes || "") && s.title === "Big 0" && s.t9 === "Big 9", "Cancel kept the synced notes and put back only the import's own fields: " + JSON.stringify(s));
  });

  await T("R12F-02b", async ({ p, ev, ok }) => {
    await startImport(p, ev, file(20)); await settle(p, ev); await ev(() => closeModal());
    await startImport(p, ev, file(800, i => "Big " + i + " v2"), { update: true }); await settle(p, ev); await ev(() => closeModal());
    const ids = await ev(() => {
      const up = Store.records("tasks").find(x => x.title === "Big 3 v2"), nw = Store.records("tasks").find(x => x.title === "Big 500 v2"), plain = Store.records("tasks").find(x => x.title === "Big 501 v2");
      Store.withOrigin("remote", () => { [up, nw].forEach(t => { const c = JSON.parse(JSON.stringify(t)); c.notes = "PHONE EDIT " + t.title; c.updatedAt = Date.now(); Store.put("tasks", c); }); });
      return { up: up.id, nw: nw.id, plain: plain.id };
    });
    await ev(() => { window.__toasts = []; const o = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return o.apply(this, arguments); }; });
    await p.mouse.click(640, 500); await p.keyboard.press("Control+z"); await settle(p, ev); await p.waitForTimeout(300);
    const s = await ev(ids => {
      const up = Store.get("tasks", ids.up), nw = Store.get("tasks", ids.nw), plain = Store.get("tasks", ids.plain); let tomb = null; try { tomb = !!TrellisStorage.meta.get("tombstones", {})[ids.nw]; } catch (e) { tomb = null; }
      return { up: up && { title: up.title, notes: up.notes }, nw: nw && { trashed: !!nw.deletedAt, notes: nw.notes }, plainGone: !plain, tomb, toasts: window.__toasts };
    }, ids);
    ok(s.nw && s.nw.trashed && /PHONE/.test(s.nw.notes) && !s.tomb, "an imported task edited since went to the Trash, not purged: " + JSON.stringify(s.nw));
    ok(s.up && s.up.title === "Big 3" && /PHONE EDIT/.test(s.up.notes || ""), "the updated task keeps the synced notes and gets its old title back: " + JSON.stringify(s.up));
    ok(!s.plainGone, "the synced edit was the next sync: Ctrl+Z used the checked generic steps (added tasks to the Trash)");
  });

  await T("R12F-02d", async ({ p, ev, ok }) => {
    await startImport(p, ev, file(20)); await settle(p, ev); await ev(() => closeModal());
    await startImport(p, ev, file(600, i => "Big " + i + " v2"), { update: true }); await settle(p, ev); await ev(() => closeModal());
    const ids = await ev(() => {
      const up = Store.records("tasks").find(x => x.title === "Big 3 v2"), nw = Store.records("tasks").find(x => x.title === "Big 500 v2"), plain = Store.records("tasks").find(x => x.title === "Big 501 v2");
      [up, nw].forEach(t => { const c = JSON.parse(JSON.stringify(t)); c.notes = "EDITED " + t.title; saveTask(c); }); // edited here since
      return { up: up.id, nw: nw.id, plain: plain.id, expired: !!IOXUI.last.expired };
    });
    await ev(() => { window.__toasts = []; const o = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return o.apply(this, arguments); }; });
    await ev(() => ACT["io-undo"]()); await settle(p, ev);
    const s = await ev(ids => {
      const up = Store.get("tasks", ids.up), nw = Store.get("tasks", ids.nw), plain = Store.get("tasks", ids.plain);
      return { up: up && { title: up.title, notes: up.notes }, nw: nw && { trashed: !!nw.deletedAt, notes: nw.notes }, plainGone: !plain, toasts: window.__toasts };
    }, ids);
    ok(!ids.expired && s.plainGone, "Undo import (this session's own undo): an imported task nobody changed is removed");
    ok(s.nw && s.nw.trashed && /EDITED/.test(s.nw.notes), "an imported task edited since goes to the Trash: " + JSON.stringify(s.nw));
    ok(s.up && s.up.title === "Big 3" && /EDITED/.test(s.up.notes || ""), "the updated task keeps the edited notes and gets its old title back: " + JSON.stringify(s.up));
    ok(s.toasts.some(m => /Import undone/.test(m) && /changed since/.test(m)), "the report says what was kept: " + JSON.stringify(s.toasts.slice(-1)));
  });

  await T("R12F-02c", async ({ p, ev, ok }) => {
    const other = await ev(() => OrgWs.add("Other").id);
    await startImport(p, ev, file(30)); await settle(p, ev); await ev(() => closeModal());
    const r = await ev(other => {
      const mine = Store.records("tasks").filter(t => /^Big \d+$/.test(t.title));
      const moved = mine[0]; OrgWs.move("task", moved.id, other);
      // a record arrives from elsewhere: the next sync
      Store.withOrigin("remote", () => { const t = mine[1]; const c = JSON.parse(JSON.stringify(t)); c.notes = "synced"; c.updatedAt = Date.now(); Store.put("tasks", c); });
      const rec = IOXUI.last; const expired = !!(rec && rec.expired);
      return { moved: moved.id, expired, journalId: rec && rec.journalId };
    }, other);
    ok(r.expired, "the import's own undo expired after the sync");
    await ev(() => { window.__toasts = []; const o = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return o.apply(this, arguments); }; });
    await ev(() => ACT["io-undo"]()); await settle(p, ev);
    const s = await ev(moved => {
      const all = Store.records("tasks").filter(t => /^Big \d+$/.test(t.title));
      return { live: all.filter(t => !t.deletedAt).map(t => t.id), trashed: all.filter(t => t.deletedAt).length, movedLive: !!Store.get("tasks", moved) && !Store.get("tasks", moved).deletedAt, redo: TWJ.redoable().length, toasts: window.__toasts };
    }, r.moved);
    ok(s.trashed === 29 && s.live.length === 1 && s.movedLive, "the generic undo trashed the 29 tasks still here and left the one moved away: " + JSON.stringify({ trashed: s.trashed, live: s.live.length, movedLive: s.movedLive }));
    ok(s.redo === 1, "the import's action moved to Redo");
  });

  await T("R12F-04", async ({ p, ev, ok }) => {
    // a large library's "Before import" snapshot goes to IndexedDB (a small limit stands in for 5 M characters)
    await ev(() => { recoverySnapshots.lsMax = 1000; for (let i = 0; i < 30; i++) createTask({ title: "Library task " + i, status: "next" }); });
    await ev(() => { window.__c4 = () => {}; });
    await startImport(p, ev, file(3000), { at: 400, action: "__c4" });
    await p.waitForFunction(() => window.__fired, null, { timeout: 30000 });
    await ev(() => recoverySnapshots.saved());
    const before = await ev(() => ({ ls: localStorage.getItem("trellis-recovery-v1"), list: recoverySnapshots().map(x => x.label) }));
    ok(before.list.includes("Before import") && !before.ls, "the snapshot is not in localStorage: " + JSON.stringify(before.list));
    await p.reload(); await ready(p);
    await p.waitForSelector('#modalWrap [data-act="io-int-undo"]', { timeout: 10000 });
    const s = await ev(async () => { await recoverySnapshots.ready; const r = IOXUI.interrupted; return { big: Store.records("tasks").filter(t => /^Big \d+$/.test(t.title) && !t.deletedAt).length, n: r && r.n, entry: !!(r && r.entry), text: document.querySelector("#modalWrap .modal").textContent, snaps: recoverySnapshots().map(x => x.label) }; });
    ok(s.big > 0 && s.big < 3000 && s.entry && s.n >= s.big, "after the reload the journal action holds the applied steps (" + s.n + " tasks) and the page offers to undo: " + s.text.replace(/\s+/g, " ").slice(0, 160));
    ok(s.snaps.includes("Before import"), "the 'Before import' snapshot came back from IndexedDB: " + JSON.stringify(s.snaps));
    await p.click('#modalWrap [data-act="io-int-undo"]'); await p.waitForTimeout(300);
    const a = await ev(() => ({ live: Store.records("tasks").filter(t => /^Big \d+$/.test(t.title) && !t.deletedAt).length, trashed: Store.records("tasks").filter(t => /^Big \d+$/.test(t.title) && t.deletedAt).length, lib: Store.records("tasks").filter(t => /^Library task/.test(t.title) && !t.deletedAt).length, running: TrellisStorage.meta.get("ioImportRunning", null) }));
    ok(a.live === 0 && a.trashed > 0 && a.lib === 30 && !a.running, "undo moved the applied tasks to the Trash and left the library alone: " + JSON.stringify(a));
    await p.reload(); await ready(p); await p.waitForTimeout(800);
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="io-int-undo"]')), "the offer is not shown again");
  });

  await T("R12F-05", async ({ ev, ok }) => {
    const s = await ev(() => {
      const c = createTask({ title: "Weekly report", status: "next", due: "2026-11-23", recurrence: { freq: "week", interval: 1, strategy: "strict", ends: { type: "never" }, ahead: 1 } });
      S.tasks[c.id].recurrence.series = c.id; saveTask(S.tasks[c.id]);
      const sid = c.id; const w = OrgWs.add("Other").id; OrgWs.switchTo(w);
      const o = createTask({ title: "Unrelated task in Other", status: "next", due: "2030-01-01", twaSeries: sid }); OrgWs.switchTo("default");
      const mine = createTask({ title: "Weekly report (next)", status: "next", due: "2026-11-30", twaSeries: sid });
      trashTask(c.id, { silent: true });
      Store.withView(null, () => TWAUI.fillAhead());
      const oo = Store.get("tasks", o.id), mm = Store.get("tasks", mine.id);
      return { otherHasRule: !!oo.recurrence, otherSeries: oo.twaSeries === sid, mineHasRule: !!(mm.recurrence && mm.recurrence.series === sid) };
    });
    ok(!s.otherHasRule && s.otherSeries, "the task in another workspace did not take the rule: " + JSON.stringify(s));
    ok(s.mineHasRule, "the occurrence in the carrier's workspace took it");
  });

  await T("R12F-06", async ({ ev, ok }) => {
    const s = await ev(async () => {
      const t = createTask({ title: "Timed", status: "next" });
      TW2.startTimer(t.id); await new Promise(r => setTimeout(r, 30));
      trashTask(t.id, { silent: true });
      const tm = TW2.timers().find(x => x.taskId === t.id); tm.since -= 2 * 3600e3;
      TW2.stopTimer(tm.id, { silent: true });
      const logged = TW2.timeLog().filter(x => x.taskId === t.id).length;
      const off = Store.intercept(op => { if (op.coll === "tasks" && op.rec && op.rec.id === t.id && !op.rec.deletedAt) { op.reject = "plug-in: no restores today"; const old = JSON.parse(Store.committed("tasks", t.id)); Object.keys(op.rec).forEach(k => { if (!(k in old)) delete op.rec[k]; }); Object.assign(op.rec, old); } }, Store.PRIO.INTERCEPT + 5); // (as js/taskwarrior/hooks.js: the record is put back)
      try { restoreTask(t.id); } catch (e) { /* refused */ }
      await new Promise(r => setTimeout(r, 60)); off();
      const refused = { stillTrashed: !!JSON.parse(Store.committed("tasks", t.id)).deletedAt, log: TW2.timeLog().filter(x => x.taskId === t.id).length };
      restoreTask(t.id); await new Promise(r => setTimeout(r, 60));
      const com = JSON.parse(Store.committed("tasks", t.id));
      return { logged, refused, restored: { live: !com.deletedAt, log: TW2.timeLog().filter(x => x.taskId === t.id).length, intervals: (com.intervals || []).length } };
    });
    ok(s.logged === 1 && s.refused.stillTrashed && s.refused.log === 1, "a refused restore keeps the logged time in the log: " + JSON.stringify(s.refused));
    ok(s.restored.live && s.restored.log === 0 && s.restored.intervals >= 1, "an accepted restore moves it onto the task: " + JSON.stringify(s.restored));
  });

  await TS("R12S-01", async ({ ok, dev }) => {
    const A = await dev("Alice", TOKEN_A), B = await dev("Bob", TOKEN_B);
    const ws = await A.ev(nm => TrellisSpaces.create({ name: nm }).then(r => r.wsId), "Team board"); await A.ev(ws => OrgWs.switchTo(ws), ws);
    const link = await inviteLink(A, ws, "viewer", "link"); await joinWith(B, link, ws);
    await A.ev(() => OrgWs.switchTo("default"));
    const json = JSON.stringify(Array.from({ length: 3000 }, (x, i) => ({ uuid: u(i), description: "PRIVATE diary " + i, status: "pending", entry: "20261101T090000Z" })));
    const r = await A.ev(async ([json, ws]) => {
      await ACT["io-import-taskwarrior"]({ dataset: {}, files: [new File([json], "tw.json", { type: "application/json" })], value: "" });
      window.__fired = false; let sw = null;
      const mo = new MutationObserver(() => { const b = document.getElementById("io-prog"); if (b && +b.value >= 250 && !window.__fired) { window.__fired = true; mo.disconnect(); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); sw = OrgWs.switchTo(ws); } });
      mo.observe(document.getElementById("modalWrap"), { subtree: true, childList: true, attributes: true, characterData: true });
      ACT["io-apply"](); await IOXUI.lastRun; return { sw, fired: window.__fired };
    }, [json, ws]);
    const loc = await A.ev(ws => { const all = Store.records("tasks").filter(t => /^PRIVATE diary/.test(t.title)); return { personal: all.filter(t => !t.workspaceId).length, space: all.filter(t => t.workspaceId === ws).length }; }, ws);
    ok(r.fired && r.sw === false && loc.personal === 3000 && loc.space === 0, "Alice's import stayed in Personal and the switch was refused: " + JSON.stringify({ r, loc }));
    await spSync(A, ws); await spSync(B, ws);
    const bob = await B.ev(ws => Store.records("tasks").filter(t => t.workspaceId === ws && /^PRIVATE diary/.test(t.title)).length, ws);
    ok(bob === 0, "Bob (viewer) received none of Alice's private tasks");
  });

  await browser.close();
  console.log(`${n} checks, ${fails.length} failed`);
  if (fails.length) { console.log(fails.join("\n")); process.exitCode = 1; }
})();
