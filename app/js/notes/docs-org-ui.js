/* Organisation of documents, the pages (prefix dxo, strings dx.org.*): All docs (search, filters, grouping, sort, list or
 * grid, bulk actions on the selection, saved views), a tag's page (colour, rename, its docs), a folder's or collection's page
 * (members, sub-folders, a collection's rules and database views), the Add docs picker and the page More menu's "Add to
 * collection…" / "Move to folder…" dialogs. The records, tags on docs, the Tags row under a page title, the routes and the
 * sidebar group stay at start-up in js/notes/docs-org.js (DocsOrg / DXO), which loads this file as the Lazy group "docsorg"
 * on first use (its BODY and ACT stubs).
 * Registers: BODY dxo-docs, dxo-tag, dxo-obj; ACT dxo-* (all but dxo-tag-add / dxo-tag-del), form:dxo-*; a document input
 * listener for the picker. Lazy (not at start-up). Tests: test/docs-org.smoke.js (DXO-xx), test/objects.smoke.js,
 * test/r2-affine.smoke.js, test/html-tag.smoke.js (HT-24: the same markup as the hand-escaped version before it). Markup is
 * built with the html tag (js/core/html-tag.js). */
"use strict";
(() => {
  if (!globalThis.document) return;
  const W = DocsOrg;
  /** "Not linked" (an orphan page, the XWiki comparison row 25): a test for a page with no parent page that no page or task
   *  links to and that is in no folder or collection, so nothing leads to it but search and All docs. Test: WKT-07. */
  W.orphanTest = () => {
    const seen = new Set(); const re = /\[\[page:([^|\]#]+)/g;
    AFP.pages().forEach(p => { for (const m of String(p.body || "").matchAll(re)) if (m[1] !== p.id) seen.add(m[1]); });
    Store.records("tasks").forEach(t => { if (!t.deletedAt) for (const m of String(t.notes || "").matchAll(re)) seen.add(m[1]); });
    collections().concat(folders()).forEach(r => memberIds(r).forEach(id => seen.add(id)));
    return p => !(p.parentId && AFP.get(p.parentId) && !AFP.get(p.parentId).deletedAt) && !seen.has(p.id);
  };
  const { IT, $1 } = DX;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic); // an icon, kept as markup in an html template
  const { collections, folders, create, rename, remove, add, drop, members, allDocs, collsOf, folderOf, moveToFolder, get: getO, tagsOf, setTags, allTags, U, setU, UKEY, savedViews, tagChip, ruled, write, hasTag, dayStart, rid, memberIds } = W;
  /** The group heading of a doc for the chosen grouping (parent page, tag, favourite, collection or edited day). */
  function groupOf(p, g) {
    if (g === "parent") { const q = p.parentId && DX.page(p.parentId); return q ? DX.titleOf(q) : IT("org.topLevel", "Top level"); }
    if (g === "tag") return tagsOf(p).length ? tagsOf(p) : [IT("org.noTag", "No tags")];
    if (g === "fav") return p.favorite ? IT("org.favs", "Favourites") : IT("org.others", "Others");
    if (g === "coll") { const c = collsOf(p.id); return c.length ? c.map(x => x.title).join(", ") : IT("org.noColl", "In no collection"); }
    if (g === "edited") { const t = p.updatedAt || 0, d = dayStart(); return t >= d ? IT("org.today", "Today") : t >= d - 864e5 ? IT("org.yesterday", "Yesterday") : t >= d - 6 * 864e5 ? IT("org.week", "Earlier this week") : t >= d - 29 * 864e5 ? IT("org.month", "Earlier this month") : IT("org.older", "Older"); }
    return "";
  }
  const sel = () => (S.ui.dxoSel = S.ui.dxoSel || new Set());
  /** One doc in All docs as a list row or grid card: select box, icon, title, excerpt, tags, collections and dates. */
  function rowHTML(p, grid) {
    const on = sel().has(p.id); const cs = collsOf(p.id);
    const ex = String(p.body || "").replace(/\[\[(?<!\[\[[^\]]*?\[\[)[^\]]*\]\]|[#>*_`~]|!\[(?<!!\[[^\]]*?!\[)[^\]]*\]\([^)]*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
    const box = html`<input type="checkbox" class="dxo-cb" data-act="dxo-pick" data-v="${p.id}" ${on ? "checked" : ""} aria-label="${IT("org.select", "Select {title}", { title: DX.titleOf(p) })}">`;
    if (grid) return html`<div class="dxo-card ${on ? "on" : ""}">${box}<button type="button" class="dxo-open" data-act="nav" data-route="page-${p.id}"><b>${p.icon && !String(p.icon).startsWith("img:") ? html`${p.icon} ` : ""}${DX.titleOf(p)}</b><span class="muted">${ex}</span></button><span class="muted afp-small">${DX.ago(p.updatedAt)}</span></div>`;
    return html`<div class="dxo-row ${on ? "on" : ""}">${box}<button type="button" class="dxo-open" data-act="nav" data-route="page-${p.id}">${p.favorite ? icH("star", "i mini") : ""}<span class="dxo-t">${DX.titleOf(p)}</span></button><span class="dxo-chips">${tagsOf(p).slice(0, 3).map(rawOf(tagChip))}${cs.slice(0, 2).map(c => html`<span class="chip">${c.title}</span>`)}</span><span class="muted afp-small dxo-when" title="${IT("org.created", "Created {when}", { when: DX.fmtWhenTs(p.createdAt) })}">${DX.ago(p.updatedAt)}</span></div>`;
  }
  const opt = (v, cur, label) => html`<option value="${v}" ${String(cur) === String(v) ? "selected" : ""}>${label}</option>`;
  /** The tag cloud of All docs (docs/benchmarks/GAPS-XWIKI.md row 18): every tag of this workspace's docs by name, with
   *  the number of docs that carry it and a size step from 1 to 5 (by the logarithm of that number, so one very common
   *  tag does not flatten the rest; 3 when every tag is as common as the others). Shown when "Tag cloud" is switched on
   *  in the filter bar (kept with the other choices of All docs); a tag opens its page. Tests: WKT-15. */
  function tagCloud() {
    const n = new Map(); AFP.pages().forEach(p => new Set(tagsOf(p).map(t => t.toLowerCase())).forEach(k => n.set(k, (n.get(k) || 0) + 1)));
    const c = [...n.values()], lo = Math.log(Math.min(...c)), hi = Math.log(Math.max(...c));
    return allTags().map(t => { const k = n.get(t.toLowerCase()) || 1; return { tag: t, n: k, size: hi > lo ? 1 + Math.round(4 * (Math.log(k) - lo) / (hi - lo)) : 3 }; });
  }
  W.tagCloud = tagCloud;
  addStyle(`.dxo-cloud{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin-bottom:10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px}
  .dxo-cl{border:0;background:none;padding:0;cursor:pointer;font:inherit;color:var(--tc,var(--muted));line-height:1.25}.dxo-cl:hover,.dxo-cl:focus-visible{text-decoration:underline}
  .dxo-cl1{font-size:.8em}.dxo-cl2{font-size:1em}.dxo-cl3{font-size:1.25em}.dxo-cl4{font-size:1.6em}.dxo-cl5{font-size:2em;font-weight:600}.dxo-cln{font-size:11px;color:var(--muted);margin-inline-start:3px;font-weight:400}`);
  /** The All docs page: search and filter bar, view and sort, the bulk bar of the selection, saved views, and the docs grouped as asked. */
  function docsHTML() {
    const u = U(); const rows = allDocs(u); const ids = new Set(rows.map(p => p.id)); [...sel()].forEach(id => { if (!ids.has(id)) sel().delete(id); });
    const grid = u.view === "grid";
    const views = savedViews();
    let h = "" + html`<div class="dxo-views" role="group" aria-label="${IT("org.views", "Saved views")}">${views.map(v => html`<span class="chip dxo-vchip ${S.ui.dxoView === v.id ? "on" : ""}"><button type="button" data-act="dxo-view-apply" data-v="${v.id}">${icH("filter", "i mini")}${v.name}</button><button type="button" class="icon-btn sm" data-act="dxo-view-del" data-v="${v.id}" aria-label="${IT("org.viewDel", "Delete view {name}", { name: v.name })}">${icH("x")}</button></span>`)}<button type="button" class="btn sm" data-act="dxo-save-view">${icH("plus")}${IT("org.saveView", "Save as view")}</button></div>`;
    h += "" + html`<div class="dxo-bar" role="search"><input class="ctl dxo-q" type="search" value="${u.q}" placeholder="${IT("org.search", "Filter docs")}" aria-label="${IT("org.search", "Filter docs")}" data-act-change="dxo-set" data-k="q">`
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="when" aria-label="${IT("org.when", "Date")}">${opt("", u.when, IT("org.anyTime", "Any time"))}${opt("today", u.when, IT("org.edToday", "Edited today"))}${opt("7", u.when, IT("org.ed7", "Edited in the last 7 days"))}${opt("30", u.when, IT("org.ed30", "Edited in the last 30 days"))}${opt("c7", u.when, IT("org.cr7", "Created in the last 7 days"))}${opt("c30", u.when, IT("org.cr30", "Created in the last 30 days"))}</select>`
      + html`<label class="switch dxo-fav"><input type="checkbox" data-act-change="dxo-set" data-k="fav" ${u.fav ? "checked" : ""}><span>${IT("org.favOnly", "Favourites")}</span></label>`
      + html`<label class="switch dxo-orphan" title="${IT("org.orphanH", "Pages with no parent that no page, task, folder or collection points to")}"><input type="checkbox" data-act-change="dxo-set" data-k="orphan" ${u.orphan ? "checked" : ""}><span>${IT("org.orphan", "Not linked")}</span></label>`
      + (allTags().length ? html`<label class="switch dxo-cloudsw"><input type="checkbox" data-act-change="dxo-set" data-k="cloud" ${u.cloud ? "checked" : ""}><span>${IT("org.cloud", "Tag cloud")}</span></label>` : "")
      + (u.pstatus || AFP.pages().some(p => p.pstatus) ? html`<select class="ctl sm dxo-pst" data-act-change="dxo-set" data-k="pstatus" aria-label="${LX("afp.pstTitle", "Page status")}">${opt("", u.pstatus, IT("org.anyStatus", "Any status"))}${opt("draft", u.pstatus, LX("afp.pstDraft", "Draft"))}${opt("progress", u.pstatus, LX("afp.pstProgress", "In progress"))}${opt("ready", u.pstatus, LX("afp.pstReady", "Ready"))}</select>` : "")
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="tag" aria-label="${LX("zk.tag", "Tag")}">${opt("", u.tag, IT("org.anyTag", "Any tag"))}${allTags().map(t => opt(t, u.tag, "#" + t))}</select>`
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="coll" aria-label="${IT("org.coll", "Collection")}">${opt("", u.coll, IT("org.anyColl", "Any collection"))}${collections().map(c => opt(c.id, u.coll, c.title))}</select>`
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="folder" aria-label="${IT("org.folder", "Folder")}">${opt("", u.folder, IT("org.anyFolder", "Any folder"))}${folders().map(c => opt(c.id, u.folder, c.title))}</select>`
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="group" aria-label="${IT("org.group", "Group by")}">${opt("", u.group, IT("org.noGroup", "No grouping"))}${opt("parent", u.group, IT("org.gParent", "Group by parent page"))}${opt("edited", u.group, IT("org.gEdited", "Group by last edited"))}${opt("fav", u.group, IT("org.gFav", "Group by favourite"))}${opt("coll", u.group, IT("org.gColl", "Group by collection"))}${opt("tag", u.group, IT("org.gTag", "Group by tag"))}</select>`
      + html`<select class="ctl sm" data-act-change="dxo-set" data-k="sort" aria-label="${IT("org.sort", "Sort")}">${opt("updated", u.sort, IT("org.sUpd", "Last edited"))}${opt("created", u.sort, IT("org.sCre", "Created"))}${opt("title", u.sort, IT("org.sTitle", "Title"))}</select>`
      + html`<div class="seg" role="group" aria-label="${IT("org.display", "Display")}"><button type="button" class="${grid ? "" : "on"}" data-act="dxo-view" data-v="list" aria-pressed="${!grid}">${IT("org.list", "List")}</button><button type="button" class="${grid ? "on" : ""}" data-act="dxo-view" data-v="grid" aria-pressed="${grid}">${IT("org.grid", "Grid")}</button></div></div>`;
    if (u.cloud) h += html`<nav class="dxo-cloud" aria-label="${IT("org.cloud", "Tag cloud")}">${tagCloud().map(c => html`<button type="button" class="dxo-cl dxo-cl${c.size}" data-act="nav" data-route="doctag-${encodeURIComponent(c.tag)}" style="--tc:${safeColor(tagColor(c.tag), "var(--muted)")}" title="#${c.tag} (${c.n})">#${c.tag}<span class="dxo-cln">${c.n}</span></button>`)}</nav>`;
    const n = sel().size;
    h += "" + html`<div class="dxo-bulk ${n ? "" : "idle"}" role="toolbar" aria-label="${IT("org.bulk", "Selected docs")}"><label class="switch"><input type="checkbox" data-act="dxo-all" ${n && n === rows.length ? "checked" : ""}><span>${n ? IT("org.nSel", "{count, plural, one {# selected} other {# selected}}", { count: n }) : IT("org.selAll", "Select all")}</span></label>`
      + (n ? html`<button type="button" class="btn sm" data-act="dxo-bulk" data-v="fav">${icH("star")}${IT("org.bFav", "Favourite")}</button><button type="button" class="btn sm" data-act="dxo-bulk" data-v="unfav">${IT("org.bUnfav", "Unfavourite")}</button><select class="ctl sm" data-act-change="dxo-bulk-coll" aria-label="${IT("org.toColl", "Add to collection")}"><option value="">${IT("org.toColl", "Add to collection")}…</option>${collections().map(c => html`<option value="${c.id}">${c.title}</option>`)}<option value="__new">${IT("org.newColl", "New collection")}</option></select><select class="ctl sm" data-act-change="dxo-bulk-folder" aria-label="${IT("org.toFolder", "Move to folder")}"><option value="">${IT("org.toFolder", "Move to folder")}…</option>${folders().map(c => html`<option value="${c.id}">${c.title}</option>`)}<option value="__none">${IT("org.noFolder", "No folder")}</option></select><button type="button" class="btn sm" data-act="dxo-bulk" data-v="export">${icH("copy")}${IT("org.bExport", "Export")}</button><button type="button" class="btn sm ${S.ui.dxoConfirm ? "danger" : ""}" data-act="dxo-bulk" data-v="trash">${icH("trash")}${S.ui.dxoConfirm ? IT("org.confirmTrash", "Confirm: move {count} to the Trash", { count: n }) : IT("org.bTrash", "Move to Trash")}</button>` : "") + html`</div>`;
    if (!rows.length) { try { return h + emptyHTML("note", IT("org.noDocs", "No docs match"), IT("org.noDocsSub", "Change the filters or create a page.")); } catch (e) { return h + html`<p class="muted">${IT("org.noDocs", "No docs match")}</p>`; } }
    const groups = new Map(); rows.forEach(p => { [].concat(groupOf(p, u.group)).forEach(g => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }); });
    h += html`${[...groups.entries()].map(([g, list]) => html`${g ? html`<div class="group-h dxo-gh">${g} <span class="muted">${list.length}</span></div>` : ""}<div class="${grid ? "dxo-grid" : "dxo-list"}">${list.map(p => rowHTML(p, grid))}</div>`)}`;
    return h;
  }
  BODY["dxo-docs"] = () => docsHTML();
  BODY["dxo-tag"] = m => {
    const ps = AFP.pages().filter(p => hasTag(p, m.tag)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return "" + html`<div class="hstack dxo-tagbar"><label class="dxo-tagc">${LX("ix.lit.colour", "Colour")} <input type="color" data-act-change="dxo-tag-color" data-v="${m.tag}" value="${/^#[0-9a-f]{6}$/i.test(tagColor(m.tag)) ? tagColor(m.tag) : "#7a7a7a"}"></label><form class="hstack" data-form="dxo-tag-ren" data-v="${m.tag}"><input class="ctl sm" name="n" value="${m.tag}" maxlength="60" aria-label="${IT("org.tagRename", "Rename tag")}"><button class="btn sm">${IT("org.rename", "Rename")}</button></form></div>`
      + (ps.length ? html`<div class="dxo-list">${ps.map(p => rowHTML(p, false))}</div>` : html`<p class="muted">${IT("org.tagEmpty", "No doc has this tag.")}</p>`);
  };
  ACT["dxo-tag-color"] = el => { setSetting("tagColors", Object.assign({}, S.settings.tagColors, { [el.dataset.v]: el.value })); };
  ACT["form:dxo-tag-ren"] = f => { const from = f.dataset.v, to = f.n.value.replace(/^#/, "").trim(); if (!to || to === from) return; AFP.pages().filter(p => hasTag(p, from)).forEach(p => setTags(p.id, tagsOf(p).map(t => (t.toLowerCase() === from.toLowerCase() ? to : t)))); folders().forEach(fd => { if ((fd.members || []).includes("tag:" + from)) { fd.members = fd.members.map(x => (x === "tag:" + from ? "tag:" + to : x)); write(fd); } }); go("doctag-" + encodeURIComponent(to)); };
  ACT["dxo-addtag"] = el => { const v = el.value; el.value = ""; if (v) { add(el.dataset.v, "tag:" + v); renderBody(); } };
  ACT["dxo-save-view"] = () => openModal(String(html`<form class="stack" data-form="dxo-save-view"><h2>${IT("org.saveView", "Save as view")}</h2><input class="ctl" name="n" id="dxo-vname" required maxlength="80" placeholder="${IT("org.viewName", "View name")}" aria-label="${IT("org.viewName", "View name")}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${LX("common.cancel", "Cancel")}</button><button class="btn primary">${LX("drawer.save", "Save")}</button></div></form>`));
  ACT["form:dxo-save-view"] = f => { const n = f.n.value.trim(); if (!n) return; const u = U(); const v = { id: rid(), name: n.slice(0, 80), u: { q: u.q, when: u.when, fav: u.fav, orphan: u.orphan, pstatus: u.pstatus, coll: u.coll, folder: u.folder, tag: u.tag, group: u.group, sort: u.sort, view: u.view } }; setSetting("docViews", savedViews().concat([v])); S.ui.dxoView = v.id; closeModal(); renderBody(); try { renderSide(); } catch (e) { /* none */ } };
  ACT["dxo-view-apply"] = (el, e, c) => { const v = savedViews().find(x => x.id === c.v); if (!v) return; DX.sl(UKEY, Object.assign(U(), v.u)); S.ui.dxoView = v.id; if (S.route !== "docs") go("docs"); else renderBody(); };
  ACT["dxo-view-del"] = (el, e, c) => { setSetting("docViews", savedViews().filter(x => x.id !== c.v)); renderBody(); try { renderSide(); } catch (e) { /* none */ } };
  /* collection rules */
  const rulesHTML = r => { const u = r.rules || {}; return html`<details class="dxo-rules" ${ruled(r) ? "open" : ""}><summary>${IT("org.rules", "Rules")}</summary><p class="muted afp-small">${IT("org.rulesSub", "Docs matching every rule join the collection on their own; docs you add by hand stay, and one you remove stays out.")}</p><div class="hstack dxo-rulebar"><select class="ctl sm" data-act-change="dxo-rule" data-v="${r.id}" data-k="tag" aria-label="${LX("zk.tag", "Tag")}">${opt("", u.tag || "", IT("org.anyTag", "Any tag"))}${allTags().map(t => opt(t, u.tag || "", "#" + t))}</select><select class="ctl sm" data-act-change="dxo-rule" data-v="${r.id}" data-k="when" aria-label="${IT("org.when", "Date")}">${opt("", u.when || "", IT("org.anyTime", "Any time"))}${opt("7", u.when || "", IT("org.ed7", "Edited in the last 7 days"))}${opt("30", u.when || "", IT("org.ed30", "Edited in the last 30 days"))}${opt("c7", u.when || "", IT("org.cr7", "Created in the last 7 days"))}${opt("c30", u.when || "", IT("org.cr30", "Created in the last 30 days"))}</select><label class="switch"><input type="checkbox" data-act-change="dxo-rule" data-v="${r.id}" data-k="fav" ${u.fav ? "checked" : ""}><span>${IT("org.favOnly", "Favourites")}</span></label></div></details>`; };
  ACT["dxo-rule"] = el => { const r = getO(el.dataset.v); if (!r) return; r.rules = Object.assign({}, r.rules, { [el.dataset.k]: el.type === "checkbox" ? el.checked : el.value }); write(r); renderBody(); };
  BODY["dxo-obj"] = m => {
    const r = getO(m.oid); if (!r) return ""; const ms = members(r.id); const grid = (S.ui.dxoObjView || "list") === "grid";
    const viewsOn = r.otype === "collection" && S.ui.dxoObjView === "views"; // database views of a collection (js/objects/objects-ui.js: grid, list, gallery, kanban, calendar, timeline)
    const subs = r.otype === "folder" ? folders().filter(f => f.parentId === r.id) : [];
    const item = x => html`<div class="${grid ? "dxo-card" : "dxo-row"}"><button type="button" class="dxo-open" data-act="nav" data-route="${x.route}">${raw(x.icon)}<span class="dxo-t">${x.label}</span></button><span class="muted afp-small">${IT("org.k_" + x.kind, x.kind)}</span><button type="button" class="icon-btn sm" data-act="dxo-dropm" data-v="${r.id}" data-m="${x.id}" aria-label="${IT("org.removeFrom", "Remove from {name}", { name: r.title })}" title="${IT("org.removeFrom", "Remove from {name}", { name: r.title })}">${icH("x")}</button></div>`;
    return "" + html`<p class="muted">${r.otype === "folder" ? IT("org.folderSub", "A folder holds docs, collections and sub-folders. Removing something from it never deletes it.") : IT("org.collSub", "A collection is a hand-made list of docs (and other items). A doc can be in many collections; removing it from one never deletes it.")}</p>`
      + html`<div class="seg" role="group"><button type="button" class="${grid ? "" : "on"}" data-act="dxo-objview" data-v="list">${IT("org.list", "List")}</button><button type="button" class="${grid ? "on" : ""}" data-act="dxo-objview" data-v="grid">${IT("org.grid", "Grid")}</button>${r.otype === "collection" ? html`<button type="button" class="${viewsOn ? "on" : ""}" data-act="dxo-objview" data-v="views">${LX("i7.viewsTab", "Views")}</button>` : ""}</div>`
      + (viewsOn ? html`<div data-om-coll="${r.id}"><p class="muted" role="status">${LX("dx.hist.loading", "Loading…")}</p></div>` : "")
      + (r.otype === "collection" ? rulesHTML(r) : html`<label class="dxo-addtagl">${IT("org.folderTag", "Add a tag to this folder")} <select class="ctl sm" data-act-change="dxo-addtag" data-v="${r.id}"><option value=""></option>${allTags().filter(t => !(r.members || []).includes("tag:" + t)).map(t => html`<option value="${t}">#${t}</option>`)}</select></label>`)
      + (subs.length ? html`<div class="group-h">${IT("org.subFolders", "Sub-folders")}</div><div class="dxo-list">${subs.map(f => html`<div class="dxo-row"><button type="button" class="dxo-open" data-act="nav" data-route="folder-${f.id}">${icH("folder")}<span class="dxo-t">${f.title}</span></button></div>`)}</div>` : "")
      + (viewsOn ? "" : ms.length ? html`<div class="${grid ? "dxo-grid" : "dxo-list"}">${ms.map(item)}</div>` : html`<p class="muted">${IT("org.empty", "Nothing here yet. Use Add docs, or a page's More menu.")}</p>`);
  };

  /* ---------- actions ---------- */
  ACT["dxo-set"] = el => { const k = el.dataset.k; setU({ [k]: el.type === "checkbox" ? el.checked : el.value }); renderBody(); };
  ACT["dxo-view"] = (el, e, c) => { setU({ view: c.v }); renderBody(); };
  ACT["dxo-objview"] = (el, e, c) => { S.ui.dxoObjView = c.v; renderBody(); };
  ACT["dxo-pick"] = (el, e, c) => { if (e) e.stopPropagation(); const s = sel(); if (el.checked) s.add(c.v); else s.delete(c.v); S.ui.dxoConfirm = false; renderBody(); };
  ACT["dxo-all"] = el => { const s = sel(); if (el.checked) allDocs().forEach(p => s.add(p.id)); else s.clear(); renderBody(); };
  ACT["dxo-bulk"] = (el, e, c) => {
    const ids = [...sel()].filter(id => DX.page(id)); if (!ids.length) return;
    if (c.v === "fav" || c.v === "unfav") { ids.forEach(id => AFP.update(id, { favorite: c.v === "fav" })); toast(IT("org.done", "{count, plural, one {Updated # doc} other {Updated # docs}}", { count: ids.length })); }
    else if (c.v === "export") { const files = ids.map(id => { const p = DX.page(id); return { name: DX.safeName(DX.titleOf(p)) + "-" + id.slice(-4) + ".md", data: new TextEncoder().encode(AFP.pageMd(p)) }; }); DX.deliver(IT("org.zipName", "Docs") + ".zip", Zip.write(files), "application/zip"); }
    else if (c.v === "trash") { if (!S.ui.dxoConfirm) { S.ui.dxoConfirm = true; renderBody(); return; } S.ui.dxoConfirm = false; ids.forEach(id => AFP.trash(id)); sel().clear(); toast(IT("org.trashed", "{count, plural, one {Moved # doc to the Trash} other {Moved # docs to the Trash}}", { count: ids.length })); }
    renderBody();
  };
  ACT["dxo-bulk-coll"] = el => { const v = el.value; el.value = ""; if (!v) return; const ids = [...sel()]; const c = v === "__new" ? create("collection", "") : getO(v); if (!c) return; ids.forEach(id => add(c.id, id)); toast(IT("org.addedTo", "Added {count} to {name}", { count: ids.length, name: c.title })); renderBody(); };
  ACT["dxo-bulk-folder"] = el => { const v = el.value; el.value = ""; if (!v) return; const ids = [...sel()]; ids.forEach(id => moveToFolder(id, v === "__none" ? null : v)); toast(v === "__none" ? IT("org.unfoldered", "Took them out of their folders") : IT("org.movedTo", "Moved {count} to {name}", { count: ids.length, name: (getO(v) || {}).title || "" })); renderBody(); };
  ACT["dxo-new"] = (el, e, c) => { if (e) e.stopPropagation(); const r = create(c.v, "", el && el.dataset.p); go((r.otype === "folder" ? "folder-" : "coll-") + r.id); setTimeout(() => ACT["dxo-rename"](null, null, { v: r.id }), 50); };
  ACT["dxo-rename"] = (el, e, c) => { const r = getO(c.v); if (!r) return; openModal(String(html`<form class="stack" data-form="dxo-rename"><h2>${IT("org.rename", "Rename")}</h2><input type="hidden" name="id" value="${r.id}"><input class="ctl" name="title" id="dxo-title" value="${r.title}" maxlength="200" aria-label="${IT("org.name", "Name")}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${IT("org.cancel", "Cancel")}</button><button class="btn primary">${IT("org.save", "Save")}</button></div></form>`)); setTimeout(() => { const i = $1("#dxo-title"); if (i) { i.focus(); i.select(); } }, 20); };
  ACT["form:dxo-rename"] = f => { rename(f.id.value, f.title.value); closeModal(); invalidateHeader(); render(); };
  ACT["dxo-del"] = (el, e, c) => { if (S.ui.dxoDel !== c.v) { S.ui.dxoDel = c.v; invalidateHeader(); render(); setTimeout(() => { S.ui.dxoDel = null; }, 4000); return; } S.ui.dxoDel = null; const r = getO(c.v); remove(c.v); toast(IT("org.deleted", "Deleted {name}. Its docs are kept.", { name: (r && r.title) || "" })); go("docs"); };
  ACT["dxo-dropm"] = el => { drop(el.dataset.v, el.dataset.m); renderBody(); };
  /* picker: docs and tasks */
  function pickerHTML(id, q) {
    const r = getO(id); const have = new Set((r && r.members) || []); q = String(q || "").toLowerCase();
    const ps = AFP.pages().filter(p => !have.has(p.id) && (!q || DX.titleOf(p).toLowerCase().includes(q))).slice(0, 30);
    const ts = q ? all().filter(t => !have.has(t.id) && String(t.title || "").toLowerCase().includes(q)).slice(0, 15) : [];
    const fs = r && r.otype === "folder" ? collections().filter(c => !have.has(c.id) && (!q || c.title.toLowerCase().includes(q))) : [];
    const out = [...ps.map(p => html`<button type="button" class="choice" data-act="dxo-addm-do" data-v="${id}" data-m="${p.id}">${icH("afpage")}<b>${DX.titleOf(p)}</b></button>`), ...fs.map(c => html`<button type="button" class="choice" data-act="dxo-addm-do" data-v="${id}" data-m="${c.id}">${icH("list")}<b>${c.title}</b></button>`), ...ts.map(t => html`<button type="button" class="choice" data-act="dxo-addm-do" data-v="${id}" data-m="${t.id}">${icH("done")}<b>${t.title}</b></button>`)];
    return out.length ? html`${out}` : html`<p class="muted">${IT("org.noMatch", "Nothing to add")}</p>`;
  }
  ACT["dxo-addm"] = (el, e, c) => { openModal(String(html`<h2>${IT("org.addDocs", "Add docs")}</h2><input class="ctl" id="dxo-pq" type="search" placeholder="${IT("org.findPh", "Find a page or task")}" aria-label="${IT("org.findPh", "Find a page or task")}" data-v="${c.v}"><div class="stack afp-menu dxo-picks" id="dxo-picks">${pickerHTML(c.v, "")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${IT("close", "Close")}</button></div>`)); setTimeout(() => { const i = $1("#dxo-pq"); if (i) i.focus(); }, 20); };
  document.addEventListener("input", e => { if (e.target && e.target.id === "dxo-pq") { const box = $1("#dxo-picks"); if (box) box.innerHTML = String(pickerHTML(e.target.dataset.v, e.target.value)); } });
  ACT["dxo-addm-do"] = el => { add(el.dataset.v, el.dataset.m); el.remove(); toast(IT("org.added", "Added")); renderBody(); };
  ACT["dxo-pg-coll"] = (el, e, c) => {
    const pid = c.v; closeModal();
    openModal(String(html`<h2>${IT("org.toCollMenu", "Add to collection…")}</h2><div class="stack">${collections().map(k => html`<label class="switch"><input type="checkbox" data-act-change="dxo-pg-coll-tg" data-v="${k.id}" data-p="${pid}" ${(k.members || []).includes(pid) ? "checked" : ""}><span>${k.title}</span></label>`)}${collections().length ? "" : html`<p class="muted">${IT("org.noColls", "No collections yet.")}</p>`}</div><form class="hstack" data-form="dxo-pg-newcoll"><input type="hidden" name="p" value="${pid}"><input class="ctl" name="t" placeholder="${IT("org.newColl", "New collection")}" aria-label="${IT("org.newColl", "New collection")}"><button class="btn sm">${IT("org.create", "Create")}</button></form><div class="row-btns"><button class="btn" data-act="close-modal">${IT("close", "Close")}</button></div>`));
  };
  ACT["dxo-pg-coll-tg"] = el => { if (el.checked) add(el.dataset.v, el.dataset.p); else drop(el.dataset.v, el.dataset.p); };
  ACT["form:dxo-pg-newcoll"] = f => { const t = f.t.value.trim(); if (!t) return; const k = create("collection", t); add(k.id, f.p.value); closeModal(); toast(IT("org.addedTo", "Added {count} to {name}", { count: 1, name: k.title })); };
  ACT["dxo-pg-folder"] = (el, e, c) => { const pid = c.v; closeModal(); const cur = folderOf(pid); openModal(String(html`<h2>${IT("org.toFolderMenu", "Move to folder…")}</h2><div class="stack afp-menu"><button type="button" class="choice" data-act="dxo-pg-folder-do" data-v="" data-p="${pid}">${icH("x")}<b>${IT("org.noFolder", "No folder")}</b></button>${folders().map(f => html`<button type="button" class="choice ${cur && cur.id === f.id ? "on" : ""}" data-act="dxo-pg-folder-do" data-v="${f.id}" data-p="${pid}">${icH("folder")}<b>${f.title}</b></button>`)}</div><div class="row-btns"><button type="button" class="btn" data-act="dxo-new" data-v="folder">${IT("org.newFolder", "New folder")}</button><button class="btn" data-act="close-modal">${IT("close", "Close")}</button></div>`)); };
  ACT["dxo-pg-folder-do"] = el => { moveToFolder(el.dataset.p, el.dataset.v || null); closeModal(); toast(el.dataset.v ? IT("org.movedTo", "Moved {count} to {name}", { count: 1, name: (getO(el.dataset.v) || {}).title || "" }) : IT("org.unfoldered", "Took them out of their folders")); };
})();
