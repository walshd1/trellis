/* Font, text size and custom theme colours, per device (AppFlowy parity package D, prefix afa; outside js/ai/ so they stay while
 * Features → AI is off): applied at start-up (AFA.applyLook, one style element, #afaLook; only known tokens and plain colour
 * values reach it). Their Settings sections and theme files are the Lazy group "theme-files" (js/settings/theme-files-ui.js),
 * which takes AFA.look from here. Registers: SETTINGS_SECTIONS afa-look, afa-custom; ACT stubs afa-*. Reads: layout afaTheme,
 * afaFont, afaFontName, afaScale. Loads at start-up.
 * Tests: test/ai-writer.smoke.js (AFA-xx), test/w13-tasks.smoke.js, test/ai-switch.smoke.js. */
"use strict";
(() => {
  const IT = AFA.it; // js/settings/ai-switch.js

  /* ===
     7. THEME FILES, FONT FAMILY, TEXT SIZE (per device)
     === */
  const TOKENS = ["bg", "surface", "surface-2", "line", "fg", "muted", "accent", "accent-ink", "accent-soft", "p1", "p2", "p3", "p4", "warn", "ok"];
  const COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([-\d.%\s,/deg]+\))$/i;
  const FONTS = { theme: null, system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', serif: 'Georgia, "Iowan Old Style", "Times New Roman", serif', rounded: '"SF Pro Rounded", "Nunito", "Quicksand", system-ui, sans-serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', readable: '"Atkinson Hyperlegible Next", Verdana, sans-serif', dyslexic: "OpenDyslexic, sans-serif" };
  const lp = (k, d) => lpGet(k, d);
  /** An installed font's family name, safe inside a quoted CSS string: letters, digits, space, - and _, at most 100. */
  const fontClean = s => String(s || "").replace(/[^\p{L}\p{N} _-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 100);
  /** Apply the font, text size and custom theme colours (one style element, #afaLook). */
  function applyLook() {
    let el = document.getElementById("afaLook"); if (!el) { el = document.createElement("style"); el.id = "afaLook"; document.head.appendChild(el); }
    const th = lp("afaTheme", null); let ff = FONTS[lp("afaFont", "theme")] || null; const sc = (+lp("afaScale", 100) || 100) * (parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1); // the browser's own text size too: the page names none for html
    const fn = lp("afaFont") === "custom" && fontClean(lp("afaFontName")); // a font on this device (w13a), the theme's font behind it
    if (fn) { el.textContent = ""; ff = `"${fn}", ${getComputedStyle(document.body).getPropertyValue("--f-body").trim() || "system-ui, sans-serif"}`; }
    const vars = o => Object.entries(o || {}).filter(([k, v]) => TOKENS.includes(k) && COLOR_RE.test(String(v).trim())).map(([k, v]) => `--${k}:${String(v).trim()}`).join(";");
    let css = "";
    if (th && th.colors) {
      if (th.colors.light) css += `:root{${vars(th.colors.light)}}`;
      if (th.colors.dark) { const d = vars(th.colors.dark); css += `@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${d}}}:root[data-theme="dark"]{${d}}`; }
      if (th.colors.light && !th.colors.dark) css += `:root[data-theme="dark"]{${vars(th.colors.light)}}`;
    }
    if (ff) css += `:root{--f-body:${ff};--f-display:${ff}}body,input,textarea,select,button{font-family:${ff}}`;
    if (sc !== 100) css += `html{zoom:${sc / 100}}`;
    el.textContent = css; AFA.zoom = sc;
    document.documentElement.dataset.afaFont = lp("afaFont", "theme");
  }
  applyLook();
  Object.assign(AFA, { applyLook, look: { TOKENS, COLOR_RE, FONTS, fontClean } });
  Lazy.group("ax", { files: ["js/settings/accessibility.js"], eagerWhen: () => lpGet("ax") || AFA.zoom !== 100 || matchMedia("(prefers-contrast: more)").matches, kb: 14, area: "settings" });
  Lazy.settings("ax", { id: "ax", title: () => LX("settings.cat.access", "Accessibility") }); settingsCategory("ax", "access");
  Lazy.group("theme-files", { files: ["js/settings/theme-files-ui.js"], kb: 9, area: "settings" });
  Lazy.act("theme-files", "afa-cc", "afa-cc-reset", "afa-font", "afa-font-name", "afa-scale", "afa-theme-export", "afa-theme-import", "afa-theme-clear");
  Lazy.settings("theme-files", { id: "afa-look", title: () => IT("lookTitle") }); settingsCategory("afa-look", "appearance"); // js/core/core.js
  Lazy.settings("theme-files", { id: "afa-custom", title: () => IT("ccTitle") }); settingsCategory("afa-custom", "appearance");
})();
