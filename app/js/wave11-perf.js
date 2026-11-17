/* Trellis wave 11: performance at scale (prefix w11p). Benchmark: test/perf-app.js (`npm run perf`, scripts/perf.js) with the
 * dataset of test/perf-data.js (10,000 tasks, 5,000 slip-box notes with ~15,000 links, 500 pages, a year of tracked time);
 * budgets in test/perf-budget.json. Behaviour tests: test/wave11-perf.smoke.js (W11P-xx).
 *
 *  1. Render passes. render() / renderBody() / renderSide() run as one "pass": all() (core.js ALL_MEMO) scans S.tasks once
 *     per pass instead of dozens of times, and the sidebar counts are computed once per pass.
 *  2. Long lists, boards and tables render in windows. A view shows its first rows in full and the rest as light rows
 *     (title, same data-id / data-act, so selection, Select all, keyboard moves, opening and screen readers still see every
 *     task); a light row becomes the full row when it comes near the screen (IntersectionObserver) or the keyboard moves to it.
 *     Rows, cards and list items also get CSS content-visibility so the browser skips layout of rows off screen.
 *  3. The interface language loads on demand (js/i18n-extra.js, scripts/i18n-embed.js): the plain page no longer loads the
 *     7 MB js/i18n-extra.js catalogue block at start; core.js waits for the saved language's catalogue before the first view.
 *  4. Upload at once while live: with the live channel to a Trellis Sync server connected (js/wave10-data.js), a local edit
 *     is uploaded about 1.5 s after the last change (instead of on "Sync now" or 30 s later with auto-sync). Changes that
 *     arrive from the server never trigger an upload, uploads of one device are at least 1.5 s apart, and a device answering
 *     a nudge does not upload again unless something changed locally (no sync storms between devices).
 * API window.W11P: {win, hydrate, hydrateAll, stats, pass, upload: {state, edits, runs, pending}, setLiveUpload(on)}. */
"use strict";
const W11P = (() => {
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w11p." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const wrapGlobal = (name, make) => { if (typeof window[name] !== "function") return false; const o = window[name]; try { window[name] = make(o); } catch (e) { return false; } return true; };
  const W = { stats: { passes: 0, light: 0, hydrated: 0 }, pass: 0 };
  const memo = typeof ALL_MEMO !== "undefined" ? ALL_MEMO : null;
  const drop = () => { if (memo) memo.list = null; countsMemo = null; };
  let countsMemo = null;

  /* ======================================================================
     1. RENDER PASSES: one scan of S.tasks per pass (core.js all()), sidebar counts once per pass
     ====================================================================== */
  function inPass(fn, self, args) {
    if (memo) { if (!memo.on) memo.list = null; memo.on++; }
    W.pass++;
    try { return fn.apply(self, args); }
    finally { W.pass--; if (memo) { memo.on--; if (!memo.on) memo.list = null; } if (!W.pass) countsMemo = null; }
  }
  ["render", "renderBody", "renderSide", "renderDrawer"].forEach(n => wrapGlobal(n, orig => function () { return inPass(orig, this, arguments); }));
  // anything that changes tasks drops the scan, even inside a pass
  ["saveTask", "saveTaskSoon", "persistTask", "createTask", "deleteTask", "purgeTask", "restoreTask", "applySnapshot", "migrateIfNeeded", "inAllWorkspaces", "wsAllScope"].forEach(n => wrapGlobal(n, orig => function () {
    drop(); try { return orig.apply(this, arguments); } finally { drop(); }
  }));
  wrapGlobal("counts", orig => function () {
    if (!W.pass) return orig.apply(this, arguments);
    let key = ""; try { key = S.route + "|" + JSON.stringify(S.ui.areaFilter || {}) + "|" + (typeof today === "function" ? today() : ""); } catch (e) { return orig.apply(this, arguments); }
    if (countsMemo && countsMemo.key === key) return JSON.parse(countsMemo.json);
    const r = orig.apply(this, arguments);
    try { countsMemo = { key, json: JSON.stringify(r) }; } catch (e) { countsMemo = null; }
    return r;
  });

  /* ======================================================================
     2. WINDOWED LISTS, BOARDS AND TABLES
     ====================================================================== */
  const LIMIT = { row: 150, card: 60, tr: 120 };         // full items per list / column / table before light ones
  const reg = new Map(); let regN = 0;                   // light item id → {render: () => html, kind}
  let rowBudget = Infinity;                              // rowHTML: full rows left in this renderBody
  const isPh = el => el && el.classList && el.classList.contains("w11p-ph");
  function lightHTML(kind, t, id, extra) {
    const title = esc((t && t.title) || "") || `<em>${esc(IT("untitled", "Untitled"))}</em>`;
    const tid = esc(t.id);
    if (kind === "tr") return `<tr class="w11p-ph" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"><td colspan="${extra || 1}">${title}</td></tr>`;
    if (kind === "card") return `<div class="kb-card w11p-ph" data-act="open" data-id="${tid}" data-kb-card="${tid}" data-w11p="${id}" aria-busy="true">${title}</div>`;
    return `<div class="row w11p-ph${S.sel && S.sel.has(t.id) ? " picked" : ""}${S.openId === t.id ? " sel" : ""}" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"${extra ? ` data-depth="${extra}" style="--depth:${extra}"` : ""}><span class="w11p-ph-c" aria-hidden="true"></span><div class="row-main"><div class="row-title">${title}</div></div></div>`;
  }
  function light(kind, t, render, extra) { const id = "w" + (++regN).toString(36); reg.set(id, { render, kind }); W.stats.light++; return lightHTML(kind, t, id, extra); }
  /** items.map(render).join(""), but past `limit` items the rest are light items that become full near the screen. */
  function win(items, render, o = {}) {
    const kind = o.kind || "row", lim = o.limit || LIMIT[kind] || 150;
    if (!Array.isArray(items) || items.length <= lim * 1.5) return items.map(render).join("");
    let h = ""; for (let i = 0; i < items.length; i++) { const t = items[i]; h += i < lim ? render(t, i) : light(kind, t, () => render(t, i), o.cols); }
    return h;
  }
  W.win = win;
  wrapGlobal("rowHTML", orig => function (t, o) {
    if (rowBudget === Infinity || !t || !t.id) return orig.apply(this, arguments);
    if (rowBudget > 0 || S.openId === t.id) { rowBudget--; return orig.apply(this, arguments); }
    const self = this, args = arguments;
    return light("row", t, () => orig.apply(self, args), o && o.depth);
  });
  const fragFor = (kind, html) => {
    const tpl = document.createElement("template");
    tpl.innerHTML = kind === "tr" ? `<table><tbody>${html}</tbody></table>` : html;
    const root = kind === "tr" ? tpl.content.querySelector("tbody") : tpl.content;
    return root.firstElementChild;
  };
  /** Turn a light item into the full one (keeps keyboard highlight, selection and focus). */
  function hydrate(el) {
    if (!isPh(el) || !el.isConnected) return null;
    const r = reg.get(el.dataset.w11p); if (!r) return null;
    let html = ""; try { html = r.render(); } catch (e) { console.error(e); return null; }
    const nu = fragFor(r.kind, html); if (!nu) return null;
    ["kb", "sel", "picked", "w11p-kbhl"].forEach(c => { if (el.classList.contains(c)) nu.classList.add(c); });
    const focused = document.activeElement === el;
    if (io) io.unobserve(el);
    el.replaceWith(nu); reg.delete(el.dataset.w11p); W.stats.hydrated++;
    if (focused && nu.focus) nu.focus({ preventScroll: true });
    return nu;
  }
  W.hydrate = hydrate;
  W.hydrateAll = (root = document) => { let n = 0; root.querySelectorAll(".w11p-ph").forEach(el => { if (hydrate(el)) n++; }); return n; };
  let io = null;
  function observe() {
    const phs = document.querySelectorAll("#viewBody .w11p-ph"); if (!phs.length) return;
    if (!io && typeof IntersectionObserver === "function") io = new IntersectionObserver(es => { es.forEach(e => { if (e.isIntersecting) hydrate(e.target); }); }, { rootMargin: "900px 0px 900px 0px" });
    if (io) phs.forEach(el => io.observe(el)); else phs.forEach(hydrate);
  }
  W.observe = observe;
  wrapGlobal("renderBody", orig => function () {
    if (io) io.disconnect();
    reg.clear(); rowBudget = LIMIT.row;
    try { return orig.apply(this, arguments); }
    finally {
      rowBudget = Infinity;
      try {
        const sc = document.getElementById("scroll");
        // scrolled down (a re-render while reading further down the list): fill the rows on screen before this frame paints
        if (sc && sc.scrollTop > 400) { const vh = window.innerHeight; document.querySelectorAll("#viewBody .w11p-ph").forEach(el => { const b = el.getBoundingClientRect(); if (b.bottom > -300 && b.top < vh + 300) hydrate(el); }); }
        observe();
      } catch (e) { console.error(e); }
    }
  });
  // keyboard moves and opening: a light row the keyboard lands on becomes full first
  ["kbMove"].forEach(n => wrapGlobal(n, orig => function () {
    const r = orig.apply(this, arguments);
    try { const el = document.querySelector("#viewBody .w11p-ph.kb"); if (el) { const nu = hydrate(el); if (nu && nu.scrollIntoView) nu.scrollIntoView({ block: "nearest" }); } } catch (e) { /* */ }
    return r;
  }));
  addEventListener("focusin", e => { const el = e.target && e.target.closest && e.target.closest(".w11p-ph"); if (el) hydrate(el); }, true);

  /* ======================================================================
     4. UPLOAD AT ONCE WHILE THE LIVE CHANNEL IS CONNECTED (TickTick #123)
     ====================================================================== */
  const U = W.upload = { state: "idle", edits: 0, runs: 0, skipped: 0, pending: false, delay: 1500, minGap: 1500, last: 0, lastWhy: "" };
  const meta = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : null);
  const provider = () => { try { return ((meta() && meta().get("sync", {})) || {}).provider || ""; } catch (e) { return ""; } };
  const liveOn = () => { try { const m = meta(); const v = m && m.get("w11pLiveUpload", null); return v !== false; } catch (e) { return true; } };
  W.setLiveUpload = on => { const m = meta(); if (m) m.set("w11pLiveUpload", on ? null : false); };
  const live = () => !!(typeof W10D !== "undefined" && W10D && W10D.W && W10D.W.push && W10D.W.push.state === "live");
  let applying = 0, timer = null;
  // records written by a sync (applySnapshot) or loaded from storage are not local edits
  wrapGlobal("applySnapshot", orig => function () { applying++; try { return orig.apply(this, arguments); } finally { applying--; } });
  function edited(why) {
    if (applying || !S.ready || window.W5B_SANDBOX) return;
    if (!liveOn() || !provider() || !live()) return;
    U.edits++; U.pending = true; U.lastWhy = why;
    clearTimeout(timer); timer = setTimeout(flushUpload, U.delay);
  }
  function flushUpload() {
    timer = null; if (!U.pending) return;
    if (!live() || !provider() || typeof syncNow !== "function") { U.pending = false; return; }
    const gap = Date.now() - U.last; if (gap < U.minGap) { timer = setTimeout(flushUpload, U.minGap - gap); return; }
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) { U.skipped++; return; } // paused until the passphrase is entered
    U.pending = false; U.last = Date.now(); U.runs++; U.state = "uploading";
    Promise.resolve().then(() => syncNow(provider())).then(() => { U.state = "idle"; if (typeof scheduleRender === "function") scheduleRender(); }, e => { U.state = "error"; U.lastError = String((e && (e.message || e.code)) || e); })
      .then(() => { if (U.pending && !timer) timer = setTimeout(flushUpload, U.delay); }); // edits made during the upload: one more
  }
  W.flushUpload = flushUpload;
  ["persistTask", "persistProject", "persistPage", "persistSettings"].forEach(n => wrapGlobal(n, orig => function () { const r = orig.apply(this, arguments); try { edited(n); } catch (e) { /* */ } return r; }));
  // the sync run itself writes settings / meta through persistSettings: not an edit
  wrapGlobal("syncNow", orig => function () { applying++; let r; try { r = orig.apply(this, arguments); } finally { applying--; } return r; });

  /* ---------- styles ---------- */
  const st = document.createElement("style");
  st.textContent = `
  #viewBody .list > .row:not(.kb):not(.sel){content-visibility:auto;contain-intrinsic-size:auto 58px}
  #viewBody .kb-body > .kb-card{content-visibility:auto;contain-intrinsic-size:auto 64px}
  .row.w11p-ph{min-height:58px;align-items:center}
  .row.w11p-ph .w11p-ph-c{width:20px;height:20px;border-radius:50%;border:2px solid var(--line);flex:none}
  .kb-card.w11p-ph{min-height:64px;color:var(--muted)}
  tr.w11p-ph td{height:37px;color:var(--muted)}`;
  (document.head || document.documentElement).appendChild(st);

  return W;
})();
if (typeof module !== "undefined") module.exports = W11P;
