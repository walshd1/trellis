/* Per-page sharing, guests and project roles, the device side (round 10, package "collab"; prefix shr, strings r10c.*;
 * FULL-APPFLOWY 128/129, FULL-AFFINE 172, FULL-PLANE gaps 2 and 9). The server decides everything (server/src/space-share.js:
 * shares, guests, project roles and their enforcement); this file only shows and asks.
 *
 *  - "Shared with me" (route "shared", registered by js/spaces/spaces.js install): the pages shared with this member or guest
 *    in every active space on this device (GET /v1/spaces/:id/shared). Opening one shows it read-only (lib/doc-render.js, the
 *    published-page renderer: every string escaped, no scripts or remote images), its comments with a composer at the comment
 *    level, and an editor (title and Markdown body) at the edit level, saved with PUT …/shared/:pid {base} (409 when it
 *    changed: the newer copy is shown and nothing is lost silently: the typed text stays in the box).
 *  - People with access (the page Share dialog of a plain space, js/notes/docs-publish-ui.js [data-dxp-people]): admins and
 *    the owner see who the page is shared with and at which level, change or remove it, add a member or guest, and make a
 *    guest invite link that shares this page with whoever joins (POST …/invites {role: "guest", share}). Others see a note.
 *  - Project roles (the members screen's "Project roles…", ACT shr-proj): per project, each editor / commenter / viewer
 *    member's role on that project's items (POST …/project-roles), "No access" (the project is hidden from that member),
 *    "Space role" to clear; and "Restricted" (POST …/project-roles {project, restricted}): the project is hidden from every
 *    member below admin who has no role on it. The server leaves hidden projects out of everything it serves the member
 *    (server/src/space-share.js viewOf); its devices drop their copies (js/spaces/spaces.js hideRecords).
 * Member text (names, titles, comments) is escaped; ids are checked against the server's own lists before they are sent.
 * API: TrellisShareUI = {fill(), refresh(), open(wsId, pid), projects(wsId), test}. Lazy (loaded on first use). */
"use strict";
const TrellisShareUI = (() => {
  const X = TrellisSpaces;
  const L = (k, fb, v) => LX("r10c." + k, fb, v);
  const LEVELS = ["view", "comment", "edit"];
  const levelName = l => L("lv_" + l, l === "view" ? "Can view" : l === "comment" ? "Can comment" : "Can edit");
  const MID = /^m[0-9a-f]{16}$/, RID = /^[A-Za-z0-9_.:-]{1,80}$/;
  const W = { test: {}, items: null, at: 0, busy: false, page: null, err: "", invite: null };
  const spaces = () => X.list().filter(s => s.status === "active" && !s.e2e);
  const render = () => { if (S.route === "shared") renderBody(); };
  const R = () => globalThis.TrellisDocRender;

  /* ---------- "Shared with me" ---------- */
  /** Read every active space's shared pages (at most every 3 s unless forced). */
  async function refresh(force) {
    if (W.busy || (!force && W.items && Date.now() - W.at < 3000)) return W.items;
    W.busy = true;
    try {
      const out = [];
      for (const s of spaces()) {
        try { const j = await X.api(s.wsId, "GET", X.spacePath(s.wsId, "/shared")); out.push({ wsId: s.wsId, space: s.name || s.spaceId, guest: s.role === "guest", pages: (Array.isArray(j.pages) ? j.pages : []).filter(p => p && RID.test(String(p.id))) }); }
        catch (e) { out.push({ wsId: s.wsId, space: s.name || s.spaceId, err: String((e && e.message) || e) }); }
      }
      W.items = out; W.at = Date.now();
    } finally { W.busy = false; }
    render(); return W.items;
  }
  /** The "Shared with me" page: one row per shared page (title, space, guest or not, access level), refreshed when stale. */
  function listHTML() {
    if (!W.items) { refresh(); return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`; }
    if (Date.now() - W.at > 15000) refresh();
    const rows = [];
    for (const g of W.items) for (const p of g.pages || []) rows.push(`<button type="button" class="choice shr-row" data-act="shr-open" data-ws="${esc(g.wsId)}" data-v="${esc(p.id)}"><b>${esc(p.title || L("untitled", "Untitled"))}</b><span class="muted">${esc(g.space)}${g.guest ? " · " + esc(L("guest", "Guest")) : ""} · ${esc(levelName(p.level))}</span></button>`);
    const errs = W.items.filter(g => g.err).map(g => `<p class="muted">${esc(L("spaceErr", "{space} can't be reached now.", { space: g.space }))}</p>`).join("");
    return `<div class="stack shr-list" data-shr-list>${rows.join("") || `<p class="muted">${esc(L("none", "Nothing is shared with you yet."))}</p>`}${errs}<div class="row-btns"><button type="button" class="btn sm" data-act="shr-reload">${esc(L("reload", "Refresh"))}</button></div></div>`;
  }

  /* ---------- one shared page ---------- */
  /** Open a shared page (modal): read-only body, comments, the editor at the edit level. */
  async function open(wsId, pid) {
    if (!X.get(wsId) || !RID.test(String(pid))) return;
    await lzSrc("lib/doc-render.js");
    const j = await X.api(wsId, "GET", X.spacePath(wsId, "/shared/" + encodeURIComponent(pid)));
    W.page = { wsId, pid, data: j, editing: false, draft: null }; W.err = ""; draw();
  }
  /** The open shared page: title, level, the body (read-only, or the editor), comments and the composer. */
  function pageHTML() {
    const P = W.page; const d = P.data; const p = d.page || {}; const lv = d.level; const names = d.names || {};
    let h = `<div class="shr-page" data-shr-page="${esc(P.pid)}"><h2>${esc(p.title || L("untitled", "Untitled"))}</h2><p class="muted">${esc(d.space || "")} · ${esc(levelName(lv))}</p>`;
    if (P.editing) {
      const dr = P.draft || { title: p.title || "", body: p.body || "" };
      h += `<form class="stack" data-form="shr-save"><label class="lbl">${esc(L("title", "Title"))}<input class="ctl" name="title" maxlength="500" value="${esc(dr.title)}"></label><label class="lbl">${esc(L("body", "Text (Markdown)"))}<textarea class="ctl mono shr-body" name="body" rows="14">${esc(dr.body)}</textarea></label><div class="row-btns"><button type="button" class="btn" data-act="shr-cancel">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(L("save", "Save"))}</button></div></form>`;
    } else {
      h += `<div class="shr-doc">${R() ? R().render(String(p.body || "")) : `<pre>${esc(p.body || "")}</pre>`}</div>`;
      if (lv === "edit") h += `<div class="row-btns"><button type="button" class="btn sm" data-act="shr-edit">${esc(L("edit", "Edit"))}</button></div>`;
    }
    const cm = Array.isArray(p.comments) ? p.comments.filter(c => c && typeof c.text === "string") : [];
    h += `<h3>${esc(L("comments", "Comments"))} (${cm.length})</h3><ul class="shr-cmts">${cm.map(c => `<li><b>${esc(names[c.by] || L("someone", "Someone"))}</b> <span class="muted">${esc(new Date(Number(c.at) || 0).toLocaleString())}</span><div>${esc(c.text)}</div></li>`).join("")}</ul>`;
    if (lv === "comment" || lv === "edit") h += `<form class="hstack" data-form="shr-cmt"><input class="ctl shr-cin" name="text" maxlength="10000" placeholder="${esc(L("cmtPh", "Add a comment"))}" aria-label="${esc(L("cmtPh", "Add a comment"))}" required><button class="btn sm">${esc(L("send", "Comment"))}</button></form>`;
    if (W.err) h += `<p class="afa-err" role="alert">${esc(W.err)}</p>`;
    return h + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("close", "Close"))}</button></div></div>`;
  }
  /** Redraw the shared-page dialog in place (or open it). */
  function draw() { const box = document.querySelector("#modalWrap .shr-page"); if (box) box.outerHTML = pageHTML(); else openModal(pageHTML()); }
  ACT["shr-open"] = el => { open(el.dataset.ws, el.dataset.v).catch(e => toast(String((e && e.message) || e))); };
  ACT["shr-reload"] = () => { refresh(true); };
  ACT["shr-edit"] = () => { if (W.page) { W.page.editing = true; draw(); } };
  ACT["shr-cancel"] = () => { if (W.page) { W.page.editing = false; W.page.draft = null; W.err = ""; draw(); } };
  /** Save the editor: PUT with the base it was read at; a 409 shows the newer copy and keeps the typed text. */
  ACT["form:shr-save"] = async f => {
    const P = W.page; if (!P) return; const title = f.title.value, body = f.body.value; P.draft = { title, body };
    try {
      await X.api(P.wsId, "PUT", X.spacePath(P.wsId, "/shared/" + encodeURIComponent(P.pid)), { title, body, base: P.data.page.updatedAt });
      P.data = await X.api(P.wsId, "GET", X.spacePath(P.wsId, "/shared/" + encodeURIComponent(P.pid))); P.editing = false; P.draft = null; W.err = ""; toast(L("saved", "Saved."));
    } catch (e) {
      if (e.status === 409 && e.body && e.body.page) { P.data.page = Object.assign({}, P.data.page, e.body.page); W.err = L("changed", "Someone changed this page since you opened it. Its newer text is the base now; your text is still in the box: save again to keep it."); }
      else W.err = String((e && e.message) || e);
    }
    draw();
  };
  /** Post a comment on the open shared page, then read the page again. */
  ACT["form:shr-cmt"] = async f => {
    const P = W.page; if (!P) return; const text = f.text.value.trim(); if (!text) return;
    try { await X.api(P.wsId, "POST", X.spacePath(P.wsId, "/comments"), { coll: "pages", id: P.pid, op: "add", comment: { text } }); P.data = await X.api(P.wsId, "GET", X.spacePath(P.wsId, "/shared/" + encodeURIComponent(P.pid))); W.err = ""; }
    catch (e) { W.err = String((e && e.message) || e); }
    draw();
  };

  /* ---------- People with access (the page Share dialog) ---------- */
  const SH = { wsId: null, pid: null, shares: null, err: "" };
  /** Fill the dialog's [data-dxp-people] box (called by js/notes/docs-publish-ui.js after each draw: the page's shares and the
      members are read again; reuse: after this box's own change, the answer it already holds). */
  async function fill(reuse) {
    const box = document.querySelector("#modalWrap [data-dxp-people]"); if (!box) return;
    const wsId = box.dataset.ws, pid = box.dataset.dxpPeople; const s = X.get(wsId);
    if (!s || s.e2e || !RID.test(String(pid))) return;
    const admin = X.rank(s.role) >= X.RANK.admin;
    if (!admin) { box.innerHTML = `<h3>${esc(L("people", "People with access"))}</h3><p class="sub">${esc(L("askAdmin", "Everyone in {space} can open this page. Admins can share it with guests or give someone more access to it.", { space: s.name || "" }))}</p>`; return; }
    if (reuse !== true || SH.wsId !== wsId || SH.pid !== pid || !SH.shares) { SH.wsId = wsId; SH.pid = pid; SH.err = ""; try { SH.shares = (await X.api(wsId, "GET", X.spacePath(wsId, "/shares"))).shares || {}; await X.refresh(wsId).catch(() => {}); } catch (e) { SH.shares = {}; SH.err = String((e && e.message) || e); } }
    const now = document.querySelector("#modalWrap [data-dxp-people]"); // the dialog may have been drawn again meanwhile
    if (now && now.dataset.dxpPeople === pid) now.innerHTML = peopleHTML(X.get(wsId), pid);
  }
  /** People with access (admins): the page's shares with level selects, add a member or guest, invite a guest by link. */
  function peopleHTML(s, pid) {
    const mine = Object.prototype.hasOwnProperty.call(SH.shares, pid) ? SH.shares[pid] : {};
    const members = (s.members || []).filter(m => MID.test(m.id) && X.rank(m.role) < X.RANK.admin);
    const nm = id => { const m = members.find(x => x.id === id); return m ? m.name : id; };
    const sel = (mid, cur) => `<select class="ctl sm" data-act-change="shr-level" data-v="${esc(mid)}" aria-label="${esc(L("level", "Access"))}">${LEVELS.map(l => `<option value="${l}" ${l === cur ? "selected" : ""}>${esc(levelName(l))}</option>`).join("")}<option value="">${esc(L("noAccess", "Remove"))}</option></select>`;
    const rows = Object.keys(mine).filter(id => MID.test(id)).map(id => { const m = members.find(x => x.id === id); return `<li data-shr-mid="${esc(id)}">${esc(nm(id))} <span class="muted">${esc(m && m.role === "guest" ? L("guest", "Guest") : SP2("r." + ((m && m.role) || "viewer")))}</span> ${sel(id, mine[id])}</li>`; }).join("");
    const addable = members.filter(m => !Object.prototype.hasOwnProperty.call(mine, m.id));
    let h = `<h3>${esc(L("people", "People with access"))}</h3><p class="sub">${esc(L("peopleHelp", "Admins and editors of the space can open every page. Share this page with a guest (who sees nothing else of the space) or give a member more access to it."))}</p><ul class="shr-people">${rows || `<li class="muted">${esc(L("noShares", "Not shared with anyone in particular."))}</li>`}</ul>`;
    if (addable.length) h += `<form class="hstack" data-form="shr-add"><select class="ctl sm" name="member" aria-label="${esc(L("person", "Person"))}">${addable.map(m => `<option value="${esc(m.id)}">${esc(m.name)}${m.role === "guest" ? " (" + esc(L("guest", "Guest")) + ")" : ""}</option>`).join("")}</select><select class="ctl sm" name="level" aria-label="${esc(L("level", "Access"))}">${LEVELS.map(l => `<option value="${l}">${esc(levelName(l))}</option>`).join("")}</select><button class="btn sm">${esc(L("add", "Share"))}</button></form>`;
    h += `<form class="hstack" data-form="shr-guest"><select class="ctl sm" name="level" aria-label="${esc(L("level", "Access"))}">${LEVELS.map(l => `<option value="${l}" ${l === "comment" ? "selected" : ""}>${esc(levelName(l))}</option>`).join("")}</select><button class="btn sm">${esc(L("inviteGuest", "Invite a guest to this page"))}</button></form>`;
    if (W.invite && W.invite.pid === pid) h += `<div class="hstack"><input class="ctl mono" id="shr-link" readonly value="${esc(W.invite.link)}" aria-label="${esc(L("guestLink", "Guest invite link"))}"><button type="button" class="btn sm" data-act="shr-copy">${esc(L("copy", "Copy link"))}</button></div><p class="sub">${esc(L("guestLinkHelp", "Whoever joins with this link (once, within 2 days) becomes a guest of the space and sees only this page."))}</p>`;
    if (SH.err) h += `<p class="afa-err" role="alert">${esc(SH.err)}</p>`;
    return h;
  }
  const SP2 = k => (X.SP ? X.SP(k, k.split(".").pop()) : k);
  /** Set (or with no level remove) one member's share of the dialog's page, then refill the box. */
  async function setShare(member, level) {
    if (!MID.test(member)) return;
    try { const r = await X.api(SH.wsId, "POST", X.spacePath(SH.wsId, "/shares"), { page: SH.pid, member, level: level || null }); SH.shares[SH.pid] = r.shares || {}; if (!Object.keys(SH.shares[SH.pid]).length) delete SH.shares[SH.pid]; SH.err = ""; }
    catch (e) { SH.err = String((e && e.message) || e); }
    fill(true);
  }
  ACT["shr-level"] = el => { setShare(el.dataset.v, el.value); };
  ACT["form:shr-add"] = f => { setShare(f.member.value, f.level.value); };
  /** Make a one-use guest invite link that shares the dialog's page at the chosen level. */
  ACT["form:shr-guest"] = async f => {
    const s = X.get(SH.wsId); if (!s) return;
    try {
      const r = await X.api(SH.wsId, "POST", X.spacePath(SH.wsId, "/invites"), { role: "guest", mode: "link", maxUses: 1, share: { page: SH.pid, level: LEVELS.includes(f.level.value) ? f.level.value : "view" } });
      W.invite = { pid: SH.pid, link: X.linkOf(s.host, s.spaceId, r.secret) }; SH.err = "";
    } catch (e) { SH.err = String((e && e.message) || e); }
    fill(true);
  };
  /** Copy the guest invite link. */
  ACT["shr-copy"] = () => { const i = document.getElementById("shr-link"); if (i && navigator.clipboard) navigator.clipboard.writeText(i.value).then(() => toast(L("copied", "Link copied")), () => {}); };

  /* ---------- project roles (members screen) ---------- */
  const PR = { wsId: null, pid: null, roles: {}, restricted: {}, err: "" };
  /** Open the project-roles dialog of space wsId (admins and the owner). */
  async function projects(wsId) {
    const s = X.get(wsId); if (!s || s.e2e) return;
    PR.wsId = wsId; PR.err = "";
    try { const r = await X.api(wsId, "GET", X.spacePath(wsId, "/project-roles")); PR.roles = r.projectRoles || {}; PR.restricted = r.restricted || {}; } catch (e) { PR.roles = {}; PR.restricted = {}; PR.err = String((e && e.message) || e); }
    const ps = projList(wsId); if (!PR.pid || !ps.some(p => p.id === PR.pid)) PR.pid = ps.length ? ps[0].id : null;
    drawProj();
  }
  /** The live projects of workspace wsId, sorted by name. */
  const projList = wsId => Object.values(Store.all("projects")).filter(p => p && !p.deletedAt && p.workspaceId === wsId).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  /** The project-roles dialog: a project picker and, per member below admin, its role on that project. */
  function projHTML() {
    const s = X.get(PR.wsId); const ps = projList(PR.wsId);
    const members = (s.members || []).filter(m => MID.test(m.id) && m.role !== "guest" && X.rank(m.role) < X.RANK.admin);
    const cur = PR.pid && PR.roles[PR.pid] ? PR.roles[PR.pid] : {};
    let h = `<div class="shr-proj"><h2>${esc(L("projRolesT", "Project roles in {space}", { space: s.name || "" }))}</h2><p class="sub">${esc(L("projHelp", "A member's role on one project's tasks and pages, instead of their role in the space: give a viewer edit rights on one project, or keep an editor to view-only there. The server enforces it."))}</p>`;
    if (!ps.length) h += `<p class="muted">${esc(L("noProj", "This space has no projects yet."))}</p>`;
    else {
      h += `<label class="lbl">${esc(L("project", "Project"))}<select class="ctl" data-act-change="shr-pj" aria-label="${esc(L("project", "Project"))}">${ps.map(p => `<option value="${esc(p.id)}" ${p.id === PR.pid ? "selected" : ""}>${esc(p.name || "")}</option>`).join("")}</select></label>`;
      const rs = !!(PR.pid && PR.restricted[PR.pid]);
      h += `<label class="chk"><input type="checkbox" data-act-change="shr-prestrict" ${rs ? "checked" : ""}> ${esc(L("restricted", "Restricted: only admins and the members given a role below see this project"))}</label>`;
      const base = m => (rs ? L("noAccessDef", "No access (restricted)") : L("spaceRole", "Space role ({role})", { role: SP2("r." + m.role) }));
      h += `<table class="spu-table"><tbody>${members.map(m => `<tr data-shr-mid="${esc(m.id)}"><td>${esc(m.name)}</td><td><select class="ctl sm" data-act-change="shr-prole" data-v="${esc(m.id)}" aria-label="${esc(L("roleOn", "Role on this project"))}"><option value="">${esc(base(m))}</option>${["viewer", "commenter", "editor"].map(r => `<option value="${r}" ${cur[m.id] === r ? "selected" : ""}>${esc(SP2("r." + r))}</option>`).join("")}${rs ? "" : `<option value="none" ${cur[m.id] === "none" ? "selected" : ""}>${esc(L("prNone", "No access (hidden)"))}</option>`}</select></td></tr>`).join("") || `<tr><td class="muted">${esc(L("noMembers", "No members below admin."))}</td></tr>`}</tbody></table>`;
      h += `<p class="sub">${esc(L("hiddenHelp", "A hidden project, its tasks, subtasks and pages are left out of everything the server sends that member; their devices drop their copies. Not available in end-to-end encrypted spaces."))}</p>`;
    }
    if (PR.err) h += `<p class="afa-err" role="alert">${esc(PR.err)}</p>`;
    return h + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("close", "Close"))}</button></div></div>`;
  }
  /** Redraw the project-roles dialog in place (or open it). */
  function drawProj() { const box = document.querySelector("#modalWrap .shr-proj"); if (box) box.outerHTML = projHTML(); else openModal(projHTML()); }
  ACT["shr-proj"] = (el, e, c) => { projects((c && c.v) || (el && el.dataset.v)); };
  ACT["shr-pj"] = el => { PR.pid = el.value; drawProj(); };
  /** Save one member's role on the picked project ("" = back to the space role). */
  ACT["shr-prole"] = async el => {
    const member = el.dataset.v; if (!MID.test(member) || !PR.pid) return;
    try { const r = await X.api(PR.wsId, "POST", X.spacePath(PR.wsId, "/project-roles"), { project: PR.pid, member, role: el.value || null }); PR.roles[PR.pid] = r.roles || {}; PR.err = ""; toast(L("roleSaved", "Project role saved.")); }
    catch (e2) { PR.err = String((e2 && e2.message) || e2); }
    drawProj();
  };

  /** Restrict the picked project (hidden from members below admin without a role on it), or open it again. */
  ACT["shr-prestrict"] = async el => {
    if (!PR.pid) return;
    try { const r = await X.api(PR.wsId, "POST", X.spacePath(PR.wsId, "/project-roles"), { project: PR.pid, restricted: !!el.checked }); if (r.restricted) PR.restricted[PR.pid] = true; else delete PR.restricted[PR.pid]; PR.roles[PR.pid] = r.roles || {}; PR.err = ""; toast(L("roleSaved", "Project role saved.")); }
    catch (e2) { PR.err = String((e2 && e2.message) || e2); }
    drawProj();
  };

  BODY["shr-list"] = () => listHTML();
  addStyle(`.shr-list .shr-row{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:start}.shr-doc{max-height:50vh;overflow:auto;border:1px solid var(--line,#ddd);border-radius:8px;padding:8px 12px;margin:8px 0}.shr-cmts{list-style:none;padding:0;margin:4px 0 8px}.shr-cmts li{padding:4px 0;border-bottom:1px solid var(--line,#eee)}.shr-people{list-style:none;padding:0;margin:4px 0}.shr-people li{padding:3px 0}.shr-body{min-height:240px}`);
  return Object.assign(W, { fill, refresh, open, projects, PR });
})();
globalThis.TrellisShareUI = TrellisShareUI;
