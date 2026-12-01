/* Break reminder pictures (w6u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w6u-brk-img, w6u-brk-del, w6u-brk-add. Registers: ALERT_AFTER, Pipes: sp:settings. Settings written:
 *   sp (not in SYNC_KEYS).
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $all = $$;
  const W = W6U;

  /* ======================================================================
     10. BREAK REMINDER PICTURES (Super Productivity SP-I09)
     ====================================================================== */
  // Bundled illustrations, drawn here (no external images). Colours come from the theme tokens.
  const BREAK_ART = [
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><circle cx="118" cy="26" r="12" fill="var(--p3)"/><path d="M0 78 L42 34 L70 62 L96 40 L160 82 V90 H0Z" fill="var(--accent)" opacity=".75"/><path d="M0 84 L30 62 L58 80 L90 58 L130 84 L160 70 V90 H0Z" fill="var(--accent)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--surface-2)"/><path d="M56 40 h40 v22 a16 16 0 0 1 -16 16 h-8 a16 16 0 0 1 -16 -16z" fill="var(--accent)"/><path d="M96 46 h6 a8 8 0 0 1 0 16 h-6" fill="none" stroke="var(--accent)" stroke-width="4"/><path d="M66 32 q-4 -8 2 -14 M78 32 q-4 -8 2 -14 M90 32 q-4 -8 2 -14" fill="none" stroke="var(--muted)" stroke-width="3" stroke-linecap="round"/><rect x="46" y="78" width="70" height="4" rx="2" fill="var(--muted)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><path d="M68 82 h24 l-4 -22 h-16z" fill="var(--p2)"/><path d="M80 60 V30" stroke="var(--ok)" stroke-width="4"/><ellipse cx="68" cy="40" rx="12" ry="6" transform="rotate(-30 68 40)" fill="var(--ok)"/><ellipse cx="92" cy="34" rx="12" ry="6" transform="rotate(30 92 34)" fill="var(--ok)"/><ellipse cx="80" cy="22" rx="6" ry="10" fill="var(--ok)"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--surface-2)"/><circle cx="80" cy="20" r="8" fill="var(--accent)"/><path d="M80 28 V58 M80 58 L66 80 M80 58 L94 80 M80 36 L58 22 M80 36 L102 22" stroke="var(--accent)" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M20 84 H140" stroke="var(--muted)" stroke-width="3" stroke-linecap="round"/></svg>`,
    `<svg viewBox="0 0 160 90" role="img" aria-hidden="true"><rect width="160" height="90" rx="10" fill="var(--accent-soft)"/><circle cx="40" cy="28" r="10" fill="var(--p3)"/><path d="M0 52 q20 -10 40 0 t40 0 t40 0 t40 0 V90 H0Z" fill="var(--accent)" opacity=".55"/><path d="M0 64 q20 -10 40 0 t40 0 t40 0 t40 0 V90 H0Z" fill="var(--accent)"/></svg>`,
  ];
  W.BREAK_ART = BREAK_ART;
  const spS = () => S.settings.sp || {};
  const brkImgOn = () => spS().breakImgs !== false;
  const myPics = () => (Array.isArray(spS().breakPics) ? spS().breakPics : []).filter(x => x && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(x.data || ""));
  let brkPick = null;
  /** The picture on the break card: one of your pictures, else a built-in drawing, picked at random once per break. */
  function breakPicHTML() {
    const mine = myPics(); const pool = mine.length ? mine.map(m => ({ img: m })) : BREAK_ART.map(a => ({ svg: a }));
    if (brkPick === null || brkPick >= pool.length) brkPick = Math.floor(Math.random() * pool.length);
    const x = pool[brkPick]; return `<div class="w6u-brkimg" aria-hidden="true">${x.svg || `<img src="${esc(x.img.data)}" alt="">`}</div>`;
  }
  ALERT_AFTER.push(() => {
    const cards = $all(".alert.sp-break"); if (!cards.length) brkPick = null;
    if (brkImgOn()) cards.forEach(c => { if (c.querySelector(".w6u-brkimg")) return; const k = c.querySelector(".a-k"); if (k) k.insertAdjacentHTML("beforebegin", breakPicHTML()); });
  });
  Pipes.add("sp:settings", h => {
    const i = h.indexOf("<h3>Break reminder</h3>"); if (i < 0) return h; const j = h.indexOf("</section>", i); if (j < 0) return h;
    const pics = myPics();
    const extra = `<div class="w6u-brkset"><label class="switch"><input type="checkbox" data-act-change="w6u-brk-img" ${brkImgOn() ? "checked" : ""}><span>${esc(IT("brkImgs", "Show a picture with the break reminder"))}</span></label>
      <p class="muted w6u-small">${esc(pics.length ? IT("brkMine", "One of your pictures is shown at random.") : IT("brkBuiltin", "A built-in illustration is shown at random. Add your own pictures to use them instead."))}</p>
      <div class="w6u-brkpics">${pics.map(p => `<span class="w6u-brkpic"><img src="${esc(p.data)}" alt="${esc(p.name || "")}"><button type="button" class="icon-btn sm" data-act="w6u-brk-del" data-v="${esc(p.id)}" aria-label="${esc(IT("brkDel", "Remove picture {name}", { name: p.name || "" }))}">${ic("x")}</button></span>`).join("")}
      ${pics.length < 4 ? `<label class="btn sm">${esc(IT("brkAdd", "Add your own picture…"))}<input type="file" accept="image/*" data-act-change="w6u-brk-add" hidden></label>` : ""}</div></div>`;
    return h.slice(0, j) + extra + h.slice(j);
  });
  const setSp = patch => { S.settings.sp = Object.assign({}, S.settings.sp || {}, patch); saveSettings(); scheduleRender(); };
  ACT["w6u-brk-img"] = el => setSp({ breakImgs: !!el.checked });
  ACT["w6u-brk-del"] = (el, e, c) => setSp({ breakPics: myPics().filter(p => p.id !== c.v) });
  /** Local picture → small JPEG data URL (≤ 480 px, kept in settings so other devices get it). */
  function shrinkImage(file, max = 480) {
    return new Promise((res, rej) => {
      const rd = new FileReader(); rd.onerror = () => rej(new Error("read"));
      rd.onload = () => { const img = new Image(); img.onerror = () => rej(new Error("decode")); img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", 0.8));
      }; img.src = rd.result; };
      rd.readAsDataURL(file);
    });
  }
  ACT["w6u-brk-add"] = async el => {
    const f = el.files && el.files[0]; if (!f) return; if (!/^image\//.test(f.type || "")) { toast(IT("brkNotImg", "Choose an image file.")); return; }
    try { const data = await shrinkImage(f); setSp({ breakPics: myPics().concat([{ id: newId(), name: String(f.name || "").slice(0, 80), data }]).slice(-4) }); toast(IT("brkAdded", "Picture added")); }
    catch (e) { toast(IT("brkFail", "Couldn't read that picture. Try another one.")); }
  };

  addStyle(`
  .w6u-brkimg{margin:0 0 6px} .w6u-brkimg svg,.w6u-brkimg img{display:block;width:100%;max-width:240px;height:auto;max-height:135px;object-fit:cover;border-radius:10px}
  .w6u-brkset{margin-top:8px} .w6u-brkpics{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .w6u-brkpic{position:relative;display:inline-block} .w6u-brkpic img{width:72px;height:48px;object-fit:cover;border-radius:6px;display:block}
  .w6u-brkpic .icon-btn{position:absolute;top:-6px;right:-6px;background:var(--surface);border:1px solid var(--line);border-radius:50%}
  `);
})();
