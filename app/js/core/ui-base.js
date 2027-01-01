/* Trellis UI shell, part 1 of 9, the extension points: the plug-in registries other files add to (ROUTES, BODY, ACT,
 * AFTER, NAV_EXTRA, DRAWER_SECTIONS, ROW_META, SETTINGS_SECTIONS, CHOICES, RENDER_PARTS, PALETTE_PROVIDERS and the smaller
 * lists), SettingsFile.allow, the quick-add date helpers filterMode / plainDateField, regOrdered, Hooks, Pipes with the
 * sealed SECURITY stages and Layers (actLayers / bodyLayers; CONTRACT.md section 5).
 * Loaded by a classic script tag in index.html after core.js. This file keeps its name and its own script tag: Pipes takes
 * the app's base address from this script's address and accepts a SECURITY claim only from a js/security/ file under it
 * (scripts/bundle.js leaves files that read document.currentScript out of the bundles).
 * The shell was one file (clean code audit CORE-03): js/core/ui-base.js, ui-lazy.js, ui-helpers.js, ui-render.js,
 * ui-sidebar.js, ui-rows.js, ui-quickadd.js, ui-filters.js and ui-views.js, which run in that order, as before.
 * Tests: test/hooks-pipes.test.js, test/redteam-client.smoke.js, test/extension-order.smoke.js, test/features.smoke.js,
 * test/globals.smoke.js. */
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
/** @type {(() => void)[]} */
const RENDER_PARTS = []; // fns() drawn in every unlocked render after the drawer, in push order (js/tasks/reminders.js: renderAlerts)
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
/* Hooks "key:down" (the event): before every other key listener of the page, so js/core/a11y-rows.js and
   js/settings/accessibility.js can take a key (stopImmediatePropagation) without knowing who else listens. */
addEventListener("keydown", e => Hooks.emit("key:down", e), true);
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
  const text = h => { h = String(h == null ? "" : h); if (doc) { const t = doc.createElement("template"); t.innerHTML = h; h = t.content.textContent; } else h = h.split(/<(?<!<[^>]*?<)[^>]*>/).join(""); return h ? "<p>" + h.replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";") + "</p>" : ""; };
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
