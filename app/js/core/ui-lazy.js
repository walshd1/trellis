/* Trellis UI shell, part 2 of 9, the lazy loader (lzSrc, lzJS, download hints, the TRELLIS_BUNDLES map), Lazy groups
 * (CONTRACT.md section 5 "Lazy groups"), lazyLayer / lazyBody stubs, the ProjectTools / W13E stubs (w13b, w13h, w13e, w13eh),
 * syncMove and linkHref. Settings section: Projects and areas (w13b).
 * Loaded by a classic script tag in index.html after js/core/ui-base.js. Tests: test/lazy.smoke.js,
 * test/lazy-groups.smoke.js, test/features.smoke.js, test/startup-split.test.js. */
"use strict";
/* Loaded on first use: js/projects/project-tools.js (ProjectTools: projects, areas, review, bulk estimates), js/review/contexts-step.js and
   js/sync/move-guard.js (W13E); w13h / w13eh(fn, …) = its HTML, or "" while it loads; w13e(fn, …) → Promise */
let ProjectTools = null, W13E = null; const lzP = {};
/* Download hints (CONTRACT.md section 5 "Lazy groups"; test/lazy-groups.smoke.js ELZ-xx): Lazy.load asks for every file of a group (and
   of the groups it needs) at once with <link rel="preload" as="script" data-lz>, so they download in parallel, while lzSrc
   still inserts and runs them one after another (the browser hands the preloaded answer to the script). A hint goes once its
   script has run or failed (lzUnhint), or when the group's load fails before reaching it. Without preload support the files
   simply download one by one as before. Relative URLs resolve like the script's (file://, http(s), the artifact, the builds). */
const lzHints = {}, lzPre = (() => { try { return document.createElement("link").relList.supports("preload"); } catch (e) { return false; } })();
/* A built page maps each lazily loaded file to the bundle that holds it (window.TRELLIS_BUNDLES, scripts/bundle.js): the
   files of one bundle share its one load and hint; the plain page has no map and loads each file itself. */
const lzB = src => (window.TRELLIS_BUNDLES || {})[src] || src;
/** Hint each app script of srcs that is neither loading, loaded nor hinted. */
const lzHint = srcs => { if (lzPre) srcs.forEach(src => { src = lzB(src); if (lzP[src] || lzHints[src]) return; const l = lzHints[src] = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = src; l.dataset.lz = ""; document.head.appendChild(l); }); };
/** Drop the hint for src, if any. */
const lzUnhint = src => { const l = lzHints[src = lzB(src)]; if (l) { delete lzHints[src]; l.remove(); } };
/** Load one app script ("js/…" / "lib/…") once: one memo per path, shared by lzJS and Lazy (no script runs twice); a failed load can be retried. */
const lzSrc = src => lzP[src = lzB(src)] || (lzP[src] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = () => { lzUnhint(src); res(); }; s.onerror = () => { lzUnhint(src); delete lzP[src]; rej(Error(src)); }; document.head.appendChild(s); }));
const lzJS = f => lzSrc("js/" + f + ".js");
/* Lazy groups (CONTRACT.md section 5 "Lazy groups"; tests: test/lazy.smoke.js LZ-*). Lazy.group(id, {files, key?, def?(s), when?(s),
   eager?, eagerWhen?(s), needs?, label?, help?, area?, kb?, ctx?}) names files loaded in order, once (lzSrc), after the groups in needs and js/core/html-tag.js (the html tag their markup
   may use; small, and run once). when(S.settings) (default: the
   boolean settings key, else def(s), else true) says the feature is on; an on group with eager "boot" loads once the settings are
   known, "idle" when the browser is next idle; eagerWhen(S.settings) true (checked at boot and on every settings:saved) loads an
   on group at boot, false leaves it to first use; a settings:saved that turns it on loads it at once (off: from the next start). Stubs load on
   first use: Lazy.act(id, …names), Lazy.body(id, kind), Lazy.settings(id, section) and Lazy.nav(id, item) (both hidden while
   the group is off). Lazy.load(id) / loadAll() → Promise; use(id, fn) runs fn after the load; on(id), loaded(id), list().
   Lazy.ctx(id): the group's ctx object (Lazy.group's ctx option, else {}), the hand-over between the start-up file that
   defines the group (what it shares) and the group's files (a Settings section's HTML under the section id). */
const Lazy = (() => {
  const G = new Map(), P = {}, was = {};
  const fail = () => toast(LX("om.loadFail", "That part of Trellis didn't load. Try again."));
  /** The group's definition; throws for an unknown id. */
  const get = id => { const g = G.get(id); if (!g) throw Error("Lazy: no group " + id); return g; };
  /** Whether the group's feature is on now: when(S.settings), else its boolean key, else def(S.settings), else true. */
  const on = id => { const g = get(id), s = S.settings || {}; try { return g.when ? !!g.when(s) : g.key && typeof s[g.key] === "boolean" ? s[g.key] : g.def ? !!g.def(s) : true; } catch (e) { return false; } };
  /** Every file of the group, after those of the groups it needs (depth first). */
  const files = id => { const g = get(id); return (g.needs || []).flatMap(files).concat(g.files); };
  /** Load the groups it needs, then its files in order, once (a failure drops the memo so a later call retries). All of
   *  them (needs included) download in parallel up front (lzHint); each still runs only after the one before it. → Promise */
  const load = id => {
    try {
      const g = get(id); if (P[id]) return P[id];
      const all = files(id); lzHint(all);
      return (P[id] = g.files.reduce((p, f) => p.then(() => lzSrc(f)), Promise.all((g.needs || []).map(load).concat(lzSrc("js/core/html-tag.js")))).then(() => { g.done = true; }, e => { delete P[id]; all.forEach(lzUnhint); throw e; }));
    } catch (e) { return Promise.reject(e); }
  };
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 200));
  /** Whether the group's conditional boot load applies now: eagerWhen(S.settings) is true (an error counts as false). */
  const boot = g => { try { return !!(g.eagerWhen && g.eagerWhen(S.settings || {})); } catch (e) { return false; } };
  /** Load an on group with eager set or eagerWhen true: now (boot, eagerWhen, or a settings change that turned it on) or when
   *  the browser is idle. */
  const warm = (g, now) => { const b = boot(g); if ((g.eager || b) && on(g.id)) (g.eager === "boot" || b || now ? f => f() : idle)(() => load(g.id).catch(() => {})); };
  const start = g => { was[g.id] = on(g.id); warm(g); };
  /** Register a group (see above); one registered after start-up is started at once. A feature's key (a group with a key and
   *  a label) goes into the settings file as a boolean. */
  const group = (id, d) => { const g = Object.assign({ id, files: [], ctx: {} }, d); G.set(id, g); if (g.key && g.label) SettingsFile.allow(g.key, { type: "boolean" }, { label: g.label }); if (S.ready) start(g); return g; };
  whenReady(() => G.forEach(start));
  Hooks.on("settings:saved", () => G.forEach(g => { const n = on(g.id); if (n && !was[g.id]) warm(g, true); else if (n && !g.done && boot(g)) warm(g); was[g.id] = n; }));
  const loading = () => `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  /** ACT stubs: load the group, then run the handler it registered under the same name with the same arguments (→ Promise of
   *  its result, so a caller can await an async handler). */
  const act = (id, ...names) => names.forEach(n => { const stub = ACT[n] = (el, e, c) => load(id).then(() => (ACT[n] !== stub ? ACT[n](el, e, c) : undefined), fail); });
  /** A BODY stub: "Loading…" now, the group's own BODY[kind] after the load. */
  const body = (id, kind) => { const stub = BODY[kind] = () => (load(id).then(() => { if (BODY[kind] !== stub) renderBody(); }, fail), loading()); };
  /** A Settings section of the group (hidden while it is off): empty until the group is loaded, then sec.html(), or without
   *  one the group's ctx[sec.id]() (its file sets it; Lazy.ctx below). */
  // Redraws Settings after the load only while this section's placeholder is on screen, so a load started by settings search
  // or another page never redraws a form the user is filling in.
  const settings = (id, sec) => { const x = Object.assign({}, sec, { lazy: id, html: () => (get(id).done ? (sec.html || get(id).ctx[sec.id])() : (load(id).then(() => { if (window.refreshSettings && document.querySelector('[data-lz-sec="' + id + '"]')) refreshSettings(); }, fail), `<span data-lz-sec="${id}"></span>`)) }); SETTINGS_SECTIONS.push(x); return x; };
  const nav = (id, item) => NAV_EXTRA.push(Object.assign({ lazy: id }, item));
  /** Run fn once the group is loaded (→ Promise of its result); a failed load toasts om.loadFail. */
  const use = (id, fn) => load(id).then(fn, fail);
  return Object.freeze({ group, load, use, on, act, body, settings, nav, ctx: id => get(id).ctx, loaded: id => !!(G.get(id) || {}).done, list: () => [...G.values()],
    loadAll: () => [...G.keys()].reduce((p, id) => p.then(() => load(id)), Promise.resolve()) });
})();
/** Whether a registry entry tied to a Lazy group (x.lazy) shows: its group is on. */
const lazyShown = x => !x || !x.lazy || Lazy.on(x.lazy);
/** Whether Features → AI is on (featAI; the "ai" Lazy group of js/settings/ai-switch.js, which registers later): safe in any render. */
const aiOn = () => (S.settings || {}).featAI !== false;
/** Layers.add(point, …) from an eager stub for a Lazy group, so the group's layer keeps the stub's place in the chain. While the
 *  group is off it passes through (inner(args)); once loaded it runs fn(args, inner, self). Before that, the group loads and
 *  then fn runs (→ Promise; for ACT-like points), or, with after (a function; for synchronous points such as BODY), it passes
 *  through now and calls after() once the load is done (e.g. renderBody). → off() */
const lazyLayer = (group, point, fn, after) => Layers.add(point, (args, inner, self) => {
  if (!Lazy.on(group)) return inner(args);
  if (Lazy.loaded(group)) return fn(args, inner, self);
  if (after) { Lazy.use(group, after); return inner(args); }
  return Lazy.use(group, () => fn(args, inner, self));
});
/* A BODY entry that keeps its place for the Layers wrapped around it (bodyLayers / Layers.add("body:kind") in other files)
   while its renderer loads with a Lazy group: BODY[kind] = lazyBody(group, kind) stays the entry those layers wrap, and the
   group's file puts the renderer in LZ_BODY[kind]. Before the load: "Loading…" (the layers see that), the group loads and
   the body is drawn again (test/startup-split.test.js). */
const LZ_BODY = {};
/** The BODY entry for kind: LZ_BODY[kind] once the group is in, else "Loading…" while it loads. */
const lazyBody = (group, kind) => function () {
  if (LZ_BODY[kind]) return LZ_BODY[kind].apply(this, arguments);
  Lazy.use(group, () => { if (LZ_BODY[kind]) renderBody(); });
  return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
};
const w13b = () => lzJS("projects/project-tools").then(() => ProjectTools);
const w13h = (f, ...a) => (ProjectTools ? ProjectTools[f](...a) : (w13b().then(() => render(), () => {}), ""));
const w13eJS = f => (f === "moveGuard" || f === "missingFor" ? lzJS("sync/move-guard") : lzJS("review/contexts-step")); // W13E function → its file
const w13e = (f, ...a) => w13eJS(f).then(() => W13E[f](...a));
const w13eh = (f, ...a) => (W13E && W13E[f] ? W13E[f](...a) : (w13eJS(f).then(() => render(), () => {}), ""));
/** Before sync moves (to = {provider} | {server}): go() unless the user cancels the list of files that can't come along. */
const syncMove = (to, go, no) => Object.values(S.tasks).concat(Object.values(S.projects)).some(o => (o.attachments || []).some(a => a && a.local === "idb" && !a.missing)) ? w13e("moveGuard", to).then(ok => (ok ? go : no || (() => {}))(), go) : go();
/** A link's href, or null: scheme-less text gets https://, then W13D.safeHref (index.html) decides. */
const linkHref = u => u && W13D.safeHref(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(u) ? u : "https://" + u);
DRAWER_SECTIONS.push(t => ((t && t.attachments) || []).filter(a => a && a.missing).map(a => `<p class="muted gx-note" data-w13e-missing="${esc(a.id)}">${esc(a.name)}: ${esc(L("w13e.missing"))}</p>`).join(""));
SETTINGS_SECTIONS.push({ id: "w13b", title: () => LX("w13b.setTitle", "Projects and areas"), html: () => w13h("settingsHTML") });
