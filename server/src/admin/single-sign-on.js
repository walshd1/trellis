"use strict";
/**
 * Administrator sign-in at an identity provider: GET /admin/oidc/start and /admin/oidc/callback (src/oidc.js does the
 * protocol; this file opens the session and answers the browser). Loaded by: src/admin.js. Tests: test/admin-oidc.test.js,
 * test/admin-oidc-providers.test.js.
 */
const { HttpError } = require("../trellis");
const { dropTrailingSlash, cookieValue, htmlEsc: esc } = require("../http-util");
const { hostCookie, setCookie } = require("../security");
const { amrCheck } = require("../oidc");
const { rid, localFactor, prRequired, newAdmin, byName } = require("./account-file");

/** core: what src/admin.js shares with its parts → {oidcRoute}. */
function createSingleSignOn({ config, oidc, logger, audit, now, edit, publicBase, secureReq, needTransport, cookie, openSession, failIp, ipThrottled, tooMany }) {
  /** The sign-in flow's binding cookie: "__Host-trellis-oidc" over https (Path=/, Secure), "trellis-oidc" over plain http. */
  const oidcCookie = secure => hostCookie("trellis-oidc", secure, "/admin/oidc");
  const oidcSet = (secure, value, maxAge) => setCookie("trellis-oidc", secure, value, { maxAge, sameSite: "Lax", devPath: "/admin/oidc" });
  /** A small HTML answer for the browser (sign-in finished or failed); a same-site link back to /admin. */
  function htmlPage(res, status, title, text, headers = {}) {
    const refresh = status === 200 ? '<meta http-equiv="refresh" content="0;url=/admin">' : "";
    res.writeHead(status, Object.assign({ "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'", "Cache-Control": "no-store" }, headers));
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8">${refresh}<title>${esc(title)}</title></head><body><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/admin">Back to server administration</a></p></body></html>`);
  }
  const redirectUri = req => config.oidcRedirectUrl || dropTrailingSlash(publicBase(req)) + "/admin/oidc/callback";
  /** GET /admin/oidc/start: send the browser to the identity provider. */
  async function start(req, res, send) {
    const secure = secureReq(req);
    if (ipThrottled(req)) return tooMany(res, send, config.rateWindowMs || 60000, "throttled");
    let r;
    try { r = await oidc.start({ redirectUri: redirectUri(req) }); }
    catch (e) { // a misconfigured or unreachable provider: said plainly, logged for the operator
      if (logger) logger.warn("single sign-on could not start", { code: e.code || null, err: String(e && e.message || e).slice(0, 300) });
      return htmlPage(res, 502, "Single sign-on is unavailable", (e.code ? e.message + ` (${e.code})` : "The identity provider could not be reached.") + " Sign in with your name and password instead.");
    }
    res.writeHead(302, { Location: r.url, "Cache-Control": "no-store", "Set-Cookie": oidcSet(secure, r.bind, 600) });
    return res.end();
  }
  /** The single sign-on session for who signed in at the provider (key "iss|sub"), making their administrator record the
   *  first time → {a, created, token, s}, or {refused, a} when the way they signed in there is not accepted here. */
  const openFor = (req, who, key, idp) => edit(j => {
    let a = Object.values(j.admins).find(x => (x.oidc || []).includes(key));
    // how the person signed in at the provider: the configured amr / acr lists always; the phishing-resistant default
    // only when the provider's sign-in stands in for this server's second factor (else step two applies the policy)
    const refused = amrCheck(idp, config, !!config.oidcTrustMfa && prRequired(config, j, a));
    if (refused) return { refused, a };
    if (!a) { const name = (who.email || who.sub).slice(0, 64); a = newAdmin(byName(j, name) ? name + "-" + rid(3) : name, null, { oidc: [key] }); j.admins[a.id] = a; a.created = true; }
    if (config.oidcTrustMfa) a.oidcMfaAt = new Date(now()).toISOString();
    const stage = config.oidcTrustMfa ? "full" : localFactor(a) ? "mfa" : "enrol";
    const created = !!a.created; delete a.created;
    return Object.assign({ a, created }, openSession(j, a, stage, "oidc", req, { amr: ["oidc"].concat(config.oidcTrustMfa ? ["mfa"] : []), idp }));
  });
  /** GET /admin/oidc/callback: the browser comes back from the provider. */
  async function callback(req, res, url) {
    const secure = secureReq(req);
    const clear = { "Set-Cookie": oidcSet(secure, "", 0) };
    if (ipThrottled(req)) return htmlPage(res, 429, "Too many attempts", "Try again later.", clear);
    // only the name set for this transport: over https the __Host- one, which a sibling host or a plain-http page cannot set
    const bind = (/^[A-Za-z0-9_-]{43}$/.exec(cookieValue(req, oidcCookie(secure).name)) || [""])[0];
    if (url.searchParams.get("error")) { audit("admin.signin", { result: "fail", via: "oidc", reason: "provider:" + String(url.searchParams.get("error")).slice(0, 40) }); return htmlPage(res, 403, "Sign-in cancelled", "The identity provider did not sign you in.", clear); }
    let who;
    try { who = await oidc.callback({ state: url.searchParams.get("state"), code: url.searchParams.get("code"), bind }); }
    catch (e) {
      failIp(req); audit("admin.signin", { result: "fail", via: "oidc", reason: e.code || "error" });
      if (logger && !e.code) logger.warn("oidc sign-in failed", { err: String(e && e.message || e).slice(0, 300) });
      return htmlPage(res, e.code === "not_allowed" ? 403 : 400, "Sign-in failed", (e.code ? e.message : "The identity provider could not be reached.") + (e.code ? ` (${e.code})` : ""), clear);
    }
    const key = who.iss + "|" + who.sub;
    const idp = Object.assign({ amr: who.amr || [], acr: who.acr || null }, "sid" in who ? { loa: who.loa || null, iss: who.iss, sub: who.sub, sid: who.sid || null } : {}); // wave Q: the session's provider identity, for back-channel logout
    const r = await openFor(req, who, key, idp);
    if (r.refused) {
      failIp(req); audit("admin.signin", { result: "fail", via: "oidc", reason: r.refused, target: r.a ? "admin:" + r.a.id : "unknown", amr: idp.amr, acr: idp.acr });
      return htmlPage(res, 403, "Sign-in refused", (r.refused === "amr" ? "This server needs you to sign in at the identity provider with a passkey or security key (or the method it is configured to require), and the provider did not report one (amr)." : "The identity provider did not report the required authentication level (acr).") + ` (${r.refused})`, clear);
    }
    if (r.created) audit("admin.create", { target: "admin:" + r.a.id, name: r.a.name, via: "oidc", actor: "oidc" });
    audit("admin.signin", { result: "ok", step: "oidc", via: "oidc", target: "admin:" + r.a.id, actor: "admin:" + r.a.id, next: r.s.stage, amr: idp.amr, acr: idp.acr });
    // a page, not a redirect: the Strict session cookie is then sent on the same-site navigation to /admin
    return htmlPage(res, 200, "Signed in", "Continue to server administration.", { "Set-Cookie": [cookie(req, r.token, Math.floor((r.s.expiresAt - now()) / 1000)), clear["Set-Cookie"]] });
  }
  /** GET /admin/oidc/start and /admin/oidc/callback. */
  async function oidcRoute(req, res, url, p, send) {
    if (!oidc || !oidc.enabled) throw new HttpError(404, "single sign-on is not configured");
    if (req.method !== "GET") throw new HttpError(405, "method not allowed");
    needTransport(req);
    return p === "/admin/oidc/start" ? start(req, res, send) : callback(req, res, url);
  }
  return { oidcRoute };
}

module.exports = { createSingleSignOn };
