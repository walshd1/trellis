/* Publish to the web and standalone HTML (prefix dxp; FULL-AFFINE 129/130/133, FULL-PLANE 47/73/80, FULL-ANYTYPE 118). Clean-room
 * from the auditors' specs. Server side: server/src/publish.js (security rules there and in docs/SECURITY-MODEL.md).
 *
 * What is uploaded: only the item the user publishes, as a plain copy built here —
 *   page: {md, images}: the page's Markdown; page mentions keep only the label written in this page, linked views, child
 *         pages and other records are left out; images stored with the page (attachment:<id>) are inlined as data: URLs up to
 *         4 MB in all (https images and files become plain text: the public page loads nothing from elsewhere);
 *   view: {columns, rows}: the rows of a project or saved-filter view (title, status, dates, priority, tags, its properties);
 *         only rows of the namespace the copy goes to: a saved filter (personal settings) publishes personal tasks only, is
 *         not published, updated or auto-updated while a shared space's workspace is open (no Share there), and a copy
 *         with any row from another namespace is refused (red-team R10-01; the server cannot check a client-built copy);
 *   form: {fields, desc}: a project's intake form (the Form view's fields, else Summary / Details / E-mail). Answers arrive as
 *         Inbox tasks (plain library: the server writes them; end-to-end encrypted library: the server queues them and this
 *         device turns them into tasks, then deletes them from the server: pullAnswers, hourly and on demand).
 * Encrypted libraries: publishing needs an explicit tick under a warning that the copy is stored readable on the server.
 * Published items: the server's list (GET /v1/publish); this device remembers which of its items are published
 * (localStorage "dxp-pubs-v1", {ref: {id, url, ws?, salt?}}) and re-uploads a published page, whiteboard, view or form about 8 s after
 * a change that alters its copy (auto-update, debounced; see "Auto-update" below).
 * Without a sync server: "Export as standalone HTML" (one self-contained .html file rendered by lib/doc-render.js: no
 * scripts, images inlined).
 * UI: page More → "Share and publish…"; project / saved-filter header → "Share" (view or form); Settings → "Published to the
 * web" (list, copy, open, new link, unpublish, fetch form answers).
 * API: DXP = {pageDoc(pid), viewDoc(kind, id), formDoc(pid), publish(o), unpublish(id), rotate(id), list(), pullAnswers(),
 *   htmlOf(pid), exportHTML(pid), open(ref), test}. Tests: test/docs-publish.smoke.js (DXP-xx), server/test/publish.test.js. */
"use strict";
const DocsPublish = (() => {
  if (!globalThis.document) return {};
  const { IT, esc, $1 } = DX;
  const R = TrellisDocRender;
  const W = { test: {}, last: null };
  const MAX_IMG_TOTAL = 4 * 1024 * 1024;
  const PKEY = "dxp-pubs-v1";
  const mine = () => DX.dl(PKEY, {}) || {};
  const remember = (ref, v) => { const m = mine(); if (v) m[ref] = v; else delete m[ref]; DX.sl(PKEY, m); };
  const encOn = () => { try { const c = TrellisSync.getCodec && TrellisSync.getCodec(); return !!(c && c.on); } catch (e) { return false; } };

  /* ---------- the copies ---------- */
  function attData(id) { try { return (window.W5BRich && W5BRich.attData && W5BRich.attData(id)) || ""; } catch (e) { return ""; } }
  /** A page → {md, images}: only this page's own text and images. */
  function pageDoc(pid) {
    const p = DX.page(pid); if (!p) return null;
    const images = {}; let n = 0, total = 0;
    let md = String(p.body || "").replace(/!\[([^\]\n]*)\]\(attachment:([A-Za-z0-9_-]+)\)/g, (m, alt, id) => {
      const d = attData(id); if (!d || !R.safeImg(d, MAX_IMG_TOTAL) || total + d.length > MAX_IMG_TOTAL * 1.37) return alt ? `*${alt.split("|")[0]}*` : "";
      const k = "img:" + (++n); images[k] = d; total += d.length; return `![${alt}](${k})`;
    });
    md = md.replace(/!\[([^\]\n]*)\]\((https?:[^)\s]+)\)/g, (m, alt) => (alt ? `*${alt.split("|")[0]}*` : "")) // nothing loads from elsewhere
      .replace(/\[([^\]\n]*)\]\(attachment:[^)\s]+(?:\s+"[^"]*")?\)/g, "$1")
      .replace(/^\s*\[\[(?:view:[^\]]+|prop:[^\]]+)\]\]\s*$/gm, "");
    return { md, images };
  }
  const STATUS_L = s => { try { return (STATUS && STATUS[s]) || s; } catch (e) { return s; } };
  /** What a view shows on screen: its owner's items narrowed by the view's own filter (`filter`) and Plane filters (`pf`,
   * through ProjectUI.VIEW_FILTERS); archived and deleted items only when the filter asks for them. */
  function viewTasks(kind, o, view, ws = null) {
    let tasks = []; try { tasks = ProjectUI.ownerTasks(kind, o); } catch (e) { tasks = all().filter(t => t.projectId === o.id); }
    tasks = tasks.filter(t => !t.deletedAt && recWs(t) === ws); // R10-01: never a record of another namespace (a space's tasks in a personal copy)
    if (view) {
      const R = { kind, o, ro: true };
      try { (ProjectUI.VIEW_FILTERS || []).forEach(f => { tasks = f(R, view, tasks) || tasks; }); } catch (e) { /* the Plane filters are optional */ }
      if (view.filter) { try { tasks = tasks.filter(ProjectUI.fCompile(view.filter, o.includeNulls).test); } catch (e) { /* invalid filter: as on screen, nothing narrowed */ } }
    }
    const wantsArchived = view && /\b(status|archived)\b/i.test(view.filter || "");
    if (!wantsArchived) tasks = tasks.filter(t => t.status !== "archived");
    return tasks.slice(0, 5000);
  }
  /** The published copy of a project's or saved filter's view: its visible tasks as rows with the view's columns, plus the layout and visitor settings (js/notes/docs-publish-talk.js); null when the record is gone. */
  function viewDoc(kind, id) {
    const o = kind === "project" ? S.projects[id] : (S.settings.filters || []).find(f => f.id === id); if (!o) return null;
    let view = null; try { view = ProjectUI.activeView(o) || null; } catch (e) { view = null; }
    const tasks = viewTasks(kind, o, view, kind === "project" ? recWs(o) : null); // saved filters live in the personal settings
    const fields = kind === "project" && Array.isArray(o.fields) ? o.fields.slice(0, 20) : [];
    const pv = (t, f) => { try { const d = PROP_TYPES[f.type]; const v = window.AFDB ? AFDB.get(t, f) : (t.cf || {})[f.id]; return d && d.text ? String(d.text(v, f) ?? "") : v == null ? "" : String(v); } catch (e) { return ""; } };
    // State: the workflow state where the project uses states, else the GTD status; Priority: the label the app shows
    const stateOf = t => { try { const s = planeStateOf(t); if (s) return s.name; } catch (e) { /* no workflow states */ } return t.cancelled ? LX("plx.sg.cancelled", "Cancelled") : STATUS_L(t.status); };
    const prio = t => { try { return t.priority ? prioLabel(t.priority) : ""; } catch (e) { return ""; } };
    const people = t => (Array.isArray(t.assignees) && t.assignees.length ? t.assignees : t.assignee ? [t.assignee] : []).map(a => (a && a.name) || String(a || "")).filter(Boolean).join(", ");
    const showPeople = tasks.some(t => people(t));
    const columns = [IT("pub.colTask", "Task"), LX("i7.s.State", "State"), IT("pub.colPri", "Priority")].concat(showPeople ? [LX("plx.assignees", "Assignees")] : [], [IT("pub.colDue", "Due"), IT("pub.colTags", "Tags")]).concat(fields.map(f => f.name || ""));
    const rows = tasks.map(t => [t.title || "", stateOf(t), prio(t)].concat(showPeople ? [people(t)] : [], [t.due ? String(t.due).slice(0, 16).replace("T", " ") : "", (t.tags || []).join(", ")]).concat(fields.map(f => pv(t, f))));
    // FULL-PLANE 48: layout, kanban column (State), row keys and visitor votes / comments (o.pubView; docs-publish-talk.js)
    const pv0 = o.pubView || {}; const lay = ["table", "list", "kanban"].includes(pv0.layout) ? pv0.layout : view && (view.kind === "kanban" || view.kind === "list") ? view.kind : "table";
    const doc = { columns, rows, layout: lay, group: 1 }; if (pv0.votes || pv0.comments) Object.assign(doc, { keys: tasks.map(t => t.id), interact: { votes: !!pv0.votes, comments: !!pv0.comments, approve: !!pv0.approve } });
    return { title: (view && view.name && kind === "project" ? (o.name || "") + " · " + view.name : o.name) || IT("untitled", "Untitled"), doc, recs: tasks };
  }
  /** The published copy of a project's form view: title, description and the fields a visitor may fill (the server turns answers into tasks); null without a project. */
  function formDoc(pid) {
    const p = S.projects[pid]; if (!p) return null;
    const v = (p.views || []).find(x => x.kind === "form"); const fm = (v && v.form) || {};
    const fields = [{ label: IT("pub.fSummary", "Summary"), type: "text", required: true, role: "title" }];
    const keys = Array.isArray(fm.fields) ? fm.fields : ["notes"];
    keys.forEach(k => {
      if (k === "notes") fields.push({ label: IT("pub.fDetails", "Details"), type: "textarea", role: "notes" });
      else if (k === "due") fields.push({ label: IT("pub.colDue", "Due"), type: "date" });
      else if (k === "priority") fields.push({ label: IT("pub.colPri", "Priority"), type: "select", options: ["1", "2", "3", "4"] });
      else if (/^cf:/.test(k)) { const f = (p.fields || []).find(x => "cf:" + x.id === k); if (!f) return; const t = f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "url" ? "url" : f.type === "select" ? "select" : "text"; fields.push(Object.assign({ label: f.name || "", type: t }, t === "select" ? { options: (f.options || []).map(o => o.name).slice(0, 50) } : {})); }
    });
    if (!fields.some(f => f.type === "email")) fields.push({ label: IT("pub.fEmail", "Your e-mail (optional)"), type: "email" });
    return { title: fm.title || IT("pub.formTitle", "{name}: send a request", { name: p.name || "" }), doc: { fields, desc: fm.desc || "", submit: IT("pub.send", "Send"), done: IT("pub.done", "Thank you. Your request was sent.") } };
  }

  /* ---------- where an item is published: the person's own server, or its shared space (R3 fix) ----------
     A record of a shared space workspace (js/spaces/spaces.js) is published by the space's admins and owner, with the space's member
     token, into the space's namespace on the space's server (CONTRACT.md "Publishing (S4)"); the personal server and token
     are never used for it (the server also refuses that: src/publish.js checkPersonal), and below admin there is no
     Publish / Share control for it. */
  const SPX = () => (typeof TrellisSpaces === "object" && TrellisSpaces.any && TrellisSpaces.any() ? TrellisSpaces : null);
  /** The record a ref copies ({coll, rec}) or null (saved filters live in the personal settings). */
  function recOf(ref) {
    const [kind, a, b] = String(ref || "").split(":");
    if (kind === "page" || kind === "board") { const p = DX.page(a); return p ? { coll: "pages", rec: p } : null; }
    if (kind === "view" && a === "project") { const p = S.projects[b]; return p ? { coll: "projects", rec: p } : null; }
    if (kind === "form") { const p = S.projects[a]; return p ? { coll: "projects", rec: p } : null; }
    return null;
  }
  /** The shared space workspace a ref's record belongs to, or null (personal). */
  function spaceOf(ref) { const sp = SPX(); const r = recOf(ref); const w = r && r.rec && r.rec.workspaceId; return sp && w && sp.isSpaceWs(w) ? w : null; }
  /** R10-01: the space workspace a record belongs to, or null (personal); the shared space workspace open now, or null. */
  function recWs(rec) { const sp = SPX(); const w = rec && rec.workspaceId; return sp && w && sp.isSpaceWs(w) ? w : null; }
  /** Red team R13 (info): an end-to-end encrypted space's item: publishing it needs an explicit tick (the copy is readable
      on the server), and it is never re-published by itself. */
  function e2eSpace(ref) { const w = spaceOf(ref); const sp = SPX(); const s = w && sp ? sp.get(w) : null; return !!(s && s.e2e); }
  function openSpace() { const sp = SPX(); try { const w = sp && sp.openWs(); return w && sp.isSpaceWs(w) ? w : null; } catch (e) { return null; } }
  /** R10-01: a view copy is built from the open workspace's tasks, so a personal view (a saved filter: personal settings)
      is never built, published or re-published while a shared space's workspace is open: it would hold that space's tasks
      (personal filters publish personal tasks only). */
  const personalViewInSpace = ref => /^view:/.test(String(ref)) && !spaceOf(ref) && !!openSpace();
  /** Why a built copy may not go where `ws` publishes (null: it may): a personal view while a space is open, or any row
      copied from a record of another namespace (belt and braces: viewTasks already leaves those out). */
  function crossErr(ref, d, ws) {
    const bad = personalViewInSpace(ref) ? IT("pub.personalOnly", "Saved filters publish your personal tasks only. Open a personal workspace to publish or update this view.")
      : (d.recs || []).some(r => recWs(r) !== ws) ? IT("pub.spaceRows", "This copy would include items of a shared space, so it was not published.") : "";
    return bad ? Object.assign(new Error(bad), { status: 403, denied: true, cross: true }) : null;
  }
  /** Whether this device may publish the ref: personal items always, except a personal view while a space is open (R10-01); a space's items with the admin role or above. */
  function mayPublish(ref) { const w = spaceOf(ref); if (!w) return !personalViewInSpace(ref); const sp = SPX(); const s = sp && sp.get(w); return !!(s && s.status === "active" && sp.rank(sp.roleOf(w)) >= sp.rank("admin")); }
  /** The name of a shared space or workspace by id ("" when unknown). */
  const spaceName = w => { const sp = SPX(); const s = sp && sp.get(w); const e = (S.settings.workspaces || []).find(x => x && x.id === w); return (s && s.name) || (e && e.name) || ""; };
  const denied = w => Object.assign(new Error(IT("pub.spaceAdmins", "Only admins of {space} can publish its items.", { space: spaceName(w) })), { status: 403, denied: true });

  /* ---------- server calls ---------- */
  /** A request to where `ws` publishes: a space's server with its member token (ws = a space workspace), else the person's own
      server and token. */
  async function call(method, path, body, ws) {
    if (ws) { const sp = SPX(); if (!sp || !sp.get(ws)) throw denied(ws); return sp.api(ws, method, path, body); }
    const srv = await DX.server(); if (!srv) throw Object.assign(new Error(IT("pub.noServer", "Publishing needs your own Trellis Sync server.")), { noServer: true });
    const r = await fetch(srv.base + path, { method, headers: Object.assign({ Authorization: "Bearer " + srv.token }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || "HTTP " + r.status), { status: r.status });
    return j;
  }
  /** The published items of the person's own server (ws omitted) or of a shared space (ws: its workspace; admins only). */
  async function list(ws) {
    const j = await call("GET", "/v1/publish", undefined, ws || null); const items = (j.items || []).map(x => Object.assign({}, x, ws ? { ws } : {}));
    if (!ws) W.items = items;
    const m = mine(); const same = v => (v && v.ws ? v.ws : null) === (ws || null);
    Object.keys(m).forEach(ref => { if (same(m[ref]) && !items.some(x => x.id === m[ref].id)) delete m[ref]; });
    items.forEach(x => { if (x.ref && m[x.ref] !== undefined && same(m[x.ref])) m[x.ref] = Object.assign({}, m[x.ref], { id: x.id, url: x.url }); });
    DX.sl(PKEY, m); return items;
  }
  /** Settings → Published to the web: the personal items and those of every space this device administers. */
  async function listAll() {
    const out = (await DX.server()) ? await list() : [];
    const sp = SPX(); if (sp) for (const s of sp.list()) { if (s.status !== "active" || sp.rank(s.role) < sp.rank("admin")) continue; try { out.push(...(await list(s.wsId))); } catch (e) { /* that space's server can't be reached now */ } }
    return out;
  }
  /** A whiteboard (Edgeless mode) → the board's picture as a sanitised SVG data URL (js/whiteboard/edgeless.js svgOf / svgSafe). */
  function boardSrc(pid) { try { const o = Edgeless._.svgOf(pid, { pad: 40 }); return o ? "data:image/svg+xml;base64," + btoa(unescape(encodeURIComponent(o.svg))) : ""; } catch (e) { return ""; } }
  const hasBoard = pid => { const p = DX.page(pid); return !!(p && Array.isArray(p.edgeless) && p.edgeless.length); };
  /** What a publish reference ("page:<id>", "board:<id>", "view:<kind>:<id>", "form:<id>") publishes: {kind, title, doc}, or null. */
  function docFor(ref) {
    const [kind, a, b] = String(ref).split(":");
    if (kind === "page") { const p = DX.page(a); return p ? { kind: "page", title: DX.titleOf(p), doc: pageDoc(a) } : null; }
    if (kind === "board") { const p = DX.page(a); const b = p && boardSrc(a); return b ? { kind: "page", title: DX.titleOf(p), doc: { md: "", images: {}, board: b } } : null; }
    if (kind === "view") { const v = viewDoc(a, b); return v ? { kind: "view", title: v.title, doc: v.doc, recs: v.recs } : null; }
    if (kind === "form") { const f = formDoc(a); return f ? { kind: "form", title: f.title, doc: f.doc } : null; }
    return null;
  }
  /** Publish (or update) a reference on the sync server, checking the space rules first; remembers the address on this device. @param {string} ref @param {{auto?: boolean}} [o] @returns {Promise<object|null>} */
  async function publish(ref, o = {}) {
    const d = docFor(ref); if (!d) return null;
    const ws = spaceOf(ref); if (ws && !mayPublish(ref)) throw denied(ws);
    const ce = crossErr(ref, d, ws); if (ce) { if (!o.auto) toast(ce.message); throw ce; } // R10-01: rebuilt above, refused here
    let cur = mine()[ref]; if (cur && (cur.ws || null) !== ws) cur = null; // remembered for the other side: never updated across it
    const r = recOf(ref); let doc = d.doc, salt = cur && cur.salt;
    if (doc.keys) { await lzJS("notes/docs-publish-talk"); salt = salt || W.talk.salt(); doc = Object.assign({}, doc, { keys: await W.talk.keys(doc.keys, salt) }); } // opaque keys
    const body = { title: d.title, doc, workspaceId: (r && r.rec && r.rec.workspaceId) || "default" }; if (o.expiresAt !== undefined) body.expiresAt = o.expiresAt;
    let it;
    if (cur) { try { it = await call("PUT", "/v1/publish/" + cur.id, body, ws); } catch (e) { if (e.status !== 404) throw e; } }
    if (!it) it = await call("POST", "/v1/publish", Object.assign({ kind: d.kind, ref }, body), ws);
    remember(ref, Object.assign({ id: it.id, url: it.url, auto: cur ? cur.auto !== false : true }, ws ? { ws } : {}, salt ? { salt } : {})); W.last = it; lastDoc.set(ref, JSON.stringify([d.title, d.doc])); return it;
  }
  /** Take a published reference down on the server (already gone counts as done) and forget it here. @returns {Promise<boolean>} */
  async function unpublish(ref) { const cur = mine()[ref]; if (!cur) return false; try { await call("DELETE", "/v1/publish/" + cur.id, undefined, cur.ws || null); } catch (e) { if (e.status !== 404) throw e; } remember(ref, null); return true; }
  /** Give a published reference a new address (the old one stops working). @returns {Promise<object|null>} */
  async function rotate(ref) { const cur = mine()[ref]; if (!cur) return null; const it = await call("POST", `/v1/publish/${cur.id}/rotate`, undefined, cur.ws || null); remember(ref, Object.assign({}, cur, { url: it.url })); return it; }
  /** Encrypted libraries: queued form answers → Inbox tasks on this device, then removed from the server. */
  async function pullAnswers() {
    if (!(await DX.server())) return 0;
    const items = await list(); let n = 0;
    for (const it of items.filter(x => x.kind === "form" && x.pending)) {
      const j = await call("GET", `/v1/publish/${it.id}/submissions`); const done = [];
      for (const s of j.items || []) {
        const f = s.fields || []; const tf = f.find(x => x.role === "title") || f[0];
        const notes = [IT("pub.fromForm", "From the form “{name}”.", { name: it.title })].concat(f.filter(x => x !== tf).map(x => `**${x.label}:** ${x.value}`)).join("\n\n");
        const fp = /^form:(.+)$/.exec(String(it.ref || "")); const proj = fp && S.projects[fp[1]] && !S.projects[fp[1]].deletedAt ? fp[1] : null; // the form's project: its intake queue
        const mail = (f.find(x => /@/.test(String(x.value || "")) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(x.value).trim())) || {}).value;
        Store.withOrigin("import", () => createTask({ title: String((tf && tf.value) || it.title).split("\n")[0].slice(0, 500), notes, status: "inbox", projectId: proj, formSource: Object.assign({ pub: it.id, title: it.title, ref: it.ref }, mail ? { email: String(mail).trim().slice(0, 254) } : {}) }));
        done.push(s.id); n++;
      }
      if (done.length) await call("DELETE", `/v1/publish/${it.id}/submissions?ids=${done.map(encodeURIComponent).join(",")}`);
    }
    if (n) toast(IT("pub.answers", "{count, plural, one {# form answer arrived in the Inbox} other {# form answers arrived in the Inbox}}", { count: n }));
    return n;
  }
  SWEEP_HOOKS.push(() => { pullAnswers().catch(() => {}); });

  /* Auto-update: a published item is uploaded again about 8 s (W.test.autoDelay) after a change that can alter its copy, the
     timer restarting with each change (debounce): a page or whiteboard when the page changes; a project view when the
     project (its views: filter, sort, columns; its fields) or one of its tasks changes; a saved-filter view when the
     settings (the filter) or any task changes; an intake form when its project changes. Changes made on this device and
     those a sync brings in both count (a teammate's edit of a space's item updates the space's published view); the copy
     is built again when the timer fires and uploaded only when it differs from the last one this device uploaded (round-3
     audit fix: views and forms never updated by themselves, FULL-PLANE bug 3; boards: FULL-AFFINE observation). */
  const soon = new Map(); const lastDoc = new Map();
  const projOfJson = j => { const m = typeof j === "string" ? /"projectId":"([^"\\]{1,80})"/.exec(j) : null; return m ? m[1] : null; };
  const wsOfJson = j => { const m = typeof j === "string" ? /"workspaceId":"([^"\\]{1,80})"/.exec(j) : null; return m ? m[1] : null; };
  /** Whether a Store op changes what a published reference shows (its page, board, view rows or form), only within the same namespace. @param {string} ref @param {object} op @param {string|null} [ws] */
  function touches(ref, op, ws = null) {
    const [kind, a, b] = ref.split(":");
    // R10-01: a change to a record of another namespace (a space's task for a personal copy) never re-publishes it
    if (op.coll !== "settings" && recWs(op.rec && op.rec.workspaceId ? op.rec : { workspaceId: wsOfJson(op.prev) }) !== ws) return false;
    if (kind === "page" || kind === "board") return op.coll === "pages" && op.id === a;
    if (kind === "form") return op.coll === "projects" && op.id === a;
    if (kind === "view" && a === "project") return (op.coll === "projects" && op.id === b) || (op.coll === "tasks" && ((op.rec && op.rec.projectId === b) || projOfJson(op.prev) === b));
    if (kind === "view" && a === "filter") return op.coll === "tasks" || op.coll === "settings";
    return false;
  }
  /** Re-publish a reference after its content changed (not for a personal view of a space's items or an end-to-end encrypted space), unless the copy is unchanged. */
  function autoPublish(ref) {
    if (personalViewInSpace(ref) || e2eSpace(ref)) return; // (an e2e space's item: never re-published by itself) // R10-01: kept as last uploaded until a personal workspace is open again
    const d = docFor(ref); if (!d) return;
    const j = JSON.stringify([d.title, d.doc]); if (lastDoc.get(ref) === j) return;
    publish(ref, { auto: true }).then(() => { lastDoc.set(ref, j); W.autoUpdates = (W.autoUpdates || 0) + 1; }, () => {});
  }
  Store.on("change", cs => {
    if (Store.from(cs, "load", "sandbox")) return;
    const m = mine(); const refs = Object.keys(m).filter(r => m[r] && m[r].auto !== false); if (!refs.length) return;
    refs.forEach(ref => {
      if (!cs.ops.some(op => touches(ref, op, m[ref].ws || null))) return;
      clearTimeout(soon.get(ref)); soon.set(ref, setTimeout(() => { soon.delete(ref); autoPublish(ref); }, W.test.autoDelay ?? 8000));
    });
  });

  /* ---------- standalone HTML ---------- */
  function htmlOf(ref) {
    const d = docFor(ref); if (!d) return "";
    const body = d.kind === "page" ? (d.doc.board ? R.board(d.doc.board, d.title) : "") + R.render(d.doc.md, { images: d.doc.images }) : d.kind === "view" ? R.table(d.doc) : R.render(d.doc.desc || "") + R.table({ columns: [IT("pub.colField", "Field"), IT("pub.colType", "Type")], rows: d.doc.fields.map(f => [f.label, f.type]) });
    return R.page({ title: d.title, bodyHTML: body, lang: (document.documentElement.lang || "en"), footer: IT("pub.footer", "Exported from Trellis on {date}", { date: new Date().toLocaleDateString() }) });
  }
  /** Save a reference as a standalone HTML file (the same page the server would serve). @returns {string|null} the HTML */
  function exportHTML(ref) { const h = htmlOf(ref); if (!h) return null; const d = docFor(ref); DX.deliver(DX.safeName(d.title) + ".html", h, "text/html"); return h; }

  /* ---------- UI ---------- */
  const EXP = [["", "Never"], ["1", "In 1 day"], ["7", "In 7 days"], ["30", "In 30 days"]];
  const UI = { ref: null, busy: false, err: "", confirm: false, ok: false };
  /** The Share dialog: Publish / Update / Unpublish / New address, the address with Copy, what to share (page or board), the published view's options and the HTML export. */
  function dialogHTML(srv) {
    const d = docFor(UI.ref); if (!d) return "";
    const cur = mine()[UI.ref]; const isPage = d.kind === "page";
    let h = `<div class="dxp"><h2>${esc(IT("pub.title", "Share “{name}”", { name: d.title }))}</h2>`;
    const [rk, rid] = String(UI.ref).split(":");
    if ((rk === "page" || rk === "board") && hasBoard(rid)) h += `<div class="seg dxp-mode" role="group" aria-label="${esc(IT("pub.mode", "What to share"))}"><button type="button" class="${rk === "page" ? "on" : ""}" data-act="dxp-mode" data-v="page:${esc(rid)}" aria-pressed="${rk === "page"}">${esc(LX("afp.page", "Page"))}</button><button type="button" class="${rk === "board" ? "on" : ""}" data-act="dxp-mode" data-v="board:${esc(rid)}" aria-pressed="${rk === "board"}">${esc(IT("pub.mBoard", "Edgeless"))}</button></div>`;
    const sws = spaceOf(UI.ref);
    if (sws && !mayPublish(UI.ref)) {
      h += `<p class="sub dxp-admins" role="note">${esc(IT("pub.spaceAdmins", "Only admins of {space} can publish its items.", { space: spaceName(sws) }))}</p>`;
    } else if (personalViewInSpace(UI.ref)) {
      h += `<p class="sub dxp-admins" role="note">${esc(IT("pub.personalOnly", "Saved filters publish your personal tasks only. Open a personal workspace to publish or update this view."))}</p>`;
    } else if (!srv && !sws) {
      h += `<p class="sub">${esc(IT("pub.needServer", "Publishing to the web needs your own Trellis Sync server (Settings → Sync). Without one you can save a standalone web page and share the file."))}</p>`;
    } else if (cur) {
      h += `<p class="sub">${esc(e2eSpace(UI.ref) ? IT("pub.e2eManual", "Anyone with the link can see this copy. This item is in an end-to-end encrypted space, so changes are not published automatically: use Update now.") : IT("pub.isLive", "Anyone with the link can see this {kind}. Changes you make here are published automatically.", { kind: d.kind === "form" ? IT("pub.kForm", "form") : d.kind === "view" ? IT("pub.kView", "view") : IT("pub.kPage", "page") }))}</p>`
        + `<div class="hstack dxp-link"><input class="ctl dxp-url" readonly value="${esc(cur.url)}" aria-label="${esc(IT("pub.link", "Public link"))}"><button type="button" class="btn sm" data-act="dxp-copy">${ic("copy")}${esc(IT("pub.copy", "Copy link"))}</button><a class="btn sm" href="${esc(cur.url)}" target="_blank" rel="noopener noreferrer">${esc(IT("pub.open", "Open"))}</a></div>`
        + `<div class="hstack dxp-acts"><button type="button" class="btn sm" data-act="dxp-update">${esc(IT("pub.update", "Update now"))}</button><button type="button" class="btn sm" data-act="dxp-rotate">${esc(IT("pub.rotate", "New link"))}</button><button type="button" class="btn sm ${UI.confirm ? "danger" : ""}" data-act="dxp-unpublish">${esc(UI.confirm ? IT("pub.confirmUn", "Confirm unpublish") : IT("pub.unpublish", "Unpublish"))}</button></div>`;
    } else {
      h += `<p class="sub">${esc(IT("pub.what", "Publishing puts a read-only copy of this {kind} on your Trellis Sync server at a link nobody can guess. Only this item is shared: not its sub-pages, linked views or other records.", { kind: d.kind === "form" ? IT("pub.kForm", "form") : d.kind === "view" ? IT("pub.kView", "view") : IT("pub.kPage", "page") }))}</p>`
        + `<label class="lbl">${esc(IT("pub.expires", "Link expires"))}<select class="ctl" id="dxp-exp">${EXP.map(([v, l]) => `<option value="${v}">${esc(IT("pub.exp" + (v || "0"), l))}</option>`).join("")}</select></label>`
        + (e2eSpace(UI.ref) ? `<label class="switch dxp-warn" data-dxp-e2e><input type="checkbox" id="dxp-ack"><span><b>${esc(IT("pub.e2eWarn", "This shared space is end-to-end encrypted."))}</b> ${esc(IT("pub.e2eWarn2", "Publishing uploads a readable copy of this item to the space's server: the server and anyone with the link can read it. It is not updated automatically. Everything else in the space stays sealed."))}</span></label>` : encOn() ? `<label class="switch dxp-warn"><input type="checkbox" id="dxp-ack"><span><b>${esc(IT("pub.encWarn", "Your library is end-to-end encrypted."))}</b> ${esc(IT("pub.encWarn2", "Publishing uploads a separate, unencrypted copy of this item only. Your sync server can read that copy, and so can anyone with the link. Everything else stays encrypted."))}</span></label>` : "")
        + `<div class="row-btns"><button type="button" class="btn primary" data-act="dxp-publish" ${UI.busy ? "disabled" : ""}>${ic("link")}${esc(IT("pub.publish", "Publish to the web"))}</button></div>`;
    }
    if (UI.err) h += `<p class="afa-err" role="alert">${esc(UI.err)}</p>`;
    if (d.kind === "view" && (srv || sws) && mayPublish(UI.ref)) h += `<div class="dxp-talk" data-dxp-talk="${esc(UI.ref)}"></div>`;
    if (isPage || d.kind === "view") h += `<div class="dxp-exp"><button type="button" class="btn sm" data-act="dxp-html">${ic("copy")}${esc(IT("pub.html", "Export as standalone HTML"))}</button></div>`;
    return h + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`;
  }
  /** Redraw the Share dialog (opening it if needed). */
  async function draw() { const srv = await DX.server(); const box = $1("#modalWrap .dxp"); if (box) box.outerHTML = dialogHTML(srv); else openModal(dialogHTML(srv)); if ($1("#modalWrap [data-dxp-talk]")) lzJS("notes/docs-publish-talk").then(() => W.talk.fill(), () => {}); }
  /** Open the Share dialog for a reference (loading what is already published when a server or space allows it). */
  async function open(ref) {
    UI.ref = ref; UI.err = ""; UI.confirm = false; const ws = spaceOf(ref);
    if (ws ? mayPublish(ref) : await DX.server()) { try { await list(ws); } catch (e) { UI.err = e.message; } }
    await draw();
  }
  /** Run a dialog action with the busy flag set, turning an error into the dialog's message, then redraw. */
  const guard = async fn => { UI.busy = true; UI.err = ""; try { await fn(); } catch (e) { UI.err = e.noServer ? e.message : IT("pub.err", "That didn't work: {msg}", { msg: e.message }); } UI.busy = false; await draw(); };
  ACT["dxp-open"] = (el, e, c) => { closeModal(); open(c.v); };
  ACT["dxp-mode"] = (el, e, c) => { UI.ref = c.v; UI.err = ""; UI.confirm = false; draw(); };
  ACT["dxp-publish"] = () => {
    if ((encOn() || e2eSpace(UI.ref)) && !($1("#dxp-ack") || {}).checked) { UI.err = IT("pub.ackNeeded", "Tick the box to confirm you want an unencrypted copy on the server."); draw(); return; }
    const days = +(($1("#dxp-exp") || {}).value || 0);
    guard(async () => { await publish(UI.ref, days ? { expiresAt: Date.now() + days * 864e5 } : {}); toast(IT("pub.done1", "Published. Copy the link to share it.")); });
  };
  ACT["dxp-update"] = () => guard(async () => { await publish(UI.ref); toast(IT("pub.updated", "The published copy is up to date.")); });
  ACT["dxp-rotate"] = () => guard(async () => { await rotate(UI.ref); toast(IT("pub.rotated", "Made a new link. The old one no longer works.")); });
  ACT["dxp-unpublish"] = () => { if (!UI.confirm) { UI.confirm = true; draw(); return; } UI.confirm = false; guard(async () => { await unpublish(UI.ref); toast(IT("pub.unpublished", "Unpublished. The link no longer works.")); }); };
  ACT["dxp-copy"] = () => { const cur = mine()[UI.ref]; if (cur) DX.copy(cur.url, IT("pub.copied", "Link copied")); };
  ACT["dxp-html"] = () => { exportHTML(UI.ref); };
  AFP.moreItems.push((p, b) => (mayPublish("page:" + p.id) ? b("dxp-open", "link", IT("pub.menu", "Share and publish…")).replace(`data-v="${esc(p.id)}"`, `data-v="page:${esc(p.id)}"`) : "") + b("dxp-html-page", "copy", IT("pub.html", "Export as standalone HTML")));
  ACT["dxp-html-page"] = (el, e, c) => { closeModal(); exportHTML("page:" + c.v); };
  /* project and saved-filter headers: Share (the open view, or the project's intake form) */
  AFTER.push(m => {
    if (!m || (m.kind !== "project" && m.kind !== "savedfilter")) return;
    const acts = $1("#viewBody .pj-actions, #viewHead .pj-actions"); if (!acts || acts.querySelector(".dxp-share")) return;
    const kind = m.kind === "project" ? "project" : "filter"; const id = m.kind === "project" ? m.pid : m.fid;
    if (kind === "project" && !mayPublish("view:project:" + id)) return; // a shared space's project: admins and the owner only
    if (kind !== "project" && personalViewInSpace("view:filter:" + id)) return; // R10-01: its rows would be the space's tasks
    /* last, after the "More project actions" button: a full row must not push that button (and its right-anchored menu) onto
       a new line under the sidebar */
    acts.insertAdjacentHTML("beforeend", `<button type="button" class="btn dxp-share" data-act="dxp-share-view" data-v="${esc(kind + ":" + id)}">${ic("link")}${esc(IT("pub.share", "Share"))}</button>`);
  });
  ACT["dxp-share-view"] = (el, e, c) => {
    const [kind, id] = c.v.split(":");
    openModal(`<h2>${esc(IT("pub.shareWhat", "What do you want to share?"))}</h2><div class="stack afp-menu"><button type="button" class="choice afp-mi" data-act="dxp-open" data-v="view:${esc(kind)}:${esc(id)}">${ic("table")}<b>${esc(IT("pub.shareView", "This view as a read-only table"))}</b></button>${kind === "project" ? `<button type="button" class="choice afp-mi" data-act="dxp-open" data-v="form:${esc(id)}">${ic("form")}<b>${esc(IT("pub.shareForm", "An intake form: answers arrive in the Inbox"))}</b></button>` : ""}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  };
  /* Settings → Published to the web */
  SETTINGS_SECTIONS.push({ id: "dxp-pubs", title: () => IT("pub.setTitle", "Published to the web"), html: () => `<p class="muted">${esc(IT("pub.setSub", "Pages, views and forms you published on your Trellis Sync server. Unpublishing stops a link at once."))}</p><div id="dxp-list" class="stack">${pubs ? pubsHTML() : `<button type="button" class="btn sm" data-act="dxp-load">${esc(IT("pub.load", "Show published items"))}</button>`}</div>` });
  try { SETTINGS_CATEGORY_OF["dxp-pubs"] = "sync"; } catch (e) { /* older settings layout */ }
  /* The list lives in `pubs` (null: not asked yet), so a re-render of Settings while it loads (the sync status arriving
     just after Settings opens) keeps the answer: the section draws it from here, and the reply fills the current box. */
  let pubs = null;
  /** Settings → Published to the web: everything this device published, each with its address and Unpublish. */
  const pubsHTML = () => {
    if (pubs === "loading") return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
    if (pubs && pubs.error) return `<p class="muted">${esc(pubs.error)}</p>`;
    const items = pubs || [];
    return items.length ? items.map(x => `<div class="dxp-row"><span class="dxp-rt"><b>${esc(x.title)}</b><span class="muted">${esc(IT("pub.k_" + x.kind, x.kind))} · ${esc(IT("pub.viewsN", "{count, plural, one {# view} other {# views}}", { count: x.views || 0 }))}${x.expiresAt ? " · " + esc(IT("pub.expOn", "expires {date}", { date: new Date(x.expiresAt).toLocaleDateString() })) : ""}${x.pending ? " · " + esc(IT("pub.pendingN", "{count, plural, one {# answer waiting} other {# answers waiting}}", { count: x.pending })) : ""}</span></span><a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(IT("pub.open", "Open"))}</a><button type="button" class="btn sm" data-act="dxp-un-id" data-v="${esc(x.id)}"${x.ws ? ` data-ws="${esc(x.ws)}"` : ""}>${esc(IT("pub.unpublish", "Unpublish"))}</button></div>`).join("") + `<button type="button" class="btn sm" data-act="dxp-pull">${esc(IT("pub.pull", "Fetch form answers"))}</button>` : `<p class="muted">${esc(IT("pub.none", "Nothing is published."))}</p>`;
  };
  ACT["dxp-load"] = async () => {
    if (pubs === "loading") return;
    pubs = "loading"; const fill = () => { const box = $1("#dxp-list"); if (box) box.innerHTML = pubsHTML(); }; fill();
    try { pubs = await listAll(); } catch (e) { pubs = { error: e.message }; }
    fill();
  };
  ACT["dxp-un-id"] = async (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = IT("pub.confirmUn", "Confirm unpublish"); return; } try { await call("DELETE", "/v1/publish/" + c.v, undefined, el.dataset.ws || null); const m = mine(); Object.keys(m).forEach(k => { if (m[k].id === c.v) delete m[k]; }); DX.sl(PKEY, m); } catch (x) { toast(x.message); } ACT["dxp-load"](); };
  ACT["dxp-pull"] = async () => { try { const n = await pullAnswers(); if (!n) toast(IT("pub.noAnswers", "No new form answers.")); } catch (x) { toast(x.message); } };

  addStyle(`
  .dxp-link{flex-wrap:nowrap}.dxp-url{flex:1;min-width:0;font-family:var(--f-mono);font-size:12px}
  .dxp-acts{flex-wrap:wrap;margin-top:8px}.dxp-warn{border:1px solid var(--warn);border-radius:8px;padding:8px 10px;margin:8px 0}
  .dxp-exp{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
  .dxp-row{display:flex;gap:8px;align-items:center;padding:6px 8px;border:1px solid var(--line);border-radius:8px;flex-wrap:wrap}.dxp-rt{flex:1;min-width:0;display:flex;flex-direction:column}
  @media (max-width:520px){.dxp-link{flex-wrap:wrap}}
  `);
  return Object.assign(W, { pageDoc, viewDoc, formDoc, docFor, publish, unpublish, rotate, list, listAll, spaceOf, mayPublish, pullAnswers, htmlOf, exportHTML, open, mine, call, draw, recOf });
})();
const DXP = DocsPublish;
