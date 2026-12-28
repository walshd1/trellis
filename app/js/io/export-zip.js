/* Export everything as one ZIP and restore it; the trash and keep-the-timer Settings choices (W9D; prefix w9d). Loads at start-up
 * (index.html). ACT: w9d-zip, w9d-zip-restore, w9d-trash, w9d-keep. Registers: AFTER, SETTINGS_SECTIONS. Tests:
 * test/io-more.smoke.js, test/wave9-data.smoke.js. */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { refresh, say, msgHTML, sec, swHTML } = W._h;

  /* ======================================================================
     EXPORT EVERYTHING AS ONE ZIP (VK-S01)
        trellis-export-<date>.zip: backup.json (the normal JSON backup of every workspace, restorable on its own),
        attachments/<task or project id>/<attachment id>-<name> (inline files, files in the asset store and large files
        kept in this device's IndexedDB), manifest.json (what is where, and files that live on another device).
        Restore from ZIP puts the large files back into this device's storage and hands backup.json to the usual
        Replace / Merge restore.
     ====================================================================== */
  /* Building and reading the ZIP: js/io/export-zip-core.js, loaded on first use (start-up weight). */
  const zipCore = () => lzJS("io/export-zip-core").then(() => W._z);
  async function buildZip() { return (await zipCore()).buildZip(); }
  W.buildZip = buildZip;
  /** Save the ZIP (saveDownload) and toast the result; W.saved keeps the last one for tests. */
  function deliver(filename, data, type) {
    W.saved = { filename, size: data.length, bytes: data };
    saveDownload(filename, data, type).then(ok => toast(ok ? IT("zipSaved", "Saved {name}", { name: filename }) : IT("zipNotSaved", "The file wasn't saved.")));
  }
  ACT["w9d-zip"] = async () => {
    if (W.busy.zip || !Zip.write) return;
    W.busy.zip = true; say("zip", IT("zipBusy", "Collecting tasks and files…"));
    try {
      const { bytes, manifest } = await buildZip();
      deliver(`trellis-export-${today()}.zip`, bytes, "application/zip");
      say("zip", manifest.missing.length ? IT("zipMissing", "Files exported: {count}. Files kept on another device, not in the ZIP: {missing} (see manifest.json).", { count: manifest.files.length, missing: manifest.missing.length }) : IT("zipDone", "Exported your data. Files included: {count}.", { count: manifest.files.length }), manifest.missing.length ? "" : "ok");
    } catch (e) { say("zip", IT("zipFail", "Couldn't build the ZIP: {msg}", { msg: String((e && e.message) || e).slice(0, 160) }), "err"); }
    finally { W.busy.zip = false; refresh(); }
  };
  /** Restore: large files back into this device's storage, then backup.json through the usual restore screen. */
  async function restoreZip(file) { return (await zipCore()).restoreZip(file); }
  W.restoreZip = restoreZip;
  ACT["w9d-zip-restore"] = async el => {
    const f = el.files && el.files[0]; el.value = ""; if (!f) return;
    try { const n = await restoreZip(f); say("zip", n ? IT("zipRestored", "Large files back on this device: {count}. Choose Replace or Merge to restore the rest.", { count: n }) : ""); }
    catch (e) { say("zip", IT("zipBad", "Couldn't read this ZIP: {msg}", { msg: String((e && e.message) || e).slice(0, 160) }), "err"); }
  };
  sec("w9d-zip", () => IT("zipTitle", "Export everything (ZIP)"), () => `<p class="muted w9d-small">${esc(IT("zipSub", "One ZIP with your full backup (every workspace) and every attached file, including large files kept on this device."))}</p>
    <div class="fl-inline"><button type="button" class="btn" data-act="w9d-zip" ${W.busy.zip ? "disabled" : ""}>${ic("archive")}${esc(IT("zipBtn", "Export ZIP"))}</button><label class="btn" style="cursor:pointer">${ic("history")}${esc(IT("zipRestore", "Restore from ZIP"))}<input type="file" hidden accept=".zip,application/zip" data-act-change="w9d-zip-restore"></label></div>${msgHTML("zip")}`, "data");

  /* ======================================================================
     TRASH: 30-DAY PRESET (VK-TR05). Same setting as "Keep trash for (days)"; an explicit choice is never migrated.
     ====================================================================== */
  const TRASH = [[30, () => IT("trash30", "30 days (Vikunja)")], [90, () => IT("trash90", "90 days (Mindwtr)")]];
  sec("w9d-trash", () => IT("trashTitle", "Empty the trash after"), () => { const d = S.settings.trashDays || 90; return `<span class="seg" role="group" aria-label="${esc(IT("trashTitle", "Empty the trash after"))}">${TRASH.map(([n, l]) => `<button type="button" class="${d === n ? "on" : ""}" aria-pressed="${d === n}" data-act="w9d-trash" data-v="${n}">${esc(l())}</button>`).join("")}</span>${TRASH.some(([n]) => n === d) ? "" : ` <span class="muted w9d-small">${esc(IT("trashOther", "Now: {count, plural, one {# day} other {# days}}", { count: d }))}</span>`}`; }, "data");
  ACT["w9d-trash"] = el => { const n = +el.dataset.v; if (![30, 90].includes(n)) return; S.settings.trashDays = n; setSetting("trashDaysSet", true); refresh(); };

  /* ======================================================================
     KEEP THE TIMER RUNNING WHEN THE TRACKED TASK IS DONE (SP-TT05). settings.keepTrackingOnDone (synced);
        js/tasks/time-tracking.js's completion hook checks it, so the timer, its time and the "start the next My Day task" choice
        are left alone while it is on.
     ====================================================================== */
  sec("w9d-track", () => IT("trackTitle", "When the tracked task is done"), () => swHTML("w9d-keep", !!S.settings.keepTrackingOnDone, IT("trackKeep", "Keep the timer running"), IT("trackKeepSub", "Like Super Productivity: time keeps counting on the done task until you stop or switch. Off: tracking stops (or moves to the next My Day task)."), ""), "time");
  ACT["w9d-keep"] = el => { setSetting("keepTrackingOnDone", !!el.checked); };
})();

/* Bear / OneNote import, space Markdown export, CSV as a collection, web clipper, shortcut map file, wallpaper: start-up
   part (prefix iop; CONTRACT.md "Space export, clipper and wallpaper"); the rest is js/io/io-more-core.js and js/io/io-look.js. */
const IOPS = (() => {
  if (!window.AFP) return null;
  const T = k => esc(L(k));
  const core = () => lzJS("io/io-more-core").then(() => IOP);
  const look = () => lzJS("io/io-look").then(() => IOPL);
  const W = { core, look, clip: null, bm: "" };
  // before the Obsidian reader (Bear backups have [[links]])
  AFP.importers.unshift({ match: f => /\.(bear2bk|textpack|textbundle|bearnote|mht|mhtml|enex|canvas)$/i.test(f.name) || (/\.zip$/i.test(f.name) && core().then(m => m.isBearZip(f))), run: (f, p) => core().then(m => m.importFile(f, p)) });
  const lazy = (ld, ks) => ks.split(" ").forEach(k => { ACT[k] = (...a) => ld().then(m => m.act[k](...a)); });
  lazy(core, "iop-bear iop-onenote iop-csv iop-exp iop-bm iop-notes");
  lazy(look, "iop-km-exp iop-km-imp iop-wp");
  Object.assign(SETTINGS_CATEGORY_OF, { "iop-io": "data", "iop-keys": "keyboard", "iop-wp": "appearance" });
  const file = (act, label, accept) => `<label class="btn sm iop-f">${label}<input type="file" hidden multiple accept="${accept}" data-act-change="${act}"></label>`;
  const sec = (id, html) => SETTINGS_SECTIONS.push({ id, title: () => L("iop." + id), html });
  const p = k => `<p class="muted iop-s">${T("iop." + k)}</p>`;
  const bmA = () => { if (!W.bm) core().then(m => { W.bm = m.bookmarklet(); if (window.refreshSettings) refreshSettings(); }); return W.bm ? `<a class="btn sm spv-bm-link" href="${esc(W.bm)}" data-act="iop-bm" draggable="true">${ic("plus")}${T("iop.clipB")}</a>` : ""; }; // sanitizer.js keeps this class + prefix
  sec("iop-io", () => p("ioS") + `<div class="hstack iop-w">${file("iop-bear", "Bear", ".bear2bk,.textpack,.textbundle,.bearnote,.zip,.md,.markdown,.txt")}${file("iop-onenote", "OneNote", ".mht,.mhtml,.docx,.htm,.html")}${file("iop-notes", "Evernote, Google Keep, Confluence", ".enex,.zip,.json")}${file("iop-csv", "CSV", ".csv,.tsv,.txt")}<button type="button" class="btn sm" data-act="iop-exp">${ic("archive")}${T("vx.export")} (ZIP)</button>${bmA()}</div>` + p("clipS"));
  sec("iop-keys", () => `<div class="hstack iop-w"><button type="button" class="btn sm" data-act="iop-km-exp">${T("vx.export")}</button>${file("iop-km-imp", T("afp.import"), ".json")}</div>`);
  sec("iop-wp", () => p("wpS") + `<button type="button" class="btn sm" data-act="iop-wp">${ic("palette")}${T("iop.iop-wp")}</button>`);
  let wpK = "";
  AFTER.push(() => { const w = S.settings.wallpaper; const k = w && w.bg && w.bg !== "none" ? JSON.stringify(w) + (window.UX ? UX.imgs.size : 0) : ""; if (k !== wpK) { const had = wpK; wpK = k; if (k || had) look().then(m => m.applyWp(), () => {}); } });
  // ?clip=1: the bookmarklet's window; the opener posts the clip when asked
  let q = null; try { q = new URLSearchParams(location.search); } catch (e) { /* none */ }
  if (q && q.get("clip") === "1") {
    W.clip = { title: q.get("ct") || "", url: q.get("cu") || "", html: "", sel: 0 };
    const nonce = (/^#clip=([a-z0-9]{16,80})$/.exec(location.hash) || [])[1] || ""; // bookmarklet nonce
    try { history.replaceState(null, "", location.pathname + (nonce ? "" : location.hash)); } catch (e) { /* keep */ }
    // the clip (inbound boundary, lib/inbound.js): from our opener only, with the nonce, as {trellisClip: {n, title, url, html, sel}}
    const CLIP = { type: "object", extra: "drop", keys: { trellisClip: { type: "object", extra: "drop", keys: { n: { type: "text", max: 80, pattern: /^[a-z0-9]{16,80}$/ }, title: { type: "text", max: 4096, optional: true }, url: { type: "text", max: 8192, optional: true },
      html: { type: "text", max: 3e6, multiline: true, optional: true }, sel: { type: "integer", min: 0, max: 1, optional: true } } } } };
    addEventListener("message", e => {
      if (!window.opener || e.source !== window.opener || !nonce || W.clip.from) return;
      const v = TrellisInbound.accept("clip", e.data, CLIP); const d = v && v.trellisClip; if (!d || d.n !== nonce) return;
      W.clip = { title: (d.title || "").slice(0, 300), url: (d.url || "").slice(0, 2000), html: d.html || "", sel: d.sel ? 1 : 0, from: String(e.origin).slice(0, 200) }; if (W.shown) core().then(m => m.clipDialog());
    });
    try { if (window.opener) window.opener.postMessage("trellis-clip-ready", "*"); } catch (e) { /* no opener */ }
    whenReady(() => setTimeout(() => { W.shown = true; core().then(m => m.clipDialog()); }, 600));
  }
  addStyle(".iop-s{margin:0 0 8px;font-size:12px}.iop-w{flex-wrap:wrap;gap:6px;margin-bottom:8px}.iop-f{cursor:pointer}");
  return W;
})();
