"use strict";
/**
 * /v1 integration routes as a handler family (clean code audit SRV-01, moved unchanged out of v1 in src/v1.js): the
 * WebDAV relay of the plain web page (/v1/webdav, src/webdav-proxy.js; library tokens only), Nextcloud, chat notices and
 * the suites (src/int-nextcloud.js), the integrations (/v1/integrations: pull requests, GOV.UK Notify, IMAP, OmniProject
 * and the rest of src/integrations.js; a change made through the API goes to the audit log, the area and the result,
 * never the values), and push, hooks and the plug-in fetch (src/push-hooks.js). Each is a tree: one handler for every gate
 * entry under its path; the modules answer their own 404. They run after every check of v1 that comes before the
 * handler registry.
 *
 * Loaded by: src/app.js (the /v1 handler registry, src/route-handlers.js). Tests: server/test/route-handlers.test.js
 * (RH-09), webdav*.test.js, int-nextcloud*.test.js, integrations*.test.js, d-integrations.test.js, push-reminders-e2e.test.js and the HTTP suite.
 */
const { readJson, send, HttpError } = require("../http-util");

/** deps: {config, webdav, nextcloud, prsync, govNotify, imap, omni, integrations, pushHooks, audit, publicBase} → {handlers, trees}. */
function createIntegrations({ config, webdav, nextcloud, prsync, govNotify, imap, omni, integrations, pushHooks, audit, publicBase }) {
  /** The WebDAV relay: the user's own WebDAV folder, through this server. */
  function webdavRelay(req, res, { seg, M, ns, auth }) {
    if (auth.kind !== "full") throw new HttpError(403, "the WebDAV relay is for the server's own tokens");
    return webdav.route(req, res, { seg, M, ns, readJson, send });
  }
  /** Nextcloud, chat notices and the suites (wave Q). */
  const suites = (req, res, { seg, M, ns, q, auth }) => nextcloud.route(req, res, { seg, M, ns, q, auth, readJson, send }); // wave Q (src/int-nextcloud.js)
  /** E-mail reminders and digest, server-side task sources, and the integrations with their own modules. */
  function integrationRoutes(req, res, { seg, M, ns }) {
    if (seg[1] === "prs" && seg.length === 2) return prsync.route(req, res, { M, readJson, send, maxBody: config.maxJsonBody }); // work items: pull requests (src/prsync.js)
    if (seg[1] === "govuk-notify") return govNotify.route(req, res, { seg, M, ns, readJson, send }); // wave Q: src/int-gov-notify.js
    if (seg[1] === "imap") return imap.route(req, res, { seg, M, ns, readJson, send }); // round 10 (244): src/imap-watch.js
    // l-auth: configuration changes made through the API go to the audit log (the area and result, never the values)
    if (M !== "GET" && M !== "HEAD") res.on("finish", () => audit("config.change", { ns, area: "integrations" + (seg[1] ? "/" + String(seg[1]).slice(0, 40) : ""), method: M, result: res.statusCode < 400 ? "ok" : "fail", status: res.statusCode }));
    if (seg[1] === "omniproject") return omni.route(req, res, { seg, M, ns, readJson, send, base: publicBase(req) }); // src/int-omniproject.js
    return integrations.route(req, res, { seg, M, ns, readJson, send });
  }
  /** Push, hooks and the plug-in fetch (wave 10). */
  const pushAndHooks = (req, res, { seg, M, ns }) => pushHooks.route(req, res, { seg, M, ns, readJson, base: publicBase(req) }); // wave 10 (src/push-hooks.js)
  return { handlers: {}, trees: { "/v1/webdav": webdavRelay, "/v1/nextcloud": suites, "/v1/chat-notify": suites, "/v1/suites": suites, "/v1/integrations": integrationRoutes, "/v1/push": pushAndHooks, "/v1/hooks": pushAndHooks, "/v1/plugins/fetch": pushAndHooks } };
}

module.exports = { createIntegrations };
