/* Export everything as one ZIP and restore it, the part loaded on first use (W9D; prefix w9d; js/io/export-zip.js loads it):
 * building trellis-export-<date>.zip (backup.json, attachments/, manifest.json) and reading one back. Sets W9D._z.
 * Loaded lazily by js/io/export-zip.js (ACT w9d-zip, w9d-zip-restore). Tests: test/wave9-data.smoke.js, test/files-safety.smoke.js. */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { deviceId, deviceName } = W._h;
  const { safeName } = Zip; // js/io/zip.js
  const seg = s => String(s).replace(/[^\w-]/g, "_").slice(0, 80); // synced ids: no path (R19-06)
  /** The export object: every workspace's data (shared spaces through TrellisSpaces.forExport), as in a JSON backup. */
  const exportObj = () => { const d = typeof allWorkspacesData === "function" ? (typeof TrellisSpaces === "object" ? TrellisSpaces.forExport(allWorkspacesData()) : allWorkspacesData()) : { tasks: Object.values(S.tasks), projects: Object.values(S.projects), areas: S.settings.areas || [], settings: S.settings }; return { version: 2, exportedAt: new Date().toISOString(), tasks: d.tasks, projects: d.projects, areas: d.areas || [], settings: d.settings }; };
  /** A data: URL's bytes (base64 or percent-encoded). → Uint8Array or null */
  function dataUrlBytes(u) {
    const m = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(String(u || "")); if (!m) return null;
    if (m[2]) { const bin = atob(m[3]); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new TextEncoder().encode(decodeURIComponent(m[3]));
  }
  /** An attachment's bytes: inline data, this device's large-file store, or the asset store; null for links and files this device doesn't have. → Promise */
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
  /** Build trellis-export-<date>.zip: backup.json, a manifest and every attachment this device holds under attachments/<owner>/<id>-<name>. → Promise of the ZIP bytes */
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
  /** Restore: large files back into this device's storage, then backup.json through the usual restore screen. */
  async function restoreZip(file) {
    const imp = Lazy.load("importers").catch(() => {}); // the restore reads backup.json with Importers.backup (Lazy group "importers")
    const entries = await Zip.read(file);
    const get = n => entries.find(e => e.name === n);
    const bj = get("backup.json"); if (!bj) throw new Error(IT("zipNoBackup", "This ZIP has no backup.json."));
    const pr = SafeJSON.parse(new TextDecoder().decode(bj.data)); if (!pr.ok) throw new Error(pr.error.message); const data = pr.value;
    let man = null; try { const m = get("manifest.json"); man = m ? SafeJSON.or(new TextDecoder().decode(m.data), null, { maxBytes: 4194304, maxDepth: 32 }) : null; } catch (e) { man = null; }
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
    const json = new File([JSON.stringify(data)], "backup.json", { type: "application/json" }); await imp;
    if (ACT["fl-change"]) ACT["fl-change"]({ files: [json], value: "", dataset: { do: "restore-file" } }, null, {});
    return put;
  }
  W._z = { buildZip, restoreZip, attBytes, dataUrlBytes }; // attBytes, dataUrlBytes: js/io/io-more-core.js (space Markdown export)
})();
