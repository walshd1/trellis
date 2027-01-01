"use strict";
/**
 * Administrator sessions (src/admin.js describes them): the token a request presents, opening and ending sessions, the
 * checks of a state-changing request (same origin, JSON, CSRF header), and the answer that hands a new session out.
 * Loaded by: src/admin.js. Tests: test/admin-second-factor.test.js, test/admin-refusals.test.js.
 */
const crypto = require("node:crypto");
const { HttpError } = require("../trellis");
const { cookieValue } = require("../http-util");
const { sha256 } = require("../store");
const { coarseIp, secureRequest, foreignOrigin, hostCookie, setCookie, loopbackRequest, requestContext } = require("../security");
const { rid } = require("./account-file");

const MIN = 60 * 1000, HOUR = 60 * MIN;
const IDLE_MS = 12 * HOUR, ABS_MS = 7 * 24 * HOUR, STAGE_MS = { mfa: 5 * MIN, enrol: 15 * MIN, pkenrol: 15 * MIN, recovery: 30 * MIN };

/** opts: {config, now() (ms), load, edit (admin/account-store.js), publicBase(req), clientIp(req)} → the session functions below. */
function createSessions({ config, now, load, edit, publicBase, clientIp }) {
  const secureReq = req => secureRequest(req, config);
  const loopback = req => loopbackRequest(req, config);
  const cookieName = secure => hostCookie("trellis-admin", secure).name;
  /** Refuse sign-in over plain http to a non-loopback host (unless TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1). */
  function needTransport(req) {
    if (!secureReq(req) && !loopback(req) && !config.adminAllowHttp) throw new HttpError(403, "server administration needs https (set TRELLIS_SYNC_PUBLIC_URL / a TLS proxy, or TRELLIS_SYNC_ADMIN_ALLOW_HTTP=1 on a trusted network)", { code: "https_required" });
  }
  /** The Set-Cookie value for a session token (maxAge seconds; 0 clears it). */
  function cookie(req, token, maxAge) {
    return setCookie("trellis-admin", secureReq(req), token, { maxAge });
  }
  /** The session token a request presents: Authorization: Bearer tads_…, else the admin cookie. → {token, viaCookie} | null. */
  function presented(req) {
    const m = /^Bearer\s+(tads_[A-Za-z0-9_-]{43})\s*$/.exec(req.headers.authorization || "");
    if (m) return { token: m[1], viaCookie: false };
    // only the name this server sets for the request's transport (as src/accounts.js presented): over https the __Host-
    // cookie, which a sibling host or a plain-http page cannot set; an unprefixed one there is ignored, wherever it stands
    const v = cookieValue(req, cookieName(secureReq(req)));
    return /^tads_[A-Za-z0-9_-]{43}$/.test(v) ? { token: v, viaCookie: true } : null;
  }
  /** Drop expired sessions from j. */
  function prune(j) {
    const t = now();
    for (const [h, s] of Object.entries(j.sessions)) if (!Object.hasOwn(j.admins, s.adminId) || s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) delete j.sessions[h];
  }
  /** Start a session of stage for admin a in j → {token, s}. extra: {amr (how it was signed in), idp ({amr, acr} of a
   * single sign-on)}. */
  function openSession(j, a, stage, via, req, extra = {}) {
    prune(j);
    const token = "tads_" + crypto.randomBytes(32).toString("base64url"); const t = now();
    const s = { id: rid(), adminId: a.id, stage, via, amr: extra.amr || [via === "oidc" ? "oidc" : "pwd"], createdAt: t, lastSeenAt: t, expiresAt: t + (stage === "full" ? ABS_MS : STAGE_MS[stage]), ip: coarseIp(clientIp(req)), ua: String(req.headers["user-agent"] || "").slice(0, 120), csrf: rid(24) };
    if (extra.idp) s.idp = extra.idp;
    j.sessions[sha256(token)] = s;
    return { token, s };
  }
  /** The session the request presents, if live → {h, s, admin, viaCookie}; refreshes its last use (written once a minute). */
  async function current(req) {
    // a request the control node forwards for one of its administrators (src/cluster/control.js), checked by the node token
    // (src/cluster/node.js sets req.trellisAdmin only then, and only for the library, device, space, audit, account, billing and
    // feature routes)
    if (req.trellisAdmin) { const c = requestContext.getStore(); if (c) c.actor = "admin:" + req.trellisAdmin.id; return { h: "cluster:" + req.trellisAdmin.id, s: { stage: "full", csrf: "", amr: ["cluster"], via: "cluster" }, admin: { id: req.trellisAdmin.id, name: req.trellisAdmin.name, recovery: [] }, viaCookie: false }; }
    const p = presented(req); if (!p) return null;
    const h = sha256(p.token); let j = load(); const s = j.sessions[h]; const t = now();
    if (!s || !Object.hasOwn(j.admins, s.adminId)) return null;
    if (s.expiresAt <= t || (s.stage === "full" && t - s.lastSeenAt > IDLE_MS)) { await edit(x => { delete x.sessions[h]; }); return null; }
    if (t - s.lastSeenAt > MIN) { await edit(x => { if (x.sessions[h]) x.sessions[h].lastSeenAt = t; }); j = load(); }
    const c = requestContext.getStore(); if (c) c.actor = "admin:" + s.adminId;
    return { h, s: j.sessions[h] || s, admin: j.admins[s.adminId], viaCookie: p.viaCookie };
  }
  /** The request's Origin, when sent, must be this server (login CSRF, cross-site posts). */
  function sameOrigin(req) {
    if (foreignOrigin(req, config, publicBase(req))) throw new HttpError(403, "cross-origin request refused", { code: "csrf" }); // src/security.js: host and scheme
  }
  /** A state-changing request: JSON only, same origin, and for a cookie session the CSRF header. */
  function checkWrite(req, sess) {
    sameOrigin(req);
    if (!/^application\/json\b/i.test(String(req.headers["content-type"] || ""))) throw new HttpError(415, "send application/json", { code: "csrf" });
    if (sess && sess.viaCookie) {
      const got = String(req.headers["x-trellis-csrf"] || "");
      if (!got || got.length !== sess.s.csrf.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(sess.s.csrf))) throw new HttpError(403, "missing or wrong CSRF token", { code: "csrf" });
    }
  }
  /** The public view of a session. */
  const sessView = (s, mine) => ({ id: s.id, stage: s.stage, via: s.via, amr: s.amr || [], idp: s.idp || undefined, createdAt: new Date(s.createdAt).toISOString(), lastSeenAt: new Date(s.lastSeenAt).toISOString(), expiresAt: new Date(Math.min(s.expiresAt, s.stage === "full" ? s.lastSeenAt + IDLE_MS : s.expiresAt)).toISOString(), ip: s.ip, ua: s.ua, current: !!mine });
  /** Answer a new session: cookie (and the token in JSON only when the client asked for a bearer session). */
  function sendSession(req, res, send, status, out, token, s, bearer) {
    const body = Object.assign({ stage: s.stage, csrf: s.csrf, expiresAt: new Date(s.expiresAt).toISOString() }, out, bearer ? { token } : {});
    return send(res, status, body, Object.assign({ "Cache-Control": "no-store" }, bearer ? {} : { "Set-Cookie": cookie(req, token, Math.floor((s.expiresAt - now()) / 1000)) }));
  }
  return { secureReq, needTransport, cookie, prune, openSession, current, checkWrite, sessView, sendSession };
}

module.exports = { createSessions };
