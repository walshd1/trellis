/* Tags: descriptions, favourites, order, nesting, sidebar, area and inherited tags; the Forecast tag (pure: OrgX; prefix ox).
 * Loads at start-up (an index.html script).
 * ACT handlers: ox-tag-fav, ox-tag-move, ox-tag-details, form:ox-tag-details, ox-forecast-tag. Registers: ROUTES ×2,
 *   AFTER ×2, ROW_META, SETTINGS_SECTIONS, SIDE_AFTER, MODAL_AFTER, BODY, Pipes: forecast, Layers: act:form:pj-area,
 *   Lazy.group("places") with Lazy.nav / Lazy.body / Lazy.act (js/projects/places.js: places on tags, Nearby; G14).
 *   Settings written: forecastTag, tagMeta, tagOrder. Stored: layout oxSideTags.
 * Tests: org-extra.smoke.js, places.smoke.js.
 */
"use strict";
(() => {
  /** Sort names by a saved order (names not in it follow, alphabetically). */
  function sortByOrder(list, order) {
    const pos = {}; (order || []).forEach((x, i) => { if (!(x in pos)) pos[x] = i; });
    return list.slice().sort((a, b) => (a in pos ? pos[a] : 1e9) - (b in pos ? pos[b] : 1e9) || String(a).localeCompare(String(b)));
  }
  /** Nested tag list: [{tag, depth}] with children under parents (meta[tag].parent), each level in saved order. Cycles are cut. */
  function tagTree(tags, meta = {}, order = []) {
    const set = new Set(tags); const parentOf = t => { const p = meta[t] && meta[t].parent; return p && set.has(p) && p !== t ? p : null; };
    const kids = {}; const roots = [];
    tags.forEach(t => { let p = parentOf(t); const seen = new Set([t]); let q = p; while (q) { if (seen.has(q)) { p = null; break; } seen.add(q); q = parentOf(q); } if (p) (kids[p] = kids[p] || []).push(t); else roots.push(t); });
    const out = []; const walk = (list, depth) => sortByOrder(list, order).forEach(t => { out.push({ tag: t, depth }); if (kids[t]) walk(kids[t], depth + 1); });
    walk(roots, 0); return out;
  }
  /** A tag and every tag nested under it. */
  function tagFamily(tag, meta = {}) {
    const out = new Set([tag]); let grew = true;
    while (grew) { grew = false; Object.keys(meta).forEach(t => { const p = meta[t] && meta[t].parent; if (p && out.has(p) && !out.has(t)) { out.add(t); grew = true; } }); }
    return out;
  }
  const api = { sortByOrder, tagTree, tagFamily };
  Object.assign(this.document ? OrgX : this, api); // this: window, or exports in Node
})();

(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, curRoute, moveSelHTML, multi, rerender, wsOf, wsPickerHTML } = OrgWs._h;
  /* 3. Tags: descriptions (VK-H07), favourites (Todoist 50), order (OmniFocus 44), nesting + sidebar entries (TickTick 32),
        tags on areas and inherited project/area tags (Things 28) */
  const tagMeta = () => (S.settings.tagMeta && typeof S.settings.tagMeta === "object" ? S.settings.tagMeta : {});
  const tm = tag => tagMeta()[tag] || {};
  /** Merge patch into a tag's metadata (colour, parent, icon…, with updatedAt), dropping emptied fields and the entry when nothing is left; saves the settings. */
  function setTagMeta(tag, patch) {
    const m = Object.assign({}, tagMeta()); const cur = Object.assign({}, m[tag] || {}, patch, { updatedAt: Date.now() });
    Object.keys(cur).forEach(k => { if (cur[k] === "" || cur[k] === null || cur[k] === false) delete cur[k]; });
    if (Object.keys(cur).length <= 1) delete m[tag]; else m[tag] = cur;
    S.settings.tagMeta = m; saveSettings();
  }
  const orderedTags = () => OrgX.tagTree(allTags(), tagMeta(), S.settings.tagOrder || []);
  /** Reorder tag: before beforeTag, or one step up / down among its siblings (dir ±1); writes the new order into the tag metadata. */
  function moveTag(tag, beforeTag, dir) {
    const list = orderedTags().map(x => x.tag); let order = list.filter(x => x !== tag);
    if (dir) { const i = list.indexOf(tag); const sib = list.filter(x => (tm(x).parent || "") === (tm(tag).parent || "")); const si = sib.indexOf(tag); const other = sib[si + dir]; if (!other) return; order = list.slice(); const j = list.indexOf(other); order[i] = other; order[j] = tag; }
    else { const j = beforeTag ? order.indexOf(beforeTag) : order.length; order.splice(j < 0 ? order.length : j, 0, tag); }
    S.settings.tagOrder = order; saveSettings();
  }
  /** Own tags plus the tags of the task's project and area (Things: a project's or area's tags match its to-dos). */
  function effectiveTags(t) {
    const out = new Set(t.tags || []); const p = t.projectId && S.projects[t.projectId];
    if (p) (p.tags || []).forEach(x => out.add(x));
    const aid = t.areaId || (p && p.areaId); const a = aid && areaById(aid);
    if (a) (a.tags || []).forEach(x => out.add(x));
    return out;
  }
  window.effectiveTags = effectiveTags;
  /** Whether task t carries tag or one of its family (nested tags and child paths), counting tags it gets from its project or area. */
  const tagHas = (t, tag) => { const fam = OrgX.tagFamily(tag, tagMeta()); const eff = effectiveTags(t); return [...eff].some(x => fam.has(x) || [...fam].some(f => x.startsWith(f + "/"))); };
  const tagRoute = tag => "tag-" + encodeURIComponent(tag);
  /** Open-task counts per tag (nested tags and project/area tags included), computed once per sidebar render. */
  function tagCounter() {
    const effs = heldOut(all().filter(t => isOpen(t) && t.status !== "reference")).map(effectiveTags); const meta = tagMeta();
    return tag => { const fam = OrgX.tagFamily(tag, meta); const pre = [...fam].map(f => f + "/"); return effs.filter(e => { for (const x of e) { if (fam.has(x) || pre.some(p => x.startsWith(p))) return true; } return false; }).length; };
  }
  ROUTES.push(route => {
    if (!/^tag-/.test(route)) return null; let tag; try { tag = decodeURIComponent(route.slice(4)); } catch (e) { return null; }
    return { kind: "ox-tag", tag, title: "#" + tag, sub: tm(tag).desc || IT("tagSub", "Tasks with this tag, including tags nested under it and tasks in projects or areas that carry it."), defaults: { tags: [tag], status: "next" }, placeholder: IT("tagPh", "Add a task tagged #{tag}", { tag }), headKey: tag };
  });
  BODY["ox-tag"] = m => {
    const tag = m.tag; const ts = areaFiltered(all()).filter(t => tagHas(t, tag));
    const open = ts.filter(t => !isDoneStatus(t)).sort(byDefault), done = ts.filter(isDoneStatus);
    const fav = !!tm(tag).fav;
    let h = `<div class="filters ox-tag-tools"><button type="button" class="btn sm ${fav ? "on" : ""}" data-act="ox-tag-fav" data-v="${esc(tag)}" aria-pressed="${fav}" aria-label="${esc((fav ? IT("tagUnfav", "Remove from favourites") : IT("tagFav", "Add to favourites")) + " #" + tag)}">${ic("star")}${esc(fav ? IT("tagUnfav", "Remove from favourites") : IT("tagFav", "Add to favourites"))}</button><button type="button" class="btn sm" data-act="ox-tag-details" data-v="${esc(tag)}">${ic("edit")}${esc(IT("tagDetails", "Details"))}</button></div>`;
    h += open.length ? listHTML(open) : emptyHTML("tag", esc(IT("tagEmpty", "Nothing tagged #{tag}", { tag })), esc(IT("tagEmptyText", "Add a task above, or tag tasks from their details.")));
    return h + doneToggle("ox-tag-" + tag, done);
  };
  ACT["ox-tag-fav"] = (el, e, c) => { e && e.stopPropagation(); const tag = c.v; setTagMeta(tag, { fav: !tm(tag).fav }); toast(tm(tag).fav ? IT("tagFaved", "#{tag} is a favourite", { tag }) : IT("tagUnfaved", "#{tag} is no longer a favourite", { tag })); rerender(); };
  ACT["ox-tag-move"] = (el, e, c) => { moveTag(c.v, null, +el.dataset.d); rerender(); };
  ACT["ox-tag-details"] = (el, e, c) => {
    const tag = c.v; const m = tm(tag); const others = allTags().filter(x => x !== tag && !OrgX.tagFamily(tag, tagMeta()).has(x));
    openModal(`<h2>#${esc(tag)}</h2><p class="sub">${esc(IT("tagDetailsSub", "A description explains what the tag is for; it shows on the Tags page and at the top of the tag's list."))}</p>
      <form class="stack" data-form="ox-tag-details" data-v="${esc(tag)}" autocomplete="off"><label class="lbl">${esc(IT("tagDesc", "Description"))}<textarea class="ctl" name="desc" rows="3" maxlength="2000" placeholder="${esc(IT("tagDescPh", "What this tag is for"))}">${esc(m.desc || "")}</textarea></label>
      <label class="lbl">${esc(IT("tagParent", "Nest under"))}<select class="ctl" name="parent"><option value="">${esc(IT("tagNoParent", "No parent (top level)"))}</option>${others.map(x => `<option value="${esc(x)}" ${m.parent === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label>
      <label class="switch"><input type="checkbox" name="fav" ${m.fav ? "checked" : ""}><span>${esc(IT("tagFavOpt", "Favourite (listed first in the sidebar)"))}</span></label>
      <label class="switch"><input type="checkbox" name="forecast" ${S.settings.forecastTag === tag ? "checked" : ""}><span>${esc(IT("tagForecastOpt", "Forecast tag: open tasks with this tag show in Forecast today"))}</span></label>
      <div class="row-btns"><button class="btn primary">${esc(IT("save", "Save"))}</button>${Lazy.on("places") ? `<button type="button" class="btn" data-act="plc-edit" data-v="${esc(tag)}">${ic("plc")}${esc(LX("plc.edit", "Place…"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(IT("cancel", "Cancel"))}</button></div></form>`);
  };
  ACT["form:ox-tag-details"] = f => {
    const tag = f.dataset.v; setTagMeta(tag, { desc: f.desc.value.trim().slice(0, 2000), parent: f.parent.value || "", fav: f.fav.checked });
    if (f.forecast.checked) S.settings.forecastTag = tag; else if (S.settings.forecastTag === tag) S.settings.forecastTag = "";
    saveSettings(); closeModal(); rerender();
  };
  // Tags page: description, favourite, details, order (drag or move buttons), nesting
  AFTER.push(m => {
    if (!m || m.kind !== "contexts") return;
    const rows = $$('#viewBody .fl-node').filter(r => r.querySelector('[data-do="tag-edit"]'));
    if (!rows.length) return;
    const tree = orderedTags(); const pos = {}; tree.forEach((x, i) => { pos[x.tag] = x; x.i = i; });
    const parent = rows[0].parentNode;
    rows.sort((a, b) => ((pos[a.querySelector('[data-do="tag-edit"]').dataset.v] || {}).i ?? 1e9) - ((pos[b.querySelector('[data-do="tag-edit"]').dataset.v] || {}).i ?? 1e9)).forEach(r => parent.appendChild(r));
    rows.forEach(r => {
      const tag = r.querySelector('[data-do="tag-edit"]').dataset.v; const meta = tm(tag); const depth = (pos[tag] || {}).depth || 0;
      r.style.setProperty("--d", depth); r.classList.add("ox-tagrow"); r.dataset.oxDrop = "tag:" + tag;
      const nm = r.querySelector("button.nm"); if (nm && meta.desc) nm.insertAdjacentHTML("afterend", `<span class="ox-tagdesc muted" title="${esc(meta.desc)}">${esc(meta.desc)}</span>`);
      if (nm && depth) nm.textContent = "#" + tag;
      r.insertAdjacentHTML("afterbegin", `<span class="ox-grip" draggable="true" data-ox-drag="tag:${esc(tag)}" title="${esc(IT("tagDrag", "Drag to reorder tags"))}" aria-hidden="true">⋮⋮</span>`);
      const edit = r.querySelector('[data-do="tag-edit"]');
      edit.insertAdjacentHTML("beforebegin", `<button type="button" class="icon-btn sm ox-fav ${meta.fav ? "on" : ""}" data-act="ox-tag-fav" data-v="${esc(tag)}" aria-pressed="${!!meta.fav}" aria-label="${esc(IT("tagFavLabel", "Favourite #{tag}", { tag }))}" title="${esc(IT("tagFavLabel", "Favourite #{tag}", { tag }))}">${ic("star")}</button><button type="button" class="icon-btn sm" data-act="ox-tag-move" data-v="${esc(tag)}" data-d="-1" aria-label="${esc(IT("tagUp", "Move #{tag} up", { tag }))}">↑</button><button type="button" class="icon-btn sm" data-act="ox-tag-move" data-v="${esc(tag)}" data-d="1" aria-label="${esc(IT("tagDown", "Move #{tag} down", { tag }))}">↓</button><button type="button" class="btn sm" data-act="ox-tag-details" data-v="${esc(tag)}" aria-label="${esc(IT("tagDetails", "Details") + ": " + IT("tagDescEdit", "Edit description and nesting of #{tag}", { tag }))}">${esc(IT("tagDetails", "Details"))}</button>`);
    });
    if (!$("#viewBody .ox-tagopts")) {
      const ft = S.settings.forecastTag || "";
      parent.insertAdjacentHTML("afterend", `<div class="ox-tagopts"><label class="lbl">${esc(IT("forecastTag", "Forecast tag"))}<select class="ctl sm" data-act-change="ox-forecast-tag"><option value="">${esc(IT("none", "None"))}</option>${allTags().map(x => `<option value="${esc(x)}" ${ft === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label><span class="muted ox-small">${esc(IT("forecastTagHelp", "Open tasks with this tag show in Forecast today (OmniFocus)."))}</span></div>`);
    }
  });
  // Sidebar: workspace switcher, Tags group (favourites first, nesting, counts), perspective order
  const sideTagsOn = () => lpGet("oxSideTags", true) !== false;
  SIDE_AFTER.push(side => {
    try {
      const brand = side.querySelector(".brand"); const pick = wsPickerHTML(); if (brand && pick) brand.insertAdjacentHTML("afterend", `<div class="ox-ws-side">${pick}</div>`);
      // perspectives: saved order, draggable
      const fg = side.querySelector('[data-nav-group="filters"] .nav-items');
      if (fg) {
        const fs = S.settings.filters || []; const ord = id => { const f = fs.find(x => x.id === id); return f && typeof f.order === "number" ? f.order : 1e9; };
        const btns = [...fg.querySelectorAll('.nav[data-route^="filter-"]')];
        if (fs.some(f => typeof f.order === "number")) btns.sort((a, b) => { const fa = fs.find(x => x.id === a.dataset.route.slice(7)) || {}, fb = fs.find(x => x.id === b.dataset.route.slice(7)) || {}; return (fb.favorite ? 1 : 0) - (fa.favorite ? 1 : 0) || ord(a.dataset.route.slice(7)) - ord(b.dataset.route.slice(7)); }).forEach(b => fg.appendChild(b));
        btns.forEach(b => { b.setAttribute("draggable", "true"); b.dataset.oxDrag = "filter:" + b.dataset.route.slice(7); b.dataset.oxDrop = "filter:" + b.dataset.route.slice(7); });
      }
      if (sideTagsOn()) {
        const tree = orderedTags(); const inUse = new Set(); all().forEach(t => (t.tags || []).forEach(x => inUse.add(x)));
        const shown = tree.filter(x => inUse.has(x.tag) || tm(x.tag).fav || tree.some(y => y.depth > x.depth && tm(y.tag).parent === x.tag));
        if (shown.length) {
          const favs = shown.filter(x => tm(x.tag).fav); const cnt = tagCounter(); const nOf = {}; const n = tag => (tag in nOf ? nOf[tag] : (nOf[tag] = cnt(tag)));
          const item = (x, depth) => `<div class="ox-tagnav" style="--depth:${depth}" draggable="true" data-ox-drag="tag:${esc(x.tag)}" data-ox-drop="tag:${esc(x.tag)}">${navBtn(tagRoute(x.tag), "#" + x.tag, tm(x.tag).fav ? "star" : "tag", n(x.tag) || "")}</div>`;
          const inner = (favs.length ? favs.map(x => item(x, 0)).join("") + `<div class="ox-sep"></div>` : "") + shown.map(x => item(x, x.depth)).join("");
          const html = navGroupHTML("ox-tags", IT("tagsNav", "Tags"), inner, `<button data-act="nav" data-route="contexts" aria-label="${esc(IT("tagsManage", "Manage tags"))}" title="${esc(IT("tagsManage", "Manage tags"))}">${ic("edit")}</button>`);
          const before = side.querySelector('[data-nav-group="filters"]') || side.querySelector('[data-nav-group="extras"]') || side.querySelector(".side-foot");
          if (before) before.insertAdjacentHTML("beforebegin", html); else side.insertAdjacentHTML("beforeend", html);
        }
      }
    } catch (e) { console.error(e); }
  });
  // Things tag bar: rows whose project or area carries the chosen tag also match
  AFTER.push(() => {
    const sel = (S.ui.tagBar || {})[S.search ? "search" : curRoute()]; if (!sel) return;
    $$("#viewBody .row.tb-hide[data-id]").forEach(r => { const t = S.tasks[r.dataset.id]; if (t && effectiveTags(t).has(sel)) { r.classList.remove("tb-hide"); const g = r.closest(".group"); if (g) g.classList.remove("tb-hide"); } });
  });
  // Areas: Tags field in the area dialog (Things)
  MODAL_AFTER.push(() => {
    try {
      const f = document.querySelector('#modalWrap form[data-form="pj-area"]');
      if (f && !f.querySelector('[name="oxtags"]')) {
        const a = f.dataset.id ? areaById(f.dataset.id) : null;
        const lab = f.querySelector(".lbl"); const tags = a && Array.isArray(a.tags) ? a.tags : [];
        const field = `<label class="lbl">${esc(IT("areaTags", "Tags"))}<input class="ctl" name="oxtags" value="${esc(tags.map(x => "#" + x).join(" "))}" placeholder="${esc(IT("areaTagsPh", "#home #health"))}" aria-label="${esc(IT("areaTagsLabel", "Area tags"))}"><span class="sub muted ox-small">${esc(IT("areaTagsSub", "Tasks in this area and its projects match these tags in tag lists and tag filters."))}</span></label>`;
        if (lab) lab.insertAdjacentHTML("afterend", field);
        if (a && multi()) f.querySelector(".row-btns").insertAdjacentHTML("beforebegin", moveSelHTML("area", a.id, wsOf(a)));
      }
    } catch (e) { console.error(e); }
  });
  const parseTagList = s => [...new Set(String(s || "").split(/[\s,]+/).map(x => x.trim().replace(/^[#+]/, "").toLowerCase()).filter(Boolean))].slice(0, 30);
  if (ACT["form:pj-area"]) Layers.add("act:form:pj-area", (args, inner) => {
    const form = args[0]; const tags = form.oxtags ? parseTagList(form.oxtags.value) : null; const id = form.dataset.id; const before = new Set((S.settings.areas || []).map(a => a.id));
    const r = inner(args);
    if (tags) { const a = id ? areaById(id) : (S.settings.areas || []).find(x => !before.has(x.id)); if (a) { a.tags = tags; a.updatedAt = Date.now(); tags.forEach(ensureTag); saveSettings(); } }
    return r;
  });
  ROW_META.push(t => { // inherited tags show as faint chips
    const own0 = new Set(t.tags || []); const inh = [...effectiveTags(t)].filter(x => !own0.has(x)); if (!inh.length) return "";
    return inh.map(x => `<span class="m-label ox-inh" title="${esc(IT("tagInherited", "From the project or area"))}" style="color:${esc(tagInk(x))}">#${esc(x)}</span>`).join("");
  });

  /* 4. Forecast tag (OmniFocus): tasks with the tag show in Forecast today */
  // Only available actions (OmniFocus): a deferred action (own start later, or a deferred project) or one later in a sequence stays out.
  const forecastTagged = T => {
    const g = S.settings.forecastTag; if (!g) return [];
    const later = Engine.laterMap(S.projects, all()); const now = typeof nowStr === "function" ? nowStr() : T;
    const deferred = t => !!t.start && (t.start.length > 10 ? t.start > now : t.start > T);
    return heldOut(areaFiltered(all()).filter(t => isOpen(t) && t.status !== "reference" && t.status !== "someday" && tagHas(t, g) && !deferred(t) && !later.has(t.id) && !(later.deferred && later.deferred.has(t.id))));
  };
  Pipes.add("forecast", F => {
    const day = F.day;
    return Object.assign({}, F, { day: d => { const x = day(d); if (d === F.T && S.settings.forecastTag) { const have = new Set([...x.due, ...x.planned, ...x.defer].map(t => t.id)); x.planned = x.planned.concat(forecastTagged(F.T).filter(t => !have.has(t.id))); } return x; } });
  });
  ACT["ox-forecast-tag"] = el => { S.settings.forecastTag = el.value || ""; saveSettings(); };
  SETTINGS_SECTIONS.push({ id: "ox-forecast", title: () => IT("forecastTag", "Forecast tag"), html: () => {
    const ft = S.settings.forecastTag || "";
    return `<div class="fl-grid"><label class="lbl">${esc(IT("forecastTag", "Forecast tag"))}<select class="ctl" data-act-change="ox-forecast-tag"><option value="">${esc(IT("none", "None"))}</option>${allTags().map(x => `<option value="${esc(x)}" ${ft === x ? "selected" : ""}>#${esc(x)}</option>`).join("")}</select></label></div><p class="muted ox-small">${esc(IT("forecastTagHelp", "Open tasks with this tag show in Forecast today (OmniFocus)."))}</p>`;
  } });
  /* Places on tags and the Nearby list (G14, OmniFocus 9): js/projects/places.js, the "places" Lazy group (Features → Nearby,
     featPlaces, off by default); here only its switch, sidebar entry, route and the Place… button of the tag details above. */
  Lazy.group("places", { files: ["js/projects/places.js"], key: "featPlaces", def: () => false, kb: 14, area: "projects",
    label: () => LX("lzf.places", "Nearby (places on tags)"), help: () => LX("lzf.placesH", "While Trellis is open, list the available tasks whose tag has a place near you. Your location stays on this device.") });
  ICONS.plc = '<path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>';
  ROUTES.push(r => (r === "nearby" ? { kind: "plc-near", title: LX("plc.nav", "Nearby"), noQuickAdd: true } : null));
  Lazy.nav("places", { group: "extras", route: "nearby", label: () => LX("plc.nav", "Nearby"), icon: "plc" });
  Lazy.body("places", "plc-near"); Lazy.act("places", "plc-edit");
  Object.assign(OrgWs._h, { moveTag, setTagMeta, tagMeta });

  addStyle(`
  .ox-tagrow{gap:6px;flex-wrap:wrap;padding-left:calc(var(--d,0) * 18px)}.ox-tagdesc{font-size:12px;max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ox-grip{cursor:grab;color:var(--muted);user-select:none;padding:0 2px}.ox-fav.on{color:var(--accent)}.ox-over{outline:2px dashed var(--accent);outline-offset:-2px}
  .ox-tagopts{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}
  .ox-tagnav{padding-left:calc(var(--depth,0) * 14px)}.ox-tagnav .nav{width:100%}.ox-sep{height:1px;background:var(--line);margin:4px 10px}
  .m-label.ox-inh{opacity:.65;font-style:italic}
  `);
})();
