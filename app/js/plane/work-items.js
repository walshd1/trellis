/* Plane-style work items (docs/benchmarks/FULL-PLANE.md group 6; prefix plw, strings plx.*). Plane is AGPL-3.0: behaviour
 * from its documentation only, no code copied.
 *   1. Several assignees: task.assignees = [names] (a merge-safe set: lib/crdt-fields.js merges it per name). task.assignee
 *      stays the first name, so older clients still read and write one person; an edit an older client made to assignee is
 *      folded back in (assigneesOf). A task without the set gets it on its next local save (migration, Store interceptor).
 *   2. Reactions on the item itself (task.reactions {emoji: ["you"]}); comments are edited in place and rendered as Markdown
 *      (js/tasks/drawer.js, js/tasks/comments.js).
 *   3. Subscribe (task.subscribed; set when you create an item or are assigned to it) and a notifications inbox (route
 *      "inbox-notifications"): every change to a subscribed item, from this device or arriving by sync, with unread,
 *      snooze and archive. The inbox is kept per device (localStorage), since each device sees the changes arrive.
 *   4. Drafts (settings.drafts, synced): Save as draft beside quick add; the Drafts page edits, publishes or deletes them.
 *   5. Ctrl/Cmd+/ opens the shortcut sheet (any preset but Emacs, where C-/ is undo); the Plane keyboard preset
 *      (js/settings/key-presets.js) adds S / P / A / L / D / M / Y property keys on the highlighted item.
 * Tests: test/plane-b.smoke.js (PLB-6x), test/crdt-fields.test.js (assignees set). */
"use strict";
const PLW = (() => {
  const H = {};
  // dup-ok: Node-required (test/crdt-fields.test.js), the pure part runs without core.js
  const lc = s => String(s == null ? "" : s).trim().toLowerCase();
  /** The task's people, first = the legacy single field. Pure: also used by tests in Node. */
  function assigneesOf(t) {
    if (!t) return [];
    const a = Array.isArray(t.assignees) ? t.assignees.map(x => String(x || "").trim()).filter(Boolean) : null;
    const legacy = String(t.assignee || "").trim();
    if (!a) return legacy ? [legacy] : [];
    if (!a.length) return legacy ? [legacy] : [];
    if (!legacy) return a.slice(1); // an older client cleared the person: drop the first name
    if (lc(a[0]) === lc(legacy)) return dedupe(a);
    if (a.some(x => lc(x) === lc(legacy))) return dedupe([legacy].concat(a)); // an older client picked another of them: it leads
    return dedupe([legacy].concat(a.slice(1))); // an older client replaced the first name
  }
  const dedupe = list => { const seen = new Set(); return list.filter(x => { const k = lc(x); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  /** Fields for a task that should carry these people. */
  const assigneeFields = names => { const a = dedupe(names.map(x => String(x || "").trim())); return { assignees: a, assignee: a[0] || "" }; };
  Object.assign(H, { assigneesOf, assigneeFields, dedupe });
  if (!globalThis.document) return H;

  const T = LXP("plx.");
  const V = PLV;
  V.assigneesOf = assigneesOf;
  V.setAssignees = (t, names) => updateTask(t.id, assigneeFields(names));
  const me = () => lc(S.settings.myName || "");

  /* ---------------------------------------------------------------- assignees: migration and reconciliation on save */
  Store.intercept((op, origins) => {
    if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || !op.touch || origins.some(o => o === "remote" || o === "load" || o === "migrate" || o === "restore")) return;
    const t = op.rec;
    // the single Person field typed as a list ("Priya, Sam"): several people, as the Assignees cell reads the same text
    if (typeof t.assignee === "string" && /[,;]/.test(t.assignee)) { const parts = t.assignee.split(/[,;]/).map(x => x.trim()).filter(Boolean); Object.assign(t, assigneeFields(parts.concat(Array.isArray(t.assignees) ? t.assignees.slice(1) : []))); }
    if (Array.isArray(t.assignees) || t.assignee) { const f = assigneeFields(assigneesOf(t)); if (JSON.stringify(f.assignees) !== JSON.stringify(t.assignees || null) || f.assignee !== (t.assignee || "")) Object.assign(t, f); }
    // subscribe: items you create, and items assigned to you
    if (t.subscribed === undefined && !Store.committed("tasks", t.id)) t.subscribed = true;
    if (!t.subscribed && t.subscribed !== false && me() && (t.assignees || []).some(n => lc(n) === me())) t.subscribed = true;
  });

  /* ---------------------------------------------------------------- drawer: assignees, reactions, subscribe */
  const EMOJI = ["👍", "❤️", "🎉", "😄", "👀", "🚀"];
  DRAWER_SECTIONS.push(t => {
    if (t.deletedAt) return "";
    const a = assigneesOf(t); const r = t.reactions || {};
    const ppl = V.people(all()).filter(n => !a.some(x => lc(x) === lc(n)));
    return `<div class="plw-dr"><div class="section-t">${esc(T("assignees", "Assignees"))}</div>
      <div class="plw-asg">${a.map(n => `<span class="chip plw-person">${V.avatar(n)}${esc(n)}<button type="button" class="icon-btn sm" data-act="plw-asg-del" data-id="${esc(t.id)}" data-v="${esc(n)}" aria-label="${esc(T("removeName", "Remove {name}", { name: n }))}">${ic("x")}</button></span>`).join("")}
      <form class="plw-asgf" data-form="plw-asg" data-id="${esc(t.id)}"><input id="plx-asg-add" class="ctl sm" name="n" list="plw-people" placeholder="${esc(T("addAssignee", "Add an assignee"))}" aria-label="${esc(T("addAssignee", "Add an assignee"))}"><datalist id="plw-people">${ppl.map(n => `<option value="${esc(n)}">`).join("")}</datalist></form></div>
      <div class="plw-row"><div class="plw-reacts" role="group" aria-label="${esc(T("reactions", "Reactions"))}">${Object.keys(r).filter(k => (r[k] || []).length).map(k => `<button type="button" class="chip btnchip plw-react ${(r[k] || []).includes("you") ? "on" : ""}" data-act="plw-react" data-id="${esc(t.id)}" data-v="${esc(k)}" aria-pressed="${(r[k] || []).includes("you")}">${esc(k)} ${(r[k] || []).length}</button>`).join("")}
        <span class="plw-pickwrap"><button type="button" class="icon-btn sm" data-act="plw-react-pick" data-id="${esc(t.id)}" aria-label="${esc(T("reactItem", "React to this item"))}" title="${esc(T("reactItem", "React to this item"))}">☺+</button>${S.ui.plwPick === t.id ? `<span class="plw-pick">${EMOJI.map(e => `<button type="button" class="icon-btn sm" data-act="plw-react" data-id="${esc(t.id)}" data-v="${e}" aria-label="${e}">${e}</button>`).join("")}</span>` : ""}</span></div>
      <button type="button" class="btn sm plw-sub ${t.subscribed ? "on" : ""}" data-act="plw-sub" data-id="${esc(t.id)}" aria-pressed="${!!t.subscribed}">${ic("bell") || "🔔"}${esc(t.subscribed ? T("subscribed", "Subscribed") : T("subscribe", "Subscribe"))}</button></div></div>`;
  });
  Object.assign(ACT, {
    "form:plw-asg": f => { const t = S.tasks[f.dataset.id]; const n = f.n.value.trim(); if (!t || !n) return; ensurePerson(n); V.setAssignees(t, assigneesOf(t).concat([n])); f.n.value = ""; renderDrawer(); setTimeout(() => { const i = document.getElementById("plx-asg-add"); if (i) i.focus(); }, 0); },
    "plw-asg-del": (el, e, c) => { const t = c.task; if (!t) return; V.setAssignees(t, assigneesOf(t).filter(n => lc(n) !== lc(c.v))); renderDrawer(); },
    "plw-react-pick": (el, e, c) => { S.ui.plwPick = S.ui.plwPick === c.id ? null : c.id; renderDrawer(); },
    "plw-react": (el, e, c) => { const t = c.task; if (!t) return; const r = Object.assign({}, t.reactions || {}); const l = (r[c.v] || []).slice(); const i = l.indexOf("you"); if (i >= 0) l.splice(i, 1); else l.push("you"); if (l.length) r[c.v] = l; else delete r[c.v]; S.ui.plwPick = null; updateTask(t.id, { reactions: r }); renderDrawer(); },
    "plw-sub": (el, e, c) => { const t = c.task; if (!t) return; updateTask(t.id, { subscribed: !t.subscribed }); toast(t.subscribed ? T("subOn", "You'll see changes to this item in Notifications.") : T("subOff", "Unsubscribed")); renderDrawer(); },
  });

  /* ---------------------------------------------------------------- notifications inbox */
  const KEY = "trellis-plx-inbox-v1", CAP = 300;
  let box = null;
  const load = () => { if (box) return box; try { box = SafeJSON.or(localStorage.getItem(KEY), []); if (!Array.isArray(box)) box = []; } catch (e) { box = []; } return box; };
  let saveT = 0; whenReady(() => { box = null; }); // with encryption at rest it opens only when the app is ready
  /** Save the activity log soon (debounced; the newest CAP entries kept). */
  const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(load().slice(-CAP))); } catch (e) { /* storage full or blocked: the inbox lives in memory */ } }, 200); };
  const QUIET = new Set(["updatedAt", "_clk", "pos", "buckets", "order", "activity", "tsd", "tsdAt", "timeSpent", "firedKeys", "subscribed", "kbPos", "num"]);
  /** The label of each field the activity log records. */
  const FIELD_LABEL = () => ({ title: T("f.title", "Title"), notes: T("f.notes", "Description"), status: T("f.status", "Status"), state: T("state", "State"), priority: T("priority", "Priority"), assignees: T("assignees", "Assignees"), assignee: T("assignees", "Assignees"), tags: T("labels", "Labels"), due: T("dueDate", "Due date"), start: T("startDate", "Start date"), cycleId: T("cycle", "Cycle"), modules: T("modules", "Modules"), points: T("estimate", "Estimate"), comments: T("f.comments", "Comments"), reactions: T("reactions", "Reactions"), completedAt: T("f.completed", "Completed"), relations: T("f.relations", "Relations"), attachments: T("f.attachments", "Attachments"), links: T("f.links", "Links"), projectId: T("f.project", "Project") });
  /** Notification event of a changed field, and whether the app shows it (settings.notifPrefs[event].app, default on). */
  const evOf = f => (f === "state" || f === "status" ? "state" : f === "assignee" || f === "assignees" ? "assign" : f === "comments" ? "comment" : "prop");
  const prefOn = (ev, ch = "app") => { const p = (S.settings.notifPrefs || {})[ev]; return !p || p[ch] !== false; };
  H.evOf = evOf; H.prefOn = prefOn;
  /** Record changes to subscribed items: this device's (yours or an automation's) and those that arrive by sync. */
  Store.on("change", cs => {
    if (Store.from(cs, "load", "migrate", "restore", "sandbox")) return;
    const remote = Store.from(cs, "remote", "sync"); const auto = Store.from(cs, "timer", "import");
    let added = 0;
    cs.ops.forEach(op => {
      if (op.coll !== "tasks" || op.kind !== "put" || !op.rec || !op.rec.subscribed || op.rec.deletedAt || !op.prev) return;
      let fields; try { fields = (op.fields || []).filter(f => !QUIET.has(f) && prefOn(evOf(f))); } catch (e) { return; } if (!fields.length) return; // Settings → Notifications: events switched off in the app
      const lastAct = (op.rec.activity || [])[op.rec.activity.length - 1];
      const o = remote ? "sync" : auto || (lastAct && lastAct.by === "automation" && Date.now() - (lastAct.at || 0) < 2000) ? "auto" : "local";
      const list = load(); const last = list[list.length - 1];
      if (last && last.tid === op.rec.id && last.o === o && !last.read && Date.now() - last.at < 60000) { last.f = [...new Set(last.f.concat(fields))].slice(0, 8); last.at = Date.now(); }
      else list.push({ id: newId(), tid: op.rec.id, at: Date.now(), f: fields.slice(0, 8), o, read: false });
      added++;
    });
    if (added) { if (load().length > CAP) box = load().slice(-CAP); save(); }
  }, Store.PRIO.OBSERVE);
  const visible = e => !e.arch && !(e.snooze && e.snooze > Date.now());
  const unread = () => load().filter(e => visible(e) && !e.read && (e.o !== "local" || S.ui.plwMine)).length;
  NAV_EXTRA.push({ group: "more", route: "inbox-notifications", get label() { return T("notifications", "Notifications"); }, icon: "bell", count: () => unread() || "" });
  ROUTES.push(r => (r === "inbox-notifications" ? { kind: "plw-inbox", title: T("notifications", "Notifications"), sub: T("notifSub", "Changes to the items you subscribe to, from this device and from sync."), noQuickAdd: true, actions: `<button class="btn" data-act="plw-n-allread">${ic("check")}${esc(T("markAllRead", "Mark all read"))}</button>` } : null));
  BODY["plw-inbox"] = () => {
    const tab = S.ui.plwTab || "unread"; const mine = !!S.ui.plwMine; const FL = FIELD_LABEL();
    const list = load().slice().reverse().filter(e => (mine || e.o !== "local") && (tab === "archived" ? e.arch : tab === "snoozed" ? !e.arch && e.snooze && e.snooze > Date.now() : visible(e) && (tab === "all" || !e.read)));
    const tabs = [["unread", T("unread", "Unread")], ["all", T("all", "All")], ["snoozed", T("snoozed", "Snoozed")], ["archived", T("archived", "Archived")]];
    let h = `<div class="filters"><span class="seg sm" role="group">${tabs.map(([k, l]) => `<button type="button" class="${tab === k ? "on" : ""}" data-act="plw-n-tab" data-v="${k}" aria-pressed="${tab === k}">${esc(l)}</button>`).join("")}</span><label class="switch"><input type="checkbox" data-act-change="plw-n-mine" ${mine ? "checked" : ""}><span>${esc(T("myEdits", "Include my own edits"))}</span></label></div>`;
    if (!list.length) return h + emptyHTML("bell", T("noNotif", "Nothing new"), T("noNotifSub", "Subscribe to an item (its details panel) to hear about changes made by automations, by sync from your other devices, or by other people."));
    const ORIGIN = { sync: T("o.sync", "From sync"), auto: T("o.auto", "Automation"), local: T("o.local", "You, on this device") };
    return h + `${flatList(0, list, e => { const t = S.tasks[e.tid]; return `<div class="row plw-n ${e.read ? "" : "unread"}" data-id="${esc(e.tid)}"><button type="button" class="plw-n-main" data-act="plw-n-open" data-v="${esc(e.id)}"><span class="plw-dot" aria-hidden="true"></span><span class="plw-n-t">${e.pid || e.k ? docLine(e) : `<b>${esc(t ? t.title || T("untitled", "Untitled") : T("deletedItem", "A deleted item"))}</b><span class="muted">${esc(T("changed", "{fields} changed", { fields: e.f.map(f => FL[f] || f).join(", ") }))}</span>`}</span><span class="chip plw-o-${esc(e.o)}">${esc(ORIGIN[e.o] || e.o)}</span><span class="muted plw-when">${esc(new Date(e.at).toLocaleString())}</span></button>
      <span class="plw-n-acts"><button type="button" class="btn sm" data-act="plw-n-read" data-v="${esc(e.id)}">${esc(e.read ? T("markUnread", "Mark unread") : T("markRead", "Mark read"))}</button><button type="button" class="btn sm" data-act="plw-n-snooze" data-v="${esc(e.id)}">${esc(e.snooze && e.snooze > Date.now() ? T("unsnooze", "Unsnooze") : T("snooze", "Snooze"))}</button><button type="button" class="btn sm" data-act="plw-n-arch" data-v="${esc(e.id)}">${esc(e.arch ? T("unarchive", "Unarchive") : T("archive", "Archive"))}</button></span></div>`; }, "plw-nlist")}`;
  };
  /* Docs notifications (FULL-AFFINE 151): mentions, replies and comments on pages (js/notes/docs-comments.js "trellis:notify")
     go into the same inbox, one inbox for items and docs; opening one opens the page at the comment. */
  const docLine = e => { const p = e.pid && AFP.get(e.pid), t = !p && e.tid && Store.get("tasks", e.tid); return `<b>${esc(p ? AFP.titleOf(p) : t ? t.title || T("untitled", "Untitled") : e.ttl || T("deletedItem", "A deleted item"))}</b><span class="muted">${esc(e.k === "view" ? e.text : e.k === "unblocked" ? T("dUnblocked", "No longer blocked: “{by}” is done", { by: e.by }) : e.k === "watch" ? (e.by ? T("dWatchBy", "{by} edited the page", { by: e.by }) : T("dWatch", "The page changed")) : e.k === "mention" ? T("dMention", "{by} mentioned you: {text}", { by: e.by || "?", text: e.text }) : e.reply ? T("dReply", "{by} replied: {text}", { by: e.by || "?", text: e.text }) : T("dComment", "{by} commented: {text}", { by: e.by || "?", text: e.text }))}</span>`; };
  document.addEventListener("trellis:notify", ev => {
    const d = ev.detail || {}; if (!(d.pageId || d.taskId || d.route) || !["comment", "mention", "watch", "unblocked", "view"].includes(d.kind)) return; // + spaces' mentions (js/spaces/collab.js), watched pages (js/notes/pages.js)
    const me = lc(S.settings.myName || ""); const mine = d.local && (!d.by || lc(d.by) === me || !me);
    const k = ["watch", "unblocked", "view"].includes(d.kind) ? d.kind : d.kind === "mention" && (d.forMe || (d.people || []).some(n => lc(n) === me)) ? "mention" : "comment"; // a mention of someone else is a comment to you
    if (mine || !prefOn(k)) return; // your own comment is not news; an event switched off is not shown
    const list = load(); if (list.some(x => x.cid && x.cid === d.commentId)) return;
    const same = k === "watch" && list.find(x => x.k === "watch" && x.pid === d.pageId && !x.read); // one unread entry per watched page
    if (same) { same.at = Date.now(); same.by = String(d.by || "").slice(0, 80); save(); return; }
    list.push({ id: newId(), pid: d.pageId || "", tid: d.taskId, rt: d.route, ttl: d.title, cid: d.commentId || "", th: d.threadId || "", reply: !!(d.threadId && d.threadId !== d.commentId), k, text: String(d.text || "").slice(0, 200), by: String(d.by || "").slice(0, 80), at: d.at || Date.now(), f: [], o: k === "unblocked" || k === "view" ? "auto" : d.local ? "local" : "sync", read: false }); // unblocked (js/plane/dep-dates.js): worked out here, so shown as an automation's
    save(); try { renderSide(); } catch (x) { /* no sidebar yet */ }
  });
  const entry = id => load().find(e => e.id === id);
  const upd = () => { save(); render(); };
  Object.assign(ACT, {
    "plw-n-tab": (el, e, c) => { S.ui.plwTab = c.v; renderBody(); },
    "plw-n-mine": el => { S.ui.plwMine = el.checked; render(); },
    "plw-n-open": (el, e, c) => { const x = entry(c.v); if (!x) return; x.read = true; save(); if (x.rt) { go(x.rt); return; } if (x.pid) { if (AFP.get(x.pid)) { go("page-" + x.pid); setTimeout(() => { try { DocsComments.openPanel(x.pid, x.th || x.cid); } catch (er) { /* the comments panel opens from the page */ } }, 300); } return; } if (Store.get("tasks", x.tid)) openDrawer(x.tid); render(); },
    "plw-n-read": (el, e, c) => { const x = entry(c.v); if (x) { x.read = !x.read; upd(); } },
    "plw-n-snooze": (el, e, c) => { const x = entry(c.v); if (!x) return; if (x.snooze && x.snooze > Date.now()) delete x.snooze; else { const d = parseYmd(addDays(today(), 1)); d.setHours(9, 0, 0, 0); x.snooze = d.getTime(); x.read = false; } upd(); },
    "plw-n-arch": (el, e, c) => { const x = entry(c.v); if (x) { x.arch = !x.arch; x.read = true; upd(); } },
    "plw-n-allread": () => { load().forEach(e => { if (visible(e)) e.read = true; }); upd(); },
  });
  H.inbox = () => load(); H.unread = unread;

  /* ---------------------------------------------------------------- drafts */
  const drafts = () => S.settings.drafts || [];
  /** Keep a work-item draft (text and project) on this device. → the draft or null for empty text */
  function saveDraft(text, projectId) { text = String(text || "").trim(); if (!text) return null; const d = { id: newId(), text: text.slice(0, 2000), projectId: projectId || null, at: Date.now() }; setSetting("drafts", drafts().concat([d])); return d; }
  H.saveDraft = saveDraft;
  NAV_EXTRA.push({ group: "more", route: "drafts", get label() { return T("drafts", "Drafts"); }, icon: "edit", count: () => drafts().length || "" });
  ROUTES.push(r => (r === "drafts" ? { kind: "plw-drafts", title: T("drafts", "Drafts"), sub: T("draftsSub", "Work items you started and saved for later. Publish one to create it."), noQuickAdd: true } : null));
  BODY["plw-drafts"] = () => {
    const list = drafts().slice().sort((a, b) => b.at - a.at);
    if (!list.length) return emptyHTML("edit", T("noDrafts", "No drafts"), T("noDraftsSub", "Type in quick add and choose Save as draft to keep an item for later."));
    const conf = S.ui.plwDel;
    return `<div class="list plw-drafts">${list.map(d => `<form class="row plw-draft" data-form="plw-draft" data-v="${esc(d.id)}"><input class="ctl" name="text" value="${esc(d.text)}" aria-label="${esc(T("draftText", "Draft"))}"><select class="ctl sm" name="projectId" aria-label="${esc(T("f.project", "Project"))}"><option value="">${esc(T("noProject", "No project (Inbox)"))}</option>${activeProjects().map(p => `<option value="${esc(p.id)}" ${d.projectId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
      <button class="btn sm primary">${esc(T("publish", "Publish"))}</button><button type="button" class="btn sm" data-act="plw-draft-save" data-v="${esc(d.id)}">${esc(T("save", "Save"))}</button><button type="button" class="btn sm ${conf === d.id ? "danger" : ""}" data-act="plw-draft-del" data-v="${esc(d.id)}">${esc(conf === d.id ? T("confirmDelete", "Confirm delete") : T("delete", "Delete"))}</button></form>`).join("")}</div>`;
  };
  const draftOf = id => drafts().find(d => d.id === id);
  const formOf = el => el.closest("form");
  Object.assign(ACT, {
    "form:plw-draft": f => { const d = draftOf(f.dataset.v); if (!d) return; const text = f.text.value.trim(); if (!text) return; const pid = f.projectId.value || null; const t = quickAdd(text, Object.assign({ status: pid ? "next" : "inbox" }, pid ? { projectId: pid } : {}), { silent: true }); setSetting("drafts", drafts().filter(x => x.id !== d.id)); toast(T("published", "Published “{name}”", { name: (t && t.title) || text })); render(); },
    "plw-draft-save": el => { const f = formOf(el); const d = f && draftOf(el.dataset.v); if (!d) return; d.text = f.text.value.trim() || d.text; d.projectId = f.projectId.value || null; d.at = Date.now(); saveSettings(); toast(T("draftSaved", "Draft saved")); renderBody(); },
    "plw-draft-del": el => { const id = el.dataset.v; if (S.ui.plwDel !== id) { S.ui.plwDel = id; renderBody(); return; } S.ui.plwDel = null; setSetting("drafts", drafts().filter(x => x.id !== id)); render(); },
    "plw-qa-draft": () => { const q = document.getElementById("qa"); if (!q || !q.value.trim()) { toast(T("draftEmpty", "Type something first.")); return; } const m = routeMeta(S.route) || {}; const d = saveDraft(q.value, (m.defaults || {}).projectId); q.value = ""; q.dispatchEvent(new Event("input", { bubbles: true })); if (d) toast(T("draftSavedQa", "Saved to Drafts"), null); render(); },
  });
  /** Save as draft beside quick add. */
  AFTER.push(() => {
    const f = document.getElementById("qaForm"); if (!f || f.querySelector("[data-act=plw-qa-draft]")) return;
    f.insertAdjacentHTML("beforeend", `<button type="button" class="icon-btn plw-qadraft" data-act="plw-qa-draft" title="${esc(T("saveDraft", "Save as draft"))}" aria-label="${esc(T("saveDraft", "Save as draft"))}">${ic("edit")}</button>`);
  });

  /* ---------------------------------------------------------------- Ctrl/Cmd+/ opens the shortcut sheet */
  document.addEventListener("keydown", e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.key !== "/" && e.code !== "Slash") || S.settings.keyPreset === "emacs") return;
    e.preventDefault(); e.stopPropagation(); helpModal();
  }, true);

  addStyle(`
  .plw-asg{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .plw-person{display:inline-flex;align-items:center;gap:4px}
  .plw-person .icon-btn{width:18px;height:18px;min-height:0;padding:0}
  .plw-asgf input{width:180px;max-width:100%}
  .plw-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-top:8px}
  .plw-reacts{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  .plw-pickwrap{position:relative;display:inline-flex}
  .plw-pick{display:inline-flex;gap:2px;margin-left:4px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:2px}
  .plw-n{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .plw-n-main{display:flex;flex:1 1 300px;gap:8px;align-items:center;background:none;border:0;color:inherit;text-align:left;cursor:pointer;min-width:0;padding:4px 0}
  .plw-n-t{display:flex;flex-direction:column;min-width:0;flex:1}
  .plw-n-t b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .plw-dot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:transparent}
  .plw-n.unread .plw-dot{background:var(--accent)}
  .plw-n-acts{display:flex;gap:4px;flex-wrap:wrap}
  .plw-when{font-size:12px;white-space:nowrap}
  .plw-draft{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .plw-draft input[name=text]{flex:1 1 240px;min-width:0}
  .plw-qadraft{flex:0 0 auto}
  .qa:has(#qa:placeholder-shown) .plw-qadraft{display:none} /* only while there is something to keep: the empty bar keeps its full width */
  `);
  return H;
})();
try { module.exports = PLW; } catch (e) { /* browser */ }
