/* Wave 13 C (prefix w13c; FULL-MINDWTR N1, N2, N6, 225, 29). The start-up part, kept small: the capture listener for
 * page titles, the title-lookup switch, and entry points that load js/wave13-cal-more.js on first use (title fetch,
 * Outlook Tasks CSV, Dropbox attachments / test / first run, offline speech settings; the model loader is
 * js/w13-stt-local.js and the feed expander lib/ics-expand.js). CONTRACT.md "Wave 13 C".
 * W13C: load() → the lazy module; call(name, ...args); lookupLabel(url) → Promise<title | null> (wave A's editor links);
 * dbxSync / dbxFirstRun / dbxHTML (js/integrations-extra.js); sttHTML / stt(blob) / localStt() (js/wave10-ai.js). */
"use strict";
const W13C = (() => {
  const W = window; const T = (k, fb, v) => LX("w13c." + k, fb, v);
  let P = null;
  const load = () => P || (P = new Promise((res, rej) => { const s = document.createElement("script"); s.src = "js/wave13-cal-more.js"; s.onload = () => (W.W13CM ? res(W.W13CM) : rej(new Error("w13c"))); s.onerror = () => { P = null; rej(new Error("w13c")); }; document.head.appendChild(s); }));
  const call = (fn, ...a) => load().then(m => m[fn](...a));
  const later = (fn, ...a) => { if (W.W13CM) return W.W13CM[fn](...a); load().then(() => { if (W.refreshSettings) W.refreshSettings(); if (S.openId && W.renderDrawer) W.renderDrawer(); }, () => {}); return ""; };
  const lookOn = () => lpGet("lookupTitles", true) !== false;
  const localStt = () => lpGet("sttProvider", "") === "local";
  /* N1: a task added here (quick add, the capture window, a list's add field) whose title is exactly one web address gets
     it as a link, then, with the lookup on, the page's title in the background (js/wave13-cal-more.js titleFor). */
  const URL1 = /^https?:\/\/[^\s<>"'`]+$/i; const seen = new Set();
  Store.on("change", cs => {
    if (cs.origin !== "local") return;
    cs.ops.forEach(op => {
      const t = op.rec; if (op.coll !== "tasks" || op.kind !== "put" || !t || seen.has(t.id) || t.deletedAt || t.importBatch || t.importId || t.ext) return;
      if (!URL1.test(t.title || "") || (t.activity || []).length !== 1 || Date.now() - (t.createdAt || 0) > 5000) return;
      seen.add(t.id); setTimeout(() => captured(t.id), 0);
    });
  }, Store.PRIO.OBSERVE);
  function captured(id) {
    const t = S.tasks[id]; if (!t || t.deletedAt) return; const url = t.title;
    if (!(t.links || []).some(l => l.url === url)) updateTask(id, { links: (t.links || []).concat([{ id: newId(), title: url, url }]) });
    if (lookOn()) call("titleFor", id).catch(() => {});
  }
  whenReady(() => { if (lookOn() && (lpGet("w13cRetry", []) || []).length) call("retryTitles").catch(() => {}); });
  ACT.w13c = (el, e) => {
    const op = el.dataset.op;
    if (op === "look") { lpSet("lookupTitles", el.checked ? null : false); return; }
    return call("act", op, el, e).catch(err => toast(String((err && err.message) || err)));
  };
  SETTINGS_SECTIONS.push({ id: "w13c-look", title: () => T("lookTitle", "Web addresses"), html: () => `<label class="switch"><input type="checkbox" data-act-change="w13c" data-op="look" ${lookOn() ? "checked" : ""}><span>${esc(T("look", "Fetch titles of linked pages"))}<div class="sub">${esc(T("lookSub", "A task that is just a web address gets the page's title. Trellis asks that website for the page, so it sees your IP address. Off: no request is made."))}</div></span></label>` });
  SETTINGS_CATEGORY_OF["w13c-look"] = "quickadd";
  /* 225: Dropbox files of other devices download the first time their task is opened */
  DRAWER_SECTIONS.push(t => ((t && t.attachments) || []).some(a => a && a.dbx) ? later("dbxDrawer", t) : "");
  /* 29: offline Ramble without an AI provider (with one, js/wave9-ai.js adds its own button) */
  AFTER.push(() => {
    const f = document.getElementById("qaForm"); const b = document.getElementById("w13cMic");
    const want = f && localStt() && lpGet("sttLocalReady", "") && !document.getElementById("w9aRambleBtn");
    if (!want) { if (b) b.remove(); return; } if (b) return;
    f.insertAdjacentHTML("beforeend", `<button type="button" class="icon-btn" id="w13cMic" data-act="w13c" data-op="ramble" aria-label="${esc(T("mic", "Speak tasks (offline)"))}" title="${esc(T("mic", "Speak tasks (offline)"))}">${ic("spark")}</button>`);
  });
  return {
    load, call, localStt,
    lookupLabel: url => call("lookupLabel", url).catch(() => null),
    dbxSync: (local, ctx, d) => call("dbxSync", local, ctx, d),
    dbxFirstRun: () => call("dbxFirstRun").catch(() => {}),
    dbxHTML: () => later("dbxHTML"),
    sttHTML: () => later("sttHTML"),
    stt: blob => call("sttTranscribe", blob),
  };
})();
