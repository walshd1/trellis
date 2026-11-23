/* App lock (js/security/applock.js, lib/applock.js, the start check in index.html), ids LK-xx; CONTRACT.md "App lock".
   Real keyboard and mouse, pinned clock (Playwright's fake clock for the idle lock and the back-off).
   Run: NODE_PATH=/opt/node22/lib/node_modules node test/applock.smoke.js */
"use strict";
const { harness } = require("./docs-lib");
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
    await seed(ev); await setPin(ev, "1357", { idle: 1 }); await wait(200);
    await p.clock.fastForward(30000); await wait(200);
    ok(!(await leak(ev)).lockScreen, "not locked after 30 s idle (limit 1 minute)");
    await p.mouse.move(200, 200); await p.mouse.move(220, 210); await p.clock.fastForward(45000); await wait(200);
    ok(!(await leak(ev)).lockScreen, "input resets the idle timer");
    await p.clock.fastForward(20000); await wait(300);
    const l = await leak(ev);
    ok(l.lockScreen && !l.dom, "locked after a minute without input: " + JSON.stringify(l));
    await unlockWith(p, "1357");
    ok(!(await leak(ev)).lockScreen, "unlocked");
    await ev(() => { const r = JSON.parse(localStorage.getItem("trellis-lock-v1")); r.idle = 0; localStorage.setItem("trellis-lock-v1", JSON.stringify(r)); });
    await p.clock.fastForward(3600000); await wait(200);
    ok(!(await leak(ev)).lockScreen, "idle lock “Never”: still open an hour later");
    await p.keyboard.press("Control+Shift+L"); await wait(300);
    ok((await leak(ev)).lockScreen, "Ctrl+Shift+L locks");
    await unlockWith(p, "1357");
    await ev(() => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" }); document.dispatchEvent(new Event("visibilitychange")); });
    await wait(200);
    ok((await leak(ev)).lockScreen, "locks when the page is hidden");
  });

  /* LK-03: wrong PINs back off exponentially; the count and the wait survive a reload; the right PIN is refused while waiting. */
  await T("LK-03", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "9090"); await wait(200);
    await ev(() => AppLock.lockNow()); await wait(300);
    for (let i = 0; i < 3; i++) await unlockWith(p, "1111");
    ok(/3 failed attempts/.test(await ev(() => document.getElementById("lkSt").textContent)) && await ev(() => !document.getElementById("lkGo").disabled), "three wrong attempts: counted, no wait yet");
    await unlockWith(p, "1111");
    const st = await ev(() => ({ msg: document.getElementById("lkSt").textContent, dis: document.getElementById("lkGo").disabled, rec: JSON.parse(localStorage.getItem("trellis-lock-v1")) }));
    ok(/Try again in 1[0-5] s/.test(st.msg) && st.dis && st.rec.fails === 4 && st.rec.until > 0, "the fourth wrong attempt starts a 15 s wait, stored with the lock: " + JSON.stringify([st.msg, st.dis, st.rec.fails, st.rec.until]));
    await p.reload(); await ready(p); await wait(800);
    const st2 = await ev(() => ({ lock: !!document.getElementById("appLock"), msg: document.getElementById("lkSt").textContent, dis: document.getElementById("lkGo").disabled, fails: JSON.parse(localStorage.getItem("trellis-lock-v1")).fails }));
    ok(st2.lock && /Try again in/.test(st2.msg) && st2.dis && st2.fails === 4, "after a reload: still locked, still waiting, count kept: " + JSON.stringify(st2));
    ok(await ev(() => AppLock.unlock("9090")) === "wait" && (await leak(ev)).lockScreen, "the right PIN is not even checked during the wait");
    await p.clock.fastForward(20000); await wait(1200);
    await unlockWith(p, "2222");
    const st3 = await ev(() => ({ msg: document.getElementById("lkSt").textContent, rec: JSON.parse(localStorage.getItem("trellis-lock-v1")) }));
    ok(st3.rec.fails === 5 && /Try again in (2[0-9]|30) s/.test(st3.msg), "the next wrong attempt doubles the wait (30 s): " + st3.msg);
    await p.clock.fastForward(31000); await wait(1200);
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
  await T("LK-06", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "6666"); await ev(() => localStorage.setItem("trellis-device-v1", JSON.stringify({ deviceName: "Mine" })));
    await ev(() => AppLock.lockNow()); await wait(300);
    await p.click("#lkForgot"); await wait(200);
    const w = await ev(() => ({ t: document.getElementById("lkT").textContent, b: document.getElementById("lkWb").textContent, focus: document.activeElement.id }));
    ok(/Erase this device's data/.test(w.t) && /sync server/.test(w.b) && /can't be undone/.test(w.b) && w.focus === "lkBack", "a clear warning first, focus on Cancel: " + w.b.slice(0, 80));
    await p.keyboard.press("Escape"); await wait(200);
    ok(await ev(() => !!document.getElementById("lkIn")), "Escape goes back to the PIN field");
    await p.click("#lkForgot"); await wait(200);
    await Promise.all([p.waitForNavigation({ timeout: 15000 }), p.click("#lkWipe")]);
    await ready(p); await wait(800);
    const after = await ev(t => ({ lock: document.documentElement.hasAttribute("data-lk") || !!document.getElementById("appLock"), task: Object.values(S.tasks).some(x => x.title === t), rec: localStorage.getItem("trellis-lock-v1"), dev: (JSON.parse(localStorage.getItem("trellis-device-v1") || "{}")).deviceName || null }), SECRET);
    ok(!after.lock && !after.task && !after.rec && after.dev !== "Mine", "after the wipe: no lock, no data, device settings gone: " + JSON.stringify(after));
  });
  /* LK-07: biometrics only where a native plugin is already installed (none ships): no button in a browser; with a Capacitor
     NativeBiometric plugin present, a successful check unlocks and a failed one does not. */
  await T("LK-07", async ({ p, ev, ok, wait }) => {
    await seed(ev); await setPin(ev, "7777");
    await ev(() => AppLock.lockNow()); await wait(300);
    ok(await ev(() => !document.getElementById("lkBio")), "a browser has no biometric button");
    await unlockWith(p, "7777");
    await ev(() => { window.__bio = false; window.Capacitor = { Plugins: { NativeBiometric: { verifyIdentity: () => (window.__bio ? Promise.resolve() : Promise.reject(new Error("no"))) } } }; AppLock.lockNow(); }); await wait(300);
    await p.click("#lkBio"); await wait(300);
    ok((await leak(ev)).lockScreen, "a failed biometric check leaves it locked");
    await ev(() => { window.__bio = true; }); await p.click("#lkBio"); await wait(300);
    ok(!(await leak(ev)).lockScreen, "a successful one unlocks");
  });
});
