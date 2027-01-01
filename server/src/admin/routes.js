"use strict";
/**
 * The routes of /admin/api: every row says which request it answers, who may use it, and which handler does the work.
 * Access is checked here, before the handler runs; a request no row matches is refused like any other without the right
 * session (401, 403), and only a full session learns that the route does not exist (404). Each row also needs an entry in
 * the inbound gate (src/inbound-routes.js; test/admin-routes.test.js checks both ways).
 *
 * Loaded by: src/admin.js. Tests: test/admin-routes.test.js, and the admin suites named in the handler files.
 */
const { HttpError } = require("../trellis");
const { dropTrailingSlash } = require("../http-util");
const { createRouteTable } = require("../route-table");

/* Who may use a route. */
const PUBLIC = "public"; // no session needed
const SIGNED_IN = "signed-in"; // any live session: the handler checks that its stage fits this step of the sign-in
const FULL = "full"; // both sign-in steps done
const ACCOUNT_TAB = "account-tab"; // a full session, or the limited one a recovery code gives

/** What a session that is not full is told to do first: stage → [message, code]. */
const FIRST = {
  enrol: ["set up your authenticator app or a passkey first", "enrol_required"],
  pkenrol: ["this server requires a passkey or security key: add one first", "passkey_required"],
  recovery: ["you signed in with a recovery code: only the Account tab works until you sign in with a passkey", "recovery_limited"],
};

/** The rows. signIn, factors, operators, libraries: the handlers of those files; ha: whether this server has a standby setup. */
const adminRoutes = ({ signIn, factors, operators, libraries, ha }) => [
  { on: "* state", access: PUBLIC, run: signIn.state },
  { on: "POST bootstrap", access: PUBLIC, run: signIn.bootstrap },
  { on: "POST login", access: PUBLIC, run: signIn.password },
  { on: "POST login/mfa", access: SIGNED_IN, run: signIn.code },
  { on: "POST login/passkey", access: SIGNED_IN, run: signIn.passkey },
  { on: "POST logout", access: SIGNED_IN, run: signIn.signOut },

  { on: "POST webauthn/auth/options", access: SIGNED_IN, run: factors.passkeyChallenge },
  { on: "POST webauthn/register/options", access: SIGNED_IN, run: factors.startPasskey },
  { on: "POST webauthn/register/verify", access: SIGNED_IN, run: factors.addPasskey },
  { on: "POST totp/new", access: SIGNED_IN, run: factors.startTotp },
  { on: "POST totp/confirm", access: SIGNED_IN, run: factors.confirmTotp },
  { on: "GET passkeys", access: ACCOUNT_TAB, run: factors.listPasskeys },
  { on: "PATCH passkeys/:id", access: ACCOUNT_TAB, run: factors.renamePasskey },
  { on: "DELETE passkeys/:id", access: ACCOUNT_TAB, run: factors.removePasskey },
  { on: "POST recovery-codes", access: FULL, run: factors.recoveryCodes },

  { on: "GET sessions", access: FULL, run: operators.listSessions },
  { on: "DELETE sessions/:id", access: FULL, run: operators.endSession },
  { on: "GET admins", access: ACCOUNT_TAB, run: operators.listAdmins },
  { on: "POST admins", access: FULL, run: operators.addAdmin },
  { on: "DELETE admins/:id", access: FULL, run: operators.removeAdmin },
  { on: "POST admins/:id/policy", access: FULL, run: operators.setAdminPolicy },
  { on: "GET settings", access: FULL, run: operators.serverPolicy },
  { on: "PUT|POST settings", access: FULL, run: operators.setServerPolicy },
  { on: "GET audit", access: FULL, run: operators.readAudit },
  { on: "GET audit/verify", access: FULL, run: operators.verifyAudit },
  { on: "GET features", access: FULL, run: operators.features },
  ...(ha ? [
    { on: "GET ha", access: FULL, run: operators.standby },
    { on: "POST ha/promote", access: FULL, run: operators.promote },
  ] : []),

  { on: "GET libraries", access: FULL, run: libraries.listLibraries },
  { on: "GET libraries/:id", access: FULL, run: libraries.showLibrary },
  { on: "POST libraries/:id/setup-key", access: FULL, run: libraries.rotateSetupKey },
  { on: "DELETE libraries/:id/tokens/:kind/:tid", access: FULL, run: libraries.revokeToken },
  { on: "DELETE libraries/:id/devices/:did", access: FULL, run: libraries.removeDevice },
  { on: "GET devices", access: FULL, run: libraries.listDevices },
  { on: "GET spaces", access: FULL, run: libraries.listSpaces },
  { on: "GET accounts", access: FULL, run: libraries.listAccounts },
  { on: "GET accounts/:id", access: FULL, run: libraries.showAccount },
  { on: "POST accounts/:id/delete", access: FULL, run: libraries.deleteAccount },
  { on: "POST accounts/:id/delete/cancel", access: FULL, run: libraries.keepAccount },
];

/** Why a session may not use a route of this access (access: undefined when no route matched) → null | [status, message, code]. */
function refusal(access, sess) {
  if (access === PUBLIC) return null;
  if (!sess) return [401, "sign in first", "signed_out"];
  const stage = sess.s.stage;
  if (access === SIGNED_IN || stage === "full" || (access === ACCOUNT_TAB && stage === "recovery")) return null;
  return [403, ...(FIRST[stage] || ["enter your code first", "mfa_required"])];
}

/** parts: see adminRoutes; current(req), checkWrite(req, sess): src/admin/sessions.js → answer(req, res, url, io). */
function createAdminApi(parts, { current, checkWrite }) {
  const table = createRouteTable(adminRoutes(parts));
  /** Answer a request under /admin/api/. */
  return async function answer(req, res, url, { readJson, send }) {
    const hit = table.find(req.method, dropTrailingSlash(url.pathname).split("/").slice(3));
    const sess = await current(req);
    const no = refusal(hit ? hit.route.access : undefined, sess);
    if (no) return send(res, no[0], { error: no[1], code: no[2] });
    if (!hit) throw new HttpError(404, "not found");
    /** The request's JSON body, after the checks of a state-changing request. */
    const body = async (limit = 16 * 1024) => { checkWrite(req, sess); return readJson(req, limit); };
    return hit.route.run({ req, res, send, body, sess, me: sess && sess.admin, stage: sess && sess.s.stage, params: hit.params, q: Object.fromEntries(url.searchParams) });
  };
}

module.exports = { createAdminApi, adminRoutes, refusal };
