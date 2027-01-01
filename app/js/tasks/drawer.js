/* Trellis task detail drawer: opening and closing it, renderDrawer and its hook lists (DRAWER_BEFORE / DRAWER_AFTER), the
 * attachment helpers (attMime, attA, pdfData, pdfObjs, attOpen, uploadFiles, ATTACHMENT_STORES), the copy helpers (copyText,
 * taskLink, taskDetailsText) and ACT_LABEL. Loads at start-up (an index.html script). The drawer's body, editors and ACT
 * handlers are js/tasks/drawer-ui.js, the Lazy group "drawer" (loaded when idle, or on first use); every handler keeps an
 * ACT stub here. ACT handlers: att-open, and stubs for drawer-ui.js's (lp-pick, d-*, rem-*, rel-*, cmt-*, rec-*, act-*,
 *   copy-ident, copy-branch, myday-toggle, ai-steps, ai-steps-apply, del-file, del-step, link-del). Registers: Layer points: act:lp-pick,
 *   act:cmt-del. Strings: drawer.*, plx.*, w9a.*.
 * Tests: ui-interact.smoke.js, wave9-ai.smoke.js, startup-lazy.smoke.js.
 */
"use strict";
const WD_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/* renderDrawer's extension points (app/CONTRACT.md section 5): DRAWER_BEFORE fns(task) run last-pushed first, before the
   drawer is drawn; DRAWER_AFTER fns(task, drawerEl) run in push order once it is drawn (or closed: no task). */
const DRAWER_BEFORE = [], DRAWER_AFTER = [];
/* The drawer's body, editors and ACT handlers are js/tasks/drawer-ui.js, the Lazy group "drawer" (no switch; loaded when the
   browser is idle, or when a task is first opened or a drawer ACT runs). */
Lazy.group("drawer", { files: ["js/tasks/drawer-ui.js"], needs: ["richnotes"], eager: "idle", kb: 57, area: "tasks" });
/** js/tasks/drawer-ui.js's {H, on} once the group is in, else null. */
let drawerUI = null;
/** The drawer-ui.js parts once the group is in ({H: DRAWER_H, on: DRAWER_ON}, its global declarations), else null. */
const DUI = () => drawerUI || (Lazy.loaded("drawer") && typeof DRAWER_H !== "undefined" ? (drawerUI = { H: DRAWER_H, on: DRAWER_ON }) : null);
let drawerWaiting = false;
/** "Loading…" in the drawer until the group is in; loads it once and draws the open task again. */
function drawerWait() {
  $("#drawer").innerHTML = `<p class="muted" role="status" data-drawer-lz>${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
  if (drawerWaiting) return;
  drawerWaiting = true;
  Lazy.use("drawer", () => { if (S.openId) renderDrawer(); }).finally(() => { drawerWaiting = false; });
}
/** An ACT stub for a drawer handler: runs it at once when the group is in, else after the load (→ Promise). */
const drawerAct = k => function (...a) { const u = DUI(); return u ? u.H[k].apply(this, a) : Lazy.use("drawer", () => DUI().H[k].apply(this, a)); };
["lp-pick", "d-link-task", "d-notes-mode", "d-clear", "d-prio", "d-energy", "d-ctx", "d-tag", "d-color", "d-cover", "del-step", "link-del", "rec-clear", "rec-day", "rem-add", "rem-custom", "rem-del", "rel-add", "rel-del", "cmt-del", "cmt-edit", "cmt-cancel", "cmt-save", "cmt-order", "d-menu", "d-dup", "d-archive", "d-cancel", "d-trash", "d-restore", "d-skip", "d-cancel-series", "d-checklist-reset", "d-backdate", "d-backdate-x", "d-backdate-ok", "d-to-project", "copy-ident", "copy-branch", "myday-toggle", "ai-steps", "ai-steps-apply", "del-file", "act-filter", "act-all", "act-open", "d-sec", "d-qdate", "d-copy-title", "d-copy-details", "d-copy-id", "d-copy-link", "d-done-edit", "d-done-x", "d-done-save"].forEach(k => { ACT[k] = drawerAct(k); });
actLayers("lp-pick", "cmt-del");
let drawerDepth = 0; // renderDrawer calls in progress (1 = the outer one): an entry keeps state per level
/** Open the task drawer on task id (Hooks "drawer:open" first), resetting its menu and relation search; draws it and schedules a render. */
function openDrawer(id) { Hooks.emit("drawer:open", id); S.openId = id; $("#drawer").hidden = false; $("#scrim").hidden = false; S.ui.drawerMenu = false; S.ui.relQuery = ""; renderDrawer(); scheduleRender(); }
/** Open for editing (Shift+Enter, Vim e, Emacs Ctrl+E): notes as an editor whatever "Notes open in" says, caret in the title. */
function openTaskEdit(id) { const nm = S.ui.notesMode || (S.ui.notesMode = {}); if (nm[id] !== "rich") nm[id] = "edit"; openDrawer(id); setTimeout(() => { const x = $("#d-title"); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }, 0); }
/** Close the drawer: Hooks "drawer:close", save a pending debounced edit, clear S.openId, hide it, then Hooks "drawer:closed". */
function closeDrawer() { Hooks.emit("drawer:close", S.openId); const t = S.tasks[S.openId]; if (t && debTimers[t.id]) saveTask(t); S.openId = null; $("#drawer").hidden = true; $("#scrim").hidden = true; scheduleRender(); Hooks.emit("drawer:closed"); }
/* Attachments open through att-open: a data: address is never a link (W13D.safeHref) but a blob: copy; types a browser could
   run as a page (HTML, SVG, XML…) are downloaded, never opened. */
const ATT_VIEW = /^(image\/(png|jpe?g|gif|webp|avif|bmp)|application\/pdf|(audio|video)\/[\w.+-]+|text\/plain)$/;
/* stored types are untrusted: one bare type/subtype or octet-stream (R19-05, CONTRACT "Safe links") */
const attMime = t => { t = String(t || "").split(";")[0].trim().toLowerCase(); return /^[a-z0-9][\w.+-]*\/[a-z0-9][\w.+-]*$/.test(t) ? t : "application/octet-stream"; };
const attView = t => ATT_VIEW.test(attMime(t));
/* PDF <object>s over local sources embed a PDF-typed copy (R19-09) */
const pdfData = s => (/^https?:/i.test(s) ? `data="${esc(s)}"` : `data-pdf="${esc(s)}"`);
/** Run f at once (now, or nobody is typing in a field), else when the typing is over (for a preview that may take the focus). */
const calm = (f, now) => { if (now || !typingIn(document.body)) f(); else addEventListener("focusout", () => setTimeout(calm, 0, f), { once: true }); };
/** Load the drawer's PDF previews: each object[data-pdf] gets its file as a blob URL typed application/pdf (once). For a cut-off
 * or encrypted file the browser's viewer opens a message that takes the focus, and words being typed were lost: those wait. */
const pdfObjs = () => document.querySelectorAll("object[data-pdf]").forEach(async o => {
  const s = o.dataset.pdf; delete o.dataset.pdf;
  try { const b = await (await fetch(s)).blob(), t = await b.text(); calm(() => { o.data = URL.createObjectURL(new Blob([b], { type: "application/pdf" })); }, /startxref/.test(t.slice(-2048)) && !/\/Encrypt/.test(t)); } catch { /* the link stays */ }
});
/** The opening <a> of an attachment link: a safe href for viewable types (else "#"), opened through att-open in a new tab. */
const attA = (a, src) => `<a href="${esc((!/^data:/i.test(src) && attView(a.type) && W13D.safeHref(src || a.url)) || "#")}" data-act="att-open" data-v="${esc(a.id)}" target="_blank" rel="noopener">`;
/** Open an attachment in a new tab: a data: URL becomes a blob URL (types that can't be viewed safely as a download), text shown as plain text. */
function attOpen(src, name, type) {
  const m = /^data:([^;,]*)(?![^;,])([^,]*),/i.exec(src = String(src || ""));
  if (m) { const v = src.slice(m[0].length); type = m[1]; src = URL.createObjectURL(new Blob([/;base64/i.test(m[2]) ? Uint8Array.from(atob(v), c => c.charCodeAt(0)) : decodeURIComponent(v)], { type: !attView(type) ? "application/octet-stream" : /^text/i.test(type) ? "text/plain;charset=utf-8" : attMime(type) })); setTimeout(() => URL.revokeObjectURL(src), 6e4); }
  if (!W13D.safeHref(src)) return;
  if (attView(type)) { const w = window.open(src, "_blank"); if (w) w.opener = null; return; }
  const x = document.createElement("a"); x.href = src; x.download = name || "file"; x.target = "_blank"; x.rel = "noopener"; /* R19-07 */ document.body.appendChild(x); x.click(); x.remove();
}
ACT["att-open"] = el => { let a = null; Object.values(S.tasks).concat(Object.values(S.projects)).some(o => (a = ((o && o.attachments) || []).find(x => x.id === el.dataset.v))); if (el.dataset.src || a) attOpen(el.dataset.src || attSrc(a) || (a && /** @type {any} */ (a).url), a && a.name, a && a.type); };
function renderDrawer() { return RenderPass.pass(() => { drawerDepth++; try { return drawRender(); } finally { drawerDepth--; } }); } // the render pass outermost (js/core/core.js RenderPass)
/** Draw the drawer for S.openId (DRAWER_BEFORE last pushed first, then the sections, DRAWER_SECTIONS and DRAWER_AFTER in push order); closes it when the task is gone. */
function drawRender() {
  if (S.tasks[S.openId] && !DUI()) { drawerWait(); return; } // the body is js/tasks/drawer-ui.js: "Loading…", then drawn again
  for (let i = DRAWER_BEFORE.length - 1; i >= 0; i--) { try { DRAWER_BEFORE[i](S.tasks[S.openId]); } catch (e) { console.error(e); } }
  const t = S.tasks[S.openId]; const dr = $("#drawer");
  if (!t) { closeDrawer(); DRAWER_AFTER.forEach(f => { try { f(t, dr); } catch (e) { console.error(e); } }); return; }
  drawTask(t, dr);
}
const dr = () => $("#drawer");
const cur = () => S.tasks[S.openId];
document.addEventListener("DOMContentLoaded", () => { // the handlers are DRAWER_ON (js/tasks/drawer-ui.js); the drawer only has fields once it is in
  const D = dr(), on = (k, j) => D.addEventListener(k, e => { const u = DUI(); if (u) u.on[j](e); });
  on("input", 0); on("change", 1); on("keydown", 2); on("input", 3); on("change", 4);
});
document.addEventListener("keydown", e => { if (!e.target || e.target.id !== "d-cmt-edit") return; if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ACT["cmt-cancel"](); } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ACT["cmt-save"](e.target, e, { v: e.target.dataset.v }); } }, true);
const EXT_TYPES = { csv: "text/csv", md: "text/markdown", json: "application/json", txt: "text/plain", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mp3: "audio/mpeg" };
// {id, src?(a), attach?(owner, files, kind, inner)}, last pushed first: read by window.attSrc / localAttach (CONTRACT.md section 5)
const ATTACHMENT_STORES = [];
function uploadFiles(t, files) { return CAP.assets ? uploadAssets(t, files) : localAttach(t, files); }
/** Upload files to the asset store as attachments of task t (types guessed from the extension where the browser gives none), showing progress on the file label. */
async function uploadAssets(t, files) {
  if (!CAP.assets || !t || !files || !files.length) return;
  const lbl = $("#d-file-l"); if (lbl) lbl.textContent = "Uploading…";
  for (const file of files) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const type = EXT_TYPES[ext] && (!file.type || /^(text\/|application\/(vnd|octet))/.test(file.type)) ? EXT_TYPES[ext] : file.type || EXT_TYPES[ext];
    try { const r = await CAP.assets.upload(file, type ? { type } : undefined); const c = S.tasks[t.id]; if (!c) return; c.attachments = (c.attachments || []).concat([{ id: r.id, name: file.name.slice(0, 200), size: r.sizeBytes, type: r.contentType }]); saveTask(c); }
    catch (e) { toast(I7("t.CouldntattachImagesPDFsvideosandtextfile", "Couldn't attach {name}. Images, PDFs, videos and text files up to 20 MB work.", { name: file.name })); }
  }
  if (S.openId === t.id) renderDrawer();
}

/* Plane-style activity feed with filter chips (Updates / Status) */
// field names in the activity feed, translated through I7s when shown
const ACT_LABEL = { title: "Title", status: "Status", priority: "Priority", due: "Due date", planned: "Planned date", start: "Start date", end: "End date", reviewAt: "Review date", projectId: "Project", sectionId: "Section", assignee: "Assignee", tags: "Tags", contexts: "Contexts", estimate: "Estimate", points: "Estimate points", cycleId: "Cycle", modules: "Modules", recurrence: "Repeat", completedAt: "Completed", created: "Created", deleted: "Moved to Trash" };
/** Copy text to the clipboard with a toast; falls back to a hidden textarea when the async API is blocked (sandboxed frames). */
function copyText(text, msg) {
  const fallback = () => {
    try { const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand && document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  };
  window.__lastCopied = text;
  const done = ok => toast(ok ? msg || DT("drawer.copied") : DT("drawer.copyFailed"));
  try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => done(true), () => done(fallback())); return; } } catch (e) { /* no clipboard access: the fallback below */ }
  done(fallback());
}
/** In-app link that opens this task (see js/tasks/interact.js for the #task-<id> route). */
function taskLink(id) { let base = ""; try { base = String(location.href).split("#")[0]; } catch (e) { /* no address here (tests) */ } return `${base}#task-${id}`; }
/** Title, project, dates, notes and checklist as Markdown; empty parts are left out. */
function taskDetailsText(t) {
  const p = S.projects[t.projectId]; const lines = [`# ${t.title || "Untitled"}`];
  const meta = [];
  if (p) meta.push(`${DT("drawer.md.project")}: ${p.name}`);
  if (t.start) meta.push(`${DT("drawer.md.start")}: ${fmtWhen(t.start)}`);
  if (t.due) meta.push(`${DT("drawer.md.due")}: ${fmtWhen(t.due)}`);
  if ((t.contexts || []).length) meta.push(t.contexts.map(c => "@" + c).join(" "));
  if ((t.tags || []).length) meta.push(t.tags.map(c => "#" + c).join(" "));
  if (meta.length) lines.push("", ...meta.map(m => `- ${m}`));
  if ((t.notes || "").trim()) lines.push("", t.notes.trim());
  if ((t.steps || []).length) lines.push("", ...t.steps.map(s => `- [${s.done ? "x" : " "}] ${s.text}`));
  return lines.join("\n");
}
addStyle(`
.dsecs{display:flex;flex-direction:column;gap:6px}
.dsec{border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.dsec-h{display:flex;align-items:center;gap:8px;width:100%;padding:8px 10px;background:none;border:0;color:var(--fg);font:600 12px var(--f-body);text-transform:uppercase;letter-spacing:.06em;cursor:pointer;text-align:left;min-width:0}
.dsec-h .i{width:14px;height:14px;transition:transform .15s;flex:0 0 auto;color:var(--muted)}
.dsec.open>.dsec-h .i{transform:rotate(90deg)}
.dsec-b{padding:2px 10px 12px;display:flex;flex-direction:column;gap:14px}
.dsec-b>.fields{margin:0}
.qdates .chip{font-size:11.5px;padding:1px 8px}
  `);
