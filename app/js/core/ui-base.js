/* Trellis UI shell: registries, render loop, sidebar, quick add, task rows, core list views.
 * Loaded by a classic script tag in index.html after core.js. Declares the registries other files add to (Hooks, Pipes
 * with the sealed SECURITY stages, Layers, Lazy groups, ROUTES, AFTER, SETTINGS_SECTIONS, CHOICES …; CONTRACT.md section
 * 5) and the render loop (render, scheduleRender, renderSide, renderHead, rowHTML).
 * Fires render:guard, render:before, render:after, render:end, body:guard, body:draw; pipes areas:filter, quickadd:chips,
 * quickadd:fields, row:html, tasks:sort, toolbar:html; layers routeMeta, filterState, areaFiltered, activeFilterCount,
 * quickAdd. Settings sections: Projects and areas (w13b), App lock. No ACT handlers (those are in main.js).
 * Tests: test/hooks-pipes.test.js, test/lazy.smoke.js, test/e-lazy.smoke.js, test/features.smoke.js, test/ui-flows.smoke.js,
 * test/globals.smoke.js, test/redteam-client.smoke.js. */
"use strict";
/* ---------- plug-in registries ---------- */
/** @type {((route: string) => RouteMeta | null)[]} */
const ROUTES = [];   // fns(route) → meta | null   (meta: {kind, title, sub, defaults, placeholder, wide, noQuickAdd})
/** @type {Record<string, (meta: RouteMeta) => string>} */
const BODY = {};     // kind → (meta) → html
/** @type {Record<string, ActHandler>} */
const ACT = {};      // data-act name → (el, event, ctx {id, v, task}) → void
/** @type {((meta: RouteMeta) => void)[]} */
const AFTER = [];    // fns(meta) run after body render (bind non-delegated widgets)
/** @type {((meta: RouteMeta) => void)[]} */
const AFTER_LAST = []; // fns(meta) run after every AFTER fn, also those of files loaded later (put back what a redraw replaced)
/** @type {{ group?: string, route: string, label: string | (() => string), icon?: string, count?: () => number, [key: string]: any }[]} */
const NAV_EXTRA = []; // sidebar items: {group, route, label, icon, count?: () => n}
/** @type {((task: Task) => string)[]} */
const DRAWER_SECTIONS = []; // fns(task) → html inserted in the task drawer (after Relations)
/** @type {((task: Task) => string)[]} */
const ROW_META = []; // fns(task) → html string (extra row-meta chips) or ""
/** @type {SettingsSection[]} */
const SETTINGS_SECTIONS = []; // {id, title: () => string, html: () => string} — extra Settings sections (rendered by js/review/flows.js)
/* Settings file (js/io/settings-file.js, lazy; CONTRACT.md "Settings file"): SettingsFile.allow(key, shape, {device, label})
   adds an S.settings key (device: a lpGet key) with its SafeJSON.check shape to Export / Import settings; false for a name
   that looks like a secret. */
const SF_DENY = /token(?!s$)|secret|passw|api_?key|oauth|credential|^pin|lockhash|vault|phrase|recovery|e2e|privkey|subscription|webhook|cookie|session/i;
const SettingsFile = { extra: [], allow: (key, shape, o) => (typeof key === "string" && /^[A-Za-z][\w-]{0,63}$/.test(key) && !SF_DENY.test(key) && !!shape && typeof shape === "object" && SettingsFile.extra.push(Object.assign({}, o, { key, shape })) > 0) };
const SIDE_AFTER = []; // fns(side) run in push order after renderSide fills #side (regroup / decorate its entries)
const ALERT_AFTER = []; // fns(alertsEl) run in push order after renderAlerts (js/tasks/reminders.js) fills #alerts
const BUCKET_MENU = []; // fns(R, view, bucket) → html added to a kanban column's menu (js/projects/project-pages.js), in push order
const DROP_TARGETS = []; // {routes, drop(ts, route)}: sidebar drops (CONTRACT.md section 5)
const NEXT_ACTION_SKIP = []; // fns(project) → true: no next-action prompt
const CHOICES = []; // rows of Settings → Choose how Trellis works (js/settings/choices.js; CONTRACT.md)
const filterMode = () => S.settings.filterDialect || S.settings.quickAddMode || "mindwtr";
/** Which field a plain date typed in quick add sets: the plainDateMeans setting when chosen, else "planned" in the
 * Todoist style (and, with wide, Super Productivity or the Things keys), else "due". */
const plainDateField = wide => { const v = S.settings.plainDateMeans, m = S.settings.quickAddMode; return v === "due" || v === "planned" ? v : m === "todoist" || wide && (m === "superprod" || S.settings.keyPreset === "things") ? "planned" : "due"; };
const URL_ACTIONS = []; // {action, run(params)}: trellis:// actions
const MODAL_AFTER = []; // fns(html) after openModal shows a dialog (Pipes "modal:html" first)
const PLUGIN_BOOT = []; // code run in every plug-in frame before its own, joined by \n (js/integrations/plugins.js)
const SOURCE_LABELS = []; // fns() → {type: label}: issue sources in Add source (js/integrations/task-sources.js)
const HELP_SECTIONS = []; // fns() run in push order once helpModal (js/core/main.js) has opened the keyboard sheet: add sections to it
/* Command palette entries: fns() → [{group, label (string | () => string; a throw hides the entry), hint?, run}], called
   every time the palette reads them, by {order} then push order. PAL_EXTRA is their read-only concatenation. */
const PALETTE_PROVIDERS = [];
Object.defineProperty(globalThis, "PAL_EXTRA", { configurable: true, get: () => Object.freeze(regOrdered(PALETTE_PROVIDERS).flatMap(f => { try { return f() || []; } catch (e) { console.error(e); return []; } })) });
/* Ordered registries, Hooks and Pipes: app/CONTRACT.md section 5. */
const regOrdered = a => a.map((x, i) => [x, i]).sort((p, q) => ((p[0] && p[0].order) || 0) - ((q[0] && q[0].order) || 0) || p[1] - q[1]).map(p => p[0]);
/* Listeners and stages live in a closure (a Map by name), ordered by priority, then registration; Hooks and Pipes are frozen. */
const hookAdd = (m, k, fn, pr, n) => { const o = Object.freeze({ fn, pr, n }); m.set(k, (m.get(k) || []).concat(o).sort((a, b) => a.pr - b.pr || a.n - b.n)); return () => { const l = m.get(k); if (l) m.set(k, l.filter(x => x !== o)); }; };
const Hooks = (() => {
  const hookM = new Map(); let seq = 0;
  /** Call the listeners of hook k in order with p (each error logged); with ask, stop and return false as soon as one
   * returns false. */
  const run = (k, p, ask) => { for (const o of hookM.get(k) || []) { let r; try { r = o.fn(p); } catch (x) { console.error(x); } if (ask && r === false) return false; } return true; };
  return Object.freeze({ on: (k, fn, pr) => hookAdd(hookM, k, fn, +pr || 0, ++seq), emit: (k, p) => { run(k, p, false); }, ask: (k, p) => run(k, p, true) });
})();
/* Pipes.SECURITY stages (CONTRACT.md section 5): only through Pipes.claimSecurity(), once per security file, as its running
   script in this file's folder; sealed after load; fail closed while an expected stage is missing. */
const Pipes = (() => {
  const SECURITY = 1000, G = globalThis, gd = (C, k) => (C && C.prototype && Object.getOwnPropertyDescriptor(C.prototype, k)) || null;
  const curD = gd(G.Document, "currentScript"), srcD = gd(G.HTMLScriptElement, "src"), doc = G.document || null;
  const srcOf = () => { const s = curD && srcD ? curD.get.call(doc) : null; return s ? String(srcD.get.call(s)) : ""; };
  const BASE = doc ? srcOf().replace(/js\/core\/ui-base\.js(?:[?#].*)?$/, "") : "";
  const FILES = ["redaction", "sanitizer", "client-hardening"], EXPECT = { "toast:msg": "redaction", "dlog:msg": "redaction", "md:out": "sanitizer,client-hardening" };
  const pipeM = new Map(), claimed = new Set(), got = {}; let seq = 0, sealed = false, broken = null;
  const ok = k => !EXPECT[k] || (got[k] || []).join() === EXPECT[k];
  const RX = [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}/g, /\bAIza[0-9A-Za-z_-]{30,}/g, /\b(?:tapi|tcap|tcal|tmcp|tbrk|tmail|thin|whsec|ghp|gho|ghu|github_pat|glpat|xox[abprs])_[A-Za-z0-9_-]{12,}/g, /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{12,}/gi];
  const lite = s => RX.reduce((o, re) => o.replace(re, (m, w) => (typeof w === "string" ? w + " " : "") + "[redacted]"), s);
  /** The md:out fallback: html reduced to its plain text, escaped and wrapped in one paragraph (empty for no text). */
  const text = h => { h = String(h == null ? "" : h); if (doc) { const t = doc.createElement("template"); t.innerHTML = h; h = t.content.textContent; } else h = h.replace(/<[^>]*>/g, ""); return h ? "<p>" + h.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";") + "</p>" : ""; };
  const fallback = (k, v) => (k === "md:out" ? text(v) : k === "dlog:msg" ? lite(String(v == null ? "" : v)) : typeof v === "string" ? lite(v) : v);
  /** Show the "security files missing" banner once, in the page's language, naming whether notes or messages fell back. */
  const banner = () => { if (!doc || !doc.body || doc.getElementById("sec-broken")) return; const b = doc.createElement("div"); b.id = "sec-broken"; b.className = "banner"; b.setAttribute("role", "alert");
    // in the page's language (core.js tx); which pipes fell back decides what is said
    b.textContent = [broken.includes("md:out") && tx("sec.brokenNotes"), broken.some(k => k !== "md:out") && tx("sec.brokenMsgs"), tx("sec.brokenFix")].filter(Boolean).join(" "); b.dataset.missing = broken.join(","); doc.body.prepend(b); };
  /** Seal the security stages (once, at DOMContentLoaded or by a security file): any expected stage still missing marks
   * its pipe broken (it then always uses the safe fallback) and shows the banner. */
  const seal = () => { if (sealed) return; sealed = true; const bad = Object.keys(EXPECT).filter(k => !ok(k)); if (!bad.length) return; broken = bad; if (doc && doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", banner, { once: true }); else banner(); };
  if (doc && doc.addEventListener) doc.addEventListener("DOMContentLoaded", seal, { once: true });
  const P = Object.freeze({ SECURITY,
    add: (k, fn, pr) => { if (pr === SECURITY) throw new Error("Pipes: SECURITY stages come through Pipes.claimSecurity()"); return hookAdd(pipeM, k, fn, Math.min(+pr || 0, 999), ++seq); },
    claimSecurity: name => {
      if (doc) { const src = srcOf(), m = BASE && src.startsWith(BASE) && /^js\/security\/([a-z-]+)\.js(?:[?#].*)?$/.exec(src.slice(BASE.length)); name = m && m[1]; }
      if (sealed || !FILES.includes(name) || claimed.has(name)) throw new Error("Pipes: no SECURITY claim here");
      claimed.add(name);
      return Object.freeze({ add: (k, fn) => { if (sealed) throw new Error("Pipes: SECURITY stages are sealed"); (got[k] = got[k] || []).push(name); hookAdd(pipeM, k, fn, SECURITY, ++seq); }, seal });
    },
    run: (k, v, ...c) => { if (broken ? broken.includes(k) : !ok(k)) return fallback(k, v); for (const o of pipeM.get(k) || []) { try { v = o.fn(v, ...c); } catch (x) { if (o.pr === SECURITY) throw x; console.error(x); } } return v; },
    get sealed() { return sealed; }, get securityOk() { return sealed && !broken; } });
  Object.defineProperty(G, "Pipes", { value: P, enumerable: true }); // fixed: a security file's first lookup can't hit a getter
  return P;
})();
/* Layers (CONTRACT.md section 5): the owner runs Layers.run(name, base, args, self); Layers.add(name, fn(args, inner, self))
   → off(), first added innermost; no try. Also a read-only globalThis.Layers for engine.js, recur.js and SP (Node: none). */
const Layers = (() => {
  const M = new Map();
  /** Run layer k around base: the last added layer is called first with (args, inner, self), each inner() going one
   * layer in, base innermost. */
  const run = (k, base, args, self) => { const l = M.get(k); if (!l) return base.apply(self, args); const step = (i, a) => (i < 0 ? base.apply(self, a) : l[i](a, b => step(i - 1, b), self)); return step(l.length - 1, args); };
  /** Add layer fn to k, outside the layers added before it; returns the function that removes it. */
  const add = (k, fn) => { M.set(k, (M.get(k) || []).concat(fn)); return () => { const l = (M.get(k) || []).filter(f => f !== fn); if (l.length) M.set(k, l); else M.delete(k); }; };
  return Object.freeze({ run, add });
})();
Object.defineProperty(globalThis, "Layers", { value: Layers, enumerable: true });
/* actLayers(k, …) / bodyLayers(k, …): called by the file that sets ACT[k] / BODY[k]; the entry then runs Layers "act:k" / "body:k" around it (a missing object or entry: nothing). */
const entryLayers = (reg, pre) => (...ks) => ks.forEach(k => { const base = reg && reg[k]; if (typeof base === "function") reg[k] = function () { return Layers.run(pre + k, base, arguments, this); }; });
const actLayers = entryLayers(ACT, "act:"), bodyLayers = entryLayers(BODY, "body:");
/* Loaded on first use: js/projects/project-tools.js (W13B: projects, areas, review, bulk estimates), js/review/contexts-step.js and
   js/sync/move-guard.js (W13E); w13h / w13eh(fn, …) = its HTML, or "" while it loads; w13e(fn, …) → Promise */
let W13B = null, W13E = null; const lzP = {};
/* Download hints (CONTRACT.md section 5 "Lazy groups"; test/e-lazy.smoke.js ELZ-xx): Lazy.load asks for every file of a group (and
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
   eager?, eagerWhen?(s), needs?, label?, help?, area?, kb?}) names files loaded in order, once (lzSrc), after the groups in needs. when(S.settings) (default: the
   boolean settings key, else def(s), else true) says the feature is on; an on group with eager "boot" loads once the settings are
   known, "idle" when the browser is next idle; eagerWhen(S.settings) true (checked at boot and on every settings:saved) loads an
   on group at boot, false leaves it to first use; a settings:saved that turns it on loads it at once (off: from the next start). Stubs load on
   first use: Lazy.act(id, …names), Lazy.body(id, kind), Lazy.settings(id, section) and Lazy.nav(id, item) (both hidden while
   the group is off). Lazy.load(id) / loadAll() → Promise; use(id, fn) runs fn after the load; on(id), loaded(id), list(). */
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
      return (P[id] = g.files.reduce((p, f) => p.then(() => lzSrc(f)), Promise.all((g.needs || []).map(load))).then(() => { g.done = true; }, e => { delete P[id]; all.forEach(lzUnhint); throw e; }));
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
  const group = (id, d) => { const g = Object.assign({ id, files: [] }, d); G.set(id, g); if (g.key && g.label) SettingsFile.allow(g.key, { type: "boolean" }, { label: g.label }); if (S.ready) start(g); return g; };
  whenReady(() => G.forEach(start));
  Hooks.on("settings:saved", () => G.forEach(g => { const n = on(g.id); if (n && !was[g.id]) warm(g, true); else if (n && !g.done && boot(g)) warm(g); was[g.id] = n; }));
  const loading = () => `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  /** ACT stubs: load the group, then run the handler it registered under the same name with the same arguments (→ Promise of
   *  its result, so a caller can await an async handler). */
  const act = (id, ...names) => names.forEach(n => { const stub = ACT[n] = (el, e, c) => load(id).then(() => (ACT[n] !== stub ? ACT[n](el, e, c) : undefined), fail); });
  /** A BODY stub: "Loading…" now, the group's own BODY[kind] after the load. */
  const body = (id, kind) => { const stub = BODY[kind] = () => (load(id).then(() => { if (BODY[kind] !== stub) renderBody(); }, fail), loading()); };
  /** A Settings section of the group (hidden while it is off): empty until the group is loaded, then sec.html(). */
  // Redraws Settings after the load only while this section's placeholder is on screen, so a load started by settings search
  // or another page never redraws a form the user is filling in.
  const settings = (id, sec) => { const x = Object.assign({}, sec, { lazy: id, html: () => (get(id).done ? sec.html() : (load(id).then(() => { if (window.refreshSettings && document.querySelector('[data-lz-sec="' + id + '"]')) refreshSettings(); }, fail), `<span data-lz-sec="${id}"></span>`)) }); SETTINGS_SECTIONS.push(x); return x; };
  const nav = (id, item) => NAV_EXTRA.push(Object.assign({ lazy: id }, item));
  /** Run fn once the group is loaded (→ Promise of its result); a failed load toasts om.loadFail. */
  const use = (id, fn) => load(id).then(fn, fail);
  return Object.freeze({ group, load, use, on, act, body, settings, nav, loaded: id => !!(G.get(id) || {}).done, list: () => [...G.values()],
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
const w13b = () => lzJS("projects/project-tools").then(() => W13B);
const w13h = (f, ...a) => (W13B ? W13B[f](...a) : (w13b().then(() => render(), () => {}), ""));
const w13eJS = f => (f === "moveGuard" || f === "missingFor" ? lzJS("sync/move-guard") : lzJS("review/contexts-step")); // W13E function → its file
const w13e = (f, ...a) => w13eJS(f).then(() => W13E[f](...a));
const w13eh = (f, ...a) => (W13E && W13E[f] ? W13E[f](...a) : (w13eJS(f).then(() => render(), () => {}), ""));
/** Before sync moves (to = {provider} | {server}): go() unless the user cancels the list of files that can't come along. */
const syncMove = (to, go, no) => Object.values(S.tasks).concat(Object.values(S.projects)).some(o => (o.attachments || []).some(a => a && a.local === "idb" && !a.missing)) ? w13e("moveGuard", to).then(ok => (ok ? go : no || (() => {}))(), go) : go();
/** A link's href, or null: scheme-less text gets https://, then W13D.safeHref (index.html) decides. */
const linkHref = u => u && W13D.safeHref(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(u) ? u : "https://" + u);
DRAWER_SECTIONS.push(t => ((t && t.attachments) || []).filter(a => a && a.missing).map(a => `<p class="muted gx-note" data-w13e-missing="${esc(a.id)}">${esc(a.name)}: ${esc(L("w13e.missing"))}</p>`).join(""));
SETTINGS_SECTIONS.push({ id: "w13b", title: () => LX("w13b.setTitle", "Projects and areas"), html: () => w13h("settingsHTML") });
const areaSw = () => lpGet("areaSwitcher", S.settings.lookFeel === "mindwtr" ? "switcher" : "buttons") === "switcher"; // js/settings/look-and-feel.js: the Mindwtr look defaults to the switcher
const L = (k, v) => (typeof I18n !== "undefined" ? I18n.t(k, v) : k); // shell i18n shorthand (see js/i18n/i18n.js)
/** L() with an English fallback for keys not yet in the catalogue. */
const LX = (k, fb, v) => { const r = L(k, v); return r && r !== k ? r : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)); };
const LXP = p => (k, fb, v) => LX(p + k, fb, v); // LX for one strings prefix: const IT = LXP("w5u.")
/** Say m to screen readers through the one shared live region (js/core/a11y.js A11y.announce; loads its group). */
const srSay = m => Lazy.load("a11y").then(() => A11y.announce(m), () => {});
function addStyle(css) { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }
/* Shell icons (own drawings, 24px grid, stroke-only like the rest of ICONS). */
Object.assign(ICONS, {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.8 1.8M16.7 16.7l1.8 1.8M5.5 18.5l1.8-1.8M16.7 7.3l1.8-1.8"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V9.5M9.5 3h5M18.5 6.5l1.3-1.3"/>',
  rows: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  sort: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
});

/* ---------- per-device layout prefs (sidebar folds, hidden entries, sort/group/details per view, theme) ---------- */
const LP_KEY = "trellis-layout-v1";
const LP = (() => { try { return SafeJSON.or(localStorage.getItem(LP_KEY), {}) || {}; } catch (e) { return {}; } })();
function lpGet(k, def) { const v = LP[k]; return v === undefined ? def : v; }
/** Set (or, for null / undefined, remove) a per-device list preference k and save them all in localStorage. */
function lpSet(k, v) { if (v === undefined || v === null) delete LP[k]; else LP[k] = v; try { localStorage.setItem(LP_KEY, JSON.stringify(LP)); } catch (e) {} }
/** Mouse or trackpad: rows can be dragged onto sidebar projects and contexts (touch keeps long-press and swipe). */
const finePointer = () => typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
const isPhone = () => typeof matchMedia === "function" && matchMedia("(max-width: 700px)").matches;

/* ---------- render loop ---------- */
let rq = false, bodyDeferred = false, headKey = null, renderOff = 0, viewTitle = ""; // viewTitle: the page title the body was last drawn with (listOpen)
/** The next renderBody redraws the header (its cache key no longer matches). */
const invalidateHeader = () => { headKey = null; };
/** Runs fn() with renderBody and refreshSettings doing nothing (calls dropped, not deferred; render itself still runs). */
const withoutRender = fn => { renderOff++; try { return fn(); } finally { renderOff--; } };
/* Sidebar after the view (wave 12 item 6): with a large library the sidebar (counts over every task) costs as much
   as the list itself, so once a sidebar render took more than SIDE_SLOW_MS the view is drawn first and the sidebar right after
   that frame. Small libraries keep the synchronous sidebar. */
const SIDE_SLOW_MS = 40; let sideMs = 0, sideLater = false;
function renderSideNow() { const t0 = performance.now(); renderSide(); sideMs = performance.now() - t0; }
/** Redraw the sidebar now, or, when the last redraw was slow (over SIDE_SLOW_MS), once on the next frame. */
function renderSideSoon() {
  if (sideMs <= SIDE_SLOW_MS) { renderSideNow(); return; }
  if (sideLater) return; sideLater = true;
  requestAnimationFrame(() => setTimeout(() => { sideLater = false; renderSideNow(); }, 0));
}
let renderHolds = 0, renderHeldWant = false;
/** Render on the next animation frame (once however often it is asked); while renders are held, only note that one is
 * wanted. */
function scheduleRender() { if (renderHolds) { renderHeldWant = true; return; } if (rq) return; rq = true; requestAnimationFrame(() => { rq = false; render(); }); }
/* Bulk writers (js/io/import-ui.js applyPlanAsync, Taskwarrior round-2 bug 11): hold the redraws their writes ask for while
   they work slice by slice; the returned release() draws once if one was asked for meanwhile. */
function holdRender() { renderHolds++; let on = true; return () => { if (!on) return; on = false; if (--renderHolds === 0 && renderHeldWant) { renderHeldWant = false; scheduleRender(); } }; }
/** Focus inside el counts as typing: a text field or contenteditable, else any of TYPING_TARGETS (fns(el, activeElement) → true; push order). */
const TYPING_TARGETS = [];
function typingIn(el) { const ae = document.activeElement; if (ae && el.contains(ae) && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !["checkbox", "radio", "file", "button"].includes(ae.type))) return true; return TYPING_TARGETS.some(f => { try { return !!f(el, ae); } catch (e) { console.error(e); return false; } }); } // contenteditable: rich notes editor (js/tasks/rich-text-editor.js)
/* App lock: js/security/applock.js, on first use or at start when index.html found a lock. Nothing is drawn while <html data-lk>. */
const isLocked = () => document.documentElement.hasAttribute("data-lk");
let lkP = null;
/* locked: keys, clipboard and drops reach no app listener; runs before key-presets.js (R19-01) */
["keydown", "keyup", "keypress", "copy", "cut", "paste", "dragover", "drop"].forEach(n => window.addEventListener(n, e => { if (!isLocked()) return; e.stopImmediatePropagation(); if (n[0] === "d") e.preventDefault(); else if (n === "keydown") try { AppLock.key(e); } catch (x) { /* not loaded yet */ } }, true));
/** Load the encryption-at-rest code (js/core/storage.js loadAtRest), then lib/applock.js and js/security/applock.js once,
 * in order; resolves to AppLock (a failed load rejects and lets the next call try again). */
const appLock = () => lkP || (lkP = ["lib/applock.js", "js/security/applock.js"].reduce((p, src) => p.then(() => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => { lkP = null; rej(Error(src)); }; document.head.appendChild(s); })), TrellisStorage.loadAtRest().catch(String)).then(() => AppLock));
if (isLocked()) appLock();
window.addEventListener("storage", e => { if (e.key === "trellis-lock-v1" && e.newValue && !lkP) appLock(); }); // a lock set in another tab
// back from the back/forward cache, which gets no storage events: a lock set meanwhile is loaded, and locks when hidden counts
window.addEventListener("pageshow", e => { let set = false; try { set = !!localStorage.getItem("trellis-lock-v1"); } catch (x) { /* */ } if (e.persisted && set && !lkP) appLock().then(A => { const r = A.rec(); if (r && r.hide) A.lock(); }, String); });
// (a failed load, e.g. the server that serves the page is down, leaves the section empty and the next render tries again: no unhandled rejection)
SETTINGS_SECTIONS.push({ id: "lock", title: () => L("lock.title"), html: () => { let h = ""; try { h = AppLock.html(); } catch (e) { appLock().then(A => A.fill(), String); } return `<div id="lkSet">${h}</div>`; } });
PALETTE_PROVIDERS.push(() => [{ group: "Commands", label: () => L("lock.now"), hint: "Ctrl+Shift+L", run: () => setTimeout(() => appLock().then(A => A.lockNow()), 0) }]);
document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.code === "KeyL" && !e.defaultPrevented) { e.preventDefault(); appLock().then(A => A.lockNow()); } });
/* Hooks.ask("render:guard") (false: skip the render), then "render:before" / "render:after" first and last in the render, locked
   or not (js/i18n/languages.js: the language follows the settings, then the shell is translated), then "render:end", also
   after a skipped render (CONTRACT.md section 5). */
function render() { return RenderPass.pass(() => { // the render pass (js/core/core.js RenderPass) around every hook
  const g = {}; // g.error: a guard that failed, thrown before "render:end" as before
  if (Hooks.ask("render:guard", g)) renderNow(); else if (g.error) throw g.error;
  Hooks.emit("render:end");
}); }
/** One full render between render:before and render:after: unless the app is locked, density classes, sidebar, sync
 * label, tab bar, the view body (deferred while dragging or typing in it), the open drawer (unless typing in it),
 * alerts and the bulk bar. */
function renderNow() {
  Hooks.emit("render:before");
  if (!isLocked()) {
    if (document.body) {
      const dn = S.settings.density; const b = document.body.classList;
      b.toggle("dens-compact", dn === "compact"); b.toggle("dens-spacious", dn === "spacious"); b.toggle("dens-condensed", dn === "condensed");
      document.body.dataset.route = (S.search ? "search" : String(S.route || "").split(/[-/]/)[0]);
    }
    const seg = f => { try { f(); } catch (e) { console.error(e); } }; // a part that fails leaves the others (and Settings) drawn
    seg(renderSideSoon); seg(renderSync);
    if (typeof renderTabbar === "function") seg(renderTabbar);
    if (S.dragging || typingIn($("#viewBody"))) bodyDeferred = true; else seg(renderBody);
    const dr = $("#drawer"); if (S.openId && !dr.hidden && !typingIn(dr) && typeof renderDrawer === "function") seg(renderDrawer);
    if (typeof renderAlerts === "function") seg(renderAlerts);
    if (typeof renderBulkBar === "function") seg(renderBulkBar);
  }
  Hooks.emit("render:after");
}
/** The sync label in the shell: synced or opening (claude.ai db), on this device, local only, or opening. */
function renderSync() {
  const el = $("#sync"); if (!el) return;
  el.className = "sync " + (S.mode === "db" || S.mode === "device" ? "ok" : S.mode === "local" ? "local" : "");
  el.querySelector(".lbl").textContent = S.mode === "db" ? (S.ready ? L("shell.synced") : L("shell.openingLists")) : S.mode === "device" ? L("shell.device") : S.mode === "local" ? L("shell.local") : L("shell.opening");
}

/* ---------- area filter (Mindwtr: Selected → Excluded → Off; not applied to Inbox) ---------- */
function taskAreaId(t) { const p = S.projects[t.projectId]; return (p && p.areaId) || t.areaId || null; }
function areaFiltered(list) { return Layers.run("areaFiltered", areaFilteredBase, arguments, this); }
/** Filter tasks by the area chips (included / excluded areas, after the areas:filter pipe) and the OmniFocus-style
 * Focus; the Inbox is never filtered. */
function areaFilteredBase(list) {
  if (typeof focusScoped === "function" && S.route !== "inbox") list = focusScoped(list); // OmniFocus "Focus" on projects/areas (js/tasks/planning.js)
  const f = Pipes.run("areas:filter", S.ui.areaFilter || {}); const sel = Object.keys(f).filter(k => f[k] === "in"), exc = Object.keys(f).filter(k => f[k] === "out");
  if (!sel.length && !exc.length || S.route === "inbox") return list;
  return list.filter(t => { const a = taskAreaId(t) || "__none"; if (exc.includes(a)) return false; return !sel.length || sel.includes(a); });
}

/* ---------- sidebar ---------- */
function counts() { return RenderPass.outer("counts", () => { // js/core/render-perf.js memoises it within a pass
  const c = Engine.ctxOf(wallNow(), S.settings); const ts = areaFiltered(all()); const later = Engine.laterMap(S.projects, all());
  const r = { inbox: all().filter(t => t.status === "inbox").length, myday: 0, today: 0, important: 0, next: 0, waiting: 0, someday: 0, reference: 0, focus: 0, proj: {} };
  ts.forEach(t => {
    if (t.status === "reference") r.reference++;
    if (!isOpen(t)) return;
    if (VS(t, "myDay") === c.today) r.myday++;
    const held = Engine.isHeld(t, c, later); // js/tasks/outline.js: paused project / on-hold tag
    if (((t.due && dateOf(t.due) <= c.today) || Engine.plannedBy(t, c.today)) && t.status !== "someday" && t.status !== "reference" && !held) r.today++;
    if (t.starred) r.important++;
    if (Engine.isAvailable(t, c, later)) r.next++;
    if (t.status === "waiting") r.waiting++;
    if (t.status === "someday") r.someday++;
    if (VS(t, "focused") && Engine.startDayArrived(t, c) && !held) r.focus++;
    if (t.projectId) r.proj[t.projectId] = (r.proj[t.projectId] || 0) + 1;
  });
  return r;
}); }
/** A sidebar navigation button for route with label, icon and count (hot: highlighted); on overrides whether it is the
 * current page. */
function navBtn(route, label, icon, n, hot, on) {
  const active = on !== undefined ? on : S.route === route || (route === "calendar" && /^calendar-/.test(S.route || ""));
  return `<button class="nav ${active ? "on" : ""}" data-act="nav" data-route="${esc(route)}" ${active ? 'aria-current="page"' : ""}>${ic(icon)}<span class="t">${esc(label)}</span>${n ? `<span class="n ${hot ? "hot" : ""}">${esc(n)}</span>` : ""}</button>`;
}
/** A project's sidebar entry (draggable, with a twisty when it has sub-projects) followed, when expanded, by its
 * sub-projects at depth + 1. */
function projectNav(p, c, depth) {
  const kids = activeProjects().filter(x => x.parentId === p.id).sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || a.name.localeCompare(b.name));
  const open = S.ui.expanded["p-" + p.id] !== false;
  let h = `<div class="pnav" style="--depth:${depth}" draggable="true" data-proj-drag="${p.id}">${kids.length ? `<button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="p-${p.id}" aria-label="Show sub-projects">${ic("arrowr")}</button>` : `<span class="twisty"></span>`}<button class="nav ${S.route === "project-" + p.id ? "on" : ""}" data-act="nav" data-route="project-${p.id}"><span class="dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")}"></span><span class="t">${esc(p.name)}</span>${p.focused ? ic("focus", "i mini") : ""}${p.status !== "active" ? `<span class="n">${esc(p.status)}</span>` : c.proj[p.id] ? `<span class="n">${c.proj[p.id]}</span>` : ""}</button></div>`;
  if (open) kids.forEach(k => { h += projectNav(k, c, depth + 1); });
  return h;
}
const areaColor = id => { const a = areaById(id); return a && a.color; };
/* Sidebar entries that can be hidden from "Show in sidebar" (Settings → Appearance). Inbox and Projects always stay. */
const NAV_EXTRAS_ORDER = ["myday", "today", "upcoming", "important", "cycles", "modules", "habits", "worklog", "finish-day", "boards", "analytics", "stickies", "jira", "progress", "history", "trash", "people"];
/** Every sidebar item (route, label, icon, count, fixed or extra) and their groups: top, lists, smart lists, organize,
 * work (once a project uses workflow states) and extras. */
function navCatalog() {
  const c = counts(); const st = S.settings; const T = today();
  const reviewDue = !st.lastReview || diffDays(st.lastReview, T) >= 7;
  const trashN = Object.values(S.tasks).filter(t => t.deletedAt).length || "";
  const core = {
    inbox: { route: "inbox", label: L("nav.inbox"), icon: "inbox", n: c.inbox, hot: c.inbox > 0, fixed: true },
    focus: { route: "focus", label: L("nav.focus"), icon: "focus", n: c.focus },
    next: { route: "next", label: L("nav.next"), icon: "next", n: c.next },
    waiting: { route: "waiting", label: L("nav.waiting"), icon: "wait", n: c.waiting },
    someday: { route: "someday", label: L("nav.someday"), icon: "someday", n: c.someday },
    reference: { route: "reference", label: L("nav.reference"), icon: "ref", n: c.reference },
    projects: { route: "projects", label: L("nav.projects"), icon: "folder", n: activeProjects().filter(p => p.status === "active").length || "", fixed: true },
    contexts: { route: "contexts", label: L("nav.contexts"), icon: "at" },
    calendar: { route: "calendar", label: L("nav.calendar"), icon: "cal" },
    board: { route: "board", label: L("nav.board"), icon: "board" },
    review: { route: "review-home", label: L("nav.review"), icon: "review", n: reviewDue ? L("nav.reviewDue") : "", hot: reviewDue, on: ["review-home", "review", "daily"].includes(S.route) },
    myday: { route: "myday", label: L("nav.myday"), icon: "sun", n: c.myday },
    today: { route: "today", label: L("nav.today"), icon: "today", n: c.today },
    upcoming: { route: "upcoming", label: L("nav.upcoming"), icon: "upcoming" },
    important: { route: "important", label: L("nav.important"), icon: "star", n: c.important },
    progress: { route: "progress", label: L("nav.progress"), icon: "chart" },
    history: { route: "history", label: L("nav.history"), icon: "history" },
    trash: { route: "trash", label: L("nav.trash"), icon: "trash", n: trashN },
    people: { route: "people", label: L("nav.people"), icon: "people" },
  };
  // Every module-registered route (NAV_EXTRA, any group) lands in Extras.
  NAV_EXTRA.forEach(x => { if (!core[x.route] && lazyShown(x)) core[x.route] = { route: x.route, label: x.label, icon: x.icon, count: x.count, extra: true }; });
  const smart = smartNavKeys().filter(k => core[k]);
  // once a project uses workflow states, the work-tracking pages sit in an open "Work" group (not the folded Extras), so
  // the Notifications badge shows
  const work = Object.values(S.projects).some(p => p && !p.deletedAt && Array.isArray(p.states) && p.states.length) ? WORK_NAV.filter(k => core[k]) : [];
  const extras = NAV_EXTRAS_ORDER.filter(k => core[k]).concat(Object.keys(core).filter(k => core[k].extra && !NAV_EXTRAS_ORDER.includes(k))).filter(k => !smart.includes(k) && !work.includes(k));
  return { items: core, groups: { top: ["inbox", "focus"], lists: ["next", "waiting", "someday", "reference", "projects"], smart, organize: ["contexts", "calendar", "board", "review"], work, extras } };
}
/* "Smart lists" sidebar group (open by default): date and collection lists people look for first. Which lists it holds is a
   per-device choice (Settings → Appearance → Sidebar lists); the rest stay in Extras. */
const WORK_NAV = ["inbox-notifications", "epics", "initiatives", "drafts"];
const SMART_NAV_ALL = ["today", "tomorrow", "upcoming", "myday", "important", "planned", "all", "anytime", "forecast", "outline"];
const SMART_NAV_DEFAULT = ["today", "tomorrow", "upcoming", "myday", "important", "planned", "all", "forecast", "outline"];
const smartNavKeys = () => { const v = lpGet("smartNav", null); return Array.isArray(v) ? SMART_NAV_ALL.filter(k => v.includes(k)) : SMART_NAV_DEFAULT.slice(); };
const navHidden = () => lpGet("navHidden", []);
const navFolded = g => { const f = lpGet("navFolded", {}); return f[g] !== undefined ? f[g] : g === "extras"; };
/** The buttons of the listed sidebar items, leaving out hidden ones (fixed items always show) and the Today-model
 * alternatives not in use. */
function navItemsHTML(cat, keys) {
  const hid = navHidden().concat({ focus: ["myday", "today"], myday: ["focus", "today"], today: ["focus", "myday"] }[S.settings.todayModel] || []);
  return keys.filter(k => cat.items[k] && (cat.items[k].fixed || !hid.includes(k))).map(k => { const x = cat.items[k]; let n = x.n; if (x.count) { try { n = x.count(); } catch (e) { n = ""; } } return navBtn(x.route, x.label, x.icon, n, x.hot, x.on); }).join("");
}
/** A foldable sidebar group with its label, inner items and optional tool buttons; empty when it has neither. */
function navGroupHTML(id, label, inner, tools) {
  if (!inner && !tools) return "";
  const folded = navFolded(id);
  return `<div class="nav-group" data-nav-group="${id}"><div class="nav-label"><button class="nav-fold" data-act="nav-fold" data-v="${id}" aria-expanded="${!folded}"><svg class="i mini fold ${folded ? "" : "open"}" viewBox="0 0 24 24" aria-hidden="true">${ICONS.arrowr}</svg><span>${esc(label)}</span></button>${tools ? `<span>${tools}</span>` : ""}</div><div class="nav-items" ${folded ? "hidden" : ""}>${inner}</div></div>`;
}
/** Draw the sidebar (in a render pass): brand, Add task, the item groups, favourite and area-grouped projects, context
 * drop targets, saved filters, extras, the area switcher and Settings; then run the SIDE_AFTER callbacks. */
function renderSide() { return RenderPass.outer("side", () => RenderPass.pass(() => { // render-perf's sidebar layer, then the pass
  const c = counts(); const st = S.settings; const cat = navCatalog();
  let h = `<div class="brand"><svg viewBox="0 0 26 26" aria-hidden="true"><path d="M4 22 22 4M4 13l9 9M13 4l9 9M4 4l18 18M13 22 22 13M4 13 13 4"/><rect x="2.5" y="2.5" width="21" height="21" rx="4"/></svg><b>Trellis</b><button class="icon-btn side-close" data-act="menu" aria-label="${esc(L("nav.close"))}">${ic("x")}</button></div>`;
  h += `<button class="btn side-add" data-act="capture">${ic("plus")}${esc(L("nav.addTask"))}</button>`;
  h += `<div class="nav-group">${navItemsHTML(cat, cat.groups.top)}</div>`;
  h += navGroupHTML("lists", L("nav.lists"), navItemsHTML(cat, cat.groups.lists));
  h += navGroupHTML("smart", LX("nav.smart", "Smart lists"), navItemsHTML(cat, cat.groups.smart));
  const areas = visibleAreas(), sw = areaSw();
  const roots = activeProjects().filter(p => !p.parentId || !S.projects[p.parentId] || S.projects[p.parentId].deletedAt || S.projects[p.parentId].status === "archived");
  let ph = "";
  const favs = roots.filter(p => p.favorite).sort((x, y) => (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
  if (favs.length) ph += `<div class="area-name">${ic("star", "i mini")} ${esc(L("nav.favourites"))}</div>` + favs.map(p => projectNav(p, c, 0)).join("");
  areas.forEach(a => {
    const ps = roots.filter(p => p.areaId === a.id && !p.favorite).sort((x, y) => (y.focused - x.focused) || (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
    const f = (S.ui.areaFilter || {})[a.id];
    ph += `<div class="area-name area-drop" data-area-drop="${esc(a.id)}">${sw ? "" : `<button class="area-filter ${f || ""}" data-act="area-cycle" data-v="${esc(a.id)}" title="${esc(LX("ix.areaFilter", "Filter by area: selected → excluded → off"))}">${f === "in" ? ic("check", "i mini") : f === "out" ? ic("x", "i mini") : `<span class="dot" style="background:${esc(a.color || "var(--muted)")};margin:0"></span>`}</button>`}<button type="button" class="w12u-alink" data-act="nav" data-route="area-${esc(a.id)}" title="${esc(LX("w12u.openArea", "Open the area: its projects and pages"))}">${esc(a.name)}</button></div>` + ps.map(p => projectNav(p, c, 0)).join("");
  });
  const loose = roots.filter(p => (!p.areaId || !areaById(p.areaId)) && !p.favorite).sort((x, y) => (y.focused - x.focused) || (x.order ?? 1e9) - (y.order ?? 1e9) || x.name.localeCompare(y.name));
  if (loose.length) ph += `<div class="area-name area-drop" data-area-drop="">${areas.length ? esc(L("nav.noArea")) : ""}</div>` + loose.map(p => projectNav(p, c, 0)).join("");
  h += navGroupHTML("projects", L("nav.projects"), ph || `<div class="area-name">${esc(L("nav.noProjects"))}</div>`, `<button data-act="new-area" aria-label="${esc(L("nav.newArea"))}" title="${esc(L("nav.newArea"))}">${ic("area")}</button><button data-act="new-project" aria-label="${esc(L("nav.newProject"))}" title="${esc(L("nav.newProject"))}">${ic("plus")}</button>`);
  const dropCtx = allContexts();
  if (dropCtx.length) h += `<div class="nav-ctx-drops" aria-hidden="true"><div class="area-name">${esc(LX("nav.dropContext", "Drop on a context to add it"))}</div>${dropCtx.map(x => `<div class="nav ctx-drop" data-ctx-drop="${esc(x)}">${ic("at")}<span class="t">@${esc(x)}</span></div>`).join("")}</div>`;
  h += navGroupHTML("organize", L("nav.organize"), navItemsHTML(cat, cat.groups.organize));
  if (cat.groups.work.length) h += navGroupHTML("work", LX("nav.work", "Work"), navItemsHTML(cat, cat.groups.work));
  h += navGroupHTML("filters", L("nav.filters"), (st.filters || []).slice().sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.name.localeCompare(b.name)).map(f => navBtn("filter-" + f.id, filterLabel(f), f.favorite ? "star" : "filter", safeCount(f.query))).join(""), `<button data-act="new-filter" aria-label="${esc(L("nav.newFilter"))}" title="${esc(L("nav.newFilter"))}">${ic("plus")}</button>`);
  h += navGroupHTML("extras", L("nav.extras"), navItemsHTML(cat, cat.groups.extras));
  if (sw) h += `<div class="w13b-asw" data-w13b-asw="side">${w13h("aswHTML")}</div>`; else if ($(".top>.w13b-asw")) $(".top>.w13b-asw").remove();
  h += `<div class="side-foot">${navBtn("settings", L("nav.settings"), "gear", "", false, /^settings/.test(S.route))}</div>`;
  const side = $("#side"); side.innerHTML = h;
  SIDE_AFTER.forEach(f => { try { f(side); } catch (e) { console.error(e); } });
})); }
function safeCount(q) { try { return all().filter(compileFilter(q).test).length; } catch (e) { return ""; } }
/** Compile filter query q with Filter.compile against the current projects, visible areas, week start and filter mode;
 * matches everything when parse.js is missing. */
function compileFilter(q) {
  const projects = {}; Object.values(S.projects).forEach(p => { projects[p.id] = { name: p.name, parentId: p.parentId, inbox: p.inbox }; });
  const areas = {}; visibleAreas().forEach(a => { areas[a.id] = { name: a.name }; });
  if (typeof Filter === "undefined") return { test: () => true, errors: [] };
  return Filter.compile(q, { now: wallNow(), projects, areas, includeNulls: false, weekStart: calWeekStart(), mode: filterMode() });
}

/* ---------- task rows ---------- */
/** Exact date (and time) for hover titles next to relative labels such as "Thursday" (Mindwtr: exact date on hover). */
function fmtExact(s) {
  if (!s) return ""; const d = parseYmd(dateOf(s)), f = S.settings.dateFormat, c = fmtDateCal(dateOf(s), f ? 0 : { weekday: "short", year: "numeric", month: "short", day: "numeric" });
  const txt = c ? (f ? d.toLocaleDateString(undefined, { weekday: "short" }) + " " : "") + c : typeof fmtDateCustom === "function" && f ? fmtDateCustom(dateOf(s), true) : d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
  return txt + (String(s).length > 10 ? " " + fmtTime(String(s).slice(11, 16)) : "");
}
/** Deadline countdown (round 10, Things #26): a deadline chip also says "4 days left" or "2 days ago" with Choose how Trellis
 * works → "Show deadlines as days left" (dueCountdown; unset follows the Things look). */
function dueCountdown(t) {
  if (!t || !t.due || !isOpen(t) || !(S.settings.dueCountdown ?? S.settings.lookFeel === "things")) return ""; // C78b: any look
  const n = diffDays(today(), dateOf(t.due)); if (!n) return "";
  return ` <span class="th-left">${esc(n > 0 ? LX("tt.cdLeft", "{count, plural, one {# day left} other {# days left}}", { count: n }) : LX("tt.cdAgo", "{count, plural, one {# day ago} other {# days ago}}", { count: -n }))}</span>`;
}
/** A task row's meta chips: due (with the Things countdown), repeat, start, review, project, contexts, tags and the ROW_META extras. */
function rowMeta(t, o = {}) {
  const T = today(); const p = S.projects[t.projectId]; const meta = [];
  const overdue = isOpen(t) && t.due && dateOf(t.due) < T;
  if (t.due) meta.push(`<span class="m-due ${overdue ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}" title="${esc(LX("drawer.sum.due", "Due {when}", { when: fmtExact(t.due) }))}">${overdue ? ic("clock") : ic("today")}${fmtWhen(t.due)}${dueCountdown(t)}</span>`);
  if (t.recurrence) meta.push(`<span title="${esc(typeof Recur !== "undefined" ? Recur.describe(t.recurrence) : "Repeats")}">${ic("repeat")}</span>`);
  if (t.start && !Engine.startPassed(t, ctx())) meta.push(`<span title="${esc(LX("drawer.sum.start", "Starts {when}", { when: fmtExact(t.start) }))}">${ic("play")}${esc(LX("drawer.sum.start", "Starts {when}", { when: fmtWhen(t.start) }))}</span>`);
  if (t.reviewAt && isOpen(t)) meta.push(`<span class="${dateOf(t.reviewAt) <= T ? "m-today" : ""}">${ic("review")}Review ${fmtDate(t.reviewAt)}</span>`);
  const rems = activeReminderTimes(t).filter(x => x.at > nowStr());
  if (rems.length && isOpen(t)) meta.push(`<span title="${esc(LX("ix.lit.reminder", "Reminder"))}">${ic("bell")}${fmtWhen(rems[0].at)}${rems.length > 1 ? ` +${rems.length - 1}` : ""}</span>`);
  if (VS(t, "myDay") === T && S.route !== "myday") meta.push(`<span>${ic("sun")}My Day</span>`);
  if (t.assignee && !o.noPerson) meta.push(`<span>${ic("person")}${esc(t.assignee)}</span>`);
  (t.contexts || []).forEach(c => meta.push(`<span>@${esc(c)}</span>`));
  (t.tags || []).forEach(l => meta.push(`<span class="m-label" style="color:${esc(tagInk(l))};--tc:${esc(tagColor(l))}">#${esc(l)}</span>`)); // --tc: label pills (Vikunja look, js/settings/look-presets.js)
  if (t.priority && S.settings.priorities && t.priority >= (S.settings.minPriorityBadge || 1)) meta.push(`<span class="prio ${prioClass(t.priority)}">${esc(prioLabel(t.priority))}</span>`);
  if (t.estimate && S.settings.estimates !== false) meta.push(`<span>${ic("clock")}${fmtEst(t.estimate)}</span>`);
  if (t.energy) meta.push(`<span>${ic("bolt")}${esc(t.energy)}</span>`);
  if ((t.steps || []).length) { const d = t.steps.filter(s => s.done).length; meta.push(`<span class="${d === t.steps.length ? "m-today" : ""}">${ic("steps")}${d}/${t.steps.length}</span>`); }
  if (t.notes) meta.push(`<span>${ic("note")}</span>`);
  if ((t.attachments || []).length + (t.links || []).length) meta.push(`<span>${ic("clip")}${t.attachments.length + t.links.length}</span>`);
  if ((t.comments || []).length) meta.push(`<span>${ic("note")}${t.comments.length}</span>`);
  if ((t.pushCount || 0) >= 3) meta.push(`<span class="m-over" title="Postponed ${+t.pushCount} times">${ic("hourglass")}${+t.pushCount}</span>`);
  if (Engine.isBlocked(t, S.tasks)) meta.push(`<span class="m-over">${ic("lock")}Blocked</span>`);
  if (o.showStatus && t.status !== "done" && (o.showStatus === "all" || t.status !== "next")) meta.push(`<span>${esc(STATUS[t.status])}</span>`); // "all": Next too (review All tasks)
  if (t.cancelled) meta.push(`<span>Cancelled</span>`);
  if (p && !o.noProject) meta.push(`<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}${p.identifier && t.num ? ` <span class="mono">${esc(p.identifier)}-${esc(t.num)}</span>` : ""}</span>`);
  else if (p && p.identifier && t.num) meta.push(`<span class="mono m-ident">${esc(p.identifier)}-${esc(t.num)}</span>`); // the project's own list (VK-T26)
  ROW_META.forEach(fn => { try { const x = fn(t); if (x) meta.push(x); } catch (e) {} });
  if (o.extra) meta.push(o.extra);
  return meta;
}
/** List "Details" toggle (per view, per device): off → title plus the due date and project only. */
const curView = () => S.search ? "search" : String(S.route || "");
const detailsOn = (view = curView()) => lpGet("details:" + view, true) !== false;
/** A task row (through render-perf's windowing layer and the row:html pipe): pick box, check, title with crumb and meta
 * (full or compact by the details setting), row menu, Focus and Important toggles. o: depth, details, crumb, later,
 * actions, twisty, noProject … */
function rowHTML(t, o = {}) { const o0 = arguments[1]; return RenderPass.outer("row", () => { // render-perf's windowing layer (o0: the opts as passed)
  const full = o.details !== undefined ? o.details : detailsOn();
  const meta = full ? rowMeta(t, o) : compactMeta(t, o); const done = isDoneStatus(t), i = esc(t.id); // ids escaped too (CU-01)
  return Pipes.run("row:html", `<div class="row ${done ? "is-done" : ""} ${S.openId === t.id ? "sel" : ""} ${o.later ? "is-later" : ""} ${S.sel.has(t.id) ? "picked" : ""}" data-act="open" data-id="${i}"${o.depth ? ` data-depth="${o.depth}"` : ""}${liA(o.depth, o.ps, o.sz)} ${t.color || o.depth ? `style="${t.color ? `--tc:${esc(safeColor(t.color))};` : ""}${o.depth ? `--depth:${o.depth}` : ""}"` : ""} ${o.drag ? `draggable="true" data-drag-task="${i}"` : finePointer() ? `draggable="true" data-task-drag="${i}"` : ""}>
    ${S.sel.size ? `<input type="checkbox" class="pick" data-act="pick" data-id="${i}" ${S.sel.has(t.id) ? "checked" : ""} aria-label="${esc(I7("selectTask", "Select task"))}">` : ""}${o.twisty || ""}
    <button class="check ${prioClass(t.priority)}" data-act="toggle" data-id="${i}" aria-label="${done ? "Mark not done" : "Complete"}">${ic("check")}</button>
    <div class="row-main ${full ? "" : "compact"}"><div class="row-title">${o.crumb || ""}${t.color ? `<span class="tdot"></span>` : ""}${esc(t.title) || "<em>Untitled</em>"}${o.later ? ` <span class="later-tag">Later in sequence</span>` : ""}</div>${full && t.notes ? notesLineHTML(t.notes) : ""}${meta.length ? `<div class="row-meta">${meta.join("")}</div>` : ""}</div>
    ${o.actions || ""}<button type="button" class="row-acts" data-act="row-menu" data-id="${i}" aria-label="${esc(L("row.actions", { title: t.title || "" }))}">${esc(L("row.actionsShort"))}</button>
    ${t.status !== "reference" && !done ? `<button class="tog focus ${VS(t, "focused") ? "on" : ""}" data-act="focus" data-id="${i}" aria-label="Today's Focus" title="Today's Focus">${ic("focus")}</button>` : ""}
    <button class="tog star ${t.starred ? "on" : ""}" data-act="star" data-id="${i}" aria-label="Important" title="Important">${ic("star")}</button></div>`, t, o);
}, t, o0); }
/** Mindwtr Details toggle: the first non-empty description line, rendered as inline Markdown (links shown as text). */
/** The first line of a task's notes for a row with Details on: inline Markdown without web links; [[task:id|label]] /
 *  [[project:id|label]] show their label as an in-app link (Mindwtr 251; a missing target as plain text). */
function notesLineHTML(notes) {
  const line = String(notes).split(/\r?\n/).map(x => x.trim()).find(Boolean); if (!line) return "";
  const links = [];
  const txt = line.replace(/^#{1,6}\s+/, "").replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "").replace(/^\[[ xX]\]\s+/, "").replace(/^\d+[.)]\s+/, "").replace(/^>\s?/, "")
    .replace(/\[\[(task|project):([A-Za-z0-9_-]+)(?:\|([^\]]+))?\]\]/gi, (m, kind, id, label) => { links.push({ kind: kind.toLowerCase(), id, label }); return `\u0002${links.length - 1}\u0002`; });
  let html = typeof mdInline === "function" ? mdInline(txt).replace(/<a\b[^>]*>(.*?)<\/a>/g, "$1") : esc(txt);
  html = html.replace(/\u0002(\d+)\u0002/g, (m, i) => {
    const l = links[+i]; const o = l.kind === "task" ? S.tasks[l.id] : S.projects[l.id]; const label = esc(l.label || (o && (o.title || o.name)) || l.id);
    if (!o || o.deletedAt) return label;
    return l.kind === "task" ? `<a href="#" class="md-link" data-act="open" data-id="${esc(l.id)}">${label}</a>` : `<a href="#" class="md-link" data-act="nav" data-route="project-${esc(l.id)}">${label}</a>`;
  });
  return `<div class="row-desc">${html}</div>`;
}
/** The short meta of a compact row: due (overdue / today marked), repeat icon, the person waited on, project (unless
 * o.noProject) and o.extra. */
function compactMeta(t, o = {}) {
  const T = today(); const p = S.projects[t.projectId]; const meta = [];
  if (t.due) { const over = isOpen(t) && dateOf(t.due) < T; meta.push(`<span class="m-due ${over ? "m-over" : dateOf(t.due) === T ? "m-today" : ""}">${ic(over ? "clock" : "today")}${fmtWhen(t.due)}</span>`); }
  if (t.recurrence) meta.push(`<span>${ic("repeat")}</span>`);
  if (t.assignee && t.status === "waiting" && !o.noPerson) meta.push(`<span>${ic("person")}${esc(t.assignee)}</span>`);
  if (p && !o.noProject) meta.push(`<span><span class="dot" style="background:${esc(p.color || "var(--muted)")};margin:0;width:8px;height:8px"></span>${esc(p.name)}</span>`);
  if (o.extra) meta.push(o.extra);
  return meta;
}
/** A task row's list semantics: role listitem, aria-level (depth + 1) and its place among the rows of its level (i of n); "" without n (a row outside a list). */
const liA = (d, i, n) => n ? ` role="listitem" aria-level="${(d || 0) + 1}" aria-posinset="${i}" aria-setsize="${n}"` : "";
/** Number items per level for their list semantics: each item's [level (dep(x), capped at 6), place, its level's set]; a
 * shallower item ends the deeper levels' sets, so a set's length is its size once all are placed (js/tasks/outline.js
 * nestedRowsHTML, js/core/a11y.js relist). */
const liLevels = (a, dep, p = []) => a.map(x => { const d = Math.min(+dep(x) || 0, 6); p.length = d + 1; const s = p[d] ||= []; return [d, s.push(x), s]; });
/** A task list's accessible name from its heading's html, for an attribute: its text (tags dropped) without the count
 * badge (.n), on one line. */
const nameOf = h => String(h).replace(/<span class="n">[^<]*<\/span>|<[^>]*>/g, " ").replace(/\s+/g, " ").trim().replace(/"/g, "&quot;");
/** A task list's opening tag (.list plus cls, then attributes at). name: its heading's html (role list named after it);
 * 0, "" or left out: role list named after the page's title (its h1); false: a plain .list (no task rows in it). */
const listOpen = (name, cls, at = "") => { const n = nameOf(name || viewTitle); return `<div class="list${cls ? " " + cls : ""}"${at}${name === false ? "" : ` role="list"${n ? ` aria-label="${n}"` : ""}`}>`; };
/** A flat task list (no nesting): listOpen(name, cls), then each task's row with opts f(t, i) and its place in the list. */
const rowsList = (name, ts, f, cls) => listOpen(name, cls) + ts.map((t, i) => rowHTML(t, { ...f && f(t, i), ps: i + 1, sz: ts.length })).join("") + "</div>";
/** A flat list of a view's own task rows: listOpen(name, cls), then f(item) for each item (html that starts with the
 * row's "<div"), which gets the row's list semantics and place (liA). */
const flatList = (name, a, f, cls) => listOpen(name, cls) + a.map((x, i) => f(x).replace("<div", "<div" + liA(0, i + 1, a.length))).join("") + "</div>";
const listHTML = (ts, o, name) => listOpen(name) + nestedRowsHTML(ts, o) + "</div>"; // nestedRowsHTML: subtasks under parents (js/tasks/outline.js)
/** A list group with its title and rows (a twisty when it has a key; collapsed by S.ui.expanded or o.collapsed); empty
 * for no tasks unless o.always. */
function groupHTML(title, ts, o = {}) {
  if (!ts.length && !o.always) return "";
  const key = o.key; const collapsed = key && S.ui.expanded[key] === false || (key && o.collapsed && S.ui.expanded[key] !== true);
  return `<div class="group"><div class="group-h ${o.cls || ""}">${key ? `<button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" data-default="${o.collapsed ? "closed" : "open"}" aria-label="${esc(LX("ix.toggleGroup", "Toggle group"))}">${ic("arrowr")}</button>` : ""}${I7h(title)}<span class="n">${ts.length}</span>${o.right || ""}</div>${collapsed ? "" : ts.length ? listHTML(ts, o.rowOpts || o, I7h(title)) : (o.emptyText ? `<p class="muted pad">${I7h(o.emptyText)}</p>` : "")}</div>`;
}
/** The Show / Hide completed (count) button for list key; empty when nothing is done. */
function doneToggle(key, done, o) {
  if (!done.length) return "";
  const on = S.ui.showDone[key];
  return `<button class="more-toggle" data-act="show-done" data-v="${esc(key)}">${ic(on ? "x" : "done")}${esc(on ? LX("ix.hideDone", "Hide completed ({count})", { count: done.length }) : LX("ix.showDone", "Show completed ({count})", { count: done.length }))}</button>${on ? listHTML(done.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)), o) : ""}`;
}
function emptyHTML(icon, title, text) { return `<div class="empty">${ic(icon, "art i")}<h3>${I7h(title)}</h3><p>${I7h(text)}</p></div>`; }

/* ---------- route meta ---------- */
function routeMeta(route) { return Layers.run("routeMeta", routeMetaBase, arguments, this); }
/** The view description of a route (title, sub, quick-add defaults and placeholder, header actions, toolbar, headKey
 * …): from a registered ROUTES function first, else the built-in lists; null for an unknown route. */
function routeMetaBase(route) {
  for (const fn of ROUTES) { const m = fn(route); if (m) return m; }
  const T = today();
  const M = {
    inbox: { kind: "inbox", title: L("route.inbox.title"), sub: L("route.inbox.sub"), defaults: { status: "inbox" }, get placeholder() { return LX("ix.ph.inbox", "Capture a thought, task or idea…"); }, get actions() { return inboxActions(); }, toolbar: "inbox" },
    focus: { kind: "focus", title: L("route.focus.title"), sub: L("route.focus.sub"), defaults: { status: "next" }, get placeholder() { return LX("ix.ph.focus", "Add a next action"); }, toolbar: "focus",
      get actions() { return typeof focusActions === "function" ? focusActions() : ""; }, get headKey() { return typeof focusHeadKey === "function" ? focusHeadKey() : ""; } },
    myday: { kind: "myday", title: L("route.myday.title"), sub: calLong(T, { weekday: "long", month: "long", day: "numeric" }), defaults: { myDay: T, status: "next" }, get placeholder() { return LX("ix.ph.myday", "Add a task for today"); } },
    today: { kind: "today", title: L("route.today.title"), sub: L("route.today.sub"), get defaults() { return { due: today(), status: "next" }; }, get placeholder() { return LX("ix.ph.today", "Add a task due today"); } },
    upcoming: { kind: "upcoming", title: L("route.upcoming.title"), sub: L("route.upcoming.sub"), get defaults() { return { due: addDays(today(), 1), status: "next" }; }, get placeholder() { return LX("ix.ph.upcoming", "Add a task (defaults to tomorrow)"); } },
    important: { kind: "important", title: L("route.important.title"), sub: L("route.important.sub"), defaults: { starred: true, status: "next" }, get placeholder() { return LX("ix.ph.important", "Add an important task"); } },
    next: { kind: "next", title: L("route.next.title"), sub: L("route.next.sub"), defaults: { status: "next" }, get placeholder() { return LX("ix.ph.next", "Add a next action, e.g. Call Sam about quote @phone"); }, toolbar: "next",
      get actions() { return filtersPopHTML("next"); }, get headKey() { return filterKey("next"); } },
    waiting: { kind: "waiting", title: L("route.waiting.title"), sub: L("route.waiting.sub"), defaults: { status: "waiting" }, get placeholder() { return LX("ix.ph.waiting", "What are you waiting for?"); }, toolbar: "waiting" },
    someday: { kind: "someday", title: L("route.someday.title"), sub: L("route.someday.sub"), defaults: { status: "someday" }, get placeholder() { return LX("ix.ph.someday", "Add an idea for someday"); }, toolbar: "someday" },
    reference: { kind: "reference", title: L("route.reference.title"), sub: L("route.reference.sub"), defaults: { status: "reference" }, get placeholder() { return LX("ix.ph.reference", "Add reference material"); }, toolbar: "reference" },
    history: { kind: "history", title: L("route.history.title"), noQuickAdd: true, toolbar: "history" },
    trash: { kind: "trash", title: L("route.trash.title"), noQuickAdd: true },
    progress: { kind: "progress", title: L("route.progress.title"), noQuickAdd: true },
    contexts: { kind: "contexts", title: L("route.contexts.title"), noQuickAdd: true },
    people: { kind: "people", title: L("route.people.title"), noQuickAdd: true },
    board: { kind: "board", title: L("route.board.title"), sub: L("route.board.sub"), defaults: { status: "inbox" }, wide: true,
      get actions() { return typeof boardActions === "function" ? boardActions() : ""; }, get headKey() { return filterKey("board"); } },
    search: { kind: "search", title: L("route.search.title"), noQuickAdd: true, noHead: typeof searchHeadActions !== "function", get toolbar() { return typeof searchHeadActions === "function" ? "search" : undefined; },
      get actions() { return typeof searchHeadActions === "function" ? searchHeadActions() : ""; }, get headKey() { return filterKey("search") + "|" + S.search; } },
  };
  return M[route] || null;
}

/* ---------- head + quick add ---------- */
// "!" while the route has no meta yet: a page whose route a later script adds (js/tasks/todoist-ticktick-extras.js
// "tomorrow"), drawn while the library was still opening, got an empty head and kept it, its key being the same once
// the meta arrived (fixes-ui FX-01)
const headKeyOf = m => (S.search ? "search:" : "") + S.route + ":" + (m ? m.headKey || "" : "!") + ":" + (m && m.toolbar ? toolbarKey(m.toolbar) : "");
/** Draw the view header for route meta m: title, sub and actions, then the quick-add box with its preview and help
 * (keeping its text and focus across redraws); empty for noHead. */
function renderHead(m) {
  const vh = $("#viewHead");
  headKey = headKeyOf(m);
  $("#view").classList.toggle("wide", !!(m && m.wide));
  const tt = $("#topTitle"); if (tt) tt.textContent = m ? m.title || "" : "";
  const qaOld = $("#qa"); const qaVal = qaOld ? qaOld.value : ""; const qaFocus = qaOld && document.activeElement === qaOld;
  if (!m || m.noHead) { vh.innerHTML = ""; return; }
  const mode = S.settings.quickAddMode || "mindwtr";
  vh.innerHTML = `${m.customHead ? "" : `<div class="vh"><div class="vh-t"><h1>${esc(m.title)}</h1>${m.sub ? `<div class="sub ${m.subMono ? "mono" : ""}">${esc(m.sub)}</div>` : ""}</div><div class="vh-actions">${m.actions || ""}${m.toolbar ? listToolbarHTML(m.toolbar) : ""}</div></div>`}
    ${m.noQuickAdd ? "" : `<form class="qa" id="qaForm" autocomplete="off"><span class="plus">${ic("plus")}</span><textarea id="qa" rows="1" placeholder="${esc(m.placeholder || LX("ix.addTask", "Add a task"))}" aria-label="${esc(LX("ix.addTask", "Add a task"))}"></textarea><button type="button" class="icon-btn" data-act="qa-help" aria-label="${esc(LX("ix.qaSyntax", "Quick add syntax"))}" title="${esc(LX("ix.qaSyntaxStyle", "Quick add syntax ({mode} style)", { mode }))}"><span class="mono" style="font-size:13px;width:18px;text-align:center">?</span></button></form>
    <div class="qa-preview" id="qaPreview"></div>
    <div class="qa-help" id="qaHelp" ${S.ui.qaHelp ? "" : "hidden"}>${(typeof QuickAdd !== "undefined" ? QuickAdd.help(mode) : []).map(([a, b]) => `<div><code>${esc(a)}</code> ${esc(b)}</div>`).join("")}<div class="muted">${esc(I7("qaStyle", "Style:"))} <b>${esc(mode)}</b>. ${esc(I7("qaHelpKeys", "Change it in Settings. Enter adds the task, Shift+Enter adds it and keeps the destination, Ctrl/Cmd+Enter adds it and opens it. Paste several lines to add one task per line (Shift+Enter then adds a line); indent a line to make it a subtask."))}</div></div>`}`;
  const qa = $("#qa"); if (qa && qaVal) { qa.value = qaVal; if (qaFocus) qa.focus(); }
}
/** The quick-add parser options from the current state: token style, now, language, active projects with sections,
 * areas, people and the date settings. */
function qaOpts() {
  return { mode: S.settings.quickAddMode || "mindwtr", now: wallNow(), lang: typeof I18n !== "undefined" ? I18n.lang : "en", projects: activeProjects().map(p => ({ id: p.id, name: p.name, parentId: p.parentId || null, sections: (p.sections || []).map(x => ({ id: x.id, name: x.title || x.name || "" })) })), templates: (S.settings.templates || []).map(x => ({ id: x.id, name: x.name })), areas: visibleAreas().map(a => ({ id: a.id, name: a.name })),
    people: (S.settings.people || []).map(p => p.name), settings: { detectDates: S.settings.detectDates !== false, cleanDates: S.settings.cleanDates !== false, defaultDueTime: S.settings.defaultDueTime || null, weekStart: calWeekStart() }, plainDate: S.settings.plainDateMeans, repeatStrategy: S.settings.defaultRepeatStrategy, repeatMode: S.settings.defaultRepeatMode };
}
/* QA_LAYERS: fns(text, inner) → parsed, first pushed innermost; parseQuickBelow(fn, text): the layers pushed before fn
   (app/CONTRACT.md section 5). */
const QA_LAYERS = [];
function qaLayer(n, text) { return n > 0 ? QA_LAYERS[n - 1](text, s => qaLayer(n - 1, s)) : qaParse(text); }
function parseQuick(text) { return qaLayer(QA_LAYERS.length, text); }
const parseQuickBelow = (fn, text) => qaLayer(Math.max(0, QA_LAYERS.indexOf(fn)), text);
/** Parse quick-add text with QuickAdd (just the title when parse.js is missing); estimates are dropped while time
 * estimates are off. */
function qaParse(text) {
  const p = typeof QuickAdd !== "undefined" ? QuickAdd.parse(text, qaOpts()) : { title: text, contexts: [], tags: [], reminders: [], links: [], chips: [], warnings: [] };
  if (S.settings.estimates === false) { delete p.estimate; p.chips = (p.chips || []).filter(c => c.kind !== "estimate"); } // Time estimates feature off (Mindwtr)
  return p;
}
/** The chips (after the quickadd:chips pipe) and warnings of a parsed quick-add result as markup. */
function previewChips(p) {
  p = Pipes.run("quickadd:chips", p); // js/i18n/leftovers.js: chip labels in the UI language
  return (p.chips || []).map(ch => `<span class="chip">${esc(ch.label)}</span>`).join("") + (p.warnings || []).map(w => `<span class="chip warnchip">${esc(w)}</span>`).join("");
}
/** Turn a parse result into task fields merged over view defaults. */
function fieldsFromParsed(p, defaults = {}) {
  const f = Object.assign({}, defaults, { title: p.title });
  if (p.newProjectName) { const pr = createProject({ name: p.newProjectName.replace(/_/g, " ") }); f.projectId = pr.id; }
  ["projectId", "areaId", "priority", "energy", "estimate", "start", "due", "end", "reviewAt", "recurrence", "notes", "status", "focused", "starred"].forEach(k => { if (p[k] !== undefined) f[k] = p[k]; });
  ["planned", "sectionId"].forEach(k => { if (p[k] !== undefined) f[k] = p[k]; }); // quick-add /planned: ^date {deadline} and /section: (parse.js)
  if (p.assignee) f.assignee = ensurePerson(p.assignee);
  if (p.contexts && p.contexts.length) f.contexts = [...new Set([...(defaults.contexts || []), ...p.contexts.map(ensureContext)])];
  if (p.tags && p.tags.length) f.tags = [...new Set([...(defaults.tags || []), ...p.tags.map(ensureTag)])];
  if (p.links && p.links.length) f.links = p.links;
  if (p.reminders && p.reminders.length) f.reminders = p.reminders.map(r => Object.assign({ id: newId() }, r));
  if (p.myDay) f.myDay = today();
  if (f.recurrence && !f.recurrence.ends) f.recurrence.ends = { type: "never" };
  return Pipes.run("quickadd:fields", f, p, defaults); // time spent today, Todoist "* " titles, default times
}
function quickAdd(text, defaults = {}, opts = {}) { return Layers.run("quickAdd", quickAddBase, arguments, this); }
/** Add a task from quick-add text with its syntax (dates, #tags, several lines → several tasks). opts: silent (no toast),
 *  shared (text from a share or a trellis:// link: kept as the title, unparsed, while "Store shared text literally" is on, C08b). */
function quickAddBase(text, defaults = {}, opts = {}) {
  if (!text.trim()) return null;
  const literal = !!(opts.shared && S.settings.shareLiteral);
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!literal && lines.length > 1 && typeof QuickAdd !== "undefined") return batchAdd(text, defaults, opts);
  const p = literal ? { title: lines.join(" ").trim() } : parseQuick(text.trim());
  if ((p.templateId || p.templateName) && typeof applyQuickTemplate === "function") return applyQuickTemplate(p, defaults, opts); // /template:Name (js/tasks/templates.js)
  if (!p.title) p.title = text.trim();
  const t = createTask(fieldsFromParsed(p, defaults), { implicitStatus: !p.status });
  if (!opts.silent) toast(I7("t.Addedto", "Added to {v}", { v: whereLabel(t) }), () => purgeTask(t.id));
  // Taskwarrior round 3 (bug 8): a virtual-tag name (#OVERDUE, +OVERDUE) was left out; say why, as the tag editors do
  if (!opts.silent && globalThis.TW2 && TW2.refuseTag) (p.warnings || []).forEach(w => { const m = /^\+([A-Z]+) is a virtual tag/.exec(w); if (m) TW2.refuseTag(m[1]); });
  return t;
}
/** Add several tasks from pasted text, one per line, indented lines as subtasks of the line above; toasts with Undo
 * unless opts.silent. Returns the first task. */
function batchAdd(text, defaults, opts = {}) {
  const rows = QuickAdd.parseBatch(text, qaOpts());
  const stack = []; const made = [];
  rows.forEach(r => {
    if (!r.parsed.title) r.parsed.title = r.line.trim();
    if (S.settings.estimates === false) delete r.parsed.estimate;
    const t = createTask(fieldsFromParsed(r.parsed, defaults), { implicitStatus: !r.parsed.status });
    while (stack.length && stack[stack.length - 1].depth >= r.depth) stack.pop();
    if (stack.length) relateTasks(stack[stack.length - 1].id, t.id, "subtask");
    stack.push({ id: t.id, depth: r.depth }); made.push(t);
  });
  if (!opts.silent) toast(I7("t.Addedtask", "{count, plural, one {Added # task} other {Added # tasks}}", { count: made.length }), () => made.forEach(t => purgeTask(t.id)));
  return made[0];
}
function whereLabel(t) { return t.status === "inbox" ? "Inbox" : t.projectId && S.projects[t.projectId] ? S.projects[t.projectId].name : STATUS[t.status]; }

/* ---------- body ---------- */
function renderBody() { return RenderPass.outer("body", () => RenderPass.pass(() => { // render-perf's windowing layer, then the pass
  const g = {}; if (!Hooks.ask("body:guard", g)) { if (g.error) throw g.error; return; } // g.error: a guard that failed; before withoutRender's check, as js/projects/workspaces.js's guard was
  if (renderOff || isLocked()) return; // withoutRender (js/core/render-perf.js's body layer checks it first, before the pass)
  bodyDeferred = false;
  const vb = $("#viewBody");
  const m = routeMeta(S.search ? "search" : S.route); viewTitle = esc(m && m.title || "");
  if (headKeyOf(m) !== headKey) renderHead(m);
  if (!S.ready) { vb.innerHTML = S.loadError ? `<div class="banner">Couldn't reach your saved tasks. Check your connection, then reopen this page.</div>` : `<div class="empty"><p>Opening your lists…</p></div>`; return; }
  // Routes registered by scripts that load after main.js (e.g. #calendar-week-<date>, #tomorrow) are unknown while the page
  // is still parsing: wait for the rest of the scripts instead of falling back to Focus (bookmarked / reloaded URLs).
  if (!m && document.readyState === "loading") { vb.innerHTML = `<div class="empty"><p>Opening your lists…</p></div>`; if (!S._routeWait) { S._routeWait = true; document.addEventListener("DOMContentLoaded", () => { S._routeWait = false; headKey = null; render(); }, { once: true }); } return; }
  if (!m) { const home = S.settings.homeRoute; go(home && home !== S.route && routeMeta(home) ? home : "focus"); return; }
  let h = "";
  if (S.mode === "local" && !S.ui.bannerHidden) h += `<div class="banner local-banner"><span>${esc(L("shell.localBanner"))}</span><button type="button" class="icon-btn sm" data-act="banner-hide" aria-label="${esc(L("shell.hideBanner"))}" title="${esc(L("shell.hideBanner"))}">${ic("x")}</button></div>`;
  const fn = BODY[m.kind];
  h += fn ? fn(m) : `<p class="muted">This view is loading.</p>`;
  if (Hooks.ask("body:draw", { vb, html: h, meta: m })) vb.innerHTML = h; // a "body:draw" listener that returns false drew it itself (js/settings/settings-page.js: only the changed Settings sections)
  AFTER.concat(AFTER_LAST).forEach(f => { try { f(m); } catch (e) { console.error(e); } });
})); }
/** The empty-library callout (load examples or open getting started); empty once there are tasks or projects. */
function onboarding() {
  if (Object.keys(S.tasks).length || Object.keys(S.projects).length) return "";
  return `<div class="callout" style="margin-top:18px"><p><b>${esc(I7("emptyLists", "Your lists are empty."))}</b> ${esc(I7("emptyListsSub", "Type in the box above to capture your first task, or load a few example tasks to see how everything fits together."))}</p><p class="muted">${esc(I7("qaTokens", "Quick add understands tokens, for example"))} <code>Call Sam @phone #errands +Groceries /due:friday</code>: <code>@</code> ${esc(I7("qaTokCtx", "context,"))} <code>#</code> ${esc(I7("qaTokTag", "tag,"))} <code>+</code> ${esc(I7("qaTokProj", "project,"))} <code>!</code> ${esc(I7("qaTokArea", "area,"))} <code>%</code> ${esc(I7("qaTokPerson", "person. Change the style in Settings → Quick add."))}</p><div class="row-btns" style="justify-content:flex-start"><button class="btn primary" data-act="examples">${esc(I7("loadExamples", "Load example tasks"))}</button>${ACT["getting-started"] ? `<button class="btn" data-act="getting-started">${esc(I7("gettingStarted", "Start with a Getting Started project"))}</button>` : ""}</div></div>`;
}

/* ---------- list views ---------- */
/** Drop tasks paused by an on-hold/someday project or an on-hold tag (Engine.isHeld). */
function heldOut(list) { const c = ctx(); const later = Engine.laterMap(S.projects, all()); return list.filter(t => !Engine.isHeld(t, c, later)); }
/** The default task order: open before done, higher priority, earlier due (none last), then creation time. */
const byDefault = (a, b) => isDoneStatus(a) - isDoneStatus(b) || (b.priority || 0) - (a.priority || 0) || (a.due || "9999").localeCompare(b.due || "9999") || (a.createdAt || 0) - (b.createdAt || 0);
BODY.inbox = m => {
  const created = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
  const ts = sortedFor("inbox", all().filter(t => t.status === "inbox"), created);
  const back = Engine.clarifyQueue(all(), ctx()).filter(t => t.status === "someday");
  const session = all().filter(t => (S.sessionDone || []).includes(t.id) && isDoneStatus(t)); // reopened tasks leave the recap
  const zero = emptyHTML("inbox", I7("inboxZero", "Inbox zero"), I7("inboxZeroSub", "Nothing waiting to be clarified. Capture anything on your mind above, or run a Mind Sweep."));
  let h = toolbarList("inbox", ts, { native: created, empty: zero }) ?? (ts.length ? listHTML(ts) : zero);
  if (back.length) h += groupHTML("Back to clarify", back, { rowOpts: { showStatus: true } });
  if (session.length) h += groupHTML("Completed in this session", session, { key: "inbox-session", collapsed: true });
  return h + onboarding();
};
bodyLayers("inbox");
/** The Inbox header buttons: Mind sweep, Paste list (AI-assisted when available) and Process. */
const inboxActions = () => `<button class="btn sm" data-act="mindsweep">${ic("sweep")}Mind sweep</button><button class="btn sm" data-act="braindump">${ic(CAP.sample && aiOn() ? "spark" : "list")}Paste list</button><button class="btn sm primary" data-act="process">${ic("arrowr")}Process inbox</button>`;
BODY.myday = () => {
  const T = today(); const ts = areaFiltered(all()).filter(t => VS(t, "myDay") === T);
  const open = ts.filter(isOpen).sort(byDefault), done = ts.filter(t => !isOpen(t));
  const sugg = areaFiltered(all()).filter(t => isOpen(t) && VS(t, "myDay") !== T && (t.status === "next" || t.status === "inbox") && ((t.due && dateOf(t.due) <= addDays(T, 1)) || t.starred || t.priority >= 4)).sort(byDefault).slice(0, 6);
  let h = open.length ? listHTML(open) : emptyHTML("sun", I7("planDay", "Plan your day"), I7("planDaySub", "Add a few tasks you want to finish today. My Day starts fresh every morning."));
  h += doneToggle("myday", done);
  h += groupHTML("Suggestions", sugg, { rowOpts: t => ({ actions: `<button class="btn sm" data-act="myday-add" data-id="${t.id}">${ic("plus")}My Day</button>` }) });
  return h + onboarding();
};
BODY.today = () => {
  const T = today(); const blk = Engine.laterMap(S.projects, all()).blocked; // a task with an open "Blocked by" task waits in Blocked (js/taskwarrior/taskwarrior.js)
  const ts = heldOut(areaFiltered(all()).filter(t => t.due && dateOf(t.due) <= T && !["someday", "reference"].includes(t.status) && !blk.has(t.id)));
  const eve = typeof eveningList === "function" ? eveningList() : []; const notEve = t => !eve.includes(t); // Things "This Evening" (js/tasks/planning.js)
  const pod = (typeof plannedOverdueTasks === "function" ? plannedOverdueTasks() : []).filter(notEve); // past planned dates as overdue (js/tasks/planned-overdue.js)
  const plan = (typeof plannedTodayList === "function" ? plannedTodayList() : []).filter(t => notEve(t) && !pod.includes(t));
  const over = ts.filter(t => isOpen(t) && dateOf(t.due) < T && notEve(t)).concat(pod).sort(byDefault), tod = ts.filter(t => isOpen(t) && dateOf(t.due) === T && notEve(t)).sort((a, b) => (a.due || "").localeCompare(b.due || "") || byDefault(a, b));
  const done = all().filter(t => t.status === "done" && t.completedAt && ymd(new Date(t.completedAt)) === T && t.due && dateOf(t.due) <= T);
  let h = groupHTML(esc(LX("ix.overdue", "Overdue")), over, { cls: "overdue" }) + groupHTML(`${esc(LX("ix.today", "Today"))} <span class="n">${calLong(T, { weekday: "short", month: "short", day: "numeric" })}</span>`, tod);
  h += groupHTML(esc(LX("today.planned", "Planned for today")), plan, { key: "today-planned" });
  h += groupHTML(`${ic("moon")}${esc(LX("today.evening", "This Evening"))}`, eve, { key: "today-evening", cls: "evening" });
  if (!over.length && !tod.length && !plan.length && !eve.length) h += emptyHTML("today", I7("nothingToday", "Nothing due today"), I7("nothingTodaySub", "Enjoy the space, or pick something from Next Actions."));
  return h + doneToggle("today", done) + onboarding();
};
/** Things Upcoming past the day range (round 10, Things #4): the open tasks whose Upcoming day falls after `end`, grouped
 *  like Things: up to four week groups ("Week of Dec 14", the first one starting the day after `end`), then one group per
 *  calendar month ("Rest of January" when it starts mid-month, else "February 2027") for a year, then "Later". */
function upcomingLaterHTML(ts, end, upDay) {
  const later = ts.map(t => [t, upDay(t)]).filter(([, d]) => d && d > end).sort((a, b) => a[1].localeCompare(b[1]) || byDefault(a[0], b[0]));
  if (!later.length) return "";
  const ws = calWeekStart(); const groups = []; let from = addDays(end, 1);
  for (let i = 0; i < 4; i++) { const to = addDays(from, 6 - ((parseYmd(from).getDay() - ws + 7) % 7)); groups.push({ from, to, label: LX("r10v.weekOf", "Week of {date}", { date: calLong(from, { month: "short", day: "numeric" }) }), key: "w" }); from = addDays(to, 1); }
  for (let i = 0; i < 12; i++) {
    const d = parseYmd(from); const last = ymd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const month = calLong(from, { month: "long" }), my = calLong(from, { month: "long", year: "numeric" });
    groups.push({ from, to: last, label: d.getDate() === 1 ? my : LX("r10v.restOf", "Rest of {month}", { month }), key: "m" }); from = addDays(last, 1);
  }
  groups.push({ from, to: "9999-12-31", label: LX("r10v.later", "Later"), key: "l" });
  return groups.map(g => { const list = later.filter(([, d]) => d >= g.from && d <= g.to).map(([t]) => t); const h = groupHTML(esc(g.label), list); return h ? h.replace('<div class="group">', `<div class="group up-later up-later-${g.key}" data-up-from="${g.from}">`) : ""; }).join("");
}
/* Vikunja Upcoming: date range (default today → +7 days) with "show overdue" and "show tasks without dates" */
BODY.upcoming = () => {
  const u = S.ui.upcoming; const T = today(); const rs = (typeof upRange === "function" && upRange()) || { from: T, to: addDays(T, u.days) }; const end = rs.to; // custom range: js/tasks/cross-tool-extras.js
  const ts = heldOut(areaFiltered(all()).filter(isOpen).filter(t => t.status !== "reference"));
  const upDay = t => typeof upcomingDay === "function" ? upcomingDay(t, T) : (t.due ? dateOf(t.due) : null); // planned day or due day (js/tasks/outline.js)
  const inRange = ts.filter(t => { const k = upDay(t); return k && k >= rs.from && k <= end; });
  const laterOn = !(u.from || u.to) && (u.later ?? S.settings.lookFeel === "things"); // Things: weeks and months after the days (on by default in the Things look)
  let h = `<div class="filters"><span class="lbl">${esc(LX("ix.show", "Show"))}</span>${[7, 14, 30].map(d => `<button class="chip btnchip ${u.days === d ? "on" : ""}" data-act="up-days" data-v="${d}">${esc(LX("ix.nextDays", "Next {count} days", { count: d }))}</button>`).join("")}<label class="chip btnchip ${u.overdue ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="overdue" ${u.overdue ? "checked" : ""} hidden>${esc(LX("ix.overdue", "Overdue"))}</label><label class="chip btnchip ${u.undated ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="undated" ${u.undated ? "checked" : ""} hidden>${esc(LX("ix.withoutDates", "Without dates"))}</label>${!(u.from || u.to) ? `<label class="chip btnchip ${laterOn ? "on" : ""}"><input type="checkbox" data-act="up-flag" data-v="later" ${laterOn ? "checked" : ""} hidden>${esc(LX("r10v.laterChip", "Later"))}</label>` : ""}${typeof upRangeHTML === "function" ? upRangeHTML() : ""}</div>`;
  if (u.overdue) h += groupHTML(esc(LX("ix.overdue", "Overdue")), ts.filter(t => (t.due && dateOf(t.due) < T) || (typeof isPlannedOverdue === "function" && isPlannedOverdue(t))).sort(byDefault), { cls: "overdue" });
  const reps = typeof upcomingRepeats === "function" ? upcomingRepeats(ts, rs.from, end, upDay) : {}; // future repeats (js/tasks/planning.js)
  for (let d = rs.from; d <= end; d = addDays(d, 1)) { const g = inRange.filter(t => upDay(t) === d).sort((a, b) => (a.due || "").localeCompare(b.due || "")); const ev = typeof calEventsDayHTML === "function" ? calEventsDayHTML(d) : ""; const rp = reps[d] || ""; let gh = groupHTML(`${fmtDate(d)} <span class="n">${calLong(d, { weekday: "short", month: "short", day: "numeric" })}</span>`, g, ev || rp ? { always: true } : d < addDays(rs.from, 14) ? { always: true, emptyText: esc(LX("up.emptyDay", "Nothing planned. Drop a task here.")) } : {}); if (gh) gh = gh.replace('<div class="group">', `<div class="group up-day" data-tt-day="${d}">`); if (rp) gh = gh.replace(/<\/div>$/, rp + "</div>"); h += ev ? gh.replace("</div>", "</div>" + ev) : gh; } // ev: read-only calendar events (js/tasks/cross-tool-extras.js)
  const laterH = laterOn ? upcomingLaterHTML(ts, end, upDay) : ""; h += laterH; // weeks, then months
  if (u.undated) h += groupHTML(esc(LX("ix.withoutDue", "Without a due date")), ts.filter(t => !t.due && !t.planned).sort(byDefault), { key: "up-undated" });
  if (!inRange.length && !laterH) h += `<p class="muted">${esc(I7("nothingNextDays", "Nothing due in the next {n} days.", { n: u.days }))}</p>`;
  return h + onboarding();
};
bodyLayers("today", "upcoming");
BODY.important = () => { const ts = areaFiltered(all()).filter(t => t.starred); return (ts.filter(isOpen).length ? listHTML(ts.filter(isOpen).sort(byDefault), { showStatus: true }) : emptyHTML("star", I7("noImportant", "No important tasks"), I7("noImportantSub", "Tap the star on any task to see it here."))) + doneToggle("important", ts.filter(t => !isOpen(t))); };

/* ---------- shared task filters (Focus, Next and Board): contexts and tags include/exclude, energy, time, project, area ----------
   Mindwtr: filter selections are shared across the task lists (Focus + Next share S.ui.nextFilter); Board keeps its own. */
function contextMatch(t, sel) { return (t.contexts || []).some(c => c === sel || c.startsWith(sel + "/")); }
function filterState(scope) { return Layers.run("filterState", filterStateBase, arguments, this); }
/** The filter state of a scope: search and board get their defaults filled in; others share S.ui.nextFilter (with ctx
 * and tags lists ensured). */
function filterStateBase(scope) {
  if (scope === "search") { S.ui.searchFilter = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], project: "", area: "", due: "", q: "", status: [], scope: "all", loc: "", incDone: false, incArch: false }, S.ui.searchFilter || {}); return S.ui.searchFilter; } // Mindwtr search Filters panel (js/views/view-options.js)
  if (scope === "board") { S.ui.boardFilter = Object.assign({ ctx: [], ctxMode: "any", noContext: false, tags: [], project: "", area: "", due: "", q: "" }, S.ui.boardFilter || {}); return S.ui.boardFilter; }
  const f = S.ui.nextFilter; if (!f.tags) f.tags = []; if (!f.ctx) f.ctx = []; return f;
}
/** Apply a filter state to tasks: contexts (any / all, excluded, none), tags in / out, energy, time, project, priority,
 * due range, area and words in title, notes or assignee. */
function applyNextFilters(list, f = filterState("next")) {
  const inc = f.ctx.filter(x => x.mode === "in").map(x => x.v), exc = f.ctx.filter(x => x.mode === "out").map(x => x.v);
  const tin = (f.tags || []).filter(x => x.mode === "in").map(x => x.v), tout = (f.tags || []).filter(x => x.mode === "out").map(x => x.v);
  if (f.noContext) list = list.filter(t => !(t.contexts || []).length);
  if (inc.length) list = list.filter(t => f.ctxMode === "all" ? inc.every(c => contextMatch(t, c)) : inc.some(c => contextMatch(t, c)));
  if (exc.length) list = list.filter(t => !exc.some(c => contextMatch(t, c)));
  if (tin.length) list = list.filter(t => tin.every(g => (t.tags || []).includes(g)));
  if (tout.length) list = list.filter(t => !tout.some(g => (t.tags || []).includes(g)));
  if (f.energy) { const order = { low: 1, medium: 2, high: 3 }; list = list.filter(t => !t.energy || order[t.energy] <= order[f.energy]); }
  if (f.time) list = list.filter(t => (f.time === "none" ? !t.estimate : t.estimate && t.estimate <= f.time));
  if (f.project) list = list.filter(t => f.project === "__none" ? !t.projectId : t.projectId === f.project);
  if ((f.prio || []).length) list = list.filter(t => f.prio.includes(t.priority || 0));
  if (f.due) { const T = today(), ws = calWeekStart(), wk = addDays(T, 6 - ((parseYmd(T).getDay() - ws + 7) % 7)); list = list.filter(t => { const d = t.due ? dateOf(t.due) : null; return f.due === "none" ? !d : !!d && (f.due === "overdue" ? d < T : f.due === "today" ? d === T : d >= T && d <= wk); }); }
  if (f.area) list = list.filter(t => f.area === "__none" ? !taskAreaId(t) : taskAreaId(t) === f.area);
  if (f.q) { const w = f.q.toLowerCase().split(/\s+/).filter(Boolean); list = list.filter(t => { const s = (t.title + " " + (t.notes || "") + " " + (t.assignee || "")).toLowerCase(); return w.every(x => s.includes(x)); }); }
  return list;
}
function activeFilterCount(scope) { return Layers.run("activeFilterCount", activeFilterCountBase, arguments, this); }
/** How many filters are set in a scope's filter state (for the filter button's badge). */
function activeFilterCountBase(scope) {
  const f = filterState(scope);
  return f.ctx.length + (f.noContext ? 1 : 0) + (f.tags || []).length + (f.energy ? 1 : 0) + (f.time ? 1 : 0) + (f.project ? 1 : 0) + (f.area ? 1 : 0) + ((f.prio || []).length ? 1 : 0) + (f.due ? 1 : 0) + (scope === "focus" && (S.ui.focusRange || "any") !== "any" ? 1 : 0) + (scope === "search" && typeof searchExtraCount === "function" ? searchExtraCount(f) : 0);
}
/** A key of a scope's filter state (without the words) and open popover, for redrawing the header only when it changed. */
const filterKey = scope => JSON.stringify([Object.assign({}, filterState(scope), { q: undefined }), S.ui.fpop === scope, scope === "focus" ? [S.ui.focusRange, S.ui.focusSaved, (S.settings.focusFilters || []).length] : 0]);
/** The filter popover of a scope: context and tag chips (in / out), any / all, energy, time, project, area, priority
 * and due choices (Focus scopes also its saved filters). */
function filterBodyHTML(scope) {
  const f = filterState(scope); const used = allContexts(); const tags = allTags();
  const tri = (act, x, label, cur) => `<button type="button" class="chip btnchip ${cur ? (cur.mode === "in" ? "on" : "excl") : ""}" data-act="${act}" data-v="${esc(x)}" title="${esc(L("filters.triHint"))}" aria-pressed="${cur ? (cur.mode === "in" ? "true" : "mixed") : "false"}">${esc(label)}</button>`;
  let h = `<div class="fp-sec"><div class="fp-h">${esc(L("filters.contexts"))}</div><div class="fp-chips">${used.map(c => tri("ctx-cycle", c, "@" + c, f.ctx.find(x => x.v === c))).join("")}<button type="button" class="chip btnchip ${f.noContext ? "on" : ""}" data-act="no-ctx">${esc(L("filters.noContext"))}</button>
    ${f.ctx.filter(x => x.mode === "in").length > 1 ? `<span class="seg sm">${["any", "all"].map(m => `<button type="button" class="${f.ctxMode === m ? "on" : ""}" data-act="ctx-mode" data-v="${m}">${m === "any" ? "Any" : "All"}</button>`).join("")}</span>` : ""}</div></div>`;
  if (tags.length) h += `<div class="fp-sec"><div class="fp-h">${esc(L("filters.tags"))}</div><div class="fp-chips">${tags.map(g => tri("tag-cycle", g, "#" + g, (f.tags || []).find(x => x.v === g))).join("")}</div></div>`;
  if (scope !== "board") h += `<div class="fp-sec"><div class="fp-h">${esc(L("filters.energy"))}</div><div class="fp-chips">${["low", "medium", "high"].map(e => `<button type="button" class="chip btnchip ${f.energy === e ? "on" : ""}" data-act="nf" data-k="energy" data-v="${e}">${ic("bolt")}${e}</button>`).join("")}</div></div>
    <div class="fp-sec"><div class="fp-h">${esc(L("filters.time"))}</div><div class="fp-chips">${[15, 30, 60].map(v => `<button type="button" class="chip btnchip ${f.time === v ? "on" : ""}" data-act="nf" data-k="time" data-v="${v}">≤ ${fmtEst(v)}</button>`).join("")}${S.settings.estimates === false ? "" : `<button type="button" class="chip btnchip ${f.time === "none" ? "on" : ""}" data-act="nf" data-k="time" data-v="none">${esc(LX("w13b.noEst", "No estimate"))}</button>`}</div></div>`;
  const projSel = `<label class="lbl">${esc(L("filters.project"))}<select class="ctl sm" data-act-change="f-project"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.project === "__none" ? "selected" : ""}>${esc(L("filters.noProject"))}</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${f.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>`;
  const wide = scope === "board" || scope === "search";
  if (!wide) {
    // Mindwtr saved Focus filters cover projects and priority too.
    h += `<div class="fp-sec fp-grid fp-proj">${projSel}</div>`;
    if (S.settings.priorities !== false && typeof prioChoices === "function") h += `<div class="fp-sec"><div class="fp-h">${esc(LX("filters.priority", "Priority"))}</div><div class="fp-chips fp-prio">${prioChoices().filter(([v]) => v > 0).map(([v, l]) => `<button type="button" class="chip btnchip ${(f.prio || []).includes(v) ? "on" : ""}" data-act="f-prio" data-v="${v}" aria-pressed="${(f.prio || []).includes(v)}">${esc(l)}</button>`).join("")}</div></div>`;
  }
  if (wide) h += `<div class="fp-sec"><div class="fp-h">${esc(LX("filters.due", "Due date"))}</div><div class="fp-chips fp-due">${[["overdue", "Overdue"], ["today", "Today"], ["week", "This week"], ["none", "No due date"]].map(([v, l]) => `<button type="button" class="chip btnchip ${f.due === v ? "on" : ""}" data-act="f-due" data-v="${v}" aria-pressed="${f.due === v}">${esc(LX("filters.due." + v, l))}</button>`).join("")}</div></div>`;
  if (wide) h += `<div class="fp-sec fp-grid"><label class="lbl">${esc(L("filters.project"))}<select class="ctl sm" data-act-change="f-project"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.project === "__none" ? "selected" : ""}>${esc(L("filters.noProject"))}</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${f.project === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
    <label class="lbl">${esc(L("filters.area"))}<select class="ctl sm" data-act-change="f-area"><option value="">${esc(L("filters.any"))}</option><option value="__none" ${f.area === "__none" ? "selected" : ""}>${esc(L("filters.noArea"))}</option>${visibleAreas().map(a => `<option value="${esc(a.id)}" ${f.area === a.id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label></div>`;
  return h;
}
/** Filters button + popover. `extra` (Focus) adds saved filters and the date range. */
function filtersPopHTML(scope, extra = {}) {
  const n = activeFilterCount(scope); const open = S.ui.fpop === scope;
  return `<span class="pop-wrap" data-fscope="${scope}"><button type="button" class="btn sm ${n ? "on" : ""}" data-act="fpop" data-v="${scope}" aria-expanded="${open}" aria-haspopup="true">${ic("filter")}${esc(L("filters.button"))}${n ? `<span class="badge">${n}</span>` : ""}</button>
    ${open ? `<div class="pop fpop" role="dialog" aria-label="${esc(L("filters.button"))}"><div class="fp-top"><b>${esc(L("filters.button"))}</b><span class="sp"></span>${n ? `<button type="button" class="btn sm" data-act="f-clear">${esc(L("filters.clear"))}</button>` : ""}<button type="button" class="icon-btn" data-act="fpop" data-v="${scope}" aria-label="${esc(L("common.close"))}">${ic("x")}</button></div>${extra.top || ""}${filterBodyHTML(scope)}${extra.bottom || ""}</div>` : ""}</span>`;
}
/** Group tasks by context, tag, project, area, energy, priority or completion date (Today, Yesterday, Previous 7 days,
 * then by month); tasks with none go last. Returns [{key, label, items}]. */
function groupBy(list, how) {
  const groups = new Map(); const add = (k, label, t) => { if (!groups.has(k)) groups.set(k, { key: k, label, items: [] }); groups.get(k).items.push(t); };
  const T = today();
  list.forEach(t => {
    if (how === "context") { const cs = (t.contexts || []).length ? t.contexts : [null]; cs.forEach(c => add(c || "~", c ? "@" + c : "No context", t)); }
    else if (how === "tag") { const cs = (t.tags || []).length ? t.tags : [null]; cs.forEach(c => add(c || "~", c ? "#" + c : I7("noTag", "No tag"), t)); }
    else if (how === "project") { const p = S.projects[t.projectId]; add(p ? p.id : "~", p ? p.name : I7("noProject", "No project"), t); }
    else if (how === "area") { const a = areaById(taskAreaId(t)); add(a ? a.id : "~", a ? a.name : I7("noArea", "No area"), t); }
    else if (how === "energy") add(t.energy || "~", t.energy ? I7("energyGroup", "{level} energy", { level: t.energy === "low" ? I7("enLow", "Low") : t.energy === "high" ? I7("enHigh", "High") : t.energy === "medium" ? I7("enMed", "Medium") : t.energy }) : I7("noEnergy", "No energy set"), t);
    else if (how === "priority") add(String(9 - (t.priority || 0)), t.priority ? prioLabel(t.priority) : I7("noPrio", "No priority"), t);
    else if (how === "completed") {
      if (!t.completedAt) { add("~", I7("notCompleted", "Not completed"), t); return; }
      const d = ymd(new Date(t.completedAt)); const ago = diffDays(d, T);
      if (ago <= 0) add("0", "Today", t); else if (ago === 1) add("1", I7("yesterday", "Yesterday"), t); else if (ago <= 7) add("2", I7("prev7", "Previous 7 days"), t);
      else { const M = { month: "long", year: "numeric" }, c = fmtDateCal(d, M); let f = d; if (c) while (fmtDateCal(addDays(f, -1), M) === c) f = addDays(f, -1); const dt = parseYmd(f); add("3" + (9999 - dt.getFullYear()) + String(99 - dt.getMonth()).padStart(2, "0") + (c ? String(99 - dt.getDate()).padStart(2, "0") : ""), c || dt.toLocaleDateString(undefined, M), t); } // Calendar system: that calendar's months
    }
    else add("all", "", t);
  });
  return [...groups.entries()].sort((a, b) => (a[0] === "~") - (b[0] === "~") || a[0].localeCompare(b[0])).map(([, g]) => g);
}
/** A Group by select (none, context, project, area, energy, priority) bound to ACT act. */
function groupSelect(cur, act) { return `<label class="lbl">${esc(I7("groupBy", "Group by"))} <select class="ctl sm" data-act-change="${act}">${["none", "context", "project", "area", "energy", "priority"].map(g => `<option value="${g}" ${cur === g ? "selected" : ""}>${g === "none" ? "Nothing" : g[0].toUpperCase() + g.slice(1)}</option>`).join("")}</select></label>`; }

/* ---------- shared list toolbar: Sort · Group · Details · Density (Mindwtr list control row) ----------
   Sort and group are remembered per view on this device; "default" keeps each view's own order and grouping. */
const SORTS = [["default", "sort.default"], ["due", "sort.due"], ["start", "sort.start"], ["review", "sort.review"], ["priority", "sort.priority"], ["estimate", "sort.estimate"], ["title", "sort.title"], ["created", "sort.created"], ["completed", "sort.completed"]];
const GROUPS = [["default", "group.default"], ["none", "group.none"], ["context", "group.context"], ["area", "group.area"], ["project", "group.project"], ["tag", "group.tag"], ["energy", "group.energy"], ["priority", "group.priority"], ["completed", "group.completed"]];
const SORT_EXTRA = {}; // key → {label: () => string, cmp(a, b)}: extra sort choices (js/taskwarrior/urgency.js urgency, js/taskwarrior/properties.js global properties)
const viewSort = v => lpGet("sort:" + v, /^(due|priority|urgency)$/.test(S.settings.listOrder) ? S.settings.listOrder : "default");
const viewGroup = v => lpGet("group:" + v, "default");
/** Sort tasks by due, start, review, priority, estimate, title, created, completed or a registered SORT_EXTRA (ties:
 * byDefault), then through the tasks:sort pipe; unknown sorts keep the order. */
function sortTasks(list, how) {
  const nl = (a, b) => (a || "9999").localeCompare(b || "9999");
  const cmp = {
    due: (a, b) => nl(a.due, b.due), start: (a, b) => nl(a.start, b.start), review: (a, b) => nl(a.reviewAt, b.reviewAt),
    priority: (a, b) => (b.priority || 0) - (a.priority || 0), estimate: (a, b) => (a.estimate || 1e9) - (b.estimate || 1e9),
    title: (a, b) => String(a.title || "").localeCompare(String(b.title || "")), created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), completed: (a, b) => (b.completedAt || 0) - (a.completedAt || 0),
  }[how] || (SORT_EXTRA[how] && SORT_EXTRA[how].cmp);
  return Pipes.run("tasks:sort", cmp ? list.slice().sort((a, b) => cmp(a, b) || byDefault(a, b)) : list, list, how);
}
/** Sort a view's list by its toolbar choice (or `native` order for "default"). */
const sortedFor = (view, list, native) => { const s = viewSort(view); return s === "default" ? (native ? list.slice().sort(native) : list) : sortTasks(list, s); };
/** Render a list honouring the view's group choice; returns null when the view should use its own default layout. */
function toolbarList(view, list, o = {}) {
  const g = viewGroup(view); if (g === "default") return null;
  const items = sortedFor(view, list, o.native);
  if (!items.length) return o.empty || "";
  if (g === "none") return listHTML(items, o.rowOpts);
  return groupBy(items, g).map(x => groupHTML(esc(x.label), x.items, { key: `tg-${view}-${g}-${x.key}`, rowOpts: o.rowOpts })).join("");
}
const toolbarKey = v => [viewSort(v), viewGroup(v), detailsOn(v), S.settings.density, S.ui.ltbOpen === v, lpGet("hideDoneSub", false)].join("|");
/** A list's View popover (through the toolbar:html pipe): sort, group, details and density, marked when it differs from
 * the defaults. */
function listToolbarHTML(view) {
  const s = viewSort(view), g = viewGroup(view), d = detailsOn(view), dn = S.settings.density || "comfortable";
  const dens = typeof DENSITIES !== "undefined" ? DENSITIES : ["comfortable", "compact", "condensed", "spacious"];
  const open = S.ui.ltbOpen === view;
  const changed = (s !== "default") + (g !== "default") + !d;
  return Pipes.run("toolbar:html", `<span class="pop-wrap ltb ${open ? "open" : ""}" data-ltb="${esc(view)}"><button type="button" class="btn sm ltb-more ${changed ? "on" : ""}" data-act="ltb-more" data-v="${esc(view)}" aria-expanded="${open}" aria-label="${esc(L("ltb.view"))}">${ic("sliders")}${esc(L("ltb.view"))}${changed ? `<span class="badge">${changed}</span>` : ""}</button>
    <span class="ltb-body" role="group" aria-label="${esc(L("ltb.view"))}">
      <label class="ltb-ctl">${ic("sort")}<span class="ltb-l">${esc(L("ltb.sort"))}</span><select class="ctl sm" data-act-change="ltb-sort" data-v="${esc(view)}" aria-label="${esc(L("ltb.sort"))}">${SORTS.map(([v, k]) => `<option value="${v}" ${s === v ? "selected" : ""}>${esc(L(k))}</option>`).join("")}${Object.keys(SORT_EXTRA).map(v => `<option value="${esc(v)}" ${s === v ? "selected" : ""}>${esc(SORT_EXTRA[v].label())}</option>`).join("")}</select></label>
      <label class="ltb-ctl">${ic("list")}<span class="ltb-l">${esc(L("ltb.group"))}</span><select class="ctl sm" data-act-change="ltb-group" data-v="${esc(view)}" aria-label="${esc(L("ltb.group"))}">${GROUPS.map(([v, k]) => `<option value="${v}" ${g === v ? "selected" : ""}>${esc(L(k))}</option>`).join("")}</select></label>
      <button type="button" class="btn sm ${d ? "on" : ""}" data-act="ltb-details" data-v="${esc(view)}" aria-pressed="${d}">${ic("rows")}${esc(L("ltb.details"))}</button>${typeof subToolbarHTML === "function" ? subToolbarHTML(view) : ""}
      <label class="ltb-ctl"><span class="ltb-l">${esc(L("ltb.density"))}</span><select class="ctl sm" data-act-change="ltb-density" aria-label="${esc(L("ltb.density"))}">${dens.map(x => `<option value="${x}" ${dn === x ? "selected" : ""}>${esc(L("density." + x))}</option>`).join("")}</select></label>
    </span></span>`, view);
}
BODY.next = () => {
  const c = ctx(); const later = Engine.laterMap(S.projects, all());
  const avail = sortedFor("next", Engine.sortNext(applyNextFilters(areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later))), c, S.settings.priorities));
  const g = viewGroup("next"); const how = g === "default" ? (S.ui.nextGroup || "context") : g;
  let h = "";
  if (!avail.length) h += emptyHTML("next", esc(LX("ix.nextEmpty", "Nothing to do here")), esc(LX("ix.nextEmptySub", "Clear a filter, process your inbox, or add the next step for a project.")));
  else if (how === "none") h += listHTML(avail);
  else groupBy(avail, how).forEach(g => { h += groupHTML(esc(g.label), g.items, { key: `ng-${how}-${g.key}`, rowOpts: { noProject: how === "project" } }); }); // foldable, remembered per grouping
  const deferred = areaFiltered(all()).filter(t => t.status === "next" && !Engine.isAvailable(t, c, later) && !later.has(t.id)).length;
  if (deferred) h += `<p class="muted" style="margin-top:14px">${esc(LX("ix.deferred", "{count, plural, one {# deferred action} other {# deferred actions}} will appear on their start date. See Upcoming or Focus.", { count: deferred }))}</p>`;
  return h + onboarding();
};
BODY.waiting = () => {
  const c = ctx(); const ts = sortedFor("waiting", areaFiltered(all()).filter(t => t.status === "waiting"));
  const tl = toolbarList("waiting", ts, { empty: emptyHTML("wait", I7("notWaiting", "Not waiting on anyone"), I7("notWaitingSub", "Delegate a task from its details panel or while processing your inbox.")), rowOpts: { showStatus: false } }); if (tl !== null) return tl;
  const srt = viewSort("waiting") !== "default";
  const due = ts.filter(t => Engine.followUpDue(t, c)), notYet = ts.filter(t => !Engine.followUpDue(t, c));
  const groups = {}; due.forEach(t => { const k = t.assignee || I7("someone", "Someone"); (groups[k] = groups[k] || []).push(t); });
  let h = Object.keys(groups).sort().map(k => groupHTML(`${ic("person")} ${esc(k)}`, srt ? groups[k] : groups[k].sort(byDefault), { key: "wp-" + k, rowOpts: { noPerson: true } })).join("");
  if (!due.length) h += emptyHTML("wait", notYet.length ? I7("noFollowUps", "No follow-ups due") : I7("notWaiting", "Not waiting on anyone"), notYet.length ? I7("noFollowUpsSub", "Everything you're waiting for has a later follow-up date.") : I7("notWaitingSub", "Delegate a task from its details panel or while processing your inbox."));
  h += groupHTML(I7("notDueYet", "Not due yet"), srt ? notYet : notYet.sort((a, b) => (a.reviewAt || a.start || "").localeCompare(b.reviewAt || b.start || "")), { key: "wait-notyet", collapsed: true });
  h += projectsGroupHTML(L("lists.waitingProjects"), Object.values(S.projects).filter(p => !p.deletedAt && p.status === "waiting"), "wait-projects");
  return h;
};
/** Collapsible project rows inside Someday / Waiting For (Mindwtr: a Projects heading in those lists). */
function projectsGroupHTML(title, ps, key) {
  if (!ps.length) return "";
  const collapsed = S.ui.expanded[key] === false;
  return `<div class="group"><div class="group-h"><button class="twisty ${collapsed ? "" : "open"}" data-act="twist" data-v="${esc(key)}" data-default="open" aria-label="${esc(L("lists.toggleGroup"))}" aria-expanded="${!collapsed}">${ic("arrowr")}</button>${esc(title)}<span class="n">${ps.length}</span></div>${collapsed ? "" : `<div class="list">${ps.map(p => `<button class="row" data-act="nav" data-route="project-${p.id}" style="width:100%;text-align:left"><span class="dot" style="background:${esc(p.color || areaColor(p.areaId) || "var(--muted)")};margin-top:5px"></span><div class="row-main"><div class="row-title">${esc(p.name)}</div></div></button>`).join("")}</div>`}</div>`;
}
BODY.someday = () => {
  const c = ctx(); const ts = sortedFor("someday", areaFiltered(all()).filter(t => t.status === "someday"));
  const tl = toolbarList("someday", ts, { empty: emptyHTML("someday", I7("noSomeday", "No someday ideas"), I7("noSomedaySub", "Park ideas here so they stop nagging you.")) }); if (tl !== null) return tl;
  const ready = ts.filter(t => !Engine.notDueYet(t, c)), notYet = ts.filter(t => Engine.notDueYet(t, c));
  const secs = S.settings.somedaySections || [];
  let h = "";
  secs.forEach(s => { h += groupHTML(esc(s.name), ready.filter(t => t.somedaySection === s.id), { key: "sd-" + s.id, always: true, emptyText: "Nothing here yet.", right: `<button class="icon-btn sm" data-act="del-sdsec" data-v="${s.id}" aria-label="Delete section">${ic("x")}</button>` }); });
  const loose = ready.filter(t => !secs.some(s => s.id === t.somedaySection));
  h += secs.length ? groupHTML("Unsorted", loose, { key: "sd-none" }) : (loose.length ? listHTML(loose) : "");
  const sp = Object.values(S.projects).filter(p => !p.deletedAt && p.status === "someday");
  h += projectsGroupHTML(L("lists.somedayProjects"), sp, "sd-projects");
  if (!ready.length && !sp.length) h += emptyHTML("someday", I7("noSomeday", "No someday ideas"), I7("noSomedaySub", "Park ideas here so they stop nagging you."));
  h += groupHTML(I7("notDueYet", "Not due yet"), notYet, { key: "sd-notyet", collapsed: true });
  h += `<form class="inline-add" data-form="sdsec"><input class="ctl" name="name" placeholder="${esc(I7("newSomedaySec", "+ New someday section"))}" aria-label="${esc(I7("newSomedaySecA", "New someday section"))}"></form>`;
  return h;
};
bodyLayers("someday");
BODY.reference = () => {
  const q = (S.ui.refSearch || "").toLowerCase().split(/\s+/).filter(Boolean);
  const alpha = (a, b) => a.title.localeCompare(b.title);
  const inclArch = !!S.ui.refArchived; const archived = t => { const p = S.projects[t.projectId]; return !!(p && (p.status === "archived" || p.deletedAt)); };
  const ts = sortedFor("reference", areaFiltered(all()).filter(t => t.status === "reference" && (inclArch || !archived(t))).filter(t => q.every(w => (t.title + " " + (t.notes || "")).toLowerCase().includes(w))), alpha);
  const none = emptyHTML("ref", I7("noRef", "No reference items"), I7("noRefSub", "Keep notes and info here that need no action."));
  const nArch = all().filter(t => t.status === "reference" && archived(t)).length;
  return `<div class="filters"><input class="ctl" id="refSearch" placeholder="${esc(I7("searchRefPh", "Search reference…"))}" value="${esc(S.ui.refSearch || "")}" aria-label="${esc(I7("searchRef", "Search reference"))}"><label class="switch ref-arch"><input type="checkbox" data-act-change="ref-archived" ${inclArch ? "checked" : ""}><span>${esc(L("ref.includeArchived", { count: nArch }))}</span></label></div>` + (toolbarList("reference", ts, { native: alpha, empty: none }) ?? (ts.length ? listHTML(ts) : none));
};
BODY.search = () => {
  const q = S.search; let list = [];
  let errs = [];
  try { const f = typeof compileSearchQuery === "function" ? compileSearchQuery(q) : compileFilter(q); errs = f.errors || []; list = Object.values(S.tasks).filter(t => !t.deletedAt || f.wantsDeleted).filter(f.test); } catch (e) { errs = [String(e.message || e)]; }
  if (!list.length && !errs.length) { const w = q.toLowerCase(); list = all().filter(t => (t.title + " " + (t.notes || "") + " " + (t.assignee || "")).toLowerCase().includes(w)); }
  if (typeof searchFilterList === "function") list = searchFilterList(list, q); // Filters panel (js/views/view-options.js)
  list = sortedFor("search", list, byDefault);
  if (typeof searchHeadActions === "function") return `<div class="filters search-sub"><span class="sub muted">${list.length} result${list.length === 1 ? "" : "s"} for <span class="mono">${esc(q)}</span>${errs.length ? ` · ${esc(errs[0])}` : ""}</span><button class="btn sm" data-act="save-search">${ic("filter")}Save as filter</button></div>
    <p class="muted" style="font-size:12px">Search operators: <span class="code">status:next</span> <span class="code">@phone</span> <span class="code">#tag</span> <span class="code">project:Home</span> <span class="code">due:&lt;=7d</span> <span class="code">-status:done</span> <span class="code">OR</span>, or Vikunja filters like <span class="code">priority &gt;= 3 &amp;&amp; dueDate &lt; now+7d</span>.</p>` + (toolbarList("search", list, { native: byDefault, rowOpts: { showStatus: true }, empty: emptyHTML("filter", "No results", "Try a different word or operator, or change the filters.") }) ?? (list.length ? listHTML(list, { showStatus: true }) : emptyHTML("filter", "No results", "Try a different word or operator, or change the filters.")));
  return `<div class="vh"><div class="vh-t"><h1>Search</h1><div class="sub">${list.length} result${list.length === 1 ? "" : "s"} for <span class="mono">${esc(q)}</span>${errs.length ? ` · ${esc(errs[0])}` : ""}</div></div><div class="vh-actions"><button class="btn sm" data-act="save-search">${ic("filter")}Save as filter</button>${listToolbarHTML("search")}</div></div>
    <p class="muted" style="font-size:12px">Search operators: <span class="code">status:next</span> <span class="code">@phone</span> <span class="code">#tag</span> <span class="code">project:Home</span> <span class="code">due:&lt;=7d</span> <span class="code">-status:done</span> <span class="code">OR</span>, or Vikunja filters like <span class="code">priority &gt;= 3 &amp;&amp; dueDate &lt; now+7d</span>.</p>` + (toolbarList("search", list, { native: byDefault, rowOpts: { showStatus: true }, empty: emptyHTML("filter", "No results", "Try a different word or operator.") }) ?? (list.length ? listHTML(list, { showStatus: true }) : emptyHTML("filter", "No results", "Try a different word or operator.")));
};
bodyLayers("search");
