/* Trellis UI shell, part 3 of 9, the shell's string helpers (L, LX, LXP), srSay, addStyle, the shell icons and the
 * per-device layout preferences (lpGet / lpSet, finePointer, isPhone).
 * Loaded by a classic script tag in index.html after js/core/ui-lazy.js. Tests: test/i18n-extra.build.test.js,
 * test/ui-layout.smoke.js, test/globals.smoke.js. */
"use strict";
const areaSw = () => lpGet("areaSwitcher", S.settings.lookFeel === "mindwtr" ? "switcher" : "buttons") === "switcher"; // js/settings/look-and-feel.js: the Mindwtr look defaults to the switcher
const L = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k); // shell i18n shorthand (see js/i18n/i18n.js)
/** L() with an English fallback for keys not yet in the catalogue. */
const LX = (k, fb, v) => { const r = L(k, v); return r && r !== k ? r : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
const LXP = p => (k, fb, v) => LX(p + k, fb, v); // LX for one strings prefix: const IT = LXP("w5u.")
/** Say m to screen readers through the one shared live region (js/core/a11y.js A11y.announce; loads its group). */
const srSay = m => Lazy.load("a11y").then(() => A11y.announce(m), () => {});
function addStyle(css) { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }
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
