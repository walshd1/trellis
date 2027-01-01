/* App lock (js/security/applock.js, lib/applock.js, the start check in index.html), ids LK-xx; CONTRACT.md "App lock".
   Real keyboard and mouse, pinned clock (Playwright's fake clock for the idle lock and the back-off).
   Run: node app/test/applock.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
const { settle, until } = require("./wait-lib.js");
const H = harness("applock.smoke.js");
const { T } = H;
const SECRET = "Secret launch plan for Zanzibar";
const seed = ev => ev(t => { const x = createTask({ title: t, status: "next" }); go("next"); return x.id; }, SECRET);
const setPin = (ev, pin, o) => ev(async ([pin, o]) => { await appLock(); const h = await AppLockCore.hashSecret(pin); localStorage.setItem(AppLockCore.KEY, JSON.stringify(Object.assign({ v: 1, kind: "pin", idle: 5, hide: true, fails: 0, until: 0 }, h, o || {}))); }, [pin, o]);
/** What a person (or a screen reader) could get at while locked. */
const leak = ev => ev(t => { const html = document.body.innerHTML; return { dom: html.includes(t), title: document.title, lockScreen: !!document.getElementById("appLock"), attr: document.documentElement.hasAttribute("data-lk") }; }, SECRET);
const palette = async (p, text) => { await p.evaluate(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("Control+k"); await p.waitForTimeout(250); await p.keyboard.type(text, { delay: 10 }); await p.waitForTimeout(300); await p.keyboard.press("Enter"); await p.waitForTimeout(500); };
const unlockWith = async (p, pin) => { await p.fill("#lkIn", pin); await p.keyboard.press("Enter"); await p.waitForTimeout(1500); };
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 25000 });

H.run(async () => {
  /* LK-01: set a PIN in Settings → General → App lock (mismatch refused first), lock from the command palette; nothing of the
     content is in the DOM or the title; the lock screen is a labelled dialog that keeps focus; the PIN unlocks. */
  await T("LK-01", async ({ p, ev, ok, wait, go }) => {
    await seed(ev); await wait(300);
    await go("settings/general"); await wait(600);
    ok(await ev(() => !!document.querySelector('#lkSet form[data-form="lk-on"]')), "Settings → General shows the App lock section (loaded on first use)");
    await p.fill('#lkSet input[name="a"]', "2468"); await p.fill('#lkSet input[name="b"]', "2469"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]'); await wait(300);
    ok(/don't match/.test(await ev(() => document.querySelector("#lkSet").innerText)) && !(await ev(() => localStorage.getItem("trellis-lock-v1"))), "two different entries are refused, nothing stored");
    await p.fill('#lkSet input[name="a"]', "12"); await p.fill('#lkSet input[name="b"]', "12"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]'); await wait(300);
    ok(/4 to 12 digits/.test(await ev(() => document.querySelector("#lkSet").innerText)), "a too-short PIN is refused");
    await p.fill('#lkSet input[name="a"]', "2468"); await p.fill('#lkSet input[name="b"]', "2468"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]'); await wait(1500);
    const rec = await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")));
    ok(rec && rec.kdf.name === "PBKDF2" && rec.kdf.hash === "SHA-256" && rec.kdf.iter >= 310000 && rec.salt && rec.hash && !JSON.stringify(rec).includes("2468"), "the PIN is stored only as a PBKDF2-SHA256 hash with a salt: " + JSON.stringify(rec.kdf));
    ok(await ev(() => /App lock is on/.test(document.querySelector("#lkSet").innerText)), "the section now shows the lock as on");
    await go("next"); await wait(300);
    ok((await leak(ev)).dom, "the task is on screen before locking");
    await palette(p, "Lock now");
    const l = await leak(ev);
    ok(l.lockScreen && l.attr && !l.dom && l.title === "Trellis", "Lock now (palette): lock screen up, the task's text is not in the DOM, title is neutral: " + JSON.stringify(l));
    const a11y = await ev(() => { const d = document.getElementById("appLock"); const lab = document.querySelector('label[for="lkIn"]'); return { role: d.getAttribute("role"), modal: d.getAttribute("aria-modal"), labelled: document.getElementById(d.getAttribute("aria-labelledby")).textContent, label: lab && lab.textContent, focus: document.activeElement.id, others: [...document.body.children].filter(x => x.id !== "appLock" && x.tagName !== "SCRIPT" && x.tagName !== "STYLE").every(x => x.inert || getComputedStyle(x).display === "none") }; });
    ok(a11y.role === "dialog" && a11y.modal === "true" && a11y.labelled === "Trellis is locked" && a11y.label === "Enter your PIN" && a11y.focus === "lkIn" && a11y.others, "a labelled modal dialog with a labelled field that has focus; the rest is inert: " + JSON.stringify(a11y));
    for (let i = 0; i < 5; i++) await p.keyboard.press("Tab");
    await p.keyboard.press("Shift+Tab");
    ok(await ev(() => document.getElementById("appLock").contains(document.activeElement)), "Tab and Shift+Tab stay inside the lock screen");
    await p.keyboard.press("Control+k"); await wait(200);
    ok(!(await leak(ev)).dom && await ev(() => !document.querySelector("#modalWrap").innerHTML), "app shortcuts do nothing while locked");
    await ev(() => { createTask({ title: "Arrived by sync while locked", status: "next" }); scheduleRender(); render(); }); await wait(300);
    ok(await ev(() => !document.body.innerHTML.includes("Arrived by sync")), "records written while locked (background sync) are not drawn");
    await unlockWith(p, "2468");
    const u = await leak(ev);
    ok(!u.lockScreen && !u.attr && u.dom && await ev(() => document.body.innerHTML.includes("Arrived by sync")), "the PIN unlocks and everything is drawn again: " + JSON.stringify(u));
  });

  /* LK-02: idle lock with the fake clock; Ctrl+Shift+L; lock when the page is hidden. */
  await T("LK-02", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "1357", { idle: 1 }); await settle(p);
    await p.clock.fastForward(30000); await settle(p);
    ok(!(await leak(ev)).lockScreen, "not locked after 30 s idle (limit 1 minute)");
    await p.mouse.move(200, 200); await p.mouse.move(220, 210); await p.clock.fastForward(45000); await settle(p);
    ok(!(await leak(ev)).lockScreen, "input resets the idle timer");
    await p.clock.fastForward(20000); await settle(p);
    const l = await leak(ev);
    ok(l.lockScreen && !l.dom, "locked after a minute without input: " + JSON.stringify(l));
    await unlockWith(p, "1357");
    ok(!(await leak(ev)).lockScreen, "unlocked");
    await ev(() => { const r = JSON.parse(localStorage.getItem("trellis-lock-v1")); r.idle = 0; localStorage.setItem("trellis-lock-v1", JSON.stringify(r)); });
    await p.clock.fastForward(3600000); await settle(p);
    ok(!(await leak(ev)).lockScreen, "idle lock “Never”: still open an hour later");
    await p.keyboard.press("Control+Shift+L"); await settle(p);
    ok((await leak(ev)).lockScreen, "Ctrl+Shift+L locks");
    await unlockWith(p, "1357");
    await ev(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
    await settle(p);
    ok((await leak(ev)).lockScreen, "locks when the page is hidden");
  });

  /* LK-15 (pentest 1209): the idle lock must not wait for its 5 s tick (throttled or frozen in a background tab, a frozen page,
     the back/forward cache, a suspended app) nor a reload: coming back past the idle time locks at once, the first input
     after it locks instead of restarting the timer, and leaving into the back/forward cache locks first when "lock when
     hidden" is on. setSystemTime moves the clock without running any timer, like a frozen page. */
  await T("LK-15", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "1357", { idle: 1, hide: false }); await settle(p);
    const later = async ms => { const now = await ev(() => Date.now()); await p.clock.setSystemTime(now + ms); };
    await later(120000);
    await ev(() => { const e = new Event("pageshow"); Object.defineProperty(e, "persisted", { value: true }); window.dispatchEvent(e); });
    let l = await leak(ev); ok(l.lockScreen && !l.dom, "restored from the back/forward cache after the idle time: locked at once: " + JSON.stringify(l));
    await unlockWith(p, "1357");
    await later(120000);
    await ev(() => document.dispatchEvent(new Event("visibilitychange")));
    ok((await leak(ev)).lockScreen, "visible again after the idle time: locked at once");
    await unlockWith(p, "1357");
    await later(120000);
    await p.mouse.move(150, 150); await p.mouse.move(160, 170);
    ok((await leak(ev)).lockScreen, "the first input after the idle time locks instead of restarting the timer");
    await unlockWith(p, "1357");
    await later(20000); await p.mouse.move(100, 100);
    ok(!(await leak(ev)).lockScreen, "input within the idle time does not lock");
    await ev(() => { const r = JSON.parse(localStorage.getItem("trellis-lock-v1")); r.hide = true; localStorage.setItem("trellis-lock-v1", JSON.stringify(r)); window.dispatchEvent(new Event("pagehide")); });
    ok((await leak(ev)).lockScreen, "leaving the page with “lock when hidden” on locks before it goes into the back/forward cache");
  });

  /* LK-03: wrong PINs back off exponentially; the count and the wait survive a reload; the right PIN is refused while waiting. */
  await T("LK-03", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "9090"); await settle(p);
    await ev(() => AppLock.lockNow()); await settle(p);
    for (let i = 0; i < 3; i++) await unlockWith(p, "1111");
    ok(/3 failed attempts/.test(await ev(() => document.getElementById("lkSt").textContent)) && await ev(() => !document.getElementById("lkGo").disabled), "three wrong attempts: counted, no wait yet");
    await unlockWith(p, "1111");
    const st = await ev(() => ({ msg: document.getElementById("lkSt").textContent, dis: document.getElementById("lkGo").disabled, rec: JSON.parse(localStorage.getItem("trellis-lock-v1")) }));
    ok(/Try again in 1[0-5] s/.test(st.msg) && st.dis && st.rec.fails === 4 && st.rec.until > 0, "the fourth wrong attempt starts a 15 s wait, stored with the lock: " + JSON.stringify([st.msg, st.dis, st.rec.fails, st.rec.until]));
    await p.reload(); await ready(p); await settle(p);
    const st2 = await ev(() => ({ lock: !!document.getElementById("appLock"), msg: document.getElementById("lkSt").textContent, dis: document.getElementById("lkGo").disabled, fails: JSON.parse(localStorage.getItem("trellis-lock-v1")).fails }));
    ok(st2.lock && /Try again in/.test(st2.msg) && st2.dis && st2.fails === 4, "after a reload: still locked, still waiting, count kept: " + JSON.stringify(st2));
    ok(await ev(() => AppLock.unlock("9090")) === "wait" && (await leak(ev)).lockScreen, "the right PIN is not even checked during the wait");
    await p.clock.fastForward(20000); await settle(p);
    await unlockWith(p, "2222");
    const st3 = await ev(() => ({ msg: document.getElementById("lkSt").textContent, rec: JSON.parse(localStorage.getItem("trellis-lock-v1")) }));
    ok(st3.rec.fails === 5 && /Try again in (2[0-9]|30) s/.test(st3.msg), "the next wrong attempt doubles the wait (30 s): " + st3.msg);
    await p.clock.fastForward(31000); await settle(p);
    await unlockWith(p, "9090");
    ok(!(await leak(ev)).lockScreen && await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")).fails) === 0, "after the wait the right PIN unlocks and resets the count");
  });

  /* LK-04: lock on open: the page starts locked, nothing of the content is painted or in the title; a reminder fired while locked
     shows no task text; the lock screen follows the interface language and direction (Arabic, RTL). */
  await T("LK-04", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "4444");
    await p.reload(); await ready(p); await wait(800);
    const l = await leak(ev);
    ok(l.attr && l.lockScreen && !l.dom && l.title === "Trellis", "opens locked: the content was never drawn: " + JSON.stringify(l));
    const n = await ev(t => { const got = []; window.Notification = function (title, o) { got.push([title, o && o.body]); }; window.Notification.permission = "granted"; sysNotify(t, "Due 10:00 · " + t, "x"); return got; }, SECRET);
    ok(n.length === 1 && n[0][0] === "Trellis" && n[0][1] === "You have a reminder." && !JSON.stringify(n).includes("Zanzibar"), "a notification while locked carries no task text: " + JSON.stringify(n));
    await unlockWith(p, "4444");
    ok((await leak(ev)).dom, "unlocks after a fresh start");
    await ev(() => openModal("<h2>Still works</h2>")); await wait(200);
    ok(await ev(() => { const m = document.querySelector("#modalWrap .modal"); return !!m && m.offsetParent !== null && /Still works/.test(m.textContent); }), "dialogs open normally after a locked start (modules keep the real containers)");
    await ev(() => closeModal());
    await ev(() => { S.settings.language = "ar"; saveSettings(); render(); }); await wait(1500);
    await ev(() => AppLock.lockNow()); await wait(2000);
    const rtl = await ev(() => ({ dir: getComputedStyle(document.getElementById("appLock")).direction, h: document.getElementById("lkT").textContent, label: document.querySelector('label[for="lkIn"]').textContent }));
    ok(rtl.dir === "rtl" && rtl.h === "Trellis مقفل" && /PIN/.test(rtl.label), "the lock screen is translated and right-to-left: " + JSON.stringify(rtl));
  });

  /* LK-05: change and remove the PIN in Settings (the current PIN is required); without a lock the page opens unlocked. */
  await T("LK-05", async ({ p, ev, ok, wait, go }) => {
    await seed(ev); await setPin(ev, "5555");
    await go("settings/general"); await wait(500);
    await p.selectOption('#lkSet select[data-act-change="lk-idle"]', "15"); await wait(200);
    ok(await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")).idle) === 15, "idle minutes are chosen in Settings");
    await p.fill('#lkSet form[data-form="lk-chg"] input[name="c"]', "5555"); await p.fill('#lkSet form[data-form="lk-chg"] input[name="a"]', "my long passphrase"); await p.fill('#lkSet form[data-form="lk-chg"] input[name="b"]', "my long passphrase");
    await p.check('#lkSet form[data-form="lk-chg"] input[name="k"][value="pass"]'); await p.click('#lkSet form[data-form="lk-chg"] button[type="submit"]'); await wait(2500);
    ok(await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")).kind) === "pass" && await ev(() => AppLockCore.verify(JSON.parse(localStorage.getItem("trellis-lock-v1")), "my long passphrase")), "changed to a passphrase");
    await p.fill('#lkSet form[data-form="lk-off"] input[name="c"]', "5555"); await p.click('#lkSet form[data-form="lk-off"] button[type="submit"]'); await wait(1500);
    ok(/isn't right|is wrong/.test(await ev(() => document.querySelector("#lkSet").innerText)) && await ev(() => !!localStorage.getItem("trellis-lock-v1")), "removing needs the current secret");
    await p.fill('#lkSet form[data-form="lk-off"] input[name="c"]', "my long passphrase"); await p.click('#lkSet form[data-form="lk-off"] button[type="submit"]'); await wait(1500);
    ok(await ev(() => !localStorage.getItem("trellis-lock-v1") && /App lock removed/.test(document.querySelector("#lkSet").innerText)), "the lock is removed");
    await p.reload(); await ready(p); await wait(600);
    const l = await leak(ev);
    ok(!l.attr && !l.lockScreen, "the next start is not locked");
    await palette(p, "Lock now"); await wait(300);
    ok(!(await leak(ev)).lockScreen && /settings/.test(await ev(() => location.hash)), "Lock now without a PIN points to Settings instead of locking");
  });

  /* LK-06: forgotten PIN: a clear warning, then everything Trellis keeps on this device is erased and the page starts empty. */
  await T("LK-06", async ({ p, ev, ok }) => {
    await seed(ev); await setPin(ev, "6666"); await ev(() => localStorage.setItem("trellis-device-v1", JSON.stringify({ deviceName: "Mine" })));
    await ev(() => AppLock.lockNow()); await settle(p);
    await p.click("#lkForgot"); await settle(p);
    const w = await ev(() => ({ t: document.getElementById("lkT").textContent, b: document.getElementById("lkWb").textContent, focus: document.activeElement.id }));
    ok(/Erase this device's data/.test(w.t) && /sync server/.test(w.b) && /can't be undone/.test(w.b) && w.focus === "lkBack", "a clear warning first, focus on Cancel: " + w.b.slice(0, 80));
    await p.keyboard.press("Escape"); await settle(p);
    ok(await ev(() => !!document.getElementById("lkIn")), "Escape goes back to the PIN field");
    await p.click("#lkForgot"); await settle(p);
    await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.click("#lkWipe")]);
    await ready(p); await settle(p);
    const after = await ev(t => ({ lock: document.documentElement.hasAttribute("data-lk") || !!document.getElementById("appLock"), task: Object.values(S.tasks).some(x => x.title === t), rec: localStorage.getItem("trellis-lock-v1"), dev: (JSON.parse(localStorage.getItem("trellis-device-v1") || "{}")).deviceName || null }), SECRET);
    ok(!after.lock && !after.task && !after.rec && after.dev !== "Mine", "after the wipe: no lock, no data, device settings gone: " + JSON.stringify(after));
  });
  /* LK-07: biometrics only where a native plugin is already installed (none ships): no button in a browser; with a Capacitor
     NativeBiometric plugin present, a successful check unlocks and a failed one does not. */
  await T("LK-07", async ({ p, ev, ok }) => {
    await seed(ev); await setPin(ev, "7777");
    await ev(() => AppLock.lockNow()); await settle(p);
    ok(await ev(() => !document.getElementById("lkBio")), "a browser has no biometric button");
    await unlockWith(p, "7777");
    await ev(() => { window.__bio = false; window.Capacitor = { Plugins: { NativeBiometric: { verifyIdentity: () => (window.__bio ? Promise.resolve() : Promise.reject(new Error("no"))) } } }; AppLock.lockNow(); }); await settle(p);
    await p.click("#lkBio"); await settle(p);
    ok((await leak(ev)).lockScreen, "a failed biometric check leaves it locked");
    await ev(() => { window.__bio = true; }); await p.click("#lkBio"); await settle(p);
    ok(!(await leak(ev)).lockScreen, "a successful one unlocks");
  });
  /* LK-08 (R19-01): keyboard presets listen on window in the capture phase, ahead of the lock screen's listener: with the
     Todoist preset and a task open in the drawer, Delete on the lock screen's button trashed that task while locked. No app
     listener sees keys, clipboard events or drops while locked; the lock screen's own keys still work. */
  await T("LK-08", async ({ p, ev, ok }) => {
    const id = await seed(ev); await setPin(ev, "8080");
    await ev(id => { S.settings.keyPreset = "todoist"; saveSettings(); openDrawer(id); }, id); await settle(p);
    await ev(() => { window.__heard = []; ["copy", "paste", "drop", "keyup"].forEach(n => document.addEventListener(n, () => window.__heard.push(n), true)); });
    await ev(() => AppLock.lockNow()); await settle(p);
    await p.keyboard.press("Tab"); await settle(p);
    ok(await ev(() => document.activeElement.id === "lkGo"), "focus on the lock screen's Unlock button (not a text field)");
    for (const k of ["Delete", "e", "1", "Backspace"]) { await p.keyboard.press(k); await settle(p); }
    const t = await ev(id => ({ del: !!S.tasks[id].deletedAt, done: !!S.tasks[id].completedAt, prio: S.tasks[id].priority || 0 }), id);
    ok(!t.del && !t.done && !t.prio, "Delete / e / 1 on the lock screen did not trash, complete or re-prioritise the open task: " + JSON.stringify(t));
    await ev(() => { const b = document.getElementById("lkGo"); ["copy", "paste", "drop"].forEach(n => b.dispatchEvent(new Event(n, { bubbles: true }))); });
    ok(await ev(() => window.__heard.length === 0), "clipboard, drop and key-up events reach no app listener while locked: " + await ev(() => JSON.stringify(window.__heard)));
    await p.keyboard.press("Shift+Tab"); await settle(p);
    ok(await ev(() => document.activeElement.id === "lkIn"), "Tab / Shift+Tab still move inside the lock screen");
    await unlockWith(p, "8080");
    ok(!(await leak(ev)).lockScreen, "the PIN typed on the keyboard still unlocks");
    await ev(() => document.activeElement && document.activeElement.blur()); await p.keyboard.press("1"); await settle(p);
    ok(await ev(id => S.tasks[id].priority === 4, id), "after unlocking the preset's keys work again");
  });
  /* LK-09 (R19-03): a second tab of the app. Before: "Forgot it? → Erase" in one tab left the other tab locked with the whole
     library in memory, and any input opened it (no record = no lock). Now that tab reloads (and writes nothing back), so it shows
     what storage holds: nothing. Also: a tab opened before the lock was set picks the lock up, and Lock now locks every tab. */
  await T("LK-09", async ({ p, ev, ok, wait }) => {
    await seed(ev); await wait(300);
    const b = await p.context().newPage(); b.errs = []; b.on("pageerror", e => b.errs.push(e.message));
    await b.route(/^https?:\/\//, r => r.abort()); await b.goto(p.url()); await ready(b); await b.waitForTimeout(800);
    ok(await b.evaluate(t => document.body.innerHTML.includes(t), SECRET) && !(await b.evaluate(() => typeof AppLock !== "undefined")), "tab B is open, without a lock (the lock code is not loaded)");
    await setPin(ev, "1212"); await wait(1500);
    ok(await b.evaluate(() => typeof AppLock !== "undefined"), "setting a lock in tab A loads the lock in tab B (its idle and hidden locks now run)");
    await ev(() => AppLock.lockNow()); await wait(500);
    ok(await b.evaluate(t => !!document.getElementById("appLock") && !document.body.innerHTML.includes(t), SECRET), "Lock now in tab A locks tab B too");
    await p.reload(); await ready(p); await wait(800);
    ok(await ev(() => !!document.getElementById("appLock")), "tab A starts locked");
    await p.click("#lkForgot"); await wait(200);
    await Promise.all([p.waitForNavigation({ timeout: 15000 }), b.waitForNavigation({ timeout: 15000 }), p.click("#lkWipe")]);
    await ready(p); await ready(b); await b.waitForTimeout(800);
    const s = await b.evaluate(t => ({ lock: !!document.getElementById("appLock"), mem: Object.values(S.tasks).some(x => x.title === t), dom: document.body.innerHTML.includes(t) }), SECRET);
    ok(!s.mem && !s.dom, "erasing in tab A reloads tab B: the library it held in memory is gone, not shown: " + JSON.stringify(s));
    ok(await ev(t => !Object.values(S.tasks).some(x => x.title === t) && !localStorage.getItem("trellis-lock-v1"), SECRET), "and tab B wrote nothing back: storage stays erased");
    await b.close();
    /* the record removed while locked (no storage event, e.g. cleared by hand): a guess still does not open the page */
    await seed(ev); await setPin(ev, "3434"); await ev(() => AppLock.lockNow()); await wait(300);
    await ev(() => { AppLock.test.noReload = true; localStorage.removeItem("trellis-lock-v1"); });
    ok(await ev(() => AppLock.unlock("0000")) === "wait" && (await leak(ev)).lockScreen && !(await leak(ev)).dom, "unlock without a record while locked does not open the page (it reloads)");
  });
  /* LK-11 (R19-08): the back-off was checked before the slow PBKDF2 check and the wrong attempt written after it, so attempts
     made in parallel (several tabs, or calls at once) were all checked: N tabs gave N guesses per wait. An attempt is now
     counted before it is checked; after the free attempts, of five made at once only one is checked. The right PIN still
     unlocks and resets the count. */
  await T("LK-11", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "6060"); await ev(() => AppLock.lockNow()); await settle(p);
    const first = await ev(() => Promise.all(["1", "2", "3"].map(x => AppLock.unlock(x))));
    const burst = await ev(() => Promise.all(["4", "5", "6", "7", "8"].map(x => AppLock.unlock(x))));
    const rec = await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")));
    ok(first.join() === "wrong,wrong,wrong" && burst.filter(x => x === "wrong").length === 1 && burst.filter(x => x === "wait").length === 4 && rec.fails === 4,
      "three free attempts, then one of five parallel attempts is checked, four wait: " + JSON.stringify([first, burst, rec.fails]));
    await p.clock.fastForward(16000); await settle(p);
    ok(await ev(() => AppLock.unlock("6060")) === "ok" && await ev(() => JSON.parse(localStorage.getItem("trellis-lock-v1")).fails) === 0 && !(await leak(ev)).lockScreen, "after the wait the right PIN unlocks and the count is reset");
  });
  /* LK-12 (R19-11): "Forgot it? → Erase" in one tab while another tab is unlocked (its owner unlocked it earlier). That tab
     kept the library in memory and wrote it back into the erased storage. Every tab, locked or not, now stops writing and
     reloads on an erase. */
  await T("LK-12", async ({ p, ev, ok }) => {
    await seed(ev); await setPin(ev, "7171"); await settle(p);
    await ev(() => store.flush && store.flush()); // the task is written before tab B loads (B missed it now and then)
    const b = await p.context().newPage(); b.errs = []; b.on("pageerror", e => b.errs.push(e.message));
    await b.route(/^https?:\/\//, r => r.abort()); await b.goto(p.url()); await ready(b); await b.waitForTimeout(800);
    // the PIN check is 600,000 rounds of PBKDF2: wait for the unlocked library, not a fixed time (it failed under load)
    await b.fill("#lkIn", "7171"); await b.keyboard.press("Enter");
    const opened = await until(b, t => !document.getElementById("appLock") && document.body.innerHTML.includes(t), SECRET);
    ok(opened, "tab B is unlocked and shows the library" + (opened ? "" : ": " + JSON.stringify(await b.evaluate(() => ({ screen: !!document.getElementById("appLock"), input: (document.getElementById("lkIn") || {}).value, status: (document.querySelector("#appLock [role=status], #appLock .lk-msg") || {}).textContent, rec: localStorage.getItem("trellis-lock-v1") && JSON.parse(localStorage.getItem("trellis-lock-v1")).fails, locked: typeof AppLock !== "undefined" && AppLock.locked() })))));
    await ev(() => AppLock.lockNow()); await settle(p);
    await b.evaluate(() => AppLock.unlock("7171")); // Lock now locked B too: its owner unlocks it again
    ok(await until(b, () => !AppLock.locked()), "tab B unlocked again");
    await p.click("#lkForgot"); await settle(p);
    await Promise.all([p.waitForNavigation({ timeout: 15000 }), b.waitForNavigation({ timeout: 15000 }), p.click("#lkWipe")]);
    await ready(p); await ready(b); await b.waitForTimeout(800);
    // tab B may try to save what it held (an edit, a sync): nothing of it may come back
    await b.evaluate(() => { try { saveSettings(); } catch (e) { /* */ } }); await b.waitForTimeout(500);
    const s = await b.evaluate(t => ({ mem: Object.values(S.tasks).some(x => x.title === t), lock: localStorage.getItem("trellis-lock-v1") }), SECRET);
    ok(!s.mem && !s.lock, "the unlocked tab reloaded empty: " + JSON.stringify(s));
    await b.close();
    await p.reload(); await ready(p); await settle(p);
    ok(await ev(t => !Object.values(S.tasks).some(x => x.title === t), SECRET), "and storage stays erased after both tabs");
  });
  /* LK-13 (owner decisions 1–2): the section says the lock is a privacy screen (no encryption at rest; sync and backups keep
     running); setting the lock re-sends this device's push subscription with private previews and sets the service worker's
     lock flag; removing it undoes both. */
  await T("LK-13", async ({ p, ev, ok, wait, go }) => {
    await ev(() => {
      window.__push = [];
      const sub = { endpoint: "https://push.example/dev1", toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "p", auth: "a" } }; } };
      W10IUI.env = { supported: () => true, permission: () => "granted", requestPermission: () => Promise.resolve("granted"), registration: () => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(sub) } }) };
      W10IUI.test.server = { base: "https://srv.example", token: "tok" };
      W10IUI.fetch = (url, init) => { window.__push.push({ url, body: init.body ? JSON.parse(init.body) : null }); return Promise.resolve({ ok: true, status: 201, text: async () => JSON.stringify(Promise.resolve({ id: "s1", subscriptions: [] }) )}); };
      TrellisStorage.meta.set("w10iPush", { endpoint: sub.endpoint, id: "s1", at: Date.now(), prefs: W10IUI.pushPrefs() });
    });
    await go("settings/general"); await wait(600);
    ok(/doesn't encrypt/.test(await ev(() => document.querySelector("#lkSet .lk-privacy").innerText)) && /Sync and backups keep running/.test(await ev(() => document.querySelector("#lkSet").innerText)), "the App lock section says it hides the app but doesn't encrypt data on disk, and that sync and backups keep running");
    await p.fill('#lkSet input[name="a"]', "2468"); await p.fill('#lkSet input[name="b"]', "2468"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]'); await wait(1800);
    const on = await ev(async () => ({ calls: window.__push.slice(), flag: await W10I.lockFlag(), privacy: !!document.querySelector("#lkSet .lk-privacy") }));
    const last = on.calls.filter(c => /\/v1\/push\/subscriptions$/.test(c.url)).at(-1);
    ok(last && last.body.prefs.private === true && last.body.labels.private === "You have a reminder." && last.body.subscription.endpoint === "https://push.example/dev1", "setting the lock re-sends the subscription with private previews and the generic words: " + JSON.stringify(last && last.body.prefs));
    ok(on.flag && on.flag.locked === true && on.flag.text === "You have a reminder." && on.privacy, "the service worker's lock flag is set (IndexedDB), and the line shows while the lock is on");
    await p.fill('#lkSet form[data-form="lk-off"] input[name="c"]', "2468"); await p.click('#lkSet form[data-form="lk-off"] button[type="submit"]'); await wait(1800);
    const off = await ev(async () => ({ calls: window.__push.slice(), flag: await W10I.lockFlag() }));
    const last2 = off.calls.filter(c => /\/v1\/push\/subscriptions$/.test(c.url)).at(-1);
    ok(off.calls.length > on.calls.length && !("private" in last2.body.prefs) && off.flag && off.flag.locked === false, "removing the lock re-sends it without private previews and clears the flag");
  });
  /* LK-14 (review fixes): private previews go to every server the subscription is on (not the current workspace's server),
     the lock flag is written first every time, and a lock set while a request is out is sent again. */
  await T("LK-14", async ({ ev, ok, wait }) => {
    await ev(async () => {
      window.__push = []; window.__slow = 0;
      const sub = { endpoint: "https://push.example/dev2", toJSON() { return { endpoint: this.endpoint, keys: { p256dh: "p", auth: "a" } }; } };
      W10IUI.env = { supported: () => true, permission: () => "granted", requestPermission: () => Promise.resolve("granted"), registration: () => Promise.resolve({ pushManager: { getSubscription: () => Promise.resolve(sub) } }) };
      W10IUI.test.server = { base: "https://current.example", token: "tok-current" }; // the open workspace now uses another server
      W10IUI.fetch = async (url, init) => { window.__push.push({ url, auth: init.headers.Authorization, body: init.body ? JSON.parse(init.body) : null }); if (window.__gate) await window.__gate; return { ok: true, status: 201, text: async () => JSON.stringify(({ id: "s1", subscriptions: [] }) )}; };
      // registered on server A (default workspace) and server B (workspace w2)
      const raw = JSON.parse(localStorage.getItem("trellis-device-v1") || "{}"); raw.w5dServer = { url: "https://a.example" }; raw["ws:w2:w5dServer"] = { url: "https://b.example" }; localStorage.setItem("trellis-device-v1", JSON.stringify(raw)); TrellisStorage.meta._replace(raw);
      await TrellisVault.set("meta:w5dServer#token", "tok-a"); await TrellisVault.set("meta:ws:w2:w5dServer#token", "tok-b");
      const prefs = W10IUI.pushPrefs();
      TrellisStorage.meta.set("w10iPush", { endpoint: sub.endpoint, id: "s1", at: Date.now(), prefs, servers: [{ base: "https://a.example", ws: "", prefs }, { base: "https://b.example", ws: "ws:w2:", prefs }] });
      await W10I.lockFlag({ locked: true, text: "stale" }); // a stale flag: the next sync rewrites it even when nothing else changed
      await W10IUI.pushPrefsSync();
    });
    ok(await ev(async () => (await W10I.lockFlag()).locked === false && window.__push.length === 0), "nothing changed: no request, but the lock flag is rewritten first");
    const r = await ev(async () => {
      let open; window.__gate = new Promise(r => { open = r; }); // the first request is held until the lock is gone
      const L = await appLock(); const h = await AppLockCore.hashSecret("1357");
      localStorage.setItem(AppLockCore.KEY, JSON.stringify(Object.assign({ v: 1, kind: "pin", idle: 5, hide: false, fails: 0, until: 0 }, h)));
      const p = W10IUI.pushPrefsSync();
      // wait until the first request is actually out (a fixed 100 ms was not always enough on a busy machine: the lock was
      // then removed before anything was sent, and no request carried the private preference), then remove the lock
      for (let i = 0; i < 1000 && !window.__push.length; i++) await new Promise(r => setTimeout(r, 10));
      localStorage.removeItem(AppLockCore.KEY); open(); // removed while the first request is out
      await p; void L;
      return { calls: window.__push.map(c => [c.url.replace(/\/v1.*/, ""), c.auth, !!c.body.prefs.private]), flag: await W10I.lockFlag(), stored: TrellisStorage.meta.get("w10iPush").servers.map(s => !!s.prefs.private) };
    });
    ok(r.calls.slice(0, 2).every(c => c[2]) && r.calls.some(c => c[0] === "https://a.example" && c[1] === "Bearer tok-a") && r.calls.some(c => c[0] === "https://b.example" && c[1] === "Bearer tok-b") && !r.calls.some(c => c[0] === "https://current.example"), "both registered servers get the private preference with their own token, not the current workspace's server: " + JSON.stringify(r.calls));
    ok(r.calls.length === 4 && r.calls.slice(2).every(c => !c[2]) && r.flag.locked === false && r.stored.every(x => !x), "the lock removed while sending: the flag and both servers are updated again");
  });
  /* LK-10 (R19-04): a "Turn on" form still on screen after a lock was set elsewhere (another tab) must not replace that lock
     without its secret. */
  await T("LK-10", async ({ p, ev, ok, go }) => {
    await go("settings/general"); await settle(p);
    ok(await ev(() => !!document.querySelector('#lkSet form[data-form="lk-on"]')), "the Turn on form is shown (no lock yet)");
    await setPin(ev, "4545"); // set in another tab
    await p.fill('#lkSet input[name="a"]', "9999"); await p.fill('#lkSet input[name="b"]', "9999"); await p.click('#lkSet form[data-form="lk-on"] button[type="submit"]'); await settle(p);
    const r = await ev(async () => { const rec = JSON.parse(localStorage.getItem("trellis-lock-v1")); return { old: await AppLockCore.verify(rec, "4545"), neu: await AppLockCore.verify(rec, "9999"), chg: !!document.querySelector('#lkSet form[data-form="lk-chg"]') }; });
    ok(r.old && !r.neu && r.chg, "the existing lock is kept and the section now shows Change (current secret required): " + JSON.stringify(r));
  });
});
