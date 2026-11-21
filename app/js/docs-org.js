/* Organisation of documents (prefix dxo; FULL-AFFINE 89, 91, 98, 109; FULL-ANYTYPE 24). Clean-room from the auditors' specs.
 *
 * Collections and folders are their own records, kept in the pages collection with an object type, so they sync, merge,
 * back up and follow workspaces like pages without a new store (js/appflowy-pages.js leaves otype records out of every
 * page list, search and tree):
 *   {id, otype: "collection" | "folder", title, icon, members: [object ids], parentId (folders: the parent folder | null),
 *    workspaceId?, createdAt, updatedAt, deletedAt: null}
 * `members` is a "set" array merged per item (lib/crdt-fields.js): docs added or removed on two devices at once all count.
 * A member is any object id — today pages, tasks and projects — so a later object-model wave can put any object type in a
 * collection (DXO.resolve(id) → {kind, rec, route, label}). Removing a member never deletes the object; deleting a
 * collection or folder removes only that record (a tombstone), never its members.
 * UI:
 *  - "All docs" (route docs, in the sidebar's extras list): every page of the workspace with a filter bar (text,
 *    created / edited within, favourites, collection, folder), group by (none, parent page, last edited, favourite,
 *    collection), sort, list or grid, and checkboxes for bulk actions (favourite, unfavourite, add to a collection, move to a
 *    folder, export as a ZIP of Markdown, move to the Trash with a second click). Filters and display are per device.
 *  - Collection pages (route coll-<id>) and folder pages (folder-<id>): rename, add docs or tasks by hand (picker), remove,
 *    list or grid; folders hold docs, collections and sub-folders.
 *  - Sidebar group "Folders and collections": folders as a tree with their collections and docs, then collections; + buttons.
 *  - Page More menu: "Add to collection…", "Move to folder…".
 * API: DXO = {collections(), folders(), create(otype, title, parentId?), rename(id, title), remove(id), add(id, memberId),
 *   drop(id, memberId), members(id) → [{kind, rec, id, route, label}], resolve(id), allDocs(opts) → rows, test}.
 * Tests: test/docs-org.smoke.js (DXO-xx). */
"use strict";
const DocsOrg = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1, $all } = DX;
  const W = { test: {} };
  const rid = () => { try { return "pg" + TrellisIds.newId(); } catch (e) { return "pg" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); } };
  const wsNow = () => { try { return OrgWs.active(); } catch (e) { return "default"; } };
  const inWs = r => { try { if (!OrgWs.multi()) return true; } catch (e) { return true; } return (r.workspaceId || "default") === wsNow(); };
  const objs = otype => Object.values(Store.all("pages")).filter(r => r && r.otype === otype && !r.deletedAt && inWs(r)).sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
  const collections = () => objs("collection");
  const folders = () => objs("folder");
  const getO = id => { const r = id ? Store.all("pages")[id] : null; return r && r.otype && !r.deletedAt ? r : null; };
  function write(r) { r.updatedAt = Date.now(); W9P.save(r); scheduleRender(); try { renderSide(); } catch (e) { /* no sidebar */ } return r; }
  function create(otype, title, parentId) {
    const ws = wsNow(); const r = { id: rid(), otype, title: String(title || "").trim().slice(0, 200) || (otype === "folder" ? IT("org.newFolder", "New folder") : IT("org.newColl", "New collection")), icon: "", members: [], parentId: otype === "folder" && getO(parentId) ? parentId : null, body: "", createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null };
    if (ws && ws !== "default") r.workspaceId = ws;
    return write(r);
  }
  const rename = (id, title) => { const r = getO(id); if (!r) return null; r.title = String(title || "").trim().slice(0, 200) || r.title; return write(r); };
  function remove(id) { const r = getO(id); if (!r) return false; folders().forEach(f => { if (f.parentId === id) { f.parentId = r.parentId || null; write(f); } if ((f.members || []).includes(id)) { f.members = f.members.filter(x => x !== id); write(f); } }); W9P.remove(id); scheduleRender(); try { renderSide(); } catch (e) { /* none */ } return true; }
  function add(id, mid) { const r = getO(id); if (!r || !mid || mid === id) return false; if ((r.excluded || []).includes(mid)) r.excluded = r.excluded.filter(x => x !== mid); if ((r.members || []).includes(mid)) { write(r); return false; } r.members = (r.members || []).concat([mid]); write(r); return true; }
  function drop(id, mid) {
    const r = getO(id); if (!r) return false; const n = (r.members || []).length; r.members = (r.members || []).filter(x => x !== mid);
    if (r.otype === "collection" && ruleHits(r).includes(mid)) { r.excluded = [...new Set((r.excluded || []).concat([mid]))]; write(r); return true; } // a rule match stays out by hand
    if (r.members.length === n) return false; write(r); return true;
  }
  /** Any object id → {kind, rec, route, label, icon} (pages, tasks, projects, collections, folders), or null when it is gone. */
  function resolve(id) {
    if (/^tag:/.test(String(id))) { const n = String(id).slice(4); return { kind: "tag", rec: null, id, route: "doctag-" + encodeURIComponent(n), label: "#" + n, icon: ic("tag") }; }
    const o = getO(id); if (o) return { kind: o.otype, rec: o, id, route: ({ folder: "folder-", set: "set-", type: "type-" }[o.otype] || "coll-") + id, label: o.title || "", icon: ic(o.otype === "folder" ? "folder" : "list") }; // set / type: js/objects.js
    const p = DX.page(id); if (p && !p.deletedAt && !p.otype) return { kind: "page", rec: p, id, route: "page-" + id, label: DX.titleOf(p), icon: ic("afpage") };
    const t = S.tasks[id]; if (t && !t.deletedAt) return { kind: "task", rec: t, id, route: "taskpage-" + id, label: t.title, icon: ic("done") };
    const pj = S.projects[id]; if (pj && !pj.deletedAt) return { kind: "project", rec: pj, id, route: "project-" + id, label: pj.name, icon: ic("folder") };
    return null;
  }
  /* Tags on docs (FULL-AFFINE 92, 98, 89): page.tags = [names], a set merged per item like task tags; colours are the
     workspace tag colours (settings.tagColors, shared with task tags). */
  const tagsOf = p => (p && Array.isArray(p.tags) ? p.tags.filter(Boolean) : []);
  const hasTag = (p, n) => tagsOf(p).some(t => t.toLowerCase() === String(n || "").toLowerCase());
  const allTags = () => { const m = new Map(); AFP.pages().forEach(p => tagsOf(p).forEach(t => { const k = t.toLowerCase(); if (!m.has(k)) m.set(k, t); })); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
  function setTags(pid, list) { const seen = new Set(); const out = list.map(t => String(t || "").replace(/^#/, "").replace(/[\]\[|\n]/g, "").trim().slice(0, 60)).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())); AFP.update(pid, { tags: out }); return out; }
  /* A collection holds rules (tag, favourite, edited within) and hand-picked docs: members = rule matches ∪ picked − excluded. */
  const ruled = r => !!(r && r.rules && (r.rules.tag || r.rules.fav || r.rules.when));
  function ruleHits(r) { if (!ruled(r)) return []; const u = r.rules; return allDocs({ q: "", tag: u.tag || "", fav: !!u.fav, when: u.when || "", coll: "", folder: "", sort: "updated" }).map(p => p.id); }
  const memberIds = r => { if (!r) return []; const ex = new Set(r.excluded || []); return [...new Set((r.members || []).concat(r.otype === "collection" ? ruleHits(r) : []))].filter(id => !ex.has(id)); };
  const members = id => { const r = getO(id); return r ? memberIds(r).map(resolve).filter(Boolean) : []; };
  const collsOf = pid => collections().filter(c => memberIds(c).includes(pid));
  const folderOf = pid => folders().find(f => (f.members || []).includes(pid)) || null;
  function moveToFolder(pid, fid) { folders().forEach(f => { if (f.id !== fid && (f.members || []).includes(pid)) drop(f.id, pid); }); if (fid) add(fid, pid); }

  /* ---------- all docs ---------- */
  const UKEY = "dxo-docs-v1";
  const U = () => Object.assign({ q: "", when: "", fav: false, coll: "", folder: "", tag: "", group: "", sort: "updated", view: "list" }, DX.dl(UKEY, {}) || {});
  const setU = patch => { DX.sl(UKEY, Object.assign(U(), patch)); };
  const dayStart = () => { const d = new Date(Date.now()); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function allDocs(o = U()) {
    const q = String(o.q || "").toLowerCase().trim(); const now = Date.now();
    const since = { today: dayStart(), "7": now - 7 * 864e5, "30": now - 30 * 864e5 }[String(o.when || "").replace(/^c/, "")] || 0;
    const byCreated = String(o.when || "").startsWith("c");
    let rows = AFP.pages().filter(p => !q || DX.titleOf(p).toLowerCase().includes(q) || String(p.body || "").toLowerCase().includes(q))
      .filter(p => !since || (byCreated ? p.createdAt : p.updatedAt) >= since).filter(p => !o.fav || p.favorite).filter(p => !o.tag || hasTag(p, o.tag))
      .filter(p => !o.coll || memberIds(getO(o.coll)).includes(p.id)).filter(p => !o.folder || ((getO(o.folder) || {}).members || []).includes(p.id));
    const cmp = { updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), title: (a, b) => DX.titleOf(a).localeCompare(DX.titleOf(b)) }[o.sort] || ((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return rows.sort(cmp);
  }
  function groupOf(p, g) {
    if (g === "parent") { const q = p.parentId && DX.page(p.parentId); return q ? DX.titleOf(q) : IT("org.topLevel", "Top level"); }
    if (g === "tag") return tagsOf(p).length ? tagsOf(p) : [IT("org.noTag", "No tags")];
    if (g === "fav") return p.favorite ? IT("org.favs", "Favourites") : IT("org.others", "Others");
    if (g === "coll") { const c = collsOf(p.id); return c.length ? c.map(x => x.title).join(", ") : IT("org.noColl", "In no collection"); }
    if (g === "edited") { const t = p.updatedAt || 0, d = dayStart(); return t >= d ? IT("org.today", "Today") : t >= d - 864e5 ? IT("org.yesterday", "Yesterday") : t >= d - 6 * 864e5 ? IT("org.week", "Earlier this week") : t >= d - 29 * 864e5 ? IT("org.month", "Earlier this month") : IT("org.older", "Older"); }
    return "";
  }
  const sel = () => (S.ui.dxoSel = S.ui.dxoSel || new Set());
  function rowHTML(p, grid) {
    const on = sel().has(p.id); const cs = collsOf(p.id);
    const ex = String(p.body || "").replace(/\[\[[^\]]*\]\]|[#>*_`~]|!\[[^\]]*\]\([^)]*\)/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
    const box = `<input type="checkbox" class="dxo-cb" data-act="dxo-pick" data-v="${esc(p.id)}" ${on ? "checked" : ""} aria-label="${esc(IT("org.select", "Select {title}", { title: DX.titleOf(p) }))}">`;
    if (grid) return `<div class="dxo-card ${on ? "on" : ""}">${box}<button type="button" class="dxo-open" data-act="nav" data-route="page-${esc(p.id)}"><b>${p.icon && !String(p.icon).startsWith("img:") ? esc(p.icon) + " " : ""}${esc(DX.titleOf(p))}</b><span class="muted">${esc(ex)}</span></button><span class="muted afp-small">${esc(DX.ago(p.updatedAt))}</span></div>`;
    return `<div class="dxo-row ${on ? "on" : ""}">${box}<button type="button" class="dxo-open" data-act="nav" data-route="page-${esc(p.id)}">${p.favorite ? ic("star", "i mini") : ""}<span class="dxo-t">${esc(DX.titleOf(p))}</span></button><span class="dxo-chips">${tagsOf(p).slice(0, 3).map(tagChip).join("")}${cs.slice(0, 2).map(c => `<span class="chip">${esc(c.title)}</span>`).join("")}</span><span class="muted afp-small dxo-when" title="${esc(IT("org.created", "Created {when}", { when: DX.fmtWhenTs(p.createdAt) }))}">${esc(DX.ago(p.updatedAt))}</span></div>`;
  }
  const tagChip = t => `<button type="button" class="chip dxo-tag" data-act="nav" data-route="doctag-${esc(encodeURIComponent(t))}" style="--tc:${esc(safeColor(tagColor(t), "var(--muted)"))}">#${esc(t)}</button>`;
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(label)}</option>`;
  function docsHTML() {
    const u = U(); const rows = allDocs(u); const ids = new Set(rows.map(p => p.id)); [...sel()].forEach(id => { if (!ids.has(id)) sel().delete(id); });
    const grid = u.view === "grid";
    const views = savedViews();
    let h = `<div class="dxo-views" role="group" aria-label="${esc(IT("org.views", "Saved views"))}">${views.map(v => `<span class="chip dxo-vchip ${S.ui.dxoView === v.id ? "on" : ""}"><button type="button" data-act="dxo-view-apply" data-v="${esc(v.id)}">${ic("filter", "i mini")}${esc(v.name)}</button><button type="button" class="icon-btn sm" data-act="dxo-view-del" data-v="${esc(v.id)}" aria-label="${esc(IT("org.viewDel", "Delete view {name}", { name: v.name }))}">${ic("x")}</button></span>`).join("")}<button type="button" class="btn sm" data-act="dxo-save-view">${ic("plus")}${esc(IT("org.saveView", "Save as view"))}</button></div>`;
    h += `<div class="dxo-bar" role="search"><input class="ctl dxo-q" type="search" value="${esc(u.q)}" placeholder="${esc(IT("org.search", "Filter docs"))}" aria-label="${esc(IT("org.search", "Filter docs"))}" data-act-change="dxo-set" data-k="q">`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="when" aria-label="${esc(IT("org.when", "Date"))}">${opt("", u.when, IT("org.anyTime", "Any time"))}${opt("today", u.when, IT("org.edToday", "Edited today"))}${opt("7", u.when, IT("org.ed7", "Edited in the last 7 days"))}${opt("30", u.when, IT("org.ed30", "Edited in the last 30 days"))}${opt("c7", u.when, IT("org.cr7", "Created in the last 7 days"))}${opt("c30", u.when, IT("org.cr30", "Created in the last 30 days"))}</select>`
      + `<label class="switch dxo-fav"><input type="checkbox" data-act-change="dxo-set" data-k="fav" ${u.fav ? "checked" : ""}><span>${esc(IT("org.favOnly", "Favourites"))}</span></label>`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="tag" aria-label="${esc(LX("zk.tag", "Tag"))}">${opt("", u.tag, IT("org.anyTag", "Any tag"))}${allTags().map(t => opt(t, u.tag, "#" + t)).join("")}</select>`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="coll" aria-label="${esc(IT("org.coll", "Collection"))}">${opt("", u.coll, IT("org.anyColl", "Any collection"))}${collections().map(c => opt(c.id, u.coll, c.title)).join("")}</select>`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="folder" aria-label="${esc(IT("org.folder", "Folder"))}">${opt("", u.folder, IT("org.anyFolder", "Any folder"))}${folders().map(c => opt(c.id, u.folder, c.title)).join("")}</select>`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="group" aria-label="${esc(IT("org.group", "Group by"))}">${opt("", u.group, IT("org.noGroup", "No grouping"))}${opt("parent", u.group, IT("org.gParent", "Group by parent page"))}${opt("edited", u.group, IT("org.gEdited", "Group by last edited"))}${opt("fav", u.group, IT("org.gFav", "Group by favourite"))}${opt("coll", u.group, IT("org.gColl", "Group by collection"))}${opt("tag", u.group, IT("org.gTag", "Group by tag"))}</select>`
      + `<select class="ctl sm" data-act-change="dxo-set" data-k="sort" aria-label="${esc(IT("org.sort", "Sort"))}">${opt("updated", u.sort, IT("org.sUpd", "Last edited"))}${opt("created", u.sort, IT("org.sCre", "Created"))}${opt("title", u.sort, IT("org.sTitle", "Title"))}</select>`
      + `<div class="seg" role="group" aria-label="${esc(IT("org.display", "Display"))}"><button type="button" class="${grid ? "" : "on"}" data-act="dxo-view" data-v="list" aria-pressed="${!grid}">${esc(IT("org.list", "List"))}</button><button type="button" class="${grid ? "on" : ""}" data-act="dxo-view" data-v="grid" aria-pressed="${grid}">${esc(IT("org.grid", "Grid"))}</button></div></div>`;
    const n = sel().size;
    h += `<div class="dxo-bulk ${n ? "" : "idle"}" role="toolbar" aria-label="${esc(IT("org.bulk", "Selected docs"))}"><label class="switch"><input type="checkbox" data-act="dxo-all" ${n && n === rows.length ? "checked" : ""}><span>${esc(n ? IT("org.nSel", "{count, plural, one {# selected} other {# selected}}", { count: n }) : IT("org.selAll", "Select all"))}</span></label>`
      + (n ? `<button type="button" class="btn sm" data-act="dxo-bulk" data-v="fav">${ic("star")}${esc(IT("org.bFav", "Favourite"))}</button><button type="button" class="btn sm" data-act="dxo-bulk" data-v="unfav">${esc(IT("org.bUnfav", "Unfavourite"))}</button><select class="ctl sm" data-act-change="dxo-bulk-coll" aria-label="${esc(IT("org.toColl", "Add to collection"))}"><option value="">${esc(IT("org.toColl", "Add to collection"))}…</option>${collections().map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}<option value="__new">${esc(IT("org.newColl", "New collection"))}</option></select><select class="ctl sm" data-act-change="dxo-bulk-folder" aria-label="${esc(IT("org.toFolder", "Move to folder"))}"><option value="">${esc(IT("org.toFolder", "Move to folder"))}…</option>${folders().map(c => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}<option value="__none">${esc(IT("org.noFolder", "No folder"))}</option></select><button type="button" class="btn sm" data-act="dxo-bulk" data-v="export">${ic("copy")}${esc(IT("org.bExport", "Export"))}</button><button type="button" class="btn sm ${S.ui.dxoConfirm ? "danger" : ""}" data-act="dxo-bulk" data-v="trash">${ic("trash")}${esc(S.ui.dxoConfirm ? IT("org.confirmTrash", "Confirm: move {count} to the Trash", { count: n }) : IT("org.bTrash", "Move to Trash"))}</button>` : "") + `</div>`;
    if (!rows.length) { try { return h + emptyHTML("note", IT("org.noDocs", "No docs match"), IT("org.noDocsSub", "Change the filters or create a page.")); } catch (e) { return h + `<p class="muted">${esc(IT("org.noDocs", "No docs match"))}</p>`; } }
    const groups = new Map(); rows.forEach(p => { [].concat(groupOf(p, u.group)).forEach(g => { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }); });
    h += [...groups.entries()].map(([g, list]) => `${g ? `<div class="group-h dxo-gh">${esc(g)} <span class="muted">${list.length}</span></div>` : ""}<div class="${grid ? "dxo-grid" : "dxo-list"}">${list.map(p => rowHTML(p, grid)).join("")}</div>`).join("");
    return h;
  }
  ROUTES.push(route => {
    if (route === "docs") return { kind: "dxo-docs", title: IT("org.allDocs", "All docs"), noQuickAdd: true, wide: true, get actions() { return `<button type="button" class="btn sm" data-act="dxo-new" data-v="collection">${ic("plus")}${esc(IT("org.newColl", "New collection"))}</button><button type="button" class="btn sm primary" data-act="afp-new">${ic("plus")}${esc(IT("org.newPage", "New page"))}</button>`; } };
    const tm = /^doctag-(.+)$/.exec(String(route || "")); if (tm) { let n = ""; try { n = decodeURIComponent(tm[1]); } catch (e) { n = tm[1]; } return { kind: "dxo-tag", tag: n, title: "#" + n, noQuickAdd: true, headKey: "dxo-tag" + n }; }
    const m = /^(coll|folder)-(.+)$/.exec(String(route || "")); if (!m) return null; const r = getO(m[2]); if (!r) return null;
    return { kind: "dxo-obj", oid: r.id, title: r.title || "", noQuickAdd: true, headKey: r.id + r.updatedAt, get actions() { return `<button type="button" class="btn sm" data-act="dxo-addm" data-v="${esc(r.id)}">${ic("plus")}${esc(IT("org.addDocs", "Add docs"))}</button>${r.otype === "folder" ? `<button type="button" class="btn sm" data-act="dxo-new" data-v="folder" data-p="${esc(r.id)}">${esc(IT("org.subFolder", "New sub-folder"))}</button>` : ""}<button type="button" class="btn sm" data-act="dxo-rename" data-v="${esc(r.id)}">${ic("edit")}${esc(IT("org.rename", "Rename"))}</button><button type="button" class="btn sm ${S.ui.dxoDel === r.id ? "danger" : ""}" data-act="dxo-del" data-v="${esc(r.id)}">${ic("trash")}${esc(S.ui.dxoDel === r.id ? IT("org.confirmDel", "Confirm delete") : IT("org.delete", "Delete"))}</button>`; } };
  });
  BODY["dxo-docs"] = () => docsHTML();
  BODY["dxo-tag"] = m => {
    const ps = AFP.pages().filter(p => hasTag(p, m.tag)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return `<div class="hstack dxo-tagbar"><label class="dxo-tagc">${esc(LX("ix.lit.colour", "Colour"))} <input type="color" data-act-change="dxo-tag-color" data-v="${esc(m.tag)}" value="${esc(/^#[0-9a-f]{6}$/i.test(tagColor(m.tag)) ? tagColor(m.tag) : "#7a7a7a")}"></label><form class="hstack" data-form="dxo-tag-ren" data-v="${esc(m.tag)}"><input class="ctl sm" name="n" value="${esc(m.tag)}" maxlength="60" aria-label="${esc(IT("org.tagRename", "Rename tag"))}"><button class="btn sm">${esc(IT("org.rename", "Rename"))}</button></form></div>`
      + (ps.length ? `<div class="dxo-list">${ps.map(p => rowHTML(p, false)).join("")}</div>` : `<p class="muted">${esc(IT("org.tagEmpty", "No doc has this tag."))}</p>`);
  };
  /* the Tags row under a page's title: chips (open the tag page, remove) and a field to pick or create a tag */
  AFP.headExtras.push((rec, coll) => {
    if (coll !== "pages" || rec.deletedAt || rec.otype || rec.tplBox || rec.dailyBox) return "";
    const ts = tagsOf(rec); const known = allTags().filter(t => !hasTag(rec, t));
    return `<div class="dxo-tagrow" data-dxo-tags="${esc(rec.id)}"><span class="muted dxo-tagl">${ic("tag", "i mini")}${esc(LX("filters.tags", "Tags"))}</span>${ts.map(t => `<span class="dxo-tagw">${tagChip(t)}<button type="button" class="icon-btn sm" data-act="dxo-tag-del" data-v="${esc(rec.id)}" data-t="${esc(t)}" aria-label="${esc(IT("org.tagDel", "Remove tag {name}", { name: t }))}">${ic("x")}</button></span>`).join("")}<input class="ctl sm dxo-tagin" list="dxo-taglist-${esc(rec.id)}" data-act-change="dxo-tag-add" data-v="${esc(rec.id)}" placeholder="${esc(IT("org.tagAdd", "Add a tag"))}" aria-label="${esc(IT("org.tagAdd", "Add a tag"))}" maxlength="60"><datalist id="dxo-taglist-${esc(rec.id)}">${known.map(t => `<option value="${esc(t)}"></option>`).join("")}</datalist></div>`;
  });
  ACT["dxo-tag-add"] = el => { const p = DX.page(el.dataset.v); const v = el.value.trim(); el.value = ""; if (!p || !v) return; setTags(p.id, tagsOf(p).concat(v.split(/[,]/))); renderBody(); setTimeout(() => { const i = document.querySelector(`[data-dxo-tags="${CSS.escape(p.id)}"] .dxo-tagin`); if (i) i.focus(); }, 30); };
  ACT["dxo-tag-del"] = el => { const p = DX.page(el.dataset.v); if (!p) return; setTags(p.id, tagsOf(p).filter(t => t !== el.dataset.t)); renderBody(); };
  ACT["dxo-tag-color"] = el => { S.settings.tagColors = Object.assign({}, S.settings.tagColors, { [el.dataset.v]: el.value }); saveSettings(); };
  ACT["form:dxo-tag-ren"] = f => { const from = f.dataset.v, to = f.n.value.replace(/^#/, "").trim(); if (!to || to === from) return; AFP.pages().filter(p => hasTag(p, from)).forEach(p => setTags(p.id, tagsOf(p).map(t => (t.toLowerCase() === from.toLowerCase() ? to : t)))); folders().forEach(fd => { if ((fd.members || []).includes("tag:" + from)) { fd.members = fd.members.map(x => (x === "tag:" + from ? "tag:" + to : x)); write(fd); } }); go("doctag-" + encodeURIComponent(to)); };
  ACT["dxo-addtag"] = el => { const v = el.value; el.value = ""; if (v) { add(el.dataset.v, "tag:" + v); renderBody(); } };
  /* named saved views of All docs (filters, grouping, sort and display), in settings so they sync */
  const savedViews = () => (Array.isArray(S.settings.docViews) ? S.settings.docViews : []);
  ACT["dxo-save-view"] = () => openModal(`<form class="stack" data-form="dxo-save-view"><h2>${esc(IT("org.saveView", "Save as view"))}</h2><input class="ctl" name="n" id="dxo-vname" required maxlength="80" placeholder="${esc(IT("org.viewName", "View name"))}" aria-label="${esc(IT("org.viewName", "View name"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("drawer.save", "Save"))}</button></div></form>`);
  ACT["form:dxo-save-view"] = f => { const n = f.n.value.trim(); if (!n) return; const u = U(); const v = { id: rid(), name: n.slice(0, 80), u: { q: u.q, when: u.when, fav: u.fav, coll: u.coll, folder: u.folder, tag: u.tag, group: u.group, sort: u.sort, view: u.view } }; S.settings.docViews = savedViews().concat([v]); saveSettings(); S.ui.dxoView = v.id; closeModal(); renderBody(); try { renderSide(); } catch (e) { /* none */ } };
  ACT["dxo-view-apply"] = (el, e, c) => { const v = savedViews().find(x => x.id === c.v); if (!v) return; DX.sl(UKEY, Object.assign(U(), v.u)); S.ui.dxoView = v.id; if (S.route !== "docs") go("docs"); else renderBody(); };
  ACT["dxo-view-del"] = (el, e, c) => { S.settings.docViews = savedViews().filter(x => x.id !== c.v); saveSettings(); renderBody(); try { renderSide(); } catch (e) { /* none */ } };
  /* collection rules */
  const rulesHTML = r => { const u = r.rules || {}; return `<details class="dxo-rules" ${ruled(r) ? "open" : ""}><summary>${esc(IT("org.rules", "Rules"))}</summary><p class="muted afp-small">${esc(IT("org.rulesSub", "Docs matching every rule join the collection on their own; docs you add by hand stay, and one you remove stays out."))}</p><div class="hstack dxo-rulebar"><select class="ctl sm" data-act-change="dxo-rule" data-v="${esc(r.id)}" data-k="tag" aria-label="${esc(LX("zk.tag", "Tag"))}">${opt("", u.tag || "", IT("org.anyTag", "Any tag"))}${allTags().map(t => opt(t, u.tag || "", "#" + t)).join("")}</select><select class="ctl sm" data-act-change="dxo-rule" data-v="${esc(r.id)}" data-k="when" aria-label="${esc(IT("org.when", "Date"))}">${opt("", u.when || "", IT("org.anyTime", "Any time"))}${opt("7", u.when || "", IT("org.ed7", "Edited in the last 7 days"))}${opt("30", u.when || "", IT("org.ed30", "Edited in the last 30 days"))}${opt("c7", u.when || "", IT("org.cr7", "Created in the last 7 days"))}${opt("c30", u.when || "", IT("org.cr30", "Created in the last 30 days"))}</select><label class="switch"><input type="checkbox" data-act-change="dxo-rule" data-v="${esc(r.id)}" data-k="fav" ${u.fav ? "checked" : ""}><span>${esc(IT("org.favOnly", "Favourites"))}</span></label></div></details>`; };
  ACT["dxo-rule"] = el => { const r = getO(el.dataset.v); if (!r) return; r.rules = Object.assign({}, r.rules, { [el.dataset.k]: el.type === "checkbox" ? el.checked : el.value }); write(r); renderBody(); };
  BODY["dxo-obj"] = m => {
    const r = getO(m.oid); if (!r) return ""; const ms = members(r.id); const grid = (S.ui.dxoObjView || "list") === "grid";
    const viewsOn = r.otype === "collection" && S.ui.dxoObjView === "views"; // database views of a collection (js/objects-ui.js: grid, list, gallery, kanban, calendar, timeline)
    const subs = r.otype === "folder" ? folders().filter(f => f.parentId === r.id) : [];
    const item = x => `<div class="${grid ? "dxo-card" : "dxo-row"}"><button type="button" class="dxo-open" data-act="nav" data-route="${esc(x.route)}">${x.icon}<span class="dxo-t">${esc(x.label)}</span></button><span class="muted afp-small">${esc(IT("org.k_" + x.kind, x.kind))}</span><button type="button" class="icon-btn sm" data-act="dxo-dropm" data-v="${esc(r.id)}" data-m="${esc(x.id)}" aria-label="${esc(IT("org.removeFrom", "Remove from {name}", { name: r.title }))}" title="${esc(IT("org.removeFrom", "Remove from {name}", { name: r.title }))}">${ic("x")}</button></div>`;
    return `<p class="muted">${esc(r.otype === "folder" ? IT("org.folderSub", "A folder holds docs, collections and sub-folders. Removing something from it never deletes it.") : IT("org.collSub", "A collection is a hand-made list of docs (and other items). A doc can be in many collections; removing it from one never deletes it."))}</p>`
      + `<div class="seg" role="group"><button type="button" class="${grid ? "" : "on"}" data-act="dxo-objview" data-v="list">${esc(IT("org.list", "List"))}</button><button type="button" class="${grid ? "on" : ""}" data-act="dxo-objview" data-v="grid">${esc(IT("org.grid", "Grid"))}</button>${r.otype === "collection" ? `<button type="button" class="${viewsOn ? "on" : ""}" data-act="dxo-objview" data-v="views">${esc(LX("i7.viewsTab", "Views"))}</button>` : ""}</div>`
      + (viewsOn ? `<div data-om-coll="${esc(r.id)}"><p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p></div>` : "")
      + (r.otype === "collection" ? rulesHTML(r) : `<label class="dxo-addtagl">${esc(IT("org.folderTag", "Add a tag to this folder"))} <select class="ctl sm" data-act-change="dxo-addtag" data-v="${esc(r.id)}"><option value=""></option>${allTags().filter(t => !(r.members || []).includes("tag:" + t)).map(t => `<option value="${esc(t)}">#${esc(t)}</option>`).join("")}</select></label>`)
      + (subs.length ? `<div class="group-h">${esc(IT("org.subFolders", "Sub-folders"))}</div><div class="dxo-list">${subs.map(f => `<div class="dxo-row"><button type="button" class="dxo-open" data-act="nav" data-route="folder-${esc(f.id)}">${ic("folder")}<span class="dxo-t">${esc(f.title)}</span></button></div>`).join("")}</div>` : "")
      + (viewsOn ? "" : ms.length ? `<div class="${grid ? "dxo-grid" : "dxo-list"}">${ms.map(item).join("")}</div>` : `<p class="muted">${esc(IT("org.empty", "Nothing here yet. Use Add docs, or a page's More menu."))}</p>`);
  };
  NAV_EXTRA.push({ group: "extras", route: "docs", get label() { return IT("org.allDocs", "All docs"); }, icon: "afpage" }); // a getter: the label follows the interface language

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
  ACT["dxo-rename"] = (el, e, c) => { const r = getO(c.v); if (!r) return; openModal(`<form class="stack" data-form="dxo-rename"><h2>${esc(IT("org.rename", "Rename"))}</h2><input type="hidden" name="id" value="${esc(r.id)}"><input class="ctl" name="title" id="dxo-title" value="${esc(r.title)}" maxlength="200" aria-label="${esc(IT("org.name", "Name"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("org.cancel", "Cancel"))}</button><button class="btn primary">${esc(IT("org.save", "Save"))}</button></div></form>`); setTimeout(() => { const i = $1("#dxo-title"); if (i) { i.focus(); i.select(); } }, 20); };
  ACT["form:dxo-rename"] = f => { rename(f.id.value, f.title.value); closeModal(); headKey = null; render(); };
  ACT["dxo-del"] = (el, e, c) => { if (S.ui.dxoDel !== c.v) { S.ui.dxoDel = c.v; headKey = null; render(); setTimeout(() => { S.ui.dxoDel = null; }, 4000); return; } S.ui.dxoDel = null; const r = getO(c.v); remove(c.v); toast(IT("org.deleted", "Deleted {name}. Its docs are kept.", { name: (r && r.title) || "" })); go("docs"); };
  ACT["dxo-dropm"] = el => { drop(el.dataset.v, el.dataset.m); renderBody(); };
  /* picker: docs and tasks */
  function pickerHTML(id, q) {
    const r = getO(id); const have = new Set((r && r.members) || []); q = String(q || "").toLowerCase();
    const ps = AFP.pages().filter(p => !have.has(p.id) && (!q || DX.titleOf(p).toLowerCase().includes(q))).slice(0, 30);
    const ts = q ? all().filter(t => !have.has(t.id) && String(t.title || "").toLowerCase().includes(q)).slice(0, 15) : [];
    const fs = r && r.otype === "folder" ? collections().filter(c => !have.has(c.id) && (!q || c.title.toLowerCase().includes(q))) : [];
    return ps.map(p => `<button type="button" class="choice" data-act="dxo-addm-do" data-v="${esc(id)}" data-m="${esc(p.id)}">${ic("afpage")}<b>${esc(DX.titleOf(p))}</b></button>`).join("") + fs.map(c => `<button type="button" class="choice" data-act="dxo-addm-do" data-v="${esc(id)}" data-m="${esc(c.id)}">${ic("list")}<b>${esc(c.title)}</b></button>`).join("") + ts.map(t => `<button type="button" class="choice" data-act="dxo-addm-do" data-v="${esc(id)}" data-m="${esc(t.id)}">${ic("done")}<b>${esc(t.title)}</b></button>`).join("") || `<p class="muted">${esc(IT("org.noMatch", "Nothing to add"))}</p>`;
  }
  ACT["dxo-addm"] = (el, e, c) => { openModal(`<h2>${esc(IT("org.addDocs", "Add docs"))}</h2><input class="ctl" id="dxo-pq" type="search" placeholder="${esc(IT("org.findPh", "Find a page or task"))}" aria-label="${esc(IT("org.findPh", "Find a page or task"))}" data-v="${esc(c.v)}"><div class="stack afp-menu dxo-picks" id="dxo-picks">${pickerHTML(c.v, "")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); setTimeout(() => { const i = $1("#dxo-pq"); if (i) i.focus(); }, 20); };
  document.addEventListener("input", e => { if (e.target && e.target.id === "dxo-pq") { const box = $1("#dxo-picks"); if (box) box.innerHTML = pickerHTML(e.target.dataset.v, e.target.value); } });
  ACT["dxo-addm-do"] = el => { add(el.dataset.v, el.dataset.m); el.remove(); toast(IT("org.added", "Added")); renderBody(); };
  /* page More menu */
  AFP.moreItems.push((p, b) => b("dxo-pg-coll", "list", IT("org.toCollMenu", "Add to collection…")) + b("dxo-pg-folder", "folder", IT("org.toFolderMenu", "Move to folder…")));
  ACT["dxo-pg-coll"] = (el, e, c) => {
    const pid = c.v; closeModal();
    openModal(`<h2>${esc(IT("org.toCollMenu", "Add to collection…"))}</h2><div class="stack">${collections().map(k => `<label class="switch"><input type="checkbox" data-act-change="dxo-pg-coll-tg" data-v="${esc(k.id)}" data-p="${esc(pid)}" ${(k.members || []).includes(pid) ? "checked" : ""}><span>${esc(k.title)}</span></label>`).join("") || `<p class="muted">${esc(IT("org.noColls", "No collections yet."))}</p>`}</div><form class="hstack" data-form="dxo-pg-newcoll"><input type="hidden" name="p" value="${esc(pid)}"><input class="ctl" name="t" placeholder="${esc(IT("org.newColl", "New collection"))}" aria-label="${esc(IT("org.newColl", "New collection"))}"><button class="btn sm">${esc(IT("org.create", "Create"))}</button></form><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  };
  ACT["dxo-pg-coll-tg"] = el => { if (el.checked) add(el.dataset.v, el.dataset.p); else drop(el.dataset.v, el.dataset.p); };
  ACT["form:dxo-pg-newcoll"] = f => { const t = f.t.value.trim(); if (!t) return; const k = create("collection", t); add(k.id, f.p.value); closeModal(); toast(IT("org.addedTo", "Added {count} to {name}", { count: 1, name: k.title })); };
  ACT["dxo-pg-folder"] = (el, e, c) => { const pid = c.v; closeModal(); const cur = folderOf(pid); openModal(`<h2>${esc(IT("org.toFolderMenu", "Move to folder…"))}</h2><div class="stack afp-menu"><button type="button" class="choice" data-act="dxo-pg-folder-do" data-v="" data-p="${esc(pid)}">${ic("x")}<b>${esc(IT("org.noFolder", "No folder"))}</b></button>${folders().map(f => `<button type="button" class="choice ${cur && cur.id === f.id ? "on" : ""}" data-act="dxo-pg-folder-do" data-v="${esc(f.id)}" data-p="${esc(pid)}">${ic("folder")}<b>${esc(f.title)}</b></button>`).join("")}</div><div class="row-btns"><button type="button" class="btn" data-act="dxo-new" data-v="folder">${esc(IT("org.newFolder", "New folder"))}</button><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`); };
  ACT["dxo-pg-folder-do"] = el => { moveToFolder(el.dataset.p, el.dataset.v || null); closeModal(); toast(el.dataset.v ? IT("org.movedTo", "Moved {count} to {name}", { count: 1, name: (getO(el.dataset.v) || {}).title || "" }) : IT("org.unfoldered", "Took them out of their folders")); };

  /* ---------- sidebar: Organize ---------- */
  function folderTree(pid, depth) {
    return folders().filter(f => (f.parentId || null) === pid).map(f => {
      const open = S.ui.expanded && S.ui.expanded["dxo-" + f.id]; const ms = members(f.id);
      const kids = open ? folderTree(f.id, depth + 1) + ms.map(x => `<div class="afp-pnav" style="--depth:${depth + 1}"><span class="twisty"></span><button class="nav" data-act="nav" data-route="${esc(x.route)}"><span class="afp-nic">${x.icon}</span><span class="t">${esc(x.label)}</span></button></div>`).join("") : "";
      return `<div class="afp-pnav" style="--depth:${depth}"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="dxo-${esc(f.id)}" data-default="closed" aria-expanded="${!!open}" aria-label="${esc(IT("org.showIn", "Show what is in {name}", { name: f.title }))}">${ic("arrowr")}</button><button class="nav ${S.route === "folder-" + f.id ? "on" : ""}" data-act="nav" data-route="folder-${esc(f.id)}"><span class="afp-nic">${ic("folder")}</span><span class="t">${esc(f.title)}</span></button></div>` + kids;
    }).join("");
  }
  function sideHTML() {
    const cs = collections(); const tree = folderTree(null, 0);
    const inner = `<button class="nav ${S.route === "docs" ? "on" : ""}" data-act="nav" data-route="docs"><span class="afp-nic">${ic("afpage")}</span><span class="t">${esc(IT("org.allDocs", "All docs"))}</span></button>` + savedViews().map(v => `<button class="nav dxo-sv" data-act="dxo-view-apply" data-v="${esc(v.id)}"><span class="afp-nic">${ic("filter")}</span><span class="t">${esc(v.name)}</span></button>`).join("") + allTags().slice(0, 30).map(t => `<button class="nav ${S.route === "doctag-" + encodeURIComponent(t) ? "on" : ""}" data-act="nav" data-route="doctag-${esc(encodeURIComponent(t))}"><span class="afp-nic">${ic("tag")}</span><span class="t">#${esc(t)}</span></button>`).join("") + tree + cs.map(c => `<button class="nav ${S.route === "coll-" + c.id ? "on" : ""}" data-act="nav" data-route="coll-${esc(c.id)}"><span class="afp-nic">${ic("list")}</span><span class="t">${esc(c.title)}</span><span class="count">${(c.members || []).length}</span></button>`).join("");
    const tools = `<button data-act="dxo-new" data-v="folder" aria-label="${esc(IT("org.newFolder", "New folder"))}" title="${esc(IT("org.newFolder", "New folder"))}">${ic("folder")}</button><button data-act="dxo-new" data-v="collection" aria-label="${esc(IT("org.newColl", "New collection"))}" title="${esc(IT("org.newColl", "New collection"))}">${ic("plus")}</button>`;
    return navGroupHTML("dxo-org", IT("org.organize", "Folders and collections"), inner, tools);
  }
  function ensureSide() {
    const side = document.getElementById("side"); if (!side) return;
    const cur = side.querySelector('[data-nav-group="dxo-org"]'); const h = sideHTML(); if (cur && cur.dataset.sig === h.length + ":" + S.route) return;
    const tpl = document.createElement("template"); tpl.innerHTML = h; const el = tpl.content.firstElementChild; if (!el) return; el.dataset.sig = h.length + ":" + S.route;
    if (cur) cur.replaceWith(el); else { const a = side.querySelector('[data-nav-group="afp-pages"]') || side.querySelector('[data-nav-group="projects"]'); if (a) a.after(el); else side.appendChild(el); }
  }
  W.ensureSide = ensureSide;
  let mo = null;
  AFTER.push(() => { ensureSide(); const side = document.getElementById("side"); if (side && !mo) { mo = new MutationObserver(() => { if (!side.querySelector('[data-nav-group="dxo-org"]')) ensureSide(); }); mo.observe(side, { childList: true }); } });
  Store.on("change", cs => { if (cs.ops.some(o => o.coll === "pages" && o.rec && (o.rec.otype || o.rec.tags))) setTimeout(ensureSide, 0); });

  addStyle(`
  .dxo-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px}.dxo-q{flex:1 1 180px;min-width:0}.dxo-bar .ctl.sm{width:auto;max-width:100%}.dxo-fav{white-space:nowrap}
  .dxo-bulk{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 8px;border:1px solid var(--line);border-radius:8px;margin-bottom:8px;background:var(--surface)}.dxo-bulk.idle{background:none;border-style:dashed}.dxo-bulk .ctl.sm{width:auto;max-width:100%}
  .dxo-list{display:flex;flex-direction:column}.dxo-row{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:6px;min-width:0}.dxo-row:hover{background:var(--surface-2)}.dxo-row.on{background:var(--accent-soft)}
  .dxo-open{display:flex;align-items:center;gap:6px;flex:1;min-width:0;text-align:left;padding:4px 0}.dxo-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .dxo-chips{display:flex;gap:4px;flex:none;max-width:40%;overflow:hidden}.dxo-when{flex:none}
  .dxo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}.dxo-card{border:1px solid var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;position:relative;min-width:0;background:var(--surface)}.dxo-card.on{border-color:var(--accent)}
  .dxo-card .dxo-open{flex-direction:column;align-items:flex-start}.dxo-card .dxo-open span{font-size:12.5px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}.dxo-card .dxo-cb{position:absolute;right:8px;top:8px}
  .dxo-tagrow{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin:2px 0 6px}.dxo-tagl{display:inline-flex;gap:4px;align-items:center;font-size:12.5px}.dxo-tagw{display:inline-flex;align-items:center}.dxo-tagin{width:140px;max-width:100%}
  .dxo-tag{border-color:var(--tc);color:var(--tc)}.dxo-views{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}.dxo-vchip{display:inline-flex;align-items:center;gap:2px}.dxo-vchip.on{border-color:var(--accent)}.dxo-vchip button{display:inline-flex;gap:4px;align-items:center}
  .dxo-rules{margin:8px 0;border:1px solid var(--line);border-radius:8px;padding:6px 10px}.dxo-rulebar{flex-wrap:wrap;gap:6px}.dxo-tagbar{flex-wrap:wrap;gap:10px;margin-bottom:8px}
  .dxo-gh{margin-top:10px}.dxo-picks{max-height:50vh;overflow-y:auto}
  @media (max-width:520px){.dxo-chips{display:none}}
  `);
  return Object.assign(W, { collections, folders, create, rename, remove, add, drop, members, memberIds, resolve, allDocs, collsOf, folderOf, moveToFolder, get: getO, tagsOf, setTags, allTags, savedViews });
})();
const DXO = DocsOrg;
