/* The weekly review's reflection card: preview, styles, 140 characters (window.reflectionCard; prefix fx).
 * Loads at start-up (an index.html script).
 * ACT handlers: fx-card-style, rv-share-card. Registers: AFTER. Stored: layout cardStyle.
 * Tests: fixes-ui.smoke.js.
 */
"use strict";
(() => {
  const FX = LXP("fx.");
  const $1 = (s, r = document) => r.querySelector(s);
  const T0 = () => today();

  /* ======================================================================
     3. Reflection card (weekly review): preview, styles, 140 characters, no task counts
     ====================================================================== */
  const CARD_STYLES = [["reflection", () => FX("cardReflection", "Reflection")], ["minimal", () => FX("cardMinimal", "Minimal")], ["ripple", () => FX("cardRipple", "Ripple")]];
  /** The chosen reflection card style (layout pref cardStyle), or the default when it is unknown. */
  const cardStyle = () => { const s = typeof lpGet === "function" ? lpGet("cardStyle", "reflection") : "reflection"; return CARD_STYLES.some(x => x[0] === s) ? s : "reflection"; };
  const noteNow = () => String((($1("#flReflect") || {}).value || "")).trim().slice(0, 140);
  /** Draw the reflection card (style, note text wrapped to fit, theme colours read from the page) on a size × size canvas. → the canvas, or null without a 2D context */
  function drawCard(style, note, size = 1080) {
    const c = document.createElement("canvas"); c.width = size; c.height = size; const g = c.getContext("2d"); if (!g) return null;
    const k = size / 1080; const css = getComputedStyle(document.documentElement); const v = (n, d) => (css.getPropertyValue(n) || d).trim() || d;
    const fg = v("--fg", "#17201B"), muted = v("--muted", "#5B6860"), accent = v("--accent", "#2C6A55"), surface = v("--surface", "#ffffff"), soft = v("--accent-soft", "#E3EFE9");
    const text = note || FX("cardNoNote", "No reflection note this week.");
    const wrap = (font, maxW, x, y0, lh, center) => {
      g.font = font; const words = text.split(/\s+/); const lines = []; let line = "";
      for (const w of words) { const test = line ? line + " " + w : w; if (g.measureText(test).width > maxW * k && line) { lines.push(line); line = w; } else line = test; }
      if (line) lines.push(line);
      const start = center ? y0 - (lines.length - 1) * lh / 2 : y0;
      lines.slice(0, 8).forEach((l, i) => { if (center) { g.textAlign = "center"; g.fillText(l, x * k, (start + i * lh) * k); g.textAlign = "left"; } else g.fillText(l, x * k, (start + i * lh) * k); });
    };
    const week = FX("cardWeek", "Weekly review · {date}", { date: fmtDate(T0()) });
    if (style === "minimal") {
      g.fillStyle = surface; g.fillRect(0, 0, size, size);
      g.fillStyle = fg; wrap(`400 ${Math.round(50 * k)}px Georgia, serif`, 860, 540, 520, 70, true);
      g.fillStyle = muted; g.font = `400 ${Math.round(26 * k)}px system-ui, sans-serif`; g.textAlign = "center"; g.fillText(week, 540 * k, 990 * k); g.textAlign = "left";
    } else if (style === "ripple") {
      g.fillStyle = soft; g.fillRect(0, 0, size, size);
      g.strokeStyle = accent; for (let i = 1; i <= 9; i++) { g.globalAlpha = 0.5 - i * 0.045; g.lineWidth = 6 * k; g.beginPath(); g.arc(980 * k, 980 * k, i * 110 * k, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = 1; g.fillStyle = fg; g.font = `700 ${Math.round(56 * k)}px system-ui, sans-serif`; g.fillText(FX("cardTitle", "My week"), 80 * k, 170 * k);
      wrap(`400 ${Math.round(44 * k)}px system-ui, sans-serif`, 860, 80, 330, 62, false);
      g.fillStyle = muted; g.font = `500 ${Math.round(26 * k)}px system-ui, sans-serif`; g.fillText(week, 80 * k, 1010 * k);
    } else {
      g.fillStyle = surface; g.fillRect(0, 0, size, size); g.fillStyle = accent; g.fillRect(0, 0, size, 18 * k);
      g.fillStyle = fg; g.font = `700 ${Math.round(64 * k)}px system-ui, sans-serif`; g.fillText(FX("cardTitle", "My week"), 80 * k, 160 * k);
      g.font = `400 ${Math.round(30 * k)}px system-ui, sans-serif`; g.fillStyle = muted; g.fillText(week, 80 * k, 215 * k);
      g.fillStyle = accent; g.font = `700 ${Math.round(150 * k)}px Georgia, serif`; g.fillText("“", 70 * k, 420 * k);
      g.fillStyle = fg; wrap(`400 ${Math.round(46 * k)}px system-ui, sans-serif`, 900, 80, 470, 64, false);
      g.font = `500 ${Math.round(28 * k)}px system-ui, sans-serif`; g.fillStyle = muted; g.fillText("Trellis", 80 * k, 1030 * k);
    }
    return c;
  }
  /** The card panel under the reflection box: style switch (fx-card-style), the 140-character count and an empty preview image. */
  function cardPanelHTML() {
    const st = cardStyle(); const n = noteNow().length;
    return `<div class="fx-card" role="group" aria-label="${esc(FX("cardPreviewAria", "Reflection card preview"))}"><div class="fx-card-ctl"><span class="lbl">${esc(FX("cardStyle", "Card style"))}</span><span class="seg" role="radiogroup">${CARD_STYLES.map(([k, l]) => `<button type="button" role="radio" aria-checked="${st === k}" class="${st === k ? "on" : ""}" data-act="fx-card-style" data-v="${k}">${esc(l())}</button>`).join("")}</span><span class="muted fx-card-n">${n}/140</span></div><img class="fx-card-img" alt="${esc(FX("cardPreviewAlt", "Preview of your reflection card"))}"></div>`;
  }
  /** Redraw the preview image (360 px) and the character count inside root; nothing without a card panel. */
  function paintPreview(root) {
    const box = (root || document).querySelector(".fx-card"); if (!box) return;
    const c = drawCard(cardStyle(), noteNow(), 360); const img = box.querySelector(".fx-card-img"); if (c && img) img.src = c.toDataURL("image/png");
    const n = box.querySelector(".fx-card-n"); if (n) n.textContent = noteNow().length + "/140";
  }
  /** In scope ("#viewBody" or "#modalWrap"): cap the reflection box at 140 characters and add the card panel once, after the share row (or the box), then paint it. */
  function ensureCardPanel(scope) {
    const r = $1(scope + " #flReflect"); if (!r) return;
    r.setAttribute("maxlength", "140");
    if (!$1(scope + " .fx-card")) { const anchor = $1(scope + " .mg-share") || r; anchor.insertAdjacentHTML("afterend", cardPanelHTML()); paintPreview($1(scope)); }
  }
  AFTER.push(() => ensureCardPanel("#viewBody"));
  const mwObs = new MutationObserver(() => ensureCardPanel("#modalWrap"));
  if ($1("#modalWrap")) mwObs.observe($1("#modalWrap"), { childList: true, subtree: true });
  let cardT = null;
  document.addEventListener("input", e => { if (e.target && e.target.id === "flReflect") { clearTimeout(cardT); cardT = setTimeout(() => paintPreview(e.target.closest("#viewBody, #modalWrap") || document), 120); } });
  /** Pick a reflection card style: saved as a layout pref, the buttons and the preview updated in place. */
  ACT["fx-card-style"] = el => { if (typeof lpSet === "function") lpSet("cardStyle", el.dataset.v); const box = el.closest(".fx-card"); if (box) box.querySelectorAll("[data-act='fx-card-style']").forEach(b => { const on = b.dataset.v === el.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-checked", on); }); paintPreview(el.closest("#viewBody, #modalWrap") || document); };
  /** The reflection card as a PNG blob (a style and note, or the saved ones). → Promise of the Blob, or null without canvas
   * support */
  window.reflectionCard = (style, note) => { const c = drawCard(style || cardStyle(), note != null ? String(note).slice(0, 140) : noteNow()); return c ? new Promise(res => c.toBlob(b => res(b), "image/png")) : null; };
  /** Share the reflection card (the system share sheet where it takes files), else save it as a PNG. */
  ACT["rv-share-card"] = async () => {
    const blob = await window.reflectionCard(); if (!blob) { toast(FX("cardFail", "Couldn't draw the card in this browser.")); return; }
    const file = new File([blob], `reflection-${T0()}.png`, { type: "image/png" });
    try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: FX("cardShareTitle", "My weekly reflection") }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    await saveDownload(file.name, blob, "image/png");
    toast(FX("cardSaved", "Reflection card saved"));
  };
  Object.assign(FixesUI, { drawCard });

  addStyle(`
    .fx-card{margin-top:10px;display:flex;flex-direction:column;gap:8px;max-width:100%}
    .fx-card-ctl{display:flex;flex-wrap:wrap;align-items:center;gap:8px} .fx-card-n{font-size:12px;font-family:var(--f-mono)}
    .fx-card-img{width:200px;max-width:100%;aspect-ratio:1;border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);background:var(--surface)}
  `);
})();
