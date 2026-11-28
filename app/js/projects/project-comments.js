/* Project comments and link bookmarks (prefix ox).
 * Loads at start-up (an index.html script).
 * ACT handlers: ox-pcomments, form:ox-pcomment, ox-pcomment-del, ox-bookmarks, form:ox-bm-add, ox-bm-del, ox-bm-move,
 *   ox-bm-open. Registers: AFTER.
 * Tests: org-extra.smoke.js.
 */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, blurBody, focusSoon, moveSelHTML, multi, ui, wsOf } = OrgWs._h;
  /* 9. Projects: comments (Todoist 53) and bookmarks (Super Productivity SP-A08) */
  const okUrl = u => /^(https?:\/\/|mailto:)/i.test(String(u || "").trim());
  ACT["ox-pcomments"] = () => { ui().pcom = !ui().pcom; ui().bm = false; renderBody(); if (ui().pcom) focusSoon("#ox-pcom-text"); };
  ACT["form:ox-pcomment"] = f => { const p = S.projects[f.dataset.id]; const v = f.text.value.trim(); if (!p || !v) return; p.comments = (p.comments || []).concat([{ id: newId(), text: v.slice(0, 10000), at: Date.now(), by: "you" }]); saveProject(p); f.text.value = ""; blurBody(); focusSoon("#ox-pcom-text"); };
  ACT["ox-pcomment-del"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; const before = (p.comments || []).slice(); p.comments = before.filter(x => x.id !== c.v); saveProject(p); toast(IT("pcomDeleted", "Comment deleted"), () => { p.comments = before; saveProject(p); }); };
  ACT["ox-bookmarks"] = () => { ui().bm = !ui().bm; ui().pcom = false; renderBody(); if (ui().bm) focusSoon('form[data-form="ox-bm-add"] input[name="url"]'); };
  ACT["form:ox-bm-add"] = f => {
    const p = S.projects[f.dataset.id]; if (!p) return; let url = f.url.value.trim(); if (url && !/^[a-z]+:/i.test(url)) url = "https://" + url;
    if (!okUrl(url)) { toast(IT("bmBad", "Use a web address (https://…) or an email link (mailto:…).")); return; }
    let title = f.title.value.trim(); if (!title) { try { title = new URL(url).hostname || url; } catch (e) { title = url; } }
    p.bookmarks = (p.bookmarks || []).concat([{ id: newId(), title: title.slice(0, 120), url: url.slice(0, 2000) }]); saveProject(p); f.url.value = ""; f.title.value = ""; blurBody(); focusSoon('form[data-form="ox-bm-add"] input[name="url"]');
  };
  ACT["ox-bm-del"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; p.bookmarks = (p.bookmarks || []).filter(b => b.id !== c.v); saveProject(p); };
  ACT["ox-bm-move"] = (el, e, c) => { const p = S.projects[el.dataset.id]; if (!p) return; const l = (p.bookmarks || []).slice(); const i = l.findIndex(b => b.id === c.v), j = i + (+el.dataset.d); if (i < 0 || j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; p.bookmarks = l; saveProject(p); };
  ACT["ox-bm-open"] = () => {}; // plain links; the handler only stops the row delegate
  AFTER.push(m => {
    if (!m || m.kind !== "project") return; const p = S.projects[m.pid]; if (!p) return; const u = ui(); const ro = p.status === "archived";
    const host = $("#viewBody .pj-actions") || $("#viewHead .pj-actions");
    const nC = (p.comments || []).length, nB = (p.bookmarks || []).length;
    if (host && !host.querySelector(".ox-pbtns")) host.insertAdjacentHTML("afterbegin", `<span class="ox-pbtns"><button type="button" class="btn sm ${u.pcom ? "on" : ""}" data-act="ox-pcomments" aria-pressed="${!!u.pcom}" aria-label="${esc(IT("pcomLabel", "Project comments"))}">${ic("note")}${esc(IT("pcomBtn", "Comments"))}${nC ? ` <span class="n">${nC}</span>` : ""}</button><button type="button" class="btn sm ${u.bm ? "on" : ""}" data-act="ox-bookmarks" aria-pressed="${!!u.bm}">${ic("link")}${esc(IT("bmBtn", "Bookmarks"))}</button>${multi() ? moveSelHTML("project", p.id, wsOf(p)) : ""}</span>`);
    const vb = $("#viewBody"); if (!vb || vb.querySelector(".ox-bmbar")) return;
    let h = "";
    if (nB || u.bm) h += `<div class="ox-bmbar" role="list" aria-label="${esc(IT("bmBar", "Project bookmarks"))}">${ic("link")}${(p.bookmarks || []).map((b, i) => `<span class="ox-bm" role="listitem">${b.kind && b.kind !== "link" && typeof window.w5bBookmarkHTML === "function" ? window.w5bBookmarkHTML(p, b) : `<a ${safeUrl(b.url) ? `href="${esc(safeUrl(b.url))}"` : ""} target="_blank" rel="noopener noreferrer" data-act="ox-bm-open" title="${esc(b.url)}">${esc(b.title)}</a>`}${u.bm && !ro ? `<button type="button" class="icon-btn sm" data-act="ox-bm-move" data-id="${esc(p.id)}" data-v="${esc(b.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(IT("bmLeft", "Move bookmark left"))}">‹</button><button type="button" class="icon-btn sm" data-act="ox-bm-del" data-id="${esc(p.id)}" data-v="${esc(b.id)}" aria-label="${esc(IT("bmDel", "Remove bookmark {name}", { name: b.title }))}">${ic("x")}</button>` : ""}</span>`).join("")}${!nB ? `<span class="muted ox-small">${esc(IT("bmEmpty", "No bookmarks yet. Add links to documents, boards or folders this project uses."))}</span>` : ""}</div>`;
    if (u.bm && !ro) h += `<form class="fl-inline ox-bmform" data-form="ox-bm-add" data-id="${esc(p.id)}" autocomplete="off"><input class="ctl sm" name="url" placeholder="${esc(IT("bmUrl", "https://…"))}" aria-label="${esc(IT("bmUrlLabel", "Bookmark link"))}"><input class="ctl sm" name="title" placeholder="${esc(IT("bmTitle", "Title (optional)"))}" aria-label="${esc(IT("bmTitleLabel", "Bookmark title"))}"><button class="btn sm">${ic("plus")}${esc(IT("bmAdd", "Add bookmark"))}</button></form>`;
    if (u.pcom) {
      const cs = (p.comments || []).slice().sort((a, b) => a.at - b.at);
      h += `<div class="ox-pcom card"><h3>${esc(IT("pcomTitle", "Comments on this project"))}</h3>${cs.length ? cs.map(c => `<div class="ox-pc"><div class="ox-pc-h"><span class="muted ox-small">${esc(new Date(c.at).toLocaleString())}</span><span class="sp"></span>${ro ? "" : `<button type="button" class="icon-btn sm" data-act="ox-pcomment-del" data-id="${esc(p.id)}" data-v="${esc(c.id)}" aria-label="${esc(IT("pcomDel", "Delete comment"))}">${ic("trash")}</button>`}</div><div class="ox-pc-b">${typeof mdInline === "function" ? String(c.text).split("\n").map(l => mdInline(l)).join("<br>") : esc(c.text).replace(/\n/g, "<br>")}</div></div>`).join("") : `<p class="muted ox-small">${esc(IT("pcomEmpty", "No comments yet. Notes for the whole project go here: decisions, links, status updates."))}</p>`}
        ${ro ? "" : `<form class="stack" data-form="ox-pcomment" data-id="${esc(p.id)}"><textarea id="ox-pcom-text" class="ctl" name="text" rows="2" placeholder="${esc(IT("pcomPh", "Write a comment"))}" aria-label="${esc(IT("pcomPh", "Write a comment"))}"></textarea><div class="row-btns"><button class="btn sm primary">${esc(IT("pcomAdd", "Add comment"))}</button></div></form>`}</div>`;
    }
    if (h) { const anchor = vb.querySelector(".pj-banner") || null; const box = document.createElement("div"); box.className = "ox-pextra"; box.innerHTML = h; if (anchor) anchor.after(box); else vb.prepend(box); }
  });

  addStyle(`
  .ox-pextra{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
  .ox-bmbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:6px 10px;background:var(--surface-2);border:1px solid var(--line);border-radius:8px;overflow-x:auto}
  .ox-bm{display:inline-flex;align-items:center;gap:2px;background:var(--surface);border:1px solid var(--line);border-radius:999px;padding:2px 8px;max-width:100%}.ox-bm a{color:var(--accent);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}
  .ox-pcom h3{margin:0 0 6px;font-size:14px}.ox-pc{border-top:1px solid var(--line);padding:6px 0}.ox-pc-h{display:flex;align-items:center}.ox-pc-h .sp{flex:1}.ox-pc-b{overflow-wrap:anywhere}
  `);
})();
