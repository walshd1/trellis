/* Live folder of Markdown files for the slip box (row 102; prefix zkx, global ZKF), loaded on first use by js/notes/zettel-tools.js
 * and js/notes/zettel-more-ui.js. File System Access API (Chromium browsers, the desktop app): the user picks a folder; every
 * note is kept there as "ID Title.md" (ZK.noteMd: front matter + Markdown), notes written here are saved there within a
 * second, and the folder is checked every few seconds: a changed file updates its note, a new file becomes a note, a removed
 * file moves its note to the trash (Undo). Only the folder's top level is read. Where the API is missing, Settings says so.
 * The folder handle is kept in IndexedDB "trellis-zkfolder" (this device); meta zkxFolder = {name, at, ws}. CONTRACT.md
 * "Slip-box extras". Tests: test/zk-more.smoke.js ZKX-10, ZKX-15.
 * Workspaces (security review): the folder belongs to the workspace it was chosen in (`ws`; none recorded = the personal
 * "default"). It is read (and new files imported) only while that workspace is open, and only that workspace's notes are
 * written to it, so a personal folder never fills a shared space and a space's notes never land in a personal folder.
 * In a shared space it is bound only after an explicit, warned opt-in (pick({shared: true})); never in an end-to-end space. */
"use strict";
const ZKF = (() => {
  const X = ZKX, IT = LXP("zkx.");
  const F = { dir: null, state: "", files: new Map(), byPid: new Map(), busy: false, timer: null, pend: new Map(), test: { every: 3000 }, log: [] };
  const isNote = p => !!(p && p.zk && !p.zk.box && p.zk.id && OrgWs.of(p) === F.ws);
  const here = () => !!F.dir && OrgWs.active() === F.ws; // read only while the folder's own workspace is open
  const spaceOf = ws => { try { return TrellisSpaces.isSpaceWs(ws) ? TrellisSpaces.get(ws) || {} : null; } catch (e) { return null; } };
  const safe = s => String(s || "").replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  const nameOf = p => safe(`${p.zk.id} ${AFP.titleOf(p)}`) + ".md";
  /* ---------- the handle, kept between sessions ---------- */
  const idb = mode => new Promise(res => { try { const r = indexedDB.open("trellis-zkfolder", 1); r.onupgradeneeded = () => r.result.createObjectStore("h"); r.onsuccess = () => res(r.result.transaction("h", mode).objectStore("h")); r.onerror = () => res(null); } catch (e) { res(null); } });
  const keep = h => idb("readwrite").then(st => st && new Promise(res => { try { const q = st.put(h, "dir"); q.onsuccess = q.onerror = () => res(); } catch (e) { res(); } }));
  /** The folder handle kept in IndexedDB from an earlier session, or null. */
  const kept = () => idb("readonly").then(st => st && new Promise(res => { const q = st.get("dir"); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }));
  const drop = () => idb("readwrite").then(st => st && st.delete("dir"));
  /** Whether the folder handle has read-write permission (asking for it when ask is set). @returns {Promise<boolean>} */
  async function allowed(h, ask) { try { const o = { mode: "readwrite" }; if ((await h.queryPermission(o)) === "granted") return true; return ask ? (await h.requestPermission(o)) === "granted" : false; } catch (e) { return false; } }

  /* ---------- files ↔ notes ---------- */
  async function write(p) {
    if (!F.dir || !isNote(p)) return; const name = nameOf(p); const old = F.byPid.get(p.id);
    if (p.deletedAt) { if (old) { try { await F.dir.removeEntry(old); } catch (e) { /* gone already */ } F.files.delete(old); F.byPid.delete(p.id); } return; }
    const md = ZK.noteMd(p); const known = F.files.get(name);
    if (known && known.pid === p.id && known.text === md && old === name) return;
    const fh = await F.dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(md); await w.close();
    const f = await fh.getFile(); F.files.set(name, { mod: f.lastModified, pid: p.id, text: md }); F.byPid.set(p.id, name); F.log.push("w:" + name);
    if (old && old !== name) { try { await F.dir.removeEntry(old); } catch (e) { /* renamed outside */ } F.files.delete(old); }
  }
  /** A file's text applied to its note (title, body, tags, properties), without writing it back. */
  function apply(pid, text, base) {
    const fm = ZK.core.frontMatter(text); const m = fm.meta; let body = fm.body.replace(/^\n+/, ""); let title = String(m.title || "").trim();
    const h = /^#\s+(.+)\n?/.exec(body); if (h) { if (!title) title = h[1].trim(); if (h[1].trim() === title) body = body.slice(h[0].length).replace(/^\n+/, ""); }
    if (!title) title = ZK.core.parseFileName(base).title || base;
    const p = AFP.get(pid); const patch = {}; if (title !== (p.title || "")) patch.title = title.slice(0, 300); if (body.replace(/\s+$/, "") !== String(p.body || "").replace(/\s+$/, "")) patch.body = body.replace(/\s+$/, "");
    X.quiet = F.busy = true;
    try {
      if (Object.keys(patch).length) AFP.update(pid, patch);
      const tags = [].concat(m.tags || []).flatMap(t => String(t).split(/[,\s]+/)).map(t => t.replace(/^#/, "").toLowerCase()).filter(Boolean);
      const z = {}; if (JSON.stringify(tags) !== JSON.stringify((ZK.index().tags.get(pid) || []))) z.tags = tags.length ? tags : undefined;
      if (Object.keys(z).length) ZK.setZk(pid, z);
    } finally { X.quiet = false; setTimeout(() => { F.busy = false; }, 0); }
    return Object.keys(patch).length > 0;
  }
  /** Read the folder's Markdown files: new or changed files become or update slip-box notes, removed ones send their note to the Trash (not on the first scan); the first scan after connecting writes out the notes the folder lacks or has older copies of. @param {boolean} [first] */
  async function scan(first) {
    if (!here() || F.scanning) return; F.scanning = true;
    try {
      const seen = new Map();
      for await (const [name, h] of F.dir.entries()) { if (h.kind !== "file" || !/\.(md|markdown)$/i.test(name) || name[0] === ".") continue; seen.set(name, h); }
      const I = ZK.index(); let changed = 0;
      for (const [name, h] of seen) {
        if (!here()) return; // the workspace changed while reading
        const f = await h.getFile(); const known = F.files.get(name); if (known && known.mod === f.lastModified) continue;
        const text = await f.text(); if (known && known.text === text) { known.mod = f.lastModified; continue; }
        const fm = ZK.core.frontMatter(text); const id = String(fm.meta.id || ZK.core.parseFileName(name.replace(/\.(md|markdown)$/i, "")).id || ""); const base = name.replace(/\.(md|markdown)$/i, "");
        let p = (known && AFP.get(known.pid)) || (id && I.byZk.get(id)) || null;
        if (p && (p.deletedAt || OrgWs.of(p) !== F.ws)) p = null;
        if (p) { if (first && !known && (p.updatedAt || 0) > f.lastModified) { F.files.set(name, { mod: f.lastModified, pid: p.id, text }); F.byPid.set(p.id, name); await write(p); continue; } if (apply(p.id, text, base)) changed++; }
        else { X.quiet = F.busy = true; try { p = ZK.importFiles([{ name, text }])[0]; } finally { X.quiet = false; setTimeout(() => { F.busy = false; }, 0); } if (!p) continue; changed++; }
        F.files.set(name, { mod: f.lastModified, pid: p.id, text }); F.byPid.set(p.id, name); F.log.push("r:" + name);
      }
      if (!first && here()) [...F.files.keys()].filter(n => !seen.has(n)).forEach(n => { const pid = F.files.get(n).pid; F.files.delete(n); if (F.byPid.get(pid) === n) F.byPid.delete(pid); const p = AFP.get(pid); if (p && !p.deletedAt) { X.quiet = F.busy = true; try { AFP.trash(pid); } finally { X.quiet = false; setTimeout(() => { F.busy = false; }, 0); } changed++; F.log.push("d:" + n); toast(IT("foldGone", "“{name}” left the folder: its note is in the trash.", { name: n }), () => { AFP.restore(pid); }); } });
      if (first && here()) for (const p of ZK.index().ns) if (!F.byPid.has(p.id)) await write(p);
      if (changed) { try { W9P.flush(); } catch (e) { /* later */ } scheduleRender(); }
      F.lastScan = Date.now();
    } catch (e) { console.error(e); F.err = String(e && e.message || e); } finally { F.scanning = false; }
  }
  /* notes written in the app go to their files (debounced per note) */
  Store.on("change", cs => {
    if (!F.dir || F.busy) return;
    cs.ops.forEach(op => { if (op.coll !== "pages" || !isNote(op.rec)) return; clearTimeout(F.pend.get(op.id)); F.pend.set(op.id, setTimeout(() => { F.pend.delete(op.id); const p = AFP.get(op.id); if (p) write(p).catch(e => { F.err = String(e.message || e); }); }, F.test.delay ?? 700)); });
  }, Store.PRIO.OBSERVE);

  /** Connect a folder handle: scan it now, then every few seconds while the live folder is on. */
  async function start(h) {
    F.ws = (TrellisStorage.meta.get("zkxFolder", null) || {}).ws || "default"; F.dir = h; F.state = "on"; F.files.clear(); F.byPid.clear(); await scan(true);
    clearInterval(F.timer); F.timer = setInterval(() => scan(false), F.test.every);
  }
  /** Choose a folder (the browser's picker) and start keeping the slip box in it. */
  async function pick(o = {}) {
    const ws = OrgWs.active(); const sp = spaceOf(ws);
    if (sp && sp.e2e) throw new Error(IT("foldE2e", "This is an end-to-end encrypted space: its notes can't be kept as plain files in a folder."));
    if (sp && !o.shared) throw new Error(IT("foldShared", "This is a shared space: every member's notes would be written to the folder, and files you add there become notes for every member."));
    const h = X.test.fsHandle || await window.showDirectoryPicker({ id: "trellis-slipbox", mode: "readwrite" });
    if (!(await allowed(h, true))) throw new Error("NotAllowedError");
    if (!X.test.fsHandle) await keep(h);
    TrellisStorage.meta.set("zkxFolder", { name: h.name, at: Date.now(), ws }); await start(h);
  }
  /** At start-up: reconnect the kept folder when the permission is still granted, else wait for the user (state "reconnect"). */
  async function boot() { const h = X.test.fsHandle || await kept(); if (!h) { F.state = "reconnect"; return; } F.handle = h; if (await allowed(h, false)) await start(h); else F.state = "reconnect"; }
  async function reconnect() { const h = F.handle || await kept(); if (!h) return pick(); if (await allowed(h, true)) await start(h); }
  /** Disconnect the live folder: stop scanning, forget the handle and the device setting. */
  async function stop() { clearInterval(F.timer); F.timer = null; F.dir = null; F.state = ""; F.files.clear(); F.byPid.clear(); TrellisStorage.meta.set("zkxFolder", null); await drop(); }
  return (X.folder = { pick, boot, reconnect, stop, scan, status: () => F.state, here, F });
})();
