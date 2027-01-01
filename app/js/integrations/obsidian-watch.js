/* Obsidian vault: watch a vault folder and write completions back (File System Access API; prefix w5b, strings w5b.obs*).
 * Part 1 is pure (W5B in the page, module.exports in Node): toggleCheckbox, setTaskNoteStatus and normTitle change one checkbox or
 * a TaskNotes file's status and nothing else. Part 2 (Chromium and the installed app, on W5BUI): connect a vault folder (its handle
 * in IndexedDB "w5b-obs", options in localStorage w5b-obs-v1), import its checkboxes and TaskNotes files through ImportFormats.obsidian,
 * re-read changed notes (FileSystemObserver, else polling) and write completions and reopenings back (W5BUI.writeBack).
 * The "obsidian" Lazy group: js/integrations/obsidian-vault.js keeps the start-up stubs (the Settings section, whose body is
 * W5BUI.obsSettingsHTML, and the completion hooks) and loads this file at start-up when a vault is connected, else on first use.
 * Registers (once loaded): ACT w5b-obs-pick, -again, -scan, -off, -opt. Tests: test/wave5-big.test.js (pure part),
 * test/wave5-big.smoke.js W5B-S06, test/wave6-data.smoke.js, test/html-tag.smoke.js (HT-62). */
"use strict";
(() => {
  /** A checkbox title without tags, Tasks-plugin dates and fields, recurrence and priority marks: how a task is matched to its line. */
  const normTitle = s => String(s || "").replace(/(^|\s)#[^\s#]+/g, " ").replace(/(📅|🗓️?|⏳|🛫|✅|➕|❌)️?\s*\d{4}-\d{2}-\d{2}/gu, " ").replace(/[[(]\s*[a-zA-Z]+::[^\])]*[\])]/g, " ").replace(/🔁️?[^📅🗓⏳🛫✅➕❌🔺⏫🔼🔽⏬#\n]*/gu, " ").replace(/(🔺|⏫|🔼|🔽|⏬)/gu, " ").replace(/(🆔|⛔)️?\s*\S+/gu, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const BOX = /^(\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s+)(?!\s)(.*)$/;
  /** Toggle one inline checkbox. hint {line (1-based), title}. Only the marker changes. → {text, line} | {error}. */
  function toggleCheckbox(text, hint, done) {
    const lines = String(text).split("\n"); const want = normTitle(hint.title);
    const matches = i => { const m = BOX.exec(lines[i] || ""); return m && normTitle(m[4]) === want ? m : null; };
    let idx = -1;
    if (hint.line && matches(hint.line - 1)) idx = hint.line - 1;
    else { const all = lines.map((_, i) => i).filter(i => matches(i)); if (all.length === 1) idx = all[0]; else return { error: all.length ? "ambiguous" : "not_found" }; }
    const m = BOX.exec(lines[idx]); const mark = done ? "x" : " ";
    if ((m[2].toLowerCase() === "x") === !!done) return { text: String(text), line: idx + 1, unchanged: true };
    lines[idx] = m[1] + mark + m[3] + m[4]; return { text: lines.join("\n"), line: idx + 1 };
  }
  /** TaskNotes file: set frontmatter status (done / open) and completedDate. → {text} | {error}. */
  function setTaskNoteStatus(text, done, date) {
    const s = String(text); const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(s); if (!m) return { error: "no_frontmatter" };
    let fm = m[1].split(/\r?\n/);
    const has = fm.some(l => /^status\s*:/.test(l)); if (!has) return { error: "no_status" };
    fm = fm.map(l => (/^status\s*:/.test(l) ? `status: ${done ? "done" : "open"}` : l)).filter(l => !/^completedDate\s*:/.test(l));
    if (done) fm.push(`completedDate: ${date}`);
    return { text: "---\n" + fm.join("\n") + "\n---" + s.slice(m[0].length) };
  }
  const api = { toggleCheckbox, setTaskNoteStatus, normTitle };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT, everyTask, refresh, route } = W._h;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  /* 6. Obsidian vault: watch and write completions back (Mindwtr 247). Chromium / installed app: File System Access API.
     Settings in localStorage w5b-obs-v1 {group, requiredTag, writeBack, vault}; the folder handle in IndexedDB. */
  const OBS_KEY = "w5b-obs-v1";
  /** The vault options {group, requiredTag, writeBack, vault} from localStorage, with defaults. */
  const obsCfg = () => { try { return Object.assign({ group: "note", requiredTag: "", writeBack: true }, SafeJSON.or(localStorage.getItem(OBS_KEY), null) || {}); } catch (e) { return { group: "note", requiredTag: "", writeBack: true }; } };
  const obsSave = c => { try { localStorage.setItem(OBS_KEY, JSON.stringify(c)); } catch (e) { /* storage full or blocked: it holds until the page closes */ } };
  const fsOK = () => typeof window.showDirectoryPicker === "function";
  const O = W.obs = { handle: null, perm: "none", sigs: null, paths: null, timer: null, busy: false, last: 0, scans: 0, writes: 0, files: 0, observer: null, lastRes: null, err: "", deb: undefined };
  /** Run fn on the "kv" store of IndexedDB "w5b-obs" (the folder handle) in a transaction of mode. → Promise of the request's result */
  const kv = (mode, fn) => new Promise((res, rej) => { try { const rq = indexedDB.open("w5b-obs", 1); rq.onupgradeneeded = () => rq.result.createObjectStore("kv"); rq.onsuccess = () => { const tx = rq.result.transaction("kv", mode); const r = fn(tx.objectStore("kv")); tx.oncomplete = () => res(r && r.result); tx.onerror = tx.onabort = () => rej(tx.error); }; rq.onerror = () => rej(rq.error); } catch (e) { rej(e); } });
  /** The permission state for the vault handle (read, or read-write with write-back on); ask: request it when not granted. → "granted" or other */
  async function permOf(h, ask) { try { const o = { mode: obsCfg().writeBack ? "readwrite" : "read" }; let p = h.queryPermission ? await h.queryPermission(o) : "granted"; if (p !== "granted" && ask && h.requestPermission) p = await h.requestPermission(o); return p; } catch (e) { return "denied"; } }
  /** Collect the vault's Markdown files under dir (hidden folders and node_modules skipped, depth-limited) into out with their paths;
   *  big: over 2 MB, never read but still there. */
  async function walk(dir, prefix, out, depth) {
    for await (const [name, h] of dir.entries()) {
      if (name.startsWith(".") || name === "node_modules") continue;
      const path = prefix ? prefix + "/" + name : name;
      if (h.kind === "directory") { if (depth < 12) await walk(h, path, out, depth + 1); }
      else if (/\.md$/i.test(name)) { const f = await h.getFile(); out.push({ path, handle: h, file: f, big: f.size > 2e6, sig: f.lastModified + ":" + f.size }); }
    }
    return out;
  }
  /** A vault that had notes and reads as empty is a drive or cloud folder that is not there just now: nothing is removed, and Settings says so. */
  function looksEmpty(vault) {
    O.err = IT("obsEmpty", "{name} looks empty, so nothing was removed from Trellis. Is its drive or cloud folder connected?", { name: vault });
    if (route().startsWith("settings")) refresh();
    return null;
  }
  /** This library's tasks that came from the notes paths of vault. */
  const tasksOf = (vault, paths) => everyTask().filter(t => !t.deletedAt && t.ext && t.ext.system === "obsidian" && t.obsVault === vault && (typeof TrellisSpaces !== "object" || TrellisSpaces.ownRec(t)) && paths.includes(String(t.ext.id).split("#")[0]));
  const canScan = () => !!O.handle && !O.busy && !W.sandbox && O.perm === "granted";
  /** Re-read the vault: changed and new notes are imported (ImportFormats.obsidian through ImportUI.applyPlan), deleted notes remove their tasks. → counts or null */
  async function obsScan(force) {
    if (!canScan()) return null;
    O.busy = true;
    try {
      const files = await walk(O.handle, "", [], 0); O.files = files.length; const cfg = obsCfg(); const vault = O.handle.name || cfg.vault || "Vault";
      const prev = O.sigs || {}; const now = {}; files.forEach(f => { now[f.path] = f.sig; });
      const changed = files.filter(f => !f.big && (force || prev[f.path] !== f.sig));
      if (!files.length && Object.keys(prev).length) return looksEmpty(vault);
      const gone = O.sigs ? Object.keys(prev).filter(p => !(p in now)) : [];
      O.sigs = now; O.last = Date.now(); O.scans++;
      let res = { created: 0, updated: 0, removed: 0 };
      if (changed.length) await Lazy.load("importers").catch(() => {}); // ImportFormats.obsidian (Lazy group "importers", js/io/import-ui.js)
      if (changed.length && typeof ImportFormats !== "undefined" && window.ImportUI && window.ImportUI.applyPlan) {
        const texts = []; for (const f of changed) texts.push({ path: f.path, name: f.path.split("/").pop(), text: await f.file.text() });
        const plan = ImportFormats.obsidian(texts, { vault, group: cfg.group, requiredTag: cfg.requiredTag, now: new Date(), keepTags: true }); /* w6d: tags stay in titles (Mindwtr) */
        if (!plan.error) { const rec = window.ImportUI.applyPlan(plan, { update: true, src: "Obsidian", batch: "obs-watch" }); res.created = rec.tasks.length; res.updated = rec.updated.length; rec.tasks.forEach(id => { const t = S.tasks[id]; if (t) { t.obsVault = vault; saveTask(t); } }); }
      }
      if (gone.length) tasksOf(vault, gone).forEach(t => { trashTask(t.id, { silent: true }); res.removed++; });
      O.lastRes = res; O.err = ""; if (route().startsWith("settings")) refresh();
      return res;
    } catch (e) { O.err = String((e && e.message) || e); return null; } finally { O.busy = false; }
  }
  /** Start watching the connected vault: a FileSystemObserver where there is one, else a poll timer. */
  function obsStart() {
    clearInterval(O.timer); O.timer = null; try { if (O.observer) O.observer.disconnect(); } catch (e) { /* stopped already */ } O.observer = null;
    if (!O.handle || O.perm !== "granted") return;
    if (typeof window.FileSystemObserver === "function") { try { O.observer = new window.FileSystemObserver(() => { clearTimeout(O.deb); O.deb = setTimeout(() => obsScan(false), 800); }); const pr = O.observer.observe(O.handle, { recursive: true }); if (pr && pr.catch) pr.catch(() => { try { O.observer.disconnect(); } catch (x) { /* polling goes on without the observer */ } O.observer = null; }); } catch (e) { O.observer = null; } }
    O.timer = setInterval(() => { if (!document.hidden) obsScan(false); }, O.observer ? 60000 : 5000);
  }
  /** Connect a vault folder handle: remember it, ask for permission (ask), scan it and start watching. */
  async function obsConnect(h, ask) {
    O.handle = h; O.sigs = null; O.perm = await permOf(h, ask);
    const c = obsCfg(); c.vault = h.name; obsSave(c);
    if (O.perm === "granted") { await obsScan(true); obsStart(); }
    refresh(); return O.perm;
  }
  W.obsConnect = obsConnect; W.obsScan = obsScan;
  ACT["w5b-obs-pick"] = async () => {
    if (!fsOK()) return;
    let h; try { h = await window.showDirectoryPicker({ id: "trellis-obsidian", mode: obsCfg().writeBack ? "readwrite" : "read" }); } catch (e) { return; }
    let kept = true; try { await kv("readwrite", s => s.put(h, "handle")); } catch (e) { kept = false; }
    await obsConnect(h, true); toast(kept ? IT("obsOn", "Watching {name}. Changes in the vault show up here.", { name: h.name }) : IT("obsOnce", "Watching {name} until Trellis closes: this device couldn't remember the folder.", { name: h.name }));
  };
  ACT["w5b-obs-again"] = async () => { if (O.handle) await obsConnect(O.handle, true); };
  ACT["w5b-obs-scan"] = async () => { const r = await obsScan(true); if (r) toast(IT("obsScanned", "Vault scanned: {created} new, {updated} updated, {removed} removed", r)); };
  ACT["w5b-obs-off"] = async () => { clearInterval(O.timer); O.handle = null; O.sigs = null; O.perm = "none"; try { await kv("readwrite", s => s.delete("handle")); } catch (e) { toast(IT("obsOffFail", "Trellis couldn't forget the folder. It may be watched again after a restart: try once more then.")); } refresh(); };
  ACT["w5b-obs-opt"] = el => { const c = obsCfg(); c[el.dataset.k] = el.type === "checkbox" ? !!el.checked : el.value.trim(); obsSave(c); if (el.dataset.k !== "writeBack" && O.handle) obsScan(true); };
  if (fsOK()) kv("readonly", s => s.get("handle")).then(async h => { if (h && !O.handle) { O.handle = h; O.perm = await permOf(h, false); if (O.perm === "granted") { await obsScan(false); obsStart(); } } }).catch(() => {});
  /** The file handle at a vault path (folders walked from the vault root). */
  async function fileAt(path) { let dir = O.handle; const segs = path.split("/"); for (const s of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(s); return dir.getFileHandle(segs[segs.length - 1]); }
  /** Write a task's completion (done) or reopening back to its note: the checkbox line or the TaskNotes status; refuses unless the line is found exactly once. → result or null */
  async function writeBack(t, done) {
    const cfg = obsCfg(); if (!cfg.writeBack || !O.handle || O.perm !== "granted" || W.sandbox || !t || !t.ext || t.ext.system !== "obsidian") return null;
    if (t.obsVault && O.handle.name && t.obsVault !== O.handle.name) return null;
    const id = String(t.ext.id); const path = id.split("#")[0];
    try {
      const fh = await fileAt(path); const text = await (await fh.getFile()).text();
      const tn = !id.includes("#");
      const lm = /\(line (\d+)\)/.exec(t.notes || "");
      const r = tn ? W5B.setTaskNoteStatus(text, done, today()) : W5B.toggleCheckbox(text, { line: lm ? +lm[1] : 0, title: t.title }, done);
      if (r.error) { toast(IT("obsWbFail", "Couldn't update “{title}” in {file}: the line wasn't found exactly once. Nothing was changed.", { title: t.title.slice(0, 40), file: path })); return r; }
      if (r.unchanged) return r;
      const w = await fh.createWritable(); await w.write(r.text); await w.close(); O.writes++;
      const f2 = await fh.getFile(); if (O.sigs) O.sigs[path] = f2.lastModified + ":" + f2.size;
      return r;
    } catch (e) { toast(IT("obsWbErr", "Couldn't write to the vault: {msg}", { msg: String((e && e.message) || e).slice(0, 120) })); return { error: "io" }; }
  }
  W.writeBack = writeBack;
  // completing / reopening a vault task calls writeBack: the hooks are js/integrations/obsidian-vault.js's (start-up)
  /** Settings → Obsidian vault (the section itself is js/integrations/obsidian-vault.js's Lazy.settings stub). */
  W.obsSettingsHTML = () => {
    const c = obsCfg();
    if (!fsOK()) return String(html`<p class="muted w5b-small">${IT("obsNoFs", "Watching a vault needs a browser that can open folders (Chrome or Edge, or the installed Trellis app built on them). Here, use Settings → Data → Import → Obsidian to import the vault again when it changes.")}</p><button type="button" class="btn" disabled>${IT("obsPick", "Choose vault folder…")}</button>`);
    const st = !O.handle ? IT("obsNone", "No vault connected.") : O.perm !== "granted" ? IT("obsPerm", "Trellis needs your permission again to read {name}.", { name: O.handle.name }) : IT("obsState", "Watching {name}: {files} notes, last checked {when}.", { name: O.handle.name, files: O.files, when: O.last ? new Date(O.last).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }) : "—" });
    return String(html`<p class="muted w5b-small">${IT("obsHelp", "Connect your Obsidian vault folder: Trellis imports its checkboxes and TaskNotes files, re-reads notes that change (deleted notes remove their tasks), and when you complete or reopen one of those tasks here it changes only that checkbox (or the TaskNotes status) in the note. If the line can't be found exactly once, nothing is written.")}</p>
      <p class="w5b-small" role="status">${st}${O.lastRes ? " " + IT("obsLast", "Last change: {created} new, {updated} updated, {removed} removed.", O.lastRes) : ""}</p>${O.err ? html`<p class="callout w5b-small" role="alert">${O.err}</p>` : ""}
      <div class="fl-grid"><label>${IT("obsGroup", "Put tasks in")}<select class="ctl" data-act-change="w5b-obs-opt" data-k="group">${[["note", IT("obsGNote", "A project per note")], ["folder", IT("obsGFolder", "A project per folder")], ["inbox", IT("obsGInbox", "The Inbox")]].map(([v, l]) => html`<option value="${v}" ${c.group === v ? "selected" : ""}>${l}</option>`)}</select></label>
      <label>${IT("obsReq", "Only checkboxes tagged")}<input class="ctl" data-act-change="w5b-obs-opt" data-k="requiredTag" value="${c.requiredTag || ""}" placeholder="#task"></label></div>
      <label class="switch"><input type="checkbox" data-act-change="w5b-obs-opt" data-k="writeBack" ${c.writeBack ? "checked" : ""}><span>${IT("obsWb", "Write completions back to the vault")}</span></label>
      <div class="fl-inline"><button type="button" class="btn" data-act="w5b-obs-pick">${O.handle ? IT("obsRepick", "Choose another folder…") : IT("obsPick", "Choose vault folder…")}</button>${O.handle && O.perm !== "granted" ? html`<button type="button" class="btn primary" data-act="w5b-obs-again">${IT("obsAllow", "Allow access")}</button>` : ""}${O.handle && O.perm === "granted" ? html`<button type="button" class="btn sm" data-act="w5b-obs-scan">${IT("obsRescan", "Rescan vault")}</button>` : ""}${O.handle ? html`<button type="button" class="btn sm" data-act="w5b-obs-off">${IT("obsOff", "Disconnect")}</button>` : ""}</div>`);
  };
})();
