"use strict";
/**
 * OmniProject broker HTTP binding (v1 payloads, v2 transport security) served from
 * POST /broker/<brokerSecret>. Point OmniProject's BROKER_URL at that URL.
 *
 * Wire: body {action, payload, source, origin, idempotencyKey} (or the PSK-sealed
 * {v:2, enc:"p2.…"}), reply {success, data, message}; errors are HTTP status codes
 * (404 not_found, 409 conflict with the current row as body, 400 bad_request,
 * 401 unauthorized, 501 not implemented). See docs: BROKER-HTTP-BINDING.md.
 *
 * Trellis -> OmniProject mapping (also documented in README):
 *  projects            -> Project rows; tasks without a project live in the virtual
 *                         project "trellis-no-project".
 *  tasks               -> Issue rows; `version` = task.updatedAt (epoch ms), the
 *                         optimistic-concurrency token checked against expectedVersion.
 *  status              -> canonical work status (backlog/todo/in_progress/in_review/done/cancelled),
 *                         plus `gtdStatus` (inbox/next/waiting/scheduled/someday/done/dropped)
 *                         and `nativeStatus` (the Trellis value, verbatim).
 *  priority 0..5       -> none/low/medium/high/urgent/urgent (+ `priorityLevel` 0..5).
 */
const crypto = require("node:crypto");
const T = require("./trellis");

const NO_PROJECT = "trellis-no-project";
const PRIO_OUT = ["none", "low", "medium", "high", "urgent", "urgent"];
const PRIO_IN = { none: 0, low: 1, medium: 2, high: 3, urgent: 4 };
const CANON_CLASS = { backlog: "open", todo: "open", in_progress: "active", in_review: "active", done: "done", cancelled: "cancelled" };

class BrokerHttpError extends Error { constructor(status, body) { super(`broker ${status}`); this.status = status; this.body = body; } }

/* ---------------- status / priority vocabulary ---------------- */
function canonicalStatus(t) {
  if (t.cancelled) return "cancelled";
  switch (t.status) {
    case "done": case "archived": return "done";
    case "inbox": case "someday": case "reference": return "backlog";
    case "waiting": return "in_review";
    case "next": return (t.percent > 0 && t.percent < 100) || t.timeSpent > 0 ? "in_progress" : "todo";
    default: return "todo";
  }
}
function gtdStatus(t, today) {
  if (t.cancelled) return "dropped";
  if (t.status === "done" || t.status === "archived") return "done";
  if (t.status === "next" && t.start && t.start.slice(0, 10) > today) return "scheduled";
  if (t.status === "reference") return "someday";
  return t.status;
}
/**
 * Resolve an incoming status (canonical work status, GTD status, or Trellis native)
 * to a Trellis patch. Keeps the current native status when it already maps to the
 * requested canonical one, so a round trip through OmniProject is lossless.
 */
function statusPatch(t, incoming) {
  const s = String(incoming || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!s) return {};
  if (t && canonicalStatus(t) === s) return {};
  switch (s) {
    case "inbox": case "next": case "waiting": case "someday": case "reference": return { status: s, cancelled: false };
    case "archived": return { status: "archived", cancelled: false };
    case "backlog": return { status: "someday", cancelled: false };
    case "todo": case "open": case "new": case "in_progress": case "doing": case "started": case "scheduled": return { status: "next", cancelled: false };
    case "in_review": case "review": case "blocked": return { status: "waiting", cancelled: false };
    case "done": case "closed": case "complete": case "completed": case "resolved": return { status: "done" };
    case "cancelled": case "canceled": case "dropped": case "wontfix": return { status: "archived", cancelled: true };
    default: throw new BrokerHttpError(400, { success: false, message: `unknown status: ${incoming}` });
  }
}
function priorityIn(t, v) {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 5) return v;
  const k = String(v).toLowerCase();
  if (k === "urgent" && t && t.priority === 5) return 5;
  if (Object.hasOwn(PRIO_IN, k)) return PRIO_IN[k];
  throw new BrokerHttpError(400, { success: false, message: `unknown priority: ${v}` });
}
const iso = ms => (typeof ms === "number" && ms > 0 ? new Date(ms).toISOString() : null);
const hours = m => (typeof m === "number" ? Math.round((m / 60) * 100) / 100 : null);

function toIssue(t, s, today) {
  const blocked = t.status === "waiting" || T.Engine.isBlocked(t, s.tasks || {});
  return {
    id: t.id, projectId: t.projectId || NO_PROJECT, title: t.title || "", description: t.notes || null,
    status: canonicalStatus(t), gtdStatus: gtdStatus(t, today), nativeStatus: t.status,
    priority: PRIO_OUT[t.priority || 0] || "none", priorityLevel: t.priority || 0,
    assignee: t.assignee || null, labels: t.tags || [], contexts: t.contexts || [],
    startDate: t.start || null, dueDate: t.due || null,
    estimateHours: hours(t.estimate), loggedHours: hours(t.timeSpent || 0),
    remainingHours: typeof t.estimate === "number" ? Math.max(0, hours(t.estimate - (t.timeSpent || 0))) : null,
    blocked, blockedReason: t.status === "waiting" ? (t.assignee ? `Waiting for ${t.assignee}` : "Waiting") : blocked ? "Blocked by another task" : null,
    percent: t.percent || 0, number: t.num ?? null,
    version: t.updatedAt || t.createdAt || 0,
    createdAt: iso(t.createdAt), updatedAt: iso(t.updatedAt), completedAt: iso(t.completedAt),
    source: "trellis", provenance: "sourced",
  };
}
function projectTasks(s, pid) {
  return Object.values(s.tasks || {}).filter(t => !t.deletedAt && (pid === NO_PROJECT ? !t.projectId : t.projectId === pid));
}
function toProject(p, s) {
  const tasks = projectTasks(s, p.id);
  return {
    id: p.id, name: p.name, identifier: p.identifier || null, description: p.notes || null,
    status: p.status || "active", source: "trellis", programmeId: null, programmeName: null,
    issueCount: tasks.length, completedCount: tasks.filter(T.isDone).length, memberCount: 1,
    startDate: p.start || null, dueDate: p.due || null, color: p.color || null,
    version: p.updatedAt || p.createdAt || 0, updatedAt: iso(p.updatedAt || p.createdAt), provenance: "sourced",
  };
}
function virtualProject(s) {
  return toProject({ id: NO_PROJECT, name: "No project (Inbox and loose tasks)", identifier: "INBOX", notes: "Trellis tasks that are not in a project.", status: "active", updatedAt: 0 }, s);
}

/* ---------------- transport security (PSK seal + v2 signatures) ---------------- */
function createCrypto(psk) {
  const v2key = psk ? Buffer.from(crypto.hkdfSync("sha256", psk, Buffer.from("omniproject/hkdf/v1"), "broker-psk/v2", 32)) : null;
  const v1key = psk ? crypto.createHash("sha256").update(psk).digest() : null;
  const seal = text => {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", v2key, iv);
    const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
    return "p2." + Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64url");
  };
  const open = token => {
    if (!psk || typeof token !== "string") return null;
    const key = token.startsWith("p2.") ? v2key : token.startsWith("p1.") ? v1key : null;
    if (!key) return null;
    try {
      const raw = Buffer.from(token.slice(3), "base64url");
      if (raw.length < 28) return null;
      const d = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
    } catch { return null; }
  };
  const staticKey = (ver = 1) => crypto.createHmac("sha256", psk).update(`broker:v${ver}`).digest("hex");
  const keyFor = bind => bind ? crypto.createHmac("sha256", staticKey(bind.bkver ?? 1)).update(`${bind.sub}\n${bind.smono}\n${bind.salt}`).digest("hex") : staticKey(1);
  const canonical = (req, ts, nonce, bind) => {
    const bindCanon = bind ? [bind.sub, bind.smono, bind.salt, String(bind.bkver ?? "")].join("\x1f") : "";
    const bodyHash = crypto.createHash("sha256").update(req.body).digest("hex");
    return ["v2", "POST", req.action, req.source, req.idempotencyKey, req.origin, String(ts), nonce, bindCanon, bodyHash].join("\n");
  };
  const sign = (req, ts, nonce, bind) => crypto.createHmac("sha256", keyFor(bind)).update(canonical(req, ts, nonce, bind)).digest("hex");
  const seen = new Map();
  const MAX_AGE = 5 * 60000;
  const verify = ({ ts, nonce, sig, req, bind }, now = Date.now()) => {
    const expected = Buffer.from(sign(req, ts, nonce, bind));
    const got = Buffer.from(String(sig));
    if (expected.length !== got.length || !crypto.timingSafeEqual(expected, got)) return "bad-signature";
    if (!Number.isFinite(ts) || Math.abs(now - ts) > MAX_AGE) return "expired";
    for (const [n, t] of seen) if (now - t > MAX_AGE) seen.delete(n);
    if (seen.has(nonce)) return "replay";
    seen.set(nonce, now);
    return "ok";
  };
  const signResponse = (wire, bind) => {
    const ts = Date.now();
    const bodyHash = crypto.createHash("sha256").update(wire).digest("hex");
    return { ts, sig: crypto.createHmac("sha256", keyFor(bind)).update(["v2resp", String(ts), bodyHash].join("\n")).digest("hex") };
  };
  return { enabled: !!psk, seal, open, sign, verify, signResponse, keyFor };
}

/* ---------------- the backend: binding actions over a Trellis snapshot ---------------- */
function createBroker(service, config, clock = () => new Date()) {
  const cx = createCrypto(config.brokerPsk);
  const PROTOCOL = cx.enabled ? { psk: ["p1", "p2"], sig: ["v2"], resp: ["v2"] } : { psk: [], sig: [], resp: [] };
  const CAPABILITIES = { issues: true, scheduling: true, resources: false, financials: false, portfolio: true, baseline: false, blockers: true, history: false, raid: false, quality: false, crm: false, service: false, benefits: false, stakeholders: false, raci: false };

  const read = async ns => (await service.getPlain(ns)).snapshot;
  const today = () => T.Engine.ymd(clock());
  const findProject = (s, pid, { allowVirtual = true } = {}) => {
    if (pid === NO_PROJECT && allowVirtual) return virtualProject(s);
    const p = s.projects && Object.hasOwn(s.projects, pid) ? s.projects[pid] : null;
    return p && !p.deletedAt ? p : null;
  };
  const findTask = (s, pid, iid) => {
    const t = s.tasks && Object.hasOwn(s.tasks, iid) ? s.tasks[iid] : null;
    if (!t || t.deletedAt) return null;
    if (pid && (t.projectId || NO_PROJECT) !== pid) return null;
    return t;
  };

  function issueFields(t, p) {
    const f = {};
    if (p.title !== undefined) f.title = p.title;
    if (p.description !== undefined) f.notes = p.description || "";
    if (p.assignee !== undefined) f.assignee = p.assignee || "";
    if (p.labels !== undefined) f.tags = p.labels;
    if (p.startDate !== undefined) f.start = p.startDate ? String(p.startDate).slice(0, 16) : null;
    if (p.dueDate !== undefined) f.due = p.dueDate ? String(p.dueDate).slice(0, 16) : null;
    if (p.estimateHours !== undefined) f.estimate = p.estimateHours == null ? null : Math.round(p.estimateHours * 60);
    if (p.loggedHours !== undefined && p.loggedHours != null) f.timeSpent = Math.round(p.loggedHours * 60);
    const prio = priorityIn(t, p.priority);
    if (prio !== undefined) f.priority = prio;
    for (const k of ["start", "due"]) if (f[k] && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(f[k])) throw new BrokerHttpError(400, { success: false, message: `invalid ${k} date` });
    return f;
  }
  const clean = f => { try { return T.cleanTaskFields(f); } catch (e) { throw new BrokerHttpError(400, { success: false, message: e.message }); } };

  const actions = {
    async list_projects(ns) { const s = await read(ns); return [virtualProject(s), ...T.listProjects(s).map(p => toProject(p, s))]; },
    async list_issues(ns, pl) {
      const s = await read(ns); const d = today();
      if (!findProject(s, pl.projectId)) return [];
      return projectTasks(s, pl.projectId).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map(t => toIssue(t, s, d));
    },
    async get_issue(ns, pl) { const s = await read(ns); const t = findTask(s, pl.projectId, String(pl.issueId || "")); return t ? toIssue(t, s, today()) : null; },
    async list_project_members(ns) {
      const s = await read(ns);
      return [{ id: "owner", name: "Trellis owner", email: null, access: "write", skills: [], availableHours: null, allocatedHours: null },
        ...((s.settings && s.settings.people) || []).map(p => ({ id: String(p.id), name: p.name || null, email: null, access: "read" }))];
    },
    async list_task_items(ns, pl) {
      const s = await read(ns); const t = findTask(s, pl.projectId || null, String(pl.taskId || ""));
      if (!t) return [];
      return (t.steps || []).map(st => ({ id: String(st.id), taskId: t.id, kind: "note", content: st.text || "", done: !!st.done, author: null, createdAt: iso(t.createdAt) }));
    },
    async project_summary(ns, pl) {
      const s = await read(ns); const d = today();
      const tasks = projectTasks(s, pl.projectId);
      const byStatus = {}, byPriority = {};
      let done = 0, overdue = 0;
      for (const t of tasks) {
        const cs = canonicalStatus(t); byStatus[cs] = (byStatus[cs] || 0) + 1;
        const pr = PRIO_OUT[t.priority || 0]; byPriority[pr] = (byPriority[pr] || 0) + 1;
        if (cs === "done") done++;
        if (CANON_CLASS[cs] !== "done" && CANON_CLASS[cs] !== "cancelled" && t.due && t.due.slice(0, 10) < d) overdue++;
      }
      return { projectId: String(pl.projectId || ""), total: tasks.length, byStatus, byPriority, completionRate: tasks.length ? Math.round((done / tasks.length) * 1000) / 1000 : 0, overdue };
    },
    async get_project_history() { return []; },
    async get_baseline() { return null; },
    async get_raid() { return []; },
    async get_notifications(ns) {
      const s = await read(ns); const d = today();
      return T.liveTasks(s).filter(t => !T.isDone(t) && t.due && t.due.slice(0, 10) <= d)
        .map(t => ({ id: `due-${t.id}`, title: t.due.slice(0, 10) < d ? `Overdue: ${t.title}` : `Due today: ${t.title}`, issueId: t.id, projectId: t.projectId || NO_PROJECT, at: t.due, provenance: "derived" }));
    },
    async get_portfolio_health(ns) {
      const s = await read(ns); const d = today();
      return [virtualProject(s), ...T.listProjects(s).map(p => toProject(p, s))].map(p => {
        const open = projectTasks(s, p.id).filter(t => !T.isDone(t));
        const overdue = open.filter(t => t.due && t.due.slice(0, 10) < d);
        const late = overdue.reduce((m, t) => Math.max(m, Math.round((Date.parse(d) - Date.parse(t.due.slice(0, 10))) / 864e5)), 0);
        const blockers = open.filter(t => t.status === "waiting" || T.Engine.isBlocked(t, s.tasks || {})).length;
        return { projectId: p.id, projectName: p.name, ragStatus: overdue.length === 0 ? "GREEN" : late > 7 ? "RED" : "AMBER", scheduleVarianceDays: late, budgetVariancePercentage: 0, activeBlockersCount: blockers };
      });
    },
    async get_resource_capacity() { return []; },
    async get_project_financials(ns, pl) { return { projectId: String(pl.projectId || ""), currency: null, budget: null, actualCost: null, earnedValue: null, committed: null, provenance: "sourced" }; },
    async get_capabilities() { return Object.assign({}, CAPABILITIES, { protocol: PROTOCOL }); },
    async get_fx_rates() { return { base: "USD", rates: { USD: 1 }, provenance: "sample", asOf: clock().toISOString() }; },
    async replay() { return []; },
    async list_activity(ns) {
      const s = await read(ns);
      return Object.values(s.tasks || {}).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 50)
        .map(t => ({ id: `act-${t.id}-${t.updatedAt || 0}`, at: iso(t.updatedAt), kind: t.deletedAt ? "deleted" : T.isDone(t) ? "completed" : "updated", issueId: t.id, projectId: t.projectId || NO_PROJECT, title: t.title, provenance: "sourced" }));
    },
    async create_project(ns, pl) {
      if (typeof pl.name !== "string" || !pl.name.trim()) throw new BrokerHttpError(400, { success: false, message: "name is required" });
      return service.mutate(ns, (s, now) => {
        const f = { name: pl.name.trim() };
        if (pl.identifier) f.identifier = String(pl.identifier).slice(0, 20);
        if (pl.description) f.notes = String(pl.description);
        if (pl.status) f.status = String(pl.status).slice(0, 40);
        const p = T.createProject(s, f, now);
        if (pl.omniInstanceId) p.omniInstanceId = String(pl.omniInstanceId);
        return toProject(p, s);
      });
    },
    async update_project(ns, pl) {
      return service.mutate(ns, (s, now) => {
        const p = findProject(s, String(pl.projectId || ""), { allowVirtual: false });
        if (!p) throw new BrokerHttpError(404, { success: false, message: "project not found" });
        if (pl.expectedVersion != null && pl.expectedVersion !== (p.updatedAt || p.createdAt || 0)) throw new BrokerHttpError(409, toProject(p, s));
        const f = {};
        if (pl.name !== undefined) f.name = pl.name;
        if (pl.identifier !== undefined) f.identifier = pl.identifier || "";
        if (pl.description !== undefined) f.notes = pl.description || "";
        if (pl.status !== undefined && pl.status !== null) f.status = pl.status;
        try { T.patchProject(s, p.id, f, now); } catch (e) { throw new BrokerHttpError(400, { success: false, message: e.message }); }
        return toProject(p, s);
      });
    },
    async create_issue(ns, pl) {
      if (typeof pl.title !== "string" || !pl.title.trim()) throw new BrokerHttpError(400, { success: false, message: "title is required" });
      return service.mutate(ns, (s, now) => {
        const pid = String(pl.projectId || "");
        if (!findProject(s, pid)) throw new BrokerHttpError(404, { success: false, message: "project not found" });
        const f = clean(Object.assign(issueFields(null, pl), statusPatch(null, pl.status || "inbox")));
        f.projectId = pid === NO_PROJECT ? null : pid;
        const done = f.status === "done"; if (done) f.status = "next";
        const t = T.createTask(s, f, now, { explicitStatus: true, by: "omniproject" });
        if (done) T.completeTask(s, t.id, now);
        return toIssue(s.tasks[t.id], s, today());
      });
    },
    async update_issue(ns, pl) {
      return service.mutate(ns, (s, now) => {
        const t = findTask(s, String(pl.projectId || ""), String(pl.issueId || ""));
        if (!t) throw new BrokerHttpError(404, { success: false, message: "issue not found" });
        if (pl.expectedVersion != null && pl.expectedVersion !== (t.updatedAt || t.createdAt || 0)) throw new BrokerHttpError(409, toIssue(t, s, today()));
        const f = clean(Object.assign(issueFields(t, pl), pl.status !== undefined ? statusPatch(t, pl.status) : {}));
        // Guarantee a strictly increasing version even for two writes in the same millisecond.
        const before = t.updatedAt || 0;
        try { T.patchTask(s, t.id, f, now); } catch (e) { throw new BrokerHttpError(e.status === 404 ? 404 : 400, { success: false, message: e.message }); }
        if (t.updatedAt <= before) t.updatedAt = before + 1;
        return toIssue(t, s, today());
      });
    },
    async delete_issue(ns, pl) {
      return service.mutate(ns, (s, now) => {
        const t = findTask(s, String(pl.projectId || ""), String(pl.issueId || ""));
        if (t) T.deleteTask(s, t.id, now);
        return null;
      });
    },
    async create_task_item(ns, pl) {
      return service.mutate(ns, (s, now) => {
        const t = findTask(s, pl.projectId ? String(pl.projectId) : null, String(pl.taskId || ""));
        if (!t) throw new BrokerHttpError(404, { success: false, message: "task not found" });
        const step = { id: T.newId(), text: String(pl.content || "").slice(0, 2000), done: false };
        t.steps = (t.steps || []).concat([step]);
        t.updatedAt = now.getTime();
        return { id: step.id, taskId: t.id, kind: "note", content: step.text, author: null, createdAt: now.toISOString() };
      });
    },
  };
  const READ_ONLY = new Set(["get_capabilities", "list_projects", "list_issues", "list_activity", "get_resource_capacity", "get_project_financials", "get_portfolio_health", "get_project_history", "get_baseline", "get_raid", "get_notifications"]);

  const hdr = (h, k) => { const v = h[k]; return Array.isArray(v) ? v[0] : v; };

  /** @returns {Promise<{status:number, wire:string, headers:object}>} */
  async function handle(ns, rawBody, headers) {
    let encrypted = false, sealedBind;
    const reply = (status, body, bind) => {
      const text = JSON.stringify(body);
      const wire = encrypted ? JSON.stringify({ v: 2, enc: cx.seal(text) }) : text;
      const h = { "Content-Type": "application/json", "X-OmniProject-Origin": "omniproject" };
      if (cx.enabled) { const rs = cx.signResponse(wire, bind); h["X-Omni-Resp-Sig"] = rs.sig; h["X-Omni-Resp-Ts"] = String(rs.ts); }
      return { status, wire, headers: h };
    };
    let body;
    try {
      body = rawBody ? JSON.parse(rawBody, (k, v) => (k === "__proto__" || k === "constructor" ? undefined : v)) : {};
      if (body && typeof body.enc === "string") {
        const opened = cx.open(body.enc);
        if (opened === null) return reply(400, { success: false, message: "bad PSK envelope" });
        body = JSON.parse(opened, (k, v) => (k === "__proto__" || k === "constructor" ? undefined : v));
        encrypted = true;
        if (body.__bind && typeof body.__bind === "object") sealedBind = body.__bind;
        delete body.__bind;
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("not an object");
    } catch { return reply(400, { success: false, message: "invalid JSON" }); }

    const action = String(hdr(headers, "x-omniproject-action") || body.action || "");
    const payload = body.payload && typeof body.payload === "object" && !Array.isArray(body.payload) ? body.payload : {};
    const headerBind = (() => {
      const sub = hdr(headers, "x-omni-bind-sub");
      if (!sub) return undefined;
      const kver = hdr(headers, "x-omni-bind-kver");
      return { sub, smono: hdr(headers, "x-omni-bind-mono") ?? "", salt: hdr(headers, "x-omni-bind-salt") ?? "", bkver: kver ? Number(kver) : undefined };
    })();
    const bind = encrypted ? sealedBind : headerBind;

    if (body.verify === true || payload.verify === true) {
      return reply(200, { success: true, data: { action, verified: true, readOnly: READ_ONLY.has(action) }, message: "verify ok" }, bind);
    }
    const sig = hdr(headers, "x-omni-sig");
    if (sig && cx.enabled) {
      const req = {
        action: encrypted ? String(body.action ?? "") : (hdr(headers, "x-omniproject-action") ?? String(body.action ?? "")),
        source: encrypted ? String(body.source ?? "") : (hdr(headers, "x-omniproject-source") ?? ""),
        idempotencyKey: encrypted ? String(body.idempotencyKey ?? "") : (hdr(headers, "x-omniproject-idempotency-key") ?? ""),
        origin: encrypted ? String(body.origin ?? "") : (hdr(headers, "x-omniproject-origin") ?? ""),
        body: rawBody,
      };
      const verdict = cx.verify({ ts: Number(hdr(headers, "x-omni-ts")), nonce: hdr(headers, "x-omni-nonce") ?? "", sig, req, bind });
      if (verdict !== "ok") return reply(401, { success: false, message: `signature ${verdict}` });
    } else if (config.brokerRequireSig) {
      return reply(401, { success: false, message: cx.enabled ? "missing request signature" : "signatures required but TRELLIS_SYNC_BROKER_PSK is not set" });
    }

    const handler = Object.hasOwn(actions, action) ? actions[action] : null;
    const KNOWN_UNSUPPORTED = ["create_raid_entry", "list_task_comments", "add_task_comment", "list_task_attachments", "add_task_attachment"];
    if (!handler) {
      if (KNOWN_UNSUPPORTED.includes(action)) return reply(501, { success: false, message: `${action} is not supported by Trellis` });
      return reply(400, { success: false, message: `unknown action: ${action}` });
    }
    try {
      const data = await handler(ns, payload);
      return reply(200, { success: true, data: data === undefined ? null : data, message: null }, bind);
    } catch (e) {
      if (e instanceof BrokerHttpError) return reply(e.status, e.body ?? { success: false, message: "error" });
      if (e && e.status && e.status < 500) return reply(e.status, { success: false, message: e.message });
      throw e;
    }
  }

  return { handle, actions, crypto: cx, NO_PROJECT };
}

module.exports = { createBroker, createCrypto, canonicalStatus, gtdStatus, statusPatch, NO_PROJECT };
