/* The global graph of every object (object-model wave, item 4; prefix om) for js/notes/zettel.js mode "all" (route graph): nodes
 * are pages, tasks, projects (and optionally files); edges are body links and mentions, relation-property links (dashed), task
 * relations and collection membership; settings: titles, icons, relations, files, cluster by type, unlinked objects, kinds,
 * types, local depth. Part of the object-model UI: js/objects/objects-ui.js loads first and OM.ui() loads this file with it, on
 * first use. The settings bar is built with the html tag. Tests: test/objects.smoke.js, test/sw-cache.smoke.js,
 * test/html-tag.smoke.js (HT-81). */
"use strict";
(() => {
  const U = OMUI;
  const { M, IT, kindLabel } = U.h;
  const { html } = HtmlTag; // js/core/html-tag.js, which js/objects/objects.js loads before the objects UI

  /* ================================================================ the global graph (js/notes/zettel.js mode "all") */
  const PAL = ["#2C6A55", "#3570C6", "#8E5BB5", "#C2477A", "#CF3E33", "#DA7B12", "#2A9D8F", "#6D6875", "#4361EE", "#B5838D"];
  const colOfType = id => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return PAL[h % PAL.length]; };
  /** When an object was made (0: not known), for the graph's time-lapse (js/notes/graph-timelapse.js); a file counts as its owner. */
  const madeAt = rw => +(rw.rec.createdAt || rw.rec.created) || 0;
  /** The global graph's nodes and edges for the settings u (kinds, hidden types, files, relations, unlinked objects, local depth around a focus): body links and mentions, relation properties, task relations, collection membership. @param {object} u graph settings */
  function objGraph(u) {
    const kinds = Object.assign({ pages: true, tasks: true, projects: true }, u.kinds || {}); const hidden = u.hideTypes || {};
    let rows = OM.objects().filter(rw => kinds[rw.coll] !== false && !hidden[OM.typeIdOf(rw.rec, rw.coll)]);
    if (u.only && U.owner) { const o = U.owner(u.only); if (o) { const ids = new Set(U.viewRows(o, U.curView(o)).map(r => r.id)); rows = rows.filter(rw => ids.has(rw.id)); } }
    const ids = new Set(rows.map(r => r.id)); const objProps = OM.props().filter(f => f.type === "object" || f.type === "relation").map(f => f.id);
    const adj = new Map(rows.map(r => [r.id, new Set()])); const E = []; const seen = new Set();
    const link = (a, b, rel) => { if (a === b || !ids.has(a) || !ids.has(b)) return; const k = a < b ? a + "|" + b : b + "|" + a; if (seen.has(k + rel)) return; seen.add(k + rel); E.push([a, b, rel]); adj.get(a).add(b); adj.get(b).add(a); };
    rows.forEach(rw => {
      const r = rw.rec; M.links(rw.coll === "tasks" ? r.notes : r.body).forEach(id => link(rw.id, id, false));
      if (u.rels !== false) { objProps.forEach(p => { const v = (r.cf || {})[p]; if (Array.isArray(v)) v.forEach(id => link(rw.id, id, true)); }); (r.relations || []).forEach(x => link(rw.id, x.taskId, true)); if (r.otype === "collection") (r.members || []).forEach(id => link(rw.id, id, true)); if (rw.coll === "tasks" && r.projectId) link(rw.id, r.projectId, true); }
    });
    let keep = ids;
    const q = String(u.q || "").trim().toLowerCase(); if (q) keep = new Set(rows.filter(rw => OM.title(rw).toLowerCase().includes(q) || rw.id === u.center).map(r => r.id));
    if (u.center && ids.has(u.center)) { const near = new Set([u.center]); let fr = [u.center]; for (let d = 0; d < Math.max(1, Math.min(5, Math.round(+u.depth) || 1)); d++) { const nx = []; fr.forEach(id => adj.get(id).forEach(o => { if (!near.has(o) && keep.has(o)) { near.add(o); nx.push(o); } })); fr = nx; } keep = near; }
    if (u.orphans === false) keep = new Set([...keep].filter(id => [...adj.get(id)].some(o => keep.has(o))));
    const list = rows.filter(rw => keep.has(rw.id)); const at = new Map(list.map((rw, i) => [rw.id, i]));
    const nodes = list.map(rw => { const tid = OM.typeIdOf(rw.rec, rw.coll); const ic0 = OM.icon(rw); return { p: { id: rw.id, title: OM.title(rw), createdAt: madeAt(rw) }, deg: 0, color: colOfType(tid), icon: /^img:/.test(ic0) ? "" : ic0, route: OM.route(rw), tid }; });
    const edges = [], rel = [], bi = [];
    E.forEach(([a, b, r]) => { if (at.has(a) && at.has(b)) { edges.push([at.get(a), at.get(b)]); rel.push(r); bi.push(false); nodes[at.get(a)].deg++; nodes[at.get(b)].deg++; } });
    if (u.files) list.forEach((rw, i) => (rw.rec.attachments || []).slice(0, 20).forEach(a => { nodes.push({ p: { id: "f:" + a.id, title: a.name || LX("afe.slash.file", "File"), createdAt: madeAt(rw) }, deg: 1, color: "#8A8F98", icon: "📎", route: OM.route(rw) }); edges.push([i, nodes.length - 1]); rel.push(false); bi.push(false); }));
    if (u.cluster) { const hubs = new Map(); nodes.slice().forEach((n, i) => { if (!n.tid) return; if (!hubs.has(n.tid)) { hubs.set(n.tid, nodes.length); nodes.push({ p: { id: "hub:" + n.tid, title: "" }, deg: 0, color: "transparent", hub: true }); } edges.push([i, hubs.get(n.tid)]); rel.push(false); bi.push(false); }); }
    return { nodes, edges, bi, rel, center: u.center && at.has(u.center) ? u.center : null };
  }
  /** The global graph's settings bar: switches for titles, icons, relations, files, clustering and unlinked objects, kinds and types, and the local depth. @param {object} u graph settings */
  function objGraphBar(u) {
    const tb = (k, l) => html`<label class="zk-gt"><input type="checkbox" data-act-change="om-g" data-k="${k}" ${u[k] === false || (u[k] !== true && ["icons", "files", "cluster"].includes(k)) ? "" : "checked"}>${l}</label>`;
    const kinds = Object.assign({ pages: true, tasks: true, projects: true }, u.kinds || {});
    const types = OM.types().filter(t => t.id !== "epic");
    const c = u.center && OM.row(u.center);
    return String(html`<div class="zk-gbar om-gbar">${["pages", "tasks", "projects"].map(k => html`<label class="zk-gt"><input type="checkbox" data-act-change="om-g-kind" data-k="${k}" ${kinds[k] !== false ? "checked" : ""}>${kindLabel(k)}</label>`)}
      <label class="zk-gl">${LX("dx.pub.colType", "Type")}<select class="ctl sm" data-act-change="om-g-type" aria-label="${IT("hideType", "Show or hide a type")}"><option value="">${IT("allTypes", "All types")}</option>${types.map(t => html`<option value="${t.id}">${(u.hideTypes || {})[t.id] ? "☐" : "☑"} ${t.icon + " " + t.name}</option>`)}</select></label>
      ${tb("titles", IT("g.titles", "Titles"))}${tb("icons", IT("g.icons", "Icons"))}${tb("rels", LX("plx.f.relations", "Relations"))}${tb("files", IT("g.files", "Files"))}${tb("cluster", IT("g.cluster", "Cluster by type"))}${tb("orphans", IT("g.orphans", "Unlinked objects"))}
      <input type="search" class="ctl sm zk-gq" data-zk-gq value="${u.q || ""}" placeholder="${IT("g.filter", "Filter objects")}" aria-label="${IT("g.filter", "Filter objects")}">
      ${c ? html`<label class="zk-gl">${LX("zk.depth", "Depth")}<select class="ctl sm" data-act-change="zk-g-depth">${[1, 2, 3, 4, 5].map(d => html`<option value="${d}" ${(Math.round(+u.depth) || 1) === d ? "selected" : ""}>${d}</option>`)}</select></label><span class="chip">${LX("zk.localOf", "Local graph of {title}", { title: OM.title(c) })}</span><button type="button" class="btn sm" data-act="zk-g-global">${LX("zk.global", "Global graph")}</button>` : ""}
      ${u.only ? html`<span class="chip">${IT("onlyView", "Objects of one view")}</span><button type="button" class="btn sm" data-act="om-g-all">${IT("showAll", "Show all")}</button>` : ""}
      <span class="zk-gzoom"><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="1.25" aria-label="${LX("zk.zoomIn", "Zoom in")}">+</button><button type="button" class="icon-btn sm" data-act="zk-g-zoom" data-v="0.8" aria-label="${LX("zk.zoomOut", "Zoom out")}">−</button><button type="button" class="btn sm" data-act="zk-g-fit">${LX("zk.fit", "Fit")}</button></span></div>`); // a string: js/notes/zettel-views.js puts it in its page
  }
  const gU = () => (S.ui.omG = S.ui.omG || {});
  Object.assign(ACT, {
    "om-g": el => { gU()[el.dataset.k] = !!el.checked; renderBody(); },
    "om-g-kind": el => { const u = gU(); u.kinds = Object.assign({}, u.kinds, { [el.dataset.k]: !!el.checked }); renderBody(); },
    "om-g-type": el => { const u = gU(); if (!el.value) u.hideTypes = {}; else u.hideTypes = Object.assign({}, u.hideTypes, { [el.value]: !(u.hideTypes || {})[el.value] }); renderBody(); },
    "om-g-all": () => { gU().only = null; renderBody(); },
  });
  try { ZK.objGraph = objGraph; ZK.objGraphBar = objGraphBar; } catch (e) { /* no graph */ }

  U.objGraph = objGraph;

})();
