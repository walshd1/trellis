/* Fixture for app/test/html-tag.test.js (HT-11, HT-12): js/ai/ai-build.js exactly as it was before its markup moved to
 * the html tag (hand-escaped template literals), run side by side with the current file to require the same markup.
 * Never loaded by the app. The original header follows. */
/* AI builder: chat "Make changes", starter space, the review list and undo; loaded on first use by js/ai/chat.js (prefix aib; CONTRACT.md "AI builder"; FULL-PLANE 128, FULL-ANYTYPE 127).
 * Clean room from the audit rows' wording; no code of the benchmarked tools was read.
 *  - AI chat "Make changes" mode: the model proposes changes to tasks, projects and pages as JSON; they show as a review list
 *    under the answer (each one a checkbox). Nothing is written until Apply; Apply writes the picked ones and offers Undo
 *    (on the list and in a toast). Undo removes what was created and puts back each changed field that is still as Apply
 *    left it.
 *  - Starter space: a short description → a draft of properties, object types, sample objects (under one home page),
 *    projects with tasks and pages, in the same review list; Create makes the picked ones in the open workspace, Undo
 *    removes them all.
 * Every model call goes through AFA (js/ai/ai-writer.js: provider order and consent, redaction, no calls in the sandbox or
 * while locked); ids the model gives are checked against the open workspace and anything else is dropped (counted as
 * skipped). Plans live in memory only (an answer's list is gone after a reload; applied changes are ordinary records).
 * API: AIB = {send(q), starter(), plan(ops, skipped), planHTML(p), apply(p), undo(p), norm(changes, {only}), starterOps(r),
 *   review(ops, title, skipped), gate(), plans, test}; js/ai/ai-canvas.js and js/ai/ai-context.js add theirs.
 * Tests: test/ai-build.smoke.js (AIB-xx). */
"use strict";
const AIB = (() => {
  const W = window, L = LXP("aib."), T = { prompts: recentLog() };
  const A = () => W.AFA;
  const arr = SafeJSON.list; // lib/sync-merge.js
  const str = (v, n) => (typeof v === "string" || typeof v === "number" ? String(v) : "").trim().slice(0, n);
  const line = (v, n) => str(v, n * 2).replace(/\s+/g, " ").slice(0, n);
  const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : null);
  const idOf = v => String(v == null ? "" : v).trim().replace(/^\[?(?:t|p|pr):/, "").replace(/\]$/, "");
  const tags = v => arr(v).map(x => line(x, 40).toLowerCase().replace(/^[#+]/, "").replace(/\s+/g, "-")).filter(Boolean).slice(0, 8);
  const STS = ["inbox", "next", "waiting", "someday", "reference"];
  /* the app's whole priority scale (core.js PRIO_NAMES: 0 none … 4 urgent, 5 do now), as a number or a word (FULL-PLANE bug 5) */
  const PRIO_WORDS = { none: 0, low: 1, medium: 2, normal: 2, high: 3, urgent: 4, "do now": 5, p1: 4, p2: 3, p3: 2, p4: 1 };
  /** A proposed priority (0–5, a digit string or a word such as "urgent") → the app's number, or null when it isn't one. */
  const prio = v => { const n = typeof v === "string" && /^\d$/.test(v.trim()) ? +v : typeof v === "string" ? PRIO_WORDS[v.trim().toLowerCase()] : v; return Number.isInteger(n) && n >= 0 && n <= 5 ? n : null; };
  const liveTask = id => { const t = S.tasks[idOf(id)]; return t && !t.deletedAt ? t : null; };
  const liveProj = id => { const p = S.projects[idOf(id)]; return p && !p.deletedAt ? p : null; };
  const livePage = id => { const p = W.AFP && AFP.get(idOf(id)); return p && !p.deletedAt && !p.locked && !p.otype ? p : null; };
  const errMsg = e => (e && e.message) || LX("afa.errAny", "Couldn't get an AI answer this time. Try again.");
  /** Throws (with the reason to show) when no model call may be made now. */
  function gate() {
    if (Sandbox.active || isLocked()) throw new Error(L("off", "No AI calls in the sandbox or while locked."));
    const st = A() ? A().status() : { ok: false, why: "" }; if (!st.ok) throw new Error(LX("dx.ai.off", "AI is not available: {why}", { why: st.why || "" }));
  }
  async function askJSON(prompt) { gate(); T.prompts.push(prompt); return A().askJSON(prompt); }

  /* ---------- normalising what the model proposes ---------- */
  function norm(list, o = {}) {
    const ops = [], refs = {}; let skipped = 0;
    const projOf = v => { if (!v) return {}; const id = idOf(v); if (liveProj(id)) return { projectId: id }; if (refs[v] === "project") return { projectRef: String(v) }; const n = String(v).toLowerCase(); const p = Object.values(S.projects).find(x => !x.deletedAt && String(x.name).toLowerCase() === n); return p ? { projectId: p.id } : {}; };
    const taskF = c => {
      const f = {}; const t = line(c.title, 300); if (t) f.title = t;
      if (typeof c.notes === "string" && c.notes.trim()) f.notes = str(c.notes, 4000);
      if (date(c.due)) f.due = c.due; if (STS.includes(c.status)) f.status = c.status;
      if (Array.isArray(c.tags) && c.tags.length) f.tags = tags(c.tags); const pr = prio(c.priority); if (pr != null) f.priority = pr;
      return f;
    };
    arr(list).slice(0, 60).forEach(c => {
      let op = null; const ref = c && line(c.ref, 40);
      if (c && typeof c === "object") switch (c.do) {
        case "create_project": { const name = line(c.name, 200); if (name) { op = { k: "project.create", ref, f: { name, notes: str(c.notes, 4000) } }; if (date(c.due)) op.f.due = c.due; if (ref) refs[ref] = "project"; } break; }
        case "create_task": { const f = taskF(c); if (f.title) op = Object.assign({ k: "task.create", ref, f }, projOf(c.project)); break; }
        case "update_task": { const t = liveTask(c.id); const f = taskF(c); if (c.project) { const pr = projOf(c.project); if (pr.projectId) f.projectId = pr.projectId; } if (t && Object.keys(f).length) op = { k: "task.update", id: t.id, f }; break; }
        case "complete_task": { const t = liveTask(c.id); if (t && !isDoneStatus(t) && !t.recurrence) op = { k: "task.done", id: t.id }; break; }
        case "update_project": { const p = liveProj(c.id); const f = {}; const n = line(c.name, 200); if (n) f.name = n; if (typeof c.notes === "string") f.notes = str(c.notes, 4000); if (date(c.due)) f.due = c.due; if (p && Object.keys(f).length) op = { k: "project.update", id: p.id, f }; break; }
        case "create_page": { const title = line(c.title, 300); if (title) { op = { k: "page.create", ref, f: { title, body: str(c.body, 20000) } }; if (c.parent && livePage(c.parent)) op.parentId = idOf(c.parent); else if (refs[c.parent] === "page") op.parentRef = String(c.parent); if (ref) refs[ref] = "page"; } break; }
        case "update_page": { const p = livePage(c.id); const t = line(c.title, 300); const ap = str(c.append, 20000); if (p && (t || ap)) op = { k: "page.update", id: p.id, f: t ? { title: t } : {}, append: ap }; break; }
      }
      if (op && o.only && !o.only.includes(op.k)) op = null;
      if (op) ops.push(op); else skipped++;
    });
    return { ops, skipped };
  }

  /* ---------- the review list ---------- */
  const PLANS = new Map(); let seq = 0;
  /** A new review plan {id, ops, skipped, pick (one box per op), state: "open"}, kept in PLANS by id. → the plan */
  function plan(ops, skipped, extra) { const p = Object.assign({ id: "aib" + ++seq, ops, skipped: skipped || 0, pick: ops.map(() => true), state: "open", n: 0, prov: A() && A().provenance ? A().provenance() : null }, extra || {}); PLANS.set(p.id, p); return p; }
  const FL = { title: ["sort.title", "Title"], name: ["mg.name", "Name"], due: ["sort.due", "Due date"], status: ["mg.tlStatus", "Status"], priority: ["sort.priority", "Priority"], notes: ["vx.notes", "Notes"], body: ["afd.t.text", "Text"], tags: ["filters.tags", "Tags"], projectId: ["filters.project", "Project"] };
  const STL = { inbox: ["nav.inbox", "Inbox"], next: ["projects.nextAction", "Next action"], waiting: ["ix.lit.waitingFor", "Waiting for"], someday: ["nav.someday", "Someday / Maybe"], reference: ["nav.reference", "Reference"] };
  const KIND = { task: ["om.bt.task", "Task"], project: ["om.bt.project", "Project"], page: ["om.bt.page", "Page"], type: ["plx.type", "Type"], prop: ["afd.rollTarget", "Property"] };
  const kindL = k => LX(KIND[k][0], KIND[k][1]);
  const short = v => { const s = String(v || "").replace(/\s+/g, " ").trim(); return s.length > 70 ? s.slice(0, 69) + "…" : s; };
  const q = s => "“" + s + "”";
  /** The fields an op sets, as "Label: value" text for the review list (skip: field names left out). → string */
  function details(f, p, o, skip) {
    const v = (k, x) => (k === "status" ? LX(STL[x][0], STL[x][1]) : k === "projectId" ? (liveProj(x) || {}).name || "" : k === "tags" ? x.map(t => "#" + t).join(" ") : k === "notes" || k === "body" ? short(x) : String(x));
    const out = Object.keys(f).filter(k => FL[k] && !(skip || []).includes(k) && f[k] !== "" && !(Array.isArray(f[k]) && !f[k].length)).map(k => LX(FL[k][0], FL[k][1]) + ": " + v(k, f[k]));
    const pr = o && o.projectRef && p.ops.find(x => x.ref === o.projectRef); if (pr) out.push(LX(FL.projectId[0], FL.projectId[1]) + ": " + pr.f.name);
    return out.join(" · ");
  }
  /** One review line for an op: [what it does ("New task: …", "Change project …"), its details]. → [string, string] */
  function descOf(o, p) {
    const NEW = (kind, name) => L("oNew", "New {kind}: {name}", { kind, name }), CHG = (kind, name) => L("oChg", "Change {kind} {name}", { kind, name });
    switch (o.k) {
      case "task.create": return [NEW(kindL("task"), q(o.f.title)), details(o.f, p, o, ["title"])];
      case "task.update": { const t = S.tasks[o.id]; return [CHG(kindL("task"), q(t ? t.title : "?")), details(o.f, p)]; }
      case "task.done": { const t = S.tasks[o.id]; return [L("oDone", "Complete {kind} {name}", { kind: kindL("task"), name: q(t ? t.title : "?") }), ""]; }
      case "project.create": return [NEW(kindL("project"), q(o.f.name)), details(o.f, p, o, ["name"])];
      case "project.update": { const x = S.projects[o.id]; return [CHG(kindL("project"), q(x ? x.name : "?")), details(o.f, p)]; }
      case "page.create": return [NEW(kindL("page"), q(o.f.title)), details({ body: o.f.body }, p)];
      case "page.update": { const x = W.AFP && AFP.get(o.id); return [CHG(kindL("page"), q(x ? x.title || LX("afd.untitled", "Untitled") : "?")), details(Object.assign({}, o.f, o.append ? { body: "+ " + o.append } : {}), p)]; }
      case "prop.create": return [NEW(kindL("prop"), q(o.f.name)), o.f.ptype];
      case "type.create": { const ps = o.props.map(r => (p.ops.find(x => x.ref === r) || { f: {} }).f.name).filter(Boolean); return [NEW(kindL("type"), o.f.icon + " " + q(o.f.name)), ps.join(", ")]; }
      case "obj.create": { const ty = p.ops.find(x => x.ref === o.typeRef); return [NEW(ty ? ty.f.name : kindL("page"), q(o.f.title)), Object.keys(o.vals || {}).map(r => ((p.ops.find(x => x.ref === r) || { f: {} }).f.name || "") + ": " + short(o.vals[r])).join(" · ")]; }
    }
    return [o.k, ""];
  }
  /** The review card of a plan under its chat answer: one box per change, Apply / Undo and the plan's state. */
  function planHTML(p) {
    const open = p.state === "open";
    const msg = p.state === "applied" ? L("applied", "{count, plural, one {# change saved} other {# changes saved}}", { count: p.n }) : p.state === "undone" ? LX("edg.undone", "Undone") : p.ops.length ? L("review", "Nothing is saved until you apply.") : L("none", "No changes proposed.");
    const sk = p.skipped ? " " + L("skipped", "{count, plural, one {# unknown item left out} other {# unknown items left out}}", { count: p.skipped }) : "";
    return `<div class="aib-plan" data-aib-plan="${esc(p.id)}"><p class="aib-msg" role="status">${esc(msg + sk)}</p>`
      + (p.ops.length ? `<ul class="aib-ops">${p.ops.map((o, i) => { const [h, d] = descOf(o, p); return `<li class="${o.err ? "aib-err" : ""}"><label><input type="checkbox" data-act-change="aib-pick" data-v="${esc(p.id)}" data-i="${i}" ${p.pick[i] ? "checked" : ""} ${open ? "" : "disabled"}><span><b>${esc(h)}</b>${d ? `<span class="muted"> ${esc(d)}</span>` : ""}</span></label></li>`; }).join("")}</ul>` : "")
      + `<div class="row-btns">${open && p.ops.length ? `<button type="button" class="btn" data-act="aib-drop" data-v="${esc(p.id)}">${esc(LX("afa.discard", "Discard"))}</button><button type="button" class="btn primary" data-act="aib-apply" data-v="${esc(p.id)}">${esc(p.applyLabel || LX("bulk.apply", "Apply"))}</button>` : p.state === "applied" ? `<button type="button" class="btn" data-act="aib-undo" data-v="${esc(p.id)}">${esc(LX("toast.undo", "Undo"))}</button>` : ""}</div></div>`;
  }
  const drawPlan = p => { $$(`[data-aib-plan="${CSS.escape(p.id)}"]`).forEach(el => { el.outerHTML = planHTML(p); }); };

  /* ---------- writing a plan, and undoing it ---------- */
  const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
  /** The fields to put back on undo: for each field the op set that still has the op's value, the value before (null when it had none). */
  const backFields = (cur, after, before) => { const b = {}; Object.keys(after).forEach(k => { if (same(cur[k], after[k])) b[k] = before[k] === undefined ? null : before[k]; }); return b; };
  const DO = {
    "prop.create": (o, m) => { const f = OM.createProp({ name: o.f.name, ptype: o.f.ptype }); m[o.ref] = f.id; return () => OM.removeProp(f.id); },
    "type.create": (o, m) => { const t = OM.createType({ name: o.f.name, plural: o.f.plural, icon: o.f.icon, layout: o.f.layout, props: o.props.map(r => m[r]).filter(Boolean) }); m[o.ref] = t.id; return () => OM.removeType(t.id); },
    "project.create": (o, m) => { const p = createProject(Object.assign({}, o.f)); if (o.ref) m[o.ref] = p.id; return () => { if (S.projects[p.id] && !all().some(t => t.projectId === p.id)) purgeProject(p.id); }; },
    "page.create": (o, m) => { const par = o.parentId || (o.parentRef && m[o.parentRef]) || null; const p = AFP.create({ title: o.f.title, body: o.f.body || "", parentId: par }); if (o.ref) m[o.ref] = p.id; return () => { if (AFP.get(p.id)) AFP.purge(p.id); }; },
    "obj.create": (o, m) => {
      const tid = m[o.typeRef]; if (!tid) return null;
      const rw = OM.createObject(tid, { title: o.f.title, parentId: (o.parentRef && m[o.parentRef]) || null });
      if (o.f.body) { if (rw.coll === "pages") AFP.update(rw.id, { body: o.f.body }); else if (rw.coll === "tasks") updateTask(rw.id, { notes: o.f.body }); }
      Object.keys(o.vals || {}).forEach(r => { const pid = m[r], fd = pid && OM.prop(pid); if (!fd) return; const pt = PROP_TYPES[fd.type]; let v = o.vals[r]; try { v = pt && pt.parse ? pt.parse(v, fd) : v; } catch (e) { v = null; } if (v != null && v !== "") OM.setVal(rw.coll, rw.id, pid, v); });
      return () => { if (rw.coll === "tasks") { if (S.tasks[rw.id]) purgeTask(rw.id); } else if (rw.coll === "projects") { if (S.projects[rw.id]) purgeProject(rw.id); } else if (AFP.get(rw.id)) AFP.purge(rw.id); };
    },
    "task.create": (o, m) => {
      const f = Object.assign({}, o.f); const pid = o.projectId || (o.projectRef && m[o.projectRef]); if (pid) f.projectId = pid;
      if (!f.status) f.status = pid ? "next" : "inbox"; (f.tags || []).forEach(ensureTag);
      const t = createTask(f, { implicitStatus: !o.f.status }); if (o.ref) m[o.ref] = t.id; o.made = t.id;
      return () => { if (S.tasks[t.id]) purgeTask(t.id); };
    },
    "task.update": o => {
      const t = liveTask(o.id); if (!t) return null; const before = {}; Object.keys(o.f).forEach(k => { before[k] = t[k] === undefined ? null : clone(t[k]); });
      (o.f.tags || []).forEach(ensureTag); updateTask(t.id, clone(o.f)); const after = clone(o.f);
      return () => { const x = S.tasks[o.id]; if (!x) return; const b = backFields(x, after, before); if (Object.keys(b).length) updateTask(o.id, b); };
    },
    "task.done": o => { const t = liveTask(o.id); if (!t || isDoneStatus(t)) return null; completeTask(t.id); return () => { const x = S.tasks[o.id]; if (x && isDoneStatus(x)) reopenTask(o.id); }; },
    "project.update": o => {
      const p = liveProj(o.id); if (!p) return null; const before = {}; Object.keys(o.f).forEach(k => { before[k] = p[k] === undefined ? null : clone(p[k]); });
      Object.assign(p, clone(o.f)); saveProject(p); const after = clone(o.f);
      return () => { const x = S.projects[o.id]; if (!x) return; const b = backFields(x, after, before); if (Object.keys(b).length) { Object.assign(x, b); saveProject(x); } };
    },
    "page.update": o => {
      const p = livePage(o.id); if (!p) return null; const before = { title: p.title || "", body: p.body || "" }; const patch = Object.assign({}, o.f);
      if (o.append) { const b = before.body.replace(/\s+$/, ""); patch.body = (b ? b + "\n\n" : "") + o.append; }
      AFP.update(p.id, patch);
      return () => { const x = AFP.get(o.id); if (!x) return; const b = backFields(x, patch, before); if (Object.keys(b).length) AFP.update(o.id, b); };
    },
  };
  const ORDER = ["prop.create", "type.create", "project.create", "page.create", "obj.create", "task.create", "task.update", "task.done", "project.update", "page.update"];
  /** Apply the picked ops of an open plan in dependency order (ORDER), keeping one undo per op; marks the plan applied. → the count applied */
  function apply(p) {
    if (!p || p.state !== "open") return 0;
    const m = {}, undos = []; let n = 0;
    ORDER.forEach(k => p.ops.forEach((o, i) => {
      if (o.k !== k || !p.pick[i]) return;
      let u = null; try { u = DO[k](o, m); } catch (e) { console.error(e); u = null; }
      if (u) { undos.push(u); n++; o.err = false; } else o.err = true;
    }));
    p.made = m; p.n = n; p.state = "applied";
    // the tasks this plan made or changed note it in their activity: the provider, model and time of the answer (js/ai/ai-writer.js markAI)
    const ids = p.ops.filter((o, i) => p.pick[i] && !o.err && /^task\./.test(o.k)).map(o => o.made || o.id).filter(Boolean);
    if (ids.length && A() && A().markAI) { try { A().markAI(ids, p.prov); } catch (e) { console.error(e); } }
    p.undoAll = () => { for (let i = undos.length - 1; i >= 0; i--) { try { undos[i](); } catch (e) { console.error(e); } } };
    drawPlan(p); scheduleRender();
    toast(L("applied", "{count, plural, one {# change saved} other {# changes saved}}", { count: n }), () => undo(p));
    return n;
  }
  function undo(p) {
    if (!p || p.state !== "applied") return false;
    p.undoAll(); p.state = "undone"; drawPlan(p); scheduleRender(); return true;
  }
  ACT["aib-pick"] = el => { const p = PLANS.get(el.dataset.v); if (p && p.state === "open") p.pick[+el.dataset.i] = el.checked; };
  ACT["aib-apply"] = el => apply(PLANS.get(el.dataset.v));
  ACT["aib-undo"] = el => { if (undo(PLANS.get(el.dataset.v))) toast(LX("edg.undone", "Undone")); };
  ACT["aib-drop"] = el => { const p = PLANS.get(el.dataset.v); if (!p || p.state !== "open") return; p.state = "dropped"; $$(`[data-aib-plan="${CSS.escape(p.id)}"]`).forEach(e => e.remove()); if (document.querySelector("#modalWrap:not([hidden]) .aib-st-out, #modalWrap:not([hidden]) .aib-rev")) closeModal(); };
  /** A review list in a dialog (the whiteboard's "Turn into tasks"). */
  function review(ops, title, skipped) { const p = plan(ops, skipped); openModal(`<h2 class="aib-rev">${esc(title)}</h2>${planHTML(p)}<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("afa.close", "Close"))}</button></div>`); return p; }

  /* ---------- AI chat: "Make changes" ---------- */
  const BUILD = `You help the user change their Trellis (a GTD task manager) by proposing changes; the user reviews them before anything is saved. Use only the ids given below (the part after "t:", "p:" or "pr:"). Reply with only JSON: {"summary": string (one or two sentences in the user's language), "changes": [change]}. A change is one of:
{"do":"create_task","ref":string,"title":string,"notes":string?,"due":"YYYY-MM-DD"?,"status":"inbox"|"next"|"waiting"|"someday"|"reference"?,"project":project id or the ref of a project created here?,"tags":[string]?,"priority":0|1|2|3|4|5? (0 none, 1 low, 2 medium, 3 high, 4 urgent, 5 do now)}
{"do":"update_task","id":task id, and only the fields of create_task to change}
{"do":"complete_task","id":task id}
{"do":"create_project","ref":string,"name":string,"notes":string?,"due":"YYYY-MM-DD"?}
{"do":"update_project","id":project id,"name":string?,"notes":string?,"due":"YYYY-MM-DD"?}
{"do":"create_page","ref":string,"title":string,"body":Markdown?,"parent":page id or the ref of a page created here?}
{"do":"update_page","id":page id,"title":string?,"append":Markdown added at the end?}
Reply with "changes": [] when the request needs no change.`;
  /** The "Make changes" prompt: the chat's context block, the projects, types and objects the answer may refer to, and the JSON op format. → {text, outside} (outside: the context held outside content, so it is a JSON data block) */
  function buildPrompt(qs) {
    const src = lpGet("afaChatSrc", null);
    const c = A().contextBlock(qs, src);
    const projs = Object.values(S.projects).filter(p => !p.deletedAt && p.status !== "archived" && (!src || !src.length || src.includes(p.id))).slice(0, 80).map(p => `[pr:${p.id}] ${p.name}`).join("\n");
    return { text: `${BUILD}\n\n${c.text}\nProject ids:\n${projs || "(none)"}`, outside: !!c.outside };
  }
  const MSG = new WeakMap(); // assistant message → its plan
  /** Send a "Make changes" request from the chat: adds the question, asks the model for ops (askJSON), turns them into a plan and renders it. → the plan or null */
  async function send(qv) {
    const C = A().chat, st = C.st; const text = String(qv || "").trim(); if (!text || st.busy) return null;
    st.msgs.push({ role: "user", content: text }); st.busy = true; st.error = ""; C.render(); let p = null;
    try {
      const bp = buildPrompt(st.msgs.filter(m => m.role === "user").slice(-3).map(m => m.content).join(" ")), ctx = bp.text;
      const hist = st.msgs.slice(-8, -1).map(m => (m.role === "user" ? "User: " : "Assistant: ") + m.content).join("\n");
      const r = await askJSON(`${ctx}\n\n${hist ? "Conversation so far:\n" + hist + "\n\n" : ""}Request: ${text}`);
      const { ops, skipped } = norm(r && r.changes); p = plan(ops, skipped);
      const msg = { role: "assistant", content: line(r && r.summary, 2000) || (ops.length ? L("review", "Nothing is saved until you apply.") : L("none", "No changes proposed.")) };
      if (bp.outside) msg.outside = true; // the notice (js/ai/ai-writer.js); its changes are a review list already
      st.msgs.push(msg); MSG.set(msg, p);
    } catch (e) { st.error = errMsg(e); }
    st.busy = false; try { if (W.W10A && W10A.persist) W10A.persist(); } catch (e) { /* not saved */ }
    C.render(); return p;
  }
  AFTER.push(m => {
    if (!m || m.kind !== "afa-chat" || !A()) return; const st = A().chat.st;
    const idx = st.msgs.map((x, i) => (x.role === "assistant" ? i : -1)).filter(i => i >= 0);
    $$(".afa-chat-log .afa-msg.assistant:not(.muted)").forEach((el, k) => { const p = MSG.get(st.msgs[idx[k]]); if (p && !el.querySelector(".aib-plan")) el.insertAdjacentHTML("beforeend", planHTML(p)); });
  });

  /* ---------- starter space ---------- */
  const FMT = ["text", "number", "date", "checkbox", "url", "email"];
  const emoji = v => { const s = String(v || "").trim(); return /^\p{Extended_Pictographic}/u.test(s) ? [...s].slice(0, 2).join("") : "📄"; };
  /** The model's starter-space answer (types, properties, objects, projects, tasks, pages) → {ops, skipped}: sanitised, capped and linked by ref. */
  function starterOps(r) {
    r = r && typeof r === "object" ? r : {}; const ops = []; let skipped = 0; const name = line(r.name, 120) || L("st", "Starter space (AI)");
    const R = (v, p) => p + ":" + line(v, 40);
    arr(r.props).slice(0, 8).forEach(x => { const n = x && line(x.name, 120); if (!n || !x.ref) { skipped++; return; } ops.push({ k: "prop.create", ref: R(x.ref, "pr"), f: { name: n, ptype: FMT.includes(x.format) ? x.format : "text" } }); });
    const props = new Set(ops.map(o => o.ref));
    arr(r.types).slice(0, 5).forEach(x => { const n = x && line(x.name, 80); if (!n || !x.ref) { skipped++; return; } ops.push({ k: "type.create", ref: R(x.ref, "ty"), f: { name: n, plural: line(x.plural, 80), icon: emoji(x.icon), layout: x.layout === "task" ? "task" : "basic" }, props: arr(x.props).map(v => R(v, "pr")).filter(v => props.has(v)) }); });
    const types = new Set(ops.filter(o => o.k === "type.create").map(o => o.ref));
    ops.push({ k: "page.create", ref: "home", f: { title: name, body: str(r.summary, 4000) } });
    arr(r.objects).slice(0, 20).forEach(x => {
      const ty = x && R(x.type, "ty"), t = x && line(x.title, 300); if (!t || !types.has(ty)) { skipped++; return; }
      const vals = {}; Object.entries(x.values && typeof x.values === "object" ? x.values : {}).slice(0, 12).forEach(([k, v]) => { const pr = R(k, "pr"); if (props.has(pr) && ["string", "number", "boolean"].includes(typeof v)) vals[pr] = typeof v === "string" ? v.slice(0, 500) : v; });
      ops.push({ k: "obj.create", typeRef: ty, parentRef: "home", f: { title: t, body: str(x.body, 4000) }, vals });
    });
    arr(r.projects).slice(0, 4).forEach((x, i) => {
      const n = x && line(x.name, 200); if (!n) { skipped++; return; } const ref = "pj:" + i; ops.push({ k: "project.create", ref, f: { name: n, notes: str(x.notes, 2000) } });
      arr(x.tasks).slice(0, 8).forEach(t => { const tt = t && line(t.title, 300); if (tt) ops.push({ k: "task.create", projectRef: ref, f: Object.assign({ title: tt }, date(t.due) ? { due: t.due } : {}) }); });
    });
    arr(r.pages).slice(0, 5).forEach(x => { const t = x && line(x.title, 300); if (t) ops.push({ k: "page.create", parentRef: "home", f: { title: t, body: str(x.body, 8000) } }); });
    return { ops, skipped, name };
  }
  /** The starter-space prompt for a description d (the JSON shape asked for). */
  const STARTER = d => `Draft a starter space in Trellis (a workspace of typed objects, projects, tasks and pages, like Anytype) for the description below. Keep it small: 2 to 4 object types, up to 6 properties, 2 or 3 sample objects per type, 1 or 2 projects with 2 to 5 tasks, 1 or 2 pages. Write in the description's language. Today is ${today()}. Reply with only JSON:
{"name": string, "summary": string (a short Markdown paragraph), "props": [{"ref": string, "name": string, "format": "text"|"number"|"date"|"checkbox"|"url"|"email"}], "types": [{"ref": string, "name": string, "plural": string, "icon": one emoji, "layout": "basic"|"task", "props": [prop refs]}], "objects": [{"type": type ref, "title": string, "body": Markdown, "values": {prop ref: value}}], "projects": [{"name": string, "notes": string, "tasks": [{"title": string, "due": "YYYY-MM-DD"|null}]}], "pages": [{"title": string, "body": Markdown}]}

Description:
"""
${d}
"""`;
  /** Open the Starter space dialog (a description box; the result is a reviewable plan). */
  function starter() {
    openModal(`<h2>${esc(L("st", "Starter space (AI)"))}</h2><p class="sub">${esc(L("stSub", "Describe it briefly. You review everything first; Undo removes it all."))}</p>
      <form class="stack" data-form="aib-st"><textarea class="ctl" name="d" rows="3" maxlength="2000" required aria-label="${esc(L("st", "Starter space (AI)"))}" placeholder="${esc(L("stPh", "A book club: books, authors, meetings"))}"></textarea>
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${ic("spark")}${esc(LX("afa.generate", "Generate"))}</button></div></form><div class="aib-st-out" aria-live="polite"></div>`);
  }
  ACT["form:aib-st"] = async f => {
    const d = f.d.value.trim(); const out = document.querySelector("#modalWrap .aib-st-out"); if (!d || !out) return;
    const btn = f.querySelector("button.primary"); btn.disabled = true; out.innerHTML = `<p class="muted" role="status">${esc(LX("afa.thinking", "Thinking…"))}</p>`;
    try {
      const r = await askJSON(STARTER(d)); const { ops, skipped, name } = starterOps(r);
      const p = plan(ops, skipped, { applyLabel: LX("edg.create", "Create"), name }); T.starter = p;
      if (out.isConnected) out.innerHTML = `<h3>${esc(name)}</h3>${planHTML(p)}`;
    } catch (e) { if (out.isConnected) out.innerHTML = `<p class="afa-err" role="alert">${esc(errMsg(e))}</p>`; }
    if (btn.isConnected) btn.disabled = false;
  };

  addStyle(`
.aib-mode{margin:2px 0 6px;font-size:13px}
.aib-plan{margin-top:8px;padding-top:8px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:6px}
.aib-msg{margin:0;font-size:13px}
.aib-ops{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:50vh;overflow:auto}
.aib-ops label{display:flex;gap:8px;align-items:flex-start;font-size:13px;overflow-wrap:anywhere;cursor:pointer}
.aib-ops input{margin-top:3px;flex:none}.aib-ops .aib-err{opacity:.6;text-decoration:line-through}
.aib-st-out h3{margin:12px 0 0;font-size:15px}
`);
  const api = { send, starter, plan, planHTML, apply, undo, norm, starterOps, review, gate, askJSON, plans: PLANS, test: T, line, str, date, errMsg };
  W.AIB = api;
  return api;
})();
