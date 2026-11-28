/* Shortcut map file and wallpaper: the part loaded on first use (prefix iop; js/io/export-zip.js loads it; CONTRACT.md
 * "Space export, clipper and wallpaper"). Sets IOPL: {act, kmFile(), kmCheck(obj), kmApply(plan), applyWp(), wpCss(w),
 * setWp(patch)}. Tests: test/io-more.smoke.js (IOP-xx). */
"use strict";
const IOPL = (() => {
  if (!globalThis.document || !window.UX) return null;
  const IT = LXP("iop.");
  const W = { act: {} };
  const refresh = () => { if (window.refreshSettings) refreshSettings(); };

  /* ================================================================ shortcut map file */
  /* {format: "trellis-shortcuts", version: 1, preset, keys: {actionId: key | ""}}: the custom keys on top of the preset
     (settings.keyMap, js/settings/key-rebinding.js). On import every entry is checked (a known action, a key name of at
     most 32 characters: modifiers + one key), the rest is listed as left out; the keys the map would give are compared and
     clashes (two actions on one key) and keys browsers keep are shown before anything changes. */
  const FORMAT = "trellis-shortcuts";
  const KEY_OK = /^(?:(?:Ctrl|Alt|Shift|Meta)\+)*(?:[^\s+]|\+|Space|[A-Z][A-Za-z0-9]{1,15}|F\d{1,2})$|^ $/;
  W.kmFile = () => ({ format: FORMAT, version: 1, preset: S.settings.keyPreset || "standard", keys: Object.assign({}, S.settings.keyMap || {}), exportedAt: new Date().toISOString() });
  W.act["iop-km-exp"] = () => DX.deliver("trellis-shortcuts.json", JSON.stringify(W.kmFile(), null, 2), "application/json");
  /** A parsed file → {ok, keys, preset, skipped: [id], conflicts: {id: [ids]}, reserved: [id]} or {ok: false}. */
  function kmCheck(o) {
    if (!o || typeof o !== "object" || Array.isArray(o) || (o.format && o.format !== FORMAT) || !o.keys || typeof o.keys !== "object" || Array.isArray(o.keys)) return { ok: false };
    const ids = new Set(UX.actions().map(a => a[0])); const keys = {}; const skipped = [];
    Object.keys(o.keys).slice(0, 500).forEach(id => { const k = o.keys[id]; if (ids.has(id) && typeof k === "string" && (k === "" || (k.length <= 32 && KEY_OK.test(k)))) keys[id] = k; else skipped.push(String(id).slice(0, 40)); });
    const presets = KEY_PRESET_IDS;
    const preset = typeof o.preset === "string" && presets.includes(o.preset) ? o.preset : S.settings.keyPreset || "standard";
    const eff = id => (id in keys ? keys[id] : UX.defKey(id, preset)); const by = {};
    ids.forEach(id => { const k = eff(id); if (k) (by[k] = by[k] || []).push(id); });
    const conflicts = {}; Object.values(by).forEach(l => { if (l.length > 1) l.forEach(id => { conflicts[id] = l.filter(x => x !== id); }); });
    const reserved = [...ids].filter(id => { const k = eff(id); return k && UX.keyReserved(k); });
    return { ok: true, keys, preset, skipped, conflicts, reserved, eff };
  }
  W.kmCheck = kmCheck;
  /** Apply a checked shortcut map file: its keys and preset replace the current ones. */
  function kmApply(plan) { S.settings.keyMap = Object.assign({}, plan.keys); S.settings.keyPreset = plan.preset; saveSettings(); refresh(); toast(IT("kmDone", "Loaded the shortcut map.")); }
  W.kmApply = kmApply;
  const label = id => (UX.actions().find(a => a[0] === id) || [id, id])[1];
  W.act["iop-km-imp"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    let o = null; try { o = SafeJSON.or(await f.text(), null, { maxBytes: 4194304, maxDepth: 32 }); } catch (e) { o = null; }
    const plan = f.size > 200000 ? { ok: false } : kmCheck(o); W.plan = plan;
    if (!plan.ok) { toast(IT("kmBad", "This isn't a shortcut map file.")); return; }
    const cf = Object.keys(plan.conflicts);
    openModal(`<div class="iop-km"><h2>${esc(L("iop.iop-keys"))}</h2><p class="sub">${esc(IT("kmP", "{count, plural, one {# key} other {# keys}} in the file.", { count: Object.keys(plan.keys).length }))} ${esc(KEY_PRESET_LABELS[plan.preset] || plan.preset)}</p>
      ${plan.skipped.length ? `<p class="callout">${esc(IT("kmSkip", "Left out (unknown action or key): {list}", { list: plan.skipped.join(", ") }))}</p>` : ""}
      ${cf.length || plan.reserved.length ? `<ul class="iop-kmc">${cf.map(id => `<li><span class="kbd">${esc(UX.keyLabel(plan.eff(id)))}</span> ${esc(label(id))}: <span class="chip warnchip">${esc(LX("ux.sameKey", "Same key as {others}", { others: plan.conflicts[id].map(label).join(", ") }))}</span></li>`).join("")}${plan.reserved.map(id => `<li><span class="kbd">${esc(UX.keyLabel(plan.eff(id)))}</span> ${esc(label(id))}: <span class="chip warnchip">${esc(LX("ux.reserved", "Browsers keep this key; it works in the desktop app"))}</span></li>`).join("")}</ul>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="iop-km-apply">${esc(LX("bulk.apply", "Apply"))}</button></div></div>`);
  };
  ACT["iop-km-apply"] = () => { if (W.plan && W.plan.ok) kmApply(W.plan); W.plan = null; closeModal(); };

  /* ================================================================ wallpaper */
  /* settings.wallpaper = {bg, dim} (synced): bg "none" | "preset:<id>" (the list-background presets) | "img:<photo id>" (a
     photo from the user's files, kept with the background photos: this device's store, synced small through
     settings.bgPhotos) | "color:#rrggbb" | "grad:#rrggbb,#rrggbb,<deg>"; dim 0–80 (a veil of the theme's background colour
     so text stays readable in light and dark). Applied to the whole window behind the sidebar and the lists; a list's own
     background still shows over it. Values are checked when applied (synced data); nothing is loaded from the web. */
  const HEX = /^#[0-9a-f]{6}$/i;
  /** A wallpaper setting (colour, gradient, picture) → {css, tile}, or null for none. */
  function wpCss(w) {
    const bg = String((w && w.bg) || "none");
    let m = /^color:(#[0-9a-f]{6})$/i.exec(bg); if (m) return { css: `linear-gradient(${m[1]},${m[1]})`, tile: false };
    m = /^grad:(#[0-9a-f]{6}),(#[0-9a-f]{6}),(\d{1,3})$/i.exec(bg); if (m) return { css: `linear-gradient(${Math.min(360, +m[3])}deg,${m[1]},${m[2]})`, tile: false };
    if (/^(preset|img):[\w-]+$/.test(bg)) { const r = UX.resolveBg(bg); return r && r.css ? r : null; }
    return null;
  }
  W.wpCss = wpCss;
  /** Show the wallpaper on the page body (with its dimming), or take it away. */
  function applyWp() {
    const w = S.settings.wallpaper; const r = wpCss(w); const b = document.body; if (!b) return;
    b.classList.toggle("iop-wp", !!r);
    if (r) { b.style.setProperty("--iop-wp", r.css); b.style.setProperty("--iop-wpsz", r.tile ? "auto" : "cover"); b.style.setProperty("--iop-veil", `color-mix(in srgb, var(--bg) ${Math.max(0, Math.min(80, Number.isFinite(+w.dim) ? +w.dim : 30))}%, transparent)`); }
    else ["--iop-wp", "--iop-wpsz", "--iop-veil"].forEach(p => b.style.removeProperty(p));
  }
  W.applyWp = applyWp;
  /** Change the wallpaper setting (none removes it), save and apply it. */
  function setWp(patch) { const w = Object.assign({ bg: "none", dim: 30 }, S.settings.wallpaper || {}, patch); S.settings.wallpaper = w.bg === "none" ? null : w; saveSettings(); applyWp(); reWp(); refresh(); }
  W.setWp = setWp;
  /** One wallpaper choice as a radio tile. */
  const tile = (v, lab, css, tl, on) => `<button type="button" role="radio" aria-checked="${on}" class="ux-sw ${on ? "on" : ""}" data-act="iop-wp-set" data-v="${esc(v)}" aria-label="${esc(lab)}" title="${esc(lab)}"><span class="ux-sw-img" style="${esc(css ? `background-image:${css};background-size:${tl ? "auto" : "cover"}` : "")}">${css ? "" : ic("x")}</span><span class="ux-sw-l">${esc(lab)}</span></button>`;
  /** Settings → Appearance → Wallpaper: colours, gradients, a picture and the dimming slider. */
  function wpHTML() {
    const w = S.settings.wallpaper || {}; const cur = w.bg || "none"; const dim = Number.isFinite(+w.dim) ? +w.dim : 30;
    const g = /^grad:(#[0-9a-f]{6}),(#[0-9a-f]{6}),(\d+)$/i.exec(cur) || [0, "#3a7bd5", "#c9e4ff", "160"]; const c = (/^color:(#[0-9a-f]{6})$/i.exec(cur) || [0, "#4a78c2"])[1];
    const tiles = [tile("none", LX("ux.bgNone", "None"), "", false, cur === "none")]
      .concat(UX._h.PRESETS.map(p => tile("preset:" + p[0], LX("ux.bg." + p[0], p[1]), p[2], !!p[3], cur === "preset:" + p[0])))
      .concat(UX.imgMeta.slice().sort((a, b) => a.addedAt - b.addedAt).map(m => tile("img:" + m.id, m.name, `url("${UX.imgs.get(m.id)}")`, false, cur === "img:" + m.id)));
    return `<h2>${esc(L("iop.iop-wp"))}</h2><p class="sub">${esc(L("iop.wpS"))}</p>
      <div class="ux-swgrid" role="radiogroup" aria-label="${esc(L("iop.iop-wp"))}">${tiles.join("")}<label class="ux-sw ux-up"><span class="ux-sw-img">${ic("upload")}</span><span class="ux-sw-l">${esc(LX("ux.upload", "Upload a photo"))}</span><input type="file" accept="image/*" hidden data-act-change="iop-wp-up"></label></div>
      <div class="hstack iop-w"><label class="lbl">${esc(LX("ux.f.color", "Colour"))} <input type="color" value="${c}" data-act-change="iop-wp-col"></label>
      <label class="lbl">${esc(IT("grad", "Gradient"))} <input type="color" value="${g[1]}" id="iopG1" aria-label="${esc(IT("grad", "Gradient"))} 1"> <input type="color" value="${g[2]}" id="iopG2" aria-label="${esc(IT("grad", "Gradient"))} 2"> <input class="ctl sm iop-deg" type="number" min="0" max="360" step="15" value="${+g[3]}" id="iopG3" aria-label="°"></label><button type="button" class="btn sm" data-act="iop-wp-grad">${esc(LX("bulk.apply", "Apply"))}</button></div>
      <label class="lbl">${esc(LX("ux.dim", "Background dimming"))}<input type="range" min="0" max="80" step="5" value="${dim}" data-act-change="iop-wp-dim" aria-label="${esc(LX("ux.dim", "Background dimming"))}"></label>
      <div class="row-btns"><button type="button" class="btn primary" data-act="close-modal">${esc(LX("ux.done", "Done"))}</button></div>`;
  }
  const reWp = () => { const b = document.querySelector("#modalWrap .iop-wpm"); if (b) b.innerHTML = wpHTML(); };
  W.act["iop-wp"] = () => openModal(`<div class="iop-wpm">${wpHTML()}</div>`);
  ACT["iop-wp-set"] = el => setWp({ bg: el.dataset.v });
  ACT["iop-wp-col"] = el => { if (HEX.test(el.value)) setWp({ bg: "color:" + el.value.toLowerCase() }); };
  ACT["iop-wp-grad"] = () => { const a = document.getElementById("iopG1"), b = document.getElementById("iopG2"), d = document.getElementById("iopG3"); if (a && b && HEX.test(a.value) && HEX.test(b.value)) setWp({ bg: `grad:${a.value.toLowerCase()},${b.value.toLowerCase()},${Math.max(0, Math.min(360, Math.round(+d.value || 0)))}` }); };
  ACT["iop-wp-dim"] = el => setWp({ dim: Math.max(0, Math.min(80, Math.round(+el.value || 0))) });
  ACT["iop-wp-up"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; const id = f ? await UX.addPhoto(f) : null; if (!id) return;
    if (window.W5BUI && W5BUI.bgShare && lpGet("w5bBgSync", true) !== false) await W5BUI.bgShare(id); // synced small with the background photos (js/tasks/rich-notes.js)
    setWp({ bg: "img:" + id });
  };
  if (UX.ready) UX.ready.then(applyWp);
  addStyle(`body.iop-wp{background-color:var(--bg);background-image:linear-gradient(var(--iop-veil),var(--iop-veil)),var(--iop-wp);background-size:auto,var(--iop-wpsz,cover);background-position:center;background-attachment:fixed}
  body.iop-wp .side{background:color-mix(in srgb,var(--surface-2) 84%,transparent)}
  .iop-deg{width:72px} .iop-kmc{padding-left:18px} .iop-kmc li{margin:4px 0}`);
  return W;
})();
