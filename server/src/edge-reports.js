"use strict";
/**
 * Abuse reports on published pages (package p-edge; TRELLIS_SYNC_ABUSE_REPORTS=1, on with TRELLIS_SYNC_ABUSE=1). Builds on
 * src/publish.js (lookup, adminUnpublish; the page footer links here). Node built-ins only. Docs: docs/OPERATIONS.md
 * "Hosted service: status page and abuse controls".
 *
 *   GET  /p/<slug>/report     a small HTML form (no script; CSP form-action 'self'), noindex, no-store
 *   POST /p/<slug>/report     application/x-www-form-urlencoded (from the form) or JSON: {reason, details?, contact?}
 *                             reason: spam | phishing | malware | illegal | harassment | copyright | other; details ≤ 2000
 *                             characters, contact (an e-mail address, optional) ≤ 254; honeypot field "website"
 * Limits: abuse.check("report", {noPow: true}) when the abuse controls are on (address and network windows, bans; a plain
 * form post cannot carry a proof-of-work answer, so none is asked), else 5 per address per hour; at most 20 open reports
 * per item and 2000 stored (the oldest closed ones go first; when every stored report is open new ones are refused, 503).
 *
 * Stored for the operator in DATA_DIR/_abuse-reports.json (mode 0600, replicated): {id, at, ns (library), item, kind,
 * title, slug (so the administrator can open the page), reason, details, contact, ip (coarse: /24 or /48), status: open |
 * dismissed | unpublished, closedAt, closedBy}. Administrators (src/admin.js authorize; audited abuse.report-*):
 *   GET  /admin/api/abuse/reports[?status=open]          → {reports}
 *   POST /admin/api/abuse/reports/<id>  {action: "dismiss" | "unpublish"}   unpublish removes the page (its link 404s)
 *
 * API: createReports({config, dataDir, clock, audit, publish, abuse}) → {publicRoute(req, res, p, {ip, send}) → handled?,
 * adminRoute(req, res, part, M, {readJson, send, authorize}) → handled?, list()}. Tests: server/test/p-abuse-reports.test.js.
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { safeJsonParse, coarseIp, createLimiter } = require("./security");
const { HttpError } = require("./http-util");
const HAF = require("./ha-feed");
let R; try { R = require("../vendor/doc-render.js"); } catch (e) { R = require("../../app/lib/doc-render.js"); }

const FILE = "_abuse-reports.json";
const REASONS = { spam: "Spam", phishing: "Phishing or fraud", malware: "Malware", illegal: "Illegal content", harassment: "Harassment or hate", copyright: "Copyright infringement", other: "Something else" };
const MAX_REPORTS = 2000, MAX_OPEN_PER_ITEM = 20, BODY_MAX = 8 * 1024;
const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").trim().slice(0, n);
const ID_RE = /^[A-Za-z0-9_-]{12}$/;

function createReports({ config, dataDir, clock = () => new Date(), audit = () => {}, publish, abuse = null }) {
  const now = () => clock().getTime();
  const file = path.join(dataDir, FILE);
  const perIp = createLimiter(3600e3, 5, now);
  let db = null;
  function load() {
    if (db) return db;
    let j = null; try { j = safeJsonParse(fs.readFileSync(file, "utf8")); } catch (e) { j = null; }
    db = j && Array.isArray(j.reports) ? j.reports.filter(r => r && ID_RE.test(r.id)).slice(-MAX_REPORTS) : [];
    return db;
  }
  function save() {
    fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ v: 1, reports: db }), { mode: 0o600 }); fs.renameSync(tmp, file); HAF.noteWrite(file);
  }

  /* ---- the public form ---- */
  function page(res, status, title, inner, extra = {}) {
    const nonce = crypto.randomBytes(16).toString("base64");
    const css = "label{display:block;margin:.8rem 0 .3rem;font-weight:600}select,textarea,input{width:100%;font:inherit;padding:.5rem;border:1px solid #888;border-radius:.3rem;background:Canvas;color:CanvasText}button{margin-top:1rem;font:inherit;padding:.5rem 1.2rem}.hp{position:absolute;left:-9999px}";
    const body = Buffer.from(R.page({ title, bodyHTML: inner, nonce, footer: "Reports go to the operator of this server" }).replace("</head>", `<style nonce="${R.esc(nonce)}">${css}</style></head>`));
    res.writeHead(status, Object.assign({ "Content-Type": "text/html; charset=utf-8", "Content-Length": String(body.length), "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`, "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff" }, extra));
    res.end(res.req && res.req.method === "HEAD" ? undefined : body);
    return true;
  }
  const form = (slug, title, note = "") => `${note ? `<p class="notice" role="alert">${R.esc(note)}</p>` : ""}<p>You are reporting the published page “${R.esc(title)}”. The operator of this server reviews reports and can take the page down.</p>
<form method="post" action="/p/${R.esc(slug)}/report"><label for="r">What is wrong?</label><select id="r" name="reason" required>${Object.entries(REASONS).map(([k, v]) => `<option value="${k}">${R.esc(v)}</option>`).join("")}</select>
<label for="d">Details (optional)</label><textarea id="d" name="details" rows="5" maxlength="2000"></textarea>
<label for="c">Your e-mail address, if the operator may contact you (optional)</label><input id="c" name="contact" type="email" maxlength="254" autocomplete="email">
<div class="hp" aria-hidden="true"><label for="w">Leave this empty</label><input id="w" name="website" tabindex="-1" autocomplete="off"></div>
<button type="submit">Send report</button></form>`;

  /** Read a small body (form or JSON) → an object of strings. */
  async function readForm(req) {
    const ct = String(req.headers["content-type"] || "");
    let raw = "", size = 0, big = false;
    await new Promise((resolve, reject) => { req.on("data", c => { size += c.length; if (size > BODY_MAX) { big = true; req.resume(); } else raw += c.toString("utf8"); }); req.on("end", resolve); req.on("error", reject); });
    if (big) throw new HttpError(413, "the report is too long");
    if (/^application\/json\b/i.test(ct)) { let j; try { j = safeJsonParse(raw); } catch (e) { throw new HttpError(400, "invalid JSON"); } if (!j || typeof j !== "object" || Array.isArray(j)) throw new HttpError(400, "send a JSON object"); return { json: true, f: j }; }
    if (/^application\/x-www-form-urlencoded\b/i.test(ct)) return { json: false, f: Object.fromEntries(new URLSearchParams(raw)) };
    throw new HttpError(415, "send the report form");
  }

  /** GET|POST /p/<slug>/report → whether it answered. */
  async function publicRoute(req, res, p, { ip, send }) {
    const m = /^\/p\/([A-Za-z0-9_-]{3,64})\/report\/?$/.exec(p); if (!m) return false;
    if (config.publish === false) return page(res, 404, "Not found", "<p>There is nothing here.</p>");
    const it = await publish.lookup(m[1]);
    if (!it) return page(res, 404, "Not found", "<p>There is nothing here.</p>");
    if (req.method === "GET" || req.method === "HEAD") return page(res, 200, "Report this page", form(m[1], it.title));
    if (req.method !== "POST") { res.writeHead(405, { Allow: "GET, HEAD, POST" }); res.end(); return true; }
    const v = abuse && abuse.enabled ? abuse.check("report", { ip, noPow: true }) : perIp.exceeded(ip) ? { action: "deny", reason: "rate_ip", retryAfterMs: perIp.retryAfterMs(ip) } : { action: "allow" };
    const json = /^application\/json\b/i.test(String(req.headers["content-type"] || ""));
    if (v.action !== "allow") {
      if (json && abuse) return abuse.respond(res, send, v), true;
      return page(res, v.reason === "banned" ? 403 : 429, "Not sent", "<p class=\"notice\">Too many reports were sent from here. Try again later.</p>", v.retryAfterMs ? { "Retry-After": String(Math.ceil(v.retryAfterMs / 1000)) } : {});
    }
    const { f } = await readForm(req);
    const done = () => (json ? (send(res, 201, { ok: true }, { "Cache-Control": "no-store" }), true) : page(res, 200, "Thank you", "<p class=\"notice\" role=\"status\">Your report was sent to the operator of this server.</p>"));
    if (f.website) return done(); // honeypot: pretend it worked, keep nothing
    const reason = typeof f.reason === "string" && Object.hasOwn(REASONS, f.reason) ? f.reason : null;
    const contact = clean(f.contact, 254);
    const badContact = contact && !/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(contact);
    if (!reason || badContact) {
      if (json) throw new HttpError(400, !reason ? "reason is one of " + Object.keys(REASONS).join(", ") : "contact is not an e-mail address", { code: "bad_report" });
      return page(res, 400, "Report this page", form(m[1], it.title, !reason ? "Pick what is wrong." : "That e-mail address does not look right."));
    }
    const list = load();
    if (list.filter(r => r.status === "open" && r.ns === it.ns && r.item === it.id).length >= MAX_OPEN_PER_ITEM) return done(); // enough open reports for this page already
    if (list.length >= MAX_REPORTS) { const i = list.findIndex(r => r.status !== "open"); if (i < 0) { if (json) throw new HttpError(503, "reports are not accepted right now"); return page(res, 503, "Not sent", "<p class=\"notice\">Reports are not accepted right now. Try again later.</p>"); } list.splice(i, 1); }
    const r = { id: crypto.randomBytes(9).toString("base64url"), at: now(), ns: it.ns, item: it.id, kind: it.kind, title: it.title, slug: it.slug, reason, details: clean(f.details, 2000), contact, ip: coarseIp(ip) || null, status: "open", closedAt: null, closedBy: null };
    list.push(r); save();
    audit("abuse.report-create", { target: "report:" + r.id, ns: it.ns, item: it.id, reason });
    if (abuse) abuse.report("report", { ip, outcome: "ok" });
    return done();
  }

  /* ---- administrators ---- */
  const viewOf = r => ({ id: r.id, at: new Date(r.at).toISOString(), library: r.ns.slice(0, 12), item: r.item, kind: r.kind, title: r.title, path: "/p/" + r.slug, reason: r.reason, details: r.details, contact: r.contact || null, ip: r.ip, status: r.status, closedAt: r.closedAt ? new Date(r.closedAt).toISOString() : null, closedBy: r.closedBy });
  /** part: after /admin/api/abuse ("reports", "<id>"). */
  async function adminRoute(req, res, part, M, { readJson, send, authorize }) {
    if (part[0] !== "reports") return false;
    if (part.length === 1 && M === "GET") {
      await authorize(false);
      const u = new URL("http://x" + req.url); const st = u.searchParams.get("status");
      const out = load().filter(r => !st || r.status === st).slice().reverse().slice(0, 500).map(viewOf);
      send(res, 200, { reports: out }, { "Cache-Control": "no-store" }); return true;
    }
    if (part.length === 2 && M === "POST") {
      const me = await authorize(true);
      const b = await readJson(req, 4096);
      const r = ID_RE.test(part[1]) ? load().find(x => x.id === part[1]) : null;
      if (!r) throw new HttpError(404, "no such report");
      if (!b || !["dismiss", "unpublish"].includes(b.action)) throw new HttpError(400, "action is dismiss or unpublish", { code: "bad_action" });
      let removed = false;
      if (b.action === "unpublish") removed = await publish.adminUnpublish(r.ns, r.item);
      const t = now();
      for (const x of load()) if (x.status === "open" && (x === r || (b.action === "unpublish" && x.ns === r.ns && x.item === r.item))) { x.status = b.action === "unpublish" ? "unpublished" : "dismissed"; x.closedAt = t; x.closedBy = "admin:" + me.id; }
      save();
      audit(b.action === "unpublish" ? "abuse.report-unpublish" : "abuse.report-dismiss", { target: "report:" + r.id, ns: r.ns, item: r.item, removed });
      send(res, 200, { ok: true, removed, report: viewOf(r) }, { "Cache-Control": "no-store" }); return true;
    }
    throw new HttpError(405, "method not allowed");
  }

  return { publicRoute, adminRoute, list: () => load().map(viewOf) };
}

module.exports = { createReports, REASONS };
