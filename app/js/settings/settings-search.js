/* Settings search: a search box on the Settings pages, and settings in Ctrl/Cmd+K (prefix w10u; W10U is the merged test hook). */
"use strict";
(() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = LXP("w10u.");
  /** @type {any} open namespace: other code adds members (window.W10U is any in app/types/globals.d.ts) */ const W = window.W10U = { test: {} };
  const lang = () => String(I18n.lang || "en");

  /* ======================================================================
     SETTINGS SEARCH (Mindwtr A24)
     ====================================================================== */
  // The index is built by rendering every Settings category off-screen (BODY.settings with S.route switched for the
  // duration) and reading the label of each control, button and section title. It is rebuilt when the language changes
  // or another module adds a settings section.
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const SKIP = "select,option,textarea,input,button,.sub,.fl-ex,.qa-preview,.seg,svg,.st-check,details,label,.fl-field,ul,ol,table,.chip,.muted";
  /** The visible text of a settings control without its nested controls (SKIP), with spaces collapsed and a trailing
   * colon removed; for a switch only its label span. */
  function ownText(el) {
    let s = "";
    const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) s += c.nodeValue + " "; else if (c.nodeType === 1 && !c.matches(SKIP)) walk(c); } };
    if (el.matches("label.switch")) { const sp = el.querySelector(":scope > span"); if (sp) walk(sp); else walk(el); } else walk(el);
    return s.replace(/\s+/g, " ").trim().replace(/[:：]$/, "");
  }
  const CAND = "h3, label, .fl-field, .btn";
  let IDX = null, IDXKey = "", building = false, waiting = false;
  /** Ask the open search box (Settings, the palette) for its results again: the index changed. */
  const again = () => { palMemo.q = null; ["pl-pal-q", "w10u-ss-q"].forEach(id => { const q = document.getElementById(id); if (q && q.value) q.dispatchEvent(new Event("input", { bubbles: true })); }); };
  /** ids: the Lazy groups whose section was still a placeholder (data-lz-sec, now loading) in the index just built: once they
   * are in, drop the index and search again. A group that fails to load does not repeat this. */
  function fillLater(ids) {
    if (waiting || !ids.length) return;
    waiting = true;
    Promise.allSettled(ids.map(id => Lazy.load(id))).then(() => { waiting = false; if (ids.some(id => Lazy.loaded(id))) { IDX = null; again(); } });
  }
  /** Build (or reuse, while language, section count and CHOICES count are unchanged) the search index of every settings
   * category: renders each category off screen and records its sections, controls and buttons. Guards against re-entry
   * and keeps the screen from redrawing meanwhile. */
  function buildIndex(force) {
    if (building) return IDX || []; // re-entry: a section rendered for the index reads the palette, which reads this index
    const key = lang() + "|" + (typeof SETTINGS_SECTIONS !== "undefined" ? SETTINGS_SECTIONS.length : 0) + "|" + CHOICES.length;
    if (IDX && !force && key === IDXKey) return IDX;
    // the Settings page is a Lazy group (js/settings/settings-page.js): load it first; the palette asks again once it is in
    if (typeof Lazy !== "undefined" && !Lazy.loaded("settingspage")) {
      Lazy.load("settingspage").then(() => { const q = document.getElementById("pl-pal-q"); if (q) q.dispatchEvent(new Event("input", { bubbles: true })); }, () => {});
      return IDX || [];
    }
    const fn = BODY.settings; if (typeof fn !== "function") return (IDX = []);
    building = true;
    const out = []; const seen = new Set(), late = new Set(); const box = document.createElement("div");
    const r0 = S.route, q0 = S.search; let cats = [];
    // a section may ask for a refresh while it renders: nothing on screen changes while the index is built (renderBody and
    // refreshSettings do nothing meanwhile: js/core/ui-base.js withoutRender)
    withoutRender(() => {
      try {
        S.search = ""; S.route = "settings/general"; box.innerHTML = fn({ kind: "settings" });
        cats = $$(".st-cats [data-route]", box).map(b => ({ id: String(b.dataset.route).split("/")[1], label: b.textContent.replace(/\s+/g, " ").trim() })).filter(c => c.id);
        for (const c of cats) {
          S.route = "settings/" + c.id; box.innerHTML = fn({ kind: "settings" });
          box.querySelectorAll("[data-lz-sec]").forEach((/** @type {any} */ x) => late.add(x.dataset.lzSec));
          $$(".st-pane [data-sec]", box).forEach(sec => {
            const sid = sec.dataset.sec; const h3 = sec.querySelector("h3, summary"); const stitle = h3 ? h3.textContent.replace(/\s+/g, " ").trim() : "";
            $$(CAND, sec).forEach((el, i) => {
              if (el.closest(".seg") || el.matches(".st-back")) return;
              const kind = el.matches("h3") ? "section" : el.matches(".btn") ? "action" : "setting";
              const text = kind === "section" ? stitle : kind === "action" ? el.textContent.replace(/\s+/g, " ").trim() : ownText(el);
              if (!text || text.length > 90 || text.length < 2) return;
              const k = c.id + "|" + sid + "|" + norm(text); if (seen.has(k)) return; seen.add(k);
              const sub = $$(".sub", el).map(x => x.textContent).join(" ").replace(/\s+/g, " ").trim().slice(0, 200);
              out.push({ cat: c.id, catLabel: c.label, sec: sid, secTitle: stitle, text, sub, kind, i });
            });
          });
        }
      } catch (e) { console.error(e); }
      finally { building = false; S.route = r0; S.search = q0; }
    });
    IDX = out; IDXKey = key; fillLater([...late]); return out;
  }
  /** Settings entries matching every word of q (in the text, the section / category or the hint), ranked exact > prefix
   * > contains, sections up and actions down; at most limit results. */
  function searchSettings(q, limit) {
    const n = norm(q); if (!n) return [];
    const words = n.split(" ");
    const res = [];
    buildIndex().forEach(e => {
      const t = norm(e.text), ctx = norm(e.secTitle + " " + e.catLabel), sub = norm(e.sub);
      if (!words.every(w => t.includes(w) || ctx.includes(w) || sub.includes(w))) return;
      let s = t === n ? 1000 : t.startsWith(n) ? 800 : t.includes(n) ? 600 : words.every(w => t.includes(w)) ? 400 : sub.includes(n) ? 200 : 100;
      if (e.kind === "section") s += 30; else if (e.kind === "action") s -= 20;
      res.push({ e, s });
    });
    return res.sort((a, b) => b.s - a.s || a.e.text.length - b.e.text.length).slice(0, limit || 50).map(x => x.e);
  }
  W.buildIndex = buildIndex; W.searchSettings = searchSettings;
  // Choose how Trellis works: Presets (js/settings/presets.js), then the rows (js/settings/choices.js); lazy
  let pst = 0; SETTINGS_SECTIONS.push({ id: "pst", title: () => L("pst.sec"), html: () => (pst ? Presets.html() : (lzJS("settings/choices").then(() => lzJS("settings/presets")).then(() => { pst = 1; if (/^settings.choices/.test(S.route)) window.refreshSettings(); }, () => {}), "")) });
  SETTINGS_CATEGORY_OF.pst = "choices"; ACT["pst-open"] = () => openSettingsAt("pst");
  let cho = 0; SETTINGS_SECTIONS.push({ id: "cho", title: () => L("cho.sec"), html: () => (cho ? Choices.html() : (lzJS("settings/choices").then(() => { cho = 1; window.refreshSettings(); }, () => {}), "")) });
  const crumb = e => e.kind === "section" || !e.secTitle || norm(e.secTitle) === norm(e.text) ? e.catLabel : e.catLabel + " › " + e.secTitle;
  /** Find the element on the open Settings page for an index entry: the section itself, or the control whose text
   * matches (by text, position or substring), else the section. */
  function findLive(e) {
    const sec = $(`#viewBody [data-sec="${CSS.escape(e.sec)}"]`); if (!sec) return null;
    if (e.kind === "section") return sec;
    const want = norm(e.text); const cands = $$(CAND, sec);
    const txt = el => norm(el.matches(".btn") ? el.textContent : ownText(el));
    return cands.find(el => txt(el) === want) || (cands[e.i] && txt(cands[e.i]).startsWith(want.slice(0, 12)) ? cands[e.i] : null) || cands.find(el => txt(el).includes(want)) || sec;
  }
  /** Highlight the element for an entry for 4 seconds, scroll it to the centre and focus its control. Returns false
   * when it is not on the page yet. */
  function highlight(e) {
    const el = findLive(e); if (!el) return false;
    $$("#viewBody .w10u-hl").forEach(x => { x.classList.remove("w10u-hl"); x.removeAttribute("data-hl"); });
    el.classList.add("w10u-hl"); el.setAttribute("data-hl", "");
    try { el.scrollIntoView({ block: "center" }); } catch (x) { /* scrolling or focus is a convenience */ }
    const ctl = el.matches("input,select,textarea,button") ? el : el.querySelector("select, input:not([type=hidden]), textarea, button");
    if (ctl && ctl.focus) try { ctl.focus({ preventScroll: true }); } catch (x) { /* scrolling or focus is a convenience */ }
    setTimeout(() => { el.classList.remove("w10u-hl"); el.removeAttribute("data-hl"); }, 4000);
    return true;
  }
  /** Open the settings category of an entry (or redraw it when already open), then retry highlighting it for up to
   * about 0.6 s while the page draws. */
  function jumpTo(e) {
    if (!e) return;
    S.ui.w10uSq = ""; ssFocus = false;
    const ae = document.activeElement; if (ae && ae.id === "w10u-ss-q" && ae.blur) ae.blur();
    const route = "settings/" + e.cat;
    if (S.route === route && !S.search) { if (typeof renderBody === "function") renderBody(); } else { S.search = ""; go(route); }
    let tries = 0; const tick = () => { if (highlight(e) || ++tries > 10) return; setTimeout(tick, 60); }; setTimeout(tick, 40);
  }
  W.jumpTo = jumpTo;
  // the box on the Settings pages
  let SSRES = [], SSSEL = 0;
  /** Redraw the settings search results list for the text in the search box (at most 12, keeping the selection in range
   * and the ARIA attributes in step); empty text hides the list. */
  function ssRender() {
    const q = $("#w10u-ss-q"), list = $("#w10u-ss-list"); if (!q || !list) return;
    const v = q.value; S.ui.w10uSq = v;
    if (!v.trim()) { list.hidden = true; list.innerHTML = ""; q.setAttribute("aria-expanded", "false"); SSRES = []; return; }
    SSRES = searchSettings(v, 12); SSSEL = Math.max(0, Math.min(SSRES.length - 1, SSSEL));
    list.hidden = false; q.setAttribute("aria-expanded", "true");
    list.innerHTML = SSRES.length ? SSRES.map((e, i) => `<button type="button" role="option" id="w10u-ss-o${i}" aria-selected="${i === SSSEL}" class="w10u-ss-item ${i === SSSEL ? "on" : ""}" data-act="w10u-ss-go" data-v="${i}"><span class="w10u-ss-t">${esc(e.text)}</span><span class="w10u-ss-c">${esc(crumb(e))}</span></button>`).join("")
      : `<p class="muted w10u-ss-none">${esc(IT("ssNone", "No settings match. Try another word."))}</p>`;
    if (SSRES.length) q.setAttribute("aria-activedescendant", "w10u-ss-o" + SSSEL); else q.removeAttribute("aria-activedescendant");
  }
  ACT["w10u-ss-go"] = (el, e, c) => jumpTo(SSRES[+c.v]);
  // A settings section may re-render the page while the box is in use (an async status refresh): the box comes back with
  // its text, caret and focus.
  let ssFocus = false, ssCaret = null;
  document.addEventListener("focusin", e => { ssFocus = !!(e.target && e.target.id === "w10u-ss-q"); });
  document.addEventListener("selectionchange", () => { const q = document.activeElement; if (q && q.id === "w10u-ss-q") try { ssCaret = q.selectionStart; } catch (x) { /* this field has no text selection */ } });
  document.addEventListener("input", e => { if (e.target && e.target.id === "w10u-ss-q") { SSSEL = 0; ssRender(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "w10u-ss-q" || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); SSSEL = Math.max(0, Math.min(SSRES.length - 1, SSSEL + (e.key === "ArrowDown" ? 1 : -1))); ssRender(); const on = $("#w10u-ss-list .on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); if (SSRES[SSSEL]) jumpTo(SSRES[SSSEL]); }
    else if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ""; ssRender(); }
  }, true);
  if (typeof AFTER !== "undefined") AFTER.push(m => {
    if (!m || m.kind !== "settings") return;
    const vb = $("#viewBody"); const page = vb && vb.querySelector(".st-page"); if (!page || vb.querySelector("#w10u-ss-q")) return;
    const ph = IT("ssPh", "Search settings");
    page.insertAdjacentHTML("beforebegin", `<div class="w10u-ss" role="search"><span class="w10u-ss-ic" aria-hidden="true">${typeof ic === "function" ? ic("search") : ""}</span><input id="w10u-ss-q" class="ctl" type="search" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" role="combobox" aria-controls="w10u-ss-list" aria-expanded="false" aria-autocomplete="list"><div id="w10u-ss-list" class="w10u-ss-list" role="listbox" aria-label="${esc(ph)}" hidden></div></div>`);
    const q = $("#w10u-ss-q"); if (S.ui.w10uSq) { q.value = S.ui.w10uSq; ssRender(); }
    if (ssFocus && (!document.activeElement || document.activeElement === document.body)) { try { q.focus({ preventScroll: true }); const at = ssCaret == null ? q.value.length : Math.min(ssCaret, q.value.length); q.setSelectionRange(at, at); } catch (x) { /* scrolling or focus is a convenience */ } }
    setTimeout(() => buildIndex(), 0); // ready before the first keystroke
  });
  // Ctrl/Cmd+K: matching settings are listed in the palette's Navigate group ("Setting · Appearance › …").
  let palMemo = { q: null, ids: null };
  const palQ = () => { const el = document.getElementById("pl-pal-q"); return el ? el.value : ""; };
  const palHits = () => { const q = palQ(); if (palMemo.q !== q) palMemo = { q, ids: new Set(searchSettings(q, 6)) }; return palMemo.ids; };
  // (only while the palette is open: an entry shows only for the palette's query, and building the index renders Settings)
  PALETTE_PROVIDERS.push(Object.assign(() => (document.getElementById("pl-pal-q") ? buildIndex().map(e => ({ w10u: true, group: "Navigate", label: () => { if (!palQ().trim() || !palHits().has(e)) throw new Error("hidden"); return e.text; }, hint: () => IT("palHint", "Setting · {where}", { where: crumb(e) }), run: () => setTimeout(() => jumpTo(e), 0) })) : []), { order: 1 }));

  if (typeof addStyle === "function") addStyle(`
  /* 1. Settings search */
  .w10u-ss{position:relative;margin:0 0 12px;max-width:520px}
  .w10u-ss-ic{position:absolute;inset-inline-start:10px;top:50%;transform:translateY(-50%);color:var(--muted);display:flex;pointer-events:none}
  .w10u-ss-ic svg{width:16px;height:16px}
  #w10u-ss-q{width:100%;padding-inline-start:34px}
  .w10u-ss-list{position:absolute;z-index:30;left:0;right:0;top:calc(100% + 4px);max-height:min(60vh,420px);overflow:auto;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px}
  .w10u-ss-item{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:start;padding:7px 10px;border-radius:7px;background:none;border:0;color:var(--fg);cursor:pointer}
  .w10u-ss-item.on,.w10u-ss-item:hover{background:var(--accent-soft)}
  .w10u-ss-t{font-weight:600;overflow-wrap:anywhere}.w10u-ss-c{font-size:12px;color:var(--muted);overflow-wrap:anywhere}
  .w10u-ss-none{margin:6px 10px}
  .w10u-hl{outline:2px solid var(--accent);outline-offset:4px;border-radius:6px;background:var(--accent-soft);transition:background .6s}
  /* 9. Project cover above the title (AppFlowy row 40) */
  .view:has(> #viewBody > .w9u-pcover){position:relative;padding-top:calc(22px + 150px + 14px)}
  .view:has(> #viewBody > .w9u-pcover) > #viewBody > .w9u-pcover{position:absolute;top:22px;left:max(16px, env(safe-area-inset-left,0px));right:max(16px, env(safe-area-inset-right,0px));margin:0}
  @media (max-width:700px){.view:has(> #viewBody > .w9u-pcover){padding-top:calc(12px + 150px + 12px)}.view:has(> #viewBody > .w9u-pcover) > #viewBody > .w9u-pcover{top:12px}}
  @media (max-width:520px){.view:has(> #viewBody > .w9u-pcover){padding-top:calc(12px + 100px + 12px)}}
  `);
})();
