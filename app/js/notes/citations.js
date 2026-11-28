/* Citations in notes (W11S, shared with js/notes/search.js; prefix w11s; CONTRACT.md notes chapter, "Citations"): BibTeX / CSL JSON
 * import into the settings bibliography (settings.w11sBib, synced; settings.w11sStyle = chicago | apa | an imported CSL style),
 * literature notes (a slip-box note of type literature when Zettelkasten is on, else a page), [@key] citation chips with a
 * hover card, a References section rendered under the page and insertable / copyable / exportable as Markdown, @ autocomplete
 * in the page editor and the bibliography page (route w11s-bib). Formatting is js/notes/citations-core.js (W11Bib) and
 * js/notes/csl.js (W12Csl).
 * Globals: none of its own; adds to W11S: litNote, findLit, atomize, files (test hook: exported files), test.noDownload.
 * Registers: ACT w11s-refs-insert / -copy / -export, w11s-style, w11s-cite-pop, w11s-lit, w11s-bibfile / -bibpaste / -bibdel;
 * ROUTES w11s-bib + BODY, AFTER (chips and references on a page), SETTINGS_SECTIONS, Layers zk:importFiles, act:zk-import,
 * act:zk-import-files (the slip-box import takes .bib / .json too) and body:afp-page. Loads at start-up, after search.js.
 * Tests: test/wave11-search.smoke.js (W11S-xx), test/wave12-notes.smoke.js, test/office-export.smoke.js (XO-08). */
"use strict";
(() => {
  if (!W11S) return;
  const W = W11S;
  const IT = LXP("w11s.");
  const { $q, $qa, AF, ZKon } = W._h;

  /* ======================================================================
     Citations
     ====================================================================== */
  const lib = () => (S.settings.w11sBib && typeof S.settings.w11sBib === "object" && !Array.isArray(S.settings.w11sBib) ? S.settings.w11sBib : {});
  const style = () => (S.settings.w11sStyle === "apa" || W11Bib.ext[S.settings.w11sStyle] ? S.settings.w11sStyle : "chicago");
  const hasKey = k => !!lib()[k];
  /** Merge references into the bibliography by id (an unchanged entry is skipped) and save the settings. @param {object[]} items CSL JSON items @returns {{found: number, added: number, updated: number}} */
  function addItems(items) {
    const cur = Object.assign({}, lib()); let added = 0, updated = 0; const t = Date.now();
    items.forEach(it => { if (!it || !it.id) return; const k = String(it.id); const prev = cur[k]; const nx = Object.assign({}, it, { id: k, updatedAt: t }); if (prev) { const a = Object.assign({}, prev), b = Object.assign({}, nx); delete a.updatedAt; delete b.updatedAt; if (JSON.stringify(a) === JSON.stringify(b)) return; updated++; } else added++; cur[k] = nx; });
    if (added || updated) { S.settings.w11sBib = cur; saveSettings(); }
    return { added, updated, total: Object.keys(cur).length };
  }
  function importText(text) { const items = W11Bib.parseAny(text); const r = addItems(items); r.found = items.length; return r; }
  const isBibFile = n => /\.(bib|bibtex|biblatex)$/i.test(n) || /\.json$/i.test(n);
  W.lib = lib; W.style = style; W.importText = importText; W.addItems = addItems;
  /** Toast the result of an import (how many references, or none found). @param {{found: number}} r */
  function importToast(r) { toast(r.found ? IT("imported", "{count, plural, one {Imported # reference} other {Imported # references}}.", { count: r.found }) : IT("importNone", "No references found in that file.")); }
  // ZK.importFiles([{name, text}]) and the slip-box import modal take .bib / CSL JSON files too.
  if (window.ZK && typeof ZK.importFiles === "function") {
    Layers.add("zk:importFiles", (args, inner) => { const files = args[0]; const bibs = (files || []).filter(f => f && f.name && f.text != null && isBibFile(f.name)); let r = null; if (bibs.length) { r = { found: 0, added: 0, updated: 0 }; bibs.forEach(f => { const x = importText(f.text); r.found += x.found; r.added += x.added; r.updated += x.updated; }); } W.lastBibImport = r; const rest = (files || []).filter(f => !bibs.includes(f)); return rest.length ? inner([rest]) : []; });
  }
  if (ACT["zk-import"]) Layers.add("act:zk-import", (args, inner) => { const r = inner(args); $qa('#modalWrap input[type=file][data-act-change="zk-import-files"]:not([webkitdirectory])').forEach(i => { i.accept = (i.accept ? i.accept + "," : "") + ".bib,.json"; }); return r; });
  if (ACT["zk-import-files"]) Layers.add("act:zk-import-files", async (args, inner) => {
      const el = args[0]; const fs = [...((el && el.files) || [])]; const bibs = fs.filter(f => isBibFile(f.name)); if (!bibs.length) return inner(args);
      const r = { found: 0, added: 0, updated: 0 }; for (const f of bibs) { const x = importText(await f.text()); r.found += x.found; } importToast(r);
      const rest = fs.filter(f => !bibs.includes(f)); if (rest.length) return inner([{ files: rest, value: "" }]); if (el) el.value = ""; if (typeof closeModal === "function") closeModal();
  });

  /* ---------- literature notes ---------- */
  function findLit(key) { const A = AF(); if (!A) return null; return A.pages().find(p => p && !p.deletedAt && ((p.zk && p.zk.src && p.zk.src.key === key) || (p.w11sKey === key))) || null; }
  /** The literature note of a reference: the existing one, else a new slip-box literature note (Zettelkasten on) or page with the source fields; open goes to it. @param {string} key @param {boolean} [open] @returns {object|null} the page */
  function litNote(key, open) {
    const it = lib()[key]; if (!it) return null; const ex = findLit(key); if (ex) { if (open) go("page-" + ex.id); return ex; }
    const src = { author: W11Bib.authorsLine(it), title: it.title || "", year: W11Bib.yearOf(it), url: it.URL || (it.DOI ? "https://doi.org/" + it.DOI : ""), page: it.page || "", key };
    const body = `[@${key}]\n\n` + (it.abstract ? "> " + String(it.abstract).replace(/\s+/g, " ") + "\n\n" : "");
    let p;
    if (window.ZK && ZK.createNote && ZKon()) p = ZK.createNote({ title: it.title || key, type: "literature", src, body });
    else { const A = AF(); if (!A) return null; p = A.create({ title: it.title || key, body: body + [[IT("fAuthor", "Author"), src.author], [IT("fYear", "Year"), src.year], [IT("fUrl", "Link"), src.url]].filter(x => x[1]).map(x => `- ${x[0]}: ${x[1]}`).join("\n") }); A.update(p.id, { w11sKey: key }); }
    if (open) go("page-" + p.id); return p;
  }
  W.litNote = litNote; W.findLit = findLit;

  /* ---------- citations in pages: chips, hover, references ---------- */
  /** Cited keys of the page around a node, in order (numbers of numeric styles). */
  const docCtx = root => { const d = root && root.closest && root.closest(".afp-doc[data-afp-page]"); const p = d && AF() ? AFP.get(d.dataset.afpPage) : null; return p ? { order: W11Bib.keysIn(stripRefs(p.body), hasKey), lib: lib() } : null; };
  /** A citation cluster as a non-editable chip (data-md keeps the source text; the tooltip lists the entries, unknown keys marked). @param {{items, raw, narrative}} c @param {object} [ctx] the page's citation order (numeric styles) */
  function chipHTML(c, ctx) {
    const r = W11Bib.cluster(c.items, lib(), style(), c.narrative, ctx || undefined); const keys = c.items.map(i => i.key);
    const tip = keys.map(k => { const it = lib()[k]; return it ? W11Bib.entry(it, style()).text : k + " — " + IT("notFound", "Not in your bibliography"); }).join("\n");
    return `<span class="afe-atom w11s-cite${r.miss ? " w11s-cite-miss" : ""}" contenteditable="false" data-md="${esc(c.raw)}" data-w11s-keys="${esc(keys.join(" "))}" data-act="w11s-cite-pop" title="${esc(tip)}">${esc(r.text)}</span>`;
  }
  /** Turn [@key] and @key citations in the text nodes under root into chips (skipping code, links and existing atoms); bracketed clusters with no known key stay text. @param {Element} root @returns {number} chips made */
  function citeAtomize(root) {
    if (!root) return 0; const cx = docCtx(root); const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,textarea,a,.w11s-ac")) continue; if (/@[A-Za-z0-9_]/.test(nd.nodeValue)) nodes.push(nd); }
    let n = 0;
    nodes.forEach(t => {
      const v = t.nodeValue; const cs = W11Bib.findCitations(v, hasKey).filter(c => !c.narrative || hasKey(c.items[0].key)); if (!cs.length) return;
      // bracketed citations with no known key stay plain text unless the library is empty (then nothing renders)
      const use = cs.filter(c => c.items.some(i => hasKey(i.key))); if (!use.length) return;
      let h = "", last = 0; use.forEach(c => { h += esc(v.slice(last, c.start)) + chipHTML(c, cx); last = c.end; n++; });
      h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    return n;
  }
  W.atomize = citeAtomize;
  const pageCites = p => W11Bib.keysIn(stripRefs(p.body), hasKey);
  const REFS_RE = /(^|\n)#{2,3} (References|Bibliography)\n[\s\S]*?(?=\n#{1,3} |$)/;
  const stripRefs = md => String(md || "").replace(REFS_RE, "$1");
  /** The References section under a page: the style picker, Insert / Copy / Export buttons and the formatted entries; "" when the page cites nothing. @param {object} p page */
  function refsHTML(p) {
    const keys = pageCites(p); if (!keys.length) return "";
    const L = lib(); const items = W11Bib.bibliography(keys, L, style()); const miss = keys.filter(k => !L[k]);
    return `<section class="w11s-refs" aria-label="${esc(IT("refs", "References"))}"><div class="w11s-refs-h"><h3>${esc(IT("refs", "References"))}</h3><select class="ctl sm" data-act-change="w11s-style" aria-label="${esc(IT("style", "Citation style"))}"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option>${Object.keys(W11Bib.ext).map(k => `<option value="${esc(k)}" ${style() === k ? "selected" : ""} data-ix-skip>${esc(W11Bib.ext[k].label || k)}</option>`).join("")}</select></div>`
      + (items.length ? `<ul class="w11s-reflist">${items.map(e => `<li data-key="${esc(e.key)}">${e.html}</li>`).join("")}</ul>` : "")
      + (miss.length ? `<p class="w11s-err">${esc(IT("missing", "Not in your bibliography: {keys}", { keys: miss.join(", ") }))}</p>` : "")
      + `<div class="w11s-refbtns"><button type="button" class="btn sm" data-act="w11s-refs-insert" data-v="${esc(p.id)}">${esc(IT("insert", "Insert into note"))}</button><button type="button" class="btn sm" data-act="w11s-refs-copy" data-v="${esc(p.id)}">${ic("copy")}${esc(IT("copy", "Copy"))}</button><button type="button" class="btn sm" data-act="w11s-refs-export" data-v="${esc(p.id)}">${esc(IT("export", "Export with citations"))}</button><button type="button" class="btn sm" data-act="w12n-exp-pdf" data-v="${esc(p.id)}">${esc(LX("w12n.expPdf", "PDF with citations"))}</button><button type="button" class="btn sm" data-act="w12n-exp-docx" data-v="${esc(p.id)}">${esc(LX("w12n.expDocx", "Word with citations"))}</button><button type="button" class="btn sm" data-act="xo-cited-odt" data-v="${esc(p.id)}">${esc(LX("xo.citedOdt", "OpenDocument with citations"))}</button></div></section>`;
  }
  /** The References section of a page body as Markdown ("" when it cites nothing known). @param {string} md */
  function refsMd(md) { const items = W11Bib.bibliography(W11Bib.keysIn(stripRefs(md), hasKey), lib(), style()); return items.length ? `## ${IT("refs", "References")}\n\n` + items.map(e => "- " + e.md).join("\n") + "\n" : ""; }
  /** Markdown with citations rendered as text and a References section at the end (export). */
  function renderMd(md) { const body = stripRefs(md).replace(/\s+$/, ""); const refs = refsMd(body); return W11Bib.renderText(body, lib(), style()) + (refs ? "\n\n" + refs : "\n"); }
  W.renderMd = renderMd; W.refsMd = refsMd;
  /** Write (or replace) the References section at the end of a page's body. @param {string} pid @returns {boolean} whether it wrote */
  function insertRefs(pid) {
    const A = AF(); const p = A && A.get(pid); if (!p) return false; const refs = refsMd(p.body); if (!refs) return false;
    const body = REFS_RE.test(p.body) ? String(p.body).replace(REFS_RE, (m, a) => a + refs.replace(/\n$/, "")) : String(p.body || "").replace(/\s+$/, "") + "\n\n" + refs;
    A.update(pid, { body }); if (window.W9P && W9P.flush) try { W9P.flush(); } catch (e) { /* saved by the next flush */ } return true;
  }
  W.insertRefs = insertRefs;
  ACT["w11s-refs-insert"] = (el, e, c) => { if (insertRefs(c.v)) { toast(IT("inserted", "Added a References section to the note.")); if (typeof renderBody === "function") renderBody(); } };
  ACT["w11s-refs-copy"] = (el, e, c) => { const p = AF() && AFP.get(c.v); if (!p) return; const t = refsMd(p.body); W.lastCopy = t; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(t)).then(() => toast(IT("copied", "Copied the references.")), () => toast(IT("copied", "Copied the references."))); };
  /** Save an exported Markdown file (W.files keeps it for the tests; W.test.noDownload skips the download); toasts once saved. @param {string} name @param {string} text */
  function deliver(name, text) {
    W.files.push({ filename: name, text }); if (W.test.noDownload) return;
    saveDownload(name, text, "text/markdown").then(ok => ok && toast(IT("savedFile", "Saved {name}", { name }))); // a blocked download says nothing
  }
  ACT["w11s-refs-export"] = (el, e, c) => { const p = AF() && AFP.get(c.v); if (!p) return; const name = String(AFP.titleOf(p) || "note").replace(/[\\/:*?"<>|#^[\]]+/g, " ").trim().slice(0, 100) + ".md"; deliver(name, `# ${AFP.titleOf(p)}\n\n` + renderMd(p.body)); };
  ACT["w11s-style"] = el => { S.settings.w11sStyle = el.value === "apa" || W11Bib.ext[el.value] ? el.value : "chicago"; saveSettings(); if (typeof renderBody === "function") renderBody(); };
  if (BODY["afp-page"]) Layers.add("body:afp-page", (args, inner) => {
    const m = args[0]; let h = inner(args);
    try { const p = AF() && AFP.get(m.pageId); if (!p || p.deletedAt || !Object.keys(lib()).length) return h; const r = refsHTML(p); if (!r) return h; const k = h.lastIndexOf("</article>"); h = k >= 0 ? h.slice(0, k) + r + h.slice(k) : h + r; } catch (e) { console.error(e); }
    return h;
  });
  /** Re-render existing chips (style or library changed while the editor stayed mounted). */
  function refreshChips(root) { $qa(".w11s-cite", root).forEach(el => { const c = W11Bib.findCitations(el.dataset.md || "", () => true)[0]; if (!c) return; const t = document.createElement("template"); t.innerHTML = chipHTML(c, docCtx(el)); const nw = t.content.firstChild; if (nw.textContent !== el.textContent || nw.className !== el.className || nw.title !== el.title) { el.textContent = nw.textContent; el.className = nw.className; el.title = nw.title; } }); }
  AFTER.push(m => { if (!m || m.kind !== "afp-page" || !Object.keys(lib()).length) return; const vb = $q("#viewBody"); refreshChips(vb); $qa("#viewBody .afp-seg").forEach(citeAtomize); });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (seg && Object.keys(lib()).length) setTimeout(() => { if (!seg.contains(document.activeElement)) citeAtomize(seg); }, 0); });
  // zip export (js/notes/zettel.js noteMd): a References section after the body; [@key] stays as written (Pandoc).
  if (window.ZK) {
    ZK.noteMdExt = (p, md) => { if (!Object.keys(lib()).length || REFS_RE.test(p.body || "")) return md; const refs = refsMd(p.body); return refs ? md.replace(/\s+$/, "") + "\n\n" + refs : md; };
  }

  /* hover / click details */
  let popT = null;
  /** The citation hover card: each entry with its key and an Open / Create literature note button, or "not in your bibliography". @param {string[]} keys */
  function popHTML(keys) {
    const L = lib();
    return keys.map(k => { const it = L[k]; if (!it) return `<div class="w11s-pop-e"><b class="mono">@${esc(k)}</b> <span class="w11s-err">${esc(IT("notFound", "Not in your bibliography"))}</span></div>`; const ex = findLit(k); return `<div class="w11s-pop-e"><div>${W11Bib.entry(it, style()).html}</div><div class="w11s-pop-b"><span class="mono muted">@${esc(k)}</span><button type="button" class="btn sm" data-act="w11s-lit" data-v="${esc(k)}">${esc(ex ? IT("litNote", "Literature note") : IT("newLit", "New literature note"))}</button></div></div>`; }).join("");
  }
  /** Show the hover card under a citation chip, kept inside the window. @param {HTMLElement} chip */
  function showPop(chip) {
    hidePop(); const keys = String(chip.dataset.w11sKeys || "").split(/\s+/).filter(Boolean); if (!keys.length) return;
    const el = document.createElement("div"); el.className = "w11s-pop"; el.setAttribute("role", "tooltip"); el.innerHTML = popHTML(keys); document.body.appendChild(el);
    const r = chip.getBoundingClientRect(); const w = Math.min(360, window.innerWidth - 24); el.style.width = w + "px";
    el.style.left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) + "px";
    const top = r.bottom + 6; el.style.top = (top + el.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - el.offsetHeight - 6) : top) + "px";
    W.pop = { keys, el };
  }
  function hidePop() { $qa(".w11s-pop").forEach(x => x.remove()); W.pop = null; }
  document.addEventListener("mouseover", e => {
    const chip = e.target && e.target.closest && e.target.closest(".w11s-cite"); const inPop = e.target && e.target.closest && e.target.closest(".w11s-pop");
    clearTimeout(popT);
    if (chip) { popT = setTimeout(() => showPop(chip), W.test.popDelay == null ? 300 : W.test.popDelay); return; }
    if (!inPop && W.pop) popT = setTimeout(hidePop, 400);
  });
  ACT["w11s-cite-pop"] = el => { if (W.pop && W.pop.chip === el) { hidePop(); return; } showPop(el); if (W.pop) W.pop.chip = el; };
  ACT["w11s-lit"] = (el, e, c) => { hidePop(); litNote(c.v, true); };
  document.addEventListener("keydown", e => { if (e.key === "Escape" && W.pop) hidePop(); });

  /* ---------- @citekey autocomplete in the editor ---------- */
  const AC = { el: null, items: [], i: 0, ctx: null };
  /** Bibliography entries for the @ autocomplete, best first (key prefix, key, author, title or year), at most 8. @param {string} part what follows the @ */
  function acMatches(part) {
    const L = lib(); const p = part.toLowerCase(); const out = [];
    Object.values(L).forEach(it => {
      const k = String(it.id); const kl = k.toLowerCase(); const au = W11Bib.authorsLine(it).toLowerCase(); const ti = String(it.title || "").toLowerCase(); const y = W11Bib.yearOf(it);
      const s = !p ? 1 : kl.startsWith(p) ? 4 : kl.includes(p) ? 3 : au.split(/[\s,]+/).some(w => w.startsWith(p)) ? 2 : ti.includes(p) || y.startsWith(p) ? 1 : 0;
      if (s) out.push({ it, s });
    });
    return out.sort((a, b) => b.s - a.s || String(a.it.id).localeCompare(String(b.it.id))).slice(0, 8).map(x => x.it);
  }
  /** Close the @ autocomplete and show the editor's date menu again. */
  function acClose() { if (AC.el) AC.el.remove(); AC.el = null; AC.ctx = null; AC.items = []; AC.part = null; $qa(".afe-m-date.w11s-hid").forEach(x => { x.style.display = ""; x.classList.remove("w11s-hid"); }); }
  /** Draw the @ autocomplete list (created once; a mouse-down picks an entry without moving the caret). */
  function acRender() {
    if (!AC.el) { AC.el = document.createElement("div"); AC.el.className = "w11s-ac afe-pop"; AC.el.setAttribute("role", "listbox"); AC.el.setAttribute("aria-label", IT("acLabel", "Citation keys")); document.body.appendChild(AC.el); AC.el.addEventListener("mousedown", e => { const b = e.target.closest("[data-k]"); if (!b) return; e.preventDefault(); acPick(+b.dataset.k); }); }
    const st = style();
    AC.el.innerHTML = AC.items.map((it, k) => `<button type="button" class="w11s-aci${k === AC.i ? " on" : ""}" role="option" aria-selected="${k === AC.i}" data-k="${k}"><span class="mono">@${esc(it.id)}</span><span class="muted">${esc(W11Bib.cluster([{ key: it.id }], lib(), st, true).text)} · ${esc(String(it.title || "").slice(0, 60))}</span></button>`).join("");
    const r = AC.ctx && AC.ctx.rect; if (r) { const w = Math.min(380, window.innerWidth - 16); AC.el.style.width = w + "px"; AC.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px"; AC.el.style.top = (r.bottom + 4 + AC.el.offsetHeight > window.innerHeight ? Math.max(8, r.top - AC.el.offsetHeight - 4) : r.bottom + 4) + "px"; }
  }
  /** Open, update or close the @ autocomplete for the caret in the page editor ed (only in plain text after @, not in code). @param {HTMLElement} ed */
  function acUpdate(ed) {
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return acClose();
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node) || (node.parentElement && node.parentElement.closest("code,pre"))) return acClose();
    const before = node.nodeValue.slice(0, sel.anchorOffset); const m = /(^|[\s[;( ])(-?)@([\w:.#$%&+?<>~/-]*)$/.exec(before);
    if (!m || !Object.keys(lib()).length) return acClose();
    const items = acMatches(m[3]); if (!items.length) return acClose();
    const start = m.index + m[1].length + m[2].length; const bracketed = before.lastIndexOf("[") > before.lastIndexOf("]");
    const rr = sel.getRangeAt(0).cloneRange(); let rect = rr.getClientRects()[0] || (node.parentElement && node.parentElement.getBoundingClientRect());
    if (AC.part !== m[3]) AC.i = 0; AC.part = m[3];
    AC.ctx = { node, start, end: sel.anchorOffset, bracketed, ed, rect }; AC.items = items; AC.i = Math.max(0, Math.min(AC.i, items.length - 1));
    const wrap = ed.closest(".afe-wrap") || ed.parentElement; if (wrap) $qa(".afe-m-date", wrap).forEach(x => { x.style.display = "none"; x.classList.add("w11s-hid"); });
    acRender();
  }
  /** Insert the picked key at the @ the user is typing ([@key], or @key inside a bracket) and close the list. @param {number} k index in AC.items */
  function acPick(k) {
    const it = AC.items[k], cx = AC.ctx; if (!it || !cx || !cx.node.isConnected) return acClose();
    const after = cx.node.nodeValue.slice(cx.end); const text = cx.bracketed ? "@" + it.id + (/^\s*[\]\s;,]/.test(after) && after.trim()[0] === "]" ? "" : "]") : "[@" + it.id + "]";
    const r = document.createRange(); r.setStart(cx.node, cx.start); r.setEnd(cx.node, cx.end); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    cx.ed.focus(); let ok = false; try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
    if (!ok) { r.deleteContents(); const tn = document.createTextNode(text); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); cx.ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })); }
    W.lastPick = it.id; acClose();
  }
  document.addEventListener("input", e => { const ed = e.target && e.target.closest && e.target.closest('[contenteditable="true"]'); if (!ed || !ed.closest(".afp-seg, .afe-wrap")) { if (AC.el) acClose(); return; } setTimeout(() => acUpdate(ed), 0); }, true);
  window.addEventListener("keydown", e => {
    if (!AC.el) return; const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") { AC.i = (AC.i + (k === "ArrowDown" ? 1 : -1) + AC.items.length) % AC.items.length; acRender(); }
    else if (k === "Enter" || k === "Tab") acPick(AC.i);
    else if (k === "Escape") acClose();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener("mousedown", e => { if (AC.el && !AC.el.contains(e.target)) acClose(); }, true);
  document.addEventListener("focusout", () => setTimeout(() => { if (AC.el && !(document.activeElement && document.activeElement.isContentEditable)) acClose(); }, 0));

  /* ---------- bibliography page and settings ---------- */
  ROUTES.push(route => (route === "w11s-bib" ? { kind: "w11s-bib", title: IT("bibTitle", "Bibliography"), noQuickAdd: true } : null));
  /** The bibliography page's list, filtered by S.ui.w11sBibQ and sorted by author and year, with Literature note and Remove buttons. */
  function bibListHTML() {
    const L = lib(); const f = String(S.ui.w11sBibQ || "").toLowerCase().trim(); const st = style();
    const items = Object.values(L).filter(it => !f || (it.id + " " + W11Bib.authorsLine(it) + " " + (it.title || "") + " " + W11Bib.yearOf(it)).toLowerCase().includes(f)).sort((a, b) => W11Bib.sortKey(a).localeCompare(W11Bib.sortKey(b)));
    if (!items.length) return `<p class="muted">${esc(Object.keys(L).length ? IT("noResults", "No results") : IT("empty", "No references yet. Import a .bib or CSL JSON file."))}</p>`;
    return `<ul class="w11s-biblist">${items.slice(0, 500).map(it => { const ex = findLit(it.id); return `<li class="w11s-bibitem"><div class="w11s-bibref">${W11Bib.entry(it, st).html}</div><div class="w11s-pop-b"><span class="mono muted">@${esc(it.id)}</span><button type="button" class="btn sm" data-act="w11s-lit" data-v="${esc(it.id)}">${esc(ex ? IT("litNote", "Literature note") : IT("newLit", "New literature note"))}</button><button type="button" class="btn sm" data-act="w11s-bibdel" data-v="${esc(it.id)}"><span>${esc(IT("del", "Delete"))}</span></button></div></li>`; }).join("")}</ul>`;
  }
  /** The bibliography page's import card (choose a file, or paste BibTeX / CSL JSON). */
  const importHTML = () => `<div class="card w11s-imp"><b>${esc(IT("import", "Import BibTeX or CSL JSON"))}</b><p class="muted w11s-small">${esc(IT("importSub", "A .bib file, a Zotero Better BibTeX export or CSL JSON. References sync with your settings."))}</p><label class="btn sm primary">${esc(IT("pickFile", "Choose a file"))}<input type="file" accept=".bib,.bibtex,.json,application/json" hidden multiple data-act-change="w11s-bibfile"></label><details class="w11s-paste"><summary>${esc(IT("paste", "Or paste BibTeX or CSL JSON"))}</summary><textarea id="w11s-bibtext" class="ctl mono" rows="5" aria-label="${esc(IT("paste", "Or paste BibTeX or CSL JSON"))}"></textarea><button type="button" class="btn sm" data-act="w11s-bibpaste">${esc(IT("importBtn", "Import"))}</button></details></div>`;
  BODY["w11s-bib"] = () => {
    const n = Object.keys(lib()).length;
    return `<p class="muted">${esc(IT("howto", "Type [@ in a note to cite a reference; citations show as (Author Year) and the note lists its references."))}</p>${importHTML()}<div class="filters w11s-bibbar"><input id="w11s-bibq" class="ctl" type="search" value="${esc(S.ui.w11sBibQ || "")}" placeholder="${esc(IT("filterPh", "Filter references"))}" aria-label="${esc(IT("filterPh", "Filter references"))}"><span class="muted">${esc(IT("count", "{count, plural, one {# reference} other {# references}}", { count: n }))}</span><select class="ctl sm" data-act-change="w11s-style" aria-label="${esc(IT("style", "Citation style"))}"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option></select></div><div id="w11s-biblist">${bibListHTML()}</div>`;
  };
  document.addEventListener("input", e => { if (!e.target || e.target.id !== "w11s-bibq") return; S.ui.w11sBibQ = e.target.value; const b = $q("#w11s-biblist"); if (b) b.innerHTML = bibListHTML(); });
  ACT["w11s-bibfile"] = async el => { const fs = [...(el.files || [])]; el.value = ""; const r = { found: 0 }; for (const f of fs) { try { r.found += importText(await f.text()).found; } catch (x) { console.error(x); } } importToast(r); if (typeof renderBody === "function") renderBody(); };
  ACT["w11s-bibpaste"] = () => { const t = $q("#w11s-bibtext"); if (!t || !t.value.trim()) return; const r = importText(t.value); importToast(r); if (r.found && typeof renderBody === "function") renderBody(); };
  ACT["w11s-bibdel"] = (el, e, c) => {
    if (el && el.dataset.armed !== "1") { el.dataset.armed = "1"; el.classList.add("danger"); const s = el.querySelector("span"); if (s) s.textContent = IT("delConfirm", "Confirm delete"); return; }
    const cur = Object.assign({}, lib()); delete cur[c.v]; S.settings.w11sBib = cur; saveSettings(); if (typeof renderBody === "function") renderBody();
  };
  if (typeof SETTINGS_SECTIONS !== "undefined") SETTINGS_SECTIONS.push({ id: "w11s", title: () => IT("setTitle", "Citations"), html: () => `<label>${esc(IT("style", "Citation style"))}<select class="ctl" data-act-change="w11s-style"><option value="chicago" ${style() === "chicago" ? "selected" : ""}>${esc(IT("chicago", "Chicago author-date"))}</option><option value="apa" ${style() === "apa" ? "selected" : ""}>${esc(IT("apa", "APA"))}</option></select></label><p class="muted">${esc(IT("count", "{count, plural, one {# reference} other {# references}}", { count: Object.keys(lib()).length }))}</p><div class="row-btns"><button type="button" class="btn sm" data-act="nav" data-route="w11s-bib">${ic("w11sbook")}${esc(IT("open", "Open bibliography"))}</button></div>` });

  addStyle(`
  .w11s-cite{color:var(--accent);cursor:pointer;border-bottom:1px dotted var(--accent)}.w11s-cite-miss{color:var(--warn);border-bottom-color:var(--warn)}
  .w11s-pop{position:fixed;z-index:90;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:8px 10px;font-size:13px;max-height:60vh;overflow:auto}
  .w11s-pop-e+.w11s-pop-e{border-top:1px solid var(--line);margin-top:6px;padding-top:6px}.w11s-pop-b{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px}
  .w11s-ac{position:fixed;z-index:95;background:var(--surface);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow);padding:4px;max-height:280px;overflow:auto}
  .w11s-aci{display:flex;flex-direction:column;align-items:flex-start;width:100%;text-align:start;background:none;border:0;border-radius:6px;padding:5px 8px;color:var(--fg);font:inherit;font-size:13px;cursor:pointer}.w11s-aci span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.w11s-aci .muted{font-size:11px}
  .w11s-aci.on,.w11s-aci:hover{background:var(--accent-soft)}
  .w11s-refs{margin-top:18px;border-top:1px solid var(--line);padding-top:10px}.w11s-refs-h{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}.w11s-refs h3{margin:0;font-size:15px}
  .w11s-reflist,.w11s-biblist{list-style:none;padding:0;margin:8px 0}.w11s-reflist li{padding-inline-start:1.6em;text-indent:-1.6em;margin:4px 0;font-size:13px;overflow-wrap:anywhere}
  .w11s-bibitem{border-bottom:1px solid var(--line);padding:8px 0}.w11s-bibref{font-size:13px;overflow-wrap:anywhere}.w11s-refbtns{display:flex;gap:6px;flex-wrap:wrap}
  .w11s-imp{margin:8px 0;display:flex;flex-direction:column;gap:6px;align-items:flex-start}.w11s-imp textarea{width:100%;max-width:100%}.w11s-paste{width:100%}.w11s-bibbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.w11s-bibbar input{flex:1 1 200px;min-width:0}
  `);
})();
