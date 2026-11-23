/* Trellis appearance, editor and keyboard (gap closers from docs/benchmarks/FULL-*.md, round 2) — js/ui-extra.js
 * Microsoft To Do, Todoist, OmniFocus: public documentation / product knowledge only. Vikunja and Mindwtr are AGPL-3.0:
 * behaviour from their user docs only, no code. Super Productivity (MIT): behaviour only, no code copied.
 *   1. List themes (MS To Do 18 / 6, Vikunja VK-P06): a background per project (stored on the project, synced) or per
 *      built-in list (settings.listThemes, synced): bundled CSS / SVG backgrounds, solid colours, "Change daily", or a
 *      photo uploaded on this device (IndexedDB, 5 MB like local attachments, downscaled). Dimming slider (Vikunja
 *      background brightness). My Day defaults to "Change daily". Palette button in each list header, project menu item.
 *   2. Rich-text notes editor (Vikunja VK-T04): a contenteditable editor that round-trips to the Markdown notes, with a
 *      toolbar, Markdown shortcuts while typing (# , - , 1. , > , [ ] , **bold**) and pasted Markdown / HTML converted
 *      (pasted HTML goes through DOMPurify; without it only the plain text is used). Toggle Markdown ↔ Rich text.
 *   3. Task editor layout (Mindwtr 295): Side panel / Pop-up / In-row editor, which fields show (hidden ones still show
 *      when they have a value, or under "Show more fields"), field and section order, notes open in Preview / Markdown /
 *      Rich text. settings.editorLayout (synced).
 *   4. Quick add (Todoist 4 / 16, SP-C16 / SP-C15): recognised tokens highlighted inside the input as you type, in every
 *      quick-add mode; click a highlighted token to keep it as plain text (click again to undo). Per-token short-syntax
 *      switches (settings.qaTokens, synced): a switched-off kind stays in the title as typed.
 *   5. Keyboard (SP-K07, OmniFocus 74, MS To Do 56): per-key rebinding (settings.keyMap, synced) with record, conflict
 *      warnings, browser-reserved key notes and reset; a Microsoft To Do key preset.
 * Plugs in through ACT / AFTER / SETTINGS_SECTIONS and wrapped globals (renderDrawer, openDrawer, parseQuick, helpModal);
 * js/settings/key-presets.js calls window.uxKeyHook first; js/core/ui-base.js typingIn() counts contenteditable as typing. */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof ACT === "undefined") return;
  const UT = (k, fb, v) => (typeof LX === "function" ? LX("ux." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = window.UX = { rec: null, imgs: new Map(), imgMeta: [], drawerHooks: [] };
  const refresh = () => { if (typeof refreshSettings === "function") refreshSettings(); };
  const typingEl = el => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || "") || el.isContentEditable || !!(el.closest && el.closest("[data-keys-own]"))); // [data-keys-own]: a widget with its own keys (js/whiteboard/edgeless.js)
  Object.assign(ICONS, Object.assign({
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="14.5" cy="7.5" r="1"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>',
  }, ICONS));
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "ux-look": "appearance", "ux-editor": "focus", "ux-qa": "quickadd", "ux-keys": "keyboard" });

  /* ======================================================================
     1. LIST THEMES AND BACKGROUNDS
     ====================================================================== */
  const svgUri = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
  const HILLS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bfe3f5"/><stop offset="1" stop-color="#f4f9e9"/></linearGradient></defs><rect width="1600" height="900" fill="url(#s)"/><circle cx="1240" cy="190" r="70" fill="#fff6c8"/><path d="M0 560C260 470 470 520 700 590s520 40 900-80V900H0z" fill="#9ccf8f"/><path d="M0 680c300-90 560-40 820 30s500 40 780-60V900H0z" fill="#6fb37a"/><path d="M0 790c340-60 640-20 900 40s460 10 700-50V900H0z" fill="#4c9a64"/></svg>`;
  const WAVES = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="#e8f3fb"/><path d="M0 420c200-60 400-60 600 0s400 60 600 0 300-50 400-30V900H0z" fill="#bcdcf2"/><path d="M0 560c200-60 400-60 600 0s400 60 600 0 300-50 400-30V900H0z" fill="#8fc2e6"/><path d="M0 700c200-60 400-60 600 0s400 60 600 0 300-50 400-30V900H0z" fill="#5d9fd1"/></svg>`;
  const DOTS = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26"><rect width="26" height="26" fill="#f6efe4"/><circle cx="13" cy="13" r="2.4" fill="#e0b98a"/></svg>`;
  /* [id, English name, CSS background-image, tiled] */
  const PRESETS = [
    ["sunrise", "Sunrise", "radial-gradient(circle at 78% 22%, rgba(255,244,200,.95) 0 6%, rgba(255,244,200,0) 7%), linear-gradient(180deg,#f7a072 0%,#fcd29f 48%,#fff3d6 100%)"],
    ["ocean", "Ocean", "linear-gradient(160deg,#3a7bd5 0%,#7fb2f0 48%,#c9e4ff 100%)"],
    ["meadow", "Meadow", svgUri(HILLS)],
    ["aurora", "Aurora", "radial-gradient(ellipse at 18% 0%,#7ae7c7 0,rgba(122,231,199,0) 55%),radial-gradient(ellipse at 88% 18%,#a78bfa 0,rgba(167,139,250,0) 50%),linear-gradient(180deg,#0f2027,#203a43 60%,#2c5364)"],
    ["forest", "Forest", "linear-gradient(165deg,#1b4332 0%,#40916c 52%,#b7e4c7 100%)"],
    ["waves", "Waves", svgUri(WAVES)],
    ["dusk", "Dusk", "linear-gradient(160deg,#2b2d6e 0%,#6a4c93 50%,#f28482 100%)"],
    ["dots", "Dots", svgUri(DOTS), true],
    ["grid", "Grid paper", "repeating-linear-gradient(0deg,rgba(60,90,140,.13) 0 1px,transparent 1px 24px),repeating-linear-gradient(90deg,rgba(60,90,140,.13) 0 1px,transparent 1px 24px),linear-gradient(#f6f8fc,#f6f8fc)", true],
  ];
  const COLOURS = [["blue", "Blue", "#4a78c2"], ["purple", "Purple", "#8b5fbf"], ["pink", "Pink", "#d0629b"], ["red", "Red", "#c8463d"], ["orange", "Orange", "#d9822b"], ["green", "Green", "#3d8a5f"], ["teal", "Teal", "#2b8a8a"], ["slate", "Slate", "#5b6b7a"]];
  COLOURS.forEach(([id, name, c]) => PRESETS.push(["c-" + id, name, `linear-gradient(${c},${c})`]));
  const DAILY = ["sunrise", "ocean", "meadow", "aurora", "forest", "waves", "dusk"];
  const presetOf = id => PRESETS.find(p => p[0] === id) || null;
  const presetName = p => UT("bg." + p[0], p[1]);
  const dayNum = d => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5);
  const BG_ROUTE_SKIP = /^(settings|search|trash|history|progress|onboarding)/;
  const themable = route => !!route && !S.search && !BG_ROUTE_SKIP.test(route);
  function themeOf(route) {
    if (!themable(route)) return null;
    if (route.startsWith("project-")) { const p = S.projects[route.slice(8)]; return (p && p.theme) || null; }
    const lt = S.settings.listThemes || {};
    if (lt[route]) return lt[route];
    return route === "myday" ? { bg: "daily" } : null;
  }
  function setTheme(route, patch) {
    const cur = themeOf(route) || {}; const th = Object.assign({}, cur, patch);
    const empty = !th.bg || th.bg === "none";
    if (route.startsWith("project-")) {
      const p = S.projects[route.slice(8)]; if (!p) return;
      p.theme = empty ? null : th; saveProject(p);
    } else {
      const lt = Object.assign({}, S.settings.listThemes || {});
      if (empty && route !== "myday") delete lt[route]; else lt[route] = empty ? { bg: "none" } : th;
      S.settings.listThemes = lt; saveSettings();
    }
    applyTheme();
  }
  const dimOf = th => (th && Number.isFinite(+th.dim) ? Math.max(0, Math.min(80, +th.dim)) : 20);
  /** {css, tile} for a theme's bg value, or {missing: true} for a photo kept on another device. */
  function resolveBg(bg, day = today()) {
    if (!bg || bg === "none") return null;
    if (bg === "daily") { const p = presetOf(DAILY[((dayNum(day) % DAILY.length) + DAILY.length) % DAILY.length]); return { css: p[2], tile: !!p[3], preset: p[0] }; }
    if (bg.startsWith("preset:")) { const p = presetOf(bg.slice(7)); return p ? { css: p[2], tile: !!p[3], preset: p[0] } : null; }
    if (bg.startsWith("img:")) { const u = W.imgs.get(bg.slice(4)); return u ? { css: `url("${u}")`, tile: false } : { missing: true }; }
    // w7d (VK-P06): an Unsplash photo used by its own URL (hotlinked, as the Unsplash API guidelines ask); js/wave7-data.js
    if (bg.startsWith("url:")) { const u = bg.slice(4); return /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/.test(u) ? { css: `url("${u}")`, tile: false } : null; }
    return null;
  }
  function applyTheme() {
    const sc = $1("#scroll"); if (!sc || !document.body) return;
    const route = String(S.route || ""); const th = themeOf(route); const r = th ? resolveBg(th.bg) : null; const on = !!(r && r.css);
    document.body.classList.toggle("ux-themed", on);
    if (on) {
      sc.style.setProperty("--ux-bg", r.css); sc.style.setProperty("--ux-bgsize", r.tile ? "auto" : "cover");
      sc.style.setProperty("--ux-scrim", `color-mix(in srgb, var(--bg) ${dimOf(th)}%, transparent)`);
      document.body.dataset.uxBg = th.bg === "daily" ? "daily" : th.bg.split(":")[0];
    } else { ["--ux-bg", "--ux-bgsize", "--ux-scrim"].forEach(p => sc.style.removeProperty(p)); delete document.body.dataset.uxBg; }
  }
  W.applyTheme = applyTheme; W.themeOf = themeOf; W.resolveBg = resolveBg;

  /* Photos: IndexedDB on this device (not synced; a project's theme can point at a photo another device does not have). */
  const LOCAL_MAX = 5 * 1024 * 1024; // the same limit as local file attachments (js/mindwtr-gaps.js)
  const IDB = "trellis-ux-bg-v1";
  const idb = () => new Promise((res, rej) => { try { const rq = indexedDB.open(IDB, 1); rq.onupgradeneeded = () => rq.result.createObjectStore("img", { keyPath: "id" }); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  const idbDo = (mode, fn) => idb().then(db => new Promise((res, rej) => { const tx = db.transaction("img", mode); const rq = fn(tx.objectStore("img")); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); }));
  function addImg(r) {
    const old = W.imgs.get(r.id); if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
    W.imgs.set(r.id, r.blob ? URL.createObjectURL(r.blob) : r.data);
    W.imgMeta = W.imgMeta.filter(m => m.id !== r.id).concat([{ id: r.id, name: r.name, size: r.size, addedAt: r.addedAt }]);
  }
  W.ready = idbDo("readonly", st => st.getAll()).then(all => { (all || []).forEach(addImg); }).catch(() => {}).then(() => { applyTheme(); refresh(); });
  async function shrink(file) {
    if (typeof createImageBitmap !== "function" || /svg/.test(file.type || "")) return file;
    try {
      const bm = await createImageBitmap(file); const k = Math.min(1, 2400 / Math.max(bm.width, bm.height));
      if (k === 1 && file.size < 1.5e6) return file;
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
      const b = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86)); return b && b.size < file.size ? b : file;
    } catch (e) { return file; }
  }
  async function addPhoto(file) {
    if (!file) return null;
    if (!/^image\//.test(file.type || "")) { toast(UT("imgType", "Choose an image file (JPEG, PNG, WebP or GIF).")); return null; }
    if (file.size > LOCAL_MAX) { toast(UT("imgBig", "{name} is over 5 MB. Choose a smaller image.", { name: file.name })); return null; }
    const blob = await shrink(file);
    const rec = { id: newId(), name: String(file.name || "image").slice(0, 120), size: blob.size, type: blob.type || file.type, blob, addedAt: Date.now() };
    addImg(rec);
    try { await idbDo("readwrite", st => st.put(rec)); } catch (e) { toast(UT("imgMem", "Couldn't store the image on this device. It shows until you reload.")); }
    return rec.id;
  }
  async function delPhoto(id) {
    const u = W.imgs.get(id); if (u && u.startsWith("blob:")) URL.revokeObjectURL(u);
    W.imgs.delete(id); W.imgMeta = W.imgMeta.filter(m => m.id !== id);
    try { await idbDo("readwrite", st => st.delete(id)); } catch (e) {}
    applyTheme();
  }
  W.addPhoto = addPhoto; W.delPhoto = delPhoto;

  const routeName = route => {
    if (route.startsWith("project-")) { const p = S.projects[route.slice(8)]; return p ? p.name : ""; }
    const m = typeof routeMeta === "function" ? routeMeta(route) : null; return (m && m.title) || route;
  };
  function tileHTML(route, v, label, css, tile, on, extra = "") {
    const style = css ? `background-image:${css};background-size:${tile ? "auto" : "cover"}` : "";
    return `<button type="button" role="radio" aria-checked="${on}" class="ux-sw ${on ? "on" : ""}" data-act="ux-bg-set" data-route="${esc(route)}" data-v="${esc(v)}" title="${esc(label)}" aria-label="${esc(label)}"><span class="ux-sw-img" style="${esc(style)}">${extra}</span><span class="ux-sw-l">${esc(label)}</span></button>`;
  }
  function themeModalHTML(route) {
    const th = themeOf(route) || {}; const cur = th.bg || "none"; const dim = dimOf(th);
    const missing = cur.startsWith("img:") && !W.imgs.has(cur.slice(4));
    const today0 = resolveBg("daily");
    const tiles = [tileHTML(route, "none", UT("bgNone", "None"), "", false, cur === "none", ic("x")), tileHTML(route, "daily", UT("bgDaily", "Change daily"), today0.css, today0.tile, cur === "daily", ic("review"))]
      .concat(PRESETS.map(p => tileHTML(route, "preset:" + p[0], presetName(p), p[2], !!p[3], cur === "preset:" + p[0])))
      .concat(W.imgMeta.slice().sort((a, b) => a.addedAt - b.addedAt).map(m => tileHTML(route, "img:" + m.id, m.name, `url("${W.imgs.get(m.id)}")`, false, cur === "img:" + m.id)));
    return `<h2>${esc(UT("themeTitle", "Theme for “{name}”", { name: routeName(route) }))}</h2>
      <p class="sub">${esc(UT("themeSubSync", "The choice syncs with your lists. Photos you upload stay on this device."))}</p>
      ${missing ? `<p class="callout ux-miss">${esc(UT("imgMissing", "This list uses a photo that is stored on another device. Pick a background or upload the photo here."))}</p>` : ""}
      <div class="ux-swgrid" role="radiogroup" aria-label="${esc(UT("bgLabel", "Background"))}">${tiles.join("")}
        <label class="ux-sw ux-up" title="${esc(UT("upload", "Upload a photo"))}"><span class="ux-sw-img">${ic("upload")}</span><span class="ux-sw-l">${esc(UT("upload", "Upload a photo"))}</span><input type="file" accept="image/*" hidden data-act-change="ux-bg-upload" data-route="${esc(route)}"></label></div>
      <label class="lbl ux-dimrow">${esc(UT("dim", "Background dimming"))}<span class="hstack"><input type="range" id="uxDim" min="0" max="80" step="5" value="${dim}" data-route="${esc(route)}" aria-label="${esc(UT("dim", "Background dimming"))}"><span class="mono" id="uxDimV">${dim}%</span></span></label>
      <p class="muted ux-small">${esc(UT("dimSub", "Raise it to make the background calmer behind the list. The list itself always sits on a solid card so text stays readable in light and dark themes."))}</p>
      <div class="row-btns"><button type="button" class="btn primary" data-act="close-modal">${esc(UT("done", "Done"))}</button></div>`;
  }
  function openThemeModal(route) { S.ui.uxThemeRoute = route; openModal(`<div class="ux-theme-modal">${themeModalHTML(route)}</div>`); }
  const reThemeModal = () => { const box = $1("#modalWrap .ux-theme-modal"); if (box && S.ui.uxThemeRoute) box.innerHTML = themeModalHTML(S.ui.uxThemeRoute); };
  ACT["ux-theme"] = (el, e) => { if (e) e.stopPropagation(); const route = (el && el.dataset.route) || String(S.route || ""); if (!themable(route)) return; if (typeof ACT["pj-pop"] === "function" && $1("#viewHead .pj-pop")) { const b = $1('#viewHead [data-act="pj-pop"][aria-expanded="true"]'); if (b) b.click(); } openThemeModal(route); };
  ACT["ux-bg-set"] = el => { setTheme(el.dataset.route, { bg: el.dataset.v }); reThemeModal(); refresh(); };
  ACT["ux-bg-upload"] = async el => { const f = el.files && el.files[0]; const route = el.dataset.route; el.value = ""; const id = await addPhoto(f); if (!id) return; setTheme(route, { bg: "img:" + id }); reThemeModal(); refresh(); toast(UT("imgSet", "Background photo set")); };
  ACT["ux-img-del"] = el => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = UT("confirmDel", "Confirm delete"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.textContent = UT("delete", "Delete"); } }, 3000); return; }
    delPhoto(el.dataset.v).then(refresh);
  };
  let dimT = 0;
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "uxDim") return;
    const v = +e.target.value; const lbl = $1("#uxDimV"); if (lbl) lbl.textContent = v + "%";
    const sc = $1("#scroll"); if (sc && document.body.classList.contains("ux-themed")) sc.style.setProperty("--ux-scrim", `color-mix(in srgb, var(--bg) ${v}%, transparent)`);
    clearTimeout(dimT); const route = e.target.dataset.route; dimT = setTimeout(() => setTheme(route, { dim: v }), 250);
  });
  function injectThemeControls() {
    const route = String(S.route || "");
    if (!themable(route)) return;
    const acts = $1("#viewHead .vh-actions");
    if (acts && !acts.querySelector('[data-act="ux-theme"]')) acts.insertAdjacentHTML("afterbegin", `<button type="button" class="icon-btn ux-theme-btn" data-act="ux-theme" title="${esc(UT("themeBtn", "Theme and background"))}" aria-label="${esc(UT("themeBtn", "Theme and background"))}">${ic("palette")}</button>`);
    const menu = $1('#viewHead .pj-actions .pj-pop[role="menu"]');
    if (menu && route.startsWith("project-") && !menu.querySelector('[data-act="ux-theme"]')) {
      const sep = menu.querySelector(".pj-sep"); const html = `<button type="button" class="pj-mi" role="menuitem" data-act="ux-theme">${ic("palette")}${esc(UT("themeMenu", "Theme and background image…"))}</button>`;
      if (sep) sep.insertAdjacentHTML("afterend", html); else menu.insertAdjacentHTML("beforeend", html);
    }
  }
  function lookSettingsHTML() {
    const th = themeOf("myday") || {}; const r = resolveBg(th.bg);
    const label = !th.bg || th.bg === "none" ? UT("bgNone", "None") : th.bg === "daily" ? UT("bgDaily", "Change daily") : th.bg.startsWith("img:") ? UT("bgPhoto", "Photo") : presetName(presetOf(th.bg.slice(7)) || ["", th.bg]);
    const photos = W.imgMeta.slice().sort((a, b) => a.addedAt - b.addedAt);
    return `<div class="ux-lookrow"><span class="ux-sw-img ux-prev" style="${esc(r && r.css ? `background-image:${r.css};background-size:${r.tile ? "auto" : "cover"}` : "")}"></span><div class="stack" style="gap:4px"><b>${esc(UT("mydayBg", "My Day background: {name}", { name: label }))}</b><span class="muted ux-small">${esc(UT("lookSub", "Every list and project can have its own colour, pattern or photo: use the palette button in the list's header (or a project's ⋯ menu)."))}</span></div></div>
      <div><button type="button" class="btn" data-act="ux-theme" data-route="myday">${ic("palette")}${esc(UT("mydayBtn", "Change the My Day background"))}</button></div>
      ${photos.length ? `<div class="lbl">${esc(UT("photosHere", "Photos on this device"))}</div><div class="stack ux-photos">${photos.map(m => `<div class="hstack"><span class="ux-sw-img ux-thumb" style="background-image:url(&quot;${esc(W.imgs.get(m.id))}&quot;)"></span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</span><span class="muted mono ux-small">${esc(typeof fmtSize === "function" ? fmtSize(m.size) : Math.round(m.size / 1024) + " KB")}</span><button type="button" class="btn sm" data-act="ux-img-del" data-v="${esc(m.id)}">${esc(UT("delete", "Delete"))}</button></div>`).join("")}</div>` : ""}`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-look", title: () => UT("lookTitle", "List backgrounds"), html: lookSettingsHTML });

  /* ======================================================================
     2. RICH-TEXT NOTES EDITOR (round-trips to Markdown)
     ====================================================================== */
  const inl1 = s => (typeof mdInline === "function" ? mdInline(s) : esc(s));
  /* Images (js/wave5-big.js): ![alt](attachment:<id>) shows the task's attached image; ![alt](https://…) a web image. */
  const IMG_RE = /!\[([^\]\n]*)\]\((attachment:[A-Za-z0-9_-]+|https:\/\/[^\s)]+)\)/g;
  const imgHTML = (alt, src) => { if (src.startsWith("attachment:")) { const id = src.slice(11); const d = window.W5BRich ? W5BRich.attData(id) : ""; return `<img src="${esc(d)}" alt="${esc(alt)}" data-att="${esc(id)}">`; } return `<img src="${esc(src)}" alt="${esc(alt)}">`; };
  const inl = s => { s = String(s); if (!s.includes("![")) return inl1(s); let out = "", last = 0; s.replace(IMG_RE, (m, alt, src, i) => { out += inl1(s.slice(last, i)) + imgHTML(alt, src); last = i + m.length; return m; }); return out + inl1(s.slice(last)); };
  /* Tables (js/wave5-big.js W5B.splitTables): pipe tables become <table>; the rest goes through the block renderer. */
  const tableHTML = tb => `<table class="ux-table"><thead><tr>${tb.head.map(c => `<th>${inl(c)}</th>`).join("")}</tr></thead><tbody>${tb.rows.map(r => `<tr>${tb.head.map((_, i) => `<td>${inl(r[i] || "") || "<br>"}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  function mdToHtml(src) { const segs = typeof W5B !== "undefined" && W5B.splitTables ? W5B.splitTables(src) : [{ text: String(src || "") }]; return segs.map(g => (g.table ? tableHTML(g.table) : mdBlocksHtml(g.text))).join(""); }
  /** Markdown → editor HTML. Every piece of text goes through esc()/mdInline, so the output is safe by construction. */
  function mdBlocksHtml(src) {
    const lines = String(src || "").replace(/\r\n?/g, "\n").split("\n");
    let out = "", para = [], code = null; const stack = [];
    const flushP = () => { if (para.length) { out += `<p>${para.map(inl).join("<br>")}</p>`; para = []; } };
    const closeTo = ind => { while (stack.length && stack[stack.length - 1].indent > ind) out += `</li></${stack.pop().type}>`; };
    for (const ln of lines) {
      if (code !== null) { if (/^\s*```/.test(ln)) { out += `<pre><code>${esc(code.join("\n"))}</code></pre>`; code = null; } else code.push(ln); continue; }
      if (/^\s*```/.test(ln)) { flushP(); closeTo(-1); code = []; continue; }
      let m;
      if ((m = /^(#{1,6})\s+(.*)$/.exec(ln))) { flushP(); closeTo(-1); const n = m[1].length; out += `<h${n}>${inl(m[2])}</h${n}>`; continue; }
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(ln)) { flushP(); closeTo(-1); out += "<hr>"; continue; }
      if ((m = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.*)$/.exec(ln))) {
        flushP(); const ind = m[1].replace(/\t/g, "  ").length; const type = /\d/.test(m[2]) ? "ol" : "ul";
        const top = stack[stack.length - 1];
        if (top && ind > top.indent) { out += `<${type}>`; stack.push({ type, indent: ind }); }
        else {
          closeTo(ind); const cur = stack[stack.length - 1];
          if (cur && cur.indent === ind && cur.type === type) out += "</li>";
          else { if (cur && cur.indent === ind) out += `</li></${stack.pop().type}>`; out += `<${type}>`; stack.push({ type, indent: ind }); }
        }
        out += m[3] !== undefined ? `<li class="ux-task"><input type="checkbox" ${m[3] !== " " ? "checked" : ""}> ${inl(m[4])}` : `<li>${inl(m[4])}`;
        continue;
      }
      if ((m = /^>\s?(.*)$/.exec(ln))) { flushP(); closeTo(-1); out += `<blockquote>${inl(m[1])}</blockquote>`; continue; }
      if (!ln.trim()) { flushP(); closeTo(-1); continue; }
      if (stack.length && /^\s+\S/.test(ln)) { out += "<br>" + inl(ln.trim()); continue; }
      closeTo(-1); para.push(ln);
    }
    if (code !== null) out += `<pre><code>${esc(code.join("\n"))}</code></pre>`;
    flushP(); closeTo(-1);
    return out;
  }
  const RT_TAGS = ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "b", "em", "i", "s", "del", "strike", "code", "pre", "a", "ul", "ol", "li", "blockquote", "hr", "input", "span", "div", "table", "thead", "tbody", "tr", "th", "td", "img"];
  const purify = html => (window.DOMPurify && typeof window.DOMPurify.sanitize === "function" ? window.DOMPurify.sanitize(html, { ALLOWED_TAGS: RT_TAGS, ALLOWED_ATTR: ["href", "type", "checked", "class", "src", "alt", "data-att"] }) : null);
  /** Editor HTML (safe) for Markdown notes: our escape-based renderer, then DOMPurify as a second pass when it loaded. */
  const editorHTML = md => { const h = mdToHtml(md); const p = purify(h); return p == null ? h : p; };
  /* Editor DOM → Markdown. Only the constructs below survive; everything else becomes plain text. */
  function inlMd(node) {
    let s = "";
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { s += n.nodeValue.replace(/​/g, "").replace(/ /g, " "); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (tag === "BR") { s += "\n"; return; }
      if (tag === "INPUT") return;
      if (tag === "IMG") { const id = n.getAttribute("data-att"), src = n.getAttribute("src") || "", alt = (n.getAttribute("alt") || "").replace(/[[\]\n]/g, ""); s += id ? `![${alt}](attachment:${id})` : /^https:\/\//i.test(src) ? `![${alt}](${src})` : ""; return; }
      const inner = inlMd(n);
      const wrap = mk => { if (!inner.trim()) return inner; const lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0]; return lead + mk + inner.trim() + mk + trail; };
      if (tag === "STRONG" || tag === "B") s += wrap("**");
      else if (tag === "EM" || tag === "I") s += wrap("*");
      else if (tag === "S" || tag === "DEL" || tag === "STRIKE") s += wrap("~~");
      else if (tag === "CODE") s += n.textContent ? "`" + n.textContent.replace(/`/g, "") + "`" : "";
      else if (tag === "A") { const href = n.getAttribute("href") || ""; const txt = inner.trim(); s += !/^(https?:|mailto:)/i.test(href) ? inner : !txt || txt === href ? href : `[${txt}](${href})`; }
      else if (/^(P|DIV|H[1-6]|LI|BLOCKQUOTE)$/.test(tag)) s += "\n" + inner + "\n";
      else s += inner;
    });
    return s;
  }
  const inlOf = nodes => { const d = document.createElement("span"); nodes.forEach(n => d.appendChild(n.cloneNode(true))); return inlMd(d); };
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|PRE|HR|TABLE)$/;
  function listMd(list, indent) {
    const ordered = list.tagName === "OL"; let i = 1; const lines = [];
    [...list.children].forEach(li => {
      if (/^(UL|OL)$/.test(li.tagName)) { lines.push(listMd(li, indent + 2)); return; }
      if (li.tagName !== "LI") return;
      const cb = li.querySelector(":scope > input[type=checkbox], :scope > p > input[type=checkbox]");
      const own = [], subs = [];
      li.childNodes.forEach(n => { if (n.nodeType === 1 && /^(UL|OL)$/.test(n.tagName)) subs.push(n); else if (n.nodeType === 1 && /^(P|DIV)$/.test(n.tagName)) own.push(...n.childNodes); else own.push(n); });
      const marker = ordered ? `${i++}.` : "-";
      const text = inlOf(own).replace(/\s*\n\s*/g, " ").trim();
      lines.push(" ".repeat(indent) + marker + " " + (cb ? (cb.checked ? "[x] " : "[ ] ") : "") + text);
      subs.forEach(sub => lines.push(listMd(sub, indent + (ordered ? 3 : 2))));
    });
    return lines.join("\n");
  }
  function blocksMd(root) {
    const out = []; let run = [];
    const flush = () => { if (run.length) { const t = inlOf(run).replace(/^\n+|\n+$/g, ""); if (t.trim()) out.push(t.replace(/[ \t]+$/gm, "")); run = []; } };
    root.childNodes.forEach(n => {
      if (n.nodeType === 1 && BLOCK.test(n.tagName)) {
        flush(); const tag = n.tagName;
        if (tag === "P" || tag === "DIV") { if ([...n.children].some(c => BLOCK.test(c.tagName))) out.push(...blocksMd(n)); else { const t = inlMd(n).replace(/^\n+|\n+$/g, ""); if (t.trim()) out.push(t); } }
        else if (/^H[1-6]$/.test(tag)) { const t = inlMd(n).replace(/\s*\n\s*/g, " ").trim(); if (t) out.push("#".repeat(+tag[1]) + " " + t); }
        else if (tag === "UL" || tag === "OL") { const t = listMd(n, 0); if (t.trim()) out.push(t); }
        else if (tag === "BLOCKQUOTE") { const inner = blocksMd(n).join("\n\n"); if (inner.trim()) out.push(inner.split("\n").map(l => "> " + l).join("\n")); }
        else if (tag === "PRE") out.push("```\n" + n.textContent.replace(/\n$/, "") + "\n```");
        else if (tag === "HR") out.push("---");
        else if (tag === "TABLE") { const rows = [...n.querySelectorAll("tr")].map(r => [...r.children].map(c => inlMd(c).replace(/\s*\n\s*/g, " ").trim())); const t = typeof W5B !== "undefined" && W5B.tableToMd ? W5B.tableToMd(rows) : rows.map(r => r.join(" | ")).join("\n"); if (t.trim()) out.push(t); }
        else { const t = inlMd(n).trim(); if (t) out.push(t); }
      } else run.push(n);
    });
    flush();
    return out;
  }
  const htmlToMd = root => (window.AFE && AFE.htmlToMd ? AFE.htmlToMd(root) : blocksMd(root).join("\n\n").replace(/\n{3,}/g, "\n\n").trim()); // wave 8: js/notes/editor.js owns the format when loaded
  W.mdToHtml = mdToHtml; W.htmlToMd = htmlToMd; W.saveRich = ed => saveRich(ed);
  W.roundTrip = md => { const d = document.createElement("div"); d.innerHTML = editorHTML(md); return htmlToMd(d); };

  const EL_DEF = { mode: "panel", notes: "preview", hidden: {}, order: ["scheduling", "organization", "details"], fields: [] };
  const EL = () => Object.assign({}, EL_DEF, S.settings.editorLayout || {});
  const notesMode = id => { const nm = S.ui.notesMode || (S.ui.notesMode = {}); return nm[id]; };
  if (typeof openDrawer === "function") {
    const od0 = openDrawer;
    openDrawer = function (id) { // eslint-disable-line no-global-assign
      const nm = S.ui.notesMode || (S.ui.notesMode = {}); const pref = EL().notes;
      if (id && nm[id] === undefined && (pref === "edit" || pref === "rich")) nm[id] = pref;
      return od0.apply(this, arguments);
    };
  }
  const RT_BTNS = [["bold", "B", "Bold"], ["italic", "I", "Italic"], ["strike", "S", "Strikethrough"], ["h1", "H1", "Heading"], ["h2", "H2", "Subheading"], ["ul", "•", "Bulleted list"], ["ol", "1.", "Numbered list"], ["task", "☐", "Checklist"], ["quote", "❝", "Quote"], ["code", "</>", "Code"], ["link", "🔗", "Link"], ["table", "▦", "Table (inside a table: add a row)"], ["image", "🖼", "Image from attachments"]];
  function decorateNotes() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t) return;
    const host = $1("#d-notes", dr) || $1("#d-notes-preview", dr); if (!host) return;
    const box = host.parentElement; const head = box && box.querySelector(".section-t .hstack"); const mode = notesMode(t.id);
    if (head && !head.querySelector(".ux-rich-btn")) {
      const btn = `<button type="button" class="ux-rich-btn ${mode === "rich" ? "on" : ""}" data-act="ux-notes-mode" data-v="rich" aria-pressed="${mode === "rich"}">${esc(UT("rich", "Rich text"))}</button>`;
      const seg = head.querySelector(".seg");
      if (seg) { seg.insertAdjacentHTML("beforeend", btn); if (mode === "rich") seg.querySelectorAll("button:not(.ux-rich-btn)").forEach(b => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); }); }
      else head.insertAdjacentHTML("afterbegin", `<span class="seg sm ux-seg" role="group" aria-label="${esc(UT("notesView", "Notes editor"))}"><button type="button" class="${mode === "rich" ? "" : "on"}" data-act="ux-notes-mode" data-v="edit" aria-pressed="${mode !== "rich"}">${esc(UT("markdown", "Markdown"))}</button>${btn}</span>`);
    }
    if (mode !== "rich") return;
    const wrap = document.createElement("div"); wrap.className = "ux-rt";
    wrap.innerHTML = `<div class="ux-rt-bar" role="toolbar" aria-label="${esc(UT("rtBar", "Formatting"))}">${RT_BTNS.map(([v, l, n]) => `<button type="button" class="ux-rt-b" data-act="ux-rt" data-v="${v}" title="${esc(UT("rt." + v, n))}" aria-label="${esc(UT("rt." + v, n))}">${esc(l)}</button>`).join("")}</div>
      <form class="ux-rt-link hstack" data-form="ux-rt-link" ${S.ui.uxLink ? "" : "hidden"}><input class="ctl" name="url" placeholder="https://…" aria-label="${esc(UT("linkUrl", "Link address"))}"><button class="btn sm primary">${esc(UT("linkAdd", "Add link"))}</button></form>
      <div class="ux-rich md-notes" id="ux-rich" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${esc(UT("richAria", "Notes (rich text)"))}" data-ph="${esc(UT("richPh", "Add notes… Type # for a heading, - for a list, [ ] for a checklist."))}" spellcheck="true">${editorHTML(t.notes || "")}</div>`;
    host.replaceWith(wrap);
  }
  function saveRich(ed) {
    const t = S.tasks[S.openId]; if (!t || !ed) return;
    const md = htmlToMd(ed); if (md === (t.notes || "")) return;
    t.notes = md; saveTaskSoon(t); scheduleRender();
  }
  ACT["ux-notes-mode"] = (el, e, c) => {
    (S.ui.notesMode = S.ui.notesMode || {})[S.openId] = c.v; S.ui.uxLink = false; renderDrawer();
    setTimeout(() => { const ed = c.v === "rich" ? $1("#ux-rich") : $1("#d-notes"); if (ed) ed.focus(); }, 0);
  };
  const edNow = () => $1("#ux-rich");
  const blockOfSel = ed => { const s = getSelection(); let n = s && s.anchorNode; while (n && n !== ed && !(n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE)$/.test(n.tagName))) n = n.parentNode; return n || ed; };
  function makeTask(ed) {
    document.execCommand("insertUnorderedList");
    const li = (() => { let n = getSelection().anchorNode; while (n && n !== ed && n.nodeName !== "LI") n = n.parentNode; return n && n.nodeName === "LI" ? n : null; })();
    if (li && !li.querySelector(":scope > input[type=checkbox]")) {
      const cb = document.createElement("input"); cb.type = "checkbox"; const sp = document.createTextNode("\u00a0");
      li.insertBefore(sp, li.firstChild); li.insertBefore(cb, sp); li.classList.add("ux-task");
      const r = document.createRange(); r.setStart(sp, 1); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
  }
  function rtCommand(v, ed) {
    ed.focus();
    const block = tag => { const cur = blockOfSel(ed); document.execCommand("formatBlock", false, cur && cur.nodeName === tag.toUpperCase() ? "<p>" : `<${tag}>`); };
    if (v === "bold") document.execCommand("bold");
    else if (v === "italic") document.execCommand("italic");
    else if (v === "strike") document.execCommand("strikeThrough");
    else if (v === "h1") block("h1");
    else if (v === "h2") block("h2");
    else if (v === "h3") block("h3");
    else if (v === "ul") document.execCommand("insertUnorderedList");
    else if (v === "ol") document.execCommand("insertOrderedList");
    else if (v === "quote") block("blockquote");
    else if (v === "task") makeTask(ed);
    else if (v === "code") { const txt = String(getSelection()); document.execCommand("insertHTML", false, `<code>${esc(txt || "code")}</code>&#8203;`); }
    else if ((v === "table" || v === "image") && window.W5BRich) { W5BRich.cmd(v, ed); return; } // js/wave5-big.js
    else if (v === "link") { const s = getSelection(); W.range = s.rangeCount ? s.getRangeAt(0).cloneRange() : null; S.ui.uxLink = true; const f = $1("#drawer .ux-rt-link"); if (f) { f.hidden = false; f.url.focus(); } return; }
    saveRich(ed);
  }
  ACT["ux-rt"] = (el, e, c) => { const ed = edNow(); if (ed) rtCommand(c.v, ed); };
  ACT["form:ux-rt-link"] = f => {
    let url = f.url.value.trim(); const ed = edNow(); S.ui.uxLink = false; f.hidden = true; if (!url || !ed) return;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = "https://" + url;
    if (!/^(https?:|mailto:)/i.test(url)) { toast(UT("linkBad", "Links must start with http, https or mailto.")); return; }
    ed.focus(); const s = getSelection(); if (W.range) { s.removeAllRanges(); s.addRange(W.range); }
    if (s.isCollapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(url)}</a>&#8203;`); else document.execCommand("createLink", false, url);
    saveRich(ed);
  };
  document.addEventListener("mousedown", e => { if (e.target.closest && e.target.closest(".ux-rt-bar")) e.preventDefault(); }, true);
  /* Markdown shortcuts while typing (after a space): block prefixes and closed inline markers. */
  function mdShortcut(ed) {
    const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return false;
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node)) return false;
    const block = blockOfSel(ed); const r = document.createRange();
    try { r.setStart(block, 0); r.setEnd(node, sel.anchorOffset); } catch (e) { return false; }
    const before = r.toString().replace(/ /g, " ");
    const rules = [[/^# $/, "h1"], [/^## $/, "h2"], [/^### $/, "h3"], [/^[-*+] $/, "ul"], [/^1[.)] $/, "ol"], [/^> $/, "quote"], [/^\[ ?\] $/, "task"], [/^\[[xX]\] $/, "taskx"]];
    for (const [re, kind] of rules) {
      if (!re.test(before) || block.nodeName === "LI" && !/task/.test(kind)) continue;
      sel.removeAllRanges(); sel.addRange(r); document.execCommand("delete");
      if (kind === "taskx") { makeTask(ed); const li = blockOfSel(ed); const cb = li && li.querySelector && li.querySelector("input[type=checkbox]"); if (cb) cb.checked = true; }
      else rtCommand(kind, ed);
      return true;
    }
    const txt = node.nodeValue.slice(0, sel.anchorOffset).replace(/ /g, " ");
    const m = /(\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|`([^`\n]+)`|(?:^|[^*])\*([^*\s][^*\n]*)\*) $/.exec(txt);
    if (m) {
      const whole = m[5] !== undefined ? "*" + m[5] + "*" : m[1]; const start = txt.length - 1 - whole.length; // wave 8: keep the character before *italic*
      const html = m[2] ? `<strong>${esc(m[2])}</strong>` : m[3] ? `<del>${esc(m[3])}</del>` : m[4] ? `<code>${esc(m[4])}</code>` : `<em>${esc(m[5])}</em>`;
      const rr = document.createRange(); rr.setStart(node, start); rr.setEnd(node, sel.anchorOffset);
      sel.removeAllRanges(); sel.addRange(rr); document.execCommand("insertHTML", false, html + "&nbsp;");
      return true;
    }
    return false;
  }
  document.addEventListener("input", e => {
    const ed = e.target; if (!ed || ed.id !== "ux-rich" || ed.hasAttribute("data-afe")) return; // data-afe: js/notes/editor.js handles it
    if (e.inputType === "insertText" && e.data === " ") mdShortcut(ed);
    saveRich(ed);
  });
  document.addEventListener("change", e => { const ed = e.target && e.target.closest && e.target.closest("#ux-rich:not([data-afe])"); if (ed) saveRich(ed); });
  document.addEventListener("click", e => { const cb = e.target; if (cb && cb.tagName === "INPUT" && cb.type === "checkbox" && cb.closest("#ux-rich:not([data-afe])")) { const ed = cb.closest("#ux-rich"); ed.focus({ preventScroll: true }); setTimeout(() => saveRich(ed), 0); } });
  document.addEventListener("paste", e => {
    const ed = e.target && e.target.closest && e.target.closest("#ux-rich:not([data-afe])"); if (!ed || !e.clipboardData) return;
    if ([...(e.clipboardData.files || [])].length) return; // images: the attachment paste handler (js/mindwtr-gaps.js)
    const html = e.clipboardData.getData("text/html"), text = e.clipboardData.getData("text/plain");
    e.preventDefault();
    const clean = html ? purify(html) : null; // pasted HTML only with DOMPurify; otherwise its plain text
    if (clean != null && clean.trim()) document.execCommand("insertHTML", false, clean);
    else if (/^\s{0,3}(#{1,6}\s|[-*+]\s|\d+[.)]\s|>\s|```)|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:|^\s*\|?[^\n]*\|[^\n]*\n\s*\|?\s*:?-{3,}/m.test(text)) document.execCommand("insertHTML", false, editorHTML(text)); // wave 6: pipe tables too
    else document.execCommand("insertText", false, text);
    saveRich(ed);
  }, true);

  /* ======================================================================
     3. TASK EDITOR LAYOUT (Mindwtr: In-row / Pop-up, visible fields, order)
     ====================================================================== */
  /* [key, English label, section, selector inside the drawer, has a value?] */
  const FIELDS = [
    ["area", "Area", "basic", "#d-area", t => !!t.areaId],
    ["contexts", "Contexts", "basic", "#d-newctx", t => (t.contexts || []).length > 0],
    ["tags", "Tags", "basic", "#d-newtag", t => (t.tags || []).length > 0],
    ["priority", "Priority", "basic", '[data-act="d-prio"]', t => (t.priority || 0) > 0],
    ["due", "Due", "scheduling", "#d-due", t => !!t.due],
    ["planned", "Planned", "scheduling", "#d-planned", t => !!t.planned],
    ["start", "Start / defer", "scheduling", "#d-start", t => !!t.start],
    ["startLead", "Start lead", "scheduling", '[data-f="relStart"]', t => !!t.relStart],
    ["review", "Review", "scheduling", "#d-reviewAt", t => !!t.reviewAt],
    ["end", "End", "scheduling", "#d-end", t => !!t.end],
    ["repeat", "Repeat", "scheduling", '[data-f^="rec"]', t => !!t.recurrence],
    ["reminders", "Reminders", "scheduling", '#d-rem-custom, [data-act="rem-add"], [data-f="remindMode"]', t => (t.reminders || []).length > 0],
    ["assignee", "Assigned to", "organization", "#d-assignee", t => !!t.assignee],
    ["energy", "Energy", "organization", '[data-act="d-energy"]', t => !!t.energy],
    ["estimate", "Time estimate", "organization", "#d-est", t => !!t.estimate],
    ["location", "Location", "organization", "#d-loc", t => !!t.location],
    ["color", "Colour", "organization", '[data-act="d-color"]', t => !!t.color],
    ["progress", "Progress", "organization", "#d-pct", t => !!t.percent],
    ["checklist", "Checklist", "details", "#d-newstep", t => (t.steps || []).length > 0],
    ["notes", "Notes", "details", "#d-notes, #d-notes-preview, #ux-rich", t => !!String(t.notes || "").trim()],
    ["files", "Links and files", "details", "#d-linkurl", t => (t.links || []).length + (t.attachments || []).length > 0],
    ["relations", "Relations", "details", "#d-relq", t => (t.relations || []).length > 0],
    ["comments", "Comments", "details", "#d-cmt", t => (t.comments || []).length > 0],
  ];
  const SECTIONS = [["scheduling", "Scheduling"], ["organization", "Organization"], ["details", "Details"]];
  const fieldLabel = f => UT("f." + f[0], f[1]);
  const secLabel = k => UT("sec." + k, (SECTIONS.find(s => s[0] === k) || [k, k])[1]);
  const fieldOrder = () => { const o = (EL().fields || []).filter(k => FIELDS.some(f => f[0] === k)); return o.concat(FIELDS.map(f => f[0]).filter(k => !o.includes(k))); };
  const sectionOrder = () => { const o = (EL().order || []).filter(k => SECTIONS.some(s => s[0] === k)); return o.concat(SECTIONS.map(s => s[0]).filter(k => !o.includes(k))); };
  /** The drawer elements that make up one field: [label, control] in a .fields grid, or one block in Details. */
  function partsOf(el) {
    let n = el; while (n && n.parentElement && !(n.parentElement.classList && n.parentElement.classList.contains("fields"))) n = n.parentElement;
    if (n && n.parentElement) { if (n.tagName === "LABEL") return [n, n.nextElementSibling].filter(Boolean); const lab = n.previousElementSibling; return lab && lab.tagName === "LABEL" ? [lab, n] : [n]; }
    const b = el.closest(".dsec-b"); if (!b) return null; n = el; while (n.parentElement && n.parentElement !== b) n = n.parentElement;
    return n.parentElement === b ? [n] : null;
  }
  function decorateLayout() {
    const dr = $1("#drawer"); const t = S.tasks[S.openId]; if (!dr || !t || dr.hidden) return;
    const el = EL(); const hid = el.hidden || {}; const showAll = S.ui.uxMore === t.id;
    const found = new Map();
    FIELDS.forEach(f => { const c = dr.querySelector(f[3]); const parts = c && partsOf(c); if (parts) found.set(f[0], parts); });
    // field order: known fields fill their own slots in the user's order (unknown rows stay where they are)
    if ((el.fields || []).length) {
      const ord = fieldOrder();
      const containers = new Set([...found.values()].map(p => p[0].parentElement));
      containers.forEach(box => {
        const keys = [...found.keys()].filter(k => found.get(k)[0].parentElement === box);
        if (keys.length < 2) return;
        const sorted = keys.slice().sort((a, b) => ord.indexOf(a) - ord.indexOf(b));
        // rows before the first known field stay first; the known fields follow in the user's order; any other rows go after
        const all = [...box.childNodes]; const known = new Set(keys.flatMap(k => found.get(k)));
        const firstIdx = all.findIndex(n => known.has(n));
        const after = all.slice(firstIdx).filter(n => !known.has(n));
        sorted.forEach(k => found.get(k).forEach(n => box.appendChild(n))); after.forEach(n => box.appendChild(n));
      });
    }
    // section order
    if ((el.order || []).length) { const box = dr.querySelector(".dsecs"); if (box) sectionOrder().forEach(k => { const s = box.querySelector(`:scope > .dsec[data-dsec="${k}"]`); if (s) box.appendChild(s); }); }
    // hidden fields (empty ones only; a field with a value always shows)
    let nHidden = 0;
    found.forEach((parts, k) => { const f = FIELDS.find(x => x[0] === k); const hide = hid[k] && !showAll && !f[4](t); parts.forEach(p => p.classList.toggle("ux-fhide", !!hide)); if (hide) nHidden++; });
    const old = dr.querySelector(".ux-more"); if (old) old.remove();
    const anyHidden = Object.keys(hid).some(k => hid[k]);
    if (nHidden || (showAll && anyHidden)) {
      const body = dr.querySelector(".dsecs"); if (body) body.insertAdjacentHTML("afterend", `<div class="ux-more"><button type="button" class="btn sm" data-act="ux-more">${esc(showAll ? UT("lessFields", "Hide empty fields again") : UT("moreFields", "Show {count, plural, one {# more field} other {# more fields}}", { count: nHidden }))}</button></div>`);
    }
  }
  ACT["ux-more"] = () => { const id = S.openId; S.ui.uxMore = S.ui.uxMore === id ? null : id; renderDrawer(); };
  /* Editor mode: side panel (default), Pop-up (centred dialog) or In-row (opens under the task's row). */
  let inrowRO = null, inrowPos = null;
  function placeEditor() {
    const mode = EL().mode; const dr = $1("#drawer"); if (!dr || !document.body) return;
    document.body.dataset.uxEditor = mode; inrowPos = null;
    const sc = $1("#scroll");
    if (mode !== "inrow") {
      if (dr.parentElement !== document.body) document.body.appendChild(dr);
      dr.classList.remove("ux-inrow", "ux-inrow-float"); dr.style.removeProperty("top"); dr.style.removeProperty("left"); dr.style.removeProperty("width");
      $all(".ux-inrow-gap").forEach(g => g.remove()); return;
    }
    if (!sc) return;
    const row = S.openId && !dr.hidden ? $1(`#viewBody .row[data-id="${CSS.escape(S.openId)}"]`) : null;
    $all(".ux-inrow-gap").forEach(g => { if (!row || g.previousElementSibling !== row) g.remove(); });
    if (!row) { if (dr.parentElement !== document.body) document.body.appendChild(dr); dr.classList.remove("ux-inrow"); dr.classList.toggle("ux-inrow-float", !dr.hidden); return; }
    if (dr.parentElement !== sc) sc.appendChild(dr);
    dr.classList.add("ux-inrow"); dr.classList.remove("ux-inrow-float");
    let gap = row.nextElementSibling && row.nextElementSibling.classList.contains("ux-inrow-gap") ? row.nextElementSibling : null;
    if (!gap) { gap = document.createElement("div"); gap.className = "ux-inrow-gap"; gap.setAttribute("aria-hidden", "true"); row.after(gap); }
    const pos = () => {
      if (!gap.isConnected || !row.isConnected) return;
      gap.style.height = dr.offsetHeight + 12 + "px";
      const sr = sc.getBoundingClientRect(), gr = gap.getBoundingClientRect(), rr = row.getBoundingClientRect();
      dr.style.top = gr.top - sr.top + sc.scrollTop + 4 + "px"; dr.style.left = rr.left - sr.left + sc.scrollLeft + "px"; dr.style.width = rr.width + "px";
    };
    pos(); inrowPos = pos;
    // wave 12 (R3-295 / R9-A37scroll): later render hooks and the list scrolling to the opened row move the row after this
    // first measure, so re-measure on the next frames and whenever the editor or the list changes size
    requestAnimationFrame(() => { if (inrowPos === pos) { pos(); requestAnimationFrame(() => { if (inrowPos === pos) pos(); }); } });
    if (typeof ResizeObserver === "function") {
      if (!inrowRO) inrowRO = new ResizeObserver(() => { const g = $1(".ux-inrow-gap"); if (g && EL().mode === "inrow" && inrowPos) inrowPos(); });
      inrowRO.disconnect(); inrowRO.observe(dr); const vb = $1("#viewBody"); if (vb) inrowRO.observe(vb);
    }
  }
  W.placeEditor = placeEditor;
  /* The drawer's plain notes textarea and synced changes (round-3 audit fix, FULL-PLANE bug 2; js/sync/edit-merge.js): a sync
     that changes the open task's notes is taken in (the caret stays at its text), and a save from a textarea that still
     showed the old notes writes only the blocks the user changed. The rich editor registers itself (js/notes/editor.js). */
  let notesTrack = null;
  W.drawerHooks.push(() => {
    const ta = $1("#drawer #d-notes"); const t = S.tasks[S.openId];
    if (notesTrack && (!ta || notesTrack.el !== ta)) { notesTrack.close(); notesTrack = null; }
    if (!ta || !t || notesTrack || typeof EditMerge !== "object" || ta.readOnly || ta.disabled) return;
    const id = t.id;
    notesTrack = EditMerge.track("tasks", id, "notes", {
      value: t.notes || "", get: () => ta.value, alive: () => ta.isConnected,
      set: text => {
        const old = ta.value; if (old === text) return; const focused = document.activeElement === ta; const a = ta.selectionStart, b = ta.selectionEnd;
        let p = 0; while (p < old.length && p < text.length && old[p] === text[p]) p++;
        let s = 0; while (s < old.length - p && s < text.length - p && old[old.length - 1 - s] === text[text.length - 1 - s]) s++;
        const map = x => (x <= p ? x : x >= old.length - s ? x + text.length - old.length : Math.min(x, text.length - s));
        ta.value = text; if (focused) { try { ta.setSelectionRange(map(a), map(b)); } catch (e) { /* not a text control */ } }
      },
      write: text => { const x = S.tasks[id]; if (!x) return; x.notes = text; saveTaskSoon(x); }
    });
    notesTrack.el = ta;
  });
  if (typeof closeDrawer === "function") {
    const cd0 = closeDrawer;
    closeDrawer = function () { const r = cd0.apply(this, arguments); $all(".ux-inrow-gap").forEach(g => g.remove()); const dr = $1("#drawer"); if (dr) dr.classList.remove("ux-inrow-float"); return r; }; // eslint-disable-line no-global-assign
  }
  if (typeof renderDrawer === "function") {
    const rd0 = renderDrawer;
    renderDrawer = function () { // eslint-disable-line no-global-assign
      const r = rd0.apply(this, arguments);
      try { decorateNotes(); } catch (e) { console.error(e); }
      try { decorateLayout(); } catch (e) { console.error(e); }
      W.drawerHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } }); // wave 12: after-render hooks for the editor (js/wave12-ui.js)
      try { placeEditor(); } catch (e) { console.error(e); }
      return r;
    };
  }
  const setEL = patch => { S.settings.editorLayout = Object.assign({}, EL(), patch); saveSettings(); placeEditor(); if (S.openId && typeof renderDrawer === "function" && !$1("#drawer").hidden) renderDrawer(); refresh(); };
  ACT["ux-el-mode"] = (el, e, c) => setEL({ mode: c.v });
  ACT["ux-el-notes"] = (el, e, c) => setEL({ notes: c.v });
  ACT["ux-el-show"] = el => { const hid = Object.assign({}, EL().hidden || {}); if (el.checked) delete hid[el.dataset.v]; else hid[el.dataset.v] = true; setEL({ hidden: hid }); };
  ACT["ux-el-move"] = (el, e, c) => {
    const [kind, key, d] = String(c.v).split(":"); const list = kind === "sec" ? sectionOrder() : fieldOrder();
    const i = list.indexOf(key); let j = i + +d;
    if (kind === "field") { const sec = (FIELDS.find(f => f[0] === key) || [])[2]; while (j >= 0 && j < list.length && (FIELDS.find(f => f[0] === list[j]) || [])[2] !== sec) j += +d; }
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setEL(kind === "sec" ? { order: list } : { fields: list });
  };
  ACT["ux-el-reset"] = () => { S.settings.editorLayout = null; delete S.settings.editorLayout; saveSettings(); placeEditor(); refresh(); if (S.openId && !$1("#drawer").hidden) renderDrawer(); };
  function editorSettingsHTML() {
    const el = EL(); const seg = (act, cur, opts) => `<span class="seg">${opts.map(([v, l]) => `<button type="button" class="${cur === v ? "on" : ""}" aria-pressed="${cur === v}" data-act="${act}" data-v="${v}">${esc(l)}</button>`).join("")}</span>`;
    const mv = (kind, key, i, n) => `<button type="button" class="icon-btn sm" data-act="ux-el-move" data-v="${kind}:${key}:-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(UT("moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="ux-el-move" data-v="${kind}:${key}:1" ${i === n - 1 ? "disabled" : ""} aria-label="${esc(UT("moveDown", "Move down"))}">↓</button>`;
    const so = sectionOrder(); const fo = fieldOrder();
    const bySec = sec => fo.filter(k => (FIELDS.find(f => f[0] === k) || [])[2] === sec);
    const fieldRows = ["basic"].concat(so).map(sec => { const ks = bySec(sec); return `<div class="ux-elsec"><div class="lbl">${esc(sec === "basic" ? UT("sec.basic", "Basic") : secLabel(sec))}</div>${ks.map((k, i) => { const f = FIELDS.find(x => x[0] === k); return `<div class="ux-elrow"><label class="switch"><input type="checkbox" data-act-change="ux-el-show" data-v="${k}" ${(el.hidden || {})[k] ? "" : "checked"}><span>${esc(fieldLabel(f))}</span></label><span class="hstack">${mv("field", k, i, ks.length)}</span></div>`; }).join("")}</div>`; }).join("");
    return `<p class="muted ux-small">${esc(UT("elSub", "Task editor layout: how the task editor opens and which fields it shows."))}</p>
      <div class="fl-field">${esc(UT("elMode", "Open the editor"))}${seg("ux-el-mode", el.mode, [["panel", UT("modePanel", "Side panel")], ["popup", UT("modePopup", "Pop-up")], ["inrow", UT("modeInrow", "In-row")]])}<div class="sub">${esc(UT("elModeSub", "Pop-up opens a centred editor without shifting the list (details on the left, properties on the right in wide windows). In-row opens the editor right under the task's row."))}</div></div>
      <div class="fl-field">${esc(UT("elNotes", "Notes open in"))}${seg("ux-el-notes", el.notes, [["preview", UT("notesPreview", "Preview")], ["edit", UT("markdown", "Markdown")], ["rich", UT("rich", "Rich text")]])}</div>
      <div class="lbl">${esc(UT("elSecs", "Section order"))}</div><div class="ux-elsec">${so.map((k, i) => `<div class="ux-elrow"><span>${esc(secLabel(k))}</span><span class="hstack">${mv("sec", k, i, so.length)}</span></div>`).join("")}</div>
      <div class="lbl">${esc(UT("elFields", "Visible fields"))}</div><p class="muted ux-small">${esc(UT("elFieldsSub", "Hidden fields still show when a task has a value in them, and under “Show more fields” in the editor."))}</p>${fieldRows}
      <div><button type="button" class="btn sm" data-act="ux-el-reset">${esc(UT("elReset", "Reset the editor layout"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-editor", title: () => UT("elTitle", "Task editor layout"), html: editorSettingsHTML });

  /* ======================================================================
     4. QUICK ADD: INLINE TOKEN HIGHLIGHTING, CLICK TO KEEP LITERAL, PER-TOKEN SWITCHES
     ====================================================================== */
  const QA_IDS = ["qa", "capText"];
  const LIT = new Map(); // input id → {val, lits: [{s, e, text}]}
  const litRec = el => { let r = LIT.get(el.id); if (!r) { r = { val: el.value, lits: [] }; LIT.set(el.id, r); } return r; };
  function trackEdit(el) {
    const r = litRec(el); const o = r.val, n = el.value; if (o === n) return;
    if (!n || !r.lits.length) { if (!n) r.lits = []; r.val = n; return; }
    let p = 0; while (p < o.length && p < n.length && o[p] === n[p]) p++;
    let s = 0; while (s < o.length - p && s < n.length - p && o[o.length - 1 - s] === n[n.length - 1 - s]) s++;
    const oe = o.length - s, d = n.length - o.length;
    r.lits = r.lits.filter(l => l.e <= p || l.s >= oe).map(l => (l.s >= oe ? { s: l.s + d, e: l.e + d, text: l.text } : l));
    r.val = n;
  }
  const validLits = el => { const r = LIT.get(el.id); if (!r) return []; trackEdit(el); return r.lits.filter(l => el.value.slice(l.s, l.e) === l.text); };
  function litsForText(text) {
    for (const id of QA_IDS) {
      const el = document.getElementById(id); if (!el || !LIT.has(id)) continue;
      const v = el.value; let off = -1;
      if (v === text) off = 0; else if (v.trim() === text) off = v.length - v.trimStart().length;
      if (off < 0) continue;
      return validLits(el).map(l => [l.s - off, l.e - off]).filter(x => x[0] >= 0 && x[1] <= text.length);
    }
    return [];
  }
  const KIND_OF_CHIP = { tag: "tag", context: "context", project: "project", section: "project", due: "date", start: "date", planned: "date", review: "date", priority: "priority", estimate: "estimate", spent: "estimate", repeat: "repeat", person: "person", area: "area", status: "status", myday: "status", focused: "status", starred: "status", remind: "reminder", r: "reminder", energy: "energy" };
  const TOKEN_KINDS = [["tag", "Tag syntax"], ["context", "Context syntax"], ["project", "Project and section syntax"], ["date", "Date syntax (dates, times, start, planned)"], ["deadline", "Deadline syntax"], ["priority", "Priority syntax"], ["estimate", "Time estimate syntax"], ["repeat", "Repeat syntax"], ["reminder", "Reminder syntax"], ["person", "Person syntax"], ["area", "Area syntax"], ["status", "Status and list syntax"], ["energy", "Energy syntax"]];
  const offKinds = () => { const q = S.settings.qaTokens || {}; return new Set(Object.keys(q).filter(k => q[k] === false)); };
  const PUA = 0xF300;
  let parse0 = typeof parseQuick === "function" ? parseQuick : null;
  function maskedParse(text, ranges) {
    if (!ranges.length) return parse0(text);
    const rs = ranges.slice().sort((a, b) => a[0] - b[0]).filter((r, i, arr) => i === 0 || r[0] >= arr[i - 1][1]);
    let masked = "", last = 0; const orig = [];
    rs.forEach((r, i) => { masked += text.slice(last, r[0]) + String.fromCharCode(PUA + i); orig.push(text.slice(r[0], r[1])); last = r[1]; });
    masked += text.slice(last);
    const p = parse0(masked);
    const un = s => (typeof s === "string" ? s.replace(/[-]/g, c => orig[c.charCodeAt(0) - PUA] ?? "") : s);
    p.title = un(p.title); if (p.notes) p.notes = un(p.notes); if (p.newProjectName) p.newProjectName = un(p.newProjectName);
    if (p.assignee) p.assignee = un(p.assignee);
    p.tags = (p.tags || []).map(un); p.contexts = (p.contexts || []).map(un);
    p.chips = (p.chips || []).map(c => Object.assign({}, c, { label: un(c.label) }));
    return p;
  }
  const kindCache = new Map();
  function kindOf(gt) {
    const mode = S.settings.quickAddMode || "mindwtr"; const key = mode + "\u0001" + gt;
    if (kindCache.has(key)) return kindCache.get(key);
    let k = "other";
    if (/^\{[^{}]+\}$/.test(gt.trim())) k = "deadline";
    else {
      let p = null; try { p = parse0(gt); } catch (e) {}
      const kinds = p ? (p.chips || []).map(c => KIND_OF_CHIP[c.kind]).filter(Boolean) : [];
      if (mode === "superprod" && /^!/.test(gt) && kinds.includes("date")) k = "deadline"; else k = kinds[0] || "other";
    }
    if (kindCache.size > 400) kindCache.clear();
    kindCache.set(key, k); return k;
  }
  const SIGIL = /^(?:[@#+!%/*~^{$]|p[1-4]$)/i;
  const normW = w => w.replace(/^\\(?=[@#+!%/*~^{])/, "").replace(/^["'(]+|[,.;:!?"')]+$/g, "").toLowerCase();
  /** Recognised token groups in `text`: input words that are not in the parsed title (LCS alignment), split at sigils. */
  function tokenGroups(text, p, masked) {
    const words = []; const re = /\S+/g; let m;
    while ((m = re.exec(text))) words.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
    const tw = String(p.title || "").split(/\s+/).filter(Boolean).map(normW);
    const n = words.length, k = tw.length; const nw = words.map(x => normW(x.w));
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(k + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) dp[i][j] = nw[i] === tw[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const keep = new Array(n).fill(false); let i = 0, j = 0;
    while (i < n && j < k) { if (nw[i] === tw[j]) { keep[i] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    words.forEach((w, x) => { if (!nw[x] || masked.some(r => w.s < r[1] && w.e > r[0])) keep[x] = true; });
    // Split each unmatched run into tokens: a word joins the current token unless it starts with a sigil or reads as a
    // different kind of token on its own ("!3 tomorrow" = priority + date; "/due:next friday" and "fri 3pm" stay whole).
    const groups = []; let g = null;
    words.forEach((w, x) => {
      if (keep[x]) { g = null; return; }
      if (g && !SIGIL.test(w.w)) { const own = kindOf(w.w); if (own === "other" || own === g.kind || g.kind === "other") { g.e = w.e; g.kind = kindOf(text.slice(g.s, g.e)); return; } }
      g = { s: w.s, e: w.e, kind: kindOf(w.w) }; groups.push(g);
    });
    groups.forEach(gr => { gr.text = text.slice(gr.s, gr.e); gr.kind = kindOf(gr.text); });
    return groups;
  }
  /** Parse with the user's literal (un-highlighted) ranges and switched-off token kinds kept as plain text. */
  function parseFull(text) {
    text = String(text == null ? "" : text);
    const lits = litsForText(text); const off = offKinds();
    let ranges = lits.slice(); let p = maskedParse(text, ranges); const auto = [];
    if (off.size) for (let n = 0; n < 6; n++) {
      const bad = tokenGroups(text, p, ranges).filter(g => off.has(g.kind)); if (!bad.length) break;
      bad.forEach(g => { auto.push([g.s, g.e]); ranges.push([g.s, g.e]); }); p = maskedParse(text, ranges);
    }
    return { p, lits, auto, ranges };
  }
  if (parse0) {
    parseQuick = function (text) { return parseFull(text).p; }; // eslint-disable-line no-global-assign
  }
  W.parseFull = parseFull; W.tokenGroups = tokenGroups;
  function renderHL(el) {
    if (!el || !el.isConnected) return;
    const form = el.parentElement; if (!form) return;
    let ov = form.querySelector(":scope > .ux-hl");
    const v = el.value; const on = S.settings.qaHighlight !== false && !!parse0;
    if (!on || !v.trim() || v.trim().split(/\r?\n/).filter(x => x.trim()).length > 1) { if (ov) ov.innerHTML = ""; return; }
    if (!ov) { ov = document.createElement("div"); ov.className = "ux-hl"; ov.setAttribute("aria-hidden", "true"); form.insertBefore(ov, el); form.classList.add("ux-hl-host"); el.classList.add("ux-hl-ta"); }
    let r; try { r = parseFull(v); } catch (e) { return; }
    const groups = tokenGroups(v, r.p, r.ranges);
    const segs = groups.map(g => ({ s: g.s, e: g.e, lit: false, kind: g.kind })).concat(r.lits.map(([s, e]) => ({ s, e, lit: true }))).sort((a, b) => a.s - b.s);
    let h = "", last = 0;
    segs.forEach(sg => {
      if (sg.s < last) return;
      h += esc(v.slice(last, sg.s)) + (sg.lit ? `<span class="ux-lit" data-s="${sg.s}" data-e="${sg.e}">` : `<mark class="qa-hl ux-k-${esc(sg.kind)}" data-s="${sg.s}" data-e="${sg.e}" data-kind="${esc(sg.kind)}">`) + esc(v.slice(sg.s, sg.e)) + (sg.lit ? "</span>" : "</mark>");
      last = sg.e;
    });
    ov.innerHTML = h + esc(v.slice(last)) + "​";
    const cs = getComputedStyle(el);
    ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "textIndent", "wordSpacing", "textTransform"].forEach(k => { ov.style[k] = cs[k]; });
    ov.style.left = el.offsetLeft + "px"; ov.style.top = el.offsetTop + "px"; ov.style.width = el.offsetWidth + "px"; ov.style.height = el.offsetHeight + "px";
    ov.scrollTop = el.scrollTop;
  }
  W.renderHL = renderHL;
  const hlAll = () => QA_IDS.forEach(id => { const el = document.getElementById(id); if (el) renderHL(el); });
  function refreshPreview(el) {
    if (el.id === "qa") { const pv = $1("#qaPreview"); const v = el.value; if (pv && v.trim() && !/\n\s*\S/.test(v.trim())) pv.innerHTML = previewChips(parseQuick(v)); }
    else if (el.id === "capText" && typeof capturePreview === "function") capturePreview();
  }
  document.addEventListener("input", e => { const el = e.target; if (el && QA_IDS.includes(el.id)) { trackEdit(el); requestAnimationFrame(() => renderHL(el)); } }, true);
  document.addEventListener("scroll", e => { const el = e.target; if (el && QA_IDS.includes(el.id)) { const ov = el.parentElement && el.parentElement.querySelector(":scope > .ux-hl"); if (ov) ov.scrollTop = el.scrollTop; } }, true);
  window.addEventListener("resize", () => requestAnimationFrame(hlAll));
  document.addEventListener("click", e => {
    const el = e.target; if (!el || !QA_IDS.includes(el.id) || el.selectionStart !== el.selectionEnd) return;
    const ov = el.parentElement && el.parentElement.querySelector(":scope > .ux-hl"); if (!ov) return;
    const hit = [...ov.querySelectorAll("mark.qa-hl, .ux-lit")].find(m => [...m.getClientRects()].some(r => e.clientX >= r.left - 1 && e.clientX <= r.right + 1 && e.clientY >= r.top - 1 && e.clientY <= r.bottom + 1));
    if (!hit) return;
    const s = +hit.dataset.s, en = +hit.dataset.e; const r = litRec(el); trackEdit(el);
    if (hit.classList.contains("ux-lit")) r.lits = r.lits.filter(l => !(l.s === s && l.e === en));
    else r.lits.push({ s, e: en, text: el.value.slice(s, en) });
    renderHL(el); refreshPreview(el);
  });
  // A submitted (or re-opened) composer starts over: values cleared in code send no input event.
  const resetLit = id => { LIT.delete(id); const el = document.getElementById(id); if (el) requestAnimationFrame(() => renderHL(el)); };
  if (typeof submitQuickAdd === "function") { const sq0 = submitQuickAdd; submitQuickAdd = function () { const r = sq0.apply(this, arguments); const q = $1("#qa"); if (q && !q.value) resetLit("qa"); return r; }; } // eslint-disable-line no-global-assign
  if (typeof openCapture === "function") { const oc0 = openCapture; openCapture = function () { LIT.delete("capText"); return oc0.apply(this, arguments); }; } // eslint-disable-line no-global-assign
  document.addEventListener("keydown", e => { const el = e.target; if (el && QA_IDS.includes(el.id) && e.key === "Enter") setTimeout(() => { if (!el.value) resetLit(el.id); }, 0); }, true);
  W.toggleLiteral = (id, s, e) => { const el = document.getElementById(id); if (!el) return; const r = litRec(el); trackEdit(el); const i = r.lits.findIndex(l => l.s === s && l.e === e); if (i >= 0) r.lits.splice(i, 1); else r.lits.push({ s, e, text: el.value.slice(s, e) }); renderHL(el); refreshPreview(el); };
  const QA_EX = { tag: { mindwtr: "#tag", trellis: "+tag", todoist: "@label", vikunja: "*label", ticktick: "#tag", superprod: "#tag" }, context: { mindwtr: "@context", trellis: "@context", todoist: "", vikunja: "", ticktick: "", superprod: "" }, project: { mindwtr: "+Project", trellis: "#Project", todoist: "#Project", vikunja: "+Project", ticktick: "~List", superprod: "+Project" }, priority: { mindwtr: "/priority:high", trellis: "p1", todoist: "p1", vikunja: "!3", ticktick: "!high", superprod: "!" }, estimate: { mindwtr: "/estimate:30m", trellis: "~30m", todoist: "for 30 min", vikunja: "", ticktick: "", superprod: "30m" }, deadline: { mindwtr: "{fri}", trellis: "{fri}", todoist: "{fri}", vikunja: "{fri}", ticktick: "{fri}", superprod: "!fri" } };
  function qaSettingsHTML() {
    const q = S.settings.qaTokens || {}; const mode = S.settings.quickAddMode || "mindwtr";
    return `<label class="switch"><input type="checkbox" data-act-change="ux-qa-hl" ${S.settings.qaHighlight !== false ? "checked" : ""}><span>${esc(UT("hl", "Highlight recognised words as you type"))}<div class="sub">${esc(UT("hlSub", "Click a highlighted word to keep it as plain text in the title; click it again to undo."))}</div></span></label>
      <div class="lbl">${esc(UT("tokTitle", "Short syntax switches"))}</div><p class="muted ux-small">${esc(UT("tokSub", "Turn off a kind of token and quick add leaves that text in the title as you typed it."))}</p>
      <div class="ux-toks">${TOKEN_KINDS.map(([k, l]) => { const ex = QA_EX[k] && QA_EX[k][mode]; return `<label class="switch"><input type="checkbox" data-act-change="ux-qa-tok" data-v="${k}" ${q[k] === false ? "" : "checked"}><span>${esc(UT("tok." + k, l))}${ex ? ` <code>${esc(ex)}</code>` : ""}</span></label>`; }).join("")}</div>`;
  }
  ACT["ux-qa-hl"] = el => { S.settings.qaHighlight = el.checked ? undefined : false; if (el.checked) delete S.settings.qaHighlight; saveSettings(); hlAll(); };
  ACT["ux-qa-tok"] = el => { const q = Object.assign({}, S.settings.qaTokens || {}); if (el.checked) delete q[el.dataset.v]; else q[el.dataset.v] = false; S.settings.qaTokens = q; saveSettings(); kindCache.clear(); hlAll(); };
  SETTINGS_SECTIONS.push({ id: "ux-qa", title: () => UT("qaTitle", "Highlighting and short syntax"), html: qaSettingsHTML });

  /* ======================================================================
     5. KEYBOARD: PER-KEY REBINDING AND A MICROSOFT TO DO PRESET
     ====================================================================== */
  const curTask = () => (typeof kbTask === "function" ? kbTask() : null) || (S.openId ? S.tasks[S.openId] : null);
  const withTask = fn => () => { const t = curTask(); if (!t) return false; fn(t); };
  const focusQA = () => { const q = $1("#qa"); if (q) q.focus(); else if (typeof openCapture === "function") openCapture(); };
  const myDayToggle = t => { const on = t.myDay === today(); updateTask(t.id, on ? { myDay: null } : Object.assign({ myDay: today() }, t.status === "inbox" ? { status: "next" } : {})); toast(on ? UT("mydayOff", "Removed from My Day") : UT("mydayOn", "Added to My Day")); };
  const undo = () => { if (S.lastUndo) { S.lastUndo(); S.lastUndo = null; } };
  const sync = () => { if (typeof manualSync === "function") manualSync(); };
  const searchF = () => { const s = $1("#search"); if (s) s.focus(); };
  const newList = () => (ACT["new-project"] ? ACT["new-project"](null) : false);
  /* [id, English label, run] — run returns false to let the key fall through. */
  const ACTIONS = [
    ["add", "Add a task", focusQA], ["search", "Search", searchF], ["palette", "Command palette", () => (typeof openPalette === "function" ? openPalette() : searchF())], ["help", "Keyboard shortcuts help", () => helpModal()],
    ["down", "Next task", () => kbMove(1)], ["up", "Previous task", () => kbMove(-1)], ["open", "Open the task", withTask(t => openDrawer(t.id))],
    ["complete", "Complete or reopen", withTask(t => toggleDone(t.id))], ["select", "Select for bulk actions", withTask(t => togglePick(t.id))],
    ["focusStar", "Today's Focus star", withTask(t => toggleFocus(t.id))], ["star", "Important", withTask(t => updateTask(t.id, { starred: !t.starred }))],
    ["addMyDay", "Add to or remove from My Day", withTask(myDayToggle)], ["duplicate", "Duplicate", withTask(t => duplicateTaskAction(t.id))],
    ["delete", "Delete", withTask(t => trashTask(t.id))], ["rename", "Rename", withTask(t => { openDrawer(t.id); setTimeout(() => { const x = $1("#d-title"); if (x) x.focus(); }, 0); })],
    ["quickMove", "Quick Move to a list or project", () => (typeof quickMove === "function" ? quickMove() : false)], ["undo", "Undo", undo], ["sync", "Sync now", sync],
    ["zen", "Focus mode (hide the sidebar)", () => document.body.classList.toggle("zen")], ["density", "Change list density", () => (typeof cycleDensity === "function" ? cycleDensity() : false)],
    ["newProject", "New project (list)", newList],
    ["goInbox", "Go to Inbox", () => go("inbox")], ["goMyDay", "Go to My Day", () => go("myday")], ["goToday", "Go to Today", () => go("today")], ["goUpcoming", "Go to Upcoming", () => go("upcoming")],
    ["goNext", "Go to Next actions", () => go("next")], ["goFocus", "Go to Focus", () => go("focus")], ["goImportant", "Go to Important", () => go("important")], ["goCalendar", "Go to Calendar", () => go("calendar")], ["goSettings", "Go to Settings", () => go("settings")],
  ];
  const ACT_BY = Object.fromEntries(ACTIONS.map(a => [a[0], a]));
  const actLabel = id => { const a = ACT_BY[id]; return a && typeof a[3] === "function" ? a[3]() : UT("k." + id, (a || [id, id])[1]); };
  /** More rebindable actions from later modules: [id, English label, run, label()] plus default keys per preset (js/tasks/super-productivity-extras.js). */
  W.addKeyActions = (list, defs) => { (list || []).forEach(a => { if (!ACT_BY[a[0]]) { ACTIONS.push(a); ACT_BY[a[0]] = a; } }); Object.keys(defs || {}).forEach(p => { KDEF[p] = Object.assign(KDEF[p] || {}, defs[p]); }); };
  /* Default keys per preset (the keys each preset's code handles; presets fall through to Standard for the rest). */
  const KDEF = {
    standard: { search: "/", help: "?", add: "a", down: "j", up: "k", open: "Enter", complete: "e", select: "x", focusStar: "S", delete: "#", undo: "z", rename: "F2", quickMove: "m", palette: "Ctrl+k", sync: "Ctrl+Alt+s", zen: "Ctrl+\\", density: "Ctrl+Shift+c" },
    vim: { complete: "x", select: "", delete: "" },
    emacs: { down: "Alt+n", up: "Alt+p", complete: "Ctrl+d", delete: "Ctrl+k", focusStar: "Alt+s", add: "Alt+a", search: "Ctrl+s", palette: "Alt+x", undo: "Ctrl+/" },
    todoist: { add: "q", delete: "Delete" },
    things: { add: " ", down: "ArrowDown", up: "ArrowUp", complete: "Ctrl+k", duplicate: "Ctrl+d", delete: "Delete", addMyDay: "Alt+t", quickMove: "Alt+Shift+m", select: "", undo: "Ctrl+z", goInbox: "Alt+1", goToday: "Alt+2", goUpcoming: "Alt+3", goNext: "Alt+4" },
    superprod: { add: "A", complete: "d", delete: "Backspace", addMyDay: "T", duplicate: "Ctrl+d", sync: "Ctrl+s", search: "F", goFocus: "f", newProject: "P" },
    vikunja: { complete: "t", star: "s", delete: "Delete" },
    mstodo: { add: "Alt+n", addMyDay: "Alt+t", complete: "Ctrl+d", sync: "F5", search: "Ctrl+f", newProject: "Alt+l", star: "Ctrl+i", delete: "Delete", down: "ArrowDown", up: "ArrowUp", goMyDay: "Alt+1", goImportant: "Alt+2", goUpcoming: "Alt+3", goNext: "Alt+4", goInbox: "Alt+5", help: "Ctrl+/" },
  };
  const preset = () => S.settings.keyPreset || "standard";
  const defKey = (id, pre = preset()) => { const p = KDEF[pre] || {}; return id in p ? p[id] : (KDEF.standard[id] || ""); };
  const keyMap = () => S.settings.keyMap || {};
  const effKey = id => { const km = keyMap(); return id in km ? km[id] : defKey(id); };
  const RESERVED = /^Ctrl\+(?:Shift\+)?(?:n|t|w|Tab|PageUp|PageDown)$|^Ctrl\+[1-9]$/;
  const keyLabel = k => (!k ? UT("noKey", "No key") : k === " " ? "Space" : k.replace(/\bArrow(Up|Down|Left|Right)\b/g, (m, d) => ({ Up: "↑", Down: "↓", Left: "←", Right: "→" }[d])).replace(/\+(.)$/, (m, c) => "+" + (c.length === 1 ? c.toUpperCase() : c)).replace(/^([a-z])$/, (m, c) => c.toUpperCase()).replace(/^([A-Z])$/, (m, c) => (/^[A-Z]$/.test(k) && k === c && k !== k.toLowerCase() ? "Shift+" + c : c)));
  function conflicts() {
    const by = {}; ACTIONS.forEach(([id]) => { const k = effKey(id); if (k) (by[k] = by[k] || []).push(id); });
    const out = {}; Object.values(by).forEach(ids => { if (ids.length > 1) ids.forEach(id => { out[id] = ids.filter(x => x !== id); }); });
    return out;
  }
  W.effKey = effKey; W.conflicts = conflicts; W.actions = skip => ACTIONS.filter(a => !(skip && skip.test(a[0]))).map(a => [a[0], actLabel(a[0])]); W.runAction = id => (ACT_BY[id] ? ACT_BY[id][2]() : null); // js/taskwarrior/shortcuts.js
  const keyNameOf = e => (typeof KP !== "undefined" && KP.keyName ? KP.keyName(e) : e.key);
  function recordKey(e) {
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return true;
    if (e.key === "Tab") return false;
    const id = W.rec; W.rec = null;
    if (e.key === "Escape") { refresh(); return true; }
    const name = keyNameOf(e); const km = Object.assign({}, keyMap());
    if (name === defKey(id)) delete km[id]; else km[id] = name;
    S.settings.keyMap = km; saveSettings();
    const other = (conflicts()[id] || []).map(actLabel);
    toast(other.length ? UT("keySetConflict", "{key} now runs “{action}”. It is also the key for {others}; your choice wins.", { key: keyLabel(name), action: actLabel(id), others: other.join(", ") }) : UT("keySet", "{key} now runs “{action}”.", { key: keyLabel(name), action: actLabel(id) }));
    refresh(); setTimeout(() => { const b = $1(`#viewBody [data-act="ux-rebind"][data-v="${id}"]`); if (b) b.focus(); }, 30);
    return true;
  }
  /** Called first by js/settings/key-presets.js for every keydown (window, capture). Returns true when the key was used. */
  window.uxKeyHook = e => {
    if (W.rec) return recordKey(e);
    if (e.isComposing || /^(Shift|Control|Alt|Meta)$/.test(e.key)) return false;
    const km = keyMap(); if (!Object.keys(km).length) return false;
    const mod = e.ctrlKey || e.metaKey || e.altKey; const typing = typingEl(e.target);
    if (typing && !mod) return false;
    if (!$1("#modalWrap").hidden || document.querySelector(".cap-wrap:not([hidden])")) return false;
    if ((e.key === "Enter" || e.key === " ") && /^(BUTTON|A|SUMMARY)$/.test(e.target.tagName || "")) return false;
    const name = keyNameOf(e);
    const id = Object.keys(km).find(a => km[a] && km[a] === name && ACT_BY[a]);
    if (id) { if (typing && !["add", "sync", "search", "palette", "help", "goInbox", "goMyDay", "goToday", "goUpcoming", "goNext", "goFocus", "goImportant", "goCalendar", "goSettings"].includes(id)) return false; return ACT_BY[id][2]() !== false; }
    if (typing) return false;
    // a default key the user moved to another action (or removed): it no longer runs its old action
    return Object.keys(km).some(a => ACT_BY[a] && defKey(a) === name && km[a] !== name);
  };
  ACT["ux-rebind"] = (el, e, c) => { W.rec = c.v; refresh(); setTimeout(() => { const b = $1(`#viewBody [data-act="ux-rebind"][data-v="${c.v}"]`); if (b) b.focus(); }, 30); };
  ACT["ux-keymap-clear"] = (el, e, c) => { const km = Object.assign({}, keyMap(), { [c.v]: "" }); if (!defKey(c.v)) delete km[c.v]; S.settings.keyMap = km; saveSettings(); refresh(); };
  ACT["ux-keymap-reset"] = (el, e, c) => { const km = Object.assign({}, keyMap()); delete km[c.v]; S.settings.keyMap = km; saveSettings(); refresh(); };
  ACT["ux-keymap-reset-all"] = el => {
    if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = UT("resetAllConfirm", "Confirm: reset every key"); setTimeout(() => { if (el.isConnected) { delete el.dataset.confirm; el.textContent = UT("resetAll", "Reset all keys"); } }, 3000); return; }
    S.settings.keyMap = {}; saveSettings(); refresh(); toast(UT("resetDone", "All keys are back to the {preset} preset.", { preset: (typeof KEY_PRESET_LABELS !== "undefined" && KEY_PRESET_LABELS[preset()]) || preset() }));
  };
  function keysSettingsHTML() {
    const km = keyMap(); const cf = conflicts(); const pre = preset();
    const rows = ACTIONS.map(([id]) => {
      const k = effKey(id); const custom = id in km; const rec = W.rec === id;
      const warn = [cf[id] ? `<span class="chip warnchip">${esc(UT("sameKey", "Same key as {others}", { others: cf[id].map(actLabel).join(", ") }))}</span>` : "", k && RESERVED.test(k) ? `<span class="chip warnchip">${esc(UT("reserved", "Browsers keep this key; it works in the desktop app"))}</span>` : ""].join("");
      return `<div class="ux-krow ${custom ? "custom" : ""} ${rec ? "rec" : ""}" data-kact="${id}"><span class="ux-kname">${esc(actLabel(id))}</span><span class="kbd ux-kkey">${esc(rec ? UT("pressKey", "Press a key…") : keyLabel(k))}</span>
        <span class="hstack ux-kbtns"><button type="button" class="btn sm" data-act="ux-rebind" data-v="${id}" aria-label="${esc(UT("recordFor", "Record a key for {action}", { action: actLabel(id) }))}">${esc(rec ? UT("recording", "Listening… Esc cancels") : UT("record", "Change"))}</button>${k ? `<button type="button" class="btn sm" data-act="ux-keymap-clear" data-v="${id}">${esc(UT("clearKey", "Remove"))}</button>` : ""}${custom ? `<button type="button" class="btn sm" data-act="ux-keymap-reset" data-v="${id}">${esc(UT("resetKey", "Reset"))}</button>` : ""}</span>${warn ? `<span class="ux-kwarn">${warn}</span>` : ""}</div>`;
    }).join("");
    return `<p class="muted ux-small">${esc(UT("keysSub", "Change any single key on top of the {preset} preset. Your keys sync to your other devices. Two-key sequences (g i, s n …) stay as they are.", { preset: (typeof KEY_PRESET_LABELS !== "undefined" && KEY_PRESET_LABELS[pre]) || pre }))}</p>
      <div class="ux-keys" role="list">${rows}</div>
      <div><button type="button" class="btn sm" data-act="ux-keymap-reset-all" ${Object.keys(km).length ? "" : "disabled"}>${esc(UT("resetAll", "Reset all keys"))}</button></div>`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-keys", title: () => UT("keysTitle", "Customise shortcuts"), html: keysSettingsHTML });
  /* Help sheet: list the custom keys too. */
  if (typeof helpModal === "function") {
    const hm0 = helpModal;
    helpModal = function () { // eslint-disable-line no-global-assign
      const r = hm0.apply(this, arguments);
      const km = keyMap(); const ids = Object.keys(km).filter(id => ACT_BY[id]);
      const box = $1("#modalWrap .modal") || $1("#modalWrap"); const btns = box && box.querySelector(".row-btns");
      if (ids.length && btns && !box.querySelector(".ux-khelp")) btns.insertAdjacentHTML("beforebegin", `<h3 class="help-h ux-khelp">${esc(UT("yourKeys", "Your keys"))}</h3><div class="help-grid ux-khelp">${ids.map(id => `<div><span class="kbd">${esc(keyLabel(km[id]))}</span> ${esc(actLabel(id))}</div>`).join("")}</div>`);
      return r;
    };
  }
  /* Microsoft To Do preset (Windows shortcuts). Browsers keep Ctrl+N, Ctrl+T and Ctrl+1…9 for themselves, so Alt
     versions are added; the Ctrl keys work in the desktop app. */
  if (typeof KP !== "undefined" && KP.P && !KP.P.mstodo) {
    const go2 = r => () => go(r);
    KP.P.mstodo = {
      chords: null,
      keys: {
        "Ctrl+n": focusQA, "Alt+n": focusQA, "Ctrl+t": withTask(myDayToggle), "Alt+t": withTask(myDayToggle), "Ctrl+d": withTask(t => toggleDone(t.id)),
        "Ctrl+r": sync, F5: sync, "Ctrl+f": searchF, "Ctrl+l": newList, "Alt+l": newList, "Ctrl+i": withTask(t => updateTask(t.id, { starred: !t.starred })),
        Delete: withTask(t => trashTask(t.id)), ArrowDown: () => kbMove(1), ArrowUp: () => kbMove(-1),
        "Ctrl+1": go2("myday"), "Ctrl+2": go2("important"), "Ctrl+3": go2("upcoming"), "Ctrl+4": go2("next"), "Ctrl+5": go2("inbox"),
        "Alt+1": go2("myday"), "Alt+2": go2("important"), "Alt+3": go2("upcoming"), "Alt+4": go2("next"), "Alt+5": go2("inbox"),
        "Ctrl+/": () => helpModal(), "Ctrl+Shift+?": () => helpModal(), "Ctrl+Shift+/": () => helpModal(),
      },
      help: [["Ctrl+N or Alt+N", UT("ms.add", "Add a task (browsers keep Ctrl+N; it works in the desktop app)")], ["Ctrl+T or Alt+T", UT("ms.myday", "Add to or remove from My Day (browsers keep Ctrl+T)")], ["Ctrl+D", UT("ms.done", "Complete")], ["Ctrl+I", UT("ms.star", "Important")],
        ["Ctrl+R or F5", UT("ms.sync", "Sync now")], ["Ctrl+F", UT("ms.search", "Search")], ["Ctrl+L or Alt+L", UT("ms.list", "New list (project)")], ["Alt+1 … Alt+5", UT("ms.go", "My Day, Important, Planned (Upcoming), Next actions, Inbox (Ctrl+1…5 in the desktop app)")],
        ["↑ / ↓, Enter", UT("ms.move", "Move, open")], ["Delete", UT("ms.del", "Delete")], ["Ctrl+/ or Ctrl+Shift+?", UT("ms.help", "This help")]],
    };
    if (typeof KEY_PRESET_IDS !== "undefined" && !KEY_PRESET_IDS.includes("mstodo")) KEY_PRESET_IDS.push("mstodo");
    if (typeof KEY_PRESET_LABELS !== "undefined") KEY_PRESET_LABELS.mstodo = "Microsoft To Do";
  }

  /** i18n keys built at run time (for the EN catalogue; see test/ui-extra.smoke.js). */
  W.dynKeys = () => [].concat(PRESETS.map(p => ["bg." + p[0], p[1]]), RT_BTNS.map(b => ["rt." + b[0], b[2]]), FIELDS.map(f => ["f." + f[0], f[1]]), SECTIONS.map(x => ["sec." + x[0], x[1]]), TOKEN_KINDS.map(x => ["tok." + x[0], x[1]]), ACTIONS.filter(a => typeof a[3] !== "function").map(a => ["k." + a[0], a[1]]));

  /* ======================================================================
     6. HOOKS AND STYLES
     ====================================================================== */
  AFTER.push(() => {
    try { applyTheme(); injectThemeControls(); } catch (e) { console.error(e); }
    try { if (!/^settings/.test(String(S.route || ""))) W.rec = null; } catch (e) {}
    try { if (EL().mode === "inrow") placeEditor(); } catch (e) { console.error(e); }
    requestAnimationFrame(hlAll);
  });
  document.addEventListener("focusin", e => { if (e.target && e.target.id === "capText") requestAnimationFrame(() => renderHL(e.target)); });
  addStyle(`
  body.ux-themed #scroll{background-color:var(--bg);background-image:var(--ux-bg);background-size:var(--ux-bgsize,cover);background-position:center;background-attachment:fixed}
  body.ux-themed #view{background-image:linear-gradient(var(--ux-scrim,transparent),var(--ux-scrim,transparent));min-height:100%}
  body.ux-themed #viewHead .vh{background:color-mix(in srgb,var(--surface) 86%,transparent);border-radius:14px;padding:10px 12px;margin-bottom:10px;box-shadow:0 1px 0 var(--line)}
  body.ux-themed #viewBody{background:color-mix(in srgb,var(--surface) 90%,transparent);border-radius:14px;padding:4px 12px 14px;box-shadow:0 1px 0 var(--line)}
  body.ux-themed #viewBody:empty{display:none}
  .ux-theme-btn .i{color:var(--muted)} body.ux-themed .ux-theme-btn .i{color:var(--accent)}
  .ux-swgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:8px;margin:10px 0 14px}
  .ux-sw{display:flex;flex-direction:column;gap:4px;align-items:stretch;padding:4px;border-radius:10px;border:2px solid transparent;cursor:pointer;background:none;color:var(--fg);min-width:0}
  .ux-sw.on{border-color:var(--accent)} .ux-sw:hover{background:var(--surface-2)}
  .ux-sw-img{display:flex;align-items:center;justify-content:center;height:56px;border-radius:8px;background:var(--surface-2);background-position:center;border:1px solid var(--line);color:var(--muted)}
  .ux-sw-l{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
  .ux-dimrow .hstack{gap:10px} .ux-dimrow input[type=range]{flex:1;accent-color:var(--accent)}
  .ux-small{font-size:12px;margin:0} .ux-miss{margin:6px 0}
  .ux-lookrow{display:flex;gap:12px;align-items:center} .ux-prev{width:96px;flex:none} .ux-thumb{width:48px;height:32px;flex:none}
  .ux-photos .hstack{gap:8px;align-items:center}
  .ux-rt{display:flex;flex-direction:column;gap:6px}
  .ux-rt-bar{display:flex;flex-wrap:wrap;gap:2px;padding:4px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)}
  .ux-rt-b{min-width:30px;height:28px;padding:0 6px;border-radius:6px;font:600 13px var(--f-body);color:var(--fg)} .ux-rt-b:hover{background:var(--surface)}
  .ux-rich{min-height:110px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);outline:0;overflow-wrap:anywhere;cursor:text}
  .ux-rich:focus{border-color:var(--accent);box-shadow:0 0 0 2px var(--accent-soft)}
  .ux-rich:empty::before{content:attr(data-ph);color:var(--muted)}
  .ux-rich li.ux-task{list-style:none;margin-left:-18px} .ux-rich li.ux-task input{margin-right:6px;accent-color:var(--accent)}
  .ux-rich h1{font-size:20px;margin:8px 0 4px} .ux-rich h2{font-size:17px;margin:8px 0 4px} .ux-rich h3{font-size:15px;margin:6px 0 4px}
  .ux-rich p{margin:0 0 6px} .ux-rich blockquote{margin:4px 0;padding-left:10px;border-left:3px solid var(--line);color:var(--muted)}
  .ux-rich code{font-family:var(--f-mono);font-size:12.5px;background:var(--surface-2);padding:1px 4px;border-radius:4px}
  .ux-rich pre{background:var(--surface-2);padding:8px;border-radius:6px;overflow-x:auto}
  .ux-rt-link{gap:6px} .ux-rt-link .ctl{flex:1;min-width:0}
  #drawer .ux-fhide{display:none!important}
  .ux-more{padding:6px 16px 0}
  .ux-elsec{display:flex;flex-direction:column;gap:2px;margin-bottom:6px}
  .ux-elrow{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px solid var(--line)}
  .ux-elrow .icon-btn[disabled]{opacity:.3;cursor:default}
  @media (min-width:700px){
    body[data-ux-editor="popup"] .drawer:not([hidden]),.drawer.ux-inrow-float:not([hidden]){top:50%;left:50%;right:auto;bottom:auto;transform:translate(-50%,-50%);width:min(980px,calc(100vw - 48px));height:min(88vh,920px);border:1px solid var(--line);border-radius:16px}
  }
  @media (min-width:1000px){
    body[data-ux-editor="popup"] .drawer .dsecs{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:6px 16px;align-items:start}
    body[data-ux-editor="popup"] .drawer .dsec[data-dsec="details"]{grid-column:1;grid-row:1 / span 8}
    body[data-ux-editor="popup"] .drawer .dsec:not([data-dsec="details"]){grid-column:2}
  }
  body[data-ux-editor="inrow"] #scroll{position:relative}
  body[data-ux-editor="inrow"] .scrim{display:none!important}
  .drawer.ux-inrow{position:absolute;right:auto;bottom:auto;height:auto;max-height:none;z-index:6;border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow)}
  .drawer.ux-inrow .d-body{overflow:visible}
  .ux-inrow-gap{pointer-events:none}
  .ux-hl-host{position:relative}
  .ux-hl{position:absolute;z-index:0;pointer-events:none;color:transparent;white-space:pre-wrap;overflow-wrap:break-word;word-break:normal;overflow:hidden;border-style:solid;border-color:transparent;box-sizing:border-box;margin:0}
  textarea.ux-hl-ta,input.ux-hl-ta{position:relative;z-index:1;background:transparent}
  .ux-hl mark{color:transparent;border-radius:4px;background:color-mix(in srgb,var(--accent) 22%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--accent) 35%,transparent)}
  .ux-hl mark.ux-k-tag,.ux-hl mark.ux-k-context{background:color-mix(in srgb,var(--p3) 20%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p3) 35%,transparent)}
  .ux-hl mark.ux-k-project,.ux-hl mark.ux-k-area{background:color-mix(in srgb,var(--p2) 22%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p2) 35%,transparent)}
  .ux-hl mark.ux-k-priority,.ux-hl mark.ux-k-deadline{background:color-mix(in srgb,var(--p1) 18%,transparent);box-shadow:0 0 0 1px color-mix(in srgb,var(--p1) 32%,transparent)}
  .ux-hl .ux-lit{text-decoration:underline dotted;text-decoration-color:var(--muted);text-underline-offset:3px}
  .ux-toks{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:4px 12px}
  .ux-keys{display:flex;flex-direction:column}
  .ux-krow{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"n k" "b b" "w w";gap:4px 10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
  @media (min-width:760px){.ux-krow{grid-template-columns:minmax(0,1fr) 150px auto;grid-template-areas:"n k b" "w w w"}}
  .ux-kname{grid-area:n;min-width:0} .ux-kkey{grid-area:k;justify-self:start} .ux-kbtns{grid-area:b;gap:6px;flex-wrap:wrap} .ux-kwarn{grid-area:w;display:flex;gap:6px;flex-wrap:wrap}
  .ux-krow.custom .ux-kkey{border-color:var(--accent);color:var(--accent)} .ux-krow.rec .ux-kkey{background:var(--accent-soft)}
  `);
})();
