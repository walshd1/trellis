/* Rich notes: Markdown tables and images in the rich editor (window.W5BRich), and list background photos that sync (settings.bgPhotos;
 * pure: W5B, Node; prefix w5b).
 * Loads at start-up (an index.html script), main global W5BRich.
 * ACT handlers: w5b-rt-img, w5b-rt-up, w5b-bg-sync, w5b-bg-share. Registers: SETTINGS_SECTIONS, Pipes: md:src,
 *   Layers: act:ux-theme, act:ux-bg-set, act:ux-bg-upload, act:ux-img-del. Settings written: bgPhotos. Stored: layout
 *   w5bBgSync.
 * Tests: wave12-notes.smoke.js, wave5-big.smoke.js.
 */
"use strict";
(() => {
  const isSep = l => /^\s*(?:\|\s*)?:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*(?:\|\s*)?$/.test(l);
  /** The cells of one pipe-table line (outer pipes dropped, "\|" kept as a literal pipe), trimmed. */
  function cells(l) {
    let s = String(l).trim(); if (s.startsWith("|")) s = s.slice(1); if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
    const out = []; let cur = "";
    for (let i = 0; i < s.length; i++) { if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; } else if (s[i] === "|") { out.push(cur.trim()); cur = ""; } else cur += s[i]; }
    out.push(cur.trim()); return out;
  }
  /** Split Markdown into [{text}] and [{table: {head, align, rows}}] segments (pipe tables, outside code fences). */
  function splitTables(md) {
    const lines = String(md || "").replace(/\r\n?/g, "\n").split("\n"); const segs = []; let buf = [], fence = false;
    const flush = () => { if (buf.length) { segs.push({ text: buf.join("\n") }); buf = []; } };
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^\s*```/.test(l)) fence = !fence;
      if (!fence && l.includes("|") && i + 1 < lines.length && isSep(lines[i + 1]) && cells(l).length >= 1 && cells(lines[i + 1]).length === cells(l).length) {
        const head = cells(l); const align = cells(lines[i + 1]).map(c => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : ""));
        const rows = []; i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { const r = cells(lines[i]); rows.push(head.map((_, k) => r[k] || "")); i++; }
        i--; flush(); segs.push({ table: { head, align, rows } }); continue;
      }
      buf.push(l);
    }
    flush(); return segs;
  }
  const escCell = c => String(c == null ? "" : c).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
  /** rows[0] is the header. */
  function tableToMd(rows, align) {
    rows = (rows || []).filter(r => r && r.length); if (!rows.length) return "";
    const n = Math.max(...rows.map(r => r.length)); const fill = r => Array.from({ length: n }, (_, i) => escCell(r[i]));
    const sep = Array.from({ length: n }, (_, i) => { const a = (align || [])[i]; return a === "center" ? ":---:" : a === "right" ? "---:" : "---"; });
    return [fill(rows[0]), sep].concat(rows.slice(1).map(fill)).map(r => "| " + r.join(" | ") + " |").join("\n");
  }
  const api = { splitTables, tableToMd, cells, isSep };
  Object.assign(this.document ? W5B : this, api); // this: window (page) or module.exports (Node)
})();

(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { $1, IT, J, everyTask, refresh, ui } = W._h;
  /* 7. Rich editor: tables and images (hooks used by js/tasks/rich-text-editor.js), and list background photos that sync */
  const attOf = id => { const t = S.tasks[S.openId]; let a = t && (t.attachments || []).find(x => x.id === id); if (!a) { for (const x of everyTask()) { a = (x.attachments || []).find(y => y.id === id); if (a) break; } } if (!a && window.AFP && AFP.pages) { for (const p of AFP.pages({ all: true })) { a = (p.attachments || []).find(y => y.id === id); if (a) break; } } return a || null; }; // pages too: large files of an imported vault (w12n)
  const attData = id => { const a = attOf(id); return a ? (typeof attSrc === "function" ? attSrc(a) : a.data || "") : ""; };
  let rtRange = null;
  /** Rich editor commands added here: insert a table, or a row after the last one when the caret is in a table; an image from the task's attachments. */
  function rtCmd(v, ed) {
    if (v === "table") {
      const sel = getSelection(); let n = sel && sel.anchorNode; while (n && n !== ed && n.nodeName !== "TABLE") n = n.parentNode;
      if (n && n.nodeName === "TABLE") { const last = n.rows[n.rows.length - 1]; const row = last.cloneNode(true); [...row.cells].forEach(c => { c.innerHTML = "<br>"; }); (n.tBodies[0] || n).appendChild(row); }
      else document.execCommand("insertHTML", false, `<table class="ux-table"><thead><tr><th>${esc(IT("col", "Column {n}", { n: 1 }))}</th><th>${esc(IT("col", "Column {n}", { n: 2 }))}</th></tr></thead><tbody><tr><td><br></td><td><br></td></tr></tbody></table><p><br></p>`);
      if (window.UX && UX.saveRich) UX.saveRich(ed); return;
    }
    if (v === "image") {
      const s = getSelection(); rtRange = s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
      ui().imgPick = !ui().imgPick; renderPicker();
    }
  }
  /** Show (or remove) the image picker under the rich editor toolbar: the task's image attachments to insert. */
  function renderPicker() {
    const bar = $1("#drawer .ux-rt-bar"); if (!bar) return; let box = $1("#drawer .w5b-imgpick");
    if (!ui().imgPick) { if (box) box.remove(); return; }
    const t = S.tasks[S.openId]; const imgs = (t && t.attachments || []).filter(a => /^image\//.test(a.type || ""));
    const html = `<div class="w5b-imgpick" role="group" aria-label="${esc(IT("imgPick", "Insert an image"))}">${imgs.map(a => `<button type="button" class="w5b-imgo" data-act="w5b-rt-img" data-v="${esc(a.id)}" title="${esc(a.name)}"><img src="${esc(typeof attSrc === "function" ? attSrc(a) : a.data || "")}" alt="${esc(a.name)}"></button>`).join("") || `<span class="muted w5b-small">${esc(IT("imgNone", "No images attached yet."))}</span>`}<label class="btn sm">${esc(IT("imgUpload", "Attach an image…"))}<input type="file" accept="image/*" hidden data-act-change="w5b-rt-up"></label></div>`;
    if (box) box.outerHTML = html; else bar.insertAdjacentHTML("afterend", html);
  }
  /** Insert attachment a as an image at the remembered caret position of the rich editor. */
  function insertImg(a) {
    const ed = $1("#ux-rich"); if (!ed || !a) return; ed.focus(); const s = getSelection(); if (rtRange) { s.removeAllRanges(); s.addRange(rtRange); }
    document.execCommand("insertHTML", false, `<img src="${esc(typeof attSrc === "function" ? attSrc(a) : a.data || "")}" alt="${esc(String(a.name || "").replace(/[[\]]/g, ""))}" data-att="${esc(a.id)}">&#8203;`);
    ui().imgPick = false; renderPicker(); if (window.UX && UX.saveRich) UX.saveRich(ed);
  }
  ACT["w5b-rt-img"] = (el, e, c) => insertImg(attOf(c.v));
  /** Wave 6: a saved range is live and collapses when the drawer re-renders during an upload, so keep its position as
   *  child-index paths from the editor root and rebuild it in the new editor (same innerHTML). */
  function snapRange(r) {
    if (!r) return null; const isEd = n => n && n.id === "ux-rich";
    const path = n => { const p = []; while (n && !isEd(n)) { const par = n.parentNode; if (!par) return null; p.unshift([...par.childNodes].indexOf(n)); n = par; } return isEd(n) ? p : null; };
    const sp = path(r.startContainer), ep = path(r.endContainer); return sp && ep ? { sp, so: r.startOffset, ep, eo: r.endOffset } : null;
  }
  /** A Range in to from a snapshot of child-index paths and offsets (snap.sp / ep) taken in an equal tree; null when the paths no longer exist. */
  function restoreRange(snap, to) {
    if (!snap || !to) return null; const walk = p => { let n = to; for (const i of p) { n = n && n.childNodes[i]; } return n || null; };
    try {
      const s = walk(snap.sp), e = walk(snap.ep); if (!s || !e) return null; const len = n => (n.nodeType === 3 ? n.length : n.childNodes.length);
      const nr = document.createRange(); nr.setStart(s, Math.min(snap.so, len(s))); nr.setEnd(e, Math.min(snap.eo, len(e))); return nr;
    } catch (e) { return null; }
  }
  ACT["w5b-rt-up"] = async el => {
    const t = S.tasks[S.openId]; const f = el.files && el.files[0]; if (!t || !f) return; const before = new Set((t.attachments || []).map(a => a.id));
    const keep = rtRange; const snap = snapRange(rtRange); const ed0 = $1("#ux-rich"); const html0 = ed0 ? ed0.innerHTML : null;
    await uploadFiles(t, [f]);
    const a = (S.tasks[t.id].attachments || []).find(x => !before.has(x.id)); if (!a) return;
    rtRange = keep; const ed = $1("#ux-rich"); if (ed && html0 != null && ed !== ed0) { ed.innerHTML = html0; rtRange = restoreRange(snap, ed); } // wave 6: keep the cursor position across the re-render
    insertImg(a);
  };
  document.addEventListener("keydown", e => {
    if (e.key !== "Tab" || !e.target || e.target.id !== "ux-rich") return;
    const s = getSelection(); let n = s && s.anchorNode; while (n && n !== e.target && !/^(TD|TH)$/.test(n.nodeName)) n = n.parentNode;
    if (!n || n === e.target) return; e.preventDefault();
    const cellsL = [...n.closest("table").querySelectorAll("th,td")]; const nx = cellsL[cellsL.indexOf(n) + (e.shiftKey ? -1 : 1)];
    if (nx) { const r = document.createRange(); r.selectNodeContents(nx); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  }, true);
  window.W5BRich = { cmd: rtCmd, attData, splitTables: W5B.splitTables, tableToMd: W5B.tableToMd };
  // Markdown preview: attachment: images resolve to the attached file.
  Pipes.add("md:src", src => (typeof src === "string" && src.includes("](attachment:") ? src.replace(/\]\(attachment:([A-Za-z0-9_-]+)\)/g, (m, id) => { const d = attData(id); return d ? "](" + d + ")" : m; }) : src));

  /* Background photos that sync (VK-P06): uploaded photos are re-encoded small (≤ 1600 px, ≤ 400 KB JPEG) and kept in
     settings.bgPhotos [{id, name, type, size, data, addedAt, updatedAt}] (synced; at most 6 photos, 1.6 MB in all), so a
     list or project background shows on every device. Bigger photos stay on this device as before. */
  const BG_MAX = 400 * 1024, BG_TOTAL = 1.6 * 1024 * 1024, BG_COUNT = 6;
  const bgList = () => (Array.isArray(S.settings.bgPhotos) ? S.settings.bgPhotos : []).filter(p => p && p.id && p.data);
  const bgSyncOn = () => (typeof lpGet === "function" ? lpGet("w5bBgSync", true) !== false : true);
  /** Re-encode an image as a JPEG data URL under the shared-background size cap, trying smaller sizes and qualities in turn; null when it can't be made small enough. */
  async function encodeSmall(blob) {
    if (typeof createImageBitmap !== "function") return null;
    const bm = await createImageBitmap(blob);
    for (const [px, q] of [[1600, 0.82], [1600, 0.7], [1280, 0.7], [1024, 0.65], [800, 0.6]]) {
      const k = Math.min(1, px / Math.max(bm.width, bm.height)); const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
      c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", q); const size = Math.round((url.length - 23) * 0.75);
      if (size <= BG_MAX) return { data: url, size };
    }
    return null;
  }
  /** Share an uploaded background photo through sync: made small enough (encodeSmall) and added to the synced list. → whether it is shared */
  async function bgShare(id) {
    const UXo = window.UX; if (!UXo || !UXo.imgs) return false; const m = (UXo.imgMeta || []).find(x => x.id === id); const url = UXo.imgs.get(id); if (!m || !url) return false;
    if (bgList().some(p => p.id === id)) return true;
    try {
      const blob = await (await fetch(url)).blob(); const enc = await encodeSmall(blob);
      if (!enc) { toast(IT("bgBig", "This photo stays on this device: it can't be made small enough to sync.")); return false; }
      const list = bgList(); const total = list.reduce((n, p) => n + (p.size || 0), 0) + enc.size;
      if (list.length >= BG_COUNT || total > BG_TOTAL) { toast(IT("bgFull", "This photo stays on this device: synced photos are full (6 photos, 1.6 MB). Delete one in Settings → Appearance.")); return false; }
      S.settings.bgPhotos = list.concat([{ id, name: m.name || "photo", type: "image/jpeg", size: enc.size, data: enc.data, addedAt: m.addedAt || Date.now(), updatedAt: Date.now() }]); saveSettings();
      W.bgShared = (W.bgShared || 0) + 1; return true;
    } catch (e) { return false; }
  }
  W.bgShare = bgShare;
  let bgSig = null;
  /** Add synced background photos this device doesn't have yet to the photo list (once per change of the synced list). */
  function bgAdopt() {
    const UXo = window.UX; if (!UXo || !UXo.imgs) return; const list = bgList(); const sig = J(list.map(p => [p.id, p.updatedAt]));
    if (sig === bgSig) return; bgSig = sig; let changed = false;
    list.forEach(p => { if (!UXo.imgs.has(p.id)) { UXo.imgs.set(p.id, p.data); UXo.imgMeta = (UXo.imgMeta || []).filter(x => x.id !== p.id).concat([{ id: p.id, name: p.name, size: p.size, addedAt: p.addedAt, synced: true }]); changed = true; } });
    if (changed && UXo.applyTheme) UXo.applyTheme();
  }
  if (window.UX && window.UX.ready) window.UX.ready.then(() => bgAdopt());
  /** Update the background dialog's note to say whether photos sync. */
  const bgNote = () => { const s = $1("#modalWrap .ux-theme-modal .sub"); if (s) s.textContent = bgSyncOn() ? IT("bgSub", "The choice syncs with your lists. Uploaded photos sync too, made smaller (up to 400 KB); a photo that can't be made that small stays on this device.") : IT("bgSubOff", "The choice syncs with your lists. Photos you upload stay on this device (photo sync is off in Settings → Appearance)."); };
  ["ux-theme", "ux-bg-set"].forEach(k => { if (ACT[k]) Layers.add("act:" + k, (args, inner) => { const r = inner(args); bgNote(); return r; }); });
  if (ACT["ux-bg-upload"]) Layers.add("act:ux-bg-upload", async (args, inner) => { const before = new Set(((window.UX || {}).imgMeta || []).map(m => m.id)); const r = await inner(args); const add = ((window.UX || {}).imgMeta || []).find(m => !before.has(m.id)); if (add && bgSyncOn()) { await bgShare(add.id); bgSig = null; } bgNote(); return r; });
  if (ACT["ux-img-del"]) Layers.add("act:ux-img-del", (args, inner) => { const el = args[0]; const confirming = !!(el && el.dataset.confirm); const r = inner(args); if (confirming && bgList().some(p => p.id === el.dataset.v)) { S.settings.bgPhotos = bgList().filter(p => p.id !== el.dataset.v); saveSettings(); bgSig = null; } return r; });
  ACT["w5b-bg-sync"] = el => { if (typeof lpSet === "function") lpSet("w5bBgSync", !!el.checked); refresh(); };
  ACT["w5b-bg-share"] = async el => { if (await bgShare(el.dataset.v)) { bgSig = null; refresh(); } };
  SETTINGS_SECTIONS.push({ id: "w5b-bg", title: () => IT("bgTitle", "Background photo sync"), html: () => {
    const UXo = window.UX || {}; const synced = new Set(bgList().map(p => p.id)); const local = (UXo.imgMeta || []).filter(m => !synced.has(m.id));
    const used = bgList().reduce((n, p) => n + (p.size || 0), 0);
    return `<label class="switch"><input type="checkbox" data-act-change="w5b-bg-sync" ${bgSyncOn() ? "checked" : ""}><span>${esc(IT("bgSyncLbl", "Sync photos I upload as backgrounds"))}<div class="sub">${esc(IT("bgSyncSub", "Photos are made smaller (up to 400 KB each, 6 photos and 1.6 MB in all) and travel with your settings, so backgrounds show on your other devices."))}</div></span></label>
      <p class="muted w5b-small">${esc(IT("bgUsed", "Synced: {n} photos, {size}.", { n: synced.size, size: fmtSize(used) }))}</p>
      ${local.length ? `<div class="stack">${local.map(m => `<div class="hstack"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</span><span class="muted w5b-small">${esc(IT("bgLocal", "this device only"))}</span><button type="button" class="btn sm" data-act="w5b-bg-share" data-v="${esc(m.id)}">${esc(IT("bgShare", "Sync this photo"))}</button></div>`).join("")}</div>` : ""}`;
  } });
  Object.assign(W._h, { bgAdopt, renderPicker });

  addStyle(`
    .w5b-imgpick{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 0}
    .w5b-imgo{padding:0;border:1px solid var(--line);border-radius:6px;background:none;cursor:pointer}.w5b-imgo img{width:56px;height:56px;object-fit:cover;border-radius:6px;display:block}
    .ux-rich img,.md-notes img{max-width:100%;height:auto;border-radius:6px}
    .ux-rich table,.md-notes table,.ux-table{border-collapse:collapse;margin:6px 0;max-width:100%;display:block;overflow-x:auto}
    .ux-rich th,.ux-rich td,.md-notes th,.md-notes td{border:1px solid var(--line);padding:4px 8px;min-width:48px;text-align:left}
    .ux-rich th,.md-notes th{background:var(--surface-2)}
  `);
})();
