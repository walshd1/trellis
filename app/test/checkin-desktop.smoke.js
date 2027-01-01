/* Check-ins for work outside Trellis (js/review/checkin-desktop.js) with a stand-in for the desktop shell, ids CKW-xx: off until
 * chosen, and the watcher told only the chosen kinds; a No in the system's dialog; the question for an answered e-mail and each
 * answer (the matching task, another task by search, a new task, a two-minute task, not a task), with Undo; several in a row; the
 * same title once a day; right away or when Trellis is in front; what was seen is kept nowhere and forgotten with the answer; hostile titles and events; a browser without the shell.
 * The watcher itself is tested in desktop/src-tauri/src/activity.rs.
 * Run: node app/test/checkin-desktop.smoke.js   (ONLY=CKW-03 runs one). Network is blocked; the clock starts at 2026-11-16 10:00. */
"use strict";
const { suite } = require("./smoke-lib.js");
const { settle } = require("./wait-lib.js");
const S0 = suite("check-in desktop smoke");
/** A case with check-ins on and, unless o.desk is null, these kinds chosen; saw(title, more) is the shell's event. */
const T = (id, fn, o = {}) => S0.T(id, async c => {
  const { p, ev } = c;
  const desk = o.desk === undefined ? { mail: true } : o.desk;
  await ev(desk => {
    window.__calls = []; window.__deny = false; window.__support = "ok";
    if (desk !== "web") { window.__TAURI__ = { core: { invoke: (cmd, a) => { window.__calls.push([cmd, a]); return cmd === "activity_start" && window.__deny ? Promise.reject("denied") : Promise.resolve(cmd === "activity_start" ? window.__support : null); } }, event: { listen: (n, f) => { if (n === "trellis://activity") window.__saw = d => f({ payload: d }); return Promise.resolve(() => {}); } } }; }
  }, desk);
  for (const f of ["platform-pure", "platform-ics", "platform-ai", "platform"]) await p.addScriptTag({ url: "js/platform/" + f + ".js" }); // as the packaged app does
  await ev(async desk => { setSetting("checkinMode", true); if (desk && desk !== "web") setSetting("checkins", { desk }); await Lazy.load("checkins"); }, desk);
  await settle(p);
  const click = async text => { await p.locator("#cues button", { hasText: text }).first().click(); await settle(p); };
  return fn(Object.assign(c, { click, saw: async (title, more) => { await ev(w => window.__saw(w), Object.assign({ kind: "mail", title, reply: true, mins: 3 }, more)); await settle(p); }, card: () => ev(() => { const h = document.getElementById("cues"); return h && !h.hidden ? h.innerText : ""; }),
    calls: () => ev(() => window.__calls.filter(x => /^(activity|notify)/.test(x[0]))), all: () => ev(() => Object.values(S.tasks).map(t => ({ title: t.title, status: t.status, notes: t.notes || "", estimate: t.estimate, due: t.due || null, gone: !!t.deletedAt }))) }));
}, Object.assign({ time: "2026-11-16T10:00:00" }, o));
const mk = (ev, title, f = {}) => ev(([title, f]) => { const t = createTask(Object.assign({ title, status: "next" }, f)); render(); return t.id; }, [title, f]);

S0.run(async () => {
  await T("CKW-01", async ({ p, ev, ok, go, calls, saw, card }) => {
    ok((await calls()).length === 0 && !(await ev(() => window.__saw)), "nothing chosen: the shell is not asked to watch, nor listened to");
    await go("settings/focus"); await p.getByLabel("E-mails I answer").check(); await settle(p); ok(JSON.stringify((await calls()).at(-1)) === '["activity_start",{"kinds":["mail"]}]', "choosing mail asks for mail only");
    await p.getByLabel("Calls").check(); await settle(p); ok(JSON.stringify((await calls()).at(-1)[1].kinds) === '["mail","calls"]', "calls are added");
    await saw("Plan", { kind: "docs" }); ok(await card() === "", "a kind that was not chosen is ignored, whoever sends it");
    await p.getByLabel("Check in with me while I work").uncheck(); await settle(p); ok((await calls()).at(-1)[0] === "activity_stop", "turning check-ins off stops the watcher");
  }, { desk: null });

  await T("CKW-02", async ({ p, ev, ok, go, calls }) => {
    await ev(() => { window.__deny = true; }); await go("settings/focus"); await p.getByLabel("E-mails I answer").click(); await settle(p);
    ok(await ev(() => !S.settings.checkins.desk.mail && !document.querySelector("[data-act-change='ckw-kind'][data-v=mail]").checked), "No in the system's dialog: the switch goes back to off");
    await ev(() => { window.__deny = false; window.__support = "permission"; }); await p.getByLabel("E-mails I answer").click(); await settle(p); ok(/Screen Recording/.test(await p.innerText("#view")), "macOS: says which permission is missing and where"); ok((await calls()).length >= 2, "it asked twice");
  }, { desk: null });

  await T("CKW-03", async ({ ev, ok, saw, card, click, all }) => {
    await mk(ev, "Send Ana the invoice", { notes: "Number 12" }); await mk(ev, "Water the plants"); await saw("Invoice for Ana");
    ok(/You answered an e-mail/.test(await card()) && /Invoice for Ana/.test(await card()) && /An update to “Send Ana the invoice”/.test(await card()), "an answered e-mail: asks, and offers the matching task by name"); ok(await ev(() => !document.activeElement.closest("#cues")), "without taking the focus");
    await click("An update to “Send Ana"); let t = (await all()).find(x => /Send Ana/.test(x.title)); ok(t.notes === "Number 12\n2026-11-16: answered an e-mail" && await card() === "", "a dated line in that task's notes, without the subject: " + t.notes);
    await ev(() => S.lastUndo()); t = (await all()).find(x => /Send Ana/.test(x.title)); ok(t.notes === "Number 12" && (await all()).length === 2, "Undo takes it out; no task was made");
  });

  await T("CKW-04", async ({ p, ev, ok, saw, card, click, all }) => {
    await mk(ev, "Water the plants"); await saw("Lunch on Friday"); await click("An update to a task"); ok(await ev(() => document.activeElement.id === "ckwSearch"), "no match: a search, with the focus"); await p.keyboard.type("plants"); await p.keyboard.press("Tab"); await p.keyboard.press("Enter"); await settle(p);
    ok((await all())[0].notes === "2026-11-16: answered an e-mail", "another task, with the keyboard alone");
    await saw("Call Bo tomorrow #home !1"); await click("A new task"); ok(await ev(() => document.activeElement.value) === "Call Bo tomorrow #home !1", "a new task: the title is a suggestion in the field"); await p.keyboard.press("Enter"); await settle(p); let t = (await all()).find(x => /Call Bo/.test(x.title)); ok(t.title === "Call Bo tomorrow #home !1" && t.status === "inbox" && !t.due, "saved as it stands, nothing read from it");
    await saw("Thanks"); await click("A two-minute task"); t = (await all()).find(x => x.title === "Two-minute task: answered an e-mail"); ok(t.status === "done" && t.estimate === 2, "a two-minute task: recorded as done, without the subject"); await ev(() => S.lastUndo()); ok((await all()).find(x => /^Two-minute/.test(x.title)).gone, "Undo takes it away");
    const n = (await all()).length; await saw("Newsletter"); await click("Not a task"); ok((await all()).length === n && await card() === "", "not a task: nothing is kept"); await saw("Newsletter"); ok(await card() === "", "the same title is asked about once a day");
  });

  await T("CKW-05", async ({ ev, ok, saw, card, click }) => {
    for (const x of ["One", "Two", "Three"]) await saw(x); ok(/“One”/.test(await card()) && /2 more after this/.test(await card()), "three in a row: one card, and how many wait"); await click("Not a task"); ok(/“Two”/.test(await card()) && /One more/.test(await card()), "then the next"); await click("Skip them all"); ok(await card() === "" && await ev(() => CheckinDesktop.waiting()) === 0, "all can be skipped at once");
    for (let i = 0; i < 30; i++) await ev(i => window.__saw({ kind: "mail", title: "Mail " + i, reply: true, mins: 1 }), i); ok(await ev(() => CheckinDesktop.waiting()) === 20, "at most 20 wait");
  });

  await T("CKW-06", async ({ p, ev, ok, saw, card, calls }) => {
    await ev(() => { window.__f = document.hasFocus; document.hasFocus = () => false; }); await saw("Private matter"); ok(await card() === "" && !(await calls()).some(c => c[0] === "notify"), "Trellis is not in front: it waits, without a notification");
    await ev(() => setSetting("checkins", { desk: { mail: true, now: true } })); await saw("Second matter"); const note = (await calls()).filter(c => c[0] === "notify"); ok(note.length === 1 && !/matter/i.test(JSON.stringify(note)), "right away: a notification that names no title");
    await ev(() => { document.hasFocus = () => true; window.dispatchEvent(new Event("focus")); }); await p.clock.runFor(400); ok(/Private matter/.test(await card()), "back in Trellis: the card");
  });

  await T("CKW-07", async ({ ev, ok, saw, card, click, all, p }) => {
    const bad = "<img src=x onerror=window.hacked=1> [a](javascript:alert(1))"; await mk(ev, "Any task"); await saw(bad); ok((await card()).includes("<img src=x") && !(await p.$("#cues img, #cues a")), "a hostile subject is text"); for (const x of ["two\nlines", "a\u0000b"]) await saw(x); ok(await ev(() => CheckinDesktop.waiting()) === 1, "control characters, which the shell takes out, are refused here"); await ev(() => ACT["cue-close"]()); await saw("turned \u202e round"); ok(await ev(() => document.querySelector(".ckw-what").textContent) === "“turned round”", "direction characters are taken out"); await ev(() => ACT["cue-close"]()); await ev(() => window.__saw({ kind: "mail", title: "<img src=x onerror=window.hacked=1> again", reply: true, mins: 1 })); await settle(p);
    await click("A new task"); await p.keyboard.press("Enter"); await settle(p); ok(!(await ev(() => window.hacked)) && !(await p.$("#view img[src=x], a[href^='javascript']")), "nor does it run as a task"); const n = (await all()).length;
    await ev(() => { [null, 5, {}, { kind: "mail" }, { kind: "__proto__", title: "x" }, { kind: "mail", title: { a: 1 }, mins: "x" }, { kind: "mail", title: "y".repeat(1e5), mins: 1e99 }].forEach(x => window.__saw(x)); }); ok((await all()).length === n && await ev(() => CheckinDesktop.waiting()) <= 2, "odd events do no harm");
  });

  await T("CKW-09", async ({ p, ev, ok, saw, click, card }) => {
    /* Everything the browser holds: storage, every IndexedDB record, the app's data, the page's text. */
    const holds = () => ev(async () => {
      const parts = [JSON.stringify(Object.entries(localStorage)), JSON.stringify(Object.entries(sessionStorage)), JSON.stringify(S.settings), JSON.stringify(S.tasks), document.documentElement.innerHTML, JSON.stringify(window.__calls)];
      for (const d of await indexedDB.databases()) { const db = await new Promise((res, rej) => { const r = indexedDB.open(d.name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); for (const n of db.objectStoreNames) parts.push(JSON.stringify(await new Promise(res => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => res([]); }))); db.close(); }
      return parts.map((x, i) => (/zebra/i.test(x) ? ["local", "session", "settings", "tasks", "page", "calls"][i] || "db" : "")).filter(Boolean).join();
    });
    await mk(ev, "Any task"); await saw("Zebra matter"); ok(await holds() === "page", "while it waits, the title is on the card and nowhere else: " + await holds());
    for (const a of ["An update to a task", "A two-minute task", "Not a task"]) { if (await card() === "") await saw("Zebra " + a); await click(a); if (a === "An update to a task") await p.locator("#ckwList button").first().click(); await p.clock.runFor(8000); await settle(p); ok(await holds() === "", "after “" + a + "” it is gone: " + await holds()); }
    await saw("Zebra renamed"); await click("A new task"); await p.keyboard.press("Control+a"); await p.keyboard.type("My own words"); await p.keyboard.press("Enter"); await p.clock.runFor(8000); await settle(p); ok(await holds() === "" && await ev(() => Object.values(S.tasks).some(t => t.title === "My own words")), "a new task keeps only the name that was saved");
    await saw("Zebra unanswered"); await p.clock.setSystemTime(new Date("2026-11-17T09:00:00")); await ev(() => window.dispatchEvent(new Event("focus"))); await p.clock.runFor(400); ok(await holds() === "" && await ev(() => CheckinDesktop.waiting()) === 0, "the next day what was not answered is gone");
  });

  await T("CKW-08", async ({ ev, ok, go, p, calls }) => { await go("settings/focus"); ok(/A browser cannot see other programs/.test(await p.innerText("#view")) && !(await p.$("[data-act-change='ckw-kind']")) && (await calls()).length === 0, "in a browser: says so, and offers no switch"); }, { desk: "web" });
});
