"use strict";
/** Structured JSON logs on stdout. Never pass tokens, secrets or snapshot bodies here. As a second line of defence every
 *  string field is scrubbed before it is written (scrub below: bearer / basic credentials, credential query parameters,
 *  URL passwords, Trellis secret prefixes, path secrets, and the exact values of the configured tokens), so an error message
 *  or stack that happens to quote one does not leak it. Tests: test/log-hygiene.test.js, lazy-features-security.test.js, email-in.test.js. */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 99 };

/* Trellis-issued secrets carry a prefix (store.js / devices.js: tapi_ / tpat_ API tokens, tcap_ capture, tcal_ calendar, tmcp_ MCP,
   tbrk_ broker, tmail_ email-in, thin_ incoming hooks, tslk_ Slack, tomni_ OmniProject hooks, tws_ Graph / Google push,
   tcon_ connections, tmem_ space members, tdv_ devices, tsk_ setup keys, trp_ phrase sign-in, tads_ admin sessions).
   test/log-hygiene.test.js checks that every prefix the source issues is listed here. */
const PREFIXED = /\bt(?:api|pat|cap|cal|mcp|brk|mail|hin|hk|slk|omni|ws|con|mem|dv|sk|rp|ads)_[A-Za-z0-9_-]{8,}/g;
const AUTH_SCHEME = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const CRED_PARAM = /([?&;](?:access_token|refresh_token|id_token|token|key|api_key|apikey|secret|client_secret|password|pass|sig|signature|code|auth)=)[^&\s"'#]+/gi;
const URL_USERINFO = /((?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/)[^/\s:@"']+:[^/\s@"']+@/gi;
/* Routes whose next path segment is a credential (the path secret authenticates the request). One list for the logger's scrub
   (any field of any record) and redactPath (the request line). */
const SECRET_ROUTES = "mcp|broker|v1\\/email-in|slack\\/in|hooks\\/in|push\\/action|calendar|omni\\/in|hooks\\/ws\\/[A-Za-z0-9_-]{1,40}";
const PATH_SECRET = new RegExp("(\\/(?:" + SECRET_ROUTES + "))\\/[A-Za-z0-9_.~%-]{8,}", "g");
const ROUTE_HEAD = new RegExp("^(\\/(?:" + SECRET_ROUTES + "))\\/[^/]+");

/** Remove credentials from one string (see the header). secrets: exact strings to mask as well (the configured tokens). */
function scrub(s, secrets = []) {
  let out = String(s);
  for (const t of secrets) if (t && t.length >= 8 && out.includes(t)) out = out.split(t).join("<redacted>");
  return out.replace(AUTH_SCHEME, "$1 <redacted>").replace(CRED_PARAM, "$1<redacted>").replace(URL_USERINFO, "$1<redacted>@")
    .replace(PREFIXED, "<redacted>").replace(PATH_SECRET, "$1/<secret>");
}
/** scrub every string inside a log record's fields (plain objects and arrays, a few levels deep). */
function scrubFields(v, secrets, depth = 0) {
  if (typeof v === "string") return scrub(v, secrets);
  if (!v || typeof v !== "object" || depth > 4) return v;
  if (Array.isArray(v)) return v.map(x => scrubFields(x, secrets, depth + 1));
  const o = {}; for (const [k, x] of Object.entries(v)) o[k] = scrubFields(x, secrets, depth + 1); return o;
}

/** A logger writing one JSON line per record to sink. opts.secrets: exact values never to appear (the configured tokens). */
function createLogger(level = "info", sink = line => process.stdout.write(line + "\n"), opts = {}) {
  const min = LEVELS[level] ?? LEVELS.info;
  const secrets = (opts.secrets || []).filter(s => typeof s === "string" && s.length >= 8);
  const emit = (lvl, msg, fields) => {
    if ((LEVELS[lvl] ?? 0) < min) return;
    sink(JSON.stringify(Object.assign({ t: new Date().toISOString(), level: lvl, msg: scrub(msg, secrets) }, scrubFields(fields || {}, secrets))));
  };
  return {
    debug: (m, f) => emit("debug", m, f), info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f), error: (m, f) => emit("error", m, f),
  };
}

/** log(level, message, fields) over an optional logger: silent without one, and a logger that throws never fails its caller. */
const optionalLog = logger => (lvl, msg, f) => { try { if (logger) logger[lvl](msg, f || {}); } catch (e) { /* never */ } };

/** Redact path secrets (/mcp/<s>, /broker/<s>, /calendar/<s>.ics, /v1/email-in/<s>, /slack/in/<s>, /hooks/in/<s>,
    /push/action/<s>, /omni/in/<s>, /hooks/ws/<provider>/<s>: SECRET_ROUTES; the random address of a published page /p/<s>)
    and drop the query before logging a URL. */
function redactPath(p) {
  return String(p || "").split("?")[0]
    .replace(ROUTE_HEAD, (m, r) => r + "/<secret>" + (r === "/calendar" && m.endsWith(".ics") ? ".ics" : ""))
    .replace(/^\/p\/[A-Za-z0-9_-]{24,64}(?=\/|$)/, "/p/<secret>"); // unlisted published pages (publish.js SLUG_RE); custom aliases stay
}

module.exports = { createLogger, optionalLog, redactPath, scrub };
