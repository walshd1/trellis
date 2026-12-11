/* WS4 G12 (Anytype 1; docs/GAP-REAUDIT-2026-12.md G12): the members of a shared space as Human objects in that space.
 * Lazy: js/spaces/collab.js loads it (with the collaboration layer, once this device is in a space).
 *
 * Each active member (not pending, not a guest) has one page of the built-in Human type (lib/objmodel.js "human") in the
 * space: id "hu-<memberId>", memberId, title = the member's name, workspaceId = the space. It syncs like any page of the
 * space. To keep one writer per object (the server keeps createdBy, server/src/space-content.js), only one device makes or
 * renames it: the member's own device when it may edit, else the owner's device, with createdBy = the writer's member id.
 * Nobody else writes it; a former member's page stays (history) and is no longer renamed. A guest's device never makes one.
 * Readers trust a person page only when its createdBy is the member itself or a current owner or admin (genuine(): the owner
 * writes for members below editor, and keeps admin after a transfer); another editor's "hu-<memberId>" page (made first, to
 * pose as someone) is not shown as that person, not linked from the chat, and not renamed or taken over by the real writer.
 *
 * A person page lists what links to the member (AFP.headExtras): "Assigned" (tasks of the space whose assigneeId, or a Person
 * property value, is the member) and "Mentioned in" (tasks and pages of the space whose text holds "@<name>"). An @mention in
 * the space's chat (.spc-mention) opens the person page. API: TrellisPeople = {pid(memberId), ensure(wsId), ensureAll(),
 * pageOf(wsId, name), headHTML(rec, coll), writer(space, member), genuine(wsId, page), test}.
 * Tests: test/ws4-spaces.smoke.js WS4-04 (two members: each sees the other's person page, Assigned and Mentioned in; a
 * person page another editor made first is not shown as that person). */
"use strict";
const TrellisPeople = (() => {
  const W = window; const X = TrellisSpaces;
  const MID = /^m[0-9a-f]{16}$/;
  const L = (k, fb, v) => LX("ppl." + k, fb, v);
  const T = { test: {} };
  const pid = mid => "hu-" + mid;
  /** The id of the built-in Human type (lib/objmodel.js "human"), or null before the object model is up. */
  const humanType = () => { try { const t = (OM.types() || []).find(x => x && x.builtin && (x.id === "human" || x.builtin === "human" || x.key === "human")); return t ? t.id : null; } catch (e) { return null; } };
  /** Whether this device writes member m's person page in space s (the member's own device when it may edit, else the owner's). */
  function writer(s, m) {
    if (!s || s.status !== "active" || !X.canEdit(s.wsId)) return false;
    if (m.id === s.memberId) return true;
    return s.role === "owner" && X.rank(m.role) < X.RANK.editor;
  }
  /** Whether person page p of space wsId was made by the member itself or a current owner or admin (not posed by another). */
  function genuine(wsId, p) {
    if (!p || !MID.test(String(p.memberId || "")) || p.id !== pid(p.memberId)) return false;
    if (p.createdBy === p.memberId) return true;
    const by = X.membersOf(wsId).find(m => m && m.id === p.createdBy);
    return !!by && (by.role === "owner" || by.role === "admin");
  }
  /** Make or rename the person pages this device writes in space wsId. → how many it wrote. */
  function ensure(wsId) {
    const s = Object.assign({ wsId }, X.get(wsId)); if (!s || s.status !== "active" || s.role === "guest") return 0;
    const typeId = humanType(); if (!typeId || typeof Store !== "object") return 0;
    let n = 0;
    for (const m of X.membersOf(wsId)) {
      if (!m || !MID.test(m.id) || m.role === "guest" || !m.name || !writer(s, m)) continue;
      const id = pid(m.id); const cur = Store.get("pages", id); const name = String(m.name).slice(0, 300);
      if (cur && cur.workspaceId !== wsId) continue; // an id of another space: never touched
      if (cur && !genuine(wsId, cur)) continue; // posed by another member: left alone (and not shown as this person)
      if (cur && (cur.deletedAt || cur.title === name)) continue;
      const now = Date.now();
      const rec = cur ? Object.assign({}, cur, { title: name, updatedAt: now })
        : { id, title: name, body: "", parentId: null, order: 0, icon: "", cover: null, locked: false, favorite: false, createdAt: now, updatedAt: now, deletedAt: null, typeId, memberId: m.id, workspaceId: wsId, createdBy: s.memberId };
      Store.put("pages", rec); n++;
    }
    return n;
  }
  const ensureAll = () => X.list().filter(s => s.status === "active").reduce((a, s) => a + ensure(s.wsId), 0);
  /** The person page of the member called name in space wsId (exactly one), or null. */
  function pageOf(wsId, name) {
    const n = String(name || "").trim().toLowerCase(); const hit = X.membersOf(wsId).filter(m => String(m.name || "").toLowerCase() === n);
    if (hit.length !== 1) return null; const p = Store.get("pages", pid(hit[0].id)); return p && !p.deletedAt && p.workspaceId === wsId && genuine(wsId, p) ? p : null;
  }
  /** The person page's lists: tasks assigned to the member, and the tasks and pages of the space that mention them. */
  function headHTML(rec, coll) {
    if (coll !== "pages" || !rec || rec.deletedAt || !MID.test(String(rec.memberId || "")) || rec.id !== pid(rec.memberId) || !X.isSpaceWs(rec.workspaceId) || !genuine(rec.workspaceId, rec)) return "";
    const ws = rec.workspaceId, mid = rec.memberId, name = String(rec.title || "");
    const tasks = Object.values(S.tasks || {}).filter(t => t && !t.deletedAt && t.workspaceId === ws);
    const assigned = tasks.filter(t => t.assigneeId === mid || (t.cf && Object.values(t.cf).some(v => v === mid || (Array.isArray(v) && v.includes(mid))))).slice(0, 50);
    const re = name ? new RegExp("(^|[^\\p{L}\\p{N}_])@" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\p{N}_])", "iu") : null;
    const pages = Object.values(Store.all("pages") || {}).filter(p => p && !p.deletedAt && p.workspaceId === ws && p.id !== rec.id && !p.otype);
    const mentioned = re ? tasks.filter(t => re.test(String(t.title || "") + "\n" + String(t.notes || ""))).map(t => ({ r: "taskpage-" + t.id, t: t.title }))
      .concat(pages.filter(p => re.test(String(p.title || "") + "\n" + String(p.body || ""))).map(p => ({ r: "page-" + p.id, t: p.title }))).slice(0, 50) : [];
    const list = (h, rows) => `<div class="ppl-sec"><div class="om-sec-t">${esc(h)}</div>${rows.length ? `<ul class="ppl-list">${rows.map(x => `<li><button type="button" class="linkish" data-act="ppl-go" data-v="${esc(x.r)}">${esc(x.t || LX("afd.untitled", "Untitled"))}</button></li>`).join("")}</ul>` : `<p class="muted">${esc(L("none", "Nothing yet."))}</p>`}</div>`;
    return `<div class="ppl" data-ppl="${esc(mid)}">${list(L("assigned", "Assigned"), assigned.map(t => ({ r: "taskpage-" + t.id, t: t.title })))}${list(L("mentioned", "Mentioned in"), mentioned)}</div>`;
  }
  if (W.AFP && Array.isArray(AFP.headExtras)) AFP.headExtras.push(headHTML);
  // an @name in the space's chat opens that member's person page
  ACT["ppl-go"] = el => { const r = String(el.dataset.v || ""); if (/^(taskpage|page)-[A-Za-z0-9_.:-]{1,80}$/.test(r)) go(r); };
  document.addEventListener("click", e => {
    const el = e.target && e.target.closest ? e.target.closest(".spc-mention") : null; const box = el && el.closest("[data-spc-chat]"); if (!box) return;
    const p = pageOf(box.dataset.spcChat, String(el.textContent || "").replace(/^@/, "")); if (!p) return;
    e.preventDefault(); go("page-" + p.id);
  });
  addStyle(`.ppl{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:8px 0}.ppl-list{list-style:none;margin:4px 0 0;padding:0;font-size:13px}.ppl-list li{padding:2px 0}.ppl-list .linkish{background:none;border:0;padding:0;color:var(--accent);cursor:pointer;text-align:left;font:inherit}.spc-mention{cursor:pointer}`);
  return { pid, ensure, ensureAll, pageOf, headHTML, writer, genuine, test: T.test };
})();
