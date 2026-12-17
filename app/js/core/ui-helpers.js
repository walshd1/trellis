/* Trellis UI shell, part 3 of 9, the shell's string helpers (L, LX, LXP), srSay, addStyle, the shell icons and the
 * per-device layout preferences (lpGet / lpSet, finePointer, isPhone), and dragDrop, the one document-level drag and drop.
 * Loaded by a classic script tag in index.html after js/core/ui-lazy.js. Tests: test/i18n-extra.build.test.js,
 * test/ui-layout.smoke.js, test/globals.smoke.js, test/drag-drop.smoke.js. */
"use strict";
const areaSw = () => lpGet("areaSwitcher", S.settings.lookFeel === "mindwtr" ? "switcher" : "buttons") === "switcher"; // js/settings/look-and-feel.js: the Mindwtr look defaults to the switcher
const L = tx; // shell i18n shorthand (js/core/core.js; see js/i18n/i18n.js)
/** L() with an English fallback for keys not yet in the catalogue. */
const LX = (k, fb, v) => { const r = L(k, v); return r && r !== k ? r : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
const LXP = p => (k, fb, v) => LX(p + k, fb, v); // LX for one strings prefix: const IT = LXP("w5u.")
/** Say m to screen readers through the one shared live region (js/core/a11y.js A11y.announce; loads its group). */
const srSay = m => Lazy.load("a11y").then(() => A11y.announce(m), () => {});
function addStyle(css) { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }
/** One document-level HTML drag and drop (FEA-06): a drag from an element matching o.src onto one matching o.dst.
 * o.start(el, e) → the dragged key (null: not this drag); o.ok(key, el, e) → whether el takes it (default yes);
 * o.drop(key, el, e) acts on a drop; o.miss() runs on a drop anywhere else; o.end(key, dropped) when the drag ends.
 * o.dst may be a function (target, key) → the drop target or null, for targets that depend on the drag.
 * o.over: the hover classes, cleared on every dragover, drop and dragend and on a target the pointer leaves; o.mark(el,
 * e, key) → the class to add to a taken target (default the first of o.over; "" when mark placed the classes itself);
 * o.types and o.pre: the dataTransfer types the key is set as (default text/plain) and its prefix there;
 * o.cap: capture-phase listeners; o.stop: stopImmediatePropagation on a taken dragover and drop (else stopPropagation on
 * the drop); o.busy: S.dragging is true while the drag lasts. After a drop the drag takes no more dragover or drop
 * until the next dragstart. Users: js/views/planner.js, js/projects/perspectives.js, js/projects/sidebar-drag.js,
 * js/projects/project-pages.js, js/projects/project-tools.js, js/projects/database-ui.js, js/objects/objects-views.js.
 * Tests: test/drag-drop.smoke.js. */
function dragDrop(o) {
  let k = null, done = false;
  const at = (e, s) => e.target.closest && (s.call ? s(e.target, k) : e.target.closest(s)), on = (t, f) => document.addEventListener(t, f, o.cap);
  const ok = (el, e) => el && (!o.ok || o.ok(k, el, e)), clr = () => o.over.forEach(c => $$("." + c).forEach(x => x.classList.remove(c))), live = () => k != null && !done;
  on("dragstart", e => {
    const el = at(e, o.src); k = el ? o.start(el, e) : null; done = false; if (k == null) return;
    try { e.dataTransfer.effectAllowed = "move"; (o.types || ["text/plain"]).forEach(t => e.dataTransfer.setData(t, (o.pre || "") + k)); } catch (x) { /* old browser */ }
    if (o.busy) S.dragging = true;
  });
  on("dragover", e => {
    if (!live()) return; const el = at(e, o.dst); clr(); if (!ok(el, e)) return;
    e.preventDefault(); if (o.stop) e.stopImmediatePropagation(); const c = o.mark ? o.mark(el, e, k) : o.over[0]; if (c) el.classList.add(c);
  });
  on("dragleave", e => { const el = live() && at(e, o.dst); if (el) el.classList.remove(...o.over); });
  on("drop", e => {
    if (!live()) return; const el = at(e, o.dst), y = ok(el, e); done = true; clr(); if (o.busy) S.dragging = false;
    if (!y) { if (o.miss) o.miss(); return; }
    e.preventDefault(); if (o.stop) e.stopImmediatePropagation(); else e.stopPropagation(); o.drop(k, el, e);
  });
  on("dragend", () => { const id = k; if (id == null) return; k = null; clr(); if (o.busy) S.dragging = false; if (o.end) o.end(id, done); });
}
/* Shell icons (own drawings, 24px grid, stroke-only like the rest of ICONS). */
Object.assign(ICONS, {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M9.5 3h5M18.5 6.5l1.3-1.3"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  sort: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
});

/* ---------- per-device layout prefs (sidebar folds, hidden entries, sort/group/details per view, theme) ---------- */
const LP_KEY = "trellis-layout-v1";
const LP = (() => { try { return SafeJSON.or(localStorage.getItem(LP_KEY), {}) || {}; } catch (e) { return {}; } })();
function lpGet(k, def) { const v = LP[k]; return v === undefined ? def : v; }
/** Set (or, for null / undefined, remove) a per-device list preference k and save them all in localStorage. */
function lpSet(k, v) { if (v === undefined || v === null) delete LP[k]; else LP[k] = v; try { localStorage.setItem(LP_KEY, JSON.stringify(LP)); } catch (e) {} }
/** Mouse or trackpad: rows can be dragged onto sidebar projects and contexts (touch keeps long-press and swipe). */
const finePointer = () => typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
const isPhone = () => typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;
