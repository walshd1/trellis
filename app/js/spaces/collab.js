/* Trellis collaboration inside shared spaces: share one project, members as assignees and people, @mentions with notices, a
 * chat per space (round "collab"; prefix spc; CONTRACT.md "Collaboration in shared spaces"; the server: server/src/space-collab.js). Loaded on demand by js/spaces/spaces.js
 * (loadCollab) once this device is an active member of a space, or when "Share this project…" is chosen; personal use
 * loads none of it.
 *
 *   - Share a project (Todoist 56, MS To Do 21): "Share this project…" (project menu, command palette) picks a shared space
 *     this member may edit, or creates one on the device's sync server, and after an explicit confirmation copies the
 *     project with its sub-projects and tasks into the space as new records (new ids, the space's workspace, stamped by
 *     the space's own clock and node like any record made there), then moves the personal originals to Trash (restorable;
 *     "Keep my personal copy" leaves them). Records never change workspace in place: the guard that refuses a move into
 *     or out of a space (js/spaces/spaces.js, js/projects/workspaces.js) stays for every other path, and each side keeps
 *     its own history (the personal project's in its trashed copy, the space's from the share on).
 *   - Assignees (Todoist 10 / 56, MS To Do 11): in a space a task's `assignee` names a member and `assigneeId` holds the
 *     member id (a Store.intercept keeps the two together: a picked member sets both, a typed name that exactly one member
 *     has gets that member's id, any other text stays a free-text person); the drawer offers the members; rows show the
 *     member's initials; "+Full Name" in quick add finds members with spaces in their names; "Assigned to me" lists tasks
 *     of every workspace and space assigned to this device's member (js/integrations/microsoft-planner.js).
 *   - @mentions (AppFlowy 32, AFFiNE 31): the open space's members are offered after "@" in page and task editors, task
 *     and page comments and the chat; a new "@Name" of a member in a record's notes, body, title or comments (or a chat
 *     message) sends that member a notice (POST /v1/spaces/:id/notify; in an end-to-end space a sealed box) 2.5 s after
 *     the typing stops. Notices arrive over the live channel (or the 60 s poll) into the Notifications inbox
 *     (js/plane/work-items.js "trellis:notify"), with a notice on screen and a system notification when the page is hidden
 *     (sysNotify: the app lock hides the text); a member's device that has Web Push on registers its subscription with
 *     the space (private previews while the app lock is set).
 *   - Chat (Anytype 100): route space-chat, one chat per space: messages, replies, reactions, @mentions, a link to an item
 *     of the space ("Discuss in chat" in the task drawer), edit and delete own (admins delete any), unread counts.
 *     Viewers read; commenters and up post. End-to-end spaces seal every operation (spaces-e2e.js box "chat") and every attachment (sealFile, wave G).
 *   - Library tie (hosted organisations): a space on this device's own sync server that was joined with only the invite
 *     link is tied once to this device's library (linkLibrary: POST /v1/spaces/:id/link, on join, on open and after a
 *     sync, never from the poll; the server and credential from W6D.syncServer()), so an organisation that
 *     removes the person removes this membership too (server test accounts-org-spaces.test.js POS-05).
 * Everything other members send is shown with textContent-safe esc() only (no markup of theirs is rendered).
 * Loaded lazily (loaded by js/spaces/spaces.js). ACT: form:spc-share, spc-asg, spc-asg-me, spc-ntf, spc-space, form:spc-send,
 * spc-reply, spc-reply-x, spc-ref-x, spc-react-pick …. Registers: ROUTES, AFTER, NAV_EXTRA, DRAWER_SECTIONS, ROW_META,
 * QA_LAYERS, BODY, Store.intercept ×2, Hooks sync:after. Tests: test/collab.smoke.js. */
"use strict";
(function () {
  if (typeof window !== "object" || typeof TrellisSpaces !== "object" || !TrellisSpaces.registerCollab) return;
  const X = TrellisSpaces, W = window;
  const IT = LXP("spc.");
  const MID = /^m[0-9a-f]{16}$/, MSGID = /^[A-Za-z0-9_-]{6,40}$/;
  const EMOJI = ["👍", "❤️", "🎉", "😄", "👀", "✅"];
  const T = { test: { mentionMs: 2500, pollMs: 60000, linkMs: 60000 }, chat: new Map(), pending: new Map(), inboxQ: new Map(), sent: recentLog(), notices: [] };
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const meta = () => TrellisStorage.meta;
  const cm = wsId => { const v = meta().get("ws:" + wsId + ":collab", null); return plain(v) ? v : {}; };
  const cmSet = (wsId, patch) => meta().set("ws:" + wsId + ":collab", Object.assign({}, cm(wsId), patch));
  const active = () => X.list().filter(s => s.status === "active" && s.role !== "guest"); // (round 10: guests have no chat or inbox)
  const spaceOf = wsId => { const s = X.get(wsId); return s && s.status === "active" && s.role !== "guest" ? s : null; };
  const me = wsId => (X.get(wsId) || {}).memberId || null;
  const rankOf = wsId => X.rank(X.roleOf(wsId));
  const canPost = wsId => rankOf(wsId) >= X.RANK.commenter;
  const path = (wsId, sub) => X.spacePath(wsId, "/" + sub);
  const nameOf = id => (id === null ? "" : X.memberName(id) || X.SP("former", "Former member"));
  const initials = n => String(n || "?").trim().split(/\s+/).slice(0, 2).map(w => w[0] || "").join("").toUpperCase() || "?";
  const COLORS = ["#5b8def", "#c06cf0", "#e2725b", "#2eae7a", "#d6a23a", "#4aa8c8", "#d05a8f", "#7a8c3c"];
  const colorOf = id => COLORS[[...String(id || "")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
  const avatar = (id, name) => `<span class="spc-av" style="--av:${colorOf(id)}" aria-hidden="true">${esc(initials(name))}</span>`;
  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const rid = () => "c" + newId().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) + Math.random().toString(36).slice(2, 6);
  const toastSafe = m => { try { toast(m); } catch (e) { /* no view */ } };
  const live = r => !!r && !r.deletedAt;

  /* ---------- members as people (TrellisSpaces delegates membersOf, isMe, mentionNames, personLabel, personValue here) ---------- */
  /** The active members of a space ({id, name, role}), this device's member included. */
  const membersOf = wsId => { const s = X.get(wsId); return s && s.status === "active" ? (s.members || []).filter(m => m && MID.test(m.id) && m.role !== "pending") : []; };
  /** Whether a member id is this device's own member in a space it belongs to ("Assigned to me"). */
  const isMe = id => typeof id === "string" && MID.test(id) && X.list().some(s => s.memberId === id);
  /** The names offered after "@" in a space (default: the open workspace's): the other members. */
  const mentionNames = ws => { const w = ws || X.openWs(); const s = X.get(w); return membersOf(w).filter(m => !s || m.id !== s.memberId).map(m => m.name).filter(Boolean); };
  /** A Person property's value → what it shows: a member id shows the member's name. */
  const personLabel = v => (typeof v === "string" && MID.test(v) ? X.memberName(v) || X.SP("former", "Former member") : v);
  /** A typed name → that member's id when exactly one member of the space has the name; otherwise the name as typed. */
  const personValue = (v, wsId) => { const n = String(v || "").trim(); if (!n || !X.isSpaceWs(wsId)) return n; const hit = membersOf(wsId).filter(m => m.name.toLowerCase() === n.toLowerCase()); return hit.length === 1 ? hit[0].id : n; };

  /* ======================================================================
     SHARE A PROJECT (copy into a space with new ids, personal originals to Trash)
     ====================================================================== */
  const V = { pid: null, msg: "", busy: false };
  const targets = () => active().filter(s => X.canEdit(s.wsId));
  const serverSet = () => { const s = meta().get("w5dServer", {}) || {}; return !!(s.url && s.token); };
  /** A project with its live sub-projects ({ids}) and the live tasks in any of them ({tasks}): what "Share this
   * project" copies. */
  function treeOf(pid) {
    const ids = [pid].concat(projectDescendants(pid)).filter(id => live(Store.get("projects", id)));
    const set = new Set(ids);
    const tasks = Object.values(Store.all("tasks")).filter(t => live(t) && set.has(t.projectId));
    return { ids, tasks };
  }
  /** The "Share this project" dialog: how many projects and tasks move, the spaces this member may edit (or a new space
   * on the sync server, when one is set up), "Keep my personal copy" and the confirm button. */
  function shareHTML() {
    const p = Store.get("projects", V.pid); if (!p) return "";
    const { ids, tasks } = treeOf(V.pid); const ts = targets(); const can = serverSet();
    const opts = ts.map((s, i) => `<label class="spc-opt"><input type="radio" name="to" value="${esc(s.wsId)}" ${i === 0 ? "checked" : ""}><span><b>${esc(s.name || s.spaceId)}</b> <span class="muted">${esc(X.hostLabel(s.host))} · ${esc(X.SP("r." + s.role, s.role))}${s.e2e ? " · " + ic("lock") : ""}</span></span></label>`).join("");
    return `<div class="spc-share" data-spc-share><h2>${esc(IT("shareTitle", "Share “{name}”", { name: p.name }))}</h2>
      <p>${esc(IT("shareWhat", "{projects} and {tasks} move into a shared space. Its members see them with their roles there.", { projects: IT("nProjects", "{count, plural, one {# project} other {# projects}}", { count: ids.length }), tasks: IT("nTasks", "{count, plural, one {# task} other {# tasks}}", { count: tasks.length }) }))}</p>
      <p class="muted">${esc(IT("shareHow", "The space gets a copy made now; your personal project goes to Trash, where you can restore it."))}</p>
      <form data-form="spc-share" class="stack">
        <fieldset class="spc-to"><legend>${esc(IT("shareTo", "Share to"))}</legend>${opts}
        <label class="spc-opt"><input type="radio" name="to" value="__new" ${ts.length ? "" : "checked"} ${can ? "" : "disabled"}><span><b>${esc(IT("newSpace", "A new shared space"))}</b> <input class="ctl sm" name="newName" maxlength="100" value="${esc(p.name)}" aria-label="${esc(X.SP("namePh", "Space name"))}" ${can ? "" : "disabled"}>${can ? "" : `<span class="muted"> ${esc(X.SP("needServer", "Set up a Trellis Sync server in Settings → Sync first: a space is created there."))}</span>`}</span></label></fieldset>
        <label class="switch"><input type="checkbox" name="keep"><span>${esc(IT("keep", "Keep my personal project too"))}</span></label>
        ${V.msg ? `<p class="spu-msg" role="alert">${esc(V.msg)}</p>` : ""}
        <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(X.SP("cancel", "Cancel"))}</button><button class="btn primary" ${V.busy || (!ts.length && !can) ? "disabled" : ""}>${esc(IT("shareGo", "Move into the space"))}</button></div>
      </form></div>`;
  }
  /** Open the share dialog for project pid; refuses (with a notice) a project already in a space and the Inbox project. */
  function share(pid) {
    const p = Store.get("projects", pid); if (!live(p)) return;
    if (X.isSpaceRec(p)) { toastSafe(IT("already", "This project is already in a shared space.")); return; }
    if (hasInbox(pid)) { toastSafe(IT("inboxNo", "The Inbox project can't be shared. Move its tasks to another project and share that one.")); return; }
    V.pid = pid; V.msg = ""; V.busy = false; openModal(shareHTML());
  }
  /** The copy: new ids for every project and task, ids inside the tree remapped, the space's workspace; bookkeeping of the
      personal records (clocks, external links, attribution, trash marks) left behind. → the new root project's id. */
  const hasInbox = pid => treeOf(pid).ids.some(id => !!(Store.get("projects", id) || {}).inbox); // security review v80
  /** Personal publications of the shared projects (their views and intake forms) are unpublished when the originals go to Trash
      (security review v80: a public page of a project that now lives in a space would otherwise stay up). → how many. */
  async function unpublishTree(ids) {
    const refs = new Set(ids.flatMap(id => ["view:project:" + id, "form:" + id])); let n = 0, P = null, items = [];
    try { P = DocsPublish; items = await P.list(); } catch (e) { items = []; } if (!P) return 0;
    for (const [r, v] of Object.entries(P.mine())) if (refs.has(r) && !v.ws) { try { if (await P.unpublish(r)) n++; } catch (e) { /* the server can't be reached */ } }
    for (const it of items) if (refs.has(it.ref)) { try { await P.call("DELETE", "/v1/publish/" + it.id); n++; } catch (e) { /* gone already */ } }
    return n;
  }
  /** Copy project pid with its sub-projects and tasks into space workspace wsId as new records (new ids, relations and
   * parents remapped, personal-only fields, Dropbox locations and device names stripped) in one Store batch, without
   * sending mention notices. Returns the new id of the top project. */
  function copyInto(pid, wsId) {
    const { ids, tasks } = treeOf(pid); const now = Date.now();
    const pmap = {}, tmap = {}; ids.forEach(id => { pmap[id] = newId(); }); tasks.forEach(t => { tmap[t.id] = newId(); });
    // also left behind (security review v80): the Inbox mark, the personal publication's settings, and the device name and
    // Dropbox location of attachments
    const strip = r => { ["_clk", "ext", "createdBy", "modifiedBy", "trashedWith", "prevProjectId", "workspaceId", "deletedAt", "assigneeId", "reactions", "firedKeys", "calEvents", "inbox", "pubView"].forEach(k => { delete r[k]; });
      if (Array.isArray(r.attachments)) r.attachments = r.attachments.map(a => { const b = Object.assign({}, a); delete b.deviceName; if (b.dbx) ["dbx", "blob", "blobEnc"].forEach(k => { delete b[k]; }); return b; }); return r; };
    T.copying = true; // the copy is not news: no mention notices for text it carries
    try { Store.batch(() => {
      ids.forEach(id => {
        const src = Store.get("projects", id); const p = strip(clone(src));
        Object.assign(p, { id: pmap[id], parentId: src.parentId && pmap[src.parentId] ? pmap[src.parentId] : null, areaId: null, workspaceId: wsId, createdAt: now, updatedAt: now });
        saveProject(p);
      });
      tasks.forEach(src => {
        const t = strip(clone(src));
        Object.assign(t, { id: tmap[src.id], projectId: pmap[src.projectId], workspaceId: wsId, firedKeys: {}, calEvents: {}, createdAt: src.createdAt || now, updatedAt: now,
          activity: [{ at: now, field: "created", from: null, to: null, by: "you" }],
          relations: (src.relations || []).filter(r => r && tmap[r.taskId]).map(r => Object.assign({}, r, { taskId: tmap[r.taskId] })) });
        if (src.parentId) t.parentId = tmap[src.parentId] || null;
        saveTask(t);
      });
    }); } finally { T.copying = false; }
    return pmap[pid];
  }
  ACT["form:spc-share"] = async f => {
    if (V.busy) return; const pid = V.pid; const p = Store.get("projects", pid); if (!live(p)) return closeModal();
    const to = (f.querySelector("input[name=to]:checked") || {}).value; const keep = !!(f.keep && f.keep.checked);
    V.busy = true; V.msg = "";
    try {
      let wsId = to, made = false;
      if (to === "__new") { const s = await X.create({ name: String(f.newName.value || p.name).trim() || p.name }); wsId = s.wsId; made = true; }
      if (!wsId || !X.canEdit(wsId)) throw new Error(IT("noEdit", "Your role in that space can't add items."));
      if (hasInbox(pid)) throw new Error(IT("inboxNo", "The Inbox project can't be shared. Move its tasks to another project and share that one."));
      const { ids } = treeOf(pid);
      const np = copyInto(pid, wsId);
      if (!keep) trashProject(pid, "here"); // moved, not deleted: copies in Google Tasks or Microsoft To Do stay
      const moved = !keep && !!(Store.get("projects", pid) || {}).deletedAt; // the toast says what happened
      const unpub = moved ? await unpublishTree(ids) : 0;
      closeModal(); V.busy = false;
      if (W.OrgWs && OrgWs.active() !== wsId) OrgWs.switchTo(wsId);
      go("project-" + np);
      const name = (X.get(wsId) || {}).name || "";
      toastSafe((moved ? IT("shared", "Moved into {space}. Your personal project is in Trash.", { space: name }) : IT("sharedCopy", "Shared a copy with {space}.", { space: name })) + (unpub ? " " + IT("unpub", "{count, plural, one {Its public page was unpublished.} other {Its # public pages were unpublished.}}", { count: unpub }) : ""));
      X.sync(wsId).catch(() => {});
      if (made) X.loadUI().then(U => U.open(wsId)).catch(() => {}); // a new space: invite people next
      return;
    } catch (e) { V.msg = String((e && e.message) || e); }
    V.busy = false; openModal(shareHTML());
  };

  /* ======================================================================
     ASSIGNEES: members, kept by id
     ====================================================================== */
  const LOCAL_SKIP = /^(remote|load|migrate|restore|sandbox|import)$/;
  Store.intercept((op, origins) => {
    if (op.coll !== "tasks" || op.kind !== "put" || !plain(op.rec) || origins.some(o => LOCAL_SKIP.test(o))) return;
    const w = op.rec.workspaceId; if (!X.isSpaceWs(w) || !X.get(w)) return;
    const j = Store.committed("tasks", op.rec.id); let prev = null; try { prev = j ? JSON.parse(j) : null; } catch (e) { prev = null; }
    const ms = membersOf(w);
    const idNow = op.rec.assigneeId || null, idWas = (prev && prev.assigneeId) || null;
    if (idNow && idNow !== idWas) { const m = ms.find(x => x.id === idNow); if (m) op.rec.assignee = m.name; else delete op.rec.assigneeId; return; }
    if ((op.rec.assignee || "") !== ((prev && prev.assignee) || "") || (!prev && op.rec.assignee)) {
      const n = String(op.rec.assignee || "").trim().toLowerCase(); const hit = n ? ms.filter(m => m.name.toLowerCase() === n) : [];
      if (hit.length === 1) op.rec.assigneeId = hit[0].id; else delete op.rec.assigneeId;
    }
  }, Store.PRIO.INTERCEPT);
  DRAWER_SECTIONS.push(t => {
    if (!t || !X.isSpaceRec(t) || !spaceOf(t.workspaceId)) return "";
    const w = t.workspaceId; const ms = membersOf(w); const ro = !X.canEdit(w);
    const sel = `<select class="ctl sm" id="spc-asg" data-act-change="spc-asg" data-id="${esc(t.id)}" aria-label="${esc(LX("vx.fAssignee", "Assignee"))}" ${ro ? "disabled" : ""}><option value="">${esc(LX("plx.noAssignee", "No assignee"))}</option>${ms.map(m => `<option value="${esc(m.id)}" ${t.assigneeId === m.id ? "selected" : ""}>${esc(m.id === me(w) ? m.name + " (" + LX("afd.you", "You") + ")" : m.name)}</option>`).join("")}${t.assignee && !t.assigneeId ? `<option value="" selected disabled>${esc(t.assignee)}</option>` : ""}</select>`;
    return `<div class="spc-dr"><div class="section-t">${esc(X.SP("member", "Member"))}</div><div class="hstack spc-dr-row">${sel}${ro ? "" : `<button type="button" class="btn sm" data-act="spc-asg-me" data-id="${esc(t.id)}">${esc(IT("assignMe", "Assign to me"))}</button>`}<button type="button" class="btn sm" data-act="spc-discuss" data-id="${esc(t.id)}">${esc(IT("discuss", "Discuss in chat"))}</button></div></div>`;
  });
  ACT["spc-asg"] = el => { const t = Store.get("tasks", el.dataset.id); if (!t) return; const m = membersOf(t.workspaceId).find(x => x.id === el.value); updateTask(t.id, m ? { assignee: m.name, assigneeId: m.id } : { assignee: "", assigneeId: null }); renderDrawer(); };
  ACT["spc-asg-me"] = el => { const t = Store.get("tasks", el.dataset.id); if (!t) return; const m = membersOf(t.workspaceId).find(x => x.id === me(t.workspaceId)); if (m) updateTask(t.id, { assignee: m.name, assigneeId: m.id }); renderDrawer(); };
  ROW_META.push(t => (t && t.assigneeId && MID.test(t.assigneeId) && X.isSpaceRec(t) ? `<span class="spc-asg-chip" title="${esc(IT("assignedTo", "Assigned to {name}", { name: nameOf(t.assigneeId) }))}" aria-label="${esc(IT("assignedTo", "Assigned to {name}", { name: nameOf(t.assigneeId) }))}">${avatar(t.assigneeId, X.memberName(t.assigneeId) || t.assignee)}</span>` : ""));
  /** The quick-add parse with member n as the assignee: the "+…" text matched by re leaves the title. */
  const asMember = (text, re, n, inner) => { const p = inner(text.replace(re, "$1").replace(/\s{2,}/g, " ").trim()); p.assignee = n; p.chips = (p.chips || []).filter(c => c.kind !== "person").concat([{ kind: "person", label: n }]); return p; };
  /* "+Full Name": a member whose name has spaces (the parser takes one word after "+" unless the name is a known person).
     Round 11 (Todoist bug 3), Todoist syntax: "+Ann" is the member whose first name is Ann (else whose name starts with Ann),
     case-insensitive, when only one member fits; with no single member, "+Ann" stays in the title. */
  QA_LAYERS.push((text, inner) => {
    const w = X.openWs(); if (!X.isSpaceWs(w)) return inner(text);
    const all = membersOf(w).map(m => m.name).filter(Boolean);
    const names = all.filter(n => /\s/.test(n)).sort((a, b) => b.length - a.length);
    for (const n of names) {
      const re = new RegExp("(^|\\s)\\+" + reEsc(n) + "(?=\\s|$)", "i"); if (re.test(text)) return asMember(text, re, n, inner);
    }
    if ((S.settings.quickAddMode || "mindwtr") !== "todoist") return inner(text);
    const KEEP = "\u2063"; let kept = false;
    const re = /(^|\s)\+([\p{L}\p{N}_.'-]+)(?=[\s,;:!?]|$)/u; const m = re.exec(text);
    if (m) {
      const word = m[2].toLowerCase(), first = all.filter(n => n.split(/\s+/)[0].toLowerCase() === word), pre = all.filter(n => n.toLowerCase().startsWith(word));
      const hit = first.length === 1 ? first[0] : !first.length && pre.length === 1 ? pre[0] : null;
      if (hit) return asMember(text, re, hit, inner);
      text = text.replace(re, "$1" + KEEP + "$2"); kept = true; // not a member: the parser leaves it as text
    }
    const p = inner(text);
    if (kept) ["title", "notes"].forEach(k => { if (typeof p[k] === "string") p[k] = p[k].split(KEEP).join("+"); });
    return p;
  });

  /* ======================================================================
     @MENTIONS → notices
     ====================================================================== */
  /** Every "@Name" of a member in text → {memberId: count} (longest names first, so "Ann Lee" wins over "Ann"). */
  function mentionCounts(text, ms) {
    const out = {}; let s = " " + String(text || "") + " ";
    ms.slice().sort((a, b) => b.name.length - a.name.length).forEach(m => {
      if (!m.name) return; const re = new RegExp("(^|[^\\p{L}\\p{N}_@])@" + reEsc(m.name) + "(?![\\p{L}\\p{N}_])", "giu"); let k = 0;
      s = s.replace(re, (x, a) => { k++; return a + " "; }); if (k) out[m.id] = k;
    });
    return out;
  }
  const FIELDS = { tasks: ["title", "notes"], projects: ["notes"], pages: ["title", "body"] };
  /** The texts of a record that can mention someone: {field: text}; comments by id (comment:<id>). */
  function textsOf(coll, r) {
    const o = {}; if (!plain(r)) return o;
    (FIELDS[coll] || []).forEach(f => { if (typeof r[f] === "string") o[f] = r[f]; });
    (Array.isArray(r.comments) ? r.comments : []).forEach(c => { if (c && c.id && typeof c.text === "string") o["comment:" + c.id] = c.text; });
    return o;
  }
  /** About 200 characters of text around the first "@name" (the start of the text when it is not found) for a mention
   * notice. */
  const excerptOf = (text, name) => { const s = String(text || "").replace(/\s+/g, " "); const i = s.toLowerCase().indexOf("@" + String(name).toLowerCase()); return (i < 0 ? s.slice(0, 200) : s.slice(Math.max(0, i - 60), i + 140)).trim(); };
  const titleOf = (coll, r) => String((r && (coll === "projects" ? r.name : r.title)) || "").slice(0, 120);
  Store.intercept((op, origins) => {
    if (T.copying || op.kind !== "put" || !FIELDS[op.coll] || !plain(op.rec) || origins.some(o => LOCAL_SKIP.test(o))) return;
    const w = op.rec.workspaceId; if (!X.isSpaceWs(w) || !spaceOf(w) || !canPost(w)) return;
    const k = op.coll + "|" + op.rec.id; let pd = T.pending.get(k);
    if (!pd) { const j = Store.committed(op.coll, op.rec.id); let prev = null; try { prev = j ? JSON.parse(j) : null; } catch (e) { prev = null; } pd = { w, coll: op.coll, id: String(op.rec.id), base: textsOf(op.coll, prev) }; T.pending.set(k, pd); }
    pd.now = textsOf(op.coll, op.rec); pd.title = titleOf(op.coll, op.rec);
    clearTimeout(pd.timer); pd.timer = setTimeout(() => { T.pending.delete(k); flushMentions(pd).catch(() => {}); }, T.test.mentionMs);
  }, Store.PRIO.INTERCEPT);
  /** New mentions since the typing began → one notice per field (who: the members newly named there). */
  async function flushMentions(pd) {
    const ms = membersOf(pd.w).filter(m => m.id !== me(pd.w)); if (!ms.length) return 0;
    const byWhere = new Map();
    Object.keys(pd.now || {}).forEach(f => {
      const a = mentionCounts(pd.base[f], ms), b = mentionCounts(pd.now[f], ms);
      const who = Object.keys(b).filter(id => b[id] > (a[id] || 0)); if (!who.length) return;
      const where = f.startsWith("comment:") ? "comment" : f; const g = byWhere.get(where) || { to: new Set(), text: pd.now[f] };
      who.forEach(id => g.to.add(id)); byWhere.set(where, g);
    });
    let n = 0;
    for (const [where, g] of byWhere) {
      const to = [...g.to]; const first = ms.find(m => m.id === to[0]);
      await sendNotice(pd.w, to, { coll: pd.coll, id: pd.id, where, excerpt: excerptOf(g.text, first ? first.name : ""), title: pd.title }); n++;
    }
    return n;
  }
  /** Send a mention notice o to members to of space wsId (POST notify; in an end-to-end space one sealed box per
   * recipient, bound to that recipient). Resolves to the server's answer or null (not allowed to post, error). */
  async function sendNotice(wsId, to, o) {
    const s = spaceOf(wsId); if (!s || !to.length || !canPost(wsId)) return null;
    T.sent.push({ wsId, to, where: o.where, e2e: !!s.e2e });
    // end-to-end: one sealed box per recipient, the recipient bound in its AAD (security review v80)
    if (s.e2e) { let r = null; for (const m of to) { try { r = await X.api(wsId, "POST", path(wsId, "notify"), { to: [m], sealed: await X.e2eOf(wsId).then(h => h.sealBox("note", Object.assign({ kind: "mention" }, o), m)) }); } catch (e) { /* next */ } } return r; }
    const body = Object.assign({ to, kind: "mention", where: o.where, excerpt: o.excerpt }, o.coll ? { coll: o.coll, id: o.id } : {}, o.coll && o.title ? { title: o.title } : {}, o.chat ? { chat: o.chat } : {}); // the title too (FULL-APPFLOWY N2): the server keeps the notice only for recipients who may see the item
    try { return await X.api(wsId, "POST", path(wsId, "notify"), body); } catch (e) { return null; }
  }

  /* ---------- the inbox: notices for this member ---------- */
  function pullInbox(wsId) {
    const q = (T.inboxQ.get(wsId) || Promise.resolve()).then(() => pullInboxNow(wsId)).catch(() => 0);
    T.inboxQ.set(wsId, q); return q;
  }
  /** Fetch the member's new notices of space wsId since the last one seen (up to 5 pages; sealed boxes opened with
   * per-sender replay counters) and deliver those from other members. Resolves to how many were delivered. */
  async function pullInboxNow(wsId) {
    const s = spaceOf(wsId); if (!s) return 0;
    let since = Number(cm(wsId).inbox) || 0, got = 0; const seen = Object.assign({}, plain(cm(wsId).boxSeen) ? cm(wsId).boxSeen : {}); // per-sender counters (replays)
    for (let round = 0; round < 5; round++) {
      const r = await X.api(wsId, "GET", path(wsId, "inbox?since=" + since));
      for (const it of (r && Array.isArray(r.items) ? r.items : [])) {
        if (!plain(it) || !Number.isSafeInteger(it.n) || it.n <= since) continue; since = it.n;
        let o = null;
        if (s.e2e) { const b = await X.e2eOf(wsId).then(h => h.openBox(it, "note", seen)).catch(() => null); if (b && plain(b.p)) o = Object.assign({}, b.p, { from: b.by }, b.legacy ? { legacy: true } : {}); }
        else o = it;
        if (o && MID.test(String(o.from)) && o.from !== s.memberId) { deliver(wsId, it.n, o); got++; }
      }
      cmSet(wsId, s.e2e ? { inbox: since, boxSeen: seen } : { inbox: since });
      if (!r || !r.more) break;
    }
    return got;
  }
  const COLL = { tasks: 1, projects: 1, pages: 1 };
  /** Show one received mention notice n: add it to the Notifications inbox (trellis:notify), toast it, send a system
   * notification when the page is hidden (muted chats excepted) and sync the space when the item is not here yet. */
  function deliver(wsId, n, o) {
    const by = nameOf(o.from); const text = String(o.excerpt || "").slice(0, 200);
    const coll = COLL[o.coll] ? o.coll : null; const id = typeof o.id === "string" ? o.id.slice(0, 80) : null;
    const chat = typeof o.chat === "string" && MSGID.test(o.chat);
    const detail = { kind: "mention", forMe: true, source: "space", by, text, at: Date.now(), local: false, commentId: "spn-" + wsId + "-" + n,
      title: chat ? IT("chat", "Chat") + " · " + ((X.get(wsId) || {}).name || "") : String(o.title || "").slice(0, 120) };
    if (chat) detail.route = "space-chat";
    else if (coll === "pages") detail.pageId = id; else if (coll === "tasks") detail.taskId = id; else if (coll === "projects") detail.route = "project-" + id;
    if (chat && ntfOf(wsId) === "none") return; // this space's chat is muted on this device
    if (chat) S.ui.spcWs = wsId;
    if (coll && id && !Store.get(coll, id)) X.sync(wsId).catch(() => {}); // the item itself comes by sync
    T.notices.push(detail);
    try { document.dispatchEvent(new CustomEvent("trellis:notify", { detail })); } catch (e) { /* no page */ }
    const msg = LX("dx.cm.mentioned", "{name} mentioned you", { name: by }) + (detail.title ? " · " + detail.title : "");
    toastSafe(msg);
    if (document.hidden) { try { sysNotify(LX("afa.menTitle", "Mentions"), msg + (text ? "\n" + text : ""), detail.taskId || null); } catch (e) { /* no notifications */ } }
    try { renderSide(); } catch (e) { /* no sidebar */ }
  }

  /* ---------- Web Push: this device's subscription, registered with each space (private previews under the app lock) ---------- */
  const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, "");
  const lockedNow = () => { try { return !!localStorage.getItem("trellis-lock-v1"); } catch (e) { return false; } };
  /** Register this device's Web Push subscription with space wsId (with private previews while the app lock is on) when
   * it subscribed with the same server key; skipped when unchanged within a day. Resolves to whether pushes are set up. */
  async function registerPush(wsId) {
    if (!navigator.serviceWorker || !navigator.serviceWorker.getRegistration) return false;
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null); const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
    if (!sub) return false;
    const priv = lockedNow(); const c = cm(wsId).push || {};
    if (c.endpoint === sub.endpoint && c.private === priv && Date.now() - (c.at || 0) < 86400000) return true;
    const v = await X.api(wsId, "GET", path(wsId, "push")).catch(() => null);
    const key = sub.options && sub.options.applicationServerKey ? b64u(sub.options.applicationServerKey) : "";
    if (!v || !v.publicKey || key !== v.publicKey) return false; // this device subscribed with another server's key: no pushes from this space
    await X.api(wsId, "POST", path(wsId, "push"), { subscription: sub.toJSON(), private: priv, labels: { mention: LX("afa.menTitle", "Mentions"), private: LX("lock.notif", "You have a reminder.") } });
    cmSet(wsId, { push: { endpoint: sub.endpoint, private: priv, at: Date.now() } });
    return true;
  }

  /* ======================================================================
     CHAT
     ====================================================================== */
  const chatOf = wsId => { let c = T.chat.get(wsId); if (!c) { c = { since: 0, msgs: new Map(), order: [], loaded: false, busy: null, seen: {} }; T.chat.set(wsId, c); } return c; };
  /** One chat operation (plain from the server, or opened from a sealed box) folded into the space's chat. */
  function fold(wsId, c, o, by, n, at) {
    if (!plain(o) || !MSGID.test(String(o.id)) || !MID.test(String(by))) return;
    const m = c.msgs.get(o.id);
    if (o.op === "msg") { if (m) return; c.msgs.set(o.id, { id: o.id, by, n, at, text: String(o.text || "").slice(0, 4000), reply: MSGID.test(String(o.reply)) ? o.reply : null, ref: plain(o.ref) && COLL[o.ref.coll] && typeof o.ref.id === "string" ? { coll: o.ref.coll, id: o.ref.id.slice(0, 80) } : null, files: filesOf(o.files), reacts: {} }); c.order.push(o.id); return; }
    if (!m) return;
    if (o.op === "edit" && m.by === by && typeof o.text === "string" && !m.deleted) { m.text = o.text.slice(0, 4000); m.edited = at; }
    else if (o.op === "del" && (m.by === by || X.rank(((membersOf(wsId).find(x => x.id === by)) || {}).role) >= X.RANK.admin)) { m.deleted = true; m.text = ""; }
    else if (o.op === "react" && EMOJI.concat(Object.keys(m.reacts)).includes(o.emoji)) { const l = new Set(m.reacts[o.emoji] || []); if (o.on === false) l.delete(by); else l.add(by); if (l.size) m.reacts[o.emoji] = [...l]; else delete m.reacts[o.emoji]; }
  }
  /** Fetch the chat messages of space wsId added since the last one (up to 20 pages; sealed messages opened in an
   * end-to-end space) and fold them into the chat state; announces new messages from others once the chat is loaded.
   * One fetch at a time: a call meanwhile asks for one more round. */
  function loadChat(wsId) {
    const c = chatOf(wsId); if (c.busy) { c.again = true; return c.busy; }
    c.busy = (async () => {
      const s = spaceOf(wsId); if (!s) return c;
      for (let round = 0; round < 20; round++) {
        const r = await X.api(wsId, "GET", path(wsId, "chat?since=" + c.since));
        for (const op of (r && Array.isArray(r.ops) ? r.ops : [])) {
          if (!plain(op) || !Number.isSafeInteger(op.n) || op.n <= c.since) continue; c.since = op.n;
          const was = c.order.length;
          if (s.e2e) { const b = await X.e2eOf(wsId).then(h => h.openBox(op, "chat", c.seen)).catch(() => null); if (b && (!b.legacy || (plain(b.p) && b.p.op === "msg"))) fold(wsId, c, b.p, b.by, op.n, b.at); } // old-AAD boxes: messages only, never edits
          else fold(wsId, c, op, op.by, op.n, op.at);
          if (c.loaded && c.order.length > was) { const m = c.msgs.get(c.order[c.order.length - 1]); if (m.by !== s.memberId) announce(wsId, m); }
        }
        if (!r || !r.more) break;
      }
      c.loaded = true; return c;
    })().catch(() => c).finally(() => { c.busy = null; if (c.again) { c.again = false; loadChat(wsId); } else after(wsId); });
    return c.busy;
  }
  /** This device's chat notifications for a space: "all" (every message from others), "mentions" (default), "none". */
  const ntfOf = wsId => (/^(all|none)$/.test(cm(wsId).ntf || "") ? cm(wsId).ntf : "mentions");
  /** Announce a new chat message m (toast, and a system notification when the page is hidden) when the space notifies
   * every message and the chat is not open on screen. */
  function announce(wsId, m) {
    if (ntfOf(wsId) !== "all" || (onChat() && curWs() === wsId && !document.hidden)) return;
    const msg = nameOf(m.by) + ": " + m.text.slice(0, 140); T.announced = (T.announced || 0) + 1;
    toastSafe(msg); if (document.hidden) { try { sysNotify(IT("chat", "Chat") + " · " + ((X.get(wsId) || {}).name || ""), msg, null); } catch (e) { /* no notifications */ } }
  }
  /** How many chat messages of space wsId from other members are newer than this device's read mark (deleted ones not
   * counted). */
  const unread = wsId => { const c = T.chat.get(wsId); if (!c) return 0; const read = Number(cm(wsId).read) || 0; const mine = me(wsId); let k = 0; c.msgs.forEach(m => { if (m.n > read && m.by !== mine && !m.deleted) k++; }); return k; };
  const unreadAll = () => active().reduce((a, s) => a + unread(s.wsId), 0);
  /** The space whose chat is shown: the open workspace when it is a space, else the last chosen one, else the first
   * active space. */
  const curWs = () => { const o = X.openWs(); if (spaceOf(o)) return o; if (S.ui.spcWs && spaceOf(S.ui.spcWs)) return S.ui.spcWs; const a = active()[0]; return a ? a.wsId : null; };
  const onChat = () => S.route === "space-chat";
  /** After a chat load: move the read mark when the chat of that space is on screen, then redraw the view and the
   * sidebar. */
  function after(wsId) {
    if (onChat() && curWs() === wsId && !document.hidden) { const c = chatOf(wsId); const top = c.order.length ? c.msgs.get(c.order[c.order.length - 1]).n : 0; if (top > (Number(cm(wsId).read) || 0)) cmSet(wsId, { read: Math.max(top, c.since) }); }
    try { if (onChat()) renderBody(); renderSide(); } catch (e) { /* no view */ }
  }
  /** Post a chat op (message, edit, reaction …) to space wsId, sealed in an end-to-end space, then reload the chat.
   * Throws for viewers. */
  async function postChat(wsId, op) {
    const s = spaceOf(wsId); if (!s || !canPost(wsId)) throw new Error(IT("viewerNote", "Viewers can only read. An admin can make you a commenter."));
    const body = s.e2e ? { sealed: await X.e2eOf(wsId).then(h => h.sealBox("chat", op)) } : op;
    if (s.e2e && op.op === "msg" && Array.isArray(op.files) && op.files.length) body.files = op.files.map(f => f.p); // the opaque paths in clear: the server's orphan sweep keeps them (wave G)
    const r = await X.api(wsId, "POST", path(wsId, "chat"), body);
    await loadChat(wsId); return r;
  }
  /**
   * A message's text as HTML: escaped first, then @mentions and a small Markdown (round 10, FULL-ANYTYPE gap 7): ``` code
   * blocks ```, `code`, **bold**, *italic* / _italic_, ~~strike~~, [label](https://…) and bare http(s) links (new tab, no
   * referrer), "- " / "* " bullets and "> " quotes. Only tags written here come out: the text itself never makes markup.
   */
  function textHTML(text, wsId) {
    const parts = String(text).split(/```/);
    return parts.map((seg, i) => (i % 2 ? `<pre class="spc-code"><code>${esc(seg.replace(/^[a-z0-9]*\n/i, ""))}</code></pre>` : inlineMd(seg, wsId))).join("");
  }
  /** One non-code stretch of a message: inline Markdown on the escaped text, line by line. */
  function inlineMd(seg, wsId) {
    let h = esc(seg); const keep = [];
    const hold = x => { keep.push(x); return "\u0000" + (keep.length - 1) + "\u0000"; };
    h = h.replace(/`([^`\n]+)`/g, (x, c) => hold(`<code>${c}</code>`));
    const link = (u, label) => hold(`<a href="${u}" target="_blank" rel="noopener noreferrer nofollow">${label}</a>`);
    h = h.replace(/\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)"<>]{1,2000})\)/g, (x, l, u) => link(u, l));
    h = h.replace(/(^|[\s(])(https?:\/\/[^\s<>"]{2,2000}[^\s<>".,;:!?)])/g, (x, a, u) => a + link(u, u));
    membersOf(wsId).map(m => m.name).filter(Boolean).sort((a, b) => b.length - a.length).forEach(n => { h = h.replace(new RegExp("(^|[^\\p{L}\\p{N}_@&])@(" + reEsc(esc(n)) + ")(?![\\p{L}\\p{N}_])", "giu"), (x, a, b) => `${a}<span class="spc-mention">@${b}</span>`); });
    h = h.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>").replace(/~~([^~\n]+)~~/g, "<del>$1</del>").replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>").replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, "$1<em>$2</em>");
    h = h.split("\n").map(l => (/^\s*[-*] /.test(l) ? `<span class="spc-li">• ${l.replace(/^\s*[-*] /, "")}</span>` : /^&gt; /.test(l) ? `<span class="spc-bq">${l.slice(5)}</span>` : l)).join("<br>");
    return h.replace(/\u0000(\d+)\u0000/g, (x, i) => keep[+i]);
  }
  /** A sealed attachment's {ep, h} as sent (key epoch, SHA-256 of the body), or null. */
  const encOf = e => (plain(e) && Number.isSafeInteger(e.ep) && e.ep > 0 && /^[0-9a-f]{64}$/.test(String(e.h)) ? { ep: e.ep, h: e.h } : null);
  /** Attachments of a message, as sent (round 10): at most 4 {p: "chat/<name>", name, size, type}, in an end-to-end space
   * with enc {ep, h} (wave G). */
  const filesOf = v => (Array.isArray(v) ? v.slice(0, 4).filter(f => plain(f) && /^chat\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/.test(String(f.p)) && !String(f.p).includes("..")).map(f => Object.assign({ p: f.p, name: String(f.name || f.p.slice(5)).slice(0, 120), size: Number(f.size) || 0, type: String(f.type || "") }, encOf(f.enc) ? { enc: encOf(f.enc) } : {})) : []);
  const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  /** The attachment chips of a message (images also as a thumbnail, filled after the render by fillThumbs). */
  const filesHTML = (wsId, m) => (m.files && m.files.length ? `<div class="spc-files">${m.files.map(f => `<button type="button" class="chip btnchip spc-file" data-act="spc-file" data-p="${esc(f.p)}" data-name="${esc(f.name)}">${/^image\/(png|jpeg|gif|webp)$/.test(f.type) ? `<img class="spc-thumb" data-spc-img="${esc(f.p)}" alt="">` : ""}${ic("clip")}${esc(f.name)} <span class="muted">${esc(kb(f.size))}</span></button>`).join("")}</div>` : "");
  /** The attachment entry of space wsId's chat stored at path p (the newest message naming it), or null. */
  function fileEntry(wsId, p) { const c = T.chat.get(wsId); let hit = null; if (c) c.msgs.forEach(m => (m.files || []).forEach(f => { if (f.p === p) hit = f; })); return hit; }
  /** A chat attachment as a Blob: fetched with the space's token; in an end-to-end space the sealed body is checked
   * against the hash its signed message carries and opened with the space key (wave G), typed as the message says. */
  async function fileBlob(wsId, p) {
    const r = await X.authFetch(wsId, "/v1/attachments/" + p.split("/").map(encodeURIComponent).join("/"));
    if (!r.ok) throw new Error("HTTP " + r.status);
    const f = fileEntry(wsId, p); const s = spaceOf(wsId);
    if (!(f && f.enc)) { if (s && s.e2e) throw new Error(IT("filePlain", "This attachment is not sealed, so it is not shown in an end-to-end encrypted space.")); return r.blob(); }
    const bytes = await X.e2eOf(wsId).then(async h => h.openFile(new Uint8Array(await r.arrayBuffer()), p, f.enc));
    return new Blob([bytes], { type: f.type || "application/octet-stream" });
  }
  /** Load image attachments' thumbnails (the space's token goes in a header, so not a plain src): blob URLs, cached. */
  function fillThumbs(wsId) {
    document.querySelectorAll("img[data-spc-img]:not([src])").forEach(img => {
      const p = img.dataset.spcImg; const hit = T.thumbs.get(wsId + "|" + p); if (hit) { img.src = hit; return; }
      fileBlob(wsId, p).then(b => { if (!b || !/^image\/(png|jpeg|gif|webp)$/.test(b.type)) return; const u = URL.createObjectURL(b); T.thumbs.set(wsId + "|" + p, u); img.src = u; }).catch(() => {});
    });
  }
  /** n random bytes as hex (opaque attachment names in end-to-end spaces). */
  const hexId = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, "0")).join("");
  /** WS4 G9 (review S2): before plain files go up, the space's state from its server. A space whose owner turned on
   * end-to-end encryption since this device last looked gets no plain file (the server cannot tell a sealed body from a
   * plain one, so this device must not send one): the refresh starts its switch-over and the upload is refused; an answer
   * that does not say "plain" (offline, an error) refuses it too. */
  async function plainOk(wsId) {
    let v = null; try { v = await X.api(wsId, "GET", X.spacePath(wsId)); } catch (e) { v = null; }
    if (v && v.e2e === false) return;
    if (v && v.e2e) { X.refresh(wsId).catch(() => {}); throw new Error(LX("spx.uploadWait", "This space now has end-to-end encryption. Files can be attached once this device has switched over.")); }
    throw new Error(LX("spx.uploadUnknown", "The space's server could not be reached to check it, so nothing was uploaded. Try again."));
  }
  /** Upload the composer's files to the space's attachment store: [{p, name, size, type}] for the message. In an
   * end-to-end space (wave G) each file is sealed with the space key first (js/spaces/spaces-e2e.js sealFile) and stored
   * under an opaque random name, so the server holds neither its name, type nor content; the entry adds enc {ep, h}. */
  async function uploadFiles(wsId, files, msgId) {
    const out = []; const e2e = !!(spaceOf(wsId) || {}).e2e;
    if (!e2e) await plainOk(wsId);
    for (const f of [...files].slice(0, 4)) {
      if (f.size > 25 * 1048576) throw new Error(IT("fileBig", "{name} is larger than 25 MB.", { name: f.name }));
      const safe = (msgId + "-" + String(f.name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._-]+/, "")).slice(0, 180) || msgId;
      const p = e2e ? "chat/" + hexId(16) + ".bin" : "chat/" + safe;
      const sealed = e2e ? await X.e2eOf(wsId).then(async h => h.sealFile(new Uint8Array(await f.arrayBuffer()), p)) : null;
      const r = await X.authFetch(wsId, "/v1/attachments/" + p.split("/").map(encodeURIComponent).join("/"), { method: "PUT", headers: { "Content-Type": sealed ? "application/octet-stream" : f.type || "application/octet-stream" }, body: sealed ? sealed.body : f });
      if (!r.ok) throw new Error(IT("fileFail", "{name} could not be uploaded ({status}).", { name: f.name, status: r.status }));
      out.push(Object.assign({ p, name: String(f.name || safe).slice(0, 120), size: f.size, type: f.type || "application/octet-stream" }, sealed ? { enc: { ep: sealed.ep, h: sealed.h } } : {}));
    }
    return out;
  }
  /** Files can be attached by editors and up (the attachment store's rule); in end-to-end spaces they are sealed. */
  const canAttach = wsId => { const s = spaceOf(wsId); return !!s && rankOf(wsId) >= X.RANK.editor; };
  /** A chat message time: hours and minutes today, else a short date. */
  const timeOf = at => { const d = new Date(at || 0); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
  /** The title of a record a chat message links to, "Untitled", or "A deleted item". */
  function refLabel(ref) { const r = Store.get(ref.coll, ref.id); return r && !r.deletedAt ? titleOf(ref.coll, r) || LX("sub.untitled", "Untitled") : LX("plx.deletedItem", "A deleted item"); }
  /** One chat message: avatar, name, time, edited mark, quoted reply, text (or the edit form while editing, or "Message
   * deleted"), files, linked item, reactions and the actions this member may use. */
  function msgHTML(wsId, m, c) {
    const mine = m.by === me(wsId); const admin = rankOf(wsId) >= X.RANK.admin; const name = nameOf(m.by);
    const rp = m.reply ? c.msgs.get(m.reply) : null;
    const editing = S.ui.spcEdit === m.id && mine && !m.deleted;
    const reacts = Object.keys(m.reacts).map(e => { const l = m.reacts[e]; const on = l.includes(me(wsId)); return `<button type="button" class="chip btnchip spc-react ${on ? "on" : ""}" data-act="spc-react" data-id="${esc(m.id)}" data-v="${esc(e)}" aria-pressed="${on}" title="${esc(l.map(nameOf).join(", "))}" ${canPost(wsId) ? "" : "disabled"}>${esc(e)} ${l.length}</button>`; }).join("");
    return `<div class="spc-msg ${mine ? "mine" : ""}" data-spc-msg="${esc(m.id)}">${avatar(m.by, name)}<div class="spc-mb">
      <div class="spc-mh"><b>${esc(name)}</b> <time class="muted">${esc(timeOf(m.at))}</time>${m.edited ? ` <span class="muted">${esc(IT("edited", "(edited)"))}</span>` : ""}</div>
      ${rp ? `<div class="spc-quote muted">${esc(IT("replyTo", "Reply to {name}", { name: nameOf(rp.by) }))}: ${esc(rp.deleted ? IT("deleted", "Message deleted") : rp.text.slice(0, 120))}</div>` : ""}
      ${m.deleted ? `<div class="spc-text muted">${esc(IT("deleted", "Message deleted"))}</div>` : editing ? `<form data-form="spc-edit" data-id="${esc(m.id)}" class="spc-editf"><textarea class="ctl" name="text" rows="2" aria-label="${esc(LX("i7.s.Edit", "Edit"))}">${esc(m.text)}</textarea><div class="row-btns"><button type="button" class="btn sm" data-act="spc-edit-cancel">${esc(X.SP("cancel", "Cancel"))}</button><button class="btn sm primary">${esc(LX("focus.savedSave", "Save"))}</button></div></form>` : `<div class="spc-text">${textHTML(m.text, wsId)}</div>`}
      ${m.deleted ? "" : filesHTML(wsId, m)}
      ${m.ref && !m.deleted ? `<button type="button" class="chip btnchip spc-ref" data-act="spc-open-ref" data-coll="${esc(m.ref.coll)}" data-id="${esc(m.ref.id)}">${ic(m.ref.coll === "pages" ? "note" : m.ref.coll === "projects" ? "folder" : "done")}${esc(refLabel(m.ref))}</button>` : ""}
      ${m.deleted ? "" : `<div class="spc-acts">${reacts}${canPost(wsId) ? `<span class="spc-pickwrap"><button type="button" class="icon-btn sm" data-act="spc-react-pick" data-id="${esc(m.id)}" aria-label="${esc(LX("plx.reactions", "Reactions"))}" title="${esc(LX("plx.reactions", "Reactions"))}">☺+</button>${S.ui.spcPick === m.id ? `<span class="spc-pick" role="group" aria-label="${esc(LX("plx.reactions", "Reactions"))}">${EMOJI.map(e => `<button type="button" class="icon-btn sm" data-act="spc-react" data-id="${esc(m.id)}" data-v="${e}" aria-label="${e}">${e}</button>`).join("")}</span>` : ""}</span><button type="button" class="btn sm ghost" data-act="spc-reply" data-id="${esc(m.id)}">${esc(LX("dx.cm.reply", "Reply"))}</button>` : ""}${mine ? `<button type="button" class="btn sm ghost" data-act="spc-edit" data-id="${esc(m.id)}">${esc(LX("i7.s.Edit", "Edit"))}</button>` : ""}${mine || admin ? `<button type="button" class="btn sm ghost danger" data-act="spc-del" data-id="${esc(m.id)}">${esc(S.ui.spcDel === m.id ? IT("delSure", "Delete for everyone?") : LX("tpl.delete", "Delete"))}</button>` : ""}</div>`}
    </div></div>`;
  }
  /** The space chat view: space and notification pickers, the messages, the reply / linked-item bar and the compose
   * form; starts loading the chat when it is not loaded. */
  function chatHTML() {
    const wsId = curWs();
    if (!wsId) return emptyHTML("people", X.SP("none", "No shared spaces on this device yet."), X.SP("help", "Work on projects and pages with other people."));
    const c = chatOf(wsId); if (!c.loaded && !c.busy) loadChat(wsId);
    const spaces = active();
    const pick = spaces.length > 1 ? `<label class="lbl spc-space">${esc(X.SP("space", "Space"))} <select class="ctl sm" data-act-change="spc-space" aria-label="${esc(X.SP("space", "Space"))}">${spaces.map(s => `<option value="${esc(s.wsId)}" ${s.wsId === wsId ? "selected" : ""}>${esc(s.name || s.spaceId)}${unread(s.wsId) ? " (" + unread(s.wsId) + ")" : ""}</option>`).join("")}</select></label>` : "";
    const nt = ntfOf(wsId);
    const ntf = `<label class="lbl spc-space">${esc(IT("ntf", "Notify me"))} <select class="ctl sm" data-act-change="spc-ntf" aria-label="${esc(IT("ntf", "Notify me"))}">${[["all", IT("ntfAll", "Every message")], ["mentions", IT("ntfMen", "Mentions only")], ["none", IT("ntfNone", "Nothing")]].map(([v, l]) => `<option value="${v}" ${nt === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    const list = c.order.map(id => c.msgs.get(id)).filter(Boolean);
    const rp = S.ui.spcReply && c.msgs.get(S.ui.spcReply); const ref = S.ui.spcRef && S.ui.spcRef.ws === wsId ? S.ui.spcRef : null;
    const composer = canPost(wsId) ? `<form data-form="spc-send" class="spc-compose" autocomplete="off">
        ${rp ? `<div class="spc-quote muted">${esc(IT("replyTo", "Reply to {name}", { name: nameOf(rp.by) }))}: ${esc(rp.text.slice(0, 120))} <button type="button" class="icon-btn sm" data-act="spc-reply-x" aria-label="${esc(X.SP("cancel", "Cancel"))}">${ic("x")}</button></div>` : ""}
        ${ref ? `<div class="spc-quote muted">${ic("link")}${esc(refLabel(ref))} <button type="button" class="icon-btn sm" data-act="spc-ref-x" aria-label="${esc(X.SP("cancel", "Cancel"))}">${ic("x")}</button></div>` : ""}
        <div class="spc-msug" id="spcMsug" role="listbox" aria-label="${esc(LX("plx.members", "Members"))}" hidden></div>
        <div class="hstack"><textarea class="ctl" id="spc-text" name="text" rows="2" maxlength="4000" placeholder="${esc(IT("ph", "Write a message. @ mentions a member."))}" aria-label="${esc(IT("ph", "Write a message. @ mentions a member."))}"></textarea>${canAttach(wsId) ? `<label class="btn sm spc-attach">${ic("clip")}${esc(LX("r10c.attach", "Attach files"))}<input type="file" name="files" multiple hidden></label>` : ""}<button class="btn primary">${esc(LX("afa.send", "Send"))}</button></div>
        <p class="muted spc-mdhelp">${esc(LX("r10c.mdHelp", "**bold**, *italic*, `code`, [link](https://…), - list"))}</p>
        ${S.ui.spcErr ? `<p class="spu-msg" role="alert">${esc(S.ui.spcErr)}</p>` : ""}</form>`
      : `<p class="muted spc-ro" role="note">${esc(IT("viewerNote", "Viewers can only read. An admin can make you a commenter."))}</p>`;
    return `<div class="spc-chat" data-spc-chat="${esc(wsId)}"><div class="hstack spc-head">${pick}${ntf}</div><div class="spc-msgs" role="log" aria-live="polite" aria-label="${esc(IT("chat", "Chat"))}">${list.length ? list.map(m => msgHTML(wsId, m, c)).join("") : `<p class="muted">${esc(c.loaded ? IT("empty", "No messages yet.") : LX("w6d.plLoading", "Loading…"))}</p>`}</div>${composer}</div>`;
  }
  NAV_EXTRA.push({ group: "more", route: "space-chat", get label() { return IT("chat", "Chat"); }, icon: "people", count: () => unreadAll() || "" });
  ROUTES.push(r => (r === "space-chat" ? { kind: "spc-chat", title: IT("chat", "Chat"), sub: IT("chatSub", "Messages with a shared space's members."), noQuickAdd: true } : null));
  BODY["spc-chat"] = () => chatHTML();
  T.thumbs = new Map();
  ACT["spc-file"] = el => {
    const wsId = curWs(); const p = el.dataset.p; if (!wsId || !/^chat\//.test(String(p))) return;
    fileBlob(wsId, p).then(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = el.dataset.name || "file"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }, fail);
  };
  /* What is being written in the composer survives a redraw of the chat (its messages loading, a new message, a sync),
     which replaces the form: the files picked, kept per space until the message is sent (they used to be dropped, and the
     message went without them), and the text typed, with its caret and focus (it used to be wiped). collab.smoke.js
     COLL-06c. */
  const picks = new Map(); const pickEls = new Map(); let draft = null;
  const PICK = 'form[data-form="spc-send"] input[type=file]';
  /** Remember the files picked in input i for space w, and the input itself (it keeps them once detached). */
  const remember = (w, i) => { picks.set(w, [...i.files]); pickEls.set(w, i); };
  document.addEventListener("change", e => {
    const i = /** @type {HTMLInputElement} */ (e.target); const w = curWs();
    if (!w || !i || !i.matches || !i.matches(PICK)) return;
    if (i.files && i.files.length) remember(w, i); else { picks.delete(w); pickEls.delete(w); }
  });
  // and just before each body redraw (a redraw can come before the input's change event has been handled)
  Hooks.on("body:guard", () => {
    const i = /** @type {HTMLInputElement|null} */ (document.querySelector(PICK)); const w = onChat() && curWs(); if (w && i && i.files && i.files.length) remember(w, i);
    const t = /** @type {HTMLTextAreaElement|null} */ (document.getElementById("spc-text"));
    draft = w && t && t.value ? { w, text: t.value, focus: document.activeElement === t, a: t.selectionStart, b: t.selectionEnd } : null;
  });
  /** Put the text kept before a redraw back into the new composer (see above). */
  const keepDraft = wsId => {
    const d = draft; draft = null; const t = /** @type {HTMLTextAreaElement|null} */ (document.getElementById("spc-text"));
    if (!d || d.w !== wsId || !t || t.value) return;
    t.value = d.text; if (d.focus) { t.focus({ preventScroll: true }); try { t.setSelectionRange(d.a, d.b); } catch (e) { /* no caret */ } }
  };
  /** Put the files kept for wsId back into the composer after a redraw: the picked input itself goes back in place of the
   * new empty one (a detached input keeps its files, so this does not depend on the browser letting a page set an input's files),
   * else the files are set on the new input where the engine allows it. */
  const keepPicks = wsId => {
    const i = /** @type {HTMLInputElement|null} */ (document.querySelector(PICK)); const kept = picks.get(wsId);
    if (!i || !kept || (i.files && i.files.length)) return;
    const old = pickEls.get(wsId);
    if (old && old !== i && !old.isConnected && old.files && old.files.length) { i.replaceWith(old); return; }
    try { const dt = new DataTransfer(); kept.forEach(f => dt.items.add(f)); i.files = dt.files; } catch (e) { /* the send reads picks instead */ }
  };
  AFTER.push(() => {
    if (!onChat()) return; const w0 = curWs(); if (w0) { fillThumbs(w0); keepPicks(w0); keepDraft(w0); } const box = document.querySelector(".spc-msgs"); if (box && !box.dataset.spcScrolled) { box.scrollTop = box.scrollHeight; box.dataset.spcScrolled = "1"; }
    const w = curWs(); if (w) after0(w);
  });
  /** Move the read mark of space wsId to its newest chat message while the page is visible (runs after each render of
   * the chat) and redraw the sidebar's unread count. */
  const after0 = wsId => { const c = T.chat.get(wsId); if (!c || !c.order.length || document.hidden) return; const top = c.msgs.get(c.order[c.order.length - 1]).n; if (top > (Number(cm(wsId).read) || 0)) { cmSet(wsId, { read: top }); setTimeout(() => { try { renderSide(); } catch (e) { /* no sidebar */ } }, 0); } };
  const msgOf = id => { const c = T.chat.get(curWs()); return c ? c.msgs.get(id) : null; };
  const fail = e => { S.ui.spcErr = String((e && e.message) || e); renderBody(); };
  ACT["spc-ntf"] = el => { const w = curWs(); if (w) cmSet(w, { ntf: el.value }); renderBody(); };
  ACT["spc-space"] = el => { S.ui.spcWs = el.value; S.ui.spcReply = null; renderBody(); };
  ACT["form:spc-send"] = async f => {
    const wsId = curWs(); const text = String(f.text.value || "").trim(); const picked = f.files && f.files.files && f.files.files.length ? [...f.files.files] : (picks.get(wsId) || []).slice();
    if (!wsId || (!text && !picked.length)) return;
    const op = { op: "msg", id: rid(), text: text.slice(0, 4000) };
    if (picked.length) { try { op.files = await uploadFiles(wsId, picked, op.id); } catch (e) { fail(e); return; } } // round 10: attachments first
    if (S.ui.spcReply && msgOf(S.ui.spcReply)) op.reply = S.ui.spcReply;
    if (S.ui.spcRef && S.ui.spcRef.ws === wsId) op.ref = { coll: S.ui.spcRef.coll, id: S.ui.spcRef.id };
    S.ui.spcErr = ""; f.text.value = ""; picks.delete(wsId); pickEls.delete(wsId); if (f.files && f.files.value) f.files.value = "";
    postChat(wsId, op).then(() => {
      S.ui.spcReply = null; S.ui.spcRef = null;
      const ms = membersOf(wsId).filter(m => m.id !== me(wsId)); const who = Object.keys(mentionCounts(text, ms));
      if (who.length) sendNotice(wsId, who, { chat: op.id, where: "chat", excerpt: text.slice(0, 200) });
      renderBody(); const t = document.getElementById("spc-text"); if (t) t.focus();
    }, e => { f.text.value = text; if (picked.length) picks.set(wsId, picked); fail(e); });
  };
  ACT["spc-reply"] = el => { S.ui.spcReply = el.dataset.id; renderBody(); const t = document.getElementById("spc-text"); if (t) t.focus(); };
  ACT["spc-reply-x"] = () => { S.ui.spcReply = null; renderBody(); };
  ACT["spc-ref-x"] = () => { S.ui.spcRef = null; renderBody(); };
  ACT["spc-react-pick"] = el => { S.ui.spcPick = S.ui.spcPick === el.dataset.id ? null : el.dataset.id; renderBody(); };
  ACT["spc-react"] = el => { const m = msgOf(el.dataset.id); if (!m) return; const on = !(m.reacts[el.dataset.v] || []).includes(me(curWs())); S.ui.spcPick = null; postChat(curWs(), { op: "react", id: m.id, emoji: el.dataset.v, on }).then(() => renderBody(), fail); };
  ACT["spc-edit"] = el => { S.ui.spcEdit = el.dataset.id; renderBody(); const t = document.querySelector('form[data-form="spc-edit"] textarea'); if (t) t.focus(); };
  ACT["spc-edit-cancel"] = () => { S.ui.spcEdit = null; renderBody(); };
  ACT["form:spc-edit"] = f => { const text = String(f.text.value || "").trim(); const id = f.dataset.id; S.ui.spcEdit = null; if (!text) return renderBody(); postChat(curWs(), { op: "edit", id, text: text.slice(0, 4000) }).then(() => { const ae = document.activeElement; if (ae && ae.blur) ae.blur(); renderBody(); }, fail); };
  ACT["spc-del"] = el => { if (S.ui.spcDel !== el.dataset.id) { S.ui.spcDel = el.dataset.id; renderBody(); return; } S.ui.spcDel = null; postChat(curWs(), { op: "del", id: el.dataset.id }).then(() => renderBody(), fail); };
  ACT["spc-open-ref"] = el => { const coll = el.dataset.coll, id = el.dataset.id; if (!Store.get(coll, id)) return; if (coll === "tasks") openDrawer(id); else go((coll === "pages" ? "page-" : "project-") + id); };
  ACT["spc-discuss"] = el => { const t = Store.get("tasks", el.dataset.id); if (!t || !X.isSpaceRec(t)) return; S.ui.spcWs = t.workspaceId; S.ui.spcRef = { ws: t.workspaceId, coll: "tasks", id: t.id }; closeDrawer(); go("space-chat"); setTimeout(() => { const x = document.getElementById("spc-text"); if (x) x.focus(); }, 30); };
  /* @ suggestions in the chat box (the members of the chat's space) */
  document.addEventListener("input", e => {
    const ta = e.target; if (!ta || ta.id !== "spc-text") return; const box = document.getElementById("spcMsug"); if (!box) return;
    const m = /(^|\s)@([^\s@]{0,30})$/.exec(ta.value.slice(0, ta.selectionStart)); if (!m) { box.hidden = true; box.textContent = ""; return; }
    const q = m[2].toLowerCase(); const names = mentionNames(curWs()).filter(n => n.toLowerCase().startsWith(q) || n.toLowerCase().includes(" " + q)).slice(0, 6);
    box.textContent = ""; names.forEach(n => { const b = document.createElement("button"); b.type = "button"; b.className = "spc-msug-o"; b.setAttribute("role", "option"); b.dataset.act = "spc-mention"; b.dataset.v = n; b.textContent = "@" + n; box.appendChild(b); });
    box.hidden = !names.length;
  });
  ACT["spc-mention"] = el => { const ta = document.getElementById("spc-text"); if (!ta) return; const pos = ta.selectionStart; const before = ta.value.slice(0, pos).replace(/@([^\s@]{0,30})$/, "@" + el.dataset.v + " "); ta.value = before + ta.value.slice(pos); ta.focus(); ta.setSelectionRange(before.length, before.length); const box = document.getElementById("spcMsug"); if (box) { box.hidden = true; box.textContent = ""; } };

  /* ---------- "@" in page and task-page editors: members first (js/notes/editor.js registerAt) ---------- */
  if (W.AFE && AFE.registerAt) AFE.registerAt(q => {
    const w = X.openWs(); if (!X.isSpaceWs(w)) return [];
    const ql = String(q || "").toLowerCase().trim();
    const mine = me(w);
    return membersOf(w).filter(m => m.id !== mine && m.name && (!ql || m.name.toLowerCase().startsWith(ql) || m.name.toLowerCase().includes(" " + ql))).slice(0, 6)
      .map(m => ({ icon: "👤", label: "@" + m.name, hint: X.SP("r." + m.role, m.role), run: st => insertMember(st, m) }));
  });
  /** Insert "@Name" and a space for a member at the caret (AFFiNE 31, AppFlowy 32), as the editor inserts its chips: the
   *  space after is a hard one (a plain one at the end of a line would fold away). The space typed before "@" stays: the
   *  text goes in at the caret itself, not through insertText, which moved it before that space ("Ask@Bo", AFFiNE B2). */
  function insertMember(st, m) {
    const s = getSelection(); const r = s && s.rangeCount ? s.getRangeAt(0) : null;
    if (!st || !st.ed || !r || !st.ed.contains(r.startContainer) || !W.AFE || !AFE.commit) { try { document.execCommand("insertText", false, "@" + m.name + " "); } catch (e) { /* no editor */ } return; }
    const n = r.startContainer; if (r.collapsed && n.nodeType === 3 && r.startOffset === n.nodeValue.length - 1 && /[ \u00a0]$/.test(n.nodeValue)) r.setStart(n, n.nodeValue.length); // the caret was put before the trailing space
    const txt = "@" + m.name + "\u00a0"; r.deleteContents(); const tn = document.createTextNode(txt); r.insertNode(tn);
    const c = document.createRange(); c.setStart(tn, txt.length); c.collapse(true); s.removeAllRanges(); s.addRange(c);
    AFE.commit(st); markSoon();
  }
  /* Mention chips: every "@Name" of a member in an open editor of a space record is drawn as a chip through the CSS Custom
     Highlight API, without touching the DOM: the Markdown stays "@Name" (what the notice diff above and other devices read),
     and live co-editing and the per-block merge (js/spaces/live-edit.js, js/sync/edit-merge.js, which patch text nodes) see
     the same text as before. Browsers without the API show the plain text. */
  const HL = "spc-mention";
  /** Re-mark the mentions of every open editor that belongs to a space record. @returns {number} the chips drawn */
  function markMentions() {
    if (!W.CSS || !CSS.highlights || !W.Highlight) return 0;
    const ranges = [];
    document.querySelectorAll("#viewBody .afp-doc[data-afp-page] .afe-ed, #drawer .afe-ed").forEach(ed => {
      const host = ed.closest("[data-afp-page]"); const rec = host ? W.AFP && AFP.get(host.dataset.afpPage) : S.tasks[S.openId];
      if (!rec || !X.isSpaceRec(rec)) return;
      const ms = membersOf(rec.workspaceId).filter(m => m.name).sort((a, b) => b.name.length - a.name.length); if (!ms.length) return;
      const re = new RegExp("(^|[^\\p{L}\\p{N}_@])@(?:" + ms.map(m => reEsc(m.name)).join("|") + ")(?![\\p{L}\\p{N}_])", "giu");
      const tw = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let nd, mm;
      while ((nd = tw.nextNode())) {
        const pe = nd.parentElement; if (!pe || pe.closest("code,pre,a,.afe-atom,.afe-ui,.w11n-embed")) continue;
        re.lastIndex = 0; while ((mm = re.exec(nd.nodeValue))) { const r = document.createRange(); const a = mm.index + mm[1].length; r.setStart(nd, a); r.setEnd(nd, mm.index + mm[0].length); ranges.push(r); }
      }
    });
    if (ranges.length) CSS.highlights.set(HL, new Highlight(...ranges)); else CSS.highlights.delete(HL);
    return ranges.length;
  }
  let markT = 0;
  const markSoon = () => { clearTimeout(markT); markT = setTimeout(() => { try { markMentions(); } catch (e) { console.error(e); } }, 120); };
  AFTER.push(markSoon);
  document.addEventListener("input", e => { if (e.target && e.target.closest && e.target.closest(".afe-ed")) markSoon(); }, true);
  T.markMentions = markMentions;

  /* ---------- the live channel, polling ---------- */
  /** js/spaces/live.js: "chat" (a new operation) or "notify" (a notice for this member) arrived for wsId. */
  function nudge(wsId, ev) { if (!spaceOf(wsId)) return; if (ev === "chat") loadChat(wsId); else pullInbox(wsId); }
  /** Periodic poll while the page is visible: for every active space pull notices, reload a chat that is loaded or on
   * screen, and keep the push registration up to date. */
  function tick() {
    if (document.hidden && !T.test.always) return;
    active().forEach(s => { pullInbox(s.wsId); if (T.chat.has(s.wsId) || onChat()) loadChat(s.wsId); registerPush(s.wsId).catch(() => {}); });
  }
  T.tick = tick;
  const LB = new Map(); // wsId → {bad: the credential a 401 refused} | {n: failures, at: no retry before, t: retry timer}
  const linking = new Set();
  T.link = LB;
  /**
   * Tie this membership to this device's own library on the same server (server/src/spaces.js linkLibrary: POST
   * /v1/spaces/:id/link with the library's credential and the member token), for a space joined with only the invite link
   * (before this device synced with an account there): a hosted organisation that removes the person then removes this
   * membership too. The library's server and credential come from W6D.syncServer() (js/calendar/ics-fetch.js: the web
   * page's server, else the apps' self-hosted one). Not part of the poll: linkAll runs when a space is joined or the app
   * opens with spaces (js/spaces/spaces.js autoCollab) and after each successful sync (the device may just have signed in).
   * An answer that won't change (tied, tied elsewhere, unknown, an older server) is kept; a 401 is not retried with the
   * same credential; other failures (5xx, network) back off exponentially (T.test.linkMs doubling, at most 6 h).
   */
  async function linkLibrary(s) {
    const id = s.wsId; const tok = W.TrellisVault ? W.TrellisVault.peek("space:" + id) : null;
    if (cm(id).lib || !tok || linking.has(id)) return;
    linking.add(id);
    try {
      let sv = null; try { sv = W.W6D && W6D.syncServer ? await W6D.syncServer() : null; } catch (e) { /* no server */ }
      const b = LB.get(id) || {};
      if (!sv || !sv.token || X.cleanBase(sv.base) !== s.host || b.bad === sv.token || b.at > Date.now()) return;
      let st = 0;
      try { st = (await fetch(s.host + X.spacePath(id, "/link"), { method: "POST", cache: "no-store", headers: { Authorization: "Bearer " + sv.token, "Content-Type": "application/json" }, body: JSON.stringify({ memberToken: tok }) })).status; } catch (e) { /* network: back off */ }
      clearTimeout(b.t);
      if ([200, 403, 404, 409].includes(st)) { LB.delete(id); cmSet(id, { lib: st === 200 || st === 409 ? "tied" : "no" }); return; }
      if (st === 401) { LB.set(id, { bad: sv.token }); return; }
      const n = (b.n || 0) + 1, ms = Math.min(T.test.linkMs * 2 ** (n - 1), 216e5);
      LB.set(id, { n, at: Date.now() + ms, t: X.test.noTimers ? 0 : setTimeout(() => { const x = spaceOf(id); if (x) linkLibrary(x).catch(() => {}); }, ms + 50) });
    } finally { linking.delete(id); }
  }
  /** Try the library tie for every active space (see linkLibrary). */
  const linkAll = () => { active().forEach(s => linkLibrary(s).catch(() => {})); people(); };
  /** WS4 G12: the members as Human objects of their space (js/spaces/people-objects.js, loaded here). */
  const people = () => { if (T.test.noPeople) return; lzJS("spaces/people-objects").then(() => TrellisPeople.ensureAll()).catch(() => {}); };
  if (typeof Hooks !== "undefined" && Hooks.on) Hooks.on("sync:after", c => { Promise.resolve(c && c.result).then(linkAll, () => {}); });
  if (!X.test.noTimers) { setInterval(tick, T.test.pollMs); setTimeout(tick, 500); }

  addStyle(`
.spc-files{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0}.spc-file{display:inline-flex;align-items:center;gap:4px}.spc-thumb{max-width:160px;max-height:120px;border-radius:6px;display:block}.spc-code{background:var(--soft,#f4f4f4);padding:6px 8px;border-radius:6px;overflow:auto;margin:4px 0;white-space:pre-wrap}.spc-bq{border-inline-start:3px solid var(--line,#ccc);padding-inline-start:6px;display:inline-block}.spc-mdhelp{font-size:11px;margin:2px 0 0}.spc-attach{cursor:pointer}
.spc-share .spc-to{border:1px solid var(--line);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:6px}
.spc-opt{display:flex;gap:8px;align-items:flex-start}.spc-opt input[type=radio]{margin-top:4px}
.spc-av{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--av);color:#fff;font-size:10.5px;font-weight:650;flex:none}
.spc-asg-chip .spc-av{width:18px;height:18px;font-size:9px}
.spc-dr-row{flex-wrap:wrap;gap:6px}
.spc-chat{display:flex;flex-direction:column;gap:10px;max-width:760px}
.spc-msgs{display:flex;flex-direction:column;gap:10px;max-height:62vh;overflow:auto;padding:4px 2px}
.spc-msg{display:flex;gap:8px;align-items:flex-start}.spc-msg .spc-av{width:28px;height:28px;font-size:11px}
.spc-mb{min-width:0;flex:1}.spc-text{white-space:normal;overflow-wrap:anywhere}
.spc-mention{color:var(--accent);font-weight:600}::highlight(spc-mention){color:var(--accent);background-color:color-mix(in srgb,var(--accent) 14%,transparent)}
.spc-quote{border-left:3px solid var(--line);padding-left:8px;font-size:12.5px;margin:2px 0;overflow-wrap:anywhere}
.spc-acts{display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-top:2px}
.spc-react.on{border-color:var(--accent);color:var(--accent)}
.spc-pickwrap{position:relative}.spc-pick{display:inline-flex;gap:2px;margin-left:4px}
.spc-compose textarea{flex:1;min-width:0}.spc-msug{display:flex;flex-wrap:wrap;gap:4px}.spc-msug-o{border:1px solid var(--line);border-radius:999px;background:var(--surface);color:var(--text);padding:2px 8px;cursor:pointer}
.spc-ref{margin-top:4px}.spc-head{flex-wrap:wrap;gap:8px}
@media (max-width:480px){.spc-msgs{max-height:none}.spc-compose .hstack{flex-direction:column;align-items:stretch}}
`);

  const API = { membersOf, isMe, mentionNames, personLabel, personValue, share, copyInto, nudge, loadChat, fileBlob, pullInbox, sendNotice, flushMentions, mentionCounts, registerPush, unread, chatOf, linkAll, T, test: T.test };
  W.TrellisCollab = API;
  X.registerCollab(API);
  try { renderSide(); } catch (e) { /* no sidebar yet */ }
})();
