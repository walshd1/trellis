/* Settings → Appearance → Font and theme file (font, a font installed on this device, text size, theme file export and import) and
 * Custom theme (a colour picker per theme token, light and dark). Loads lazily (lazy, loaded by js/settings/theme-files.js
 * Lazy.group("theme-files")); that file applies the look at start-up and shares the lists in AFA.look). Adds AFA.importTheme, AFA.themeJSON and
 * AFA.test.saveFile. ACT afa-cc, afa-cc-reset, afa-font, afa-font-name, afa-scale, afa-theme-export, afa-theme-import,
 * afa-theme-clear. Stored: layout afaTheme, afaFont, afaFontName, afaScale, accent, listTint.
 * Tests: test/ai-writer.smoke.js (AFA-xx), test/w13-tasks.smoke.js. */
"use strict";
(() => {
  const SJ = TrellisSyncMerge.safeJSON; // safe JSON (lib/sync-merge.js)
  const IT = AFA.it; // js/settings/ai-switch.js
  const W = window;
  const refreshSet = refreshSettingsPage; // js/core/core.js
  const T = AFA.test;
  const { TOKENS, COLOR_RE, FONTS, fontClean } = AFA.look; // js/settings/theme-files.js
  const { applyLook } = AFA;
  const SCALES = [85, 90, 100, 110, 120, 135, 150, 175, 200];
  const lp = (k, d) => lpGet(k, d);
  /** Whether font n is installed (its width differs from the generic fallbacks on a canvas). */
  const fontHere = n => { try { const c = document.createElement("canvas").getContext("2d"); const w = f => ((c.font = "40px " + f), c.measureText("mmmwwwlli10").width); return ["monospace", "serif"].some(g => w(`"${n}", ${g}`) !== w(g)); } catch (e) { return false; } };
  /** The theme colour tokens as the page now computes them. → {token: colour} */
  function currentColors() { const cs = getComputedStyle(document.documentElement); const o = {}; TOKENS.forEach(k => { const v = cs.getPropertyValue("--" + k).trim(); if (v && COLOR_RE.test(v)) o[k] = v; }); return o; }
  /** The current look as a theme file (name, mode, colours, font, size). → JSON text */
  function themeJSON() {
    const mode = lp("theme", "system"); const dark = document.documentElement.dataset.theme === "dark" || (mode === "system" && W.matchMedia && W.matchMedia("(prefers-color-scheme: dark)").matches);
    const th = lp("afaTheme", null);
    const colors = Object.assign({}, th && th.colors ? th.colors : {}); colors[dark ? "dark" : "light"] = currentColors();
    return { format: "trellis-theme", version: 1, name: (th && th.name) || "My Trellis theme", mode, palette: lp("palette", "") || "", accent: lp("accent", "green"), listTint: !!lp("listTint", false), font: { family: lp("afaFont", "theme"), scale: +lp("afaScale", 100) || 100, name: lp("afaFont") === "custom" ? fontClean(lp("afaFontName")) || undefined : undefined }, colors };
  }
  /** Validate and apply a theme object. Returns {ok, error?, name?}. */
  function importTheme(o) {
    if (!o || typeof o !== "object" || o.format !== "trellis-theme") return { ok: false, error: IT("thBad") };
    const colors = {}; ["light", "dark"].forEach(m => { const c = o.colors && o.colors[m]; if (c && typeof c === "object") { const ok = {}; Object.entries(c).forEach(([k, v]) => { if (TOKENS.includes(k) && COLOR_RE.test(String(v).trim())) ok[k] = String(v).trim(); }); if (Object.keys(ok).length) colors[m] = ok; } });
    const name = String(o.name || "Imported theme").slice(0, 60);
    if (["system", "light", "dark"].includes(o.mode) && ACT["set-theme"]) ACT["set-theme"]({ dataset: { v: o.mode }, value: "" });
    if (typeof o.palette === "string" && ACT["set-palette"] && /^[\w-]{0,20}$/.test(o.palette)) ACT["set-palette"]({ dataset: { v: o.palette } });
    if (typeof o.accent === "string" && typeof ACCENTS === "object" && o.accent in ACCENTS) { lpSet("accent", o.accent === "green" ? null : o.accent); lpSet("listTint", o.listTint ? true : null); applyAccent(); }
    if (o.font) { if (o.font.family in FONTS) lpSet("afaFont", o.font.family === "theme" ? null : o.font.family); else if (o.font.family === "custom" && fontClean(o.font.name) && fontHere(fontClean(o.font.name))) { lpSet("afaFont", "custom"); lpSet("afaFontName", fontClean(o.font.name)); } if (SCALES.includes(+o.font.scale)) lpSet("afaScale", +o.font.scale === 100 ? null : +o.font.scale); }
    lpSet("afaTheme", Object.keys(colors).length ? { name, colors } : null);
    applyLook(); return { ok: true, name };
  }
  /** Save a text file the user asked for (saveDownload: CAP.downloads, else a link) and toast whether it was saved. */
  function saveFile(name, text, type) { saveDownload(name, text, type).then(ok => toast(ok ? IT("savedF", 0, { name }) : IT("notSaved"))); }
  T.saveFile = saveFile;
  /** Settings → Appearance → Font: font, custom font name with suggestions, and text size. */
  function lookHTML() {
    const ff = lp("afaFont", "theme"), sc = +lp("afaScale", 100) || 100, th = lp("afaTheme", null);
    const FL = { theme: IT("fTheme"), system: IT("fSystem"), serif: IT("fSerif"), rounded: IT("fRounded"), mono: IT("fMono"), readable: IT("fReadable"), dyslexic: "OpenDyslexic" };
    return `<div class="fl-grid"><label>${esc(IT("font"))}<select class="ctl" data-act-change="afa-font">${Object.keys(FONTS).concat("custom").map(k => `<option value="${k}" ${ff === k ? "selected" : ""}>${esc(FL[k] || L("w13a.font"))}</option>`).join("")}</select></label>
      <label>${esc(IT("size"))}<select class="ctl" data-act-change="afa-scale">${SCALES.map(s => `<option value="${s}" ${sc === s ? "selected" : ""}>${s}%</option>`).join("")}</select></label></div>
      ${ff === "custom" ? `<label>${esc(L("w13a.fontName"))}<input class="ctl w13a-fontq" data-act-change="afa-font-name" value="${esc(lp("afaFontName", ""))}" maxlength="100" autocomplete="off"></label><div class="w13a-fonts" role="listbox"></div><p class="muted afa-small">${esc(L("w13a.fontSub"))}</p>` : ""}
      <p class="muted afa-small">${esc(IT("sizeSub"))}</p>
      <div class="hstack afa-theme-btns"><button type="button" class="btn sm" data-act="afa-theme-export">${esc(IT("thExport"))}</button><label class="btn sm" style="cursor:pointer">${esc(IT("thImport"))}<input type="file" hidden accept=".json,application/json" data-act-change="afa-theme-import"></label>${th ? `<button type="button" class="btn sm" data-act="afa-theme-clear">${esc(IT("thClear", 0, { name: th.name }))}</button>` : ""}</div>`;
  }
  /* Customise theme: a colour picker per theme token for light and dark (the theme file's colours), live, with a reset. */
  const hex = v => { v = String(v || "").trim(); if (/^#[0-9a-f]{6}$/i.test(v)) return v; if (/^#[0-9a-f]{3}$/i.test(v)) return "#" + v.slice(1).split("").map(c => c + c).join(""); const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(v); return m ? "#" + [m[1], m[2], m[3]].map(n => (+n).toString(16).padStart(2, "0")).join("") : "#888888"; };
  /** Settings → Appearance → Custom theme: colour pickers per token, theme file import and export. */
  function customHTML() {
    const th = lp("afaTheme", null) || {}; const cur = currentColors(); const dark = document.documentElement.dataset.theme === "dark" || (lp("theme", "system") === "system" && W.matchMedia && W.matchMedia("(prefers-color-scheme: dark)").matches);
    const col = m => TOKENS.map(k => { const v = (th.colors && th.colors[m] && th.colors[m][k]) || (m === (dark ? "dark" : "light") ? cur[k] : ""); return `<label class="afa-cc"><input type="color" data-act-change="afa-cc" data-m="${m}" data-k="${esc(k)}" value="${esc(hex(v))}"><code>--${esc(k)}</code></label>`; }).join("");
    return `<p class="muted">${esc(IT("ccSub"))}</p><h4>${esc(LX("settings.themeLight", "Light"))}</h4><div class="afa-ccs">${col("light")}</div><h4>${esc(LX("settings.themeDark", "Dark"))}</h4><div class="afa-ccs">${col("dark")}</div><div class="row-btns"><button type="button" class="btn sm" data-act="afa-cc-reset">${esc(IT("ccReset"))}</button></div>`;
  }
  ACT["afa-cc"] = el => { const th = Object.assign({ name: IT("ccName") }, lp("afaTheme", null) || {}); const colors = Object.assign({}, th.colors || {}); colors[el.dataset.m] = Object.assign({}, colors[el.dataset.m] || {}, { [el.dataset.k]: el.value }); lpSet("afaTheme", Object.assign(th, { colors })); applyLook(); };
  ACT["afa-cc-reset"] = () => { lpSet("afaTheme", null); applyLook(); renderBody(); };
  ACT["afa-font"] = el => { lpSet("afaFont", el.value === "theme" ? null : el.value); if (el.value === "theme") lpSet("afaFontName", null); applyLook(); if (el.value === "custom") { refreshSet(); InlineRename.font(); } }; // custom: the installed-font list (js/tasks/inline-rename.js)
  ACT["afa-font-name"] = el => { lpSet("afaFontName", fontClean(el.value) || null); applyLook(); };
  ACT["afa-scale"] = el => { lpSet("afaScale", +el.value === 100 ? null : +el.value); applyLook(); Lazy.use("ax", () => AX.apply()); }; // the layout follows the size
  ACT["afa-theme-export"] = () => { const o = themeJSON(); saveFile((o.name.replace(/[^\w-]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "theme") + ".trellis-theme.json", JSON.stringify(o, null, 2), "application/json"); };
  ACT["afa-theme-import"] = el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    const r = new FileReader(); r.onload = () => { const o = SJ.or(r.result, null, { maxBytes: 1048576, maxDepth: 16 }); const res = importTheme(o); toast(res.ok ? IT("thDone", 0, { name: res.name }) : res.error); refreshSet(); }; r.readAsText(f);
  };
  ACT["afa-theme-clear"] = () => { lpSet("afaTheme", null); applyLook(); refreshSet(); };
  addStyle(`
  .afa-ccs{display:flex;flex-wrap:wrap;gap:6px 12px;margin-bottom:8px}.afa-cc{display:inline-flex;gap:6px;align-items:center;font-size:12px}.afa-cc input[type=color]{width:34px;height:26px;padding:0;border:1px solid var(--line);border-radius:6px;background:none}
.afa-theme-btns{flex-wrap:wrap;gap:6px}
`);
  Object.assign(AFA, { importTheme, themeJSON });
  Object.assign(Lazy.ctx("theme-files"), { "afa-look": lookHTML, "afa-custom": customHTML });
})();
