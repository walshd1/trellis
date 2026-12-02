/* Slip-box tools (W12N; prefix w12n; CONTRACT.md notes chapter, "Slip-box tools"): copy a note's ID or link, change its ID (links
 * follow), #tag autocomplete in the editor, a warm-up of the [[ picker's index when a note opens, the note head (source mode: the
 * Markdown in a text area; a word goal with progress), an outline and a local graph of the note's links, footnotes ([^id] with
 * their definitions at the end) and ```query blocks (live slip-box search results), and the large attachments of an import.
 * Only while the Zettelkasten switch is on (ZK.on(); js/notes/zettel.js). Citation formatting comes from js/notes/csl.js (W12Csl).
 * The second module, ZKX (prefix zkx), is the start-up side of the slip-box extras: the Lazy group "zettelkasten"
 * (js/notes/zettel-more-ui.js; Features → Slip box tools, featZettelkasten, following zk.on until set), its ACT stubs, tabs,
 * whiteboard card hooks, the CSS snippets Settings section and the live folder (js/notes/zettel-folder.js).
 * Globals: W12N {csl, perf, test, files, lastCopy, footDefs, queries, decorate, …}, ZKX {load(), M, test}.
 * Registers: ACT w12n-*, form:w12n-id / w12n-goal, zkx-focus / -xh / -board stubs; AFTER ×2, SETTINGS_SECTIONS (zkx-css),
 * SETTINGS_CATEGORY_OF, PALETTE_PROVIDERS, ZK.tabs / setExtra, Layers edg:embed.html, Edgeless._.hooks.topbar. Loads at start-up.
 * Tests: test/wave12-notes.smoke.js (W12N-xx), test/wave12-notes.test.js, test/zk-more.smoke.js (ZKX-xx), test/features.smoke.js. */
"use strict";
const W12N = (() => {
  if (!globalThis.document || !globalThis.ZK || !ZK.createNote || !globalThis.AFP) return null;
  const W = { get csl() { try { return W12Csl; } catch (e) { return undefined; } }, perf: {}, test: {}, files: [], lastCopy: "" }; // csl: the Lazy group "cite"
  const IT = LXP("w12n.");
  const $q = $; // core.js
  const $qa = $$;
  const zkOn = () => !!(ZK.on && ZK.on());
  const isNote = ZK.isNote; // js/notes/zettel.js
  const titleOf = p => AFP.titleOf(p);
  const flush = () => { try { if (window.W9P && W9P.flush) W9P.flush(); } catch (e) { /* next flush */ } };
  Object.assign(ICONS, {
    w12nhash: '<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16"/>',
    w12nsrc: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    w12ngoal: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".8"/>',
  });

  /* ======================================================================
     2. COPY NOTE ID / LINK, CHANGE NOTE ID
     ====================================================================== */
  const cleanT = s => String(s || "").replace(/[[\]|\n]/g, " ").replace(/\s+/g, " ").trim();
  const linkOf = p => `[[${p.zk.id} ${cleanT(titleOf(p))}]]`;
  /** Copy text to the clipboard (the async API, else a hidden text area); W.lastCopy keeps it for the tests. @returns {Promise<boolean>} whether it copied */
  async function copyText(text) {
    W.lastCopy = text;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* fall back */ }
    try { const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; }
  }
  W.copyText = copyText; W.linkOf = linkOf;
  ACT["w12n-copy-id"] = (el, e, c) => { const p = AFP.get(c.v); if (!isNote(p)) return; copyText(String(p.zk.id)).then(() => toast(IT("copiedId", "Copied the note ID {id}.", { id: p.zk.id }))); };
  ACT["w12n-copy-link"] = (el, e, c) => { const p = AFP.get(c.v); if (!isNote(p)) return; const l = linkOf(p); copyText(l).then(() => toast(IT("copiedLink", "Copied {link}.", { link: l }))); };
  const ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}._-]{0,39}$/u;
  const allRecs = () => Object.values(S.pages || {}).filter(Boolean);
  /** Change a note's ID. Links by ID ([[old]], [[old Title]], [[old|alias]], [[old#Heading]], ![[old …]]) in every page and the
   * Folgezettel origin (zk.up) of other notes follow. Returns {count, undo} or {error}. */
  function changeId(pid, raw) {
    const p = AFP.get(pid); if (!isNote(p)) return { error: "note" };
    const nid = String(raw || "").trim(); const old = String(p.zk.id);
    if (nid === old) return { count: 0, undo: () => {} };
    if (!ID_RE.test(nid)) return { error: "format" };
    if (allRecs().some(g => g.zk && String(g.zk.id) === nid)) return { error: "taken" };
    const changes = []; let count = 0;
    allRecs().forEach(g => {
      if (typeof g.body !== "string" || !g.body.includes(old)) return;
      const nb = ZK.core.mapLinks(g.body, inner => {
        const bar = inner.indexOf("|"); const tgt = bar < 0 ? inner : inner.slice(0, bar); const hash = tgt.indexOf("#"); const base = (hash < 0 ? tgt : tgt.slice(0, hash)).trim();
        if (base !== old && !base.startsWith(old + " ")) return null;
        count++; return nid + inner.slice(inner.indexOf(old) + old.length);
      });
      if (nb !== g.body) changes.push({ id: g.id, before: g.body, after: nb });
    });
    const ups = allRecs().filter(g => g.zk && g.id !== pid && (String(g.zk.up || "") === old || String(g.zk.mergedInto || "") === old));
    changes.forEach(c => AFP.update(c.id, { body: c.after }, true));
    ups.forEach(g => ZK.setZk(g.id, Object.assign({}, String(g.zk.up || "") === old ? { up: nid } : {}, String(g.zk.mergedInto || "") === old ? { mergedInto: nid } : {})));
    ZK.setZk(pid, { id: nid }); flush();
    const undo = () => {
      const q = AFP.get(pid); if (!q || !q.zk || String(q.zk.id) !== nid) return;
      changes.forEach(c => { const g = AFP.get(c.id); if (g && g.body === c.after) AFP.update(c.id, { body: c.before }, true); });
      ups.forEach(g => { const x = AFP.get(g.id); if (!x || !x.zk) return; ZK.setZk(g.id, Object.assign({}, String(x.zk.up || "") === nid ? { up: old } : {}, String(x.zk.mergedInto || "") === nid ? { mergedInto: old } : {})); });
      ZK.setZk(pid, { id: old }); flush(); scheduleRender();
    };
    return { count, changes: changes.length, undo };
  }
  W.changeId = changeId;
  ACT["w12n-edit-id"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return;
    openModal(`<h2>${esc(IT("idTitle", "Change the note ID"))}</h2><p class="sub">${esc(IT("idSub", "Links that use the ID, like [[{id}]] or [[{id} Title]], change with it in every note.", { id: p.zk.id }))}</p><form data-form="w12n-id" data-v="${esc(p.id)}" autocomplete="off"><label class="lbl">${esc(IT("idNew", "New ID"))}<input class="ctl mono" name="id" value="${esc(p.zk.id)}" maxlength="40" spellcheck="false" aria-describedby="w12n-id-err"></label><p id="w12n-id-err" class="w12n-err" role="alert"></p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("idSave", "Change ID"))}</button></div></form>`);
    setTimeout(() => { const i = $q('#modalWrap input[name="id"]'); if (i) { i.focus(); i.select(); } }, 30);
  };
  ACT["form:w12n-id"] = f => {
    const pid = f.dataset.v; const r = changeId(pid, f.id.value); const err = $q("#w12n-id-err");
    if (r.error) { if (err) err.textContent = r.error === "taken" ? IT("idTaken", "Another note already has this ID.") : IT("idFormat", "Use letters, digits, dots, dashes or underscores (no spaces), up to 40 characters."); return; }
    closeModal(); toast(IT("idDone", "{count, plural, =0 {Changed the ID.} one {Changed the ID and # link.} other {Changed the ID and # links.}}", { count: r.count }), r.undo); renderBody();
  };

  /* ======================================================================
     3. #TAG AUTOCOMPLETE (Obsidian, Zettlr, The Archive)
     ====================================================================== */
  const TAC = { el: null, items: [], i: 0, cx: null };
  const TAG_BEFORE = /(^|[\s(,;])#([\p{L}\p{N}_][\p{L}\p{N}_\-/]*)$/u;
  /** Slip-box tags for the # autocomplete, best first (prefix, a path segment, anywhere), with their note counts, at most 8. @param {string} part */
  function tagMatches(part) {
    const all = ZK.tagTree ? ZK.tagTree() : {}; const q = String(part || "").toLowerCase();
    return Object.keys(all).map(t => ({ t, n: all[t], s: t.startsWith(q) ? 3 : t.split("/").some(x => x.startsWith(q)) ? 2 : t.includes(q) ? 1 : 0 }))
      .filter(x => x.s && x.t !== q).sort((a, b) => b.s - a.s || b.n - a.n || a.t.localeCompare(b.t)).slice(0, 8);
  }
  W.tagMatches = part => tagMatches(part).map(x => x.t);
  function tacClose() { if (TAC.el) TAC.el.remove(); TAC.el = null; TAC.items = []; TAC.cx = null; W.tagPop = { open: false }; }
  /** Draw the # tag autocomplete list (created once; a mouse-down picks without moving the caret). */
  function tacRender() {
    if (!TAC.el) {
      TAC.el = document.createElement("div"); TAC.el.className = "w12n-tac afe-pop"; TAC.el.id = "w12n-tac"; TAC.el.setAttribute("role", "listbox"); TAC.el.setAttribute("aria-label", IT("tagsAria", "Tags"));
      TAC.el.addEventListener("mousedown", e => { const b = e.target.closest("[data-k]"); e.preventDefault(); if (b) tacPick(+b.dataset.k); }); document.body.appendChild(TAC.el);
    }
    TAC.el.innerHTML = TAC.items.map((x, k) => `<button type="button" role="option" class="w12n-tac-i${k === TAC.i ? " on" : ""}" aria-selected="${k === TAC.i}" data-k="${k}"><span>#${esc(x.t)}</span><span class="muted">${x.n}</span></button>`).join("") + `<div class="w12n-tac-f">${esc(IT("tagsHint", "↑ ↓ choose · Enter or Tab insert · Esc close"))}</div>`;
    const r = TAC.cx.rect; const w = Math.min(280, window.innerWidth - 16); TAC.el.style.width = w + "px"; TAC.el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + "px";
    const h = TAC.el.offsetHeight; TAC.el.style.top = (r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
    W.tagPop = { open: true, items: TAC.items.map(x => x.t), i: TAC.i };
  }
  /** Open, update or close the # tag autocomplete for the caret in a note's editor (not while the [[ picker is open, not in code). @param {HTMLElement} ed */
  function tacUpdate(ed) {
    if (!zkOn()) return tacClose();
    if (window.W11N && W11N.picker && W11N.picker.open) return tacClose();
    const sel = getSelection(); if (!sel || !sel.rangeCount || !sel.isCollapsed) return tacClose();
    const node = sel.anchorNode; if (!node || node.nodeType !== 3 || !ed.contains(node) || (node.parentElement && node.parentElement.closest("code,pre,.afe-atom,a"))) return tacClose();
    const before = node.nodeValue.slice(0, sel.anchorOffset); if (before.lastIndexOf("[[") > before.lastIndexOf("]]")) return tacClose();
    const m = TAG_BEFORE.exec(before); if (!m) return tacClose();
    const items = tagMatches(m[2]); if (!items.length) return tacClose();
    const rr = sel.getRangeAt(0).cloneRange(); const rect = rr.getClientRects()[0] || (node.parentElement && node.parentElement.getBoundingClientRect()) || { left: 8, top: 8, bottom: 24 };
    if (!TAC.cx || TAC.cx.part !== m[2]) TAC.i = 0;
    TAC.cx = { node, start: sel.anchorOffset - m[2].length - 1, end: sel.anchorOffset, ed, rect, part: m[2] }; TAC.items = items; TAC.i = Math.min(TAC.i, items.length - 1); tacRender();
  }
  /** Insert the picked #tag (and a space) at the caret and close the list. @param {number} k index in TAC.items */
  function tacPick(k) {
    const x = TAC.items[k], cx = TAC.cx; if (!x || !cx || !cx.node.isConnected) return tacClose();
    const after = cx.node.nodeValue.slice(cx.end); const text = "#" + x.t + (/^[\s ]/.test(after) ? "" : " ");
    const r = document.createRange(); r.setStart(cx.node, cx.start); r.setEnd(cx.node, cx.end); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); cx.ed.focus();
    let ok = false; try { ok = document.execCommand("insertText", false, text); } catch (e) { ok = false; }
    if (!ok) { r.deleteContents(); const tn = document.createTextNode(text); r.insertNode(tn); const nr = document.createRange(); nr.setStartAfter(tn); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); cx.ed.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })); }
    W.lastTag = x.t; tacClose();
  }
  document.addEventListener("input", e => { const ed = e.target && e.target.closest && e.target.closest('[contenteditable="true"]'); if (!ed || !ed.closest(".afp-doc[data-afp-page] .afp-seg")) { if (TAC.el) tacClose(); return; } setTimeout(() => tacUpdate(ed), 0); }, true);
  window.addEventListener("keydown", e => {
    if (!TAC.el || e.isComposing) return; const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") { TAC.i = (TAC.i + (k === "ArrowDown" ? 1 : -1) + TAC.items.length) % TAC.items.length; tacRender(); }
    else if (k === "Enter" || k === "Tab") tacPick(TAC.i);
    else if (k === "Escape") tacClose();
    else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  document.addEventListener("mousedown", e => { if (TAC.el && !TAC.el.contains(e.target)) tacClose(); }, true);
  document.addEventListener("focusout", () => setTimeout(() => { if (TAC.el && !(document.activeElement && document.activeElement.isContentEditable)) tacClose(); }, 0));

  /* ======================================================================
     4. WARM-UP: the [[ picker's page index and folded titles, and the note index, in idle time
     ====================================================================== */
  const idle = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 1500 }) : setTimeout(f, 200));
  let warmKey = "";
  /** Build the slip-box index and the [[ picker's lists for a note when the browser is idle, once per note and page count. @param {string} pid */
  function warm(pid) {
    const key = pid + ":" + Object.keys(S.pages || {}).length; if (warmKey === key || !window.W11N || !W11N.items) return; warmKey = key;
    idle(() => { const t0 = performance.now(); try { ZK.index(); W11N.items("", pid); W11N.items("e", pid); } catch (e) { /* picker builds it on first use */ } W.perf.warm = Math.round(performance.now() - t0); W.perf.warmed = (W.perf.warmed || 0) + 1; });
  }
  W.warm = warm;

  /* ======================================================================
     5. NOTE HEAD: copy / change ID, source mode, word goal
     ====================================================================== */
  const wordsOf = md => (window.AFE && AFE.stats ? AFE.stats(md).words : (String(md || "").match(/\S+/g) || []).length);
  const goalText = (n, g) => IT("goalProg", "{n} / {goal} words", { n, goal: g });
  /** The note head's word-goal control: "Word goal" when none is set, else the words written against the target with a progress bar. @param {object} p note */
  const goalHTML = p => {
    const g = +p.zk.goal || 0; if (!g) return `<button type="button" class="btn sm w12n-goalb" data-act="w12n-goal" data-v="${esc(p.id)}" title="${esc(IT("goalSetTip", "Set a writing target (word goal) for this note"))}">${ic("w12ngoal")}<span>${esc(IT("goalSet", "Word goal"))}</span></button>`;
    const n = wordsOf(p.body); const pc = Math.min(100, Math.round((n / g) * 100));
    return `<button type="button" class="w12n-goal${n >= g ? " done" : ""}" data-act="w12n-goal" data-v="${esc(p.id)}" data-w12n-goal="${esc(p.id)}" title="${esc(IT("goalTip", "Writing target: {goal} words. Click to change.", { goal: g }))}"><progress max="100" value="${pc}" aria-label="${esc(IT("goalAria", "Word goal progress"))}"></progress><span>${esc(goalText(n, g))}</span></button>`;
  };
  ZK.headExtra.push(p => `<span class="w12n-idtools"><button type="button" class="icon-btn sm" data-act="w12n-copy-id" data-v="${esc(p.id)}" aria-label="${esc(IT("copyId", "Copy note ID"))}" title="${esc(IT("copyId", "Copy note ID"))}">${ic("copy")}</button><button type="button" class="icon-btn sm" data-act="w12n-copy-link" data-v="${esc(p.id)}" aria-label="${esc(IT("copyLink", "Copy [[link]] to this note"))}" title="${esc(IT("copyLink", "Copy [[link]] to this note"))}">${ic("link")}</button><button type="button" class="icon-btn sm" data-act="w12n-edit-id" data-v="${esc(p.id)}" aria-label="${esc(IT("editId", "Change note ID"))}" title="${esc(IT("editId", "Change note ID"))}">${ic("edit")}</button></span>`
    + goalHTML(p)
    + `<button type="button" class="btn sm w12n-srcb${S.ui.w12nSrc === p.id ? " on" : ""}" data-act="w12n-src" data-v="${esc(p.id)}" aria-pressed="${S.ui.w12nSrc === p.id}" title="${esc(IT("srcTip", "Show the note as plain Markdown text"))}">${ic("w12nsrc")}<span>${esc(IT("src", "Source"))}</span></button>`);
  ACT["w12n-goal"] = (el, e, c) => {
    const p = AFP.get(c.v); if (!isNote(p)) return;
    openModal(`<h2>${esc(IT("goalTitle", "Word goal"))}</h2><p class="sub">${esc(IT("goalSub", "A writing target for this note. The note head shows your progress. 0 removes it."))}</p><form data-form="w12n-goal" data-v="${esc(p.id)}"><label class="lbl">${esc(IT("goalWords", "Words"))}<input class="ctl" type="number" name="goal" min="0" max="100000" step="50" value="${esc(String(+p.zk.goal || ""))}" style="max-width:160px"></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("save", "Save"))}</button></div></form>`);
  };
  ACT["form:w12n-goal"] = f => { const v = Math.max(0, Math.min(100000, Math.round(+f.goal.value) || 0)); ZK.setZk(f.dataset.v, { goal: v || undefined }); flush(); closeModal(); renderBody(); };
  let goalT = null;
  document.addEventListener("input", e => {
    const doc = e.target && e.target.closest && e.target.closest(".afp-doc[data-afp-page]"); if (!doc) return; clearTimeout(goalT);
    goalT = setTimeout(() => { const p = AFP.get(doc.dataset.afpPage); const el = $q(`[data-w12n-goal="${CSS.escape(doc.dataset.afpPage)}"]`); if (!p || !el || !(+(p.zk || {}).goal)) return; const g = +p.zk.goal, n = wordsOf(p.body); el.querySelector("progress").value = Math.min(100, Math.round((n / g) * 100)); el.querySelector("span").textContent = goalText(n, g); el.classList.toggle("done", n >= g); }, 300);
  });

  /* ---------- source mode: the whole note as raw Markdown in a text area ---------- */
  ACT["w12n-src"] = (el, e, c) => {
    const pid = c.v; const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`);
    if (document.activeElement && doc && doc.contains(document.activeElement)) document.activeElement.blur(); flush();
    S.ui.w12nSrc = S.ui.w12nSrc === pid ? null : pid; renderBody();
    if (S.ui.w12nSrc) setTimeout(() => { const ta = $q(`textarea[data-w12n-src="${CSS.escape(pid)}"]`); if (ta) ta.focus(); }, 30);
  };
  W.srcMode = pid => S.ui.w12nSrc === pid;
  /** Source mode: replace the open note's editor with a text area of its Markdown (saved as it is typed). @param {string} pid @returns {boolean} */
  function mountSource(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); const body = doc && $q(".afp-body", doc); const p = AFP.get(pid); if (!body || !p) return false;
    body.innerHTML = `<textarea class="ctl w12n-srcta mono" data-w12n-src="${esc(pid)}" spellcheck="true" dir="auto" aria-label="${esc(IT("srcAria", "Note text as Markdown"))}"></textarea><p class="muted w12n-small">${esc(IT("srcHelp", "Source mode: you are editing the Markdown itself. Press Source again to see it formatted."))}</p>`;
    const ta = $q("textarea", body); ta.value = String(p.body || ""); const fit = () => { ta.style.height = "auto"; ta.style.height = Math.max(240, ta.scrollHeight + 4) + "px"; }; fit();
    ta.addEventListener("input", () => { AFP.update(pid, { body: ta.value }, true); fit(); });
    return true;
  }
  ZK.panelEnd.push(() => ""); // keeps the hook list shape stable for other modules

  /* ======================================================================
     6. OUTLINE AND LOCAL GRAPH IN THE OBSIDIAN- / ZETTLR-STYLE SIDEBAR
     ====================================================================== */
  const lookSide = () => ["obsidian", "zettlr"].includes(String((window.LF && LF.notesLook ? LF.notesLook() : S.settings.notesLook) || ""));
  /** The headings of a Markdown body ({level, text}, block ids removed), skipping code fences. */
  function headings(md) {
    const out = []; let code = false;
    String(md || "").split("\n").forEach(ln => { if (/^\s*(```|~~~)/.test(ln)) { code = !code; return; } if (code) return; const m = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(ln); if (m) out.push({ level: m[1].length, text: m[2].replace(/\s\^[a-z0-9]{4,12}$/, "").replace(/[*_`]/g, "").trim() }); });
    return out;
  }
  W.headings = headings;
  ZK.panelTop.push(p => {
    if (!lookSide()) return "";
    const hs = headings(p.body); const min = hs.length ? Math.min(...hs.map(h => h.level)) : 1;
    const outline = `<div class="zk-sub w12n-outline"><h3>${esc(IT("outline", "Outline"))} <span class="muted">${hs.length}</span></h3>${hs.length ? `<nav aria-label="${esc(IT("outline", "Outline"))}">${hs.map(h => `<button type="button" class="w12n-oh" style="--l:${h.level - min}" data-act="w12n-jump" data-v="${esc(p.id)}" data-h="${esc(h.text)}">${esc(h.text)}</button>`).join("")}</nav>` : `<p class="muted zk-small">${esc(IT("noHeadings", "No headings in this note."))}</p>`}</div>`;
    const lg = `<div class="zk-sub w12n-lgs"><h3>${esc(IT("localGraph", "Local graph"))}</h3><canvas class="w12n-lg" data-w12n-lg="${esc(p.id)}" role="img" tabindex="0" aria-label="${esc(IT("lgAria", "Notes linked to this note. Click one to open it."))}"></canvas><button type="button" class="btn sm" data-act="zk-local" data-v="${esc(p.id)}">${esc(IT("lgOpen", "Open in the graph"))}</button></div>`;
    return outline + lg;
  });
  ACT["w12n-jump"] = (el, e, c) => { if (window.W11N && W11N.jump) W11N.jump(c.v, el.dataset.h, ""); };
  const LG = new WeakMap();
  /** Draw the local graph of a note on its canvas (the note, what it links to and what links to it, at most 60; a click opens a note). */
  function drawLocal(cv) {
    const pid = cv.dataset.w12nLg; const ix = ZK.index(); const me = ix.byPid.get(pid); if (!me) return;
    const ids = [pid]; [...(ix.out.get(pid) || []), ...(ix.inn.get(pid) || [])].forEach(id => { if (!ids.includes(id) && ids.length < 60) ids.push(id); });
    const at = new Map(ids.map((id, i) => [id, i])); const edges = [];
    ids.forEach((id, i) => (ix.out.get(id) || new Set()).forEach(q => { const j = at.get(q); if (j != null && j !== i) edges.push([i, j]); }));
    const L = ZK.core.layout(ids.length, edges, { iterations: 120, seed: 3 });
    const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth || 240, h = cv.clientHeight || 180; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < ids.length; i++) { a = Math.min(a, L.x[i]); b = Math.min(b, L.y[i]); c = Math.max(c, L.x[i]); d = Math.max(d, L.y[i]); }
    const s = Math.min(3, Math.min((w - 30) / Math.max(1, c - a), (h - 30) / Math.max(1, d - b))); const tx = w / 2 - ((a + c) / 2) * s, ty = h / 2 - ((b + d) / 2) * s;
    const pos = ids.map((id, i) => [L.x[i] * s + tx, L.y[i] * s + ty]);
    const x = cv.getContext("2d"); if (!x) return; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    const css = (n, fb) => { try { return getComputedStyle(document.body).getPropertyValue(n).trim() || fb; } catch (e) { return fb; } };
    x.strokeStyle = css("--muted", "#888"); x.globalAlpha = 0.5; x.beginPath(); edges.forEach(([i, j]) => { x.moveTo(pos[i][0], pos[i][1]); x.lineTo(pos[j][0], pos[j][1]); }); x.stroke(); x.globalAlpha = 1;
    x.font = "10px " + (css("--f-body", "sans-serif") || "sans-serif"); x.textAlign = "center";
    ids.forEach((id, i) => { const q = ix.byPid.get(id); x.beginPath(); x.arc(pos[i][0], pos[i][1], i === 0 ? 6 : 4, 0, Math.PI * 2); x.fillStyle = i === 0 ? css("--accent", "#2C6A55") : css("--muted", "#888"); x.fill(); if (ids.length <= 14 || i === 0) { x.fillStyle = css("--fg", "#222"); const t = String(titleOf(q)); x.fillText(t.length > 22 ? t.slice(0, 21) + "…" : t, pos[i][0], pos[i][1] + 15); } });
    LG.set(cv, { ids, pos }); W.lastLocal = { pid, nodes: ids.length, edges: edges.length };
  }
  document.addEventListener("click", e => {
    const cv = e.target && e.target.closest && e.target.closest("canvas.w12n-lg"); if (!cv) return; const g = LG.get(cv); if (!g) return;
    const r = cv.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top; let best = -1, bd = 144;
    g.pos.forEach(([x, y], i) => { const dd = (x - px) ** 2 + (y - py) ** 2; if (dd < bd) { bd = dd; best = i; } });
    if (best > 0) go("page-" + g.ids[best]);
  });
  W.localPos = pid => { const cv = $q(`canvas[data-w12n-lg="${CSS.escape(pid)}"]`); const g = cv && LG.get(cv); if (!g) return null; const r = cv.getBoundingClientRect(); return g.ids.map((id, i) => ({ id, x: r.left + g.pos[i][0], y: r.top + g.pos[i][1] })); };

  /* ======================================================================
     7. FOOTNOTES AND LIVE QUERY BLOCKS (in the page editor, after each render)
     ====================================================================== */
  const FN_REF = /\[\^([\p{L}\p{N}_-]{1,40})\](?!:)/gu;
  /** The footnote definitions ([^id]: text) of a Markdown body, first one per id. @returns {Map<string, string>} */
  function footDefs(md) { const m = new Map(); String(md || "").split("\n").forEach(ln => { const x = /^\[\^([\p{L}\p{N}_-]{1,40})\]:\s*(.*)$/u.exec(ln); if (x && !m.has(x[1])) m.set(x[1], x[2].trim()); }); return m; }
  W.footDefs = footDefs;
  /** Number the [^id] references in a rendered page segment and list their definitions after it (with links back). @returns {number} references found */
  function footnotes(root, md) {
    if (!root || !/\[\^/.test(md || "")) return 0; const defs = footDefs(md); const order = []; let n = 0;
    String(md).replace(/```[\s\S]*?```/g, "").replace(FN_REF, (m, id) => { if (!order.includes(id)) order.push(id); return m; });
    const nodes = []; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let nd;
    while ((nd = w.nextNode())) { if (nd.parentElement && nd.parentElement.closest("code,pre,.afe-atom,a,textarea,.afe-ui,.w11n-embed")) continue; if (/\[\^[^\]]+\](?!:)/.test(nd.nodeValue)) nodes.push(nd); }
    nodes.forEach(t => {
      const v = t.nodeValue; let h = "", last = 0, hit = false; FN_REF.lastIndex = 0; let m;
      while ((m = FN_REF.exec(v))) { const id = m[1]; const num = order.indexOf(id) + 1 || order.push(id); const def = defs.get(id); hit = true; n++; h += esc(v.slice(last, m.index)) + `<sup class="afe-atom w12n-fn${def ? "" : " w12n-fn-miss"}" contenteditable="false" data-md="${esc(m[0])}" data-fn="${esc(id)}" data-act="w12n-fn" title="${esc(def || IT("fnMissing", "No footnote text yet: add a line “[^{id}]: …”", { id }))}">${num}</sup>`; last = m.index + m[0].length; }
      if (!hit) return; h += esc(v.slice(last)); const tpl = document.createElement("template"); tpl.innerHTML = h; t.replaceWith(tpl.content);
    });
    // definition lines get their own look
    $qa("p", root).forEach(pp => { const x = /^\[\^([\p{L}\p{N}_-]{1,40})\]:/u.exec(pp.textContent || ""); pp.classList.toggle("w12n-fndef", !!x); if (x) pp.dataset.fnDef = x[1]; else delete pp.dataset.fnDef; });
    return n;
  }
  W.footnotes = footnotes;
  ACT["w12n-fn"] = (el, e) => { if (e) { e.preventDefault(); e.stopPropagation(); } const doc = el.closest(".afp-doc"); const d = doc && $q(`p[data-fn-def="${CSS.escape(el.dataset.fn)}"]`, doc); if (d) { d.scrollIntoView({ block: "center" }); d.classList.remove("w12n-flash"); void d.offsetWidth; d.classList.add("w12n-flash"); } };
  /** Results of a ```query block: notes matching the slip-box search language (js/notes/search.js), else titles / text. */
  function queryHits(q) {
    q = String(q || "").trim(); if (!q) return [];
    if (zkOn()) { try { return ZK.search(q).slice(0, 50); } catch (e) { return []; } }
    const ws = q.toLowerCase().split(/\s+/); return AFP.pages().filter(p => { const h = (titleOf(p) + " " + (p.body || "")).toLowerCase(); return ws.every(w => h.includes(w)); }).slice(0, 50);
  }
  W.queryHits = q => queryHits(q).map(p => p.id);
  /** Render every ```query block under root as live slip-box search results under its source (re-run while the note is open). @returns {number} */
  function queries(root, pid) {
    let n = 0;
    $qa('.afe-code[data-lang="query"]', root).forEach(box => {
      if (box.closest(".w11n-embed")) return; const pre = $q(":scope > pre", box); const q = pre ? pre.textContent.replace(/​/g, "").trim() : ""; let res = $q(":scope > .w12n-qres", box);
      if (res && res.dataset.q === q) return; const hits = queryHits(q).filter(p => p.id !== pid);
      const html = `<div class="w12n-qh">${esc(IT("qResults", "{count, plural, =0 {No notes match} one {# note matches} other {# notes match}}", { count: hits.length }))}</div>${hits.slice(0, 20).map(p => `<button type="button" class="w12n-qi" data-act="nav" data-route="page-${esc(p.id)}" data-zk-prev="${esc(p.id)}">${p.zk && p.zk.id ? `<span class="zk-id mono">${esc(p.zk.id)}</span> ` : ""}${esc(titleOf(p))}</button>`).join("")}${hits.length > 20 ? `<div class="muted w12n-small">${esc(IT("qMore", "and {n} more", { n: hits.length - 20 }))}</div>` : ""}`;
      if (!res) { res = document.createElement("div"); res.className = "w12n-qres afe-ui"; res.contentEditable = "false"; res.setAttribute("role", "region"); res.setAttribute("aria-label", IT("qAria", "Search results")); box.appendChild(res); }
      res.dataset.q = q; res.innerHTML = html; n++;
    });
    return n;
  }
  W.queries = queries;
  /** Footnotes and query blocks for every segment of the open note pid. */
  function decorate(pid) {
    const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(pid)}"]`); const p = AFP.get(pid); if (!doc || !p) return;
    $qa(".afp-seg", doc).forEach(seg => { footnotes(seg, p.body); queries(seg, pid); });
  }
  W.decorate = decorate;
  /* Large files of an imported vault (page.attachments, js/notes/zettel.js importFiles) live in this device's file store: load them
     the first time their note is shown, then draw the note again. */
  const attBusy = new Set();
  /** Images and file links of the open note whose file just became available (the editor keeps its DOM between renders). */
  function fillAtts() {
    const F = window.W7D && W7D.files; if (!F || !F.urls) return 0; let n = 0;
    $qa("#viewBody img[data-att]").forEach(im => { const u = F.urls.get(im.dataset.att); if (u && im.getAttribute("src") !== u) { im.setAttribute("src", u); n++; } });
    $qa("#viewBody a[data-href^=\"attachment:\"]").forEach(a => { const u = F.urls.get(a.dataset.href.slice(11)); if (u && a.getAttribute("href") !== u) { a.setAttribute("href", u); a.setAttribute("download", a.textContent || "file"); n++; } });
    return n;
  }
  W.fillAtts = fillAtts;
  /** Fetch an imported note's large attachments that are still on another device or the server, one note at a time. */
  function loadAtts(p) {
    const F = window.W7D && W7D.files; if (!F || !F.urls || !Array.isArray(p.attachments) || attBusy.has(p.id)) return; fillAtts();
    const me = window.TrellisStorage && TrellisStorage.deviceId ? TrellisStorage.deviceId() : "browser";
    const todo = p.attachments.filter(a => a && a.local === "idb" && a.device === me && !F.urls.has(a.id)); if (!todo.length) return;
    attBusy.add(p.id);
    Promise.all(todo.map(a => F.getFile(a.id).then(b => { if (b && !F.urls.has(a.id)) { F.urls.set(a.id, URL.createObjectURL(b)); return 1; } return 0; }, () => 0))).then(r => {
      attBusy.delete(p.id); void r; fillAtts();
    });
  }
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page") return; const pid = m.pageId; const p = AFP.get(pid); if (!p || p.deletedAt) return;
    if (S.ui.w12nSrc && S.ui.w12nSrc !== pid) S.ui.w12nSrc = null;
    if (S.ui.w12nSrc === pid) { mountSource(pid); return; }
    decorate(pid); loadAtts(p);
    if (zkOn() && isNote(p)) { warm(pid); $qa("canvas.w12n-lg").forEach(cv => { try { drawLocal(cv); } catch (e) { console.error(e); } }); }
  });
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); const doc = seg && seg.closest(".afp-doc[data-afp-page]"); if (!doc) return; setTimeout(() => { if (!seg.contains(document.activeElement)) { const p = AFP.get(doc.dataset.afpPage); if (p) { footnotes(seg, p.body); queries(seg, p.id); } } }, 0); });

  addStyle(`
  .w12n-idtools{display:inline-flex;gap:2px}
  .w12n-goal{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--muted);padding:2px 6px;border-radius:6px}
  .w12n-goal:hover{background:var(--surface-2)}
  .w12n-goal progress{width:70px;height:6px;accent-color:var(--accent)}
  .w12n-goal.done{color:var(--accent);font-weight:600}
  .w12n-srcb.on{background:var(--accent-soft);color:var(--accent)}
  .w12n-srcta{width:100%;min-height:240px;font-size:14px;line-height:1.55;white-space:pre-wrap;resize:vertical;tab-size:4}
  .w12n-small{font-size:12px}
  .w12n-err{color:var(--danger,#c0392b);font-size:13px;min-height:1em;margin:4px 0}
  .w12n-tac{position:fixed;z-index:85;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);padding:4px;max-height:260px;overflow-y:auto}
  .w12n-tac-i{display:flex;justify-content:space-between;gap:8px;width:100%;text-align:start;padding:5px 8px;border-radius:6px;color:var(--accent)}
  .w12n-tac-i.on,.w12n-tac-i:hover{background:var(--accent-soft)}
  .w12n-tac-f{font-size:11px;color:var(--muted);padding:4px 8px 2px;border-top:1px solid var(--line);margin-top:2px}
  .w12n-outline nav{display:flex;flex-direction:column}
  .w12n-oh{display:block;width:100%;text-align:start;padding:3px 6px;padding-inline-start:calc(6px + var(--l) * 12px);border-radius:6px;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w12n-oh:hover{background:var(--surface-2)}
  .w12n-lg{display:block;width:100%;height:180px;border:1px solid var(--line);border-radius:8px;background:var(--bg);margin-bottom:6px;cursor:pointer}
  .w12n-fn{color:var(--accent);cursor:pointer;font-size:.75em;padding:0 1px;font-weight:600}
  .w12n-fn-miss{color:var(--warn)}
  .w12n-fndef{font-size:.9em;color:var(--muted);border-inline-start:2px solid var(--line);padding-inline-start:8px}
  .w12n-flash{animation:w12nflash 2s ease-out}
  @keyframes w12nflash{0%{background:var(--accent-soft)}100%{background:transparent}}
  .w12n-qres{border-top:1px dashed var(--line);padding:6px 8px;display:flex;flex-direction:column;gap:2px;font-family:var(--f-body);white-space:normal;user-select:none}
  .w12n-qh{font-size:12px;color:var(--muted)}
  .w12n-qi{text-align:start;padding:3px 6px;border-radius:6px;color:var(--accent);overflow-wrap:anywhere}
  .w12n-csl-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
  `);

  return W;
})();
/* Slip-box extras (prefix zkx), start-up registrations: CONTRACT.md "Slip-box extras". */
const ZKX = (() => {
  if (!globalThis.document || !globalThis.ZK || !ZK.tabs) return null;
  const X = { M: null, test: {} };
  let lp = null;
  const load = X.load = () => lp || (lp = Lazy.load("zettelkasten").then(() => X.M, e => { lp = null; throw e; }));
  /* The slip box's extra views and tools as a Lazy group (CONTRACT.md section 5 "Lazy groups"): loaded when the browser is idle
     while Settings → Choose how Trellis works → Features → Slip box tools is on (featZettelkasten; unset, it follows the
     Zettelkasten switch zk.on), and on first use as before. */
  Lazy.group("zettelkasten", { files: ["js/notes/zettel-more-ui.js"], needs: ["cite"], key: "featZettelkasten", def: s => !!(s.zk && s.zk.on), eager: "idle", kb: 61, area: "notes", tools: ["zettlr"],
    label: () => LX("lzf.zk", "Slip box tools"), help: () => LX("lzf.zkH", "Extra slip box views and tools, made ready in the background. Until you set it, it follows the Zettelkasten switch.") });
  const again = () => load().then(() => renderBody(), () => {});
  "focus xh board".split(" ").forEach(a => { const n = "zkx-" + a, f = (el, e, c) => load().then(() => ACT[n] !== f && ACT[n](el, e, c)); ACT[n] = f; });
  [["zk-table", "afe.slash.table", "Table", "table"], ["zk-reg", "zkx.tabReg", "Register", "reg"], ["zk-stats", "tw2.statsTitle", "Statistics", "stats"]].forEach(([r, k, fb, f]) => ZK.tabs.push({ r, label: () => LX(k, fb), title: () => LX(k, fb), body: () => (X.M ? X.M[f]() : (again(), "")) }));
  let css = 0;
  AFTER.push(m => {
    if (!css++ && (S.settings.customCss || {}).on !== false && ((S.settings.customCss || {}).items || []).length) load(); // CSS snippets (row 124)
    if (m && (m.kind === "afp-page" || m.kind === "edg-page") && ZK.on()) load().then(M => M.after(m));
  });
  const fill = (id, f) => { load().then(M => { const el = document.getElementById(id); if (el) el.outerHTML = M[f](ZK.cfg()); }, () => {}); return `<div id="${id}"></div>`; }; // no re-render
  ZK.setExtra.push(c => (X.M ? X.M.setHTML(c) : fill("zkx-setph", "setHTML")));
  SETTINGS_SECTIONS.push({ id: "zkx-css", title: () => LX("zkx.cssTitle", "CSS snippets"), html: () => (X.M ? X.M.cssHTML() : fill("zkx-cssph", "cssHTML")) });
  SETTINGS_CATEGORY_OF["zkx-css"] = "appearance";
  document.addEventListener("DOMContentLoaded", () => { const R = Edgeless._; // whiteboard cards (row 126); edgeless loads later
    R.hooks.topbar.push(() => (ZK.on() && !R.ro() ? R.btn("zkx-board", "zkbox", LX("zkx.board", "Add slip-box notes"), {}) : ""));
    Layers.add("edg:embed.html", (args, inner) => (X.M ? X.M.card(args[0], inner(args)) : inner(args)));
  }, { once: true });
  PALETTE_PROVIDERS.push(() => [["focus", "Focus mode"], ["xh", "Extract heading into a new note"]].map(([a, fb]) => ({ group: "Commands", label: () => { if (!ZK.on()) throw new Error("off"); return LX("zkx." + a, fb); }, run: () => setTimeout(() => ACT["zkx-" + a](null, null, {}), 0) })));
  if (TrellisStorage.meta.get("zkxFolder", null)) setTimeout(() => load().then(() => lzJS("notes/zettel-folder")).then(() => ZKF.boot()).catch(() => {}), 1500); // live folder (row 102)
  return X;
})();
/* Settings → Citation styles keeps its place here; the section is js/notes/citation-styles.js (the Lazy group "cite" of
   js/notes/search.js), filled once the group is loaded. */
if (W12N) {
  Lazy.settings("cite", { id: "w12n-csl", title: () => LX("w12n.cslTitle", "Citation styles"), html: () => (W12N && W12N.cslSettingsHTML ? W12N.cslSettingsHTML() : "") });
  if (window.SETTINGS_CATEGORY_OF && typeof window.SETTINGS_CATEGORY_OF === "object") window.SETTINGS_CATEGORY_OF["w12n-csl"] = "general";
}
