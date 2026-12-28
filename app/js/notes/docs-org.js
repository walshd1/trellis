/* Organisation of documents, start-up part (prefix dxo; FULL-AFFINE 89, 91, 98, 109; FULL-ANYTYPE 24): folder and collection
 * records (pages with otype), their members and a collection's rules, tags on docs (page.tags) with the Tags row under a page
 * title, the All docs / tag / folder / collection routes, the sidebar's "Folders and collections" group and the page More
 * menu entries. Design notes (collection and folder records, UI, API): CONTRACT.md "Module notes kept out of start-up files".
 * Globals: DocsOrg (DXO) {collections, folders, create, rename, remove, add, drop, members, memberIds, resolve, allDocs,
 * collsOf, folderOf, moveToFolder, get, tagsOf, setTags, allTags, ensureSide, test, …}. The pages themselves (All docs, a
 * tag's page, a folder's or collection's page, the pickers and dialogs) are js/notes/docs-org-ui.js, the Lazy group
 * "docsorg" registered here (always on, loaded on first use through its BODY and ACT stubs).
 * Registers: ROUTES, BODY stubs dxo-docs / dxo-tag / dxo-obj, AFP.headExtras (Tags row), ACT dxo-tag-add / dxo-tag-del and
 * stubs for the rest, NAV_EXTRA (All docs), AFP.moreItems, AFTER and Store.on (the sidebar group). Loads at start-up.
 * Tests: test/docs-org.smoke.js (DXO-xx), test/objects.smoke.js, test/r2-affine.smoke.js, test/sidebar-redraw.test.js. */
"use strict";
const DocsOrg = (() => {
  if (!globalThis.document) return {};
  const { IT, esc } = DX;
  const W = { test: {} };
  const rid = () => "pg" + newId();
  const wsNow = () => { try { return OrgWs.active(); } catch (e) { return "default"; } };
  const inWs = r => { try { if (!OrgWs.multi()) return true; } catch (e) { return true; } return (r.workspaceId || "default") === wsNow(); };
  /** The organiser records of a type ("folder" | "collection") in this workspace, by title. */
  const objs = otype => Object.values(Store.all("pages")).filter(r => r && r.otype === otype && !r.deletedAt && inWs(r)).sort((a, b) => String(a.title || "").localeCompare(String(b.title || "")));
  const collections = () => objs("collection");
  const folders = () => objs("folder");
  const getO = id => { const r = id ? Store.all("pages")[id] : null; return r && r.otype && !r.deletedAt ? r : null; };
  function write(r) { r.updatedAt = Date.now(); PagesStore.save(r); scheduleRender(); try { renderSide(); } catch (e) { /* no sidebar */ } return r; }
  /** Create a folder or collection (in this workspace, optionally inside a folder) and save it. @returns {object} the record */
  function create(otype, title, parentId) {
    const ws = wsNow(); const r = { id: rid(), otype, title: String(title || "").trim().slice(0, 200) || (otype === "folder" ? IT("org.newFolder", "New folder") : IT("org.newColl", "New collection")), icon: "", members: [], parentId: otype === "folder" && getO(parentId) ? parentId : null, body: "", createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null };
    if (ws && ws !== "default") r.workspaceId = ws;
    return write(r);
  }
  const rename = (id, title) => { const r = getO(id); if (!r) return null; r.title = String(title || "").trim().slice(0, 200) || r.title; return write(r); };
  /** Delete a folder or collection: its sub-folders move up to its parent and it leaves every folder that held it. @returns {boolean} */
  function remove(id) { const r = getO(id); if (!r) return false; folders().forEach(f => { if (f.parentId === id) { f.parentId = r.parentId || null; write(f); } if ((f.members || []).includes(id)) { f.members = f.members.filter(x => x !== id); write(f); } }); PagesStore.remove(id); scheduleRender(); try { renderSide(); } catch (e) { /* none */ } return true; }
  /** Add a member (a doc, collection or folder) to a folder or collection (taking it off the collection's exclusions). @returns {boolean} */
  function add(id, mid) { const r = getO(id); if (!r || !mid || mid === id) return false; if ((r.excluded || []).includes(mid)) r.excluded = r.excluded.filter(x => x !== mid); if ((r.members || []).includes(mid)) { write(r); return false; } r.members = (r.members || []).concat([mid]); write(r); return true; }
  /** Take a member out of a folder or collection (a rule-matched doc of a collection is excluded instead). @returns {boolean} */
  function drop(id, mid) {
    const r = getO(id); if (!r) return false; const n = (r.members || []).length; r.members = (r.members || []).filter(x => x !== mid);
    if (r.otype === "collection" && ruleHits(r).includes(mid)) { r.excluded = [...new Set((r.excluded || []).concat([mid]))]; write(r); return true; } // a rule match stays out by hand
    if (r.members.length === n) return false; write(r); return true;
  }
  /** Any object id → {kind, rec, route, label, icon} (pages, tasks, projects, collections, folders), or null when it is gone. */
  function resolve(id) {
    if (/^tag:/.test(String(id))) { const n = String(id).slice(4); return { kind: "tag", rec: null, id, route: "doctag-" + encodeURIComponent(n), label: "#" + n, icon: ic("tag") }; }
    const o = getO(id); if (o) return { kind: o.otype, rec: o, id, route: ({ folder: "folder-", set: "set-", type: "type-" }[o.otype] || "coll-") + id, label: o.title || "", icon: ic(o.otype === "folder" ? "folder" : "list") }; // set / type: js/objects/objects.js
    const p = DX.page(id); if (p && !p.deletedAt && !p.otype) return { kind: "page", rec: p, id, route: "page-" + id, label: DX.titleOf(p), icon: ic("afpage") };
    const t = S.tasks[id]; if (t && !t.deletedAt) return { kind: "task", rec: t, id, route: "taskpage-" + id, label: t.title, icon: ic("done") };
    const pj = S.projects[id]; if (pj && !pj.deletedAt) return { kind: "project", rec: pj, id, route: "project-" + id, label: pj.name, icon: ic("folder") };
    return null;
  }
  /* Tags on docs (FULL-AFFINE 92, 98, 89): page.tags = [names], a set merged per item like task tags; colours are the
     workspace tag colours (settings.tagColors, shared with task tags). */
  const tagsOf = p => (p && Array.isArray(p.tags) ? p.tags.filter(Boolean) : []);
  const hasTag = (p, n) => tagsOf(p).some(t => t.toLowerCase() === String(n || "").toLowerCase());
  /** Every doc tag in use, one spelling per tag, sorted. */
  const allTags = () => { const m = new Map(); AFP.pages().forEach(p => tagsOf(p).forEach(t => { const k = t.toLowerCase(); if (!m.has(k)) m.set(k, t); })); return [...m.values()].sort((a, b) => a.localeCompare(b)); };
  /** Set a doc's tags (without #, brackets or pipes, at most 60 characters, no repeats ignoring case). @param {string} pid @param {string[]} list */
  function setTags(pid, list) { const seen = new Set(); const out = list.map(t => String(t || "").replace(/^#/, "").replace(/[\]\[|\n]/g, "").trim().slice(0, 60)).filter(t => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase())); AFP.update(pid, { tags: out }); return out; }
  /* A collection holds rules (tag, favourite, edited within) and hand-picked docs: members = rule matches ∪ picked − excluded. */
  const ruled = r => !!(r && r.rules && (r.rules.tag || r.rules.fav || r.rules.when));
  /** The docs a smart collection's rules match (tag, favourite, edited within). */
  function ruleHits(r) { if (!ruled(r)) return []; const u = r.rules; return allDocs({ q: "", tag: u.tag || "", fav: !!u.fav, when: u.when || "", coll: "", folder: "", sort: "updated" }).map(p => p.id); }
  /** A folder's or collection's members: its own and, for a collection, the docs its rules match, minus the excluded ones. */
  const memberIds = r => { if (!r) return []; const ex = new Set(r.excluded || []); return [...new Set((r.members || []).concat(r.otype === "collection" ? ruleHits(r) : []))].filter(id => !ex.has(id)); };
  const members = id => { const r = getO(id); return r ? memberIds(r).map(resolve).filter(Boolean) : []; };
  const collsOf = pid => collections().filter(c => memberIds(c).includes(pid));
  const folderOf = pid => folders().find(f => (f.members || []).includes(pid)) || null;
  function moveToFolder(pid, fid) { folders().forEach(f => { if (f.id !== fid && (f.members || []).includes(pid)) drop(f.id, pid); }); if (fid) add(fid, pid); }

  /* ---------- all docs ---------- */
  const UKEY = "dxo-docs-v1";
  /** All docs' filters, grouping, sort and view on this device (orphan: "Not linked", js/notes/docs-org-ui.js). */
  const U = () => Object.assign({ q: "", when: "", fav: false, orphan: false, pstatus: "", coll: "", folder: "", tag: "", group: "", sort: "updated", view: "list" }, DX.dl(UKEY, {}) || {});
  const setU = patch => { DX.sl(UKEY, Object.assign(U(), patch)); };
  const dayStart = () => { const d = new Date(Date.now()); d.setHours(0, 0, 0, 0); return d.getTime(); };
  /** Every doc for All docs, filtered (search text, tag, favourite, edited within, collection, folder) and sorted by the view settings. @param {object} [o] the view settings */
  function allDocs(o = U()) {
    const q = String(o.q || "").toLowerCase().trim(); const now = Date.now();
    const since = { today: dayStart(), "7": now - 7 * 864e5, "30": now - 30 * 864e5 }[String(o.when || "").replace(/^c/, "")] || 0;
    const byCreated = String(o.when || "").startsWith("c");
    let rows = AFP.pages().filter(p => !AFP.isHidden(p)).filter(p => !q || DX.titleOf(p).toLowerCase().includes(q) || String(p.body || "").toLowerCase().includes(q))
      .filter(p => !since || (byCreated ? p.createdAt : p.updatedAt) >= since).filter(p => !o.fav || p.favorite).filter(p => !o.pstatus || p.pstatus === o.pstatus).filter(p => !o.tag || hasTag(p, o.tag))
      .filter(p => !o.coll || memberIds(getO(o.coll)).includes(p.id)).filter(p => !o.folder || ((getO(o.folder) || {}).members || []).includes(p.id))
      .filter(o.orphan && W.orphanTest ? W.orphanTest() : Boolean); // "Not linked" (js/notes/docs-org-ui.js sets orphanTest)
    const cmp = { updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0), created: (a, b) => (b.createdAt || 0) - (a.createdAt || 0), title: (a, b) => DX.titleOf(a).localeCompare(DX.titleOf(b)) }[o.sort] || ((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return rows.sort(cmp);
  }
  /** A tag chip (its colour) that opens the tag's docs. */
  const tagChip = t => `<button type="button" class="chip dxo-tag" data-act="nav" data-route="doctag-${esc(encodeURIComponent(t))}" style="--tc:${esc(safeColor(tagColor(t), "var(--muted)"))}">#${esc(t)}</button>`;
  ROUTES.push(route => {
    if (route === "docs") return { kind: "dxo-docs", title: IT("org.allDocs", "All docs"), noQuickAdd: true, wide: true, get actions() { return `<button type="button" class="btn sm" data-act="dxo-new" data-v="collection">${ic("plus")}${esc(IT("org.newColl", "New collection"))}</button><button type="button" class="btn sm primary" data-act="afp-new">${ic("plus")}${esc(IT("org.newPage", "New page"))}</button>`; } };
    const tm = /^doctag-(.+)$/.exec(String(route || "")); if (tm) { let n = ""; try { n = decodeURIComponent(tm[1]); } catch (e) { n = tm[1]; } return { kind: "dxo-tag", tag: n, title: "#" + n, noQuickAdd: true, headKey: "dxo-tag" + n }; }
    const m = /^(coll|folder)-(.+)$/.exec(String(route || "")); if (!m) return null; const r = getO(m[2]); if (!r) return null;
    return { kind: "dxo-obj", oid: r.id, title: r.title || "", noQuickAdd: true, headKey: r.id + r.updatedAt, get actions() { return `<button type="button" class="btn sm" data-act="dxo-addm" data-v="${esc(r.id)}">${ic("plus")}${esc(IT("org.addDocs", "Add docs"))}</button>${r.otype === "folder" ? `<button type="button" class="btn sm" data-act="dxo-new" data-v="folder" data-p="${esc(r.id)}">${esc(IT("org.subFolder", "New sub-folder"))}</button>` : ""}<button type="button" class="btn sm" data-act="dxo-rename" data-v="${esc(r.id)}">${ic("edit")}${esc(IT("org.rename", "Rename"))}</button><button type="button" class="btn sm ${S.ui.dxoDel === r.id ? "danger" : ""}" data-act="dxo-del" data-v="${esc(r.id)}">${ic("trash")}${esc(S.ui.dxoDel === r.id ? IT("org.confirmDel", "Confirm delete") : IT("org.delete", "Delete"))}</button>`; } };
  });
  /* The All docs, tag and folder / collection pages and their actions are js/notes/docs-org-ui.js, the Lazy group "docsorg"
     (always on; loaded on first use): BODY stubs here, and an ACT stub for each action it defines (route buttons, the
     sidebar's and the More menu's entries call them). */
  Lazy.group("docsorg", { files: ["js/notes/docs-org-ui.js"], kb: 24, area: "notes" });
  Lazy.body("docsorg", "dxo-docs"); Lazy.body("docsorg", "dxo-tag");
  /* the Tags row under a page's title: chips (open the tag page, remove) and a field to pick or create a tag */
  AFP.headExtras.push((rec, coll) => {
    if (coll !== "pages" || rec.deletedAt || rec.otype || rec.tplBox || rec.dailyBox) return "";
    const ts = tagsOf(rec); const known = allTags().filter(t => !hasTag(rec, t));
    return `<div class="dxo-tagrow" data-dxo-tags="${esc(rec.id)}"><span class="muted dxo-tagl">${ic("tag", "i mini")}${esc(LX("filters.tags", "Tags"))}</span>${ts.map(t => `<span class="dxo-tagw">${tagChip(t)}<button type="button" class="icon-btn sm" data-act="dxo-tag-del" data-v="${esc(rec.id)}" data-t="${esc(t)}" aria-label="${esc(IT("org.tagDel", "Remove tag {name}", { name: t }))}">${ic("x")}</button></span>`).join("")}<input class="ctl sm dxo-tagin" list="dxo-taglist-${esc(rec.id)}" data-act-change="dxo-tag-add" data-v="${esc(rec.id)}" placeholder="${esc(IT("org.tagAdd", "Add a tag"))}" aria-label="${esc(IT("org.tagAdd", "Add a tag"))}" maxlength="60"><datalist id="dxo-taglist-${esc(rec.id)}">${known.map(t => `<option value="${esc(t)}"></option>`).join("")}</datalist></div>`;
  });
  ACT["dxo-tag-add"] = el => { const p = DX.page(el.dataset.v); const v = el.value.trim(); el.value = ""; if (!p || !v) return; setTags(p.id, tagsOf(p).concat(v.split(/[,]/))); renderBody(); setTimeout(() => { const i = document.querySelector(`[data-dxo-tags="${CSS.escape(p.id)}"] .dxo-tagin`); if (i) i.focus(); }, 30); };
  ACT["dxo-tag-del"] = el => { const p = DX.page(el.dataset.v); if (!p) return; setTags(p.id, tagsOf(p).filter(t => t !== el.dataset.t)); renderBody(); };
  const savedViews = () => (Array.isArray(S.settings.docViews) ? S.settings.docViews : []);
  Lazy.body("docsorg", "dxo-obj");
  NAV_EXTRA.push({ group: "extras", route: "docs", get label() { return IT("org.allDocs", "All docs"); }, icon: "afpage" }); // a getter: the label follows the interface language

  Lazy.act("docsorg", "dxo-tag-color", "form:dxo-tag-ren", "dxo-addtag", "dxo-save-view", "form:dxo-save-view", "dxo-view-apply", "dxo-view-del", "dxo-rule", "dxo-set", "dxo-view", "dxo-objview", "dxo-pick", "dxo-all", "dxo-bulk", "dxo-bulk-coll", "dxo-bulk-folder", "dxo-new", "dxo-rename", "form:dxo-rename", "dxo-del", "dxo-dropm", "dxo-addm", "dxo-addm-do", "dxo-pg-coll", "dxo-pg-coll-tg", "form:dxo-pg-newcoll", "dxo-pg-folder", "dxo-pg-folder-do");
  AFP.moreItems.push((p, b) => b("dxo-pg-coll", "list", IT("org.toCollMenu", "Add to collection…")) + b("dxo-pg-folder", "folder", IT("org.toFolderMenu", "Move to folder…")));

  /* ---------- sidebar: Organize ---------- */
  function folderTree(pid, depth) {
    return folders().filter(f => (f.parentId || null) === pid).map(f => {
      const open = S.ui.expanded && S.ui.expanded["dxo-" + f.id]; const ms = members(f.id);
      const kids = open ? folderTree(f.id, depth + 1) + ms.map(x => `<div class="afp-pnav" style="--depth:${depth + 1}"><span class="twisty"></span><button class="nav" data-act="nav" data-route="${esc(x.route)}"><span class="afp-nic">${x.icon}</span><span class="t">${esc(x.label)}</span></button></div>`).join("") : "";
      return `<div class="afp-pnav" style="--depth:${depth}"><button class="twisty ${open ? "open" : ""}" data-act="twist" data-v="dxo-${esc(f.id)}" data-default="closed" aria-expanded="${!!open}" aria-label="${esc(IT("org.showIn", "Show what is in {name}", { name: f.title }))}">${ic("arrowr")}</button><button class="nav ${S.route === "folder-" + f.id ? "on" : ""}" data-act="nav" data-route="folder-${esc(f.id)}"><span class="afp-nic">${ic("folder")}</span><span class="t">${esc(f.title)}</span></button></div>` + kids;
    }).join("");
  }
  /** The sidebar's Docs group: All docs, the folder tree and the collections. */
  function sideHTML() {
    const cs = collections(); const tree = folderTree(null, 0);
    const inner = `<button class="nav ${S.route === "docs" ? "on" : ""}" data-act="nav" data-route="docs"><span class="afp-nic">${ic("afpage")}</span><span class="t">${esc(IT("org.allDocs", "All docs"))}</span></button>` + savedViews().map(v => `<button class="nav dxo-sv" data-act="dxo-view-apply" data-v="${esc(v.id)}"><span class="afp-nic">${ic("filter")}</span><span class="t">${esc(v.name)}</span></button>`).join("") + allTags().slice(0, 30).map(t => `<button class="nav ${S.route === "doctag-" + encodeURIComponent(t) ? "on" : ""}" data-act="nav" data-route="doctag-${esc(encodeURIComponent(t))}"><span class="afp-nic">${ic("tag")}</span><span class="t">#${esc(t)}</span></button>`).join("") + tree + cs.map(c => `<button class="nav ${S.route === "coll-" + c.id ? "on" : ""}" data-act="nav" data-route="coll-${esc(c.id)}"><span class="afp-nic">${ic("list")}</span><span class="t">${esc(c.title)}</span><span class="count">${(c.members || []).length}</span></button>`).join("");
    const tools = `<button data-act="dxo-new" data-v="folder" aria-label="${esc(IT("org.newFolder", "New folder"))}" title="${esc(IT("org.newFolder", "New folder"))}">${ic("folder")}</button><button data-act="dxo-new" data-v="collection" aria-label="${esc(IT("org.newColl", "New collection"))}" title="${esc(IT("org.newColl", "New collection"))}">${ic("plus")}</button>`;
    return navGroupHTML("dxo-org", IT("org.organize", "Folders and collections"), inner, tools);
  }
  /** Put or refresh the Docs group in the sidebar (redrawn only when its HTML changed). */
  function ensureSide() {
    const side = document.getElementById("side"); if (!side) return;
    const cur = side.querySelector('[data-nav-group="dxo-org"]'); const h = sideHTML(); let x = 0; for (let i = 0; i < h.length; i++) x = (x * 31 + h.charCodeAt(i)) | 0; const sig = x + ":" + S.route; if (cur && cur.dataset.sig === sig) return; // content hash: an edit of the same length redraws too
    const tpl = document.createElement("template"); tpl.innerHTML = h; const el = tpl.content.firstElementChild; if (!el) return; el.dataset.sig = sig;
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
  return Object.assign(W, { U, setU, UKEY, savedViews, tagChip, ruled, write, hasTag, dayStart, rid, collections, folders, create, rename, remove, add, drop, members, memberIds, resolve, allDocs, collsOf, folderOf, moveToFolder, get: getO, tagsOf, setTags, allTags });
})();
const DXO = DocsOrg;
