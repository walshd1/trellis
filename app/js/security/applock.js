/* App lock (prefix lk, strings lock.*; CONTRACT.md "App lock", docs/SECURITY-MODEL.md "App lock"). Clean room from the
 * documented behaviour of Anytype's PIN lock: an optional PIN asked when the app opens and after a period of inactivity.
 *
 * Loaded on first use (Settings → General → App lock, the "Lock now" command, Ctrl+Shift+L) and at start when this device
 * has a lock: the inline check in index.html sets <html data-lk> before anything paints, its CSS hides every body child
 * but the lock screen, and render() / renderBody() (js/core/ui-base.js) draw nothing while the attribute is set. This file:
 *  - the lock screen (#appLock): a modal dialog with a label, a live status line, focus kept inside, RTL by inheritance;
 *  - while locked: the content containers are emptied (and kept empty: a MutationObserver), document.title is "Trellis",
 *    scheduled redraws are held (holdRender) and notifications carry no task text (js/tasks/reminders.js sysNotify,
 *    js/platform/platform.js; Web Push: setting or removing the lock re-sends the push subscription with private previews and
 *    updates the service worker's lock flag, js/platform/web-push-settings.js). Sync and backups keep running underneath;
 *  - idle lock (no pointer, key, wheel or touch input for the chosen minutes), lock when the page is hidden;
 *  - wrong attempts: lib/applock.js back-off, the counter stored with the lock record so a reload does not reset it;
 *  - forgotten PIN: after a warning, everything Trellis keeps on this device is erased (the apps' keychain entries,
 *    localStorage, sessionStorage, every IndexedDB database, the runtime caches) and the page reloads empty. Synced copies elsewhere are untouched;
 *  - Settings section "lock" (set, change, remove, idle minutes, lock when hidden, Lock now);
 *  - biometrics in the native shells only where a plugin is already installed (Capacitor NativeBiometric); none is today.
 * A PIN-only lock in a web page is a privacy screen, not encryption: see docs/SECURITY-MODEL.md.
 * API: AppLock = {lockNow(), lock(), unlock(secret) → Promise<"ok" | "wrong" | "wait">, fill(el), rec(), locked(), wipe(), key(e), test}
 * Tests: test/applock.test.js, test/applock.smoke.js (LK-xx). */
"use strict";
const AppLock = (() => {
  const W = globalThis; const D = document; const H = D.documentElement;
  const C = AppLockCore; // lib/applock.js, loaded first
  const T = (k, v) => L("lock." + k, v);
  const test = { wiped: 0 };
  let locked = false, release = null, obs = null, titleObs = null, parked = [], last = Date.now(), busy = false, mode = "enter", relabel = null;
  const read = () => { try { return C.norm(JSON.parse(localStorage.getItem(C.KEY) || "null")); } catch (e) { return null; } };
  const write = r => {
    try { if (r) localStorage.setItem(C.KEY, JSON.stringify(r)); else localStorage.removeItem(C.KEY); } catch (e) { /* storage blocked */ }
    try { W10IUI.pushPrefsSync(); } catch (e) { /* no Web Push here */ } // private push previews and the service worker's lock flag follow the lock
  };
  const CONTAINERS = ["#side", "#viewHead", "#viewBody", "#drawer", "#modalWrap", "#toasts", "#alerts", "#bulkbar", "#tabbar", "#topTitle"];
  /* "Trellis", or "Trellis — <workspace>" (js/projects/workspace-isolation.js fixTitle adds the workspace from its own title observer): accepting
     it keeps the two observers from undoing each other forever. */
  const neutral = () => { if (!/^Trellis( —|$)/.test(D.title)) D.title = "Trellis"; };
  const scrub = () => { parked.forEach(([, ph]) => { if (ph.firstChild) ph.textContent = ""; }); neutral(); };

  /* ---------------------------------------------------------------- locking */
  function lock() {
    if (!read()) { H.removeAttribute("data-lk"); return false; }
    if (locked) return true;
    locked = true; mode = "enter";
    try { const ae = D.activeElement; if (ae && ae !== D.body) ae.blur(); } catch (e) { /* */ }
    try { W9P.flush(); } catch (e) { /* pages not loaded */ }
    H.setAttribute("data-lk", "");
    try { release = holdRender(); } catch (e) { release = null; }
    /* Each content container leaves the document whole and an empty copy (same id and classes) takes its place: what was drawn
       is no longer in the DOM, code that holds the original keeps writing into a detached node, and observers bound to the
       originals (sidebar groups that re-insert themselves) see nothing to repair. Anything written into a copy is removed. */
    parked = CONTAINERS.map(s => D.querySelector(s)).filter(Boolean).map(el => { const ph = el.cloneNode(false); el.replaceWith(ph); return [el, ph]; });
    scrub();
    [...D.body.children].forEach(el => { if (el.id !== "appLock") el.inert = true; });
    obs = new MutationObserver(() => { if (locked) scrub(); });
    parked.forEach(([, ph]) => obs.observe(ph, { childList: true, subtree: true, characterData: true }));
    const tEl = D.querySelector("title"); if (tEl) { titleObs = new MutationObserver(() => { if (locked) neutral(); }); titleObs.observe(tEl, { childList: true, characterData: true, subtree: true }); }
    screen();
    let sig = T("locked"); relabel = setInterval(() => { const s = T("locked"); if (s !== sig) { sig = s; screen(true); } }, 1000); // the language catalogue arrives after start
    return true;
  }
  function open() {
    locked = false;
    if (obs) obs.disconnect(); if (titleObs) titleObs.disconnect(); obs = titleObs = null; clearInterval(relabel);
    const el = D.getElementById("appLock"); if (el) el.remove();
    parked.forEach(([orig, ph]) => { if (ph.isConnected) ph.replaceWith(orig); }); parked = [];
    [...D.body.children].forEach(x => { x.inert = false; });
    H.removeAttribute("data-lk"); last = Date.now();
    try { headKey = null; } catch (e) { /* */ }
    const r = release; release = null; if (r) r();
    try { render(); } catch (e) { console.error(e); }
  }
  /* The record went away while this page was locked: erased ("Forgot it?") or removed in another tab. Never open on that: this
     page still holds the library in memory. Reload instead, which starts from what storage now holds (R19-03). */
  const gone = () => { if (!test.noReload) location.reload(); return "wait"; };
  async function unlock(secret) {
    let r = read(); if (!r) return locked ? gone() : (open(), "ok");
    if (C.waitLeft(r, Date.now()) > 0) return "wait";
    /* counted as wrong before the slow check, so attempts made meanwhile (other tabs, parallel calls) see the wait (R19-08) */
    write(C.afterFail(r, Date.now()));
    const good = await C.verify(r, secret).catch(() => false);
    if (!good) return "wrong";
    write(C.afterOk(read() || r)); open(); return "ok";
  }
  /* "Lock now" locks every open tab of the app (idle and hidden locks stay per tab) */
  let bc = null; try { bc = new BroadcastChannel("trellis-lock"); bc.onmessage = m => { if (m.data === "lock") lock(); }; } catch (e) { /* no BroadcastChannel */ }
  function lockNow() {
    if (lock()) { try { bc.postMessage("lock"); } catch (e) { /* */ } return true; }
    toast(T("noPin")); try { go("settings/general"); } catch (e) { /* */ }
    return false;
  }

  /* ---------------------------------------------------------------- the lock screen */
  const fmtWait = ms => { const s = Math.ceil(ms / 1000); return s < 60 ? s + " s" : Math.ceil(s / 60) + " min"; };
  let tick = null;
  function status(msg, err) { const st = D.getElementById("lkSt"); if (st) { st.textContent = msg || ""; st.classList.toggle("lk-err", !!err); } }
  function waitStatus() {
    clearInterval(tick); const r = read(); const left = r ? C.waitLeft(r, Date.now()) : 0;
    const btn = D.getElementById("lkGo"); if (btn) btn.disabled = left > 0;
    if (left <= 0) return false;
    const show = () => { const l = C.waitLeft(read() || {}, Date.now()); if (l <= 0) { clearInterval(tick); status(""); const b = D.getElementById("lkGo"); if (b) b.disabled = false; return; } status(T("wait", { time: fmtWait(l) }), true); };
    show(); tick = setInterval(show, 1000); return true;
  }
  function bio() { try { const P = W.Capacitor && W.Capacitor.Plugins; return (P && P.NativeBiometric) || null; } catch (e) { return null; } }
  function screen(keep) {
    const r = read(); if (!r) return;
    let el = D.getElementById("appLock"); const prev = keep && el && D.getElementById("lkIn") ? D.getElementById("lkIn").value : "";
    if (!el) { el = D.createElement("div"); el.id = "appLock"; D.body.appendChild(el); }
    el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-labelledby", "lkT"); el.dir = H.dir || "auto";
    if (mode === "forgot") {
      el.setAttribute("aria-describedby", "lkWb");
      el.innerHTML = `<div class="lk-box"><h1 id="lkT">${esc(T("wipeT"))}</h1><p id="lkWb">${esc(T("wipeBody"))}</p>
        <div class="lk-row"><button type="button" class="btn" id="lkBack">${esc(L("common.cancel"))}</button><button type="button" class="btn danger" id="lkWipe">${esc(T("wipeGo"))}</button></div></div>`;
      D.getElementById("lkBack").onclick = () => { mode = "enter"; screen(); };
      D.getElementById("lkWipe").onclick = () => wipe();
      D.getElementById("lkBack").focus();
    } else {
      el.removeAttribute("aria-describedby");
      const pin = r.kind === "pin";
      el.innerHTML = `<form class="lk-box" id="lkForm" autocomplete="off" novalidate><div class="lk-ic" aria-hidden="true">🔒</div><h1 id="lkT">${esc(T("locked"))}</h1>
        <label for="lkIn">${esc(T(pin ? "enterPin" : "enterPass"))}</label>
        <input class="ctl" id="lkIn" type="password" ${pin ? 'inputmode="numeric" pattern="[0-9]*"' : ""} autocomplete="off" spellcheck="false" required aria-describedby="lkSt">
        <p id="lkSt" class="lk-st" role="status" aria-live="polite"></p>
        <div class="lk-row"><button type="submit" class="btn primary" id="lkGo">${esc(L("p2p.unlock"))}</button>${bio() ? `<button type="button" class="btn" id="lkBio">${esc(T("bio"))}</button>` : ""}</div>
        <button type="button" class="btn sm afp-ghost lk-forgot" id="lkForgot">${esc(T("forgot"))}</button></form>`;
      const inp = D.getElementById("lkIn"); inp.value = prev;
      D.getElementById("lkForm").addEventListener("submit", async e => {
        e.preventDefault(); e.stopPropagation(); if (busy) return; const v = inp.value; if (!v) return;
        busy = true; const res = await unlock(v); busy = false;
        if (res === "ok") return;
        inp.value = ""; inp.focus();
        if (!waitStatus()) status(T("wrong", { count: (read() || {}).fails || 0 }), true);
      });
      D.getElementById("lkForgot").onclick = () => { mode = "forgot"; screen(); };
      const b = D.getElementById("lkBio"); if (b) b.onclick = () => { const P = bio(); if (!P) return; Promise.resolve(P.verifyIdentity({ reason: T("locked"), title: "Trellis" })).then(() => { const r = read(); if (r) write(C.afterOk(r)); open(); }, () => {}); };
      waitStatus(); inp.focus();
    }
  }
  /* focus stays inside the lock screen; called by js/core/ui-base.js's window guard, which stops every app key listener while locked */
  function key(e) {
    if (!locked) return;
    const el = D.getElementById("appLock"); if (!el) return;
    e.stopImmediatePropagation(); // no shortcut of the app runs while locked
    if (e.key === "Escape") { e.preventDefault(); if (mode === "forgot") { mode = "enter"; screen(); } return; }
    if (e.key !== "Tab") { if (!el.contains(e.target)) { const i = D.getElementById("lkIn") || el.querySelector("button"); if (i) i.focus(); } return; }
    const f = [...el.querySelectorAll("button:not([disabled]),input")]; if (!f.length) return;
    const i = f.indexOf(D.activeElement); e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
  D.addEventListener("focusin", e => { if (!locked) return; const el = D.getElementById("appLock"); if (el && !el.contains(e.target)) { const i = D.getElementById("lkIn") || el.querySelector("button"); if (i) i.focus(); } }, true);

  /* ---------------------------------------------------------------- forgotten PIN: erase this device */
  async function wipe() {
    test.wiped++;
    const names = new Set(["trellis-web", "trellis-vault", "trellis-w7d-files", "trellis-afa", "trellis-dochist", "trellis-autobackup-v1", "w5b-obs", "trellis-lockflag"]);
    try { (await indexedDB.databases()).forEach(d => d && d.name && names.add(d.name)); } catch (e) { /* older browsers: the known names */ }
    try { await W.TrellisVault.wipeNative(); } catch (e) { /* the browser: no keychain (js/platform/platform.js in the apps) */ }
    neuter();
    try { localStorage.clear(); } catch (e) { /* */ }
    try { sessionStorage.clear(); } catch (e) { /* */ }
    await Promise.all([...names].map(n => new Promise(res => { try { const q = indexedDB.deleteDatabase(n); q.onsuccess = q.onerror = q.onblocked = () => res(); } catch (e) { res(); } })));
    try { for (const k of await caches.keys()) if (/^trellis-rt/.test(k)) await caches.delete(k); } catch (e) { /* no Cache API */ }
    if (!test.noReload) location.reload();
  }
  /* this page must not write anything back while it unloads (pagehide flushes, open IndexedDB connections) */
  function neuter() {
    const no = () => { throw new Error("wiped"); };
    try { Storage.prototype.setItem = function () {}; IDBObjectStore.prototype.put = no; IDBObjectStore.prototype.add = no; IDBFactory.prototype.open = no; } catch (e) { /* */ }
  }
  /* Another tab erased this device (localStorage.clear()): every tab, locked or not, writes nothing back from memory and reloads
     (R19-03, R19-11). The lock removed in another tab while this one is locked: this one reloads. */
  W.addEventListener("storage", e => {
    if (e.key === null) { test.remote = (test.remote || 0) + 1; neuter(); gone(); return; }
    if (!locked || e.key !== C.KEY || e.newValue) return;
    test.remote = (test.remote || 0) + 1;
    gone();
  });

  /* ---------------------------------------------------------------- idle and hidden */
  const touch = () => { last = Date.now(); };
  ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"].forEach(n => W.addEventListener(n, touch, { capture: true, passive: true }));
  setInterval(() => { if (locked) return; const r = read(); if (r && r.idle && Date.now() - last >= r.idle * 60000) lock(); }, 5000);
  D.addEventListener("visibilitychange", () => { if (D.visibilityState === "hidden" && !locked) { const r = read(); if (r && r.hide) lock(); } });

  /* ---------------------------------------------------------------- Settings → General → App lock */
  let msg = "", msgErr = false;
  const kindOf = f => (f.k && f.k.value === "pass" ? "pass" : "pin");
  const errOf = (kind, a, b) => { const c = C.check(kind, a); return c ? T(c === "pin" ? "errPin" : "errPass") : a !== b ? T("errMatch") : ""; };
  function setHTML() {
    const r = read(); const note = msg ? `<p class="lk-note ${msgErr ? "lk-err" : ""}" role="status">${esc(msg)}</p>` : "";
    const pw = (n, label, ac) => `<label>${esc(label)}<input class="ctl" type="password" name="${n}" autocomplete="${ac}" required></label>`;
    if (!r) return `<p class="muted">${esc(T("intro"))}</p><p class="muted lk-privacy">${esc(T("privacy"))}</p>${note}<form data-form="lk-on" autocomplete="off"><div class="fl-field" role="radiogroup" aria-label="${esc(T("title"))}"><label class="switch"><input type="radio" name="k" value="pin" checked><span>${esc(T("kindPin"))}</span></label><label class="switch"><input type="radio" name="k" value="pass"><span>${esc(T("kindPass"))}</span></label></div>
      <div class="fl-grid">${pw("a", T("new"), "new-password")}${pw("b", T("repeat"), "new-password")}</div><div class="fl-inline"><button type="submit" class="btn primary">${esc(T("turnOn"))}</button></div></form>`;
    const opt = m => `<option value="${m}" ${r.idle === m ? "selected" : ""}>${esc(m ? T("min", { count: m }) : L("ix.lit.never"))}</option>`;
    return `<p class="muted">${esc(T("intro"))}</p><p class="muted lk-privacy">${esc(T("privacy"))}</p><p>${esc(T("on"))}</p>${note}
      <div class="fl-grid"><label>${esc(T("idle"))}<select class="ctl" data-act-change="lk-idle">${C.IDLE_CHOICES.map(opt).join("")}</select></label></div>
      <label class="switch"><input type="checkbox" data-act-change="lk-hide" ${r.hide ? "checked" : ""}><span>${esc(T("hide"))}</span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="lk-now">${esc(T("now"))} <span class="muted">Ctrl+Shift+L</span></button></div>
      <form data-form="lk-chg" autocomplete="off"><div class="fl-grid">${pw("c", T("current"), "current-password")}${pw("a", T("new"), "new-password")}${pw("b", T("repeat"), "new-password")}</div>
      <div class="fl-field" role="radiogroup" aria-label="${esc(T("title"))}"><label class="switch"><input type="radio" name="k" value="pin" ${r.kind === "pin" ? "checked" : ""}><span>${esc(T("kindPin"))}</span></label><label class="switch"><input type="radio" name="k" value="pass" ${r.kind === "pass" ? "checked" : ""}><span>${esc(T("kindPass"))}</span></label></div>
      <div class="fl-inline"><button type="submit" class="btn">${esc(T("change"))}</button></div></form>
      <form data-form="lk-off" autocomplete="off"><div class="fl-grid">${pw("c", T("current"), "current-password")}</div><div class="fl-inline"><button type="submit" class="btn danger">${esc(T("remove"))}</button></div></form>`;
  }
  function fill(el) { el = el || D.getElementById("lkSet"); if (el) el.innerHTML = setHTML(); }
  const say = (m, err) => { msg = m; msgErr = !!err; fill(); setTimeout(() => { msg = ""; }, 0); };
  async function checkCur(f) {
    const r = read(); if (!r) return null;
    if (C.waitLeft(r, Date.now()) > 0) { say(T("wait", { time: fmtWait(C.waitLeft(r, Date.now())) }), true); return null; }
    write(C.afterFail(r, Date.now())); // counted first, as on the lock screen (R19-08)
    if (!(await C.verify(r, f.c.value))) { say(T("errWrong"), true); return null; }
    return C.afterOk(read() || r);
  }
  Object.assign(ACT, {
    "form:lk-on": async f => {
      if (read()) return fill(); // a lock set meanwhile (another tab): replacing it needs the current secret (lk-chg)
      const kind = kindOf(f); const e = errOf(kind, f.a.value, f.b.value); if (e) return say(e, true);
      const h = await C.hashSecret(f.a.value);
      if (read()) return fill();
      write(Object.assign({ v: 1, kind, idle: 5, hide: true, fails: 0, until: 0 }, h)); last = Date.now(); say(T("changed"));
    },
    "form:lk-chg": async f => {
      const kind = kindOf(f); const e = errOf(kind, f.a.value, f.b.value); if (e) return say(e, true);
      const r = await checkCur(f); if (!r) return;
      write(Object.assign(r, { kind }, await C.hashSecret(f.a.value))); say(T("changed"));
    },
    "form:lk-off": async f => { const r = await checkCur(f); if (!r) return; write(null); say(T("removed")); },
    "lk-idle": el => { const r = read(); if (!r) return; r.idle = +el.value; write(C.norm(r)); },
    "lk-hide": el => { const r = read(); if (!r) return; r.hide = !!el.checked; write(r); },
    "lk-now": () => lockNow(),
  });

  addStyle(`#appLock{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--bg);color:var(--fg)}
  #appLock .lk-box{display:flex;flex-direction:column;gap:10px;width:min(360px,100%);text-align:center}
  #appLock h1{font-size:1.3rem;margin:0}#appLock .lk-ic{font-size:2rem}#appLock .ctl{text-align:center;font-size:1.2rem;letter-spacing:.2em}
  #appLock .lk-row{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}#appLock .lk-st{min-height:1.4em;margin:0}
  .lk-err{color:var(--p1)}#appLock .lk-forgot{align-self:center}#appLock p{margin:0;text-align:start}`);
  return { lockNow, lock, unlock, fill, html: setHTML, wipe, rec: read, locked: () => locked, key, test };
})();
/* Locked at start: lock once every page script has run, so modules that keep a container they found at load keep the original. */
if (document.documentElement.hasAttribute("data-lk")) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => AppLock.lock()); else AppLock.lock(); }
