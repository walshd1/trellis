/* List themes and backgrounds per project or list (prefix ux, strings ux.*): creates window.UX (the merged test hook that
 * js/settings/key-rebinding.js and js/tasks/editor-layout.js extend; helpers in UX._h). A project keeps its theme on the project,
 * other lists in S.settings.listThemes; uploaded photos stay on this device in IndexedDB. Loads at start-up (index.html).
 * ACT: ux-theme, pj-pop, ux-bg-set, ux-bg-upload, ux-img-del. Registers: SETTINGS_SECTIONS ux-look, an input listener (dimming
 * slider). Tests: test/ui-extra.smoke.js. */
"use strict";
(function () {
  if (typeof window === "undefined" || typeof ACT === "undefined") return;
  const UT = LXP("ux.");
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
  /** The theme {bg, dim, credit?} of a route: a project's own theme, else S.settings.listThemes[route]; My Day defaults
   * to the daily background. null for routes that cannot have a theme. */
  function themeOf(route) {
    if (!themable(route)) return null;
    if (route.startsWith("project-")) { const p = S.projects[route.slice(8)]; return (p && p.theme) || null; }
    const lt = S.settings.listThemes || {};
    if (lt[route]) return lt[route];
    return route === "myday" ? { bg: "daily" } : null;
  }
  /** Merge patch into a route's theme and save it (on the project, or in S.settings.listThemes); an empty or "none"
   * background clears it (My Day keeps {bg: "none"} so its daily default stays off). Applies the theme. */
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
    // w7d (VK-P06): an Unsplash photo used by its own URL (hotlinked, as the Unsplash API guidelines ask); js/settings/list-backgrounds.js
    if (bg.startsWith("url:")) { const u = bg.slice(4); return /^https:\/\/images\.unsplash\.com\/[A-Za-z0-9\-._~/?=&%:+,]+$/.test(u) ? { css: `url("${u}")`, tile: false } : null; }
    return null;
  }
  /** Paint the current route's background on #scroll through the --ux-bg, --ux-bgsize and --ux-scrim variables and the
   * body class ux-themed, or remove them when the route has none. */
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
  const LOCAL_MAX = 5 * 1024 * 1024; // the same limit as local file attachments (js/views/view-options.js)
  const IDB = "trellis-ux-bg-v1";
  /** Open the IndexedDB database that keeps uploaded background photos on this device (store "img"). */
  const idb = () => new Promise((res, rej) => { try { const rq = indexedDB.open(IDB, 1); rq.onupgradeneeded = () => rq.result.createObjectStore("img", { keyPath: "id" }); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  /** Run fn(store) in one transaction on the photo store with the given mode; resolves with the request's result when
   * the transaction completes. */
  const idbDo = (mode, fn) => idb().then(db => new Promise((res, rej) => { const tx = db.transaction("img", mode); const rq = fn(tx.objectStore("img")); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); }));
  /** Put a photo record into the in-memory cache: an object URL for its blob (revoking the old one) or its data URL,
   * and its name / size / date in W.imgMeta. */
  function addImg(r) {
    const old = W.imgs.get(r.id); if (old && old.startsWith("blob:")) URL.revokeObjectURL(old);
    W.imgs.set(r.id, r.blob ? URL.createObjectURL(r.blob) : r.data);
    W.imgMeta = W.imgMeta.filter(m => m.id !== r.id).concat([{ id: r.id, name: r.name, size: r.size, addedAt: r.addedAt }]);
  }
  W.ready = idbDo("readonly", st => st.getAll()).then(all => { (all || []).forEach(addImg); }).catch(() => {}).then(() => { applyTheme(); refresh(); });
  /** Scale an uploaded photo down to at most 2400 px on its long side as JPEG when it is bigger than that or over 1.5
   * MB; keeps the original when that is not smaller, for SVG, or when the browser cannot decode it. */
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
  /** Add an uploaded image as a background photo on this device: checks type and the 5 MB limit, shrinks it, caches it
   * and stores it in IndexedDB (toasting when that fails). Returns the new photo id or null. */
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
  /** Remove a background photo from the cache and IndexedDB and repaint the current list. */
  async function delPhoto(id) {
    const u = W.imgs.get(id); if (u && u.startsWith("blob:")) URL.revokeObjectURL(u);
    W.imgs.delete(id); W.imgMeta = W.imgMeta.filter(m => m.id !== id);
    try { await idbDo("readwrite", st => st.delete(id)); } catch (e) {}
    applyTheme();
  }
  W.addPhoto = addPhoto; W.delPhoto = delPhoto;

  /** The name shown for a route in the theme modal: the project's name or the route's title. */
  const routeName = route => {
    if (route.startsWith("project-")) { const p = S.projects[route.slice(8)]; return p ? p.name : ""; }
    const m = typeof routeMeta === "function" ? routeMeta(route) : null; return (m && m.title) || route;
  };
  /** One background swatch (radio button, ACT ux-bg-set) for the theme modal: value v, label, preview CSS and whether
   * it is tiled and selected. */
  function tileHTML(route, v, label, css, tile, on, extra = "") {
    const style = css ? `background-image:${css};background-size:${tile ? "auto" : "cover"}` : "";
    return `<button type="button" role="radio" aria-checked="${on}" class="ux-sw ${on ? "on" : ""}" data-act="ux-bg-set" data-route="${esc(route)}" data-v="${esc(v)}" title="${esc(label)}" aria-label="${esc(label)}"><span class="ux-sw-img" style="${esc(style)}">${extra}</span><span class="ux-sw-l">${esc(label)}</span></button>`;
  }
  /** The theme modal for a route: swatches for none, daily, the presets and this device's photos, an upload button, a
   * note when the chosen photo lives on another device, the dimming slider and the Unsplash panel. */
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
  actLayers("ux-theme", "ux-bg-set", "ux-bg-upload", "ux-img-del");
  let dimT = 0;
  document.addEventListener("input", e => {
    if (!e.target || e.target.id !== "uxDim") return;
    const v = +e.target.value; const lbl = $1("#uxDimV"); if (lbl) lbl.textContent = v + "%";
    const sc = $1("#scroll"); if (sc && document.body.classList.contains("ux-themed")) sc.style.setProperty("--ux-scrim", `color-mix(in srgb, var(--bg) ${v}%, transparent)`);
    clearTimeout(dimT); const route = e.target.dataset.route; dimT = setTimeout(() => setTheme(route, { dim: v }), 250);
  });
  /** Add the Theme button to the view header (and a Theme item to the project menu) on routes that can have a theme,
   * once per render. */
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
  /** Settings → Appearance part: the My Day background with a preview and a button to change it, and the list of photos
   * stored on this device with delete buttons. */
  function lookSettingsHTML() {
    const th = themeOf("myday") || {}; const r = resolveBg(th.bg);
    const label = !th.bg || th.bg === "none" ? UT("bgNone", "None") : th.bg === "daily" ? UT("bgDaily", "Change daily") : th.bg.startsWith("img:") ? UT("bgPhoto", "Photo") : presetName(presetOf(th.bg.slice(7)) || ["", th.bg]);
    const photos = W.imgMeta.slice().sort((a, b) => a.addedAt - b.addedAt);
    return `<div class="ux-lookrow"><span class="ux-sw-img ux-prev" style="${esc(r && r.css ? `background-image:${r.css};background-size:${r.tile ? "auto" : "cover"}` : "")}"></span><div class="stack" style="gap:4px"><b>${esc(UT("mydayBg", "My Day background: {name}", { name: label }))}</b><span class="muted ux-small">${esc(UT("lookSub", "Every list and project can have its own colour, pattern or photo: use the palette button in the list's header (or a project's ⋯ menu)."))}</span></div></div>
      <div><button type="button" class="btn" data-act="ux-theme" data-route="myday">${ic("palette")}${esc(UT("mydayBtn", "Change the My Day background"))}</button></div>
      ${photos.length ? `<div class="lbl">${esc(UT("photosHere", "Photos on this device"))}</div><div class="stack ux-photos">${photos.map(m => `<div class="hstack"><span class="ux-sw-img ux-thumb" style="background-image:url(&quot;${esc(W.imgs.get(m.id))}&quot;)"></span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</span><span class="muted mono ux-small">${esc(typeof fmtSize === "function" ? fmtSize(m.size) : Math.round(m.size / 1024) + " KB")}</span><button type="button" class="btn sm" data-act="ux-img-del" data-v="${esc(m.id)}">${esc(UT("delete", "Delete"))}</button></div>`).join("")}</div>` : ""}`;
  }
  SETTINGS_SECTIONS.push({ id: "ux-look", title: () => UT("lookTitle", "List backgrounds"), html: lookSettingsHTML });
  W._h = { $1, UT, $all, refresh, PRESETS, applyTheme, injectThemeControls, typingEl };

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
  `);
})();
