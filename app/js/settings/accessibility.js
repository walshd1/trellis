/* Settings → Accessibility, and what it switches on (audit AX-03 … AX-16, docs/ACCESSIBILITY.md): single-key shortcuts off,
 * one Tab stop per list, words beside icons, large controls, text size and font, text spacing, high contrast, how long
 * notices stay, no motion, a simple layout. Also makes the page's layout follow its zoom (text size): the width and height
 * rules of every style sheet count in zoomed pixels (isPhone in js/core/ui-helpers.js does so by itself). AX = {get, set, apply, zoomed}.
 * Lazy group "ax" (js/settings/theme-files.js): at start while a choice is stored, the page is zoomed or the system asks for
 * more contrast, else with its Settings page. Stored per device: layout ax {keys: false, tabs: "all", words, big, contrast:
 * "on" | "off", notices: seconds (0: until dismissed), motion: false, simple, space: 1 | 2}. ACT ax-set, ax-tools.
 * Registers: Hooks: key:down, render:end. Tests: test/accessibility.test.js, test/accessibility.smoke.js. */
"use strict";
const AX = (() => {
  const { html } = HtmlTag, IT = LXP("ax."), root = document.documentElement;
  const get = () => lpGet("ax", null) || {};
  /** Store choice k (its default: null) and apply it. */
  function set(k, v) { const o = Object.assign({}, get()); if (v == null) delete o[k]; else o[k] = v; lpSet("ax", Object.keys(o).length ? o : null); apply(); scheduleRender(); }

  /* ---------- what the page looks like: words in <html data-ax="…"> that the rules below read ---------- */
  const moreContrast = matchMedia("(prefers-contrast: more)");
  const highContrast = o => o.contrast === "on" || (o.contrast !== "off" && moreContrast.matches);
  let tools = false; // simple layout: the tools were asked for, until the page closes
  /** Set the words, and the layout for the page's zoom, from what is stored. */
  function apply() {
    const o = get();
    const on = { words: o.words, big: o.big, contrast: highContrast(o), still: o.motion === false, simple: o.simple && !tools, space1: o.space === 1, space2: o.space === 2 };
    root.dataset.ax = Object.keys(on).filter(k => on[k]).join(" ");
    fitZoom();
  }
  moreContrast.addEventListener("change", apply);

  /* ---------- single keys: nothing happens on a letter, digit or sign alone, so speech typed as keys changes nothing ---------- */
  const TAKES_TEXT = "input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=menu],[role=listbox],[role=grid],[role=textbox],[role=combobox]";
  Hooks.on("key:down", e => {
    if (get().keys !== false || e.key.length !== 1 || e.key === " " || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!(e.target instanceof Element && e.target.closest(TAKES_TEXT))) e.stopImmediatePropagation();
  });

  /* ---------- notices: they stay as long as chosen, and a button closes them ---------- */
  const toasts = document.getElementById("toasts");
  /** Keep the notice el for the chosen time. Its own timer calls el.remove(), which waits here; a click in it, its time, or a
   *  fourth notice (js/core/core-projects.js keeps three) removes it. */
  function holdNotice(el) {
    const s = get().notices; if (s == null) return;
    const real = Element.prototype.remove; let free = false;
    const go = () => { free = true; real.call(el); };
    el.remove = () => { if (free || toasts.children.length > 3) real.call(el); };
    el.addEventListener("click", () => { free = true; }, true);
    const x = document.createElement("button"); x.type = "button"; x.className = "ax-x"; x.textContent = "×"; x.setAttribute("aria-label", IT("close", "Close this notice")); x.onclick = go; el.append(x);
    if (s > 0) setTimeout(go, s * 1000);
  }
  if (toasts) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) holdNotice(n); }))).observe(toasts, { childList: true });

  /* ---------- zoom: a page at 200 % has half the width, so the phone layout must start at twice the pixels ---------- */
  const zoomed = () => +getComputedStyle(root).zoom || 1;
  const PX = /(?<![\d.])(\d+(?:\.\d+)?|\.\d+)px/g, VIEW = /(?<![\d.])(\d+(?:\.\d+)?|\.\d+)([dsl]?v(?:h|w|min|max|b|i))\b/g; // a number is read once, from its start
  const wide = new WeakMap(), sized = new WeakMap(); let z = 1;
  /** Set a media rule's pixels for zoom z (its own text is kept, so that a later zoom starts from it). */
  function fitMedia(rule) {
    if (!wide.has(rule)) { if (!PX.test(rule.media.mediaText)) return; wide.set(rule, rule.media.mediaText); }
    PX.lastIndex = 0; const text = wide.get(rule).replace(PX, (m, n) => n * z + "px");
    if (rule.media.mediaText !== text) rule.media.mediaText = text;
  }
  /** Set a style rule's lengths in vh, vw … for zoom z: the browser multiplies them, and 100vh would be two screens high. */
  function fitStyle(rule) {
    const st = rule.style; if (!sized.has(rule)) { const a = []; for (const p of st) { const v = st.getPropertyValue(p); if (v.search(VIEW) >= 0) a.push([p, v, st.getPropertyPriority(p)]); } sized.set(rule, a); }
    for (const [p, v, pr] of sized.get(rule)) st.setProperty(p, v.replace(VIEW, (m, n, unit) => n / z + unit), pr);
  }
  /** fitMedia and fitStyle for every rule of a list, nested ones too. */
  const fitRules = rules => { for (const r of rules) { if (r instanceof CSSMediaRule) fitMedia(r); else if (r instanceof CSSStyleRule) fitStyle(r); if (r.cssRules && r.cssRules.length) fitRules(r.cssRules); } };
  const fitSheet = s => { let rules; try { rules = s.cssRules; } catch (e) { return; } if (rules) fitRules(rules); }; // another site's sheet can't be read
  let watching = null;
  /** Make every style sheet follow the page's zoom, now and as sheets are added. Nothing is touched on a page that was never zoomed. */
  function fitZoom() {
    const now = zoomed(); if (now === z) return;
    z = now; for (const s of document.styleSheets) fitSheet(s);
    if (!watching) { watching = new MutationObserver(ms => { if (ms.some(m => m.target === document.head || (m.target.closest && m.target.closest("style")))) for (const s of document.styleSheets) fitSheet(s); }); watching.observe(document.head, { childList: true, subtree: true }); }
    scheduleRender();
  }
  Hooks.on("render:end", fitZoom); // the text size was changed (js/settings/theme-files-ui.js)

  /* ---------- the page ---------- */
  const SIZES = [85, 90, 100, 110, 120, 135, 150, 175, 200];
  /** A switch of the page for choice k: its label, and a line that says what it does. */
  const check = (k, on, label, sub) => html`<label class="switch ax-sw"><input type="checkbox" data-act-change="ax-set" data-v="${k}" ${on ? "checked" : ""}><span>${label}<small class="muted">${sub}</small></span></label>`;
  /** A list of the page for choice k: opts are [value, text], now is the chosen value. */
  const pick = (k, now, label, opts, act = "ax-set") => html`<label>${label}<select class="ctl" data-act-change="${act}" data-v="${k}">${opts.map(([v, t]) => html`<option value="${v}" ${String(now) === String(v) ? "selected" : ""}>${t}</option>`)}</select></label>`;
  /** Settings → Accessibility. The size and font selects are Appearance's own (js/settings/theme-files-ui.js). */
  function pageHTML() {
    const o = get(), names = { theme: IT("fontTheme", "The theme's font"), system: IT("fontSystem", "The system font"), readable: IT("fontReadable", "Atkinson Hyperlegible (low vision)"), dyslexic: "OpenDyslexic" };
    const font = lpGet("afaFont", "theme");
    return String(html`<p class="muted">${IT("sub", "These choices belong to this device. Nobody else sees them.")}</p>
    <h4>${IT("hKeys", "Keys, switch and voice")}</h4>
    ${check("keys", o.keys === false, IT("keys", "Turn off single-key shortcuts"), IT("keysSub", "For voice control and tremor: a letter alone then does nothing. Shortcuts with Ctrl, Alt or Command still work."))}
    ${check("words", o.words, IT("words", "Words beside the icons of a task"), IT("wordsSub", "Shows what to say or press."))}
    ${check("tabs", o.tabs === "all", IT("tabs", "Tab stops at every button of a list"), IT("tabsSub", "Off: a list is one stop, and the arrow keys move inside it."))}
    <h4>${IT("hSize", "Size")}</h4>
    <div class="fl-grid">${pick("scale", +lpGet("afaScale", 100) || 100, IT("size", "Text and page size"), SIZES.map(s => [s, s + "%"]), "afa-scale")}</div>
    <p class="muted">${IT("sizeSub", "On top of the text size set in your browser.")}</p>
    ${check("big", o.big, IT("big", "Large controls"), IT("bigSub", "Buttons and fields at least 44 pixels high and wide."))}
    <h4>${IT("hSight", "Reading")}</h4>
    <div class="fl-grid">${pick("font", font, IT("font", "Font"), (font in names ? [] : [[font, IT("fontOther", "Chosen in Appearance")]]).concat(Object.entries(names)), "afa-font")}
    ${pick("space", o.space || 0, IT("space", "Space between lines, words and letters"), [[0, IT("space0", "Normal")], [1, IT("space1", "Wide")], [2, IT("space2", "Very wide")]])}
    ${pick("contrast", o.contrast || "auto", IT("contrast", "High contrast"), [["auto", IT("auto", "As the system asks")], ["on", IT("on", "On")], ["off", IT("off", "Off")]])}</div>
    <h4>${IT("hCalm", "Calm")}</h4>
    <div class="fl-grid">${pick("notices", o.notices ?? "", IT("notices", "Notices stay"), [["", IT("noticesShort", "A few seconds")], [20, IT("notices20", "20 seconds")], [60, IT("notices60", "One minute")], [0, IT("noticesKeep", "Until I close them")]])}</div>
    ${check("motion", o.motion === false, IT("motion", "No movement"), IT("motionSub", "Turns animations off, also when the system allows them."))}
    ${check("simple", o.simple, IT("simple", "Simple layout"), IT("simpleSub", "Hides the tools above a list. A button brings them back."))}`);
  }
  /** What a control of the page stores: the value for its key, null for the default. */
  const VALUE = {
    keys: el => (el.checked ? false : null), motion: el => (el.checked ? false : null), tabs: el => (el.checked ? "all" : null),
    space: el => +el.value || null, contrast: el => (el.value === "auto" ? null : el.value), notices: el => (el.value === "" ? null : +el.value),
  };
  ACT["ax-set"] = el => { const k = el.dataset.v; set(k, VALUE[k] ? VALUE[k](el) : el.checked || null); };
  ACT["ax-tools"] = () => { tools = !tools; apply(); toolsButton(); };
  /** Simple layout: the button under the page's title that shows the hidden tools. */
  function toolsButton() {
    const head = document.querySelector("#viewHead .vh"); const old = document.querySelector(".ax-tools"); if (!get().simple || !head || !document.querySelector("#viewHead .vh-actions,#viewHead .listbar,#viewBody>.filters")) { if (old) old.remove(); return; }
    const b = /** @type {HTMLButtonElement} */ (old || document.createElement("button")); b.type = "button"; b.className = "btn sm ax-tools"; b.dataset.act = "ax-tools"; b.setAttribute("aria-expanded", String(tools));
    b.textContent = tools ? IT("hideTools", "Hide tools") : IT("showTools", "Show tools"); if (!old) head.append(b);
  }
  Hooks.on("render:end", toolsButton);

  const LIGHT = "--bg:#fff;--surface:#fff;--surface-2:#f0f0f0;--line:#595959;--edge:#333;--fg:#000;--muted:#333;--accent:#0b4a36;--accent-ink:#fff;--accent-soft:#d5ebe0;--p1:#8f0d0d;--p2:#6b3600;--p3:#0b3f91;--p4:#4d4d4d;--warn:#7a2900;--ok:#0b5a2b;--ink-max:.4";
  const DARK = "--bg:#000;--surface:#0b0b0b;--surface-2:#1c1c1c;--line:#a8a8a8;--edge:#d0d0d0;--fg:#fff;--muted:#d6d6d6;--accent:#8df0c4;--accent-ink:#000;--accent-soft:#123b2b;--p1:#ff9a92;--p2:#ffc56b;--p3:#a9c8ff;--p4:#b8b8b8;--warn:#ffb08c;--ok:#9be8b5;--ink-min:.85";
  const strong = s => s.replace(/;|$/g, "!important;"); // above the looks and a theme file, which set the same names
  const HC = "[data-ax~=contrast]", BIG = "html[data-ax~=big]", FIELDS = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea";
  addStyle(`
html${HC},html${HC} body{${strong(LIGHT)}}
@media (prefers-color-scheme:dark){html${HC}:not([data-theme=light]),html${HC}:not([data-theme=light]) body{${strong(DARK)}}}
html${HC}[data-theme=dark],html${HC}[data-theme=dark] body{${strong(DARK)}}
html${HC} :focus-visible{outline-width:3px}
html${HC} :is(.star,.focus):not(.on){color:var(--muted)}
html${HC} a:not(.nav):not(.btn){text-decoration:underline}
${BIG} :is(button,summary,[role=button],[role=tab],a.nav,a.btn,label.btn){min-height:44px;min-width:44px}
${BIG} :is(button,a.btn,label.btn):not(.nav):not([hidden]){display:inline-flex;align-items:center;justify-content:center}
${BIG} button.nav{display:flex}
${BIG} :is(${FIELDS}){min-height:44px}
${BIG} label.switch{min-height:44px;align-items:center}
${BIG} :is(input[type=checkbox],input[type=radio]){width:24px;height:24px}
${BIG} .check{width:44px;height:44px} ${BIG} .check svg{width:22px;height:22px}
${BIG} .row{align-items:center}
html[data-ax~=still] *,html[data-ax~=still] *::before,html[data-ax~=still] *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
html[data-ax~=words] .row .tog::after{content:attr(title);font-size:12px;margin-inline-start:4px}
html[data-ax~=words] .row .tog{color:var(--muted);align-items:center}
html[data-ax~=space1] body{line-height:1.6;letter-spacing:.05em;word-spacing:.1em}
html[data-ax~=space2] body{line-height:1.9;letter-spacing:.12em;word-spacing:.16em}
html[data-ax~=space1] :is(button,input,select,textarea),html[data-ax~=space2] :is(button,input,select,textarea){letter-spacing:inherit;word-spacing:inherit}
html[data-ax~=space2] .row-main{display:grid;gap:6px}
html[data-ax~=simple] :is(#viewHead .vh-actions,#viewHead .listbar,#viewBody>.filters,.qa~.tt-qahints){display:none!important}
.toast .ax-x{min-width:32px;min-height:32px;font-size:18px;line-height:1}
.ax-tools{align-self:center}
.ax-sw small{display:block}
.ax-sw{align-items:flex-start;margin-block:10px}
`);
  Object.assign(Lazy.ctx("ax"), { ax: pageHTML });
  apply();
  return { get, set, apply, zoomed };
})();
