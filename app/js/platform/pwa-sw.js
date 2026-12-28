/* The installed web app's extras, service-worker side: share target, notification actions, periodic and background sync,
 * Windows widgets (PWASW; prefix pwa; CONTRACT.md "Installed app (PWA)"). DOM-free. sw.js loads
 * it with importScripts (scripts/build-web.js SW_IMPORTS) and calls PWASW.install(self), which adds:
 *   - the share target (manifest share_target, POST multipart): the shared title / text / link and files (images, PDFs, text
 *     files; at most 10 files and 25 MB) go into IndexedDB "trellis-pwa-v1" (store "shares") and the browser is sent on to
 *     ./?share-target=1&shared=<id> (303), where the page shows them for review and makes one Inbox task with the files as
 *     attachments only when the user presses Add; a POST from another site's page (its referrer) or not a navigation is
 *     answered with a plain redirect to the app and nothing is kept;
 *   - reminder notification actions: the page's reminders (data.local, js/platform/pwa-plus.js) carry the same Complete /
 *     Snooze actions as Web Push reminders, and js/platform/web-push.js's one notificationclick handler takes both; without
 *     a sync server's actionUrl it calls sw.trellisLocalAction (set here): the action goes into the queue (store "queue")
 *     and every open window is told ({type: "trellis-pwa", what: "queue"}); with no window open the queue waits for the
 *     next start; a plain click focuses Trellis on the task (web-push.js);
 *   - Windows widgets (manifest "widgets", Edge on Windows 11, experimental): "today" (the page's Today list, kv
 *     "widget-today"; nothing while App Lock is on) and "quickadd" (a text box; its "add" goes into the queue as a capture
 *     the page adds to the Inbox); widgets/<name>-data.json are answered here, the Adaptive Card templates are build files;
 *   - Periodic Background Sync ("trellis-refresh"): open windows run a sync round and refresh calendars; with none, the
 *     calendar subscriptions the page listed (kv "feeds") are fetched into kv "ics:<id>" (direct fetch only) and the app badge
 *     is set from kv "badge";
 *   - Background Sync ("trellis-flush"): open windows send their queued changes (a sync round).
 * No new network endpoints: the only requests are the calendar addresses the user subscribed to.
 * The page loads this file too, as the first file of the Lazy group "pwaplus" (js/platform/platform.js), for the shared
 * IndexedDB helpers (PWASW.kv, shares, queue). Node: require() gives the same object (parseShare is pure).
 * Tests: scripts/build-web.test.js (handlers in a vm), test/pwa-plus.smoke.js (PWA-xx). */
"use strict";
const PWASW = (() => {
  const DB = "trellis-pwa-v1", MSG = "trellis-pwa", PERIODIC = "trellis-refresh", FLUSH = "trellis-flush";
  const MAX_FILES = 10, MAX_BYTES = 25 * 1048576, ICS_MAX = 5 * 1048576;
  const TYPE_OK = /^(image\/|text\/|application\/pdf$|application\/json$|text\/calendar$)/i;
  const EXT_OK = /\.(png|jpe?g|gif|webp|heic|heif|avif|svg|pdf|md|markdown|txt|csv|ics|json|taskpaper)$/i;

  /* ---------- IndexedDB: stores kv (settings the worker reads), shares (shared files) and queue (actions to apply) ---------- */
  /** Open the database (creating its stores on first use). @param g the global (self in the worker, window in the page) */
  function open(g) {
    return new Promise((res, rej) => {
      const q = g.indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { const d = q.result; ["kv", "shares"].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); }); if (!d.objectStoreNames.contains("queue")) d.createObjectStore("queue", { autoIncrement: true }); };
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error || new Error("IndexedDB")); q.onblocked = () => rej(new Error("IndexedDB blocked"));
    });
  }
  /** Run op(store) in one transaction of store; resolves with the result of the request op returns (or its collected value). */
  function run(g, store, mode, op) {
    return open(g).then(db => new Promise((res, rej) => {
      let out; const t = db.transaction(store, mode); const r = op(t.objectStore(store), v => { out = v; });
      t.oncomplete = () => { db.close(); res(out !== undefined ? out : r && "result" in r ? r.result : undefined); };
      t.onerror = t.onabort = () => { db.close(); rej(t.error || new Error("IndexedDB")); };
    }));
  }
  /** Every [key, value] of a store, in key order. */
  const entries = (g, store) => run(g, store, "readonly", (st, set) => { const all = []; set(all); const c = st.openCursor(); c.onsuccess = () => { const k = c.result; if (k) { all.push([k.key, k.value]); k.continue(); } }; });
  const kv = {
    get: (g, k) => run(g, "kv", "readonly", st => st.get(k)),
    put: (g, k, v) => run(g, "kv", "readwrite", st => st.put(v, k)).then(() => true),
    del: (g, k) => run(g, "kv", "readwrite", st => st.delete(k)).then(() => true),
    list: (g, prefix) => entries(g, "kv").then(a => a.filter(([k]) => String(k).startsWith(prefix || ""))),
  };
  const shares = {
    get: (g, id) => run(g, "shares", "readonly", st => st.get(id)),
    put: (g, id, v) => run(g, "shares", "readwrite", st => st.put(v, id)).then(() => id),
    del: (g, id) => run(g, "shares", "readwrite", st => st.delete(id)).then(() => true),
  };
  const queue = {
    add: (g, v) => run(g, "queue", "readwrite", st => st.add(v)),
    all: g => entries(g, "queue"),
    del: (g, k) => run(g, "queue", "readwrite", st => st.delete(k)).then(() => true),
  };

  /* ---------- share target ---------- */
  // the inbound boundary (lib/inbound.js, the worker's first import): shared text and file names are checked before they are kept
  const IN = typeof TrellisInbound === "object" && TrellisInbound ? TrellisInbound : typeof require === "function" ? require("../../lib/inbound.js") : null;
  const FILE_META = { type: "object", keys: { name: { type: "text", max: 1024 }, size: { type: "integer", min: 0, max: MAX_BYTES }, type: { type: "text", max: 256 } } };
  /** The shared fields and files of a share-target form (FormData-like: get / getAll), within the limits; pure.
   *  → {title, text, url, files: [File], skipped} (skipped: files left out for their type, the count or the size). */
  function parseShare(fd) {
    // a field that is not short text (control characters, unpaired surrogates, over 20,000 characters) is refused: kept as ""
    const str = k => { const v = fd.get(k); return typeof v === "string" && IN && IN.accept("share", v, { type: "text", max: 20000, multiline: true }) !== undefined ? v : ""; };
    const out = { title: str("title"), text: str("text"), url: str("url"), files: [], skipped: 0 };
    let bytes = 0;
    for (const f of fd.getAll("files") || []) {
      if (!f || typeof f === "string" || typeof f.size !== "number") continue;
      if (!IN || IN.accept("share.file", { name: String(f.name || ""), size: f.size, type: String(f.type || "") }, FILE_META) === undefined) { out.skipped++; continue; }
      const okType = TYPE_OK.test(f.type || "") || EXT_OK.test(f.name || "");
      if (!okType || out.files.length >= MAX_FILES || bytes + f.size > MAX_BYTES) { out.skipped++; continue; }
      bytes += f.size; out.files.push(f);
    }
    return out;
  }
  /** The share id for a new share: time plus random letters. */
  const newId = () => "s" + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(8)), x => (x % 36).toString(36)).join("");
  /** Handle a share-target POST: keep what was shared, then send the browser to the app (303) to make the task. */
  async function onShare(g, req) {
    let id = null;
    try { const s = parseShare(await req.formData()); id = await shares.put(g, newId(), Object.assign({ at: Date.now() }, s)); } catch (e) { id = null; }
    const u = new URL("./", g.location.href); u.searchParams.set("share-target", "1"); u.searchParams.set(id ? "shared" : "share-error", id || "1");
    return Response.redirect(u.href, 303);
  }

  /* ---------- reminder notification actions (through js/platform/web-push.js's handler) ---------- */
  const windows = g => g.clients.matchAll({ type: "window", includeUncontrolled: true }).catch(() => []);
  const tell = (list, what) => list.forEach(c => { try { c.postMessage({ type: MSG, what }); } catch (e) { /* a closing window */ } });
  /** Complete / Snooze on a reminder the page showed (data.local): queued, and open windows told to apply it (else it waits
   *  for the next start). → "queued" | false */
  async function localAction(g, action, d) {
    if (!d || !d.local || !d.taskId || (action !== "complete" && action !== "snooze")) return false;
    await queue.add(g, { kind: "reminder", action, taskId: String(d.taskId), min: d.snoozeMin || 10, at: Date.now() });
    tell(await windows(g), "queue"); return "queued";
  }

  /* ---------- Windows widgets (experimental) ---------- */
  const WIDGETS = { today: "widgets/today-data.json", quickadd: "widgets/quick-add-data.json" };
  /** A widget's data: Today's list as the page last wrote it (kv "widget-today"; empty while App Lock is on), Quick add's labels. */
  async function widgetData(g, tag) {
    if (tag === "quickadd") return Object.assign({ placeholder: "Call Ana tomorrow @phone", add: "Add to Inbox" }, (await kv.get(g, "widget-labels").catch(() => null)) || {});
    const w = (await kv.get(g, "widget-today").catch(() => null)) || {};
    const items = w.locked ? [] : (w.items || []).slice(0, 8).map(t => ({ title: String(t.title || "").slice(0, 120), when: String(t.when || "") }));
    return { title: w.title || "Today", empty: w.empty || "Nothing due today", count: items.length, items };
  }
  /** Send the installed widgets their template and current data (self.widgets, where the browser has it). → how many */
  async function widgetsUpdate(g, only) {
    const W = g.widgets; if (!W || !W.getByTag || !W.updateByTag) return 0;
    let n = 0;
    for (const tag of only ? [only] : Object.keys(WIDGETS)) {
      try {
        const w = await W.getByTag(tag); if (!w || !w.definition) continue;
        const template = await (await g.fetch(w.definition.msAcTemplate || w.definition.ms_ac_template)).text();
        await W.updateByTag(tag, { template, data: JSON.stringify(await widgetData(g, tag)) }); n++;
      } catch (e) { /* not installed or the browser refused */ }
    }
    return n;
  }
  /** A widget's action: "add" (Quick add) queues the typed text as a capture for the page; anything else opens Trellis. */
  async function widgetClick(g, action, data) {
    if (action === "add") {
      let d = data; try { if (typeof d === "string") d = d.length < 65536 ? await new Response(d).json() : {}; } catch (e) { d = {}; } // the inputs (a JSON string in some builds)
      // inbound boundary: the widget's inputs are {text} or {inputs: {text}} with short text, else nothing is added
      const T = { type: "text", max: 2000, multiline: true, optional: true };
      const v = IN ? IN.accept("widget", d, { type: "object", extra: "drop", keys: { text: T, inputs: { type: "object", extra: "drop", optional: true, keys: { text: T } } } }) : undefined;
      const text = String((v && (v.text || (v.inputs && v.inputs.text))) || "").trim();
      if (!text) return "empty";
      await queue.add(g, { kind: "capture", text, at: Date.now() });
      tell(await windows(g), "queue"); await widgetsUpdate(g, "quickadd"); return "queued";
    }
    const c = (await windows(g))[0];
    if (c && c.focus) { await c.focus(); return "focused"; }
    if (g.clients.openWindow) await g.clients.openWindow("./#focus");
    return "opened";
  }

  /* ---------- periodic and background sync ---------- */
  /** Set the app badge from kv "badge" ({n}) the page keeps current. */
  async function badge(g) {
    const b = await kv.get(g, "badge").catch(() => null); const nav = g.navigator;
    if (!b || !nav) return null;
    try { if (b.n > 0 && nav.setAppBadge) await nav.setAppBadge(b.n); else if (nav.clearAppBadge) await nav.clearAppBadge(); } catch (e) { return null; }
    return b.n;
  }
  /** Periodic refresh: open windows sync and refresh calendars themselves; with none, fetch the subscribed calendars the
   *  page listed (kv "feeds": [{id, url}], https only, direct requests) into kv "ics:<id>" and set the badge. */
  async function periodic(g) {
    const list = await windows(g);
    if (list.length) { tell(list, "periodic"); return "clients"; }
    const feeds = (await kv.get(g, "feeds").catch(() => null)) || [];
    let got = 0;
    for (const f of feeds.slice(0, 20)) {
      if (!f || !/^https:\/\//i.test(String(f.url || ""))) continue;
      try {
        const r = await g.fetch(f.url, { headers: { Accept: "text/calendar, text/plain, */*" }, credentials: "omit", cache: "no-store" });
        const text = r.ok ? await r.text() : "";
        if (text && text.length <= ICS_MAX && /BEGIN:VCALENDAR/i.test(text)) { await kv.put(g, "ics:" + f.id, { text, at: Date.now() }); got++; }
      } catch (e) { /* offline or CORS: the page fetches it on the next start */ }
    }
    await badge(g); await widgetsUpdate(g);
    return "fetched " + got;
  }
  /** Back online: open windows send what they have queued (a sync round). → the number of windows told */
  async function flush(g) { const list = await windows(g); tell(list, "flush"); return list.length; }

  /** Add the handlers to a service worker global (sw.js). */
  function install(sw) {
    if (!sw || !sw.addEventListener) return false;
    sw.addEventListener("fetch", e => {
      const r = e.request; if (r.method !== "POST") return;
      const u = new URL(r.url); if (u.origin !== sw.location.origin || !u.searchParams.has("share-target")) return;
      // the system share sheet opens the app (a navigation without a referrer); a form on another site is not kept
      let ref = ""; try { ref = r.referrer ? new URL(r.referrer).origin : ""; } catch (x) { ref = "?"; }
      e.respondWith(r.mode === "navigate" && (!ref || ref === sw.location.origin) ? onShare(sw, r) : Response.redirect(new URL("./", sw.location.href).href, 303));
    });
    sw.trellisLocalAction = (action, d) => localAction(sw, action, d); // js/platform/web-push.js notificationclick
    const base = new URL("./", sw.location.href).pathname;
    sw.addEventListener("fetch", e => { // widget data: answered here from IndexedDB
      const r = e.request; if (r.method !== "GET") return;
      const u = new URL(r.url); if (u.origin !== sw.location.origin || !u.pathname.startsWith(base)) return;
      const tag = Object.keys(WIDGETS).find(k => WIDGETS[k] === u.pathname.slice(base.length)); if (!tag) return;
      e.respondWith(widgetData(sw, tag).then(d => new Response(JSON.stringify(d), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } })));
    });
    sw.addEventListener("widgetinstall", e => e.waitUntil(widgetsUpdate(sw, e.widget && e.widget.definition && e.widget.definition.tag)));
    sw.addEventListener("widgetresume", e => e.waitUntil(widgetsUpdate(sw, e.widget && e.widget.definition && e.widget.definition.tag)));
    sw.addEventListener("widgetclick", e => e.waitUntil(widgetClick(sw, e.action, e.data)));
    // inbound boundary: only {type: MSG, what: "widgets"} from a page of this origin (the browser only delivers those to the worker)
    if (IN) sw.addEventListener("message", IN.guard("sw.message", { type: "object", extra: "drop", keys: { type: { type: "literal", value: MSG }, what: { type: "literal", value: "widgets" } } }, (d, e) => { if (e.waitUntil) e.waitUntil(widgetsUpdate(sw)); }));
    sw.addEventListener("periodicsync", e => { if (e.tag === PERIODIC) e.waitUntil(periodic(sw)); });
    sw.addEventListener("sync", e => { if (e.tag === FLUSH) e.waitUntil(flush(sw)); });
    return true;
  }
  return { install, parseShare, onShare, localAction, widgetData, widgetsUpdate, widgetClick, WIDGETS, periodic, flush, badge, kv, shares, queue, MSG, PERIODIC, FLUSH, DB, MAX_FILES, MAX_BYTES };
})();
if (typeof module === "object" && module) module.exports = PWASW;
