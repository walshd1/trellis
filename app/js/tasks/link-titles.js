/* A captured web address gets a link and its page's title; LinkTitles loads the lazy w13c modules (prefix w13c).
 * Loads at start-up (an index.html script), main global LinkTitles.
 * ACT handlers: w13c. Registers: AFTER, DRAWER_SECTIONS, SETTINGS_SECTIONS, Store.on, SETTINGS_CATEGORY_OF:
 *   w13c-look. Stored: layout lookupTitles, layout sttLocalReady, layout sttProvider, layout w13cRetry.
 * Tests: w13-cal.smoke.js, outlook-tasks-import.test.js, w13-wave-e.smoke.js, wave9-pages.smoke.js.
 */
"use strict";
const LinkTitles = (() => {
  const W = window; const T = LXP("w13c.");
  /* The lazy modules (they merge into W13CM) by the names they add: LinkTitles.call(name) loads the one that has name. */
  const MODS = { "js/tasks/link-titles-fetch.js": /^(titleFor|retryTitles|lookup|askLook)/, "js/io/outlook-tasks.js": /^(outlookTasksCSV|decodeCsv|readOutlook)$/,
    "js/sync/dropbox-files.js": /^dbx/, "js/platform/web-push-sync.js": /^push(Sync|Add)$/, "js/ai/stt-offline.js": /^(stt|ramble)/ };
  const fileOf = fn => Object.keys(MODS).find(f => MODS[f].test(fn));
  const P = {};
  /** Load lazy script f once (a failed load can be retried). → Promise of W13CM */
  const get = f => P[f] || (P[f] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = f; s.onload = () => (W.W13CM ? res(W.W13CM) : rej(new Error("w13c"))); s.onerror = () => { delete P[f]; rej(new Error("w13c")); }; document.head.appendChild(s); }));
  const load = fn => (fn == null ? Promise.all(Object.keys(MODS).map(get)).then(() => W.W13CM) : fileOf(fn) ? get(fileOf(fn)) : Promise.reject(new Error("w13c: " + fn)));
  const call = (fn, ...a) => load(fn).then(m => m[fn](...a));
  /** Call W13CM[fn] now when it is loaded, else load it and refresh Settings and the drawer; returns "" meanwhile. */
  const later = (fn, ...a) => { if (W.W13CM && W.W13CM[fn]) return W.W13CM[fn](...a); load(fn).then(() => { if (W.refreshSettings) W.refreshSettings(); if (S.openId && W.renderDrawer) W.renderDrawer(); }, () => {}); return ""; };
  // lookupTitles unset: whenLook asks once (askLook), fn runs after a yes
  const lookOn = () => lpGet("lookupTitles", null) === true;
  const whenLook = (fn, key) => { const v = lpGet("lookupTitles", null); if (v === true) return fn(); if (v == null) call("askLook", fn, key).catch(() => {}); };
  const localStt = () => lpGet("sttProvider", "") === "local";
  /* N1: a task added here (quick add, the capture window, a list's add field) whose title is exactly one web address gets
     it as a link, then, with the lookup on, the page's title in the background (js/tasks/link-titles-fetch.js titleFor). */
  const URL1 = /^https?:\/\/[^\s<>"'`]+$/i; const seen = new Set();
  Store.on("change", cs => {
    if (cs.origin !== "local") return;
    cs.ops.forEach(op => {
      const t = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !t || seen.has(t.id) || t.deletedAt || t.importBatch || t.importId || t.ext) return;
      if (!URL1.test(t.title || "") || (t.activity || []).length !== 1 || Date.now() - (t.createdAt || 0) > 5000) return;
      seen.add(t.id); setTimeout(() => captured(t.id), 0);
    });
  }, Store.PRIO.OBSERVE);
  /** A captured web address as a task title: add it as the task's link, then (if allowed) replace the title with the page's title. */
  function captured(id) {
    const t = S.tasks[id]; if (!t || t.deletedAt) return; const url = t.title;
    if (!(t.links || []).some(l => l.url === url)) updateTask(id, { links: (t.links || []).concat([{ id: newId(), title: url, url }]) });
    whenLook(() => call("titleFor", id).catch(() => {}));
  }
  whenReady(() => { if (lookOn() && (lpGet("w13cRetry", []) || []).length) call("retryTitles").catch(() => {}); });
  ACT.w13c = (el, e) => {
    const op = el.dataset.op;
    if (op === "look") { lpSet("lookupTitles", !!el.checked); return; }
    if (fileOf(op)) return call(op, el, e).catch(err => toast(String((err && err.message) || err)));
  };
  SETTINGS_SECTIONS.push({ id: "w13c-look", title: () => T("lookTitle", "Web addresses"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w13c" data-op="look" ${lookOn() ? "checked" : ""}><span>${esc(T("look", "Fetch titles of linked pages"))}<div class="sub">${esc(T("lookSub", "A task that is just a web address gets the page's title. Trellis asks that website for the page, so it sees your IP address. Off: no request is made."))}</div></span></label>` });
  SETTINGS_CATEGORY_OF["w13c-look"] = "quickadd";
  /* 225: Dropbox files of other devices download the first time their task is opened */
  DRAWER_SECTIONS.push(t => ((t && t.attachments) || []).some(a => a && a.dbx) ? later("dbxDrawer", t) : "");
  /* 29: offline Ramble without an AI provider (with one, js/ai/ramble.js adds its own button) */
  AFTER.push(() => {
    const f = document.getElementById("qaForm"); const b = document.getElementById("w13cMic");
    const want = f && aiOn() && localStt() && (lpGet("sttLocalReady", "") || lpGet("sttEngine", "")) && !document.getElementById("w9aRambleBtn"); // hidden while Features → AI is off
    if (!want) { if (b) b.remove(); return; } if (b) return;
    f.insertAdjacentHTML("beforeend", `<button type="button" class="icon-btn" id="w13cMic" data-act="w13c" data-op="ramble" aria-label="${esc(T("mic", "Speak tasks (offline)"))}" title="${esc(T("mic", "Speak tasks (offline)"))}">${ic("spark")}</button>`);
  });
  return {
    load, call, localStt, whenLook,
    lookupLabel: url => call("lookupLabel", url).catch(() => null),
    dbxSync: (local, ctx, d) => call("dbxSync", local, ctx, d),
    dbxFirstRun: () => call("dbxFirstRun").catch(() => {}),
    dbxHTML: () => later("dbxHTML"),
    sttHTML: () => later("sttHTML"),
    stt: blob => call("sttTranscribe", blob),
  };
})();
