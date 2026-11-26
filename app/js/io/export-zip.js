/* Export everything as one ZIP and restore it; the trash and keep-the-timer Settings choices (W9D; prefix w9d). */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { refresh, say, msgHTML, sec, swHTML } = W._h;

  /* ======================================================================
     4. EXPORT EVERYTHING AS ONE ZIP (VK-S01)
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
  function deliver(filename, data, type) {
    W.saved = { filename, size: data.length, bytes: data };
    const blob = new Blob([data], { type });
    if (typeof CAP !== "undefined" && CAP.downloads && CAP.downloads.save) {
      Promise.resolve(CAP.downloads.save(new File([blob], filename, { type }))).then(() => toast(IT("zipSaved", "Saved {name}", { name: filename })), () => toast(IT("zipNotSaved", "The file wasn't saved.")));
      return;
    }
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      toast(IT("zipSaved", "Saved {name}", { name: filename }));
    } catch (e) { toast(IT("zipNotSaved", "The file wasn't saved.")); }
  }
  ACT["w9d-zip"] = async () => {
    if (W.busy.zip || typeof Zip === "undefined" || !Zip.write) return;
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
     5. TRASH: 30-DAY PRESET (VK-TR05). Same setting as "Keep trash for (days)"; an explicit choice is never migrated.
     ====================================================================== */
  const TRASH = [[30, () => IT("trash30", "30 days (Vikunja)")], [90, () => IT("trash90", "90 days (Mindwtr)")]];
  sec("w9d-trash", () => IT("trashTitle", "Empty the trash after"), () => { const d = S.settings.trashDays || 90; return `<span class="seg" role="group" aria-label="${esc(IT("trashTitle", "Empty the trash after"))}">${TRASH.map(([n, l]) => `<button type="button" class="${d === n ? "on" : ""}" aria-pressed="${d === n}" data-act="w9d-trash" data-v="${n}">${esc(l())}</button>`).join("")}</span>${TRASH.some(([n]) => n === d) ? "" : ` <span class="muted w9d-small">${esc(IT("trashOther", "Now: {count, plural, one {# day} other {# days}}", { count: d }))}</span>`}`; }, "data");
  ACT["w9d-trash"] = el => { const n = +el.dataset.v; if (![30, 90].includes(n)) return; S.settings.trashDays = n; S.settings.trashDaysSet = true; saveSettings(); refresh(); };

  /* ======================================================================
     6. KEEP THE TIMER RUNNING WHEN THE TRACKED TASK IS DONE (SP-TT05). settings.keepTrackingOnDone (synced);
        js/tasks/time-tracking.js's completion hook checks it, so the timer, its time and the "start the next My Day task" choice
        are left alone while it is on.
     ====================================================================== */
  sec("w9d-track", () => IT("trackTitle", "When the tracked task is done"), () => swHTML("w9d-keep", !!S.settings.keepTrackingOnDone, IT("trackKeep", "Keep the timer running"), IT("trackKeepSub", "Like Super Productivity: time keeps counting on the done task until you stop or switch. Off: tracking stops (or moves to the next My Day task)."), ""), "time");
  ACT["w9d-keep"] = el => { S.settings.keepTrackingOnDone = !!el.checked; saveSettings(); };
})();
