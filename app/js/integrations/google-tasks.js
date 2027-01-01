/* Google Tasks two-way sync, the engine (prefix gt, global GTasks; pure, runs in Node too).
 * Loads lazily: first file of the Lazy group "gtasks" (registered by js/sync/auto-sync.js; it needs the "calsync" group for
 * the shared Google account, js/calendar/google-calendar.js). The page side is js/integrations/google-tasks-ui.js.
 * Transport: Google Tasks REST API v1 (tasklists, tasks: title, notes, status needsAction / completed, due (date only),
 *   parent, position, completed, deleted, hidden, updated, etag) over HTTPS with the account's OAuth token. Pulls are
 *   incremental (updatedMin with showDeleted / showHidden / showCompleted), with a full listing once a day or when a list
 *   has no cursor yet.
 * Mapping: title ↔ title, notes ↔ notes, done ↔ completed, due date ↔ due (date only; a Trellis time of day is kept),
 *   parent ↔ the subtask relation (Google nests one level: deeper Trellis subtasks go under their top linked ancestor),
 *   position ↔ order. Every other Trellis field stays Trellis-only and is never written by a pull.
 * State: the link lives on the task (synced like t.gxCal): t.gxTasks = {id, list, sig, rsig, upd, etag, pos, parent, ord, at};
 *   the per-list cursor in settings gxTasks.lists[id].since / fullAt (this device).
 * Conflicts: both sides changed since the last sync → the newer change wins (Google's updated vs the task's updatedAt); the
 *   losing version goes into the task's activity history (apply.log). Import-only mode never writes to Google.
 * Tests: test/google-tasks.test.js (Node, against test/fixtures/fake-google.js), test/google-tasks.smoke.js (page). Setup:
 *   docs/google-tasks.md.
 */
"use strict";
const GTasks = (() => {
  const G = (() => { try { return Sources; } catch (e) { return require("./sources.js"); } })(); // the page's Sources, else Node
  const API = "https://tasks.googleapis.com/tasks/v1";
  const SCOPE = "https://www.googleapis.com/auth/tasks";
  const NOTES_MAX = 8192, TITLE_MAX = 1024, DAY = 864e5;
  const FATAL = ["needs_reauth", "forbidden", "no_network", "needs_server"];
  const msOf = v => { const n = typeof v === "number" ? v : Date.parse(v || ""); return Number.isFinite(n) ? n : 0; };
  const isDone = G.isDone; // done or archived
  const clip = (s, n) => String(s || "").slice(0, n);
  /** Google's due ("2026-12-05T00:00:00.000Z"; only the date counts) → a Trellis due: the same date keeps cur as it is, a
   *  new date keeps cur's time of day ("YYYY-MM-DDTHH:MM"), no due → null. */
  function dueIn(rdue, cur) {
    if (!rdue) return null;
    const d = String(rdue).slice(0, 10);
    if (cur && cur.slice(0, 10) === d) return cur;
    return cur && cur.length > 10 ? d + cur.slice(10) : d;
  }
  const dueOut = due => (due ? due.slice(0, 10) + "T00:00:00.000Z" : null);
  const rDay = r => (r && r.due ? String(r.due).slice(0, 10) : "");
  /** The comparable Trellis side of a linked task (prid: its parent's Google id in this list, or ""). */
  const lsig = (t, prid) => G.fnv(JSON.stringify([clip(t.title, TITLE_MAX), clip(t.notes, NOTES_MAX), isDone(t) ? 1 : 0, (t.due || "").slice(0, 10), prid || ""]));
  /** The comparable Google side of a task. */
  const rsig = r => G.fnv(JSON.stringify([r.title || "", r.notes || "", r.status === "completed" ? 1 : 0, rDay(r), r.parent || ""]));
  /** The Google Tasks body for a Trellis task (title, notes, status, due; completed is set by Google). */
  const bodyOf = t => ({ title: clip(t.title, TITLE_MAX), notes: clip(t.notes, NOTES_MAX), status: isDone(t) ? "completed" : "needsAction", due: dueOut(t.due) });
  /** A short readable version of either side, kept in the activity history when it loses a conflict. */
  const showL = t => `“${clip(t.title, 80)}”${t.due ? " · " + t.due.slice(0, 10) : ""}${isDone(t) ? " · done" : ""}${t.notes ? " · " + clip(t.notes, 120) : ""}`;
  const showR = r => `“${clip(r.title, 80)}”${r.due ? " · " + rDay(r) : ""}${r.status === "completed" ? " · done" : ""}${r.notes ? " · " + clip(r.notes, 120) : ""}`;

  /**
   * The Google Tasks API v1 adapter: {lists(), tasks(listId, updatedMin|null), insert(listId, body, {parent, previous}),
   * patch(listId, id, body), move(listId, id, {parent, previous}), remove(listId, id)}. opts: {fetch, auth ({with(fn(token))}),
   * base (another API root, such as a local fake)}. Listings follow nextPageToken (100 per page, at most 100 pages; more than that is an error, never a shorter list).
   */
  function restAdapter({ fetch: f, auth, base = API } = {}) {
    const root = String(base || API).replace(/(?<!\/)\/+$/, "");
    const J = tok => Object.assign({ "Content-Type": "application/json" }, G.bearer(tok));
    const L = id => `${root}/lists/${encodeURIComponent(id)}/tasks`;
    const qs = o => { const s = new URLSearchParams(); Object.entries(o || {}).forEach(([k, v]) => { if (v != null && v !== "") s.set(k, String(v)); }); const t = String(s); return t ? "?" + t : ""; };
    const pages = (url, params) => auth.with(async tok => {
      const out = []; let page = null, n = 0;
      do {
        const r = await G.http(f, url + qs(Object.assign({}, params, page ? { pageToken: page } : {})), { headers: G.bearer(tok) });
        out.push(...((r.json && r.json.items) || [])); page = r.json && r.json.nextPageToken; n++;
      } while (page && n < 100);
      if (page) throw { code: "incomplete", message: "A Google Tasks list holds more tasks than Trellis can read at once, so nothing was changed." }; // a cut-off full listing would make the rest look deleted
      return out;
    });
    const send = (method, url, body) => auth.with(async tok => (await G.http(f, url, { method, headers: J(tok), body: body === undefined ? undefined : JSON.stringify(body) })).json);
    return {
      lists: () => pages(`${root}/users/@me/lists`, { maxResults: 100 }),
      tasks: (list, since) => pages(L(list), { maxResults: 100, showCompleted: "true", showDeleted: "true", showHidden: "true", updatedMin: since || null }),
      insert: (list, body, o = {}) => send("POST", L(list) + qs({ parent: o.parent, previous: o.previous }), body),
      patch: (list, id, body) => send("PATCH", `${L(list)}/${encodeURIComponent(id)}`, body),
      move: (list, id, o = {}) => send("POST", `${L(list)}/${encodeURIComponent(id)}/move` + qs({ parent: o.parent, previous: o.previous })),
      remove: (list, id) => auth.with(async tok => { await G.http(f, `${L(list)}/${encodeURIComponent(id)}`, { method: "DELETE", headers: G.bearer(tok), okStatus: [404, 410] }); }),
    };
  }

  /* ---------------- one sync run of one list ----------------
   * C, the state of that run: {adapter, apply, now, two (two-way, else import only), r (the counts), fail(op, taskId, error),
   * listId, l (the list's settings), full (everything was listed, not only the changes), rById (the listed Google tasks by
   * id), links (listLinks), pending (ids of tasks changed here and not written: import only)}. */

  /** The links between Trellis tasks and one Google list (t.gxTasks): reading, writing and placing them. */
  function listLinks(apply, listId, now) {
    const inList = t => t && t.gxTasks && t.gxTasks.list === listId && t.gxTasks.id;
    const linkedNow = () => apply.tasks().filter(inList);
    const byRemote = new Map(linkedNow().map(t => [t.gxTasks.id, t.id])); // Google id → task id
    /** The ids of a task's ancestors, nearest first (a loop of parents ends it). */
    function* ancestors(id) { const seen = new Set([id]); let p = apply.parent(id); while (p && !seen.has(p)) { seen.add(p); yield p; p = apply.parent(p); } }
    /** How deep a task is nested (20 at most): parents sort first. */
    const depth = t => { const walk = ancestors(t.id); let d = 0; while (d < 20 && !walk.next().done) d++; return d; };
    /** The Google id of the task's parent in this list: its top linked ancestor (Google nests one level), or "". */
    const prid = t => { let out = ""; for (const p of ancestors(t.id)) { const x = apply.get(p); if (inList(x) && !x.deletedAt) out = x.gxTasks.id; } return out; };
    const mapOf = (t, x) => ({ id: x.id, list: listId, sig: lsig(t, prid(t)), rsig: rsig(x), upd: msOf(x.updated), etag: x.etag || "", pos: x.position || "", parent: x.parent || "", ord: t.order ?? null, at: now });
    const link = (id, x) => { const t = apply.get(id); if (t) apply.setMap(id, mapOf(t, x)); byRemote.set(x.id, id); };
    const unlink = (id, remoteId) => { apply.setMap(id, null); byRemote.delete(remoteId); };
    /** Insert options for task t under Google parent np: after its nearest linked sibling above it in Trellis order. */
    const placeOf = (t, np) => {
      const key = x => [x.order ?? 1e9, x.createdAt || 0];
      const before = linkedNow().filter(x => !x.deletedAt && x.id !== t.id && (x.gxTasks.parent || "") === np && (key(x)[0] < key(t)[0] || (key(x)[0] === key(t)[0] && key(x)[1] <= key(t)[1])));
      before.sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1]);
      return Object.assign(np ? { parent: np } : {}, before.length ? { previous: before[before.length - 1].gxTasks.id } : {});
    };
    return { linkedNow, byRemote, depth, prid, link, unlink, placeOf, parentsFirst: list => list.sort((a, b) => depth(a) - depth(b)) };
  }

  /** Create Trellis task t in Google, at its place, and link the two. */
  async function insertRemote({ adapter, listId, links, r }, t) {
    const y = await adapter.insert(listId, bodyOf(t), links.placeOf(t, links.prid(t)));
    links.link(t.id, y); r.created++;
  }
  /** The mapped fields of Google's version x that differ from task t, as the task's new values. */
  function pullPatch(t, x) {
    const patch = {}, title = x.title || "", notes = x.notes || "", due = dueIn(x.due, t.due || null);
    if (title !== clip(t.title, TITLE_MAX) && title.trim()) patch.title = x.title;
    if (notes !== clip(t.notes, NOTES_MAX)) patch.notes = notes;
    if (due !== (t.due || null)) patch.due = due;
    return patch;
  }
  /** Bring Google's version x into task t: mapped fields only, then done / reopened, then the parent. */
  function pullInto({ apply, links }, t, x) {
    const patch = pullPatch(t, x);
    if (Object.keys(patch).length) apply.patch(t.id, patch);
    const done = x.status === "completed";
    if (done && !isDone(apply.get(t.id))) apply.complete(t.id);
    else if (!done && apply.get(t.id).status === "done") apply.reopen(t.id);
    if ((x.parent || "") !== links.prid(apply.get(t.id))) apply.setParent(t.id, x.parent && links.byRemote.has(x.parent) ? links.byRemote.get(x.parent) : null);
  }
  /** Write task t over its Google version x (null: not in this listing), then move it when its parent changed. */
  async function pushTask({ adapter, listId, links, r }, t, x) {
    const m = t.gxTasks;
    let y = await adapter.patch(listId, m.id, bodyOf(t));
    const np = links.prid(t); const was = x ? (x.parent || "") : (m.parent || "");
    if (np !== was) { y = await adapter.move(listId, m.id, np ? { parent: np } : {}) || y; r.moved++; }
    links.link(t.id, y || x || { id: m.id }); r.updatedRemote++;
  }
  /** Store the position Google gives a task that only moved there (extra: more of the link to store with it). */
  function keepPosition({ apply }, t, x, extra) {
    if (x && x.position && x.position !== t.gxTasks.pos) apply.setMap(t.id, Object.assign({}, t.gxTasks, { pos: x.position }, extra));
  }
  /** A linked task in Trellis' Trash: delete it in Google too. Import-only: the link stays, so it is not imported again. */
  async function removeTrashed({ adapter, listId, links, r, two }, t, x) {
    const m = t.gxTasks;
    if (!two || (m.keep && m.keep === t.trashedWith)) return; // keep: trashed with its project, to stay in Google (trashProject)
    if (!(x && x.deleted)) {
      // Google deletes a task's subtasks with it: live linked subtasks move to the top level first
      for (const c of links.linkedNow()) if (!c.deletedAt && c.gxTasks.parent === m.id) { const y = await adapter.move(listId, c.gxTasks.id, {}); if (y && y.id) links.link(c.id, y); r.moved++; }
      await adapter.remove(listId, m.id); r.deletedRemote++;
    }
    links.unlink(t.id, m.id);
  }
  /** A linked task deleted in Google: put back when it was changed here after the delete, else moved to the Trash. */
  async function takeRemoteDelete(C, t, x, changedHere) {
    const { apply, links, r } = C;
    if (C.two && changedHere && (t.updatedAt || 0) > msOf(x.updated) && !x.gone) {
      r.conflicts++; apply.log(t.id, "Google Tasks", "deleted in Google Tasks", "kept (changed later in Trellis)");
      return insertRemote(C, t);
    }
    links.unlink(t.id, t.gxTasks.id); apply.trash(t.id); r.deletedLocal++;
  }
  /** Who wins when both sides changed: the newer change ("google" | "trellis"); import-only: always Google. */
  const winnerOf = (two, t, x) => (!two || msOf(x.updated) >= (t.updatedAt || 0) ? "google" : "trellis");
  /** A live linked task of which at least one side changed: pull, push, or keep the edit waiting (import only). */
  async function reconcile(C, t, x, changedHere, changedThere) {
    const { apply, links, r } = C, win = changedHere && changedThere ? winnerOf(C.two, t, x) : null;
    if (win) r.conflicts++;
    if (changedThere && (!changedHere || win === "google")) {
      if (win) apply.log(t.id, "Google Tasks", "Trellis version (lost the conflict): " + showL(t), "Google Tasks version kept");
      pullInto(C, t, x); links.link(t.id, x); r.updatedLocal++;
    } else if (C.two) {
      if (win) apply.log(t.id, "Google Tasks", "Google Tasks version (lost the conflict): " + showR(x), "Trellis version kept");
      await pushTask(C, t, x);
    } else { C.pending.add(t.id); keepPosition(C, t, x); }
  }
  /** One linked task against its Google task (x null: not among the changes; a full listing without it means deleted). */
  async function syncLinked(C, t) {
    const m = t.gxTasks, x = C.rById.get(m.id) || (C.full ? { id: m.id, deleted: true, gone: true } : null);
    const changedHere = lsig(t, C.links.prid(t)) !== m.sig;
    const changedThere = !!x && (!!x.deleted || rsig(x) !== m.rsig);
    if (t.deletedAt) return removeTrashed(C, t, x);
    if (x && x.deleted) return takeRemoteDelete(C, t, x, changedHere);
    if (changedHere || changedThere) return reconcile(C, t, x, changedHere, changedThere);
    keepPosition(C, t, x, x && { upd: msOf(x.updated) }); // moved in Google only
  }

  /** Step 1. Linked tasks, parents first: deletes both ways, pulls, pushes and conflicts. */
  async function syncLinkedTasks(C) {
    for (const { id } of C.links.parentsFirst(C.links.linkedNow())) {
      const t = C.apply.get(id);
      try { await syncLinked(C, t); } catch (e) { C.fail("task", t.id, e); }
    }
  }
  /** Step 2. New in Google → new Trellis tasks in the target (open ones; parents first). */
  function importFresh({ apply, links, l, r, fail }, items) {
    const fresh = items.filter(x => !x.deleted && !x.hidden && x.status !== "completed" && !links.byRemote.has(x.id) && ((x.title || "").trim() || (x.notes || "").trim()));
    fresh.sort((a, b) => (a.parent ? 1 : 0) - (b.parent ? 1 : 0) || String(a.position || "").localeCompare(String(b.position || "")));
    for (const x of fresh) {
      try {
        const f = { title: (x.title || "").trim() || "Untitled", notes: x.notes || "", due: dueIn(x.due, null), projectId: l.target || null, status: l.target ? "next" : "inbox" };
        const t = apply.create(f);
        if (x.parent && links.byRemote.has(x.parent)) apply.setParent(t.id, links.byRemote.get(x.parent));
        links.link(t.id, x); r.imported++;
      } catch (e) { fail("import", null, e); }
    }
  }
  /** Step 3. New in Trellis → new Google tasks (two-way): open tasks of the target project, or Inbox tasks for an Inbox list. */
  async function exportNew(C) {
    const { apply } = C, target = C.l.target || null;
    const inTarget = t => (target ? t.projectId === target : !t.projectId && t.status === "inbox");
    const mine = apply.tasks().filter(t => t && !t.deletedAt && !t.gxTasks && !isDone(t) && !t.cancelled && String(t.title || "").trim() && inTarget(t));
    for (const { id } of C.links.parentsFirst(mine)) {
      try { await insertRemote(C, apply.get(id)); } catch (e) { C.fail("create", id, e); }
    }
  }
  /** Move Google's siblings, one by one, from the order rem into the order loc. */
  async function moveRemote({ adapter, apply, listId, r }, parent, loc, rem) {
    const cur = rem.slice();
    for (let i = 0; i < loc.length; i++) {
      if (cur[i] === loc[i]) continue;
      const y = await adapter.move(listId, loc[i].gxTasks.id, Object.assign(parent ? { parent } : {}, i ? { previous: loc[i - 1].gxTasks.id } : {}));
      cur.splice(cur.indexOf(loc[i]), 1); cur.splice(i, 0, loc[i]); r.moved++;
      if (y && y.position) apply.setMap(loc[i].id, Object.assign({}, apply.get(loc[i].id).gxTasks, { pos: y.position, upd: msOf(y.updated) }));
    }
  }
  const orderMoved = t => (t.order ?? null) !== (t.gxTasks.ord ?? null); // since its link was stored
  /** The order of the siblings under one Google parent ("": top level). */
  async function orderSiblings(C, parent, sib) {
    const { apply } = C;
    const loc = sib.slice().sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9) || (a.createdAt || 0) - (b.createdAt || 0));
    const rem = sib.slice().sort((a, b) => String(a.gxTasks.pos).localeCompare(String(b.gxTasks.pos)));
    const same = loc.every((t, i) => t === rem[i]);
    if (!same && C.two && sib.some(orderMoved)) await moveRemote(C, parent, loc, rem);
    else if (!same) rem.forEach((t, i) => { if ((t.order ?? null) !== i) apply.setOrder(t.id, i); });
    sib.forEach(({ id }) => { const t = apply.get(id); if (t && t.gxTasks && orderMoved(t)) apply.setMap(t.id, Object.assign({}, t.gxTasks, { ord: t.order ?? null })); });
  }
  /** Step 4. Order of siblings: a reorder in Trellis moves Google's tasks (two-way); otherwise Google's positions set the order. */
  async function syncOrder(C) {
    const groups = new Map();
    C.links.linkedNow().filter(t => !t.deletedAt).forEach(t => { const k = t.gxTasks.parent || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); });
    for (const [parent, sib] of groups) {
      if (sib.length < 2) continue;
      try { await orderSiblings(C, parent, sib); } catch (e) { C.fail("move", null, e); }
    }
  }
  /** Step 5. Settle signatures that moved only because a parent link changed in this run (not edits waiting in import-only mode). */
  function settleSignatures({ apply, links, pending, rById }) {
    links.linkedNow().forEach(t => {
      if (t.deletedAt || pending.has(t.id)) return;
      const m = t.gxTasks, s = lsig(t, links.prid(t));
      if (s !== m.sig && rById.has(m.id) && rsig(rById.get(m.id)) === m.rsig) apply.setMap(t.id, Object.assign({}, m, { sig: s }));
    });
  }
  /** Sync one Google list with its Trellis target. env: the run's {adapter, apply, now, two, r, fail}. */
  async function runList(env, listId, l) {
    const { adapter, apply, now, two, r } = env, full = !l.since || now - (l.fullAt || 0) > DAY;
    const items = await adapter.tasks(listId, full ? null : l.since);
    let cursor = msOf(l.since);
    items.forEach(x => { cursor = Math.max(cursor, msOf(x.updated)); });
    const C = Object.assign({ listId, l, full, rById: new Map(items.map(x => [x.id, x])), links: listLinks(apply, listId, now), pending: new Set() }, env);
    await syncLinkedTasks(C);
    if (!l.noNew) importFresh(C, items);
    if (two && !l.noNew) await exportNew(C);
    await syncOrder(C);
    settleSignatures(C);
    r.cursors[listId] = { since: cursor ? new Date(cursor).toISOString() : null, fullAt: full ? now : (l.fullAt || 0) };
  }

  /**
   * Run one sync of every list switched on in cfg ({direction: "two" | "import", lists: {listId: {on, target (project id;
   * "" = Inbox), since, fullAt, noNew (its project is gone: linked tasks only)}}}) against adapter. apply performs the Trellis side: {tasks() → array, get(id), parent(id) →
   * parent id | null, create(fields) → task, patch(id, fields), complete(id), reopen(id), trash(id), setMap(id, map|null),
   * setParent(id, parentId|null), setOrder(id, n), log(id, field, from, to)}. Returns counts, errors and the new cursors
   * {listId: {since, fullAt}}. A sign-in, scope or network failure stops the run (thrown); other failures are counted.
   */
  async function run({ adapter, cfg = {}, apply, now = Date.now() }) {
    const two = cfg.direction !== "import";
    const r = { imported: 0, created: 0, updatedRemote: 0, updatedLocal: 0, deletedRemote: 0, deletedLocal: 0, moved: 0, conflicts: 0, errors: [], cursors: {} };
    const fail = (op, id, e) => { r.errors.push({ op, taskId: id || null, code: (e && e.code) || "error", message: String((e && e.message) || e).slice(0, 200) }); if (e && FATAL.includes(e.code)) throw e; };
    for (const [listId, l] of Object.entries(cfg.lists || {})) if (l && l.on) await runList({ adapter, apply, now, two, r, fail }, listId, l);
    return r;
  }
  return { API, SCOPE, restAdapter, run, dueIn, dueOut, lsig, rsig, bodyOf };
})();
try { module.exports = GTasks; } catch (e) { /* browser */ }
