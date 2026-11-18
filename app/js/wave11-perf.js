/* Trellis wave 11: performance at scale (prefix w11p). Benchmark: test/perf-app.js (`npm run perf`, scripts/perf.js) with the
 * dataset of test/perf-data.js (10,000 tasks, 5,000 slip-box notes with ~15,000 links, 500 pages, a year of tracked time);
 * budgets in test/perf-budget.json. Behaviour tests: test/perf-w11p.smoke.js (W11P-xx).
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
  // no strings of its own: light rows reuse an existing translation ("sub.untitled")
  const IT = (k, fb, v) => (typeof LX === "function" ? LX(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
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
  ["saveTask", "saveTaskSoon", "persistTask", "createTask", "deleteTask", "trashTask", "purgeTask", "restoreTask", "applySnapshot", "migrateIfNeeded", "inAllWorkspaces", "wsAllScope"].forEach(n => wrapGlobal(n, orig => function () {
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

  // Engine.laterMap(S.projects, all()) runs several times per pass (counts, held-out filters, Anytime…): once per pass is enough
  if (typeof Engine !== "undefined" && typeof Engine.laterMap === "function" && !Object.isFrozen(Engine)) {
    const lm0 = Engine.laterMap; let lmMemo = null;
    try {
      Engine.laterMap = function (projects, tasks) {
        if (!W.pass || !memo || !memo.list || projects !== S.projects || !Array.isArray(tasks) || arguments.length > 2) return lm0.apply(this, arguments);
        const L = memo.list; const n = L.length;
        if (tasks.length !== n || (n && (tasks[0] !== L[0] || tasks[n - 1] !== L[n - 1]))) return lm0.apply(this, arguments);
        if (lmMemo && lmMemo.list === L) return lmMemo.r;
        const r = lm0.apply(this, arguments); lmMemo = { list: L, r }; return r;
      };
    } catch (e) { /* read-only */ }
  }

  /* ======================================================================
     2. WINDOWED LISTS, BOARDS AND TABLES
     ====================================================================== */
  const LIMIT = { row: 150, card: 60, tr: 120, nav: 120 }; // full items per list / column / table / sidebar level before light ones
  const reg = new Map(); let regN = 0;                   // light item id → {render: () => html, kind}
  let rowBudget = Infinity;                              // rowHTML: full rows left in this renderBody
  const isPh = el => el && el.classList && el.classList.contains("w11p-ph");
  function lightHTML(kind, t, id, extra) {
    const title = esc((t && (t.title || t.name)) || "") || `<em>${esc(IT("sub.untitled", "Untitled"))}</em>`;
    const tid = esc(t.id);
    if (kind === "tr") return `<tr class="w11p-ph" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"><td colspan="${extra || 1}">${title}</td></tr>`;
    if (kind === "card") return `<div class="kb-card w11p-ph" data-act="open" data-id="${tid}" data-kb-card="${tid}" data-w11p="${id}" aria-busy="true">${title}</div>`;
    if (kind === "nav") return `<div class="afp-pnav w11p-ph" style="--depth:${extra || 0}" data-w11p="${id}"><span class="twisty"></span><button class="nav" data-act="nav" data-route="page-${tid}"><span class="t">${title}</span></button></div>`;
    return `<div class="row w11p-ph${S.sel && S.sel.has(t.id) ? " picked" : ""}${S.openId === t.id ? " sel" : ""}" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"${extra ? ` data-depth="${extra}" style="--depth:${extra}"` : ""}><span class="w11p-ph-c" aria-hidden="true"></span><div class="row-main"><div class="row-title">${title}</div></div></div>`;
  }
  function light(kind, t, render, extra) { const id = "w" + (++regN).toString(36); reg.set(id, { render, kind }); W.stats.light++; return lightHTML(kind, t, id, extra); }
  /** items.map(render).join(""), but past `limit` items the rest are light items that become full near the screen.
   *  o: {kind: "row"|"card"|"tr"|"nav", limit, cols (tr), depth (nav), keep: item => true to always render in full}. */
  function win(items, render, o = {}) {
    const kind = o.kind || "row", lim = o.limit || LIMIT[kind] || 150;
    if (!Array.isArray(items) || items.length <= lim * 1.5) return items.map(render).join("");
    let h = "";
    for (let i = 0; i < items.length; i++) { const t = items[i]; h += i < lim || (o.keep && o.keep(t)) ? render(t, i) : light(kind, t, () => render(t, i), kind === "tr" ? o.cols : o.depth); }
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
    return root;
  };
  /** Turn a light item into the full one (keeps keyboard highlight, selection and focus). */
  function hydrate(el) {
    if (!isPh(el) || !el.isConnected) return null;
    const r = reg.get(el.dataset.w11p); if (!r) return null;
    let html = ""; try { html = r.render(); } catch (e) { console.error(e); return null; }
    const root = fragFor(r.kind, html); const nu = root && root.firstElementChild; if (!nu) return null;
    ["kb", "sel", "picked"].forEach(c => { if (el.classList.contains(c)) nu.classList.add(c); });
    const focused = document.activeElement === el;
    if (io) io.unobserve(el);
    el.replaceWith(...root.childNodes); reg.delete(el.dataset.w11p); W.stats.hydrated++; // a sidebar item may bring its open sub-tree
    if (focused && nu.focus) nu.focus({ preventScroll: true });
    return nu;
  }
  W.hydrate = hydrate;
  W.hydrateAll = (root = document) => { let n = 0; root.querySelectorAll(".w11p-ph").forEach(el => { if (hydrate(el)) n++; }); return n; };
  /* One observed light item in 8; when it nears the screen it and its neighbours become full (thousands of observed
     targets would make every scroll frame pay for their intersection checks). */
  let io = null; const near = new WeakMap(); const STEP = 8;
  function observe() {
    const phs = [...document.querySelectorAll("#viewBody .w11p-ph, #side .w11p-ph")]; if (!phs.length) return;
    if (typeof IntersectionObserver !== "function") { phs.forEach(hydrate); return; }
    if (!io) io = new IntersectionObserver(es => { es.forEach(e => { if (!e.isIntersecting) return; const n = near.get(e.target); if (!n) { hydrate(e.target); return; } const [arr, i] = n; for (let k = Math.max(0, i - STEP); k < Math.min(arr.length, i + 2 * STEP); k++) hydrate(arr[k]); }); }, { rootMargin: "900px 0px 900px 0px" });
    for (let i = 0; i < phs.length; i += STEP) { near.set(phs[i], [phs, i]); io.observe(phs[i]); }
    io.observe(phs[phs.length - 1]); near.set(phs[phs.length - 1], [phs, phs.length - 1]);
  }
  W.observe = observe;
  const dropReg = side => { reg.forEach((v, k) => { if ((v.kind === "nav") === side) reg.delete(k); }); };
  let lastRoute = null;
  wrapGlobal("renderBody", orig => function () {
    if (io) io.disconnect();
    dropReg(false); rowBudget = LIMIT.row;
    const sameRoute = lastRoute === S.route + "|" + S.search; lastRoute = S.route + "|" + S.search;
    try { return orig.apply(this, arguments); }
    finally {
      rowBudget = Infinity;
      try {
        const sc = document.getElementById("scroll");
        // a re-render while reading further down the same list: fill the rows on screen before this frame paints
        // (wave 12, js/wave12-ui.js item 6: binary search over the light rows, which sit in document order, and read every box before
        // hydrating any, so a tick deep in a 2,000-task list measures ~10 rows once instead of re-laying out the page per row)
        if (sameRoute && sc && sc.scrollTop > 400) {
          const vh = window.innerHeight; const phs = document.querySelectorAll("#viewBody .w11p-ph"); let lo = 0, hi = phs.length;
          while (lo < hi) { const mid = (lo + hi) >> 1; if (phs[mid].getBoundingClientRect().bottom > -300) hi = mid; else lo = mid + 1; }
          const vis = []; for (let i = lo; i < phs.length; i++) { const b = phs[i].getBoundingClientRect(); if (b.top >= vh + 300) break; if (b.bottom > -300) vis.push(phs[i]); }
          vis.forEach(hydrate);
        }
        observe();
      } catch (e) { console.error(e); }
    }
  });
  wrapGlobal("renderSide", orig => function () {
    dropReg(true);
    try { return orig.apply(this, arguments); } finally { try { if (io) io.disconnect(); observe(); } catch (e) { /* */ } }
  });
  // keyboard moves and opening: a light row the keyboard lands on becomes full first
  ["kbMove"].forEach(n => wrapGlobal(n, orig => function () {
    const r = orig.apply(this, arguments);
    try { const el = document.querySelector("#viewBody .w11p-ph.kb"); if (el) { const nu = hydrate(el); if (nu && nu.scrollIntoView) nu.scrollIntoView({ block: "nearest" }); } } catch (e) { /* */ }
    return r;
  }));
  addEventListener("focusin", e => { const el = e.target && e.target.closest && e.target.closest(".w11p-ph"); if (el) hydrate(el); }, true);

  /* Slip-box index (js/zettel.js): ZK.index() checks freshness by scanning every note; callers that ask once per document
     (search over 5,000 notes) made that O(n²). Within one task the index is reused; page writes drop it. */
  if (window.ZK && typeof ZK.index === "function") {
    const i0 = ZK.index; let hot = null;
    const cool = () => { hot = null; if (typeof ZK.ixCool === "function") ZK.ixCool(); };
    ZK.index = function () { if (hot) return hot; const ix = i0.apply(this, arguments); hot = ix; Promise.resolve().then(cool); return ix; };
    if (window.AFP) ["create", "update", "trash", "restore", "purge", "move", "duplicate"].forEach(n => { const f = AFP[n]; if (typeof f === "function") AFP[n] = function () { cool(); try { return f.apply(this, arguments); } finally { cool(); } }; });
    ["createNote", "setZk", "setType", "linkMention", "addToBox", "newRelated"].forEach(n => { const f = ZK[n]; if (typeof f === "function") ZK[n] = function () { cool(); try { return f.apply(this, arguments); } finally { cool(); } }; });
  }

  /* Graph layout off the main thread (js/zettel.js computeGraph for graphs over 600 notes): the pure layout function runs in a
     worker made from its own source. Where workers are refused (CSP, file:// pages) it runs on the main thread a moment later. */
  let layoutWorker = null, layoutSeq = 0; const layoutWait = new Map();
  function workerFor(fn) {
    if (layoutWorker !== null) return layoutWorker;
    try {
      const src = `const layout = ${fn.toString()};\nonmessage = e => { const t0 = Date.now(); const r = layout(e.data.n, e.data.edges, e.data.o); postMessage({ id: e.data.id, x: r.x, y: r.y, ms: Date.now() - t0 }, [r.x.buffer, r.y.buffer]); };`;
      const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
      layoutWorker = new Worker(url);
      layoutWorker.onmessage = e => { const w = layoutWait.get(e.data.id); if (w) { layoutWait.delete(e.data.id); w({ x: e.data.x, y: e.data.y, ms: e.data.ms, worker: true }); } };
      layoutWorker.onerror = () => { const ws = [...layoutWait.values()]; layoutWait.clear(); layoutWorker = false; ws.forEach(w => w(null)); };
    } catch (e) { layoutWorker = false; }
    return layoutWorker;
  }
  W.layoutAsync = (fn, n, edges, o) => new Promise(res => {
    const main = () => setTimeout(() => { const t0 = performance.now(); try { const r = fn(n, edges, o); res({ x: r.x, y: r.y, ms: performance.now() - t0, worker: false }); } catch (e) { res(null); } }, 30);
    const w = workerFor(fn); if (!w) { main(); return; }
    const id = ++layoutSeq; layoutWait.set(id, r => (r ? res(r) : main()));
    try { w.postMessage({ id, n, edges, o: Object.assign({}, o) }); } catch (e) { layoutWait.delete(id); main(); }
  });

  /* ======================================================================
     4. UPLOAD AT ONCE WHILE THE LIVE CHANNEL IS CONNECTED (TickTick #123)
     ====================================================================== */
  const U = W.upload = { state: "idle", edits: 0, runs: 0, skipped: 0, pending: false, delay: 1500, minGap: 1500, last: 0, lastWhy: "" };
  const meta = () => (typeof TrellisStorage !== "undefined" ? TrellisStorage.meta : null);
  const provider = () => { try { return ((meta() && meta().get("sync", {})) || {}).provider || ""; } catch (e) { return ""; } };
  const liveOn = () => { try { const m = meta(); const v = m && m.get("w11pLiveUpload", null); return v !== false; } catch (e) { return true; } };
  W.setLiveUpload = on => { const m = meta(); if (m) m.set("w11pLiveUpload", on ? null : false); };
  const live = () => !!(window.W10D && W10D.push && W10D.push.state === "live");
  let timer = null;
  /* Every write reaches js/store.js (core.js's base persist*), tagged with its origin. Records written by a sync
     (applySnapshot: "remote"; the synchronous start of syncNow: "sync") are not local edits. The timer's own saves
     (spTick: "timer", tracked time every 10 s) wait up to a minute; starting / stopping it is an ordinary edit. */
  const WHY = { tasks: "persistTask", projects: "persistProject", pages: "persistPage", settings: "persistSettings" };
  Store.on("change", cs => { cs.ops.forEach(op => { if (op.kind === "replace") return; try { edited(WHY[op.coll] || op.coll, cs); } catch (e) { /* */ } }); });
  function edited(why, cs) {
    if (Store.from(cs, "remote", "sync") || !S.ready || window.W5B_SANDBOX) return;
    if (!liveOn() || !provider() || !live()) return;
    if (Store.from(cs, "timer")) { if (!U.pending) { U.pending = true; U.lastWhy = "tracking"; if (!timer) timer = setTimeout(flushUpload, 60000); } return; }
    U.edits++; U.pending = true; U.lastWhy = why;
    clearTimeout(timer); timer = setTimeout(flushUpload, U.delay);
  }
  function flushUpload() {
    timer = null; if (!U.pending) return;
    if (!live() || !provider() || typeof syncNow !== "function") { U.pending = false; return; }
    // uploads at least 1.5 s apart, and further apart when a sync takes long (a large library): never back to back
    const minGap = Math.max(U.minGap, 2 * (U.lastMs || 0)); const gap = Date.now() - U.last; if (gap < minGap) { timer = setTimeout(flushUpload, minGap - gap); return; }
    if (typeof SyncEnc !== "undefined" && SyncEnc.state().on && !SyncEnc.state().unlocked) { U.skipped++; return; } // paused until the passphrase is entered
    U.pending = false; U.last = Date.now(); U.runs++; U.state = "uploading";
    const t0 = Date.now();
    Promise.resolve().then(() => syncNow(provider())).then(() => { U.state = "idle"; U.lastMs = Date.now() - t0; if (typeof scheduleRender === "function") scheduleRender(); }, e => { U.state = "error"; U.lastMs = Date.now() - t0; U.lastError = String((e && (e.message || e.code)) || e); })
      .then(() => { if (U.pending && !timer) timer = setTimeout(flushUpload, U.delay); }); // edits made during the upload: one more
  }
  W.flushUpload = flushUpload;
  // any sync that starts now (Sync now, a push nudge, auto-sync) carries the edits made so far: no separate upload for them;
  // the sync run itself writes settings / meta through persistSettings: origin "sync", not an edit
  wrapGlobal("syncNow", orig => function () {
    if (U.pending) { U.pending = false; clearTimeout(timer); timer = null; U.carried = (U.carried || 0) + 1; }
    const self = this, args = arguments;
    return Store.withOrigin("sync", () => orig.apply(self, args));
  });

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
