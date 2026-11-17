/* Trellis wave-6 data, sync and integration fixes from the round-4 audits (docs/benchmarks/FULL-*.md). Clean-room:
 * behaviour from the products' public docs (Mindwtr docs only, AGPL: no code), Todoist, OmniFocus (Omni Automation)
 * and Microsoft Graph public documentation. Test ids W6D-xx (test/wave6-data.smoke.js) and W6S-xx
 * (server/test/wave6-data.test.js).
 *   1. Integration-fed projects (Outlook flagged email, issue sources, Planner/To Do, calendar imports, Obsidian watch,
 *      Jira) never get Mindwtr's "What's the next action?" prompt: their tasks come from elsewhere.
 *   2. Calendar URL subscriptions whose hosts block browser CORS: window.icsFetchText (used by js/views-extra.js) tries
 *      the browser first, then the desktop shell (Tauri command fetch_ics), then the user's Trellis Sync server
 *      (GET /v1/fetch-ics, SSRF-safe, server/src/fetch-ics.js).
 *   3. Microsoft Planner: default plan + bucket per Planner source (Settings → Integrations) so tasks created in Trellis
 *      are created in Planner and deletions go there too (GX.SOURCES.planner.create / remove / pushFor).
 *   4. OmniFocus plug-in API: folders (areas: list / add / update / move projects), tag hierarchy (tree / setParent),
 *      perspective rules (rules / update / remove) — same sandbox and checked-call model as js/org-extra.js.
 *   5. Mindwtr A19: a separate banner while syncing over plain HTTP, dismissible per destination (server address).
 * Elsewhere (targeted fixes where the bugs lived): js/wave5-big.js per-task zone for planned dates (Todoist 20) and
 * Obsidian watch keeps #tags in titles (Mindwtr 247, js/io-extra.js keepTags); js/wave5-data.js karma counts passed
 * planned dates (Todoist 89) and the e-mail form keeps ticked boxes (VK-D04); js/parse.js bare weekday abbreviations in
 * the Todoist style (Todoist 2); js/integrations-extra.js OneDrive downloadUrl reads and Planner create;
 * desktop/src-tauri fetch_ics; server /v1/fetch-ics and Planner plan/bucket in server/src/integrations.js. */
"use strict";
const Wave6Data = (() => {
  if (typeof window === "undefined" || typeof S === "undefined" || typeof ACT === "undefined") return {};
  const IT = (k, fb, v) => (typeof LX === "function" ? LX("w6d." + k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  const W = window.W6D = { msg: {}, busy: {}, icsVia: {}, planner: {}, calls: [] };
  const META = () => (typeof TrellisStorage !== "undefined" && TrellisStorage.meta ? TrellisStorage.meta : { get: (k, d) => { try { const v = JSON.parse(localStorage.getItem("w6d-" + k) || "null"); return v == null ? d : v; } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem("w6d-" + k, JSON.stringify(v)); } catch (e) {} } });
  const refresh = () => { if (typeof window.refreshSettings === "function") window.refreshSettings(); else if (typeof renderBody === "function") renderBody(); };
  const say = (k, msg, kind = "") => { W.msg[k] = msg ? { msg, kind } : null; refresh(); };
  const msgHTML = k => { const m = W.msg[k]; return m && m.msg ? `<p class="px-msg ${m.kind || ""} w6d-msg" role="status" data-w6d-msg="${esc(k)}">${esc(m.msg)}</p>` : ""; };
  const cat = (id, c) => { if (typeof window.SETTINGS_CATEGORY_OF === "object" && window.SETTINGS_CATEGORY_OF) window.SETTINGS_CATEGORY_OF[id] = c; };
  const liveTasks = () => (typeof all === "function" ? all() : Object.values(S.tasks)).filter(t => t && !t.deletedAt);

  /* ======================================================================
     1. NO NEXT-ACTION PROMPT FOR PROJECTS FED BY AN INTEGRATION
     ====================================================================== */
  const sources = () => { try { return (window.GXUI && GXUI.srcList ? GXUI.srcList() : META().get("gxSources", [])) || []; } catch (e) { return []; } };
  /** A task that a live integration keeps in step (not a one-time import). */
  const liveLinked = t => !!(t && (t.gxCal || t.obsVault || (t.ext && (t.ext.source || t.ext.syncedAt || ["jira", "openproject"].includes(t.ext.system)))));
  function fedByIntegration(p) {
    if (!p) return false;
    if (p.gxCalSync || p.integration) return true;
    const cal = S.settings.gxCal || {}; if (cal.importProjectId && cal.importProjectId === p.id) return true;
    const name = String(p.name || "").trim().toLowerCase();
    if (name && sources().some(s => { const def = typeof GX !== "undefined" && GX.SOURCES ? GX.SOURCES[s.type] : null; return String(s.projectName || (def && def.label) || "").trim().toLowerCase() === name; })) return true;
    return Object.values(S.tasks).some(t => t && !t.deletedAt && t.projectId === p.id && liveLinked(t));
  }
  W.fedByIntegration = fedByIntegration;
  if (typeof window.nextActionPrompt === "function") {
    const o = window.nextActionPrompt;
    window.nextActionPrompt = function (p) { if (fedByIntegration(p)) { W.skippedPrompt = (W.skippedPrompt || 0) + 1; return; } return o.apply(this, arguments); };
  }

  /* ======================================================================
     2. CALENDAR FEEDS WITHOUT CORS: browser → desktop shell → the user's sync server
     ====================================================================== */
  const tauriInvoke = () => { const t = window.__TAURI__; const inv = t && ((t.core && t.core.invoke) || t.invoke || (t.tauri && t.tauri.invoke)); return typeof inv === "function" ? inv.bind(t.core || t.tauri || t) : null; };
  /** The user's Trellis Sync server {base, token}: the web page's direct provider, else the apps' self-hosted provider. */
  async function syncServer() {
    try { const c = META().get("w5dServer", {}) || {}; const base = String(c.url || "").trim().replace(/\/+$/, ""); if (base && c.token && /^https?:\/\//i.test(base)) return { base, token: c.token }; } catch (e) {}
    try {
      if (typeof TrellisPlatform !== "undefined" && TrellisPlatform.config) {
        const base = String(((TrellisPlatform.config().sync || {}).selfhosted || {}).url || "").trim().replace(/\/+$/, "");
        const token = base && TrellisPlatform.secrets ? await TrellisPlatform.secrets.get("selfhosted-token") : null;
        if (base && token) return { base, token };
      }
    } catch (e) {}
    return null;
  }
  W.syncServer = syncServer;
  const ACCEPT = { Accept: "text/calendar, text/plain, */*" };
  async function icsFetchText(url, feed) {
    const id = feed && feed.id; const via = v => { if (id) W.icsVia[id] = v; W.lastIcsVia = v; };
    let firstErr = null;
    try {
      const r = await (W.fetch || fetch)(url, { headers: ACCEPT });
      if (!r.ok) throw Object.assign(new Error("HTTP " + r.status), { http: true });
      const text = await r.text(); via("browser"); return text;
    } catch (e) { if (e && e.http) throw e; firstErr = e; } // network / CORS failure: try the other paths
    const inv = tauriInvoke();
    if (inv) {
      try { const text = await inv("fetch_ics", { url }); if (typeof text === "string") { via("desktop"); return text; } }
      catch (e) { throw new Error(IT("icsDesktopErr", "The desktop app couldn't download the calendar: {msg}", { msg: String((e && e.message) || e).slice(0, 160) })); }
    }
    const srv = await syncServer();
    if (srv) {
      let r;
      try { r = await (W.fetch || fetch)(`${srv.base}/v1/fetch-ics?url=${encodeURIComponent(url)}`, { headers: Object.assign({ Authorization: "Bearer " + srv.token }, ACCEPT) }); }
      catch (e) { throw new Error(IT("icsServerDown", "This page couldn't download the calendar, and your Trellis Sync server couldn't be reached either. Download the .ics file and use Import .ics file instead.")); }
      if (r.ok) { via("server"); return r.text(); }
      let msg = ""; try { msg = ((await r.json()) || {}).error || ""; } catch (e) {}
      throw new Error(r.status === 404 && !msg ? IT("icsServerOld", "Your Trellis Sync server can't fetch calendars yet (update it), so this calendar can't be loaded here.") : IT("icsServerErr", "Your Trellis Sync server couldn't fetch the calendar: {msg}", { msg: (msg || "HTTP " + r.status).slice(0, 160) }));
    }
    throw firstErr || new Error("network error");
  }
  window.icsFetchText = icsFetchText;
  W.icsFetchText = icsFetchText;

  /* ======================================================================
     3. MICROSOFT PLANNER: default plan + bucket (new tasks are created in Planner)
     ====================================================================== */
  const plannerDef = () => (typeof GX !== "undefined" && GX.SOURCES && GX.SOURCES.planner) || null;
  const graphOpts = () => ({ fetch: (window.GXUI && GXUI.net && GXUI.net()) || (typeof fetch === "function" ? fetch.bind(window) : null), auth: window.GXUI && GXUI.authFor ? GXUI.authFor("gxMs", "microsoft") : null });
  const graphP = src => { const a = window.GXUI && GXUI.acct ? GXUI.acct("gxMs") : {}; return Object.assign({}, src, a.graphBase ? { graphBase: a.graphBase } : {}); };
  const saveSrc = (id, patch) => { if (!window.GXUI || !GXUI.srcSave) return; GXUI.srcSave(GXUI.srcList().map(s => (s.id === id ? Object.assign(s, patch, { sentToServer: false }) : s))); };
  const errMsg = e => String((e && (e.message || e.code)) || e || "error").slice(0, 200);
  async function loadPlans(id) {
    const src = sources().find(s => s.id === id); const def = plannerDef(); if (!src || !def || !def.plans) return;
    W.busy.planner = true; refresh();
    try { const o = graphOpts(); const plans = await def.plans(graphP(src), o); W.planner[id] = Object.assign({}, W.planner[id], { plans }); if (src.planId) await loadBuckets(id, src.planId, true); say("planner", plans.length ? "" : IT("plNoPlans", "No Planner plans found for this account."), plans.length ? "" : "err"); }
    catch (e) { say("planner", IT("plErr", "Microsoft Planner reported a problem: {msg}", { msg: errMsg(e) }), "err"); }
    finally { W.busy.planner = false; refresh(); }
  }
  async function loadBuckets(id, planId, quiet) {
    const src = sources().find(s => s.id === id); const def = plannerDef(); if (!src || !def || !def.buckets || !planId) return;
    try { const buckets = await def.buckets(graphP(src), planId, graphOpts()); W.planner[id] = Object.assign({}, W.planner[id], { buckets, bucketsFor: planId }); }
    catch (e) { if (!quiet) say("planner", IT("plErr", "Microsoft Planner reported a problem: {msg}", { msg: errMsg(e) }), "err"); }
    refresh();
  }
  W.loadPlans = loadPlans; W.loadBuckets = loadBuckets;
  function plannerHTML() {
    const list = sources().filter(s => s.type === "planner");
    if (!list.length) return `<p class="muted">${esc(IT("plNone", "Add a Microsoft Planner source above (Task sources) to choose where new tasks go."))}</p>`;
    return `<p class="muted w6d-note">${esc(IT("plNote", "Pick a plan (and bucket) for each Planner source. Tasks you add to the source's project in Trellis are then created in that plan, and tasks you delete are deleted in Planner; edits and completions already flow both ways."))}</p>` + list.map(s => {
      const st = W.planner[s.id] || {}; const plans = st.plans || (s.planId ? [{ id: s.planId, title: s.planTitle || s.planId }] : []);
      const buckets = st.bucketsFor === s.planId && st.buckets ? st.buckets : (s.bucketId ? [{ id: s.bucketId, name: s.bucketName || s.bucketId }] : []);
      return `<div class="card w6d-pl" data-src="${esc(s.id)}"><div class="hstack"><b>${esc(s.projectName || "Microsoft Planner")}</b><span class="sp"></span><button type="button" class="btn sm" data-act="w6d-pl-load" data-v="${esc(s.id)}" ${W.busy.planner ? "disabled" : ""}>${esc(W.busy.planner ? IT("plLoading", "Loading…") : IT("plLoad", "Load plans"))}</button></div>
        <div class="fl-grid"><label>${esc(IT("plPlan", "Plan for new tasks"))}<select class="ctl" data-act-change="w6d-pl-plan" data-v="${esc(s.id)}"><option value="">${esc(IT("plNoPlan", "None: new tasks stay in Trellis"))}</option>${plans.map(p => `<option value="${esc(p.id)}" ${p.id === s.planId ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>
        <label>${esc(IT("plBucket", "Bucket"))}<select class="ctl" data-act-change="w6d-pl-bucket" data-v="${esc(s.id)}" ${s.planId ? "" : "disabled"}><option value="">${esc(IT("plAnyBucket", "Planner's default bucket"))}</option>${buckets.map(b => `<option value="${esc(b.id)}" ${b.id === s.bucketId ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label></div>
        ${s.planId ? `<p class="muted w6d-small">${esc(IT("plOn", "Two-way: new and deleted tasks in “{project}” go to Planner on the next sync.", { project: s.projectName || "Microsoft Planner" }))}</p>` : ""}</div>`;
    }).join("") + msgHTML("planner");
  }
  cat("w6d-planner", "integrations");
  SETTINGS_SECTIONS.push({ id: "w6d-planner", title: () => IT("plTitle", "Microsoft Planner: new tasks"), html: plannerHTML });
  ACT["w6d-pl-load"] = el => loadPlans(el.dataset.v);
  ACT["w6d-pl-plan"] = el => {
    const id = el.dataset.v; const st = W.planner[id] || {}; const p = (st.plans || []).find(x => x.id === el.value);
    // Creating tasks there is a write to Planner, so the source's write-back switch turns on with it.
    saveSrc(id, el.value ? { planId: el.value, planTitle: p ? p.title : "", bucketId: "", bucketName: "", writeBack: true } : { planId: "", planTitle: "", bucketId: "", bucketName: "" });
    if (el.value) loadBuckets(id, el.value); else refresh();
  };
  ACT["w6d-pl-bucket"] = el => { const id = el.dataset.v; const st = W.planner[id] || {}; const b = (st.buckets || []).find(x => x.id === el.value); saveSrc(id, { bucketId: el.value, bucketName: b ? b.name : "" }); refresh(); };

  /* ======================================================================
     4. OMNIFOCUS PLUG-IN API: folders, tag hierarchy, perspective rules
     ====================================================================== */
  const txt = (v, n) => String(v == null ? "" : v).slice(0, n);
  const areasL = () => (S.settings.areas || []).filter(a => a && !a.deleted && !a.deletedAt);
  const colorOk = c => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c);
  const tagMetaOf = () => (S.settings.tagMeta && typeof S.settings.tagMeta === "object" ? S.settings.tagMeta : {});
  const tagsAll = () => (typeof allTags === "function" ? allTags({ withDropped: true }) : []);
  const tagName = v => txt(v, 80).replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, "-");
  /** Perspective rules (OmniFocus-style) → a Mindwtr-dialect filter query. {match: "all"|"any", rules: [{field, value, op?, not?}]} */
  const RULE_FIELDS = { tag: "tag", context: "context", status: "status", project: "project", area: "area", due: "due", start: "start" };
  const RULE_STATUS = ["inbox", "next", "waiting", "someday", "reference", "done", "archived"];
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
  const checkQuery = q => { let c; try { c = compileFilter(q); } catch (e) { throw new Error("the query is not valid"); } if (c && c.errors && c.errors.length) throw new Error("the query is not valid: " + String(c.errors[0]).slice(0, 160)); };
  const persp = id => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); return f; };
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
      const p = S.projects[projectId]; if (!p || p.deletedAt) throw new Error("project not found");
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
  window.OXPLG_BOOT = String(window.OXPLG_BOOT || "") + "\n" + BOOT6;

  /* ======================================================================
     5. HTTP SYNC BANNER (Mindwtr A19): dismissible per destination
     ====================================================================== */
  const loopback = h => { h = String(h || "").toLowerCase().replace(/^\[|\]$/g, ""); return h === "localhost" || h.endsWith(".localhost") || /^127\./.test(h) || h === "::1"; };
  /** The address the chosen sync provider talks to, when it is plain http to a host other than this computer. */
  function insecureDest() {
    let prov = ""; try { prov = (META().get("sync", {}) || {}).provider || ""; } catch (e) {}
    let url = "";
    try {
      if (prov === "selfhosted-web") url = (META().get("w5dServer", {}) || {}).url || "";
      else if (prov === "selfhosted" && typeof TrellisPlatform !== "undefined" && TrellisPlatform.config) url = ((TrellisPlatform.config().sync || {}).selfhosted || {}).url || "";
      else if (prov === "webdav") url = (META().get("webdav", {}) || {}).url || (typeof TrellisPlatform !== "undefined" && TrellisPlatform.config ? ((TrellisPlatform.config().sync || {}).webdav || {}).url || "" : "");
    } catch (e) { url = ""; }
    let u; try { u = new URL(String(url).trim()); } catch (e) { return null; }
    if (u.protocol !== "http:" || loopback(u.hostname)) return null;
    return u.origin;
  }
  W.insecureDest = insecureDest;
  const hiddenFor = () => META().get("w6dHttpHidden", {}) || {};
  function bannerHTML() {
    const d = insecureDest(); if (!d || hiddenFor()[d]) return "";
    return `<div class="banner w6d-http" role="status"><span>${ic("lock")} ${esc(IT("httpBanner", "Sync with {host} uses plain HTTP: your tasks and access token travel unencrypted. Use an https:// address when you can.", { host: d.replace(/^http:\/\//, "") }))}</span><button type="button" class="icon-btn sm" data-act="w6d-http-hide" data-v="${esc(d)}" aria-label="${esc(IT("httpHide", "Dismiss for this server"))}" title="${esc(IT("httpHide", "Dismiss for this server"))}">${ic("x")}</button></div>`;
  }
  AFTER.push(() => {
    const vb = document.getElementById("viewBody"); if (!vb) return;
    const old = vb.querySelector(":scope > .w6d-http"); const h = bannerHTML();
    if (!h) { if (old) old.remove(); return; }
    if (old) return; vb.insertAdjacentHTML("afterbegin", h);
  });
  ACT["w6d-http-hide"] = el => { const m = Object.assign({}, hiddenFor(), { [el.dataset.v]: Date.now() }); META().set("w6dHttpHidden", m); const b = el.closest(".w6d-http"); if (b) b.remove(); };

  if (typeof addStyle === "function") addStyle(`
    .w6d-http{display:flex;align-items:center;gap:8px;justify-content:space-between}.w6d-http span{display:flex;gap:6px;align-items:center;min-width:0;overflow-wrap:anywhere}
    .w6d-pl{padding:10px;margin:8px 0}.w6d-pl select{max-width:100%}.w6d-small{font-size:12px}
  `);
  return { fedByIntegration, icsFetchText, rulesToQuery, insecureDest };
})();
if (typeof module !== "undefined") module.exports = Wave6Data;
