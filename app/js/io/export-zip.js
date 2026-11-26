/* Export everything as one ZIP and restore it; the trash and keep-the-timer Settings choices (W9D; prefix w9d). */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { refresh, say, msgHTML, deviceId, deviceName, sec, swHTML } = W._h;

  /* ======================================================================
     4. EXPORT EVERYTHING AS ONE ZIP (VK-S01)
        trellis-export-<date>.zip: backup.json (the normal JSON backup of every workspace, restorable on its own),
        attachments/<task or project id>/<attachment id>-<name> (inline files, files in the asset store and large files
        kept in this device's IndexedDB), manifest.json (what is where, and files that live on another device).
        Restore from ZIP puts the large files back into this device's storage and hands backup.json to the usual
        Replace / Merge restore.
     ====================================================================== */
  const safeName = s => String(s || "file").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
  const seg = s => String(s).replace(/[^\w-]/g, "_").slice(0, 80); // ids are synced data too: never a "/" or ".." in a path (R19-06)
  const exportObj = () => { const d = typeof allWorkspacesData === "function" ? (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(allWorkspacesData()) : allWorkspacesData()) : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings }; return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; };
  function dataUrlBytes(u) {
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(u || "")); if (!m) return null;
    if (m[2]) { const bin = atob(m[3]); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new TextEncoder().encode(decodeURIComponent(m[3]));
  }
  async function attBytes(a) {
    if (a.kind === "link") return null;
    if (a.data) return dataUrlBytes(a.data);
    if (a.local === "idb") {
      if (a.device && a.device !== deviceId()) return null;
      const files = window.W7D && W7D.files; if (!files) return null;
      const b = await files.getFile(a.id).catch(() => null); return b ? new Uint8Array(await b.arrayBuffer()) : null;
    }
    const src = typeof attSrc === "function" ? attSrc(a) : a.url;
    if (!src || /^data:text\/plain/.test(src)) return null;
    try { const r = await (W.fetch || fetch)(src); if (!r.ok) return null; return new Uint8Array(await r.arrayBuffer()); } catch (e) { return null; }
  }
  async function buildZip() {
    const data = exportObj(); const files = [{ name: "backup.json", data: JSON.stringify(data, null, 2) }];
    const manifest = { format: "trellis-export", version: 1, exportedAt: data.exportedAt, device: deviceName() || deviceId(), files: [], missing: [] };
    const owners = data.tasks.map(t => ["task", t]).concat(data.projects.map(p => ["project", p]));
    const used = new Set();
    for (const [kind, o] of owners) {
      for (const a of (o && o.attachments) || []) {
        if (!a || !a.id || a.kind === "link") continue;
        const bytes = await attBytes(a);
        if (!bytes) { manifest.missing.push({ owner: o.id, kind, id: a.id, name: a.name || "", why: a.local === "idb" && a.device !== deviceId() ? "on " + (a.deviceName || "another device") : "unavailable" }); continue; }
        let path = `attachments/${seg(o.id)}/${seg(a.id)}-${safeName(a.name)}`; if (used.has(path)) path += "-" + used.size; used.add(path);
        files.push({ name: path, data: bytes });
        manifest.files.push({ path, owner: o.id, kind, id: a.id, name: a.name || "", size: bytes.length, type: a.type || "", local: a.local === "idb" });
      }
    }
    files.splice(1, 0, { name: "manifest.json", data: JSON.stringify(manifest, null, 2) });
    return { bytes: Zip.write(files), manifest };
  }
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
  async function restoreZip(file) {
    const entries = await Zip.read(file);
    const get = n => entries.find(e => e.name === n);
    const bj = get("backup.json"); if (!bj) throw new Error(IT("zipNoBackup", "This ZIP has no backup.json."));
    const data = JSON.parse(new TextDecoder().decode(bj.data));
    let man = null; try { const m = get("manifest.json"); man = m ? JSON.parse(new TextDecoder().decode(m.data)) : null; } catch (e) { man = null; }
    const files = window.W7D && W7D.files; let put = 0;
    if (man && Array.isArray(man.files) && files) {
      const byId = {}; man.files.filter(x => x.local).forEach(x => { byId[x.id] = x; });
      for (const coll of [data.tasks || [], data.projects || []]) for (const o of coll) for (const a of (o && o.attachments) || []) {
        const x = a && byId[a.id]; const e = x && get(x.path); if (!e) continue;
        await files.putFile(a.id, new Blob([e.data], { type: a.type || "application/octet-stream" }));
        a.device = deviceId(); a.deviceName = deviceName() || a.deviceName || ""; put++;
      }
    }
    W.lastRestore = { put };
    const json = new File([JSON.stringify(data)], "backup.json", { type: "application/json" });
    if (ACT["fl-change"]) ACT["fl-change"]({ files: [json], value: "", dataset: { do: "restore-file" } }, null, {});
    return put;
  }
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
