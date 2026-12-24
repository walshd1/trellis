/* App-wide search dialogs (Search; prefix w11s), loaded on first use (lzJS("notes/search-dialogs") from the ACT stubs in
 * js/notes/search.js): Save search, the Saved searches dialog (run, pin / unpin, delete) and the search syntax help. search.js
 * keeps the saved-search model, routes, sidebar and palette entries and hands this file its helpers as Search._h.
 * Tests: test/search-citations.smoke.js (W11S-xx). */
"use strict";
(() => {
  const { $q, IT, ZKon, addSaved, delSaved, patchSaved, saved, savedById } = Search._h;
  /** The Save search dialog for the current query (the search page's, or the slip box's); toasts when there is no query. */
  function saveModal(where) {
    const q = where === "zk" ? String(S.ui.zkQ || "") : String(S.search || ""); if (!q.trim()) { toast(IT("nothingToSave", "Type a search first.")); return; }
    openModal(`<h2>${esc(IT("save", "Save search"))}</h2><form data-form="w11s-save" class="stack"><input type="hidden" name="where" value="${where === "zk" ? "zk" : "all"}"><label class="lbl">${esc(IT("name", "Name"))}<input class="ctl" name="name" value="${esc(q.slice(0, 60))}" required></label><label class="lbl">${esc(IT("query", "Query"))}<input class="ctl mono" name="q" value="${esc(q)}" required></label><label class="switch"><input type="checkbox" name="pinned" checked><span>${esc(IT("pin", "Pin to the sidebar"))}</span></label><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("saveBtn", "Save"))}</button></div></form>`);
  }
  ACT["w11s-save"] = (el, e, c) => saveModal(c.v);
  ACT["form:w11s-save"] = f => { const fd = new FormData(f); const q = String(fd.get("q") || "").trim(); if (!q) return; const x = addSaved({ name: String(fd.get("name") || "").trim() || q, q, where: fd.get("where"), pinned: !!fd.get("pinned") }); closeModal(); toast(IT("savedOk", "Saved the search “{name}”.", { name: x.name })); };
  ACT["w11s-pin"] = (el, e, c) => { const x = savedById(c.v); if (!x) return; patchSaved(x.id, { pinned: !x.pinned }); if (typeof headKey !== "undefined") invalidateHeader(); if (typeof render === "function") render(); if ($q(".w11s-manage")) manageModal(); };
  ACT["w11s-del"] = (el, e, c) => {
    if (el && el.dataset && el.dataset.armed !== "1") { el.dataset.armed = "1"; el.classList.add("danger"); const t = el.querySelector("span"); if (t) t.textContent = IT("delConfirm", "Confirm delete"); return; }
    const onIt = S.route === "w11s-s-" + c.v; delSaved(c.v); if (onIt) go(ZKon() ? "zk" : "inbox"); else if ($q(".w11s-manage")) manageModal();
  };
  /** The Saved searches dialog: run, pin / unpin and delete each. */
  function manageModal() {
    const l = saved();
    openModal(`<div class="w11s-manage"><h2>${esc(IT("savedTitle", "Saved searches"))}</h2>${l.length ? `<div class="stack">${l.map(x => `<div class="w11s-mrow"><button class="btn sm w11s-mrun" data-act="w11s-run" data-v="${esc(x.id)}"><b>${esc(x.name)}</b><span class="muted mono">${esc(x.q)}</span></button><button class="icon-btn sm ${x.pinned ? "on" : ""}" data-act="w11s-pin" data-v="${esc(x.id)}" aria-pressed="${!!x.pinned}" aria-label="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}" title="${esc(x.pinned ? IT("unpin", "Unpin") : IT("pinA", "Pin"))}">${ic("w11spin")}</button><button class="btn sm" data-act="w11s-del" data-v="${esc(x.id)}"><span>${esc(IT("del", "Delete"))}</span></button></div>`).join("")}</div>` : `<p class="muted">${esc(IT("noSaved", "No saved searches yet. Search, then choose Save search."))}</p>`}<div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  }
  ACT["w11s-manage"] = () => manageModal();
  /* ---------- syntax help ---------- */
  ACT["w11s-syntax"] = () => {
    const B = IT("hBoth", "Notes and tasks");
    const rows = [
      ["memory chunks", IT("hWord", "Every word must appear"), B], ['"working memory"', IT("hPhrase", "Exact phrase"), B], ["memory -roses", IT("hNot", "Leave out results with this word"), B],
      ["gardening OR expertise", IT("hOr", "Either term"), B], ["(a OR b) -c", IT("hGroup", "Group terms with parentheses"), B], ["#reading  tag:reading/books", IT("hTag", "Tag, nested tags included"), B],
      ["type:literature", IT("hType", "Note type: fleeting, literature, permanent, structure, note, page or task"), B], ['title:"smart notes"', IT("hTitle", "Words in the title"), B],
      ["in:notes  in:zk  in:pages  in:tasks", IT("hIn", "Where to search: notes and pages, slip-box notes, pages or tasks"), B],
      ["created:2026-11  modified:7d  created:2026-01-01..2026-03-31", IT("hDate", "Created or modified on a day, in a month or year, in the last 7 days, or in a range"), B],
      ['under:Handbook  under:"Team handbook"', IT("hUnder", "Only the page with that title and the pages below it, or the pages in a folder with that name"), IT("hNotes", "Notes and pages")], ['line:"budget approved"  section:"budget approved"', IT("hNear", "Every word on one line, or in one section under a heading"), IT("hNotes", "Notes and pages")],
      ["/chunk(s|ing)/", IT("hRegex", "Regular expression, case-insensitive; a slow pattern stops after a short time limit"), B],
      ["status:next  @phone  project:Home  due:<=7d", IT("hMw", "Mindwtr task terms"), IT("hTasks", "Tasks only")], ["priority >= 3 && dueDate < now+7d", IT("hVik", "Vikunja conditions"), IT("hTasks", "Tasks only")], ["cf.Stage = Done", IT("hCf", "Task properties"), IT("hTasks", "Tasks only")],
    ];
    openModal(`<div class="w11s-help"><h2>${esc(IT("syntax", "Search syntax"))}</h2><div class="w11s-tw"><table class="w11s-table"><thead><tr><th>${esc(IT("hCol1", "Type"))}</th><th>${esc(IT("hCol2", "Finds"))}</th><th>${esc(IT("hCol3", "Searches"))}</th></tr></thead><tbody>${rows.map(r => `<tr><td><code>${esc(r[0])}</code></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody></table></div><p class="muted w11s-small">${esc(IT("hWhere", "The search box, the Ctrl+K palette, the slip-box search and saved searches use this language. Saved filters keep the task filter syntax. A query with && or || or cf. searches tasks only; with parentheses, /regex/, title:, type:, in: or modified: it uses this language for tasks too, and task terms such as status: still work inside it."))}</p><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`);
  };
})();
// The styles of this file's markup, loaded with it (start-up CSS in js/notes/search.js until 2026-12).
addStyle(`
  .w11s-manage .w11s-mrow{display:flex;gap:6px;align-items:center}
  .w11s-mrun{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;text-align:start}
  .w11s-mrun span{font-size:11px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .w11s-tw{overflow-x:auto;max-width:100%}
  .w11s-table{border-collapse:collapse;font-size:13px;width:100%}
  .w11s-table td,.w11s-table th{border-bottom:1px solid var(--line);padding:5px 6px;text-align:start;vertical-align:top}
  .w11s-table code{font-family:var(--f-mono);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
`);
