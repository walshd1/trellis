/* Trellis UI shell, part 4 of 9, the render loop (render, scheduleRender, holdRender, withoutRender, invalidateHeader,
 * renderSideSoon) and the app-lock bootstrap: while <html data-lk> is set, capture listeners keep keys, the clipboard and
 * drops from every app listener, so this file must keep its place before js/tasks/key-presets.js (R19-01).
 * Fires render:guard, render:before, render:after, render:end. Settings section: App lock.
 * Loaded by a classic script tag in index.html after js/core/ui-helpers.js. Tests: test/ui-flows.smoke.js,
 * test/redteam-client.smoke.js, test/globals.smoke.js. */
"use strict";
/* ---------- render loop ---------- */
let rq = false, bodyDeferred = false, headKey = null, renderOff = 0, viewTitle = ""; // viewTitle: the page title the body was last drawn with (listOpen)
/** The next renderBody redraws the header (its cache key no longer matches). */
const invalidateHeader = () => { headKey = null; };
/** Runs fn() with renderBody and refreshSettings doing nothing (calls dropped, not deferred; render itself still runs). */
const withoutRender = fn => { renderOff++; try { return fn(); } finally { renderOff--; } };
/* Sidebar after the view (wave 12 item 6): with a large library the sidebar (counts over every task) costs as much
   as the list itself, so once a sidebar render took more than SIDE_SLOW_MS the view is drawn first and the sidebar right after
   that frame. Small libraries keep the synchronous sidebar. */
const SIDE_SLOW_MS = 40; let sideMs = 0, sideLater = false;
function renderSideNow() { const t0 = performance.now(); renderSide(); sideMs = performance.now() - t0; }
/** Redraw the sidebar now, or, when the last redraw was slow (over SIDE_SLOW_MS), once on the next frame. */
function renderSideSoon() {
  if (sideMs <= SIDE_SLOW_MS) { renderSideNow(); return; }
  if (sideLater) return; sideLater = true;
  requestAnimationFrame(() => setTimeout(() => { sideLater = false; renderSideNow(); }, 0));
}
let renderHolds = 0, renderHeldWant = false;
/** Render on the next animation frame (once however often it is asked); while renders are held, only note that one is
 * wanted. */
function scheduleRender() { if (renderHolds) { renderHeldWant = true; return; } if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; if (renderHolds) renderHeldWant = true; else render(); }); }
/* Bulk writers (js/io/import-ui.js applyPlanAsync, Taskwarrior round-2 bug 11): hold the redraws their writes ask for while
   they work slice by slice; the returned release() draws once if one was asked for meanwhile. */
function holdRender() { renderHolds++; let on = true; return () => { if (!on) return; on = false; if (--renderHolds === 0 && renderHeldWant) { renderHeldWant = false; scheduleRender(); } }; }
/* A press holds the redraws asked for meanwhile (a sync, a file that loads): one that replaced the pressed button before the release
   lost the click. It ends with the click, just after a release without one, with a drag or a cancelled press, or after 0.6 s. */
{
  let free = null, t = 0; const end = () => { clearTimeout(t); if (free) free(); free = null; }, on = (n, f) => addEventListener(n, f, true);
  on("pointerdown", () => { end(); free = holdRender(); t = setTimeout(end, 600); });
  on("pointerup", () => { if (free) { clearTimeout(t); t = setTimeout(end, 50); } });
  ["click", "pointercancel", "dragstart"].forEach(n => on(n, end));
  on("blur", e => { if (e.target === window) end(); }); // the window's own; a field left by the press is not the end of it
}
/** Focus inside el counts as typing: a text field or contenteditable, else any of TYPING_TARGETS (fns(el, activeElement) → true; push order). */
const TYPING_TARGETS = [];
function typingIn(el) { const ae = document.activeElement; if (ae && el.contains(ae) && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !["checkbox", "radio", "file", "button"].includes(ae.type))) return true; return TYPING_TARGETS.some(f => { try { return !!f(el, ae); } catch (e) { console.error(e); return false; } }); } // contenteditable: rich notes editor (js/tasks/rich-text-editor.js)
/* App lock: js/security/applock.js, on first use or at start when index.html found a lock. Nothing is drawn while <html data-lk>. */
const isLocked = () => document.documentElement.hasAttribute("data-lk");
let lkP = null;
/* locked: keys, clipboard and drops reach no app listener; runs before key-presets.js (R19-01) */
["keydown", "keyup", "keypress", "copy", "cut", "paste", "dragover", "drop"].forEach(n => window.addEventListener(n, e => { if (!isLocked()) return; e.stopImmediatePropagation(); if (n[0] === "d") e.preventDefault(); else if (n === "keydown") try { AppLock.key(e); } catch (x) { /* not loaded yet */ } }, true));
/** Load the encryption-at-rest code (js/core/storage.js loadAtRest), then lib/applock.js and js/security/applock.js once,
 * in order; resolves to AppLock (a failed load rejects and lets the next call try again). */
const appLock = () => lkP || (lkP = ["lib/applock.js", "js/security/applock.js"].reduce((p, src) => p.then(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { lkP = null; rej(Error(src)); }; document.head.appendChild(s); })), TrellisStorage.loadAtRest().catch(String)).then(() => AppLock));
if (isLocked()) appLock();
/** Encryption of this device's data is asked for until there is an answer (js/security/atrest-setup.js) → resolves with it.
 * Not under browser automation unless the test asks for it, like the quick tour. */
const atRestAsk = () => ((navigator.webdriver && !window.ATREST_ASK_AUTO) || lsGetJSON("trellis-atrest-ask-v1", 0) ? Promise.resolve() : lzJS("security/atrest-setup").then(() => AtRestSetup.ask()).catch(String));
window.addEventListener("storage", e => { if (e.key === "trellis-lock-v1" && e.newValue && !lkP) appLock(); }); // a lock set in another tab
// back from the back/forward cache, which gets no storage events: a lock set meanwhile is loaded, and locks when hidden counts
window.addEventListener("pageshow", e => { let set = false; try { set = !!localStorage.getItem("trellis-lock-v1"); } catch (x) { /* */ } if (e.persisted && set && !lkP) appLock().then(A => { const r = A.rec(); if (r && r.hide) A.lock(); }, String); });
// (a failed load, e.g. the server that serves the page is down, leaves the section empty and the next render tries again: no unhandled rejection)
SETTINGS_SECTIONS.push({ id: "lock", title: () => L("lock.title"), html: () => { let h = ""; try { h = AppLock.html(); } catch (e) { appLock().then(A => A.fill(), String); } return `<div id="lkSet">${h}</div>`; } });
PALETTE_PROVIDERS.push(() => [{ group: "Commands", label: () => L("lock.now"), hint: "Ctrl+Shift+L", run: () => setTimeout(() => appLock().then(A => A.lockNow()), 0) }]);
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === "KeyL" && !e.defaultPrevented) { e.preventDefault(); appLock().then(A => A.lockNow()); } });
/* Hooks.ask("render:guard") (false: skip the render), then "render:before" / "render:after" first and last in the render, locked
   or not (js/i18n/languages.js: the language follows the settings, then the shell is translated), then "render:end", also
   after a skipped render (CONTRACT.md section 5). */
function render() { return RenderPass.pass(() => { // the render pass (js/core/core.js RenderPass) around every hook
  const g = {}; // g.error: a guard that failed, thrown before "render:end" as before
  if (Hooks.ask("render:guard", g)) renderNow(); else if (g.error) throw g.error;
  Hooks.emit("render:end");
}); }
/** One full render between render:before and render:after: unless the app is locked, density classes, sidebar, sync
 * label, tab bar, the view body (deferred while dragging or typing in it), the open drawer (unless typing in it),
 * the RENDER_PARTS (the alerts) and the bulk bar. */
function renderNow() {
  Hooks.emit("render:before");
  if (!isLocked()) {
    if (document.body) {
      const dn = S.settings.density; const b = document.body.classList;
      b.toggle("dens-compact", dn === "compact"); b.toggle("dens-spacious", dn === "spacious"); b.toggle("dens-condensed", dn === "condensed");
      document.body.dataset.route = (S.search ? "search" : String(S.route || "").split(/[-/]/)[0]);
    }
    const seg = f => { try { f(); } catch (e) { console.error(e); } }; // a part that fails leaves the others (and Settings) drawn
    seg(renderSideSoon); seg(renderSync);
    if (typeof renderTabbar === "function") seg(renderTabbar);
    if (S.dragging || typingIn($("#viewBody"))) bodyDeferred = true; else seg(renderBody);
    const dr = $("#drawer"); if (S.openId && !dr.hidden && !typingIn(dr) && typeof renderDrawer === "function") seg(renderDrawer);
    RENDER_PARTS.forEach(seg); // the alerts (js/tasks/reminders.js), once their file has loaded
    if (typeof renderBulkBar === "function") seg(renderBulkBar);
  }
  Hooks.emit("render:after");
}
/** The sync label in the shell: synced or opening (claude.ai db), on this device, local only, or opening. */
function renderSync() {
  const el = $("#sync"); if (!el) return;
  el.className = "sync " + (S.mode === "db" || S.mode === "device" ? "ok" : S.mode === "local" ? "local" : "");
  el.querySelector(".lbl").textContent = S.mode === "db" ? (S.ready ? L("shell.synced") : L("shell.openingLists")) : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
}
