/* Templates and daily notes, the page side (W11N; prefix w11n; the model is js/notes/templates-and-daily.js): template and
 * daily-note page chrome, template commands (slash, palette, keys), "New from template" and the starter templates, the Today
 * button in the sidebar, and Settings → Templates and daily notes (default template per note type, the daily-note title format).
 * Registers: ACT w11n-tpl-*, w11n-starters / -starters-m, w11n-set-def, w11n-set-fmt; AFTER, SIDE_AFTER, PALETTE_PROVIDERS,
 * SETTINGS_SECTIONS w11n (category), Layers body:afp-page. Loads at start-up.
 * Tests: test/wave11-notes.smoke.js (W11N-xx), test/wave12-notes.smoke.js. */
"use strict";
(() => {
  if (!W11N.test) return; // js/notes/templates-and-daily.js stopped early
  const C = W11NCore;
  const IT = LXP("w11n.");
  const W = W11N;
  const { templates, tplFor, dailyTpl, setDefault, addStarters, tplBox, newFromTemplate, openToday, openCal, dailyBox } = W;
  /* wiki links (js/notes/wikilinks.js) are in the Lazy group "editor": W.linkify / linkifyDoc / jump exist once a page can be
     shown. Their key listener and ACT stubs keep their start-up place here. */
  document.addEventListener("keydown", e => { if (W.pickKey) W.pickKey(e); }, true);
  Lazy.act("editor", "w11n-go", "w11n-create", "w11n-alias-del");
  const linkify = (root, ctx) => (W.linkify ? W.linkify(root, ctx) : undefined);
  const { $q, zkOn, isNote, titleOf, lang, now, todayYmd, TYPES, ZT, typeLabel, flush, isTpl, dayBarHTML, dayTasksHTML, placeCursor, ctxFor, dayFmt } = W._h;
  const pidOf = ed => { const d = ed.closest(".afp-doc[data-afp-page]"); return d ? d.dataset.afpPage : null; };

  /** The template variables help line ({{date}}, {{time}}, {{title}}, {{id}}, formats, {{cursor}}). */
  const VARS_HELP = () => IT("varsHelp", "Variables: {list}. {cursor} marks where the caret goes.", { list: "{{date}}, {{time}}, {{title}}, {{id}}, {{date:dddd D MMMM YYYY}}, {{time:HH:mm}}", cursor: "{{cursor}}" });
  /** The template panel on a template page: which note types it is the default for, whether it is the daily-note template, and the variables help. @param {object} p page */
  function tplPanelHTML(p) {
    const tp = Object.assign({ types: [], daily: false }, p.tpl || {});
    const cb = (what, label, on) => `<label class="w11n-tpl-o"><input type="checkbox" data-act-change="w11n-tpl-def" data-v="${esc(p.id)}" data-what="${esc(what)}" ${on ? "checked" : ""}><span>${esc(label)}</span></label>`;
    return `<div class="card w11n-tplpanel" data-w11n-tpl="${esc(p.id)}"><b>${esc(IT("isTpl", "This page is a template"))}</b><p class="muted w11n-small">${esc(VARS_HELP())}</p><div class="w11n-tpl-opts"><span class="w11n-small muted">${esc(IT("useFor", "Use it for new:"))}</span>${zkOn() ? TYPES.map(t => cb(t, IT("typeNotes", "{type} notes", { type: typeLabel(t) }), (tp.types || []).includes(t))).join("") : ""}${cb("daily", IT("dailyBox", "Daily notes"), tp.daily)}</div><div class="hstack w11n-wrap"><button type="button" class="btn sm" data-act="w11n-tpl-use" data-v="${esc(p.id)}">${ic("plus")}<span>${esc(IT("newFromThis", "New page from this template"))}</span></button>${zkOn() ? `<button type="button" class="btn sm" data-act="w11n-tpl-use" data-v="${esc(p.id)}" data-kind="note">${ic("plus")}<span>${esc(IT("newNoteFromThis", "New note from this template"))}</span></button>` : ""}</div></div>`;
  }
  /** Settings → Templates: every template with its use, and New template / starter templates. */
  function tplBoxHTML() {
    const ts = templates();
    return `<div class="card w11n-tplpanel w11n-tplbox"><b>${esc(IT("tplBoxHead", "Templates for pages and notes"))}</b><p class="muted w11n-small">${esc(IT("tplBoxSub", "Each sub-page of this page is a template. Open one to choose what it is the default for."))} ${esc(VARS_HELP())}</p><div class="hstack w11n-wrap"><button type="button" class="btn sm" data-act="w11n-starters">${esc(IT("starters", "Add starter templates"))}</button><button type="button" class="btn sm" data-act="w11n-tpl-add">${ic("plus")}<span>${esc(IT("tplAdd", "New template"))}</span></button></div>${ts.length ? "" : `<p class="muted w11n-small">${esc(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page."))}</p>`}</div>`;
  }
  ACT["w11n-tpl-def"] = el => {
    const what = el.dataset.what; const holder = what === "daily" ? dailyTpl() : tplFor(what);
    setDefault(what, el.checked ? el.dataset.v : holder && holder.id !== el.dataset.v ? holder.id : ""); renderBody();
  };
  ACT["w11n-starters"] = () => { const n = addStarters(); toast(n ? IT("startersDone", "{count, plural, one {Added # template} other {Added # templates}}.", { count: n }) : IT("startersHave", "The starter templates are already there.")); renderBody(); };
  ACT["w11n-tpl-add"] = () => { const p = AFP.create({ title: IT("tplAdd", "New template"), parentId: tplBox().id }); go("page-" + p.id); };
  ACT["w11n-tpl-use"] = (el, e, c) => tplModal({ kind: el.dataset.kind === "note" ? "note" : "page", tid: c.v });
  ACT["w11n-tpl-open"] = () => { go("page-" + tplBox().id); };

  if (BODY["afp-page"]) Layers.add("body:afp-page", (args, inner) => {
    const m = args[0]; let h = inner(args);
    try {
      const p = AFP.get(m.pageId); if (!p || p.deletedAt) return h;
      let top = "", bottom = "";
      if (p.daily) { top += dayBarHTML(p.daily); bottom += dayTasksHTML(p.daily); }
      if (p.tplBox) top += tplBoxHTML(); else if (isTpl(p)) top += tplPanelHTML(p);
      if (top) h = h.replace(/<div class="afp-tools"/, m0 => top + m0);
      if (isNote(p) && zkOn() && h.includes('<div class="zk-tools"')) h = h.replace('<div class="zk-tools"', (W.aliasHTML ? W.aliasHTML(p) : "") + '<div class="zk-tools"');
      if (bottom) { const k = h.lastIndexOf("</article>"); if (k >= 0) h = h.slice(0, k) + bottom + h.slice(k); }
    } catch (e) { console.error(e); }
    return h;
  });
  AFTER.push(m => {
    if (!m || m.kind !== "afp-page") return; const doc = $q(`#viewBody .afp-doc[data-afp-page="${CSS.escape(m.pageId)}"]`); if (!doc) return;
    try { if (W.linkifyDoc) W.linkifyDoc(doc); } catch (e) { console.error(e); }
    const p = AFP.get(m.pageId); if (p && String(p.body || "").includes(C.CUR)) setTimeout(() => placeCursor(m.pageId), 30);
    if (W.pendJump && W.pendJump.pid === m.pageId) { const j = W.pendJump; W.pendJump = null; setTimeout(() => W.jump(j.pid, j.h, j.b), 60); }
  });
  /** Whether a live co-editing session (js/spaces/live-edit.js) holds a block of ed: its text model skips atoms, so turning
   *  typed "[[…]]" text into a chip there would read as a deletion; the chip comes with the next render instead. */
  const liveIn = ed => { const L = typeof TrellisLiveEdit === "object" ? TrellisLiveEdit : null; if (!L || !L.session) return false; for (const el of ed.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li")) if (L.session(el)) return true; return false; };
  // leaving a page editor: typed [[links]] become chips (FULL-PLANE bug 1: linkify was not taken from W11N above)
  document.addEventListener("focusout", e => { const seg = e.target && e.target.closest && e.target.closest(".afp-seg"); if (!seg) return; setTimeout(() => { const doc = seg.closest(".afp-doc[data-afp-page]"); if (doc && seg.isConnected && !seg.contains(document.activeElement)) { const ed = $q(".afe-ed", seg) || seg; if (!liveIn(ed)) linkify(ed, { pid: doc.dataset.afpPage, chain: [doc.dataset.afpPage + "#^"], depth: 0, editor: true }); } }, 0); });

  /* ======================================================================
     6. COMMANDS: new from template, insert template, palette, keys, sidebar, settings
     ====================================================================== */
  function tplModal(o = {}) {
    const ts = templates(); const zk = zkOn(); const kind = o.kind === "note" && zk ? "note" : "page";
    const kinds = [["page", IT("kindPage", "Page")]].concat(zk ? TYPES.map(t => ["note:" + t, IT("kindNote", "Slip-box note: {type}", { type: typeLabel(t) })]) : []);
    const sel = kind === "note" ? "note:" + ((o.tid && AFP.get(o.tid) && AFP.get(o.tid).tpl && (AFP.get(o.tid).tpl.types || [])[0]) || "permanent") : "page";
    openModal(`<h2>${esc(kind === "note" ? IT("newNoteTpl", "New note from a template") : IT("newPageTpl", "New page from a template"))}</h2><p class="sub">${esc(IT("tplSub", "Variables in the template are filled in: date, time, title and ID."))}</p>`
      + `<label>${esc(IT("titleLbl", "Title"))}<input class="ctl" id="w11n-tpl-title" autocomplete="off"></label>`
      + (zk ? `<label>${esc(IT("kindLbl", "Make a"))}<select class="ctl" id="w11n-tpl-kind">${kinds.map(([v, l]) => `<option value="${v}" ${v === sel ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>` : "")
      + `<div class="stack w11n-tpl-list">${ts.length ? ts.map(t => `<button type="button" class="choice ${t.id === o.tid ? "on" : ""}" data-act="w11n-tpl-make" data-v="${esc(t.id)}"><b>${esc(titleOf(t))}</b><span>${esc(C.inlinePlain(String(t.body || "").split("\n").find(l => l.trim()) || "").slice(0, 80))}</span></button>`).join("") : `<p class="muted">${esc(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page."))}</p><button type="button" class="btn" data-act="w11n-starters-m">${esc(IT("starters", "Add starter templates"))}</button>`}</div>`
      + `<div class="row-btns"><button class="btn" data-act="close-modal">${esc(ZT("cancel", "Cancel"))}</button></div>`);
    setTimeout(() => { const t = $q("#w11n-tpl-title"); if (t) t.focus(); }, 30);
  }
  ACT["w11n-tpl-make"] = (el, e, c) => { const title = ($q("#w11n-tpl-title") || {}).value || ""; const k = ($q("#w11n-tpl-kind") || {}).value || "page"; closeModal(); newFromTemplate(c.v, k.startsWith("note:") ? { title, kind: "note", type: k.slice(5) } : { title, kind: "page" }); };
  ACT["w11n-starters-m"] = () => { addStarters(); tplModal({}); };
  W.tplModal = tplModal;
  /* "Template" in the editor's slash menu: insert a template at the caret (variables filled with this page's title / ID). */
  function insertTemplate(st, tid) {
    const t = AFP.get(tid); if (!t || !st || !st.ed || !window.AFE || !AFE.insertHTML) return false; const pid = pidOf(st.ed); const p = pid ? AFP.get(pid) : null;
    const md = C.expand(t.body || "", ctxFor({ title: p ? titleOf(p) : "", id: p ? (p.zk && p.zk.id ? p.zk.id : p.id) : "" })).marked;
    st.ed.focus(); if (slashR && document.contains(slashR.startContainer) && st.ed.contains(slashR.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(slashR); } slashR = null;
    AFE.insertHTML(st, AFE.mdToHtml(md)); AFE.commit(st);
    if (pid) setTimeout(() => placeCursor(pid), 0); else { const w = document.createTreeWalker(st.ed, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.nodeValue.indexOf(C.CUR); if (i >= 0) { n.deleteData(i, 1); AFE.commit(st); break; } } }
    return true;
  }
  W.insertTemplate = insertTemplate;
  let slashSt = null, slashR = null;
  /** Register the template slash item (w11n-template: insert a template) in the page editor once. */
  function regSlash() {
    if (!window.AFE || typeof AFE.registerSlash !== "function" || W.slashDone) return; W.slashDone = true;
    AFE.registerSlash({ id: "w11n-template", label: () => IT("slashTpl", "Template"), keywords: "template snippet insert boilerplate", icon: "📋", run: st => {
      const ts = templates(); if (!ts.length) { toast(IT("noTplLong", "No templates yet. Add the starter templates or write your own under the Templates page.")); return; }
      slashSt = st; const sl = getSelection(); slashR = sl && sl.rangeCount && st.ed.contains(sl.getRangeAt(0).startContainer) ? sl.getRangeAt(0).cloneRange() : null; openModal(`<h2>${esc(IT("insTpl", "Insert a template"))}</h2><div class="stack w11n-tpl-list">${ts.map(t => `<button type="button" class="choice" data-act="w11n-tpl-ins" data-v="${esc(t.id)}"><b>${esc(titleOf(t))}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(ZT("cancel", "Cancel"))}</button></div>`);
    } });
  }
  ACT["w11n-tpl-ins"] = (el, e, c) => { closeModal(); const st = slashSt; slashSt = null; if (st && st.ed && st.ed.isConnected) setTimeout(() => insertTemplate(st, c.v), 0); };
  regSlash(); document.addEventListener("DOMContentLoaded", regSlash);

  const RUN = { w11nToday: () => openToday(), w11nCal: () => openCal(todayYmd().slice(0, 7)), w11nTplPage: () => tplModal({ kind: "page" }), w11nTplNote: () => tplModal({ kind: "note" }) };
  const LBL = { w11nToday: () => IT("today", "Today's note"), w11nCal: () => IT("kCal", "Daily notes: pick a day"), w11nTplPage: () => IT("newPageTpl", "New page from a template"), w11nTplNote: () => IT("kTplNote", "Slip box: New note from template") };
  const KEYS = { w11nToday: "Alt+Shift+j" };
  PALETTE_PROVIDERS.push(() => Object.keys(RUN).map(k => ({ group: "Commands", label: () => { if (k === "w11nTplNote" && !zkOn()) throw new Error("off"); return LBL[k](); }, hint: () => (window.UX && UX.effKey ? UX.effKey(k) : KEYS[k] || ""), run: () => setTimeout(RUN[k], 0) })));
  if (window.UX && typeof UX.addKeyActions === "function") UX.addKeyActions(Object.keys(RUN).map(k => [k, LBL[k](), () => RUN[k](), LBL[k]]), { standard: Object.assign({}, KEYS) });
  window.addEventListener("keydown", e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return; if ($q("#modalWrap") && !$q("#modalWrap").hidden) return;
    const nm = typeof KP !== "undefined" && KP.keyName ? KP.keyName(e) : ""; if (!nm) return;
    const k = Object.keys(RUN).find(id => (window.UX && UX.effKey ? UX.effKey(id) : KEYS[id]) === nm); if (!k) return;
    e.preventDefault(); e.stopPropagation(); RUN[k]();
  }, true);
  SIDE_AFTER.push(() => {
    try { const g = document.querySelector('#side [data-nav-group="afp-pages"]'); const nb = g && g.querySelector('[data-act="afp-new"]'); if (nb && !g.querySelector('[data-act="w11n-today"]')) nb.insertAdjacentHTML("beforebegin", `<button data-act="w11n-today" aria-label="${esc(IT("today", "Today's note"))}" title="${esc(IT("today", "Today's note"))}">${ic("w11nday")}</button>`); } catch (e) { console.error(e); }
  });
  if (typeof SETTINGS_SECTIONS !== "undefined") {
    SETTINGS_SECTIONS.push({ id: "w11n", title: () => IT("setTitle", "Templates and daily notes"), html: () => {
      const ts = templates(); const opt = (cur, sel) => `<option value="" ${!sel ? "selected" : ""}>${esc(IT("none", "None"))}</option>` + ts.map(t => `<option value="${esc(t.id)}" ${sel && sel.id === t.id ? "selected" : ""}>${esc(titleOf(t))}</option>`).join("");
      return `<p class="muted">${esc(IT("setSub", "Templates are pages under the Templates page. New slip-box notes of a type and new daily notes start from the template chosen here."))}</p>`
        + `<div class="hstack w11n-wrap"><button type="button" class="btn" data-act="w11n-tpl-open">${esc(IT("openTpl", "Open the Templates page"))}</button><button type="button" class="btn" data-act="w11n-starters">${esc(IT("starters", "Add starter templates"))}</button><button type="button" class="btn" data-act="w11n-today">${esc(IT("today", "Today's note"))}</button></div>`
        + (zkOn() ? TYPES.map(t => `<label>${esc(IT("defFor", "Template for new {type} notes", { type: typeLabel(t) }))}<select class="ctl" data-act-change="w11n-set-def" data-what="${t}">${opt(t, tplFor(t))}</select></label>`).join("") : "")
        + `<label>${esc(IT("defDaily", "Template for daily notes"))}<select class="ctl" data-act-change="w11n-set-def" data-what="daily">${opt("daily", dailyTpl())}</select></label>`
        + `<label>${esc(IT("dayFmt", "Daily note title format"))}<input class="ctl" data-act-change="w11n-set-fmt" value="${esc(dayFmt())}" style="max-width:220px"><span class="muted w11n-small">${esc(IT("dayFmtSub", "For example YYYY-MM-DD or dddd D MMMM YYYY. Today: {ex}", { ex: C.formatDate(now(), dayFmt(), lang()) }))}</span></label>`;
    } });
    if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF.w11n = "general";
  }
  ACT["w11n-set-def"] = el => { setDefault(el.dataset.what, el.value); if (/^settings/.test(String(S.route || ""))) renderBody(); };
  ACT["w11n-set-fmt"] = el => { const f = String(el.value || "").trim().slice(0, 60) || "YYYY-MM-DD"; const b = dailyBox(); AFP.update(b.id, { dailyBox: Object.assign({}, b.dailyBox || {}, { fmt: f }) }); flush(); if (/^settings/.test(String(S.route || ""))) renderBody(); };

  addStyle(`
  .w11n-wrap{flex-wrap:wrap;gap:6px}
  .w11n-tplpanel{padding:10px 12px;margin:8px 0;display:grid;gap:6px}
  .w11n-tpl-opts{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
  .w11n-tpl-o{display:inline-flex;align-items:center;gap:4px;font-size:13px}
  `);
})();
