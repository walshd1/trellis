/* Trellis wave-10 UI fixes from the round-7 audits (docs/benchmarks/FULL-*.md), prefix w10u. Clean-room: behaviour from the
 * products' public docs and general knowledge (Mindwtr feature map, AppFlowy, TickTick, Things 3); nothing copied from
 * Mindwtr or Vikunja (AGPL). Test ids W10U-xx (test/wave10-ui.smoke.js).
 *   1. Settings search (Mindwtr A24): a search box on the Settings pages, and settings in Ctrl/Cmd+K. Choosing a result
 *      opens its category, scrolls to the setting and highlights it.
 *   2. Time format 12-hour / 24-hour, independent of the language (Mindwtr A27): settings.timeFormat "12" | "24" (unset =
 *      follow the language). Applied to every time Trellis shows through Date#toLocale*String (fmtTime, calendar, rows,
 *      drawer, history…).
 *   3. Show task age in rows (Mindwtr A26): settings.showTaskAge adds "12 days old" to open task rows.
 *   4. Save-failure banner with Try again (Mindwtr A31) instead of a passing toast; it stays until a save works again.
 *   5. Select mode: changing lists clears the selection (Mindwtr A15 note).
 *   6. Export selected as CSV saves a file in a plain browser (Mindwtr A30).
 *   7. Lunar dates in the calendar use the UI language's numbers outside Chinese (TickTick #116 / gap 9).
 *   8. Pasting several lines into an inline new-task field (project sections, list / table / board "add" rows, the
 *      Add-a-subtask box) offers "Add N tasks", like the quick-add box (TickTick gap 8, Things gap 9).
 *   9. Project cover drawn above the project title (AppFlowy row 40).
 *  (The task-drawer table toolbar fix, AppFlowy bug 3, is in js/appflowy-editor.js tableBar.) */
"use strict";
const Wave10UI = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w10u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const IW = (k, fb, v) => (typeof LX === "function" ? LX("w9u." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W10U = { test: {} };
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const lang = () => String((typeof I18n !== "undefined" && I18n.lang) || "en");
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };

  /* ======================================================================
     1. SETTINGS SEARCH (Mindwtr A24)
     ====================================================================== */
  // The index is built by rendering every Settings category off-screen (BODY.settings with S.route switched for the
  // duration) and reading the label of each control, button and section title. It is rebuilt when the language changes
  // or another module adds a settings section.
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const SKIP = "select,option,textarea,input,button,.sub,.fl-ex,.qa-preview,.seg,svg,.st-check,details,label,.fl-field,ul,ol,table,.chip,.muted";
  function ownText(el) {
    let s = "";
    const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) s += c.nodeValue + " "; else if (c.nodeType === 1 && !c.matches(SKIP)) walk(c); } };
    if (el.matches("label.switch")) { const sp = el.querySelector(":scope > span"); if (sp) walk(sp); else walk(el); } else walk(el);
    return s.replace(/\s+/g, " ").trim().replace(/[:：]$/, "");
  }
  const CAND = "h3, label, .fl-field, .btn";
  let IDX = null, IDXKey = "";
  function buildIndex(force) {
    const key = lang() + "|" + (typeof SETTINGS_SECTIONS !== "undefined" ? SETTINGS_SECTIONS.length : 0);
    if (IDX && !force && key === IDXKey) return IDX;
    const fn = BODY.settings; if (typeof fn !== "function") return (IDX = []);
    const out = []; const seen = new Set(); const box = document.createElement("div");
    const r0 = S.route, q0 = S.search; let cats = [];
    // a section may ask for a refresh while it renders: nothing on screen changes while the index is built
    const rs0 = window.refreshSettings, rb0 = typeof renderBody === "function" ? renderBody : null; const noop = () => {};
    window.refreshSettings = noop; try { if (rb0) renderBody = noop; } catch (e) {} // eslint-disable-line no-global-assign
    try {
      S.search = ""; S.route = "settings/general"; box.innerHTML = fn({ kind: "settings" });
      cats = $all(".st-cats [data-route]", box).map(b => ({ id: String(b.dataset.route).split("/")[1], label: b.textContent.replace(/\s+/g, " ").trim() })).filter(c => c.id);
      for (const c of cats) {
        S.route = "settings/" + c.id; box.innerHTML = fn({ kind: "settings" });
        $all(".st-pane [data-sec]", box).forEach(sec => {
          const sid = sec.dataset.sec; const h3 = sec.querySelector("h3, summary"); const stitle = h3 ? h3.textContent.replace(/\s+/g, " ").trim() : "";
          $all(CAND, sec).forEach((el, i) => {
            if (el.closest(".seg") || el.matches(".st-back")) return;
            const kind = el.matches("h3") ? "section" : el.matches(".btn") ? "action" : "setting";
            const text = kind === "section" ? stitle : kind === "action" ? el.textContent.replace(/\s+/g, " ").trim() : ownText(el);
            if (!text || text.length > 90 || text.length < 2) return;
            const k = c.id + "|" + sid + "|" + norm(text); if (seen.has(k)) return; seen.add(k);
            const sub = $all(".sub", el).map(x => x.textContent).join(" ").replace(/\s+/g, " ").trim().slice(0, 200);
            out.push({ cat: c.id, catLabel: c.label, sec: sid, secTitle: stitle, text, sub, kind, i });
          });
        });
      }
    } catch (e) { console.error(e); }
    finally { S.route = r0; S.search = q0; window.refreshSettings = rs0; try { if (rb0) renderBody = rb0; } catch (e) {} } // eslint-disable-line no-global-assign
    IDX = out; IDXKey = key; return out;
  }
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
  const crumb = e => e.kind === "section" || !e.secTitle || norm(e.secTitle) === norm(e.text) ? e.catLabel : e.catLabel + " › " + e.secTitle;
  function findLive(e) {
    const sec = $1(`#viewBody [data-sec="${CSS.escape(e.sec)}"]`); if (!sec) return null;
    if (e.kind === "section") return sec;
    const want = norm(e.text); const cands = $all(CAND, sec);
    const txt = el => norm(el.matches(".btn") ? el.textContent : ownText(el));
    return cands.find(el => txt(el) === want) || (cands[e.i] && txt(cands[e.i]).startsWith(want.slice(0, 12)) ? cands[e.i] : null) || cands.find(el => txt(el).includes(want)) || sec;
  }
  function highlight(e) {
    const el = findLive(e); if (!el) return false;
    $all("#viewBody .w10u-hl").forEach(x => { x.classList.remove("w10u-hl"); x.removeAttribute("data-hl"); });
    el.classList.add("w10u-hl"); el.setAttribute("data-hl", "");
    try { el.scrollIntoView({ block: "center" }); } catch (x) {}
    const ctl = el.matches("input,select,textarea,button") ? el : el.querySelector("select, input:not([type=hidden]), textarea, button");
    if (ctl && ctl.focus) try { ctl.focus({ preventScroll: true }); } catch (x) {}
    setTimeout(() => { el.classList.remove("w10u-hl"); el.removeAttribute("data-hl"); }, 4000);
    return true;
  }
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
  function ssRender() {
    const q = $1("#w10u-ss-q"), list = $1("#w10u-ss-list"); if (!q || !list) return;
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
  document.addEventListener("selectionchange", () => { const q = document.activeElement; if (q && q.id === "w10u-ss-q") try { ssCaret = q.selectionStart; } catch (x) {} });
  document.addEventListener("input", e => { if (e.target && e.target.id === "w10u-ss-q") { SSSEL = 0; ssRender(); } });
  document.addEventListener("keydown", e => {
    if (!e.target || e.target.id !== "w10u-ss-q" || e.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); SSSEL = Math.max(0, Math.min(SSRES.length - 1, SSSEL + (e.key === "ArrowDown" ? 1 : -1))); ssRender(); const on = $1("#w10u-ss-list .on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Enter") { e.preventDefault(); if (SSRES[SSSEL]) jumpTo(SSRES[SSSEL]); }
    else if (e.key === "Escape" && e.target.value) { e.preventDefault(); e.stopPropagation(); e.target.value = ""; ssRender(); }
  }, true);
  if (typeof AFTER !== "undefined") AFTER.push(m => {
    if (!m || m.kind !== "settings") return;
    const vb = $1("#viewBody"); const page = vb && vb.querySelector(".st-page"); if (!page || vb.querySelector("#w10u-ss-q")) return;
    const ph = IT("ssPh", "Search settings");
    page.insertAdjacentHTML("beforebegin", `<div class="w10u-ss" role="search"><span class="w10u-ss-ic" aria-hidden="true">${typeof ic === "function" ? ic("search") : ""}</span><input id="w10u-ss-q" class="ctl" type="search" placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" role="combobox" aria-controls="w10u-ss-list" aria-expanded="false" aria-autocomplete="list"><div id="w10u-ss-list" class="w10u-ss-list" role="listbox" aria-label="${esc(ph)}" hidden></div></div>`);
    const q = $1("#w10u-ss-q"); if (S.ui.w10uSq) { q.value = S.ui.w10uSq; ssRender(); }
    if (ssFocus && (!document.activeElement || document.activeElement === document.body)) { try { q.focus({ preventScroll: true }); const at = ssCaret == null ? q.value.length : Math.min(ssCaret, q.value.length); q.setSelectionRange(at, at); } catch (x) {} }
    setTimeout(() => buildIndex(), 0); // ready before the first keystroke
  });
  // Ctrl/Cmd+K: matching settings are listed in the palette's Navigate group ("Setting · Appearance › …").
  let palMemo = { q: null, ids: null };
  const palQ = () => { const el = document.getElementById("pl-pal-q"); return el ? el.value : ""; };
  const palHits = () => { const q = palQ(); if (palMemo.q !== q) palMemo = { q, ids: new Set(searchSettings(q, 6)) }; return palMemo.ids; };
  function palSync() {
    const keep = (window.PAL_EXTRA || []).filter(x => !x.w10u);
    const items = buildIndex().map(e => ({ w10u: true, group: "Navigate", label: () => { if (!palQ().trim() || !palHits().has(e)) throw new Error("hidden"); return e.text; }, hint: () => IT("palHint", "Setting · {where}", { where: crumb(e) }), run: () => setTimeout(() => jumpTo(e), 0) }));
    window.PAL_EXTRA = keep.concat(items);
  }
  const wrapPalette = () => {
    if (typeof window.openPalette !== "function" || window.openPalette.w10u) return;
    const o = window.openPalette; const f = function () { try { palSync(); } catch (e) { console.error(e); } return o.apply(this, arguments); }; f.w10u = true; window.openPalette = f;
    try { if (typeof openPalette !== "undefined") openPalette = f; } catch (e) {} // eslint-disable-line no-global-assign
  };
  wrapPalette(); document.addEventListener("DOMContentLoaded", wrapPalette, { once: true }); setTimeout(wrapPalette, 0);

  /* ======================================================================
     2. TIME FORMAT 12 / 24 HOURS (Mindwtr A27)
     ====================================================================== */
  // js/i18n-extra.js already routes Date#toLocale*String through the chosen language. On top of that, when a time format is
  // chosen, any call that shows a time gets hourCycle h12 / h23 (unless the caller fixed one itself).
  const hourCycle = () => { const f = S.settings && S.settings.timeFormat; return f === "24" ? "h23" : f === "12" ? "h12" : null; };
  const COMP = ["weekday", "era", "year", "month", "day", "dayPeriod", "hour", "minute", "second", "fractionalSecondDigits", "dateStyle", "timeStyle"];
  function showsTime(fn, opt) {
    if (opt && (opt.hour12 !== undefined || opt.hourCycle)) return false;
    if (fn === "toLocaleTimeString") return true;
    if (opt && (opt.hour || opt.timeStyle)) return true;
    return fn === "toLocaleString" && (!opt || !COMP.some(k => k in opt));
  }
  (function patchDates() {
    const DP = Date.prototype;
    ["toLocaleTimeString", "toLocaleString", "toLocaleDateString"].forEach(fn => {
      const orig = DP[fn]; if (orig.__w10u) return;
      const w = function (loc, opt) { const hc = hourCycle(); if (hc && showsTime(fn, opt)) opt = Object.assign({}, opt || {}, { hourCycle: hc }); return orig.call(this, loc, opt); };
      w.__w10u = true; w.__ix = orig.__ix; DP[fn] = w;
    });
  })();
  W.hourCycle = hourCycle;

  /* ======================================================================
     3. SHOW TASK AGE (Mindwtr A26)
     ====================================================================== */
  function ageText(ms, now) {
    const d = Math.floor(((now || Date.now()) - ms) / 864e5); if (!(d >= 1)) return "";
    if (d < 14) return IT("ageDays", "{count, plural, one {# day old} other {# days old}}", { count: d });
    if (d < 60) return IT("ageWeeks", "{count, plural, one {# week old} other {# weeks old}}", { count: Math.floor(d / 7) });
    if (d < 730) return IT("ageMonths", "{count, plural, one {# month old} other {# months old}}", { count: Math.floor(d / 30.44) });
    return IT("ageYears", "{count, plural, one {# year old} other {# years old}}", { count: Math.floor(d / 365.25) });
  }
  W.ageText = ageText;
  if (typeof ROW_META !== "undefined") ROW_META.push(t => {
    if (!S.settings.showTaskAge || !t || !t.createdAt || t.deletedAt || (typeof isDoneStatus === "function" ? isDoneStatus(t) : /^(done|archived)$/.test(t.status))) return "";
    const a = ageText(t.createdAt); if (!a) return "";
    let when = ""; try { when = new Date(t.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); } catch (e) {}
    return `<span class="chip w10u-age" title="${esc(IT("ageTitle", "Added {date}", { date: when }))}">${esc(a)}</span>`;
  });

  /* Settings → Appearance: time format and task age */
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w10u-display", title: () => IT("dispTitle", "Time format and task rows"), html: () => {
      const tf = S.settings.timeFormat || ""; const sample = h => { try { const d = new Date(2026, 0, 5, 14, 30); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hourCycle: h }); } catch (e) { return ""; } };
      return `<div class="fl-grid"><label>${esc(IT("tf", "Time format"))}<select class="ctl" data-act-change="fl-change" data-do="set" data-k="timeFormat" data-type="strnull">
          <option value="" ${tf ? "" : "selected"}>${esc(IT("tfAuto", "Follow the language"))}</option><option value="12" ${tf === "12" ? "selected" : ""}>${esc(IT("tf12", "12-hour ({ex})", { ex: sample("h12") }))}</option><option value="24" ${tf === "24" ? "selected" : ""}>${esc(IT("tf24", "24-hour ({ex})", { ex: sample("h23") }))}</option></select></label></div>
        <p class="muted" style="margin:0;font-size:12px">${esc(IT("tfSub", "Used for every time Trellis shows: task dates, the calendar, reminders and history. Time fields you type in follow your device."))}</p>
        <label class="switch"><input type="checkbox" data-act-change="fl-change" data-do="set" data-k="showTaskAge" data-type="bool" ${S.settings.showTaskAge ? "checked" : ""}><span>${esc(IT("age", "Show task age"))}<div class="sub">${esc(IT("ageSub", "Open tasks show how long ago they were added, such as “12 days old”."))}</div></span></label>`;
    } });
    cat("w10u-display", "appearance");
  }

  /* ======================================================================
     4. SAVE-FAILURE BANNER WITH TRY AGAIN (Mindwtr A31)
     ====================================================================== */
  // core.js reports a failed write with toast(toast.saveFailed | toast.saveQuota). Those two messages now raise a banner
  // that stays until a save works: "Try again" writes every task, project, page and the settings again; the next edit
  // does the same in the background. The banner closes itself once a full write goes through.
  const SV = { failing: false, quota: false, errAt: 0, busy: false, still: false, auto: null };
  const txk = k => (typeof tx === "function" ? tx(k) : k);
  function bannerHTML() {
    const head = SV.still ? IT("sbStill", "Still couldn't save your latest changes.") : IT("sbHead", "Your latest changes could not be saved.");
    const body = SV.quota ? IT("sbQuota", "Storage is full. Empty the trash or delete old tasks, then try again.") : IT("sbBody", "They are kept in this window for now. Check your storage or connection, then try again.");
    return `<div class="w10u-sb-t"><b>${esc(head)}</b> <span>${esc(body)}</span></div><div class="w10u-sb-b"><button type="button" class="btn sm primary" data-act="w10u-save-retry" ${SV.busy ? "disabled" : ""}>${esc(SV.busy ? IT("sbBusy", "Saving…") : IT("sbRetry", "Try again"))}</button><button type="button" class="icon-btn" data-act="w10u-save-hide" aria-label="${esc(IT("sbHide", "Hide this message"))}" title="${esc(IT("sbHide", "Hide this message"))}">${typeof ic === "function" ? ic("x") : "×"}</button></div>`;
  }
  function showBanner() {
    let el = document.getElementById("w10u-savebar");
    if (!el) { el = document.createElement("div"); el.id = "w10u-savebar"; el.className = "w10u-savebar"; el.setAttribute("role", "alert"); document.body.appendChild(el); }
    el.innerHTML = bannerHTML(); el.hidden = false;
  }
  function hideBanner() { const el = document.getElementById("w10u-savebar"); if (el) el.remove(); }
  function saveFailed(quota) {
    SV.errAt = Date.now(); SV.quota = !!quota;
    if (SV.busy) return; // the retry in progress reports the outcome
    SV.failing = true; showBanner();
  }
  W.saveState = SV;
  if (typeof toast === "function" && !toast.w10u) {
    toast = (orig => { const f = function (msg) { // eslint-disable-line no-global-assign
      if (typeof msg === "string" && (msg === txk("toast.saveFailed") || msg === txk("toast.saveQuota"))) { saveFailed(msg === txk("toast.saveQuota")); return; }
      return orig.apply(this, arguments);
    }; f.w10u = true; return f; })(toast);
  }
  const curStore = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.current) || null;
  function retrySave(silent) {
    if (SV.busy) return Promise.resolve(false);
    SV.busy = true; const t0 = Date.now(); SV.errAt = 0; if (!silent) showBanner();
    try {
      Object.values(S.tasks || {}).forEach(t => persistTask(t));
      Object.values(S.projects || {}).forEach(p => persistProject(p));
      if (typeof persistPage === "function") Object.values(S.pages || {}).forEach(g => persistPage(g));
      persistSettings();
    } catch (e) { SV.errAt = Date.now(); }
    const st = curStore();
    return Promise.resolve().then(() => (st && st.flush ? st.flush() : null)).catch(() => { SV.errAt = Date.now(); })
      .then(() => new Promise(r => setTimeout(r, 350)))
      .then(() => {
        SV.busy = false;
        if (SV.errAt >= t0) { SV.failing = true; SV.still = !silent || SV.still; showBanner(); return false; }
        const was = SV.failing; SV.failing = false; SV.still = false; hideBanner();
        if (was && typeof toast === "function") toast(IT("sbSaved", "Your changes are saved."));
        return true;
      });
  }
  W.retrySave = retrySave;
  ACT["w10u-save-retry"] = () => { retrySave(false); };
  ACT["w10u-save-hide"] = () => hideBanner();
  // the next edit while saves are failing retries everything in the background
  const autoRetry = () => { if (!SV.failing || SV.busy) return; clearTimeout(SV.auto); SV.auto = setTimeout(() => retrySave(true), 1200); };
  ["persistTask", "persistProject", "persistSettings"].forEach(name => {
    try {
      const o = window[name]; if (typeof o !== "function" || o.w10u) return;
      const f = function () { const r = o.apply(this, arguments); if (!SV.busy) autoRetry(); return r; }; f.w10u = true;
      if (name === "persistTask") persistTask = f; else if (name === "persistProject") persistProject = f; else persistSettings = f; // eslint-disable-line no-global-assign
    } catch (e) { /* not reassignable in this build */ }
  });

  /* ======================================================================
     5. SELECT MODE: CHANGING LISTS CLEARS THE SELECTION (Mindwtr A15 note)
     ====================================================================== */
  let lastRoute = S.route;
  const dropSel = () => { if (S.sel && S.sel.size) { S.sel.clear(); if (typeof renderBulkBar === "function") try { renderBulkBar(); } catch (e) {} } };
  if (typeof go === "function" && !go.w10u) {
    go = (orig => { const f = function (route) { if (route !== S.route) { dropSel(); S.ui.w9uSel = false; } const r = orig.apply(this, arguments); lastRoute = S.route; return r; }; f.w10u = true; return f; })(go); // eslint-disable-line no-global-assign
  }
  if (typeof AFTER !== "undefined") AFTER.push(() => { if (S.route !== lastRoute) { lastRoute = S.route; dropSel(); } }); // hash changes, back button

  /* ======================================================================
     6. EXPORT SELECTED AS CSV SAVES A FILE (Mindwtr A30)
     ====================================================================== */
  const oExport = ACT["bulk-export"];
  ACT["bulk-export"] = function () {
    const downloadsCap = typeof CAP !== "undefined" && CAP.downloads;
    const embedded = !!(window.claude && window.claude.use);
    if (downloadsCap || embedded || typeof Importers === "undefined") return oExport && oExport.apply(this, arguments); // claude.ai: its own save / copy path
    const ids = [...S.sel]; const tasks = ids.map(id => S.tasks[id]).filter(Boolean); if (!tasks.length) return;
    const csv = Importers.toMindwtrCSV({ tasks, projects: Object.values(S.projects), areas: S.settings.areas || [] });
    const name = `trellis-${today()}.csv`;
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("csvSaved", "{count, plural, one {Saved # task to {name}} other {Saved # tasks to {name}}}", { count: tasks.length, name }));
    } catch (e) { return oExport && oExport.apply(this, arguments); }
  };

  /* ======================================================================
     7. LUNAR DATES IN THE UI LANGUAGE (TickTick #116, gap 9)
     ====================================================================== */
  // Outside a Chinese UI the calendar shows the lunar day as a number ("25"; the 1st as "Month 12"), and the tooltip spells
  // it out with the Chinese date in brackets. Festival and solar-term names were already translated (js/wave7-data.js).
  const zhUI = () => /^zh/.test(lang());
  const num = n => { try { return Number(n).toLocaleString(); } catch (e) { return String(n); } };
  function wrapLunar() {
    const o = window.w7dLunarOf; if (typeof o !== "function" || o.w10u) return false;
    const f = function (d) {
      const r = o.apply(this, arguments); if (!r || zhUI() || typeof W7Lunar === "undefined") return r;
      const c = W7Lunar.calendarInfo(d); if (!c) return r;
      const l = c.lunar; const m = num(l.month), dd = num(l.day);
      const base = l.day === 1 ? (l.leap ? IT("lunarLeapMonth", "Leap month {month}", { month: m }) : IT("lunarMonth", "Month {month}", { month: m })) : dd;
      const special = r.festival || r.term ? r.text : "";
      const parts = String(r.label || "").split(" · "); parts[0] = (l.leap ? IT("lunarLabelLeap", "Lunar date: day {day} of leap month {month}", { day: dd, month: m }) : IT("lunarLabelNum", "Lunar date: day {day} of month {month}", { day: dd, month: m })) + " (" + c.monthText + " " + c.dayText + ")";
      return Object.assign({}, r, { text: special || base, label: parts.join(" · ") });
    };
    f.w10u = true; window.w7dLunarOf = f; return true;
  }
  if (!wrapLunar()) document.addEventListener("DOMContentLoaded", wrapLunar, { once: true });

  /* ======================================================================
     8. PASTE SEVERAL LINES INTO AN INLINE NEW-TASK FIELD (TickTick gap 8, Things gap 9)
     ====================================================================== */
  // form name → field name. Each line is submitted through the form's own handler, so it lands in the same section,
  // column, project or under the same parent as a typed task; an indented line becomes a subtask of the line above.
  const INLINE = { "pj-sec-add": "t", "pj-add-card": "t", "pj-add-row": "t", "pj-add-gantt": "t", "afd-kb-add": "t", "ox-isec-add-task": "t", "kp-subtask": "title" };
  const PASTE_MARK = /^(\s*)(?:[-*+•▪◦]\s+)?(?:\[[ xX]?\]\s+)?(?:\d{1,3}[.)]\s+)?/;
  const pasteLines = text => (window.W9U && W9U.pasteLines ? W9U.pasteLines(text) : String(text || "").replace(/\r\n?/g, "\n").split("\n").filter(l => l.trim()).map(l => { const m = PASTE_MARK.exec(l); return (m[1] || "") + l.slice(m[0].length).trim(); }).filter(l => l.trim()));
  let IP = null;
  const formSel = f => { let s = `form[data-form="${CSS.escape(f.dataset.form)}"]`; if (f.dataset.v != null) s += `[data-v="${CSS.escape(f.dataset.v)}"]`; if (f.dataset.id != null) s += `[data-id="${CSS.escape(f.dataset.id)}"]`; return s; };
  function dialogBody(lines) {
    const prev = lines.slice(0, 12).map(l => `<li style="margin-inline-start:${Math.min(4, Math.floor(/^\s*/.exec(l)[0].length / 2)) * 16}px">${esc(l.trim())}</li>`).join("") + (lines.length > 12 ? `<li class="muted">${esc(IW("pasteMore", "{count, plural, one {and # more} other {and # more}}", { count: lines.length - 12 }))}</li>` : "");
    return `<h2>${esc(IW("pasteT", "{count, plural, one {Add # task?} other {Add # tasks?}}", { count: lines.length }))}</h2><p class="sub">${esc(IT("pasteSub", "{count, plural, one {You pasted # line.} other {You pasted # lines.}} Each line can become its own task here; an indented line becomes a subtask.", { count: lines.length }))}</p><ul class="w9u-paste-list">${prev}</ul>
      <div class="row-btns"><button type="button" class="btn" data-act="w10u-paste" data-v="edit">${esc(IW("pasteEdit", "Edit in the box"))}</button><button type="button" class="btn" data-act="w10u-paste" data-v="one">${esc(IW("pasteOne", "Add as one task"))}</button><button type="button" class="btn primary" data-act="w10u-paste" data-v="many">${esc(IW("pasteMany", "{count, plural, one {Add # task} other {Add # tasks}}", { count: lines.length }))}</button></div>`;
  }
  document.addEventListener("paste", e => {
    const el = e.target; if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || !el.closest) return;
    const f = el.closest("form[data-form]"); if (!f || !(f.dataset.form in INLINE) || el.name !== INLINE[f.dataset.form]) return;
    const text = e.clipboardData && e.clipboardData.getData("text/plain"); const lines = pasteLines(text); if (lines.length < 2) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const inModal = !!el.closest("#modalWrap");
    IP = { form: f, sel: formSel(f), name: f.dataset.form, field: INLINE[f.dataset.form], raw: text, lines, before: el.value, start: el.selectionStart, end: el.selectionEnd, inModal };
    if (inModal) { // the Add-a-subtask dialog: ask inside it rather than replacing it
      const old = f.querySelector(".w10u-pinl"); if (old) old.remove();
      f.insertAdjacentHTML("beforeend", `<div class="w10u-pinl w9u-paste">${dialogBody(lines).replace(/<h2>/, "<b>").replace(/<\/h2>/, "</b>")}</div>`);
    } else openModal(`<div class="w9u-paste w10u-paste">${dialogBody(lines)}</div>`);
    setTimeout(() => { const b = $1('[data-act="w10u-paste"][data-v="many"]'); if (b) b.focus(); }, 0);
  }, true);
  ACT["w10u-paste"] = (el, e, c) => {
    const P = IP; IP = null; if (!P) return;
    if (P.inModal) { const box = el.closest(".w10u-pinl"); if (box) box.remove(); } else if (typeof closeModal === "function") closeModal();
    const live = () => { const f = document.querySelector(P.sel); return f && f.isConnected ? f : P.form; };
    const submit = text => { const f = live(); const inp = f[P.field] || f.querySelector(`[name="${P.field}"]`); if (!inp) return; inp.value = text; const h = ACT["form:" + P.name]; if (typeof h === "function") h(f, new Event("submit")); };
    if (c.v === "edit") {
      const f = live(); const inp = f[P.field] || f.querySelector(`[name="${P.field}"]`); if (!inp) return;
      const flat = P.raw.replace(/\r\n?/g, "\n").split("\n").map(x => x.trim()).filter(Boolean).join(" ");
      inp.value = P.before.slice(0, P.start ?? P.before.length) + flat + P.before.slice(P.end ?? P.before.length); try { inp.focus(); const at = (P.start ?? 0) + flat.length; inp.setSelectionRange(at, at); } catch (x) {}
      return;
    }
    if (c.v === "one") { submit(P.lines.map(l => l.trim()).join(" ")); return; }
    let parent = null; const made = [];
    P.lines.forEach(l => {
      const before = new Set(Object.keys(S.tasks)); submit(l.trim());
      const nid = Object.keys(S.tasks).find(id => !before.has(id)); if (!nid) return; made.push(nid);
      if (/^\s+/.test(l) && parent && P.name !== "kp-subtask" && typeof relateTasks === "function") relateTasks(parent, nid, "subtask"); else parent = nid;
    });
    if (P.before) { const f = live(); const inp = f[P.field]; if (inp && !inp.value) inp.value = P.before; }
    W.lastPaste = made;
  };

  /* ======================================================================
     STYLES (9. project cover above the title: the banner stays inside #viewBody — its place in the page markup — and is
     drawn in the space reserved above the project header.)
     ====================================================================== */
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
  /* 3. Task age */
  .chip.w10u-age{color:var(--muted)}
  /* 4. Save-failure banner */
  .w10u-savebar{position:fixed;z-index:900;top:12px;left:50%;transform:translateX(-50%);width:min(640px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border:1px solid var(--warn);border-inline-start-width:4px;border-radius:10px;background:var(--surface);color:var(--fg);box-shadow:var(--shadow);font-size:14px}
  .w10u-sb-t{flex:1;min-width:200px;overflow-wrap:anywhere}.w10u-sb-b{display:flex;gap:6px;align-items:center;margin-inline-start:auto}
  /* 8. Paste in the Add-a-subtask dialog */
  .w10u-pinl{margin-top:8px;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2)}
  .w10u-pinl .sub{margin:4px 0 6px}
  /* 9. Project cover above the title (AppFlowy row 40) */
  .view:has(> #viewBody > .w9u-pcover){position:relative;padding-top:calc(22px + 150px + 14px)}
  .view:has(> #viewBody > .w9u-pcover) > #viewBody > .w9u-pcover{position:absolute;top:22px;left:max(16px, env(safe-area-inset-left,0px));right:max(16px, env(safe-area-inset-right,0px));margin:0}
  @media (max-width:700px){.view:has(> #viewBody > .w9u-pcover){padding-top:calc(12px + 150px + 12px)}.view:has(> #viewBody > .w9u-pcover) > #viewBody > .w9u-pcover{top:12px}}
  @media (max-width:520px){.view:has(> #viewBody > .w9u-pcover){padding-top:calc(12px + 100px + 12px)}}
  `);

  return W;
})();
if (typeof module !== "undefined") module.exports = Wave10UI;
