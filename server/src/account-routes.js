"use strict";
/**
 * The routes of /account/api (hosted accounts; src/accounts.js describes them): each row of the table says which request it
 * answers, whether it needs a signed-in account, and which handler does the work. Organisations (src/account-orgs.js), the
 * account's devices and the parts other modules add (extend) answer their own trees after the same session check. Each
 * row also needs an entry in the inbound gate (src/inbound-routes.js; test/account-routes.test.js checks it).
 *
 * Loaded by: src/accounts.js. Tests: test/account-routes.test.js, test/accounts*.test.js.
 */
const { HttpError, dropTrailingSlash } = require("./http-util");
const WA = require("./webauthn");
const U = require("./account-util");
const G = require("./account-gdpr");
const { createRouteTable } = require("./route-table");

const PASSKEYS_MAX = 10;

/* Who may use a route. */
const PUBLIC = "public"; // no session: the handler reads its body with pub()
const MAYBE = "maybe"; // a session if there is one
const SIGNED_IN = "signed-in";

/** The rows. h: the handlers of createAccountRoutes. */
const accountRoutes = h => [
  { on: "* info", access: PUBLIC, run: h.info },
  { on: "POST signup", access: PUBLIC, run: h.signup },
  { on: "POST verify", access: PUBLIC, run: h.verify },
  { on: "POST signin", access: PUBLIC, run: h.signin },
  { on: "POST signin/passkey/options", access: PUBLIC, run: h.passkeyChallenge },
  { on: "POST signin/passkey", access: PUBLIC, run: h.passkeySignin },
  { on: "POST reset-request", access: PUBLIC, run: h.resetRequest },
  { on: "POST reset", access: PUBLIC, run: h.reset },
  { on: "POST signout", access: MAYBE, run: h.signOut },

  { on: "GET me", access: SIGNED_IN, run: h.me },
  { on: "POST passphrase", access: SIGNED_IN, run: h.changePassphrase },
  { on: "GET sessions", access: SIGNED_IN, run: h.listSessions },
  { on: "DELETE sessions/:id", access: SIGNED_IN, run: h.endSession },
  { on: "POST passkeys/options", access: SIGNED_IN, run: h.startPasskey },
  { on: "POST passkeys", access: SIGNED_IN, run: h.addPasskey },
  { on: "DELETE passkeys/:id", access: SIGNED_IN, run: h.removePasskey },
  { on: "POST export", access: SIGNED_IN, run: h.exportAccount },
  { on: "POST delete", access: SIGNED_IN, run: h.deleteAccount },
  { on: "POST delete/cancel", access: SIGNED_IN, run: h.keepAccount },
];
const NO_OTHER_METHOD = new Set(["sessions", "passkeys"]); // anything else under these is a wrong method (405), not an unknown route

/** core: what src/accounts.js shares; signup, verify, signin, passkeySignin, resetRequest, reset: its public steps
 *  (req, res, body, send); deviceRoute and orgs.route: whole trees; ext: the parts other modules add → {route, handlers}. */
function createAccountRoutes({ config, store, devices, audit, ready, iso, rid, clean, current, remoteSession, presented, needTransport, checkWrite, cookie, appOrigin, editAccount, stepUp, view, sendMail, brand, health, newChallenge, takeChallenge, rpIdOf, originsOf, requireUv, passkeysHere, scheduleDelete, cancelDelete, signup, verify, signin, passkeySignin, resetRequest, reset, deviceRoute, orgs, ext }) {
  /** GET info: what this server offers (and, for an app elsewhere, what works from its address). */
  const info = ({ req, res, send }) => send(res, 200, Object.assign(health(), appOrigin(req) ? { bearer: true, passkeys: passkeysHere(req) } : {}));
  /** A public step of src/accounts.js as a handler; limit: the most bytes its body may have. */
  const step = (fn, limit) => async ({ req, res, send, pub }) => fn(req, res, await pub(limit), send);
  /** POST signin/passkey/options: a fresh challenge for a passkey sign-in. */
  async function passkeyChallenge({ req, res, send, pub }) {
    await pub(1024);
    if (!passkeysHere(req)) throw new HttpError(403, "passkeys can't be used from this app's address", { code: "passkeys_origin" });
    return send(res, 200, { publicKey: { challenge: newChallenge("get", ""), rpId: rpIdOf(req), timeout: 120000, userVerification: config.saasPasskeyUv || "required", allowCredentials: [] } });
  }
  /** POST signout: end the session, if there is one, and clear the cookie. */
  async function signOut({ req, res, send, sess }) {
    if (sess) { checkWrite(req, sess); await store.revokeSecret(sess.ns, "account-session", sess.entry.id); audit("account.signout", { target: "account:" + sess.account.id }); }
    return send(res, 200, { ok: true }, { "Set-Cookie": cookie(req, "", 0) });
  }
  /** GET me: the signed-in account. */
  async function me({ req, res, send, sess }) {
    const t = presented(req);
    return send(res, 200, Object.assign({ csrf: sess.csrf }, t ? { sessionId: U.sessionId(t) } : {}, await view(sess)));
  }
  /** POST passphrase: a new passphrase; every other browser is signed out. */
  async function changePassphrase({ res, send, body, sess }) {
    const b = await body(); await stepUp(sess, { passphrase: b.current });
    const bad = U.passphraseProblem(b.passphrase); if (bad) throw new HttpError(400, bad, { code: "weak_passphrase" });
    const pw = await U.hashPassphrase(b.passphrase);
    await editAccount(sess.ns, a => { a.pw = pw; a.pwChangedAt = iso(); });
    for (const s of await store.listSecrets(sess.ns, "account-session")) if (s.id !== sess.entry.id) await store.revokeSecret(sess.ns, "account-session", s.id);
    audit("account.passphrase", { target: "account:" + sess.account.id });
    sendMail(sess.account.email, `${brand()}: your passphrase was changed`, `The passphrase of your ${brand()} account was changed and your other browsers were signed out. If this wasn't you, reset it at once.\n`, "changed");
    return send(res, 200, { ok: true });
  }
  /** GET sessions: where the account is signed in. */
  function listSessions({ res, send, sess }) {
    const all = store.secretsOf(sess.ns, "account-session").map(([, e]) => ({ id: e.id, label: e.label, createdAt: e.createdAt, lastSeenAt: iso(e.seen || 0), ip: e.ip || null, current: e.id === sess.entry.id }));
    return send(res, 200, { sessions: all });
  }
  /** DELETE sessions/:id. */
  async function endSession({ res, send, body, sess, params }) {
    await body(1024);
    const n = await store.revokeSecret(sess.ns, "account-session", String(params.id).slice(0, 64)); if (!n) throw new HttpError(404, "no such session");
    return send(res, 200, { ok: true });
  }
  /** POST passkeys/options: what the browser needs to make a passkey, with a fresh challenge. */
  async function startPasskey({ req, res, send, body, sess }) {
    const b = await body(); await stepUp(sess, b);
    if (!passkeysHere(req)) throw new HttpError(403, "passkeys can't be added from this app's address", { code: "passkeys_origin" });
    const a = await editAccount(sess.ns, x => { if (!x.webauthnUser) x.webauthnUser = rid(16); return Object.assign({}, x); });
    if (a.passkeys.length >= PASSKEYS_MAX) throw new HttpError(409, `at most ${PASSKEYS_MAX} passkeys`, { code: "passkeys_max" });
    return send(res, 200, { publicKey: { rp: { id: rpIdOf(req), name: brand() }, user: { id: a.webauthnUser, name: a.email, displayName: a.email }, challenge: newChallenge("create", sess.entry.id),
      pubKeyCredParams: [{ type: "public-key", alg: WA.ALGS.ES256 }, { type: "public-key", alg: WA.ALGS.RS256 }], timeout: 120000, attestation: "none",
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: config.saasPasskeyUv || "required" }, excludeCredentials: a.passkeys.map(pk => ({ type: "public-key", id: pk.id })) } }), true;
  }
  /** POST passkeys: check the new passkey and keep it. */
  async function addPasskey({ req, res, send, body, sess }) {
    const b = await body(16384); const cred = b.credential && typeof b.credential === "object" ? b.credential : {};
    const ch = await takeChallenge(cred, "create", sess.entry.id);
    if (!ch) throw new HttpError(400, "start again: the challenge expired or was used", { code: "challenge" });
    let v; try { v = WA.verifyRegistration({ attestationObject: cred.response && cred.response.attestationObject, clientDataJSON: cred.response && cred.response.clientDataJSON, id: cred.rawId || cred.id, challenge: ch, origins: originsOf(req), rpId: rpIdOf(req), requireUv: requireUv() }); }
    catch (e) { if (!(e instanceof WA.WebAuthnError)) throw e; throw new HttpError(400, "that passkey could not be added: " + e.message, { code: "passkey_" + e.code }); }
    const pk = { id: v.credId, name: clean(b.name, 64) || "Passkey", spki: v.spki, alg: v.alg, signCount: v.signCount, uv: v.uv, be: v.be, bs: v.bs, createdAt: iso(), lastUsedAt: null };
    const a = await editAccount(sess.ns, x => { if (x.passkeys.length >= PASSKEYS_MAX) throw new HttpError(409, "too many passkeys", { code: "passkeys_max" }); if (x.passkeys.some(y => y.id === pk.id)) throw new HttpError(409, "that passkey is added already", { code: "passkey_exists" }); x.passkeys.push(pk); return Object.assign({}, x); });
    if (!store.secretsOf(sess.ns, "account-passkey").length) await store.createSecret(sess.ns, "account-passkey", { secret: "tpu_" + a.webauthnUser, extra: { accountId: a.id } });
    audit("account.passkey-add", { target: "account:" + a.id, credential: pk.id.slice(0, 16) });
    return send(res, 201, { ok: true, passkey: { id: pk.id, name: pk.name, createdAt: pk.createdAt } });
  }
  /** DELETE passkeys/:id. */
  async function removePasskey({ res, send, body, sess, params }) {
    await body(1024);
    const a = await editAccount(sess.ns, x => { const n = x.passkeys.length; x.passkeys = x.passkeys.filter(y => y.id !== params.id); if (x.passkeys.length === n) throw new HttpError(404, "no such passkey"); return Object.assign({}, x); });
    if (!a.passkeys.length) await store.revokeSecret(sess.ns, "account-passkey");
    audit("account.passkey-remove", { target: "account:" + a.id });
    return send(res, 200, { ok: true });
  }
  /** POST export: everything kept about the account, as a ZIP file (GDPR). */
  async function exportAccount({ res, body, sess }) {
    const b = await body(); await stepUp(sess, b);
    audit("account.export", { target: "account:" + sess.account.id });
    res.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="trellis-account-${iso().slice(0, 10)}.zip"`, "Cache-Control": "no-store" });
    await G.exportZip({ store, config, ns: sess.ns, account: sess.account, devices, orgs, out: res });
    return res.end();
  }
  /** POST delete: schedule the deletion; it can be cancelled during the grace period. */
  async function deleteAccount({ res, send, body, sess }) {
    const b = await body(); await stepUp(sess, b);
    const a = await scheduleDelete(sess.ns, { by: "account", keepSession: sess.entry.id });
    return send(res, 202, { ok: true, deletion: { requestedAt: a.deletion.requestedAt, purgeAt: a.deletion.purgeAt } });
  }
  /** POST delete/cancel: keep the account after all. */
  async function keepAccount({ res, send, body, sess }) {
    await body(1024);
    if (!sess.account.deletion) throw new HttpError(409, "this account is not being deleted", { code: "not_deleting" });
    await cancelDelete(sess.ns);
    return send(res, 200, { ok: true });
  }

  const handlers = {
    info, signup: step(signup), verify: step(verify), signin: step(signin), passkeyChallenge, passkeySignin: step(passkeySignin, 16384), resetRequest: step(resetRequest), reset: step(reset),
    signOut, me, changePassphrase, listSessions, endSession, startPasskey, addPasskey, removePasskey, exportAccount, deleteAccount, keepAccount,
  };
  const table = createRouteTable(accountRoutes(handlers));

  /** The headers of every answer; for a listed app origin also CORS, never with credentials → that origin, or null. */
  function answerHeaders(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Vary", "Origin");
    const xo = appOrigin(req);
    if (xo) { res.setHeader("Access-Control-Allow-Origin", xo); res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, Retry-After"); } // never Allow-Credentials
    return xo;
  }
  const PREFLIGHT = { "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Trellis-CSRF, X-Trellis-Pow", "Access-Control-Max-Age": "600" };
  /** The trees with their own routes, for a signed-in account: devices, organisations, and what other modules add. */
  async function answerTree(req, res, c) {
    const { part, M, sess, body, send } = c, added = part[0] !== "__proto__" && ext[part[0]];
    if (NO_OTHER_METHOD.has(part[0])) throw new HttpError(405, "method not allowed");
    if (part[0] === "devices") return deviceRoute(req, res, part, M, sess, body, send);
    if (part[0] === "orgs") return orgs.route(req, res, { part, M, sess, body, send });
    if (added && added.route) return added.route(req, res, { part, M, sess, body, send });
    throw new HttpError(404, "not found");
  }
  /** /account/api/… → handled (true) or not ours (false). io: {readJson, send}. */
  async function route(req, res, url, { readJson, send }) {
    const p = dropTrailingSlash(url.pathname) || "/";
    if (p !== "/account/api" && !p.startsWith("/account/api/")) return false;
    await ready;
    const xo = answerHeaders(req, res);
    if (req.method === "OPTIONS") { send(res, 204, null, xo ? PREFLIGHT : {}); return true; }
    const M = req.method, part = p.split("/").slice(3);
    if (part.join("/").length > 300 || part.length > 6) throw new HttpError(404, "not found");
    const hit = table.find(M, part), access = hit ? hit.route.access : SIGNED_IN;
    const pub = async (limit = 8192) => { needTransport(req); checkWrite(req, null); return readJson(req, limit); };
    if (access === PUBLIC) { await hit.route.run({ req, res, send, pub }); return true; }
    // an organisation's routes reach its node, which may not hold the caller's session (a cluster: src/accounts.js)
    const sess = (await current(req)) || (part[0] === "orgs" ? await remoteSession(req) : null);
    if (!sess && access !== MAYBE) throw new HttpError(401, "sign in first", { code: "signed_out" });
    const body = async (limit = 8192) => { checkWrite(req, sess); return readJson(req, limit); };
    if (hit) await hit.route.run({ req, res, send, body, sess, params: hit.params });
    else await answerTree(req, res, { part, M, sess, body, send });
    return true;
  }
  return { route, handlers };
}

module.exports = { createAccountRoutes, accountRoutes };
