/* Settings → Data → More importers, the part loaded on first use (Lazy group "importers", registered by js/io/import-ui.js, after
 * js/io/importers.js and js/io/importers-more.js): reading import files (ZIP, folders, Outlook CSV), each source's plan
 * (ImportUI.parseKind), the preview modal (ImportUI.preview, also used by js/io/sign-in-import.js), confirming an import with progress
 * and Cancel and the Planka server form. Applying and undoing plans, the interrupted import offer, ImportUI.deliver / dataNow and the
 * section's HTML stay at start-up in js/io/import-ui.js, which also holds this file's ACT stubs
 * (Lazy.act) at their old place: io-file, io-import-<source>, io-obs-opt, io-dupes, io-apply, io-cancel, io-undo,
 * form:io-planka. Prefix io, strings io.*. Tests: test/io-extra.smoke.js, test/r11.smoke.js, test/r12.smoke.js,
 * test/inbox-mode.smoke.js, test/features.smoke.js, test/html-tag.smoke.js (HT-30: the markup is the same as before the html
 * tag). CONTRACT.md section 5 "Lazy groups". */
"use strict";
(function () {
  const W = ImportUI;
  const { IT, refresh } = W._h;
  const { SRC, extIndex, matchFor, wsLabel, projectReuse, undoAny } = W._i; // js/io/import-ui.js
  const { applyPlanAsync, undoneMsg } = W;
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic); // an icon, kept as markup in an html template
  if (typeof Importers !== "undefined") Object.assign(Importers, { vikunja: ImportFormats.vikunja, trello: ImportFormats.trello, wekan: ImportFormats.wekan, planka: ImportFormats.planka, msTodo: ImportFormats.msTodo, ics: ImportFormats.ics, remindersCSV: ImportFormats.remindersCSV, taskpaper: ImportFormats.taskpaper, obsidian: ImportFormats.obsidian, toTaskPaper: ImportFormats.toTaskPaper, toHTML: ImportFormats.toHTML, toTodoistCSV: ImportFormats.toTodoistCSV });
  /* ---------- importers: reading files ---------- */
  async function readFiles(el) {
    const out = []; const fs = [...(el.files || [])]; el.value = "";
    for (const f of fs) {
      const rel = f.webkitRelativePath || f.name;
      if (/\.zip$/i.test(f.name)) {
        if (typeof Zip === "undefined") throw new Error(IT("noZip", "ZIP files can't be read here."));
        const inner = await Zip.textFiles(f, /\.(json|md|markdown|ics|csv|txt|taskpaper)$/i);
        inner.forEach(x => out.push({ name: x.name, path: x.path, text: x.text, zip: f.name }));
      } else out.push({ name: f.name, path: rel, text: await TrellisInbound.fileText("import", f) }); // inbound boundary (lib/inbound.js): size, name, no binary
      if (/\.zip$/i.test(f.name)) out.forEach(x => { if (x.zip === f.name && !x.zipSrc) Object.defineProperty(x, "zipSrc", { value: f, enumerable: false }); }); // binary entries (Vikunja attachments)
    }
    return out;
  }
  /** An Obsidian vault from picked files: its name (the common top folder, else the ZIP's name) and the files with paths relative to it. */
  function vaultOf(files) {
    const first = files.map(f => String(f.path || "").split("/")[0]);
    const common = files.length && files.every(f => String(f.path).includes("/")) && first.every(x => x === first[0]) ? first[0] : null;
    const vault = common || (files[0] && files[0].zip ? files[0].zip.replace(/\.zip$/i, "") : "Vault");
    return { vault, files: files.map(f => Object.assign({}, f, { path: common ? f.path.slice(common.length + 1) : f.path })) };
  }
  /** Any importer's plan for the files; a file an importer chokes on is an error in the preview, never an uncaught
      exception (red team R11-06). */
  function parseKind(kind, files, opts) {
    try { return parseKindNow(kind, files, opts); } catch (e) { console.error(e); return { error: IT("parseFail", "This file could not be read: {msg}", { msg: String((e && e.message) || e).slice(0, 200) }) }; }
  }
  /** The import plan for files of a source (kind: vikunja, trello, mstodo, wekan, planka, reminders, outlook, clickup, taskpaper, obsidian, taskwarrior); a JSON file of another known source is read as that one. May throw (parseKind catches). */
  function parseKindNow(kind, files, opts) {
    const now = new Date(); const o = Object.assign({ now }, opts || {});
    if (!files.length) return { error: IT("noFiles", "No readable files were found.") };
    if (kind === "obsidian") { const v = vaultOf(files); return ImportFormats.obsidian(v.files, Object.assign({ vault: v.vault }, o)); }
    if (kind === "outlook") return ImportFormats.outlookTasksCSV(files[0].text, Object.assign({ fileName: files[0].name, legacy: files[0].legacy }, o)); // js/io/outlook-tasks.js
    if (kind === "clickup") return ImportFormats.clickupCSV(files[0].text, Object.assign({ name: files[0].name.replace(/\.csv$/i, "") }, o)); // js/io/clickup-csv.js
    if (kind === "taskpaper") return ImportFormats.taskpaper(files.map(f => f.text).join("\n"), Object.assign({ contexts: allContexts() }, o)); // @home naming an existing context imports as that context
    if (kind === "reminders") {
      const icsF = files.filter(f => /\.ics$/i.test(f.name) || /BEGIN:VCALENDAR/.test(f.text.slice(0, 200)));
      if (icsF.length) { let plan = null; for (const f of icsF) { const r = ImportFormats.ics(f.text, Object.assign({}, o, { name: f.name.replace(/\.ics$/i, ""), plan: plan || undefined })); if (r.error) { if (icsF.length === 1) return r; continue; } plan = r; } return plan ? finishPlan(plan) : { error: IT("noTodos", "The calendar files have no reminders.") }; }
      return ImportFormats.remindersCSV(files[0].text, Object.assign({ name: files[0].name.replace(/\.csv$/i, "") }, o));
    }
    if (kind === "vikunja") { const r = files.some(f => f.zip) ? ImportFormats.vikunja(files, o) : ImportFormats.vikunja(files[0].text, o); return r; }
    const twText = files.map(f => f.text).join("\n"); // Taskwarrior: a JSON array or one task per line (js/taskwarrior/taskwarrior.js)
    if (kind === "taskwarrior" || TWA.isTw(TWA.readExport(twText))) return TWA.toPlan(twText, { t: (k, fb, v) => IT("tw." + k, fb, v) });
    const f = files.find(x => /\.json$/i.test(x.name)) || files[0];
    let d; try { const r = SafeJSON.parse(f.text); if (!r.ok) throw 0; d = r.value; } catch (e) { return { error: IT("badJson", "The file is not valid JSON.") }; }
    const det = ImportFormats.detectJSON(d); const use = det && det !== kind && ["trello", "wekan", "planka", "mstodo", "vikunja"].includes(det) ? det : kind;
    const fn = { trello: ImportFormats.trello, wekan: ImportFormats.wekan, planka: ImportFormats.planka, mstodo: ImportFormats.msTodo, vikunja: ImportFormats.vikunja }[use];
    const r = fn(d, o);
    if (!r.error && use !== kind) { r.warnings.unshift(IT("detected", "This file is a {src} export, so it was read as one.", { src: SRC[use] })); r.src = SRC[use]; }
    return r;
  }
  /** Counts and tag clean-up for a plan built from several calendar files (ImportFormats.ics with a shared plan). */
  function finishPlan(p) { // ics() with a shared plan leaves counting to us
    const c = p.counts; c.tasks = p.tasks.length; c.projects = p.projects.length; c.areas = 0; c.sections = 0; c.steps = 0; c.done = p.tasks.filter(t => t.status === "done").length; c.subtasks = p.tasks.filter(t => t.parentKey).length;
    p.tasks.forEach(t => { t.tags = [...new Set((t.tags || []).map(x => String(x).trim().toLowerCase()).filter(Boolean))]; t.contexts = t.contexts || []; if (t.links && !t.links.length) delete t.links; });
    delete p._n; return p;
  }

  W.parseKind = parseKind;
  W.preview = () => preview(); // js/io/sign-in-import.js: sign-in importers (Trello, Microsoft To Do) reuse the preview

  /* ---------- importers: preview modal ---------- */
  function preview() {
    const pd = W.pending; if (!pd) return;
    const plan = pd.plan; const src = plan.src || SRC[pd.kind];
    if (plan.error) { openModal(String(html`<h2>${IT("cantTitle", "Can't import from {src}", { src })}</h2><p class="sub">${pd.name}</p><p class="io-err" role="alert">${plan.error}</p><p class="sub">${IT("nothing", "Nothing was imported.")}</p>${pd.kind === "obsidian" ? obsOpts(pd) : ""}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("close", "Close")}</button></div>`)); return; }
    const idx = extIndex(); const kinds = plan.tasks.map(t => matchFor(t, idx));
    const dupes = kinds.filter(m => m.kind === "dup").length, trashed = kinds.filter(m => m.kind === "trashed").length;
    const away = kinds.filter(m => m.kind === "elsewhere"); const fresh = plan.tasks.length - dupes - trashed - away.length;
    const awayNames = [...new Set(away.map(m => wsLabel(m.ex)))].slice(0, 5).join(", ");
    const reuse = projectReuse(plan); const reused = Object.values(reuse).filter(Boolean).length;
    const c = plan.counts; const pname = {}; plan.projects.forEach(p => { pname[p.key] = p.name; });
    const chips = [[fresh, IT("kNew", "new tasks")], [dupes, IT("kDup", "already imported")], [trashed, IT("kTrashed", "in the Trash, left there")], [away.length, IT("kElsewhere", "in another workspace, skipped")], [plan.projects.length - reused, IT("kProj", "new projects")], [reused, IT("kProjEx", "existing projects")], [c.sections, IT("kSec", "sections")], [c.subtasks, IT("kSub", "subtasks")], [c.steps, IT("kSteps", "checklist items")], [c.done, IT("kDone", "completed")], [c.skipped, LX("w13c.kSkipped", "rows skipped")]]
      .filter(([n]) => n).map(([n, l]) => html`<span class="chip io-kpi"><b>${n}</b> ${l}</span>`);
    const STAT = typeof STATUS !== "undefined" ? STATUS : {};
    const sample = plan.tasks.slice(0, 8).map(t => html`<tr><td>${t.title}${t.parentKey ? html` <span class="muted">${IT("subtask", "(subtask)")}</span>` : ""}</td><td>${pname[t.projectKey] || IT("inboxCol", "Inbox")}</td><td>${STAT[t.status] || t.status}</td><td>${t.due || t.planned || ""}</td><td>${(t.tags || []).concat((t.contexts || []).map(x => "@" + x)).join(", ")}</td></tr>`);
    const n = pd.update ? fresh + dupes : fresh;
    const awayNote = away.length ? html`<p class="io-warn" role="note">${IT("elsewhereNote", "Tasks already imported into another workspace ({names}): {n}. They are skipped here; open that workspace to update them.", { n: away.length, names: awayNames })}</p>` : "";
    openModal(String(html`<h2>${IT("pvTitle", "Import from {src}", { src })}</h2><p class="sub">${pd.name} · ${IT("pvSub", "Check the preview. Nothing is added until you confirm, and you can undo the import afterwards.")}</p>
      ${pd.kind === "obsidian" ? obsOpts(pd) : ""}
      <div class="io-kpis">${chips.length ? chips : html`<span class="chip">${IT("kNone", "Nothing to import")}</span>`}</div>${awayNote}
      ${plan.mapping && plan.mapping.length ? html`<h3 class="io-h">${IT("mapTitle", "How fields map")}</h3><div class="io-scroll"><table class="io-table io-map"><thead><tr><th>${src}</th><th>Trellis</th></tr></thead><tbody>${plan.mapping.map(([a, b]) => html`<tr><td>${a}</td><td>${b}</td></tr>`)}</tbody></table></div>` : ""}
      ${plan.warnings.length ? html`<ul class="io-warn">${plan.warnings.slice(0, 8).map(w => html`<li>${w}</li>`)}${plan.warnings.length > 8 ? html`<li>${IT("more", "{n} more", { n: plan.warnings.length - 8 })}</li>` : ""}</ul>` : ""}
      ${sample.length ? html`<h3 class="io-h">${IT("sample", "First tasks")}</h3><div class="io-scroll"><table class="io-table"><thead><tr><th>${IT("cTitle", "Title")}</th><th>${IT("cProject", "Project")}</th><th>${IT("cStatus", "Status")}</th><th>${IT("cDate", "Date")}</th><th>${IT("cTags", "Tags")}</th></tr></thead><tbody>${sample}</tbody></table></div>${plan.tasks.length > 8 ? html`<p class="muted io-small">${IT("andMore", "and {n} more", { n: plan.tasks.length - 8 })}</p>` : ""}` : ""}
      ${dupes ? html`<div class="io-field">${IT("dupLabel", "Tasks imported before")}<span class="seg">${[["skip", IT("dupSkip", "Skip them")], ["update", IT("dupUpdate", "Update them from the file")]].map(([v, l]) => html`<button type="button" class="${(pd.update ? "update" : "skip") === v ? "on" : ""}" data-act="io-dupes" data-v="${v}">${l}</button>`)}</span><div class="sub">${IT("dupSub", "Trellis remembers where each imported task came from, so importing the same file again doesn't add copies.")}</div></div>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("cancel", "Cancel")}</button><button type="button" class="btn primary" data-act="io-apply" ${n ? "" : "disabled"}>${pd.update && dupes ? IT("goUpd", "Import {n} new, update {m}", { n: fresh, m: dupes }) : IT("go", "Import {count, plural, one {# task} other {# tasks}}", { count: fresh })}</button></div>`));
  }
  /** The Obsidian options in the preview: where tasks go (a project per note or folder, the Inbox) and the required tag. */
  function obsOpts(pd) {
    const o = pd.opts || {};
    return html`<div class="io-grid"><label class="io-field">${IT("obsGroup", "Put tasks in")}<select class="ctl" data-act-change="io-obs-opt" data-k="group">${[["note", IT("obsNote", "A project per note")], ["folder", IT("obsFolder", "A project per folder")], ["inbox", IT("obsInbox", "The Inbox")]].map(([v, l]) => html`<option value="${v}" ${(o.group || "note") === v ? "selected" : ""}>${l}</option>`)}</select></label>
      <label class="io-field">${IT("obsReq", "Only checkboxes tagged")}<input class="ctl" data-act-change="io-obs-opt" data-k="requiredTag" value="${o.requiredTag || ""}" placeholder="#task"><span class="sub">${IT("obsReqSub", "Leave empty to import every checkbox. Case-sensitive; #task also matches #task/work.")}</span></label></div>`;
  }
  const KINDS = Object.keys(SRC);
  /** A file input of the More importers section changed: read the files, build the plan (W.pending) and show the preview. */
  async function onFile(el) {
    const kind = el.dataset.kind; let files;
    try { files = kind === "outlook" ? await LinkTitles.call("readOutlook", el) : await readFiles(el); } catch (e) { W.pending = { kind, name: "", files: [], plan: { error: String((e && e.message) || e) } }; return preview(); }
    if (!files.length) return;
    const name = files[0].zip || (files.length > 1 ? IT("nFiles", "{n} files", { n: files.length }) : files[0].name);
    W.pending = { kind, name, files, opts: {}, update: kind === "taskwarrior" }; // Taskwarrior: re-import updates by uuid
    W.pending.plan = parseKind(kind, files, W.pending.opts);
    preview();
  }
  ACT["io-file"] = el => onFile(el);
  KINDS.forEach(k => { ACT["io-import-" + k] = el => { el.dataset.kind = k; return onFile(el); }; });
  ACT["io-obs-opt"] = el => { const pd = W.pending; if (!pd) return; pd.opts[el.dataset.k] = el.value.trim(); pd.plan = parseKind(pd.kind, pd.files, pd.opts); preview(); };
  ACT["io-dupes"] = el => { if (!W.pending) return; W.pending.update = el.dataset.v === "update"; preview(); };
  /* Confirm: the plan is applied slice by slice (applyPlanAsync) while the dialog shows progress and a Cancel button; a
     cancelled import is undone before the dialog says so. W.lastRun: the running import's promise (tests). */
  ACT["io-apply"] = () => {
    const pd = W.pending; if (!pd || pd.plan.error || W.abort) return; W.pending = null;
    if (typeof recoverySnapshot === "function") recoverySnapshot("Before import");
    const src = pd.plan.src || SRC[pd.kind]; const signal = { aborted: false }; W.abort = signal;
    const total = pd.plan.tasks.length;
    // R12-01: the progress dialog can't be dismissed (data-modal-lock: Escape, Ctrl+G, a click outside); if something
    // else closes it, a progress chip with Cancel stays on screen until the import ends
    openModal(String(html`<h2 data-modal-lock="io">${IT("rTitleRun", "Importing from {src}", { src })}</h2><p class="sub" id="io-prog-t" role="status" aria-live="polite">${IT("progress", "{done} of {total} tasks", { done: 0, total })}</p><progress id="io-prog" class="io-prog" max="1000" value="0" aria-labelledby="io-prog-t"></progress>
      <div class="row-btns"><button type="button" class="btn" data-act="io-cancel">${IT("cancel", "Cancel")}</button></div>`));
    const onProgress = ({ done, total: units }) => {
      const n = Math.min(total, Math.round((done / units) * total));
      const bar = document.getElementById("io-prog"), txt = document.getElementById("io-prog-t");
      if (!bar || !txt) { chip(signal.aborted ? IT("cancelling", "Cancelling: removing what was imported…") : IT("chip", "Importing from {src}: {done} of {total} tasks", { src, done: n, total }), signal.aborted); return; }
      if (signal.aborted) return;
      bar.value = Math.round((done / units) * 1000); txt.textContent = IT("progress", "{done} of {total} tasks", { done: n, total });
    };
    const fail = e => { console.error(e); openModal(String(html`<h2>${IT("cantTitle", "Can't import from {src}", { src })}</h2><p class="io-err" role="alert">${String((e && e.message) || e).slice(0, 200)}</p><p class="sub">${IT("nothing", "Nothing was imported.")}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("close", "Close")}</button></div>`)); };
    const run = applyPlanAsync(pd.plan, { update: pd.update, src, batch: newId(), zip: ((pd.files || []).find(f => f.zipSrc) || {}).zipSrc || null }, { onProgress, signal }).then(rec => {
      if (rec.cancelled) { openModal(String(html`<h2>${IT("cancelledT", "Import cancelled")}</h2><p class="sub">${IT("nothing", "Nothing was imported.")}</p><div class="row-btns"><button type="button" class="btn primary" data-act="close-modal">${IT("close", "Close")}</button></div>`)); refresh(); scheduleRender(); return rec; }
      W.last = rec; finished(rec, src); return rec;
    }, e => { fail(e); return null; }).finally(() => { if (W.abort === signal) W.abort = null; chip(null); });
    W.lastRun = run; return run;
  };
  /** The progress chip (an import whose dialog was closed): text, or null to remove it. */
  function chip(text, busy) {
    let el = document.getElementById("io-chip");
    if (text == null) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "io-chip"; el.className = "io-chip"; el.setAttribute("role", "status"); el.innerHTML = String(html`<span class="io-chip-t"></span><button type="button" class="btn sm" data-act="io-cancel">${IT("cancel", "Cancel")}</button>`); document.body.appendChild(el); }
    el.querySelector(".io-chip-t").textContent = text; /** @type {HTMLButtonElement} */ (el.querySelector("button")).disabled = !!busy;
  }
  ACT["io-cancel"] = () => {
    if (!W.abort) return; W.abort.aborted = true;
    const txt = document.getElementById("io-prog-t"); if (txt) txt.textContent = IT("cancelling", "Cancelling: removing what was imported…");
    document.querySelectorAll('[data-act="io-cancel"]').forEach(b => { /** @type {HTMLButtonElement} */ (b).disabled = true; });
    if (document.getElementById("io-chip")) chip(IT("cancelling", "Cancelling: removing what was imported…"), true);
  };
  /** After an import: the result dialog with Undo, a toast with Undo, and redraws. */
  function finished(rec, src) {
    const parts = [IT("rNew", "{count, plural, one {# task} other {# tasks}} added", { count: rec.tasks.length })];
    if (rec.updated.length) parts.push(IT("rUpd", "{n} updated", { n: rec.updated.length })); if (rec.skipped) parts.push(IT("rSkip", "{n} already there", { n: rec.skipped }));
    if (rec.projects.length) parts.push(IT("rProj", "{count, plural, one {# project} other {# projects}} created", { count: rec.projects.length }));
    const msg = IT("rTitle", "Imported from {src}", { src }) + ": " + parts.join(", ");
    toast(msg, () => { undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); if (W.last === rec) W.last = null; });
    openModal(String(html`<h2>${IT("rTitle", "Imported from {src}", { src })}</h2><p class="sub">${parts.join(", ")}.</p><p class="sub">${IT("rCheck", "Compare a project and a few tasks with the source. If the mapping looks wrong, undo the import, adjust the file and try again.")}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="io-undo">${icH("history")}${IT("undo", "Undo import")}</button><button type="button" class="btn primary" data-act="close-modal">${IT("done", "Done")}</button></div>`));
    refresh(); scheduleRender();
  }
  ACT["io-undo"] = () => { const rec = W.last; if (!rec) return; W.last = null; closeModal(); return undoAny(rec).then(() => { toast(undoneMsg(rec)); refresh(); }); };

  /* Planka server (desktop / mobile apps, or any build that may reach the server): API key or username + password, not stored. */
  ACT["form:io-planka"] = async f => {
    const base = String(f.url.value || "").trim().replace(/(?<!\/)\/+$/, ""); const key = f.key.value.trim(), user = f.user.value.trim(), pass = f.pass.value;
    if (!/^https?:\/\//i.test(base)) { W.msg = IT("plUrl", "Enter your Planka address, starting with https://"); return refresh(); }
    const P = typeof TrellisPlatform !== "undefined" ? TrellisPlatform : null;
    const fx = P && P.env && P.env().app && P.nativeFetch ? P.nativeFetch : (u, i) => fetch(u, i);
    W.msg = IT("plBusy", "Reading boards from Planka…"); refresh();
    try {
      const headers = { Accept: "application/json" };
      if (key) headers["X-Api-Key"] = key;
      else { const r = await fx(base + "/api/access-tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ emailOrUsername: user, password: pass }) }); if (!r.ok) throw new Error(IT("plAuth", "Planka didn't accept the username or password (HTTP {s}).", { s: r.status })); headers.Authorization = "Bearer " + (await TrellisInbound.answer("import.planka", r, null, { must: true })).item; }
      const pr = await fx(base + "/api/projects", { headers }); if (!pr.ok) throw new Error("HTTP " + pr.status);
      const pj = await TrellisInbound.answer("import.planka", pr, null, { must: true }); const boards = ((pj.included && pj.included.boards) || []);
      const out = [];
      for (const b of boards) { const r = await fx(base + "/api/boards/" + encodeURIComponent(b.id), { headers }); if (!r.ok) continue; const j = await TrellisInbound.answer("import.planka", r, null, { must: true }); j.included = Object.assign({ projects: pj.items || [] }, j.included || {}); out.push(j); }
      if (!out.length) throw new Error(IT("plNone", "No boards found for this account."));
      W.msg = ""; W.pending = { kind: "planka", name: base, files: [], opts: {}, update: false, plan: ImportFormats.planka(out, { now: new Date() }) }; refresh(); preview();
    } catch (e) {
      W.msg = IT("plFail", "Couldn't read from Planka: {msg}. On the claude.ai page other sites can't be reached; use the desktop or mobile app, or import a board JSON file.", { msg: (e && e.message) || String(e) });
      refresh();
    }
  };

})();
// The styles of this file's markup, loaded with it (start-up CSS in js/io/import-ui.js until 2026-12).
addStyle(`
  .io-kpis{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
  .io-chip{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:60;display:flex;gap:10px;align-items:center;max-width:calc(100vw - 32px);padding:8px 12px;border-radius:999px;background:var(--panel,var(--bg));color:var(--fg,inherit);border:1px solid var(--line);box-shadow:0 4px 18px rgba(0,0,0,.18);font-size:13px}
  .io-h{font-size:14px;margin:12px 0 4px}
  .io-warn{margin:8px 0;padding:8px 8px 8px 26px;border-radius:8px;background:var(--surface-2);color:var(--warn);font-size:13px}
  .io-err{color:var(--p1)}
`);
