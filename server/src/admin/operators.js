"use strict";
/**
 * The administrators and the server itself: sessions, administrator accounts, the sign-in policy, the audit log, the warm
 * standby, and which optional consoles the page shows. Each handler answers one row of src/admin/routes.js.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-refusals.test.js, test/admin-consoles.test.js,
 * test/audit-log.test.js, test/ha-fence.test.js.
 */
const { HttpError } = require("../trellis");
const AuditLog = require("../audit-log");
const { NAME_RE, hashPassword, checkNewPassword, newAdmin, byName, hasMfa, totpOn, passkeysOf } = require("./account-file");

/** core: what src/admin.js shares with its parts; getAccounts(): the hosted-accounts module or null → the handlers. */
function createOperators({ config, ha, serverKey, audit, dir, iso, load, edit, prune, checkWrite, sessView, policyView, getAccounts }) {
  /** GET sessions: every administrator's live sessions. */
  function listSessions({ res, send, sess }) {
    const j = load(); prune(j);
    return send(res, 200, { sessions: Object.entries(j.sessions).map(([h, s]) => Object.assign(sessView(s, h === sess.h), { admin: (j.admins[s.adminId] || {}).name })) });
  }

  /** DELETE sessions/:id: end a session of any administrator. */
  async function endSession({ req, res, send, sess, params }) {
    checkWrite(req, sess);
    const gone = await edit(j => { const e = Object.entries(j.sessions).find(([, s]) => s.id === params.id); if (!e) return null; delete j.sessions[e[0]]; return e[1]; });
    if (!gone) throw new HttpError(404, "no such session");
    audit("admin.session-revoke", { target: "session:" + params.id + " admin:" + gone.adminId });
    return send(res, 200, { ok: true });
  }

  /** One administrator as the list shows them (no secrets). */
  const adminView = (a, me) => ({
    id: a.id, name: a.name, createdAt: a.createdAt, mfa: hasMfa(a), totp: totpOn(a), passkeys: passkeysOf(a).length,
    requirePhishingResistant: !!a.requirePr, oidc: (a.oidc || []).length > 0, password: !!a.pw,
    recoveryLeft: (a.recovery || []).filter(x => !x.usedAt).length, you: a.id === me.id,
  });
  /** GET admins: the administrators and the sign-in policy. */
  function listAdmins({ res, send, me }) {
    const j = load();
    return send(res, 200, { admins: Object.values(j.admins).map(a => adminView(a, me)), policy: policyView(j) });
  }

  /** POST admins: a new administrator. */
  async function addAdmin({ res, send, body }) {
    const b = await body(); const name = String(b.name || "").trim();
    if (!NAME_RE.test(name)) throw new HttpError(400, "the name may use letters, digits and . _ @ + - (1 to 64)", { code: "bad_name" });
    checkNewPassword(b.password); const pw = hashPassword(b.password);
    const a = await edit(j => { if (byName(j, name)) throw new HttpError(409, "that name is taken", { code: "name_taken" }); const x = newAdmin(name, pw); j.admins[x.id] = x; return x; });
    audit("admin.create", { target: "admin:" + a.id, name, via: "admin" });
    return send(res, 201, { id: a.id, name });
  }

  /** DELETE admins/:id: remove another administrator. */
  async function removeAdmin({ req, res, send, sess, me, params }) {
    checkWrite(req, sess);
    if (params.id === me.id) throw new HttpError(409, "you cannot remove yourself", { code: "self" });
    const gone = await edit(j => { const a = j.admins[params.id]; if (!a) return null; delete j.admins[params.id]; prune(j); return a; });
    if (!gone) throw new HttpError(404, "no such administrator");
    audit("admin.delete", { target: "admin:" + gone.id, name: gone.name });
    return send(res, 200, { ok: true });
  }

  /** POST admins/:id/policy: one administrator's own phishing-resistant requirement. */
  async function setAdminPolicy({ res, send, body, params }) {
    const b = await body(); if (typeof b.requirePhishingResistant !== "boolean") throw new HttpError(400, "send {requirePhishingResistant: true | false}", { code: "bad_request" });
    const a = await edit(j => { const x = j.admins[params.id]; if (x) { if (b.requirePhishingResistant) x.requirePr = true; else delete x.requirePr; } return x; });
    if (!a) throw new HttpError(404, "no such administrator");
    audit("admin.policy", { target: "admin:" + a.id, setting: "require-phishing-resistant", value: b.requirePhishingResistant, scope: "admin" });
    return send(res, 200, { ok: true });
  }

  /** GET settings: the server-wide sign-in policy. */
  const serverPolicy = ({ res, send }) => send(res, 200, policyView(load()));

  /** PUT or POST settings: the server-wide phishing-resistant requirement (the host's variable wins). */
  async function setServerPolicy({ res, send, body, me }) {
    const b = await body(); if (typeof b.requirePhishingResistant !== "boolean") throw new HttpError(400, "send {requirePhishingResistant: true | false}", { code: "bad_request" });
    const j = await edit(x => { x.settings.requirePhishingResistant = b.requirePhishingResistant; x.settings.changedAt = iso(); x.settings.changedBy = me.id; return x; });
    audit("admin.policy", { setting: "require-phishing-resistant", value: b.requirePhishingResistant, scope: "server" });
    return send(res, 200, policyView(j));
  }

  /** GET audit: the audit log's entries (filters: src/audit-log.js read). */
  const readAudit = ({ res, send, q }) => send(res, 200, { entries: AuditLog.read(dir, q) });
  /** GET audit/verify: whether the log's hash chain holds. */
  const verifyAudit = ({ res, send }) => send(res, 200, AuditLog.verify(dir));

  /** GET ha: the warm standby's role, epoch, lag and alerts (src/ha.js). */
  const standby = ({ res, send }) => send(res, 200, ha.view());

  /** POST ha/promote: make a standby or a fenced server the primary. */
  async function promote({ res, send, body, me }) {
    const b = await body(); if (b.confirm !== true) throw new HttpError(400, "send {confirm: true}: this server becomes the primary and the old primary must stay down", { code: "confirm" });
    if (ha.role() === "primary") throw new HttpError(409, "this server is already the primary", { code: "already_primary" });
    const r = await ha.promote("admin:" + me.id); // audited ha.promote (the session moves into _admin.json)
    return send(res, 200, { ok: true, epoch: r.epoch, role: "primary" });
  }

  /** The identity fingerprint devices pin (docs/SECURITY-MODEL.md 5h), or null without a server key. */
  const serverKeyView = () => (serverKey && serverKey.get() ? { kid: serverKey.kid(), fingerprint: serverKey.fingerprint(), proofPolicy: config.requireProof || "enrolled" } : null);
  /** GET features: which optional consoles the page shows (src/admin-page.js). The Cluster tab is a control node's: its
   *  embedded admin app (src/cluster/control.js controlAdminApp) sets config.clusterControl, and the control node answers
   *  /admin/api/cluster/… itself. */
  const features = ({ res, send }) => send(res, 200, {
    accounts: !!getAccounts(),
    billing: !!(getAccounts() && config.billing),
    abuse: !!config.abuse,
    reports: !!(config.abuseReports && config.publish !== false),
    status: !!config.statusPage,
    statusPath: config.statusPage ? config.statusPath : null,
    cluster: !!config.clusterControl,
    serverKey: serverKeyView(),
  });

  return { listSessions, endSession, listAdmins, addAdmin, removeAdmin, setAdminPolicy, serverPolicy, setServerPolicy, readAudit, verifyAudit, standby, promote, features };
}

module.exports = { createOperators };
