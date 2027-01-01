/* Trellis office exports, UI (CONTRACT.md "Office exports"; prefix xo, hook object OfficeExport). The writers are the pure
 * modules lib/docmodel.js (one document model), lib/odf.js (ODT / ODS / ODP) and lib/ooxml.js (DOCX / XLSX); this file turns
 * Trellis records into those models and offers the formats where export already lives:
 *   - a page's More dialog (and so every slip-box note) and a task's full page: OpenDocument Text, Word, OpenDocument
 *     Presentation (a slide per heading or outline item; pages only);
 *   - the database view toolbar (grid) and the project menu: OpenDocument Spreadsheet and Excel, one sheet per view with the
 *     view's columns, filter and sort as shown; projects also as a document (sections and tasks) and a presentation (a slide
 *     per section);
 *   - Settings → Data → Export formats: every task as a spreadsheet (a sheet per project, plus tasks without one);
 *   - the citations panel of a note: OpenDocument with citations.
 * When a LibreOffice converter answers — the desktop app's local soffice (CAP.office, js/platform/platform.js) or the user's Trellis
 * Sync server (GET /v1/convert, server/README.md) — the dialog also offers "PDF via LibreOffice", "Word via LibreOffice" and
 * "PowerPoint via LibreOffice": the ODF file is written here and converted there.
 * Images: data: URLs, attachment:<id> / att:<id> (the record's attachments, the large-file store) and blob: URLs are embedded;
 * web images are linked, never fetched. Test hooks: OfficeExport.files (every file made), .test.noDownload, .build(src, fmt),
 * .converter(), .pageDoc(id), .taskDoc(id), .sheetSpec(kind, id, vid).
 */
"use strict";
const OfficeExport = (() => {
  const IT = LXP("xo.");
  const D = TrellisDocModel, ODF = TrellisOdf, OX = TrellisOoxml;
  const W = { files: [], test: { noDownload: false } };
  const MIME = { odt: ODF.MIME.odt, ods: ODF.MIME.ods, odp: ODF.MIME.odp, docx: OX.MIME.docx, xlsx: OX.MIME.xlsx, pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation" };
  const safeName = s => String(s || "Untitled").replace(/[\\/:*?"<>|#\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled";
  const lang = () => (S.settings && S.settings.language && S.settings.language !== "auto" ? S.settings.language : "");
  const PU = () => window.ProjectUI || {};
  const colLabel = k => { const c = (PU().TCOLS || {})[k]; const lab = c ? c.label : k; return window.I7s ? window.I7s(lab) : lab; };

  /* ---------------- records → models ---------------- */
  const md1 = s => String(s == null ? "" : s).replace(/\r\n?/g, "\n");
  /** A page's Markdown with mentions, page cards and linked views resolved (pages.js), citations rendered in the
      chosen style with a reference list when the page cites anything (js/notes/citation-styles.js). */
  function pageDoc(id) {
    const A = window.AFP; const p = A && A.get ? A.get(id) : null; if (!p) return null;
    const title = A.titleOf ? A.titleOf(p) : String(p.title || "");
    let body = "", refs = [], heading = "";
    const cited = /\[@[^\]\s]/.test(p.body || "") ? ZettelTools.citedDoc(id) : null; // js/notes/citation-styles.js: the office group needs the "cite" group
    if (cited) { body = cited.body; refs = cited.refs.map(r => r.md); heading = cited.heading; }
    else { const md = A.pageMd ? A.pageMd(p) : "# " + title + "\n\n" + (p.body || ""); body = md.replace(/^# [^\n]*\n\n?/, ""); }
    return { title, kind: "page", record: p, model: D.fromMarkdown(body, { title, created: p.createdAt, modified: p.updatedAt || p.createdAt, language: lang(), refs, refsHeading: heading }) };
  }
  /** A task as a document: its fields as a table, notes, checklist, subtasks and links. */
  function taskDoc(id) {
    const t = S.tasks[id]; if (!t) return null;
    const esc2 = s => String(s == null ? "" : s).split("|").join("\\|").replace(/\n/g, " ");
    const rows = [];
    const pj = t.projectId && S.projects[t.projectId];
    if (pj) rows.push([IT("project", "Project"), pj.name]);
    if (t.status && STATUS[t.status]) rows.push([colLabel("status"), window.I7s ? window.I7s(STATUS[t.status]) : STATUS[t.status]]);
    ["due", "start", "planned"].forEach(k => { if (t[k]) rows.push([k === "planned" ? LX("afd.planned", "Planned") : colLabel(k), String(t[k]).replace("T", " ")]); });
    if (t.priority && window.prioLabel) rows.push([colLabel("priority"), window.prioLabel(t.priority)]);
    if ((t.tags || []).length) rows.push([colLabel("tags"), t.tags.map(x => "#" + x).join(" ")]);
    if ((t.contexts || []).length) rows.push([colLabel("contexts"), t.contexts.map(x => "@" + x).join(" ")]);
    if (t.assignee) rows.push([colLabel("assignee"), t.assignee]);
    if (t.estimate) rows.push([colLabel("estimate"), window.fmtEst ? window.fmtEst(t.estimate) : t.estimate + " min"]);
    let md = rows.length ? "| | |\n|---|---|\n" + rows.map(r => `| **${esc2(r[0])}** | ${esc2(r[1])} |`).join("\n") + "\n\n" : "";
    if (t.notes) md += md1(t.notes) + "\n\n";
    const steps = (t.steps || []).filter(s => s && s.text);
    if (steps.length) md += `## ${IT("checklist", "Checklist")}\n\n` + steps.map(s => `- [${s.done ? "x" : " "}] ${md1(s.text).replace(/\n/g, " ")}`).join("\n") + "\n\n";
    const subs = (t.relations || []).filter(r => r.kind === "subtask").map(r => S.tasks[r.taskId]).filter(x => x && !x.deletedAt);
    if (subs.length) md += `## ${IT("subtasks", "Subtasks")}\n\n` + subs.map(s => `- [${isOpen(s) ? " " : "x"}] ${md1(s.title).replace(/\n/g, " ")}`).join("\n") + "\n\n";
    const links = (t.links || []).filter(l => l && l.url);
    if (links.length) md += `## ${IT("links", "Links")}\n\n` + links.map(l => `- [${md1(l.title || l.url).replace(/[[\]]/g, "")}](${l.url})`).join("\n") + "\n";
    return { title: t.title || "", kind: "task", record: t, model: D.fromMarkdown(md, { title: t.title || "", created: t.createdAt, modified: t.updatedAt || t.createdAt, keywords: t.tags || [], language: lang() }) };
  }
  const sectionName = s => String(s.title || s.name || "");
  /** A project's tasks for an export, grouped by section (tasks without one first), each group in the project's manual order. @returns {{name: string, tasks: object[]}[]} */
  function projectTasks(p) {
    const all = (PU().ownerTasks ? PU().ownerTasks("project", p) : Object.values(S.tasks).filter(t => t.projectId === p.id)).filter(t => !t.deletedAt);
    const cmp = PU().manualCmp ? PU().manualCmp(((p.views || [])[0] || {}).id) : (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
    const secs = (p.sections || []).filter(s => s && !s.archived);
    const groups = secs.map(s => ({ name: sectionName(s), tasks: all.filter(t => t.sectionId === s.id).sort(cmp) }));
    const loose = all.filter(t => !t.sectionId || !secs.some(s => s.id === t.sectionId)).sort(cmp);
    if (loose.length) groups.unshift({ name: "", tasks: loose });
    return groups;
  }
  const doneOf = t => !!t && isDoneStatus(t);
  /** A project as a document: notes, then each section with its tasks as a checklist. */
  function projectDoc(id) {
    const p = S.projects[id]; if (!p) return null;
    let md = p.notes ? md1(p.notes) + "\n\n" : "";
    projectTasks(p).forEach(g => {
      if (!g.tasks.length && !g.name) return;
      md += (g.name ? `## ${g.name.replace(/\n/g, " ")}\n\n` : "") + g.tasks.map(t => `- [${doneOf(t) ? "x" : " "}] ${md1(t.title).replace(/\n/g, " ")}${t.due ? ` (${String(t.due).replace("T", " ")})` : ""}`).join("\n") + "\n\n";
    });
    return { title: p.name || "", kind: "project", record: p, model: D.fromMarkdown(md, { title: p.name || "", created: p.createdAt, modified: p.updatedAt || p.createdAt, language: lang() }) };
  }
  /** A project as slides: a title slide, then one slide per section (tasks as bullets, subtasks nested under them). */
  function projectSlides(id) {
    const p = S.projects[id]; if (!p) return null;
    const slides = [{ title: p.name || "", bullets: p.notes ? md1(p.notes).split("\n").map(s => s.trim()).filter(Boolean).slice(0, 6).map(s => s.replace(/^[-*+]\s+/, "")) : [] }];
    projectTasks(p).forEach(g => {
      if (!g.tasks.length && !g.name) return;
      const ids = new Set(g.tasks.map(t => t.id)); const bullets = [];
      g.tasks.filter(t => !(t.relations || []).some(r => r.kind === "parenttask" && ids.has(r.taskId))).forEach(t => {
        bullets.push({ text: (doneOf(t) ? "☑ " : "") + t.title, level: 0 });
        (t.relations || []).filter(r => r.kind === "subtask" && ids.has(r.taskId)).forEach(r => bullets.push({ text: (doneOf(S.tasks[r.taskId]) ? "☑ " : "") + S.tasks[r.taskId].title, level: 1 }));
      });
      slides.push({ title: g.name || IT("tasksSlide", "Tasks"), bullets: bullets.map(b => ({ runs: [{ text: b.text }], level: b.level })) });
    });
    return D.slideModel({ title: p.name || "", created: p.createdAt, modified: p.updatedAt, slides });
  }
  /** Sheets for an owner's views (project or saved filter); vid first when given. */
  function sheetSpec(kind, id, vid) {
    const o = kind === "project" ? S.projects[id] : ((S.settings.filters || []).find(f => f.id === id) || null);
    if (!o || !window.AFDB || !AFDB.sheetSpec) return null;
    let views = (o.views || []).slice(); if (vid) { const v = views.find(x => x.id === vid); if (v) views = [v].concat(views.filter(x => x !== v)); }
    return { title: o.name || "", sheets: AFDB.sheetSpec(kind, o, { views: views.length ? views : null }), created: o.createdAt, modified: o.updatedAt };
  }
  /** Every task as a spreadsheet: a sheet per project (its first view's columns, every task of it), then tasks without one.
      Follows Settings → Data → Export formats: open tasks unless "Include completed tasks" is ticked, every workspace unless
      "Only the open workspace" is (ImportUI.dataNow, js/io/import-ui.js). */
  function allTasksSpec() {
    if (!window.AFDB || !AFDB.sheetSpec) return null;
    const d = window.ImportUI && ImportUI.dataNow ? ImportUI.dataNow() : { tasks: Object.values(S.tasks).filter(t => !t.deletedAt), projects: Object.values(S.projects).filter(p => !p.deletedAt) };
    const withDone = lpGet("ioExpDone", false) === true;
    const tasks = d.tasks.filter(t => withDone || isOpen(t));
    const pids = new Set(d.projects.map(p => p.id));
    const sheets = [];
    d.projects.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))).forEach(p => {
      const mine = tasks.filter(t => t.projectId === p.id); if (!mine.length) return;
      const v = Object.assign({ id: "all", kind: "table" }, (p.views || [])[0] || {}, { title: p.name, filter: "" });
      sheets.push(AFDB.sheetSpec("project", p, { views: [v], tasks: mine })[0]);
    });
    const loose = tasks.filter(t => !(t.projectId && pids.has(t.projectId)));
    if (loose.length) sheets.push(AFDB.sheetSpec("filter", { id: "", name: IT("noProject", "No project"), query: "", views: [] }, { views: [{ id: "all", kind: "table", title: IT("noProject", "No project") }], tasks: loose })[0]);
    return { title: IT("allTasks", "All tasks"), sheets };
  }

  /* ---------------- images (attachments → bytes) ---------------- */
  const MAX_IMG = 25 * 1024 * 1024;
  /** Every image source a DocModel uses (image blocks and inline images). */
  function imageSrcs(doc) {
    const out = new Set();
    const runs = rs => (rs || []).forEach(r => { if (r.img) out.add(r.img); });
    const walk = bs => (bs || []).forEach(b => {
      if (b.t === "image") out.add(b.src);
      runs(b.runs); runs(b.title);
      if (b.items) b.items.forEach(it => { runs(it.runs); walk(it.blocks); });
      if (b.rows) b.rows.forEach(r => r.forEach(c => runs(c.runs)));
      walk(b.blocks); if (b.cols) b.cols.forEach(walk);
    });
    walk(doc.blocks); return [...out];
  }
  const sameOrigin = u => { try { return new URL(u, location.href).origin === location.origin && !/^[a-z]+:\/\//i.test(u); } catch (e) { return false; } };
  /** The bytes of an image at a data:, blob: or same-origin address (web images are linked, never fetched), or null. */
  async function bytesOf(url) {
    if (!url || !(/^(data:|blob:)/i.test(url) || sameOrigin(url))) return null; // web images are linked, never fetched
    try { const r = await fetch(url); if (!r.ok) return null; const b = new Uint8Array(await r.arrayBuffer()); return b.length && b.length <= MAX_IMG ? b : null; } catch (e) { return null; }
  }
  /** The images of a DocModel as {src: {bytes, type}} for the writers: attachments of the record and same-origin pictures (data: URLs are read by the model itself). */
  async function imagesFor(doc, record) {
    const out = {};
    for (const src of imageSrcs(doc)) {
      if (/^data:/i.test(src)) continue; // the model reads data: URLs itself
      let url = /^blob:/i.test(src) ? src : "";
      const m = /^(?:attachment|att):([A-Za-z0-9_-]+)$/.exec(src);
      if (m) {
        const a = ((record && record.attachments) || []).find(x => x && x.id === m[1]);
        url = (window.W5BRich && W5BRich.attData ? W5BRich.attData(m[1]) : "") || (a && window.attSrc ? window.attSrc(a) : "");
      }
      let b = await bytesOf(url);
      if (!b && m && window.W7D && W7D.files && W7D.files.getFile) { try { const blob = await W7D.files.getFile(m[1]); if (blob && blob.size <= MAX_IMG) b = new Uint8Array(await blob.arrayBuffer()); } catch (e) { /* not on this device */ } }
      if (b && D.imageInfo(b)) out[src] = { bytes: b };
    }
    return out;
  }

  /* ---------------- build a file ---------------- */
  /** src {kind: page|task|project|view|filter|tasks, id, ok (owner kind), vid}; fmt odt|docx|odp|ods|xlsx → {filename, bytes, mime, kind}. */
  async function build(src, fmt) {
    const date = new Date();
    if (fmt === "ods" || fmt === "xlsx") {
      const spec = src.kind === "tasks" ? allTasksSpec() : sheetSpec(src.kind === "view" ? src.ok : src.kind, src.id, src.vid);
      if (!spec || !spec.sheets.length) return null;
      const model = D.sheetModel(Object.assign({ language: lang() }, spec));
      const name = src.kind === "view" && spec.sheets[0] && spec.sheets[0].name && spec.sheets[0].name !== spec.title ? `${spec.title} - ${spec.sheets[0].name}` : spec.title;
      return { filename: safeName(name) + "." + fmt, bytes: fmt === "ods" ? ODF.ods(model, { date }) : OX.xlsx(model, { date }), mime: MIME[fmt], kind: "ods" };
    }
    if (fmt === "odp") {
      let model, title;
      if (src.kind === "project") { model = projectSlides(src.id); title = model && model.meta.title; }
      else { const d = src.kind === "task" ? taskDoc(src.id) : pageDoc(src.id); if (!d) return null; model = D.slidesFromDoc(d.model, { title: d.title }); title = d.title; }
      if (!model) return null;
      return { filename: safeName(title) + ".odp", bytes: ODF.odp(model, { date }), mime: MIME.odp, kind: "odp" };
    }
    const d = src.kind === "task" ? taskDoc(src.id) : src.kind === "project" ? projectDoc(src.id) : pageDoc(src.id);
    if (!d) return null;
    const images = await imagesFor(d.model, d.record);
    return { filename: safeName(d.title) + "." + fmt, bytes: fmt === "docx" ? OX.docx(d.model, { images, date }) : ODF.odt(d.model, { images, date }), mime: MIME[fmt], kind: "odt" };
  }

  /* ---------------- LibreOffice converters: the desktop app's soffice, else the sync server ---------------- */
  const LO = { base: null, at: 0, info: null, pending: null };
  /** Where LibreOffice conversions can run: the desktop app (CAP.office) or the sync server, with the formats each offers; null when neither can. */
  async function converter() {
    const off = CAP.office;
    if (off && off.status) { try { const s = await off.status(); if (s && s.available) return { via: "desktop", formats: s.formats || null }; } catch (e) { /* no local soffice */ } }
    const srv = window.W6D && W6D.syncServer ? await W6D.syncServer() : null;
    if (!srv) return null;
    if (LO.base === srv.base && Date.now() - LO.at < 10 * 60 * 1000) return LO.info;
    if (!LO.pending) LO.pending = (async () => {
      let info = null;
      try { const r = await fetch(srv.base + "/v1/convert", { headers: { Authorization: "Bearer " + srv.token } }); const j = r.ok ? await TrellisInbound.answer("server.api", r) : null; if (j && j.available) info = { via: "server", formats: j.formats || null, maxBytes: j.maxBytes || 0 }; } catch (e) { /* unreachable or older server */ }
      LO.base = srv.base; LO.at = Date.now(); LO.info = info; LO.pending = null; return info;
    })();
    return LO.pending;
  }
  /** Convert an ODF file to another format (PDF, DOCX …) through the desktop app or the server. @returns {Promise<Uint8Array>} */
  async function convert(bytes, kind, to) {
    const c = await converter(); if (!c) throw new Error("LibreOffice is not available");
    if (c.via === "desktop") return new Uint8Array(await CAP.office.convert(bytes, kind, to));
    const srv = await W6D.syncServer();
    const r = await fetch(`${srv.base}/v1/convert?to=${encodeURIComponent(to)}`, { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": MIME[kind] }, body: bytes });
    if (!r.ok) { let msg = ""; msg = ((await TrellisInbound.answer("server.api", r)) || {}).error || ""; throw new Error(msg || "HTTP " + r.status); }
    return new Uint8Array(await r.arrayBuffer());
  }
  const LO_TARGETS = { odt: [["pdf", "loPdf", "PDF via LibreOffice"], ["docx", "loDocx", "Word via LibreOffice"]], odp: [["pdf", "loPdf", "PDF via LibreOffice"], ["pptx", "loPptx", "PowerPoint via LibreOffice"]], ods: [["pdf", "loPdf", "PDF via LibreOffice"]] };

  /* ---------------- deliver ---------------- */
  function deliver(filename, bytes, type) {
    W.files.push({ filename, type, bytes }); if (W.test.noDownload) return;
    saveDownload(filename, new Blob([bytes], { type }), type).then(ok => toast(ok ? IT("saved", "Saved {name}", { name: filename }) : IT("notSaved", "The file wasn't saved.")));
  }

  /* ---------------- the dialog ---------------- */
  const FORMATS = {
    page: [["odt", "note"], ["docx", "note"], ["odp", "list", "hintSlides"]],
    task: [["odt", "note"], ["docx", "note"]],
    project: [["ods", "table", "hintSheet"], ["xlsx", "table", "hintSheet"], ["odt", "note"], ["docx", "note"], ["odp", "list", "hintSections"]],
    view: [["ods", "table", "hintSheet"], ["xlsx", "table", "hintSheet"]],
    tasks: [["ods", "table"], ["xlsx", "table"]],
  };
  const LABEL = { odt: "OpenDocument Text (.odt)", ods: "OpenDocument Spreadsheet (.ods)", odp: "OpenDocument Presentation (.odp)", docx: "Word (.docx)", xlsx: "Excel (.xlsx)" };
  const HINT = { hintSlides: "One slide per heading or outline item.", hintSheet: "One sheet per view, with the filters and sorting you see.", hintSections: "One slide per section." };
  const srcAttrs = s => `data-src="${esc(s.kind)}" data-id="${esc(s.id || "")}"${s.ok ? ` data-ok="${esc(s.ok)}"` : ""}${s.vid ? ` data-vid="${esc(s.vid)}"` : ""}`;
  const srcOf = el => ({ kind: el.dataset.src, id: el.dataset.id || "", ok: el.dataset.ok || "", vid: el.dataset.vid || "" });
  /** The title of what an export dialog is about (a page, task, project, view or task list). */
  function titleOf(s) {
    if (s.kind === "page") { const p = window.AFP && AFP.get(s.id); return p ? AFP.titleOf(p) : ""; }
    if (s.kind === "task") return (S.tasks[s.id] || {}).title || "";
    if (s.kind === "project") return (S.projects[s.id] || {}).name || "";
    if (s.kind === "view") { const sp = sheetSpec(s.ok, s.id, s.vid); return sp ? sp.title : ""; }
    return IT("allTasks", "All tasks");
  }
  /** The office export dialog for a page, task, project, view or task list: the formats it offers (ODF and OOXML), and PDF / other conversions when LibreOffice is reachable. */
  function open(s) {
    if (S.ui.pj) S.ui.pj.pop = null; // a project menu that opened the dialog closes
    const fmts = FORMATS[s.kind] || [];
    const btn = ([f, icon, hint]) => `<button type="button" class="choice xo-fmt" data-act="xo-export" data-fmt="${f}" ${srcAttrs(s)}>${ic(icon)}<b>${esc(IT(f, LABEL[f]))}</b>${hint ? `<span class="muted xo-hint">${esc(IT(hint, HINT[hint]))}</span>` : ""}</button>`;
    openModal(`<h2>${esc(IT("title", "Export “{name}”", { name: titleOf(s) }))}</h2><p class="sub">${esc(IT("sub", "Choose a format. OpenDocument files open in LibreOffice, Microsoft Office, Google Docs and Apple's apps."))}</p>`
      + `<div class="stack xo-menu">${fmts.map(btn).join("")}</div><div class="stack xo-menu xo-lo" data-xo-lo hidden></div>`
      + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
    // LibreOffice targets come from the document first, then the slides, then the sheets: a project's "PDF via LibreOffice" is
    // its document, not its spreadsheet
    const have = new Set(fmts.map(f => ({ odt: "odt", docx: "odt", odp: "odp", ods: "ods", xlsx: "ods" })[f[0]]));
    const kinds = ["odt", "odp", "ods"].filter(k => have.has(k));
    converter().then(c => {
      const box = document.querySelector("#modalWrap [data-xo-lo]"); if (!c || !box || !box.isConnected) return;
      const items = []; kinds.forEach(k => (LO_TARGETS[k] || []).forEach(([to, key, fb]) => { if ((!c.formats || (c.formats[k] || []).includes(to)) && !items.some(x => x.to === to && x.k === k)) items.push({ k, to, key, fb }); }));
      const seen = new Set(); const uniq = items.filter(x => { const id = x.key; if (seen.has(id)) return false; seen.add(id); return true; }); // one "PDF via LibreOffice" (from the first kind above)
      if (!uniq.length) return;
      box.innerHTML = `<p class="muted xo-hint">${esc(c.via === "desktop" ? IT("loDesktop", "Converted by LibreOffice on this computer.") : IT("loServer", "Converted by LibreOffice on your Trellis Sync server."))}</p>`
        + uniq.map(x => `<button type="button" class="choice xo-fmt" data-act="xo-export" data-fmt="${x.k === "odt" ? "odt" : x.k}" data-to="${x.to}" ${srcAttrs(s)}>${ic(x.to === "pdf" ? "copy" : x.k === "odp" ? "list" : "note")}<b>${esc(IT(x.key, x.fb))}</b></button>`).join("");
      box.hidden = false;
    }, () => {});
  }
  /** Build the file in format fmt and save it, or convert it first (to); toasts when there is nothing to export. @returns {Promise<object|null>} */
  async function exportAs(s, fmt, to) {
    const f = await build(s, fmt);
    if (!f) { toast(IT("empty", "There's nothing to export here.")); return null; }
    if (!to) { deliver(f.filename, f.bytes, f.mime); return f; }
    toast(IT("loBusy", "Converting with LibreOffice…"));
    try {
      const out = await convert(f.bytes, f.kind, to);
      const filename = f.filename.replace(/\.[a-z]+$/, "." + to);
      deliver(filename, out, MIME[to]); return { filename, bytes: out, mime: MIME[to] };
    } catch (e) { toast(IT("loFail", "LibreOffice couldn't convert the file: {msg}", { msg: String((e && e.message) || e).slice(0, 200) })); return null; }
  }
  ACT["xo-export"] = async el => {
    if (el.disabled) return; el.disabled = true;
    try { const s = srcOf(el); const r = await exportAs(s, el.dataset.fmt, el.dataset.to || ""); if (r) closeModal(); }
    catch (e) { console.error(e); toast(IT("failed", "The export didn't work: {msg}", { msg: String((e && e.message) || e).slice(0, 200) })); }
    finally { el.disabled = false; }
  };
  ACT["xo-open-page"] = (el, e, c) => { closeModal(); open({ kind: "page", id: c.v || el.dataset.id }); };
  ACT["xo-open-task"] = el => open({ kind: "task", id: el.dataset.id });
  ACT["xo-open-project"] = el => open({ kind: "project", id: el.dataset.id });
  ACT["xo-open-view"] = el => open({ kind: "view", ok: el.dataset.ok, id: el.dataset.oid, vid: el.dataset.vid });
  ACT["xo-open-tasks"] = () => open({ kind: "tasks", id: "" });
  ACT["xo-cited-odt"] = (el, e, c) => exportAs({ kind: "page", id: c.v }, "odt", "");

  addStyle(`
  .xo-menu .xo-fmt{display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:center;text-align:start}
  .xo-menu .xo-fmt b{font-weight:600}
  .xo-menu .xo-hint{grid-column:2;font-size:12px;font-weight:400}
  .xo-lo{margin-top:10px;padding-top:8px;border-top:1px solid var(--line)}
  .xo-lo > .xo-hint{margin:0 0 2px}
  `);

  return Object.assign(W, { open, build, exportAs, converter, convert, pageDoc, taskDoc, projectDoc, projectSlides, sheetSpec, allTasksSpec, imagesFor, MIME });
})();
