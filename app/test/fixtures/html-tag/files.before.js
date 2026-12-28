/* Fixture for app/test/html-tag.test.js (HT-07 to HT-10): js/objects/files.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals), kept so the test can run the old and the new file side by side with the
 * same stubs and inputs and require the same markup. Never loaded by the app. The original header follows. */
/* Files as objects (prefix fo, strings om.f*; CONTRACT.md "Files as objects"). Clean room from the documented behaviour of
 * Anytype's file objects: every attachment and image is an object of the built-in File type with relations, tags and
 * backlinks; a Files library lists them; opening one previews it; deleting one that is still used warns first.
 *
 * Loaded on first use by js/objects/objects.js (routes "files" and "file-<attachment id>"), after lib/fileobj.js (the index).
 * Attachments are not copied or moved: the library is FileObj.index() over the attachment lists of tasks, projects and
 * pages, cached until the next store change. A file gets a record (page record otype "file", id "fo-<attachment id>",
 * OM.newRec) the first time it is given tags, properties or a new name, or when it is added in the library itself (the
 * record then holds the attachment). Property values and "Add property" are the object model's own panel
 * (js/objects/objects-ui.js). Records carry the owner's workspaceId, so shared spaces sync, seal and permit them like any page;
 * in a space where this member can only view, the file page is read-only.
 * Previews: images (<img>), PDF (<object> on a blob: URL), audio and video (native controls), text (the first 200 KB as
 * plain text). Other kinds offer the file to open in a new tab.
 * API: FilesUI = {body(m), after(m), entries(), entry(id), ensureRec(id), setTags(id, tags), rename(id, name), previewKind(e),
 *   remove(id) (no questions), askRemove(id), add(files), ready}
 * Tests: test/fileobj.test.js, test/files.smoke.js (FO-xx). */
"use strict";
const FilesUI = (() => {
  const F = FileObj;
  const IT = LXP("om.");
  const ui = () => (S.ui.fo = S.ui.fo || { q: "", kind: "", tag: "", sort: "added", dir: -1 });
  let cache = null;
  Store.on("change", () => { cache = null; });
  const inWs = e => { try { return !OrgWs.multi() || e.ws === (OrgWs.active() || "default"); } catch (x) { return true; } };
  function entries() { if (!cache) cache = F.index({ tasks: S.tasks, projects: S.projects, pages: Store.all("pages") }); return cache.filter(inWs); }
  const entry = id => entries().find(e => e.id === id) || null;
  const ro = e => { try { return TrellisSpaces.isSpaceWs(e.ws) && TrellisSpaces.readOnly(e.ws); } catch (x) { return false; } };
  const KIND = { image: ["afe.slash.image", "Image"], pdf: ["afe.slash.pdf", "PDF"], audio: ["afe.slash.audio", "Audio"], video: ["afe.slash.video", "Video"], text: ["afe.slash.text", "Text"], other: ["om.fOther", "Other"] };
  const kindName = k => LX(KIND[k][0], KIND[k][1]);
  /* Round 10 (N8): what may be shown inline is a whitelist — raster images, PDF, audio, video and plain text. HTML, SVG,
     XHTML, XML and everything else are offered as a download only (an SVG or a page can carry script). */
  const RASTER = /^image\/(png|jpe?g|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon)$/i, PLAIN = /^(text\/(plain|markdown|csv|tab-separated-values|x-log)|application\/json)$/i;
  const PLAIN_EXT = /\.(txt|md|markdown|csv|tsv|json|log)$/i, RASTER_EXT = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
  /** How a file previews: image (raster types only), text (plain types), pdf, audio, video, else other (SVG and unknown types are never drawn inline). @param {{type, name, kind}} e */
  function previewKind(e) {
    const t = String(e.type || "").toLowerCase().split(";")[0].trim(); const n = String(e.name || "");
    if (e.kind === "image") return RASTER.test(t) || (!t && RASTER_EXT.test(n)) ? "image" : "other";
    if (e.kind === "text") return PLAIN.test(t) || ((!t || t === "application/octet-stream") && PLAIN_EXT.test(n)) ? "text" : "other";
    return e.kind === "pdf" || e.kind === "audio" || e.kind === "video" ? e.kind : "other";
  }
  const src = e => { try { return attSrc(e.att); } catch (x) { return e.att.data || e.att.url || "/_blob/" + e.id; } };
  const day = ms => (ms ? new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—");
  /** A chip that links to an object using a file (its icon and title). */
  const useChip = u => { const rw = OM.row(u.id); return rw ? `<button type="button" class="afd-relchip om-chip" data-act="nav" data-route="${esc(OM.route(rw))}">${AFP.iconHTML(OM.icon(rw))}${esc(OM.title(rw))}</button>` : ""; };

  /* ---------------------------------------------------------------- records */
  /** The file's record, made on first need (deterministic id: two devices make the same one). */
  function ensureRec(id) {
    const e = entry(id); if (!e) return null; if (e.rec) return e.rec;
    const r = OM.newRec("file", Object.assign({ title: e.name, att: e.id }, e.ws !== "default" ? { workspaceId: e.ws } : {}), F.recId(e.id));
    cache = null; return r;
  }
  /** Set a file's tags (trimmed, without #, at most 60 characters each, no repeats) on its file record. @param {string} id @param {string[]} tags */
  function setTags(id, tags) { const r = ensureRec(id); if (!r) return; OM.patchRec("pages", r.id, { tags: [...new Set(tags.map(t => String(t).trim().replace(/^#/, "").slice(0, 60)).filter(Boolean))] }); cache = null; }
  /** Rename: the attachment itself (wherever it is held) and the record. */
  function rename(id, name) {
    const e = entry(id); name = String(name || "").trim().slice(0, 200); if (!e || !name) return;
    e.holders.forEach(h => holderPatch(h, list => list.map(a => (a && a.id === id ? Object.assign({}, a, { name }) : a))));
    if (e.rec) OM.patchRec("pages", e.rec.id, { title: name }); cache = null;
  }
  /** Change the attachments list of the task, project or page that holds a file through fn(list). @param {{coll, id}} h @param {(list: object[]) => object[]} fn */
  function holderPatch(h, fn) {
    if (h.coll === "tasks") { const t = S.tasks[h.id]; if (t) updateTask(t.id, { attachments: fn(t.attachments || []) }); }
    else if (h.coll === "projects") { const p = S.projects[h.id]; if (p) { p.attachments = fn(p.attachments || []); saveProject(p); } }
    else { const r = OM.live(h.id); if (r) OM.patchRec("pages", r.id, { attachments: fn(r.attachments || []) }); }
  }
  /** Delete the file: off every record that holds it, its record to the trash, the stored bytes where this device has them. */
  function remove(id) {
    const e = entry(id); if (!e) return false;
    e.holders.forEach(h => { holderPatch(h, list => list.filter(a => !a || a.id !== id)); if (h.coll === "tasks" && S.tasks[h.id] && S.tasks[h.id].coverId === id) updateTask(h.id, { coverId: null }); });
    if (e.rec && OM.live(e.rec.id)) OM.patchRec("pages", e.rec.id, { deletedAt: Date.now() });
    try { if (CAP.assets && !e.att.data && !e.att.local) Promise.resolve(CAP.assets.delete(id)).catch(() => {}); } catch (x) { /* no asset store */ }
    try { if (e.att.local === "idb") W7D.files.delFile(id).catch(() => {}); } catch (x) { /* */ }
    cache = null; return true;
  }
  /** Confirm deleting a file (listing what uses it), then remove it from every holder and its record. */
  function askRemove(id) {
    const e = entry(id); if (!e || ro(e)) return;
    const uses = e.uses;
    openModal(`<h2>${esc(IT("fDelQ", "Delete this file?"))}</h2><p><strong>${esc(e.name)}</strong></p>
      ${uses.length ? `<p class="banner fo-warn" role="alert">${esc(IT("fDelWarn", "{count, plural, one {# object uses} other {# objects use}} this file. Deleting it removes it from all of them.", { count: uses.length }))}</p><div class="fo-uses">${uses.map(useChip).join(" ")}</div>` : ""}
      <div class="row-btns"><button class="btn" data-act="close-modal">${esc(L("common.cancel"))}</button><button class="btn danger" data-act="fo-del-go" data-v="${esc(id)}">${esc(uses.length ? IT("fDelAny", "Delete anyway") : L("interact.delete"))}</button></div>`);
  }
  /** Add files in the library: each becomes a file record that holds its attachment. */
  async function add(files) {
    for (const file of [...(files || [])]) {
      const id = newId(); const name = String(file.name || "file").slice(0, 200); const type = file.type || "application/octet-stream";
      let att = null;
      try {
        if (CAP.assets) { const r = await CAP.assets.upload(file, { type }); att = { id: r.id, name, size: r.sizeBytes, type: r.contentType || type }; }
        else if (file.size <= 5 * 1024 * 1024) { const data = await new Promise((res, rej) => { const rd = new FileReader(); rd.onload = () => res(rd.result); rd.onerror = rej; rd.readAsDataURL(file); }); att = { id, name, size: file.size, type, data }; }
        else { await W7D.files.putFile(id, file); att = { id, name, size: file.size, type, local: "idb", device: TrellisStorage.deviceId(), deviceName: String(TrellisStorage.meta.get("deviceName") || "") }; }
      } catch (x) { toast(IT("fAddFail", "Couldn't add {name}.", { name })); continue; }
      att.addedAt = Date.now();
      OM.newRec("file", { title: name, att: att.id, attachments: [att] }, F.recId(att.id));
    }
    cache = null; renderBody();
  }

  /* ---------------------------------------------------------------- the library */
  function rowsHTML() {
    const u = ui(); const list = F.sortBy(F.filter(entries(), u), u.sort, u.dir);
    if (!list.length) return `<tr><td colspan="5" class="muted">${esc(entries().length ? IT("fNoMatch", "No file matches.") : IT("fNone", "No files yet. Files attached to tasks, projects and pages appear here."))}</td></tr>`;
    return list.map(e => `<tr data-fo="${esc(e.id)}"><td class="fo-name"><button type="button" class="fo-open" data-act="nav" data-route="file-${esc(e.id)}">${previewKind(e) === "image" ? `<img src="${esc(src(e))}" alt="" class="fo-thumb">` : `<span class="fo-ic" aria-hidden="true">📎</span>`}<span>${esc(e.name)}</span></button>${e.tags.length ? `<span class="fo-tags">${e.tags.map(t => `<span class="chip">#${esc(t)}</span>`).join("")}</span>` : ""}</td>
      <td>${esc(kindName(e.kind))}</td><td class="fo-num">${esc(fmtSize(e.size))}</td><td>${esc(day(e.addedAt))}</td><td class="fo-uses">${e.uses.map(useChip).join(" ") || `<span class="muted">—</span>`}</td></tr>`).join("");
  }
  /** The Files library: kind and tag filters, Add files, and a table of every file (name, kind, size, added, uses) sortable by column. */
  function libHTML() {
    const u = ui(); const all = entries(); const tags = [...new Set([].concat(...all.map(e => e.tags)))].sort();
    const th = (k, label) => `<th scope="col" aria-sort="${u.sort === k ? (u.dir > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-act="fo-sort" data-v="${k}">${esc(label)}${u.sort === k ? (u.dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
    return `<div class="fo-lib"><div class="hstack fo-bar">
      <input class="ctl" id="foQ" type="search" value="${esc(u.q)}" placeholder="${esc(IT("fSearch", "Search file names"))}" aria-label="${esc(IT("fSearch", "Search file names"))}" autocomplete="off">
      <select class="ctl" data-act-change="fo-kind" aria-label="${esc(L("i7.s.Type"))}"><option value="">${esc(L("tt.navAll"))}</option>${Object.keys(KIND).map(k => `<option value="${k}" ${u.kind === k ? "selected" : ""}>${esc(kindName(k))}</option>`).join("")}</select>
      ${tags.length ? `<select class="ctl" data-act-change="fo-tag" aria-label="${esc(L("filters.tags"))}"><option value="">${esc(L("filters.tags"))}</option>${tags.map(t => `<option value="${esc(t)}" ${u.tag === t ? "selected" : ""}>#${esc(t)}</option>`).join("")}</select>` : ""}
      <label class="btn primary">${ic("plus")}${esc(L("om.upload"))}<input type="file" multiple hidden data-act-change="fo-add"></label></div>
      <div class="fo-scroll"><table class="fo-tbl"><caption class="sr-only">${esc(LX("om.g.files", "Files"))}</caption><thead><tr>${th("name", L("mg.name"))}${th("kind", L("i7.s.Type"))}${th("size", IT("fSize", "Size"))}${th("added", L("dx.hist.added"))}${th("uses", IT("fUsedBy", "Used by"))}</tr></thead><tbody id="foRows">${rowsHTML()}</tbody></table></div></div>`;
  }

  /* ---------------------------------------------------------------- a file page */
  function fileHTML(id) {
    const e = entry(id); if (!e) return `<p class="muted">${esc(IT("fGone", "This file no longer exists."))}</p><p><button class="btn" data-act="nav" data-route="files">${esc(LX("om.g.files", "Files"))}</button></p>`;
    const lock = ro(e); const rid = e.rec ? e.rec.id : "";
    const owner = e.owner && OM.row(e.owner.id);
    return `<article class="fo-page" data-fo-page="${esc(id)}">
      <div class="hstack fo-head">${S.ui.foRen === id && !lock ? `<form class="hstack" data-form="fo-ren" data-id="${esc(id)}"><input class="ctl" name="n" value="${esc(e.name)}" maxlength="200" required aria-label="${esc(L("tpl.rename"))}"><button type="submit" class="btn sm primary">${esc(L("tpl.rename"))}</button></form>` : `<h2 class="fo-title">${esc(e.name)}</h2>${lock ? "" : `<button type="button" class="btn sm" data-act="fo-rename" data-v="${esc(id)}">${esc(L("tpl.rename"))}</button>`}`}</div>
      <p class="muted fo-meta">${esc(kindName(e.kind))} · ${esc(fmtSize(e.size))} · ${esc(L("dx.hist.added"))} ${esc(day(e.addedAt))}${owner ? ` · ${useChip(e.owner)}` : ""}</p>
      ${lock ? `<p class="banner">${esc(IT("fRO", "This file is in a shared space where you can only view."))}</p>` : ""}
      <div class="fo-prev" id="foPrev" data-kind="${previewKind(e)}"></div>
      <div class="fo-sec"><div class="om-sec-t">${esc(L("filters.tags"))}</div><div class="fo-tagrow">${e.tags.map(t => `<span class="chip">#${esc(t)}${lock ? "" : `<button type="button" class="icon-btn sm" data-act="fo-tag-rm" data-id="${esc(id)}" data-v="${esc(t)}" aria-label="${esc(L("interact.delete"))} #${esc(t)}">${ic("x")}</button>`}</span>`).join("")}
        ${lock ? "" : `<form class="om-inline" data-form="fo-tag-add" data-id="${esc(id)}"><input class="ctl sm" name="t" maxlength="60" placeholder="${esc(L("dx.org.tagAdd"))}" aria-label="${esc(L("dx.org.tagAdd"))}"></form>`}</div></div>
      <div class="fo-sec"><div class="hstack"><div class="om-sec-t">${esc(L("afd.props"))}</div>${lock ? "" : `<button type="button" class="btn sm afp-ghost" data-act="fo-prop-add" data-v="${esc(id)}">${ic("plus")}${esc(LX("om.addProp", "Add property"))}</button>`}</div>${rid ? `<div class="om-props" data-om-props="pages:${esc(rid)}"></div>` : ""}</div>
      <div class="fo-sec"><div class="om-sec-t">${esc(IT("fUsedBy", "Used by"))}</div><div class="fo-uses">${e.uses.map(useChip).join(" ") || `<span class="muted">${esc(IT("fNoUse", "Nothing uses this file."))}</span>`}</div></div>
      <div class="fl-inline fo-actions"><button type="button" class="btn" data-act="fo-dl" data-v="${esc(id)}">${esc(L("vx.download"))}</button>${lock ? "" : `<button type="button" class="btn danger" data-act="fo-del" data-v="${esc(id)}">${ic("trash")}${esc(L("interact.delete"))}</button>`}</div>
    </article>`;
  }
  /** Download under the file's name. A data: source becomes a blob: copy first (revoked a minute later), so no data: address
      ever sits in the page (Wave 13 E5). */
  function download(s, name) {
    s = String(s || ""); const m = /^data:[^,]*?(;base64)?,/i.exec(s); let u = s;
    if (m) { const v = s.slice(m[0].length); u = URL.createObjectURL(new Blob([m[1] ? Uint8Array.from(atob(v), c => c.charCodeAt(0)) : decodeURIComponent(v)], { type: "application/octet-stream" })); setTimeout(() => URL.revokeObjectURL(u), 6e4); }
    if (!W13D.safeHref(u)) return;
    const x = document.createElement("a"); x.href = u; x.download = name || "file"; x.rel = "noopener"; x.target = "_blank"; /* a cross-origin address ignores download: never in this tab (R19-07) */ document.body.appendChild(x); x.click(); x.remove();
  }
  let blobUrl = null;
  /** Draw a file's preview into el once, by previewKind (an image, a PDF, a video or audio player, or the start of a text file). */
  async function preview(el, e) {
    if (!el || el.dataset.done === e.id) return; el.dataset.done = e.id;
    const s = src(e); const alt = esc(e.name); const kind = previewKind(e);
    if (blobUrl) { URL.revokeObjectURL(blobUrl); blobUrl = null; }
    if (kind === "image") el.innerHTML = `<img class="fo-img" src="${esc(s)}" alt="${alt}">`;
    else if (kind === "audio") el.innerHTML = `<audio controls preload="metadata" src="${esc(s)}" aria-label="${alt}"></audio>`;
    else if (kind === "video") el.innerHTML = `<video controls preload="metadata" src="${esc(s)}" aria-label="${alt}"></video>`;
    else if (kind === "pdf" || kind === "text") {
      let blob = null; try { blob = await (await fetch(s)).blob(); } catch (x) { blob = null; }
      if (!el.isConnected) return;
      if (!blob) { el.innerHTML = `<p class="muted">${esc(IT("fNoPreview", "No preview for this kind of file."))}</p>`; return; }
      if (kind === "pdf") { blobUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" })); el.innerHTML = `<object class="fo-pdf" type="application/pdf" data="${esc(blobUrl)}" aria-label="${alt}"><p class="muted">${esc(IT("fNoPreview", "No preview for this kind of file."))}</p></object>`; }
      else { const t = await blob.slice(0, 200 * 1024).text(); if (!el.isConnected) return; const pre = document.createElement("pre"); pre.className = "fo-text"; pre.dir = "auto"; pre.textContent = t; el.textContent = ""; el.appendChild(pre); }
    } else el.innerHTML = `<p class="muted">${esc(IT("fNoPreview", "No preview for this kind of file."))}</p>`;
  }

  /* ---------------------------------------------------------------- wiring */
  const body = m => (m.kind === "om-files" ? libHTML() : fileHTML(m.attId));
  /** After a render of a file's page: draw its preview. */
  function after(m) {
    if (m.kind !== "om-file") return;
    const e = entry(m.attId); const el = document.getElementById("foPrev"); if (e && el) preview(el, e);
    if (document.querySelector(".fo-page [data-om-props]")) OM.fillPanels();
  }
  document.addEventListener("input", ev => { if (ev.target && ev.target.id === "foQ") { ui().q = ev.target.value; const tb = document.getElementById("foRows"); if (tb) tb.innerHTML = rowsHTML(); } });
  Object.assign(ACT, {
    "fo-sort": el => { const u = ui(); const k = el.dataset.v; u.dir = u.sort === k ? -u.dir : k === "name" || k === "kind" ? 1 : -1; u.sort = k; renderBody(); },
    "fo-kind": el => { ui().kind = el.value; renderBody(); },
    "fo-tag": el => { ui().tag = el.value; renderBody(); },
    "fo-add": el => { const f = [...(el.files || [])]; el.value = ""; add(f); },
    "fo-dl": el => { const e = entry(el.dataset.v); if (e) download(src(e), e.name); },
    "fo-del": el => askRemove(el.dataset.v),
    "fo-del-go": el => { closeModal(); if (remove(el.dataset.v)) { toast(IT("fDeleted", "File deleted.")); go("files"); } },
    "fo-rename": el => { S.ui.foRen = el.dataset.v; renderBody(); const i = document.querySelector('form[data-form="fo-ren"] input'); if (i) { i.focus(); i.select(); } },
    "form:fo-ren": f => { const e = entry(f.dataset.id); S.ui.foRen = null; const n = f.n.value.trim(); if (e && !ro(e) && n && n !== e.name) rename(e.id, n); renderBody(); },
    "form:fo-tag-add": f => { const e = entry(f.dataset.id); const t = f.t.value.trim(); if (!e || !t || ro(e)) return; setTags(e.id, e.tags.concat([t])); renderBody(); },
    "fo-tag-rm": el => { const e = entry(el.dataset.id); if (!e || ro(e)) return; setTags(e.id, e.tags.filter(t => t !== el.dataset.v)); renderBody(); },
    "fo-prop-add": el => { const r = ensureRec(el.dataset.v); if (!r) return; renderBody(); OM.ui().then(U => U.addPropModal("pages", r.id)); },
  });
  addStyle(`.fo-bar{flex-wrap:wrap;gap:8px;margin:0 0 10px}.fo-bar #foQ{flex:1;min-width:160px}
  .fo-scroll{overflow-x:auto}.fo-tbl{width:100%;border-collapse:collapse}.fo-tbl th,.fo-tbl td{text-align:start;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:middle}
  .fo-tbl th button{background:none;border:0;color:inherit;font:inherit;font-weight:600;cursor:pointer;padding:0}.fo-num{white-space:nowrap}
  .fo-open{display:inline-flex;align-items:center;gap:6px;background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:0;text-align:start}
  .fo-thumb{width:28px;height:28px;object-fit:cover;border-radius:4px}.fo-tags,.fo-uses,.fo-tagrow{display:inline-flex;flex-wrap:wrap;gap:4px;margin-inline-start:6px;align-items:center}
  .fo-page{display:flex;flex-direction:column;gap:12px;max-width:900px}.fo-head{gap:8px;align-items:center}.fo-title{margin:0;word-break:break-word}.fo-meta{margin:0}
  .fo-prev img.fo-img{max-width:100%;max-height:70vh;border-radius:6px}.fo-prev video{max-width:100%;max-height:70vh}.fo-prev audio{width:100%}
  .fo-pdf{width:100%;height:70vh;border:1px solid var(--line);border-radius:6px}.fo-text{max-height:60vh;overflow:auto;white-space:pre-wrap;background:var(--surface);padding:10px;border-radius:6px}
  .fo-uses{margin:0}.fo-warn{margin:8px 0}
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
  @media (max-width:700px){.fo-tbl th:nth-child(4),.fo-tbl td:nth-child(4){display:none}}`);
  return { body, after, entries, entry, ensureRec, setTags, rename, remove, askRemove, add, previewKind, ready: true };
})();
