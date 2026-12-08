/* Render passes (one scan of S.tasks per pass), windowed long lists, boards and tables, slip-box index reuse, graph layout in a
 * worker (W11P; no strings of its own). It fills js/core/core.js's RenderPass (the pass, the memo drop and the outermost layers
 * of renderBody, renderSide, rowHTML, counts and kbMove); js/sync/live-upload.js adds W11P.upload.
 * Loaded by a classic script tag in index.html after the view files (it fills RenderPass, which core.js declares); Node:
 * module.exports = W11P. No ACT handlers or settings. Tests: test/perf-w11p.smoke.js, test/extension-order.smoke.js
 * (test/perf-app.js measures it). */
"use strict";
const W11P = (() => {
  // no strings of its own: light rows reuse an existing translation ("sub.untitled")
  const IT = (k, fb, v) => (typeof LX === "function" ? LX(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = { stats: { passes: 0, light: 0, hydrated: 0 }, pass: 0 };
  const memo = typeof ALL_MEMO !== "undefined" ? ALL_MEMO : null;
  const drop = () => { if (memo) memo.list = null; countsMemo = null; };
  let countsMemo = null;

  /* ======================================================================
     1. RENDER PASSES: one scan of S.tasks per pass (core.js all()), sidebar counts once per pass
     ====================================================================== */
  // RenderPass.pass (render, renderBody, renderSide, renderDrawer): enter, the function, then leave in a finally
  RenderPass.enter = () => { if (memo) { if (!memo.on) memo.list = null; memo.on++; } W.pass++; };
  RenderPass.leave = () => { W.pass--; if (memo) { memo.on--; if (!memo.on) memo.list = null; } if (!W.pass) countsMemo = null; };
  // RenderPass.write: anything that changes tasks drops the scan, even inside a pass (before and after, in a finally)
  RenderPass.drop = drop;
  RenderPass.counts = inner => {
    if (!W.pass) return inner();
    let key = ""; try { key = S.route + "|" + JSON.stringify(S.ui.areaFilter || {}) + "|" + (typeof today === "function" ? today() : ""); } catch (e) { return inner(); }
    if (countsMemo && countsMemo.key === key) return JSON.parse(countsMemo.json);
    const r = inner();
    try { countsMemo = { key, json: JSON.stringify(r) }; } catch (e) { countsMemo = null; }
    return r;
  };

  // Engine.laterMap(S.projects, all()) runs several times per pass (counts, held-out filters, Anytime…): once per pass is enough
  // (Layers "engine:laterMap", js/core/engine.js)
  {
    let lmMemo = null;
    Layers.add("engine:laterMap", (args, inner) => {
      const [projects, tasks] = args;
      if (!W.pass || !memo || !memo.list || projects !== S.projects || !Array.isArray(tasks) || args.length > 2) return inner(args);
      const L = memo.list; const n = L.length;
      if (tasks.length !== n || (n && (tasks[0] !== L[0] || tasks[n - 1] !== L[n - 1]))) return inner(args);
      if (lmMemo && lmMemo.list === L) return lmMemo.r;
      const r = inner(args); lmMemo = { list: L, r }; return r;
    });
  }

  /* ======================================================================
     2. WINDOWED LISTS, BOARDS AND TABLES
     ====================================================================== */
  const LIMIT = { row: 150, card: 60, tr: 120, nav: 120 }; // full items per list / column / table / sidebar level before light ones
  const reg = new Map(); let regN = 0;                   // light item id → {render: () => html, kind}
  let rowBudget = Infinity;                              // rowHTML: full rows left in this renderBody
  const isPh = el => el && el.classList && el.classList.contains("w11p-ph");
  /** The placeholder markup of a light item (a row, board card, table row or page nav entry) with only its title,
   * marked w11p-ph and aria-busy; extra is the colspan, the depth (nav) or rowHTML's opts (row: depth, list place). */
  function lightHTML(kind, t, id, extra) {
    const title = esc((t && (t.title || t.name)) || "") || `<em>${esc(IT("sub.untitled", "Untitled"))}</em>`;
    const tid = esc(t.id);
    if (kind === "tr") return `<tr class="w11p-ph" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"><td colspan="${extra || 1}">${title}</td></tr>`;
    if (kind === "card") return `<div class="kb-card w11p-ph" data-act="open" data-id="${tid}" data-kb-card="${tid}" data-w11p="${id}" aria-busy="true">${title}</div>`;
    if (kind === "nav") return `<div class="afp-pnav w11p-ph" style="--depth:${extra || 0}" data-w11p="${id}"><span class="twisty"></span><button class="nav" data-act="nav" data-route="page-${tid}"><span class="t">${title}</span></button></div>`;
    const d = extra.depth; // a row's extra: rowHTML's opts (depth, place in its list)
    return `<div class="row w11p-ph${S.sel && S.sel.has(t.id) ? " picked" : ""}${S.openId === t.id ? " sel" : ""}" data-act="open" data-id="${tid}" data-w11p="${id}" aria-busy="true"${d ? ` data-depth="${d}" style="--depth:${d}"` : ""}${liA(d, extra.ps, extra.sz)}><span class="w11p-ph-c" aria-hidden="true"></span><div class="row-main"><div class="row-title">${title}</div></div></div>`;
  }
  /** Register a light item's full render function under a new id and return its placeholder markup. */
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
  // rowHTML's outermost layer (o: the opts as the caller passed them); a light row renders the full one when it is hydrated
  RenderPass.row = (inner, t, o) => {
    if (rowBudget === Infinity || !t || !t.id) return inner();
    if (rowBudget > 0 || S.openId === t.id) { rowBudget--; return inner(); }
    return light("row", t, inner, o || {});
  };
  /** Parse html into a fragment to swap in (table rows inside a tbody). */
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
  /** Watch the placeholders on screen: every STEP-th one and the last are observed, and when one comes into view its
   * STEP neighbours on each side are made full. Without IntersectionObserver all are made full at once. */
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
  // renderBody's outermost layer, outside its pass
  RenderPass.body = inner => {
    if (renderOff) return; // withoutRender (js/core/ui-base.js): the outermost renderBody layer drops the call, as the swapped-in no-op did
    if (io) io.disconnect();
    dropReg(false); rowBudget = LIMIT.row;
    const sameRoute = lastRoute === S.route + "|" + S.search; lastRoute = S.route + "|" + S.search;
    try { return inner(); }
    finally {
      rowBudget = Infinity;
      try {
        const sc = document.getElementById("scroll");
        // a re-render while reading further down the same list: fill the rows on screen before this frame paints
        // (wave 12 item 6: binary search over the light rows, which sit in document order, and read every box before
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
  };
  // renderSide's outermost layer, outside its pass
  RenderPass.side = inner => {
    dropReg(true);
    try { return inner(); } finally { try { if (io) io.disconnect(); observe(); } catch (e) { /* */ } }
  };
  // keyboard moves and opening: a light row the keyboard lands on becomes full first (kbMove's outermost layer)
  RenderPass.kb = inner => {
    const r = inner();
    try { const el = document.querySelector("#viewBody .w11p-ph.kb"); if (el) { const nu = hydrate(el); if (nu && nu.scrollIntoView) nu.scrollIntoView({ block: "nearest" }); } } catch (e) { /* */ }
    return r;
  };
  addEventListener("focusin", e => { const el = e.target && e.target.closest && e.target.closest(".w11p-ph"); if (el) hydrate(el); }, true);

  /* Slip-box index (js/notes/zettel.js): ZK.index() checks freshness by scanning every note; callers that ask once per document
     (search over 5,000 notes) made that O(n²). Within one task the index is reused; page writes drop it. */
  // (Layers "zk:index", "afp:write", "zk:write")
  if (window.ZK) {
    let hot = null;
    const cool = () => { hot = null; if (typeof ZK.ixCool === "function") ZK.ixCool(); };
    Layers.add("zk:index", (args, inner) => { if (hot) return hot; const ix = inner(args); hot = ix; Promise.resolve().then(cool); return ix; });
    const write = (args, inner) => { cool(); try { return inner(args); } finally { cool(); } };
    if (window.AFP) Layers.add("afp:write", write);
    Layers.add("zk:write", write);
  }

  /* Graph layout off the main thread (js/notes/zettel.js computeGraph for graphs over 600 notes): the pure layout function runs in a
     worker made from its own source. Where workers are refused (CSP, file:// pages) it runs on the main thread a moment later. */
  let layoutWorker = null, layoutSeq = 0; const layoutWait = new Map();
  /** The graph layout worker, made once from the layout function's source (a blob URL). Returns false when workers are
   * not available or the worker failed (its waiting callers then get null). */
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
