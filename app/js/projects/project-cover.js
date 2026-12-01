/* Project cover banner (colour, gradient or image, like pages), set from the project's ⋯ menu (prefix w9u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w9u-cover, w9u-cover-set, w9u-cover-file, w9u-cover-pos, w9u-cover-pos-ok. Registers: AFTER, Layers:
 *   body:project.
 * Tests: wave9-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w9u.");
  const W = W9U;
  const $1 = (s, r = document) => r.querySelector(s);

  /* ======================================================================
     7. PROJECT COVER BANNER (AppFlowy row 40: pages have one; projects now too)
     ====================================================================== */
  // project.cover = null | {kind: "color" | "gradient" | "img", v, y (0..100 vertical position)} — the same shape as a page cover
  // (js/notes/pages.js); synced with the project. Set from the project's ⋯ menu → Cover…, or the banner's own buttons.
  const COV_COLORS = ["#E8D5C4", "#F2C4C4", "#C9DFC4", "#C4D7EA", "#DCCDEB", "#F3E3A8", "#B9D8D2", "#3E4B45"];
  const COV_GRADS = ["linear-gradient(120deg,#f6d365,#fda085)", "linear-gradient(120deg,#84fab0,#8fd3f4)", "linear-gradient(120deg,#a18cd1,#fbc2eb)", "linear-gradient(120deg,#30cfd0,#330867)", "linear-gradient(120deg,#43e97b,#38f9d7)", "linear-gradient(120deg,#fa709a,#fee140)"];
  const COV_IMG = u => /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(String(u || ""));
  /** The inline CSS of a project cover: a hex colour, one of the known gradients, or a safe image URL (cover, centred); "" for anything else. */
  function coverCSS(c) {
    if (!c || typeof c !== "object") return "";
    if (c.kind === "color" && /^#[0-9a-fA-F]{3,8}$/.test(c.v)) return `background:${c.v}`;
    if (c.kind === "gradient" && COV_GRADS.includes(c.v)) return `background:${c.v}`;
    if (c.kind === "img" && COV_IMG(c.v)) return `background-image:url(&quot;${esc(c.v)}&quot;);background-size:cover;background-position:center ${Math.max(0, Math.min(100, +c.y || 50))}%`;
    return "";
  }
  W.coverCSS = coverCSS;
  const routePid = () => { const r = String(S.route || ""); return r.startsWith("project-") ? r.slice(8) : null; };
  /** The cover banner of project p with its Change / Remove buttons; "" without a valid cover. */
  const projCoverHTML = p => {
    const css = coverCSS(p && p.cover); if (!css) return "";
    const img = p.cover.kind === "img";
    return `<div class="w9u-pcover" style="${css}" role="img" aria-label="${esc(IT("pCoverAria", "Cover of {name}", { name: p.name }))}"><span class="w9u-pcover-acts"><button type="button" class="btn sm" data-act="w9u-cover" data-v="${esc(p.id)}">${esc(IT("changeCover", "Change cover"))}</button>${img ? `<button type="button" class="btn sm" data-act="w9u-cover-pos" data-v="${esc(p.id)}">${esc(IT("reposition", "Reposition"))}</button>` : ""}</span></div>`;
  };
  Layers.add("body:project", (a, inner) => { const m = a[0]; const h = inner(a); const p = m && S.projects[m.pid || routePid()]; return typeof h === "string" && p ? projCoverHTML(p) + h : h; });
  /** Add "Cover…" to the open project page's ⋯ menu (once). */
  const injectCoverItem = () => {
    if (!routePid()) return; const menu = $1('#viewHead .pj-actions .pj-pop[role="menu"]'); if (!menu || menu.querySelector('[data-act="w9u-cover"]')) return;
    const p = S.projects[routePid()]; const html = `<button type="button" class="pj-mi" role="menuitem" data-act="w9u-cover" data-v="${esc(p.id)}">${typeof ic === "function" ? ic("afpcover") || ic("palette") : ""}${esc(p.cover ? IT("changeCover", "Change cover") : IT("addCover", "Add cover…"))}</button>`;
    const th = menu.querySelector('[data-act="ux-theme"]'); if (th) th.insertAdjacentHTML("afterend", html); else menu.insertAdjacentHTML("beforeend", html);
  };
  document.addEventListener("click", () => setTimeout(injectCoverItem, 0));
  if (typeof AFTER !== "undefined") AFTER.push(() => setTimeout(injectCoverItem, 0));
  /** Set (or remove, with null) project pid's cover, save, close the dialog and redraw. */
  const setCover = (pid, cover) => { const p = S.projects[pid]; if (!p) return; p.cover = cover; if (!cover) delete p.cover; saveProject(p); if (typeof closeModal === "function") closeModal(); if (typeof renderBody === "function") renderBody(); };
  W.setCover = setCover;
  ACT["w9u-cover"] = (el, e, c) => {
    const p = S.projects[c.v || (el && el.dataset.v) || routePid()]; if (!p) return;
    const b = (k, v, style, label) => `<button type="button" class="w9u-swb" style="${style}" data-act="w9u-cover-set" data-v="${esc(p.id)}" data-k="${k}" data-c="${esc(v)}" aria-label="${esc(label)}"></button>`;
    openModal(`<div class="w9u-cover-modal"><h2>${esc(IT("pCover", "Project cover"))}</h2><p class="sub">${esc(IT("pCoverSub", "A banner across the top of the project. It syncs with the project."))}</p>
      <div class="lbl">${esc(IT("colors", "Colours"))}</div><div class="w9u-sw">${COV_COLORS.map(x => b("color", x, `background:${x}`, x)).join("")}</div>
      <div class="lbl">${esc(IT("gradients", "Gradients"))}</div><div class="w9u-sw">${COV_GRADS.map((x, i) => b("gradient", String(i), `background:${x}`, IT("gradientN", "Gradient {n}", { n: i + 1 }))).join("")}</div>
      <div class="lbl">${esc(IT("image", "Image"))}</div><label class="btn sm">${esc(IT("upload", "Upload an image"))}<input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden data-act-change="w9u-cover-file" data-v="${esc(p.id)}"></label>
      <div class="row-btns">${p.cover ? `<button type="button" class="btn" data-act="w9u-cover-set" data-v="${esc(p.id)}" data-k="">${esc(IT("removeCover", "Remove cover"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  };
  ACT["w9u-cover-set"] = el => { const k = el.dataset.k; setCover(el.dataset.v, k ? { kind: k, v: k === "gradient" ? COV_GRADS[+el.dataset.c] : el.dataset.c, y: 50 } : null); };
  /** Shrink an image file to at most max pixels on its long side as a JPEG data URL of quality q (AFP.shrink when pages are loaded). → Promise */
  function shrinkImg(file, max, q) {
    if (window.AFP && typeof AFP.shrink === "function") return AFP.shrink(file, max, "image/jpeg", q);
    return new Promise((res, rej) => { const url = URL.createObjectURL(file); const img = new Image(); img.onload = () => { try { const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc)); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); res(cv.toDataURL("image/jpeg", q)); } catch (e) { rej(e); } }; img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("bad image")); }; img.src = url; });
  }
  ACT["w9u-cover-file"] = async el => { const f = el.files && el.files[0]; if (!f) return; try { const d = await shrinkImg(f, 1200, 0.72); setCover(el.dataset.v, { kind: "img", v: d, y: 50 }); } catch (e) { toast(IT("imgBad", "That image couldn't be read.")); } };
  ACT["w9u-cover-pos"] = (el, e, c) => {
    const p = S.projects[c.v]; if (!p || !p.cover) return;
    openModal(`<h2>${esc(IT("reposition", "Reposition"))}</h2><div class="w9u-pcover w9u-pcover-prev" id="w9u-cprev" style="${coverCSS(p.cover)}"></div><label class="lbl" for="w9u-cy">${esc(IT("vpos", "Vertical position"))}</label><input type="range" id="w9u-cy" min="0" max="100" value="${esc(String(p.cover.y ?? 50))}" style="width:100%"><div class="row-btns"><button type="button" class="btn primary" data-act="w9u-cover-pos-ok" data-v="${esc(p.id)}">${esc(IT("save", "Save"))}</button><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div>`);
    const r = $1("#w9u-cy"); r.addEventListener("input", () => { const pv = $1("#w9u-cprev"); if (pv) pv.style.backgroundPosition = `center ${r.value}%`; });
  };
  ACT["w9u-cover-pos-ok"] = el => { const p = S.projects[el.dataset.v]; const r = $1("#w9u-cy"); if (!p || !p.cover || !r) return; setCover(p.id, Object.assign({}, p.cover, { y: +r.value })); };

  addStyle(`
  /* 7. Project cover */
  .w9u-pcover{height:150px;border-radius:12px;margin:0 0 12px;position:relative;background:var(--surface-2)}
  .w9u-pcover-acts{position:absolute;right:10px;bottom:10px;display:flex;gap:6px;opacity:0;transition:opacity .15s}
  .w9u-pcover:hover .w9u-pcover-acts,.w9u-pcover:focus-within .w9u-pcover-acts{opacity:1}
  @media (hover:none){.w9u-pcover-acts{opacity:1}}
  .w9u-pcover-prev{height:120px}
  .w9u-sw{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px} .w9u-swb{width:44px;height:28px;border-radius:6px;border:1px solid var(--line)}
  @media (max-width:520px){.w9u-pcover{height:100px}}
  `);
})();
