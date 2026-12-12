/* OmniFocus plug-in API: folders, tag hierarchy, perspective rules (PLUGIN_BOOT; prefix w6d). Loads lazily (lazy, loaded by
 * js/integrations/plugins.js Lazy.group("plugins")), not at start-up.
 * Registers: PLUGIN_BOOT. Tests: test/wave6-data.smoke.js. */
"use strict";
(() => {
  if (!window.W6D) return;
  const W = W6D;

  /* ======================================================================
     4. OMNIFOCUS PLUG-IN API: folders, tag hierarchy, perspective rules
     ====================================================================== */
  const txt = (v, n) => String(v == null ? "" : v).slice(0, n);
  const areasL = () => visibleAreas().filter(a => a && !a.deleted && !a.deletedAt);
  const colorOk = c => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c);
  const tagMetaOf = () => (S.settings.tagMeta && typeof S.settings.tagMeta === "object" ? S.settings.tagMeta : {});
  const tagsAll = () => (typeof allTags === "function" ? allTags({ withDropped: true }) : []);
  const tagName = v => txt(v, 80).replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, "-");
  /** Perspective rules (OmniFocus-style) → a Mindwtr-dialect filter query. {match: "all"|"any", rules: [{field, value, op?, not?}]} */
  const RULE_FIELDS = { tag: "tag", context: "context", status: "status", project: "project", area: "area", due: "due", start: "start" };
  const RULE_STATUS = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
  /** A plug-in's perspective rules {match, rules: [{field, op, value}]} → a filter query; throws a readable message on a bad rule. */
  function rulesToQuery(spec) {
    if (!spec || typeof spec !== "object" || !Array.isArray(spec.rules) || !spec.rules.length) throw new Error("rules needs at least one rule");
    const match = spec.match === "any" ? "any" : "all";
    const parts = spec.rules.slice(0, 20).map((r, i) => {
      const f = r && RULE_FIELDS[r.field]; if (!f) throw new Error(`rule ${i + 1}: field must be one of ${Object.keys(RULE_FIELDS).join(", ")}`);
      let v = txt(r.value, 120).trim(); if (!v) throw new Error(`rule ${i + 1}: value is required`);
      if (f === "status" && !RULE_STATUS.includes(v.toLowerCase())) throw new Error(`rule ${i + 1}: unknown status`);
      if (f === "due" || f === "start") { const op = ["<", "<=", ">", ">=", "="].includes(r.op) ? r.op : "<="; if (!/^(today|tomorrow|yesterday|\d+[dwmy]|\d{4}-\d{2}-\d{2})$/i.test(v)) throw new Error(`rule ${i + 1}: date must be today, tomorrow, 3d, 2w or YYYY-MM-DD`); v = (op === "=" ? "" : op) + v; }
      else if (f === "tag") v = tagName(v);
      else if (f === "context") v = v.replace(/^@/, "");
      if (/\s/.test(v)) v = `"${v.replace(/"/g, "")}"`;
      return `${r.not ? "-" : ""}${f}:${v}`;
    });
    return { match, query: parts.join(match === "any" ? " OR " : " ") };
  }
  W.rulesToQuery = rulesToQuery;
  /** Check that a filter query compiles; throws a readable message otherwise. → the query */
  const checkQuery = q => { let c; try { c = compileFilter(q); } catch (e) { throw new Error("the query is not valid"); } if (c && c.errors && c.errors.length) throw new Error("the query is not valid: " + String(c.errors[0]).slice(0, 160)); };
  const persp = id => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); return f; };
  /** A folder (area) as plug-ins see it: id, name, colour and its projects. */
  const folderOut = a => ({ id: a.id, name: a.name, color: a.color || null, kind: "folder", projects: Object.values(S.projects).filter(p => !p.deletedAt && p.areaId === a.id).map(p => ({ id: p.id, name: p.name, status: p.status, parentId: p.parentId || null })) });
  const API_6 = {
    "folders.list": () => areasL().map(folderOut),
    "folders.add": ([f], r) => {
      const name = txt(f && f.name, 120).trim(); if (!name) throw new Error("name is required"); if (++r.adds > 100) throw new Error("too many new items from one plug-in");
      if (areasL().some(a => a.name.toLowerCase() === name.toLowerCase())) throw new Error("a folder with that name exists");
      const a = { id: newId(), name, color: colorOk(f.color) ? f.color : null }; S.settings.areas = (S.settings.areas || []).concat(a); saveSettings(); return folderOut(a);
    },
    "folders.update": ([id, f]) => {
      const a = areasL().find(x => x.id === id); if (!a) throw new Error("folder not found"); f = f || {};
      if (f.name !== undefined) { const n = txt(f.name, 120).trim(); if (!n) throw new Error("name must be text"); a.name = n; }
      if (f.color !== undefined) { if (f.color !== null && !colorOk(f.color)) throw new Error("color must be #rrggbb"); a.color = f.color; }
      S.settings.areas = (S.settings.areas || []).slice(); saveSettings(); return folderOut(a);
    },
    "folders.move": ([projectId, folderId], r) => {
      const p = Object.prototype.hasOwnProperty.call(S.projects, projectId) && S.projects[projectId]; if (!p || p.deletedAt) throw new Error("project not found");
      if (folderId != null && !areasL().some(a => a.id === folderId)) throw new Error("folder not found");
      p.areaId = folderId || null; if (typeof saveProject === "function") saveProject(p); return { id: p.id, folderId: p.areaId };
    },
    "tags.tree": () => { const m = tagMetaOf(); const list = typeof OrgX !== "undefined" && OrgX.tagTree ? OrgX.tagTree(tagsAll(), m, S.settings.tagOrder || []) : tagsAll().map(t => ({ tag: t, depth: 0 })); return list.map(x => ({ name: x.tag, depth: x.depth, parent: (m[x.tag] && m[x.tag].parent && tagsAll().includes(m[x.tag].parent)) ? m[x.tag].parent : null })); },
    "tags.setParent": ([tag, parent]) => {
      const t = tagName(tag), p = parent == null || parent === "" ? null : tagName(parent); const known = tagsAll();
      if (!t || !known.includes(t)) throw new Error("tag not found"); if (p && !known.includes(p)) throw new Error("parent tag not found");
      if (p === t) throw new Error("a tag can't be its own parent");
      const m = Object.assign({}, tagMetaOf()); for (let q = p, n = 0; q && n < 100; q = m[q] && m[q].parent, n++) if (q === t) throw new Error("that would put the tag inside itself");
      const cur = Object.assign({}, m[t] || {}, { updatedAt: Date.now() }); if (p) cur.parent = p; else delete cur.parent;
      if (Object.keys(cur).length <= 1) delete m[t]; else m[t] = cur; S.settings.tagMeta = m; saveSettings(); return { name: t, parent: p };
    },
    "perspectives.rules": ([id]) => { const f = persp(id); return f.rules ? JSON.parse(JSON.stringify(f.rules)) : null; },
    "perspectives.update": ([id, ch]) => {
      const f = persp(id); ch = ch || {}; const next = Object.assign({}, f);
      if (ch.name !== undefined) { const n = txt(ch.name, 80).trim(); if (!n) throw new Error("name must be text"); next.name = n; }
      if (ch.rules !== undefined) { const r = rulesToQuery(ch.rules); checkQuery(r.query); next.query = r.query; next.rules = { match: r.match, rules: ch.rules.rules.slice(0, 20).map(x => ({ field: x.field, value: txt(x.value, 120), op: x.op || undefined, not: !!x.not || undefined })) }; }
      else if (ch.query !== undefined) { const q = txt(ch.query, 1000); checkQuery(q); next.query = q; delete next.rules; }
      next.updatedAt = Date.now();
      S.settings.filters = (S.settings.filters || []).map(x => (x.id === id ? next : x)); saveSettings();
      return { id, name: next.name, query: next.query, rules: next.rules || null };
    },
    "perspectives.remove": ([id]) => { persp(id); S.settings.filters = (S.settings.filters || []).filter(x => x.id !== id); saveSettings(); return true; },
  };
  W.API_6 = API_6;
  if (window.OrgPlugins && window.OrgPlugins.API) Object.assign(window.OrgPlugins.API, API_6);
  const BOOT6 = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="w6"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;t.folders={list:function(){return c("folders.list",[])},add:function(f){return c("folders.add",[f])},update:function(id,f){return c("folders.update",[id,f])},move:function(pid,fid){return c("folders.move",[pid,fid==null?null:fid])}};
t.tags=t.tags||{};t.tags.tree=function(){return c("tags.tree",[])};t.tags.setParent=function(a,b){return c("tags.setParent",[a,b==null?null:b])};
t.perspectives=t.perspectives||{};t.perspectives.rules=function(id){return c("perspectives.rules",[id])};t.perspectives.update=function(id,f){return c("perspectives.update",[id,f])};t.perspectives.remove=function(id){return c("perspectives.remove",[id])};})();`;
  PLUGIN_BOOT.push(BOOT6);
})();
