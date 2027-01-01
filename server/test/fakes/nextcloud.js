"use strict";
/* A local fake Nextcloud for the wave Q tests (written from Nextcloud's public developer documentation and the WebDAV /
   CalDAV RFCs; no Nextcloud code). Only what Trellis uses:
     Login Flow v2       POST /index.php/login/v2, POST /index.php/login/v2/poll (404 until fake.approve())
     app password        DELETE /ocs/v2.php/core/apppassword (revokes)
     discovery           /.well-known/caldav → 301 /remote.php/dav/; PROPFIND current-user-principal, calendar-home-set
     calendars           PROPFIND Depth 1 on the home; REPORT sync-collection (sync tokens, 404 for removed, 403
                         valid-sync-token for an unknown token), calendar-query (comp + time-range ignored), calendar-multiget;
                         GET / PUT / DELETE with ETags, If-Match, If-None-Match
     files               PROPFIND Depth 0/1 (oc:fileid), GET, PUT, MKCOL, DELETE under /remote.php/dav/files/<user>/
     sharing             POST /ocs/v2.php/apps/files_sharing/api/v1/shares (public link)
     Talk bot            POST /ocs/v2.php/apps/spreed/api/v1/bot/<token>/message with the HMAC signature checked
   Basic auth user:password (the app password) on everything but the login flow. fake.calls lists every request. */
const http = require("node:http");
const crypto = require("node:crypto");

function startFakeNextcloud({ user = "alex", loginName = "alex@example.org", appPassword = "app-pass-0123456789", talkSecret = "t".repeat(48), noSyncCollection = false } = {}) {
  const fake = { calls: [], approved: false, revoked: false, talk: [], shares: [], files: new Map(), cols: new Map(), seq: 10, fileSeq: 100, appPassword, user, loginName, noSyncCollection, failPut: null, pageSize: 0 };
  const tokenOf = n => `http://sabre.io/ns/sync/${n}`;
  const home = `/remote.php/dav/calendars/${user}/`;
  const addCol = (name, display, comps) => fake.cols.set(`${home}${name}/`, { display, comps, items: new Map(), log: [] });
  addCol("tasks", "Errands", ["VTODO"]);
  addCol("personal", "Personal", ["VEVENT"]);
  const filesRoot = `/remote.php/dav/files/${user}/`;
  fake.files.set(filesRoot, { dir: true, id: fake.fileSeq++ });
  fake.files.set(filesRoot + "Documents/", { dir: true, id: fake.fileSeq++ });
  fake.files.set(filesRoot + "Documents/Plan%20A.pdf", { dir: false, id: fake.fileSeq++, type: "application/pdf", body: Buffer.from("%PDF-1.4 fake") });
  const etag = () => `"e${++fake.seq}"`;
  /** Put an item into a collection as if another client did (returns its href). */
  fake.putItem = (col, name, data) => { const c = fake.cols.get(home + col + "/"); const href = home + col + "/" + name; const n = ++fake.seq; c.items.set(href, { data, etag: `"e${n}"`, ver: n }); c.log.push({ href, ver: n }); return href; };
  fake.removeItem = (col, href) => { const c = fake.cols.get(home + col + "/"); c.items.delete(href); const n = ++fake.seq; c.log.push({ href, ver: n, gone: true }); };
  fake.col = col => fake.cols.get(home + col + "/");
  fake.approve = () => { fake.approved = true; };
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const ms = body => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:oc="http://owncloud.org/ns" xmlns:x1="http://apple.com/ns/ical/">${body}</d:multistatus>`;
  const ok = (href, props) => `<d:response><d:href>${esc(href)}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const colMax = c => Math.max(0, ...c.log.map(l => l.ver));

  const server = http.createServer((req, res) => {
    const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => {
      const raw = Buffer.concat(chunks); const body = raw.toString("utf8");
      const u = new URL(req.url, "http://x"); const P = u.pathname; const M = req.method;
      fake.calls.push({ method: M, path: P, headers: req.headers, body });
      const out = (code, b = "", h = {}) => { res.writeHead(code, h); res.end(b); };
      const json = (code, o) => out(code, JSON.stringify(o), { "Content-Type": "application/json" });
      const xml = b => out(207, ms(b), { "Content-Type": "application/xml; charset=utf-8" });
      if (P === "/index.php/login/v2" && M === "POST") return json(200, { poll: { token: "poll-token-1", endpoint: `${fake.base}/index.php/login/v2/poll` }, login: `${fake.base}/index.php/login/v2/flow/abc` });
      if (P === "/index.php/login/v2/poll" && M === "POST") {
        if (new URLSearchParams(body).get("token") !== "poll-token-1" || !fake.approved) return out(404, "");
        fake.approved = false; return json(200, { server: fake.base, loginName, appPassword });
      }
      if (P === "/.well-known/caldav") return out(301, "", { Location: "/remote.php/dav/" });
      const tb = /^\/ocs\/v2\.php\/apps\/spreed\/api\/v1\/bot\/([a-z0-9]+)\/message$/.exec(P);
      if (tb && M === "POST") { // a Talk bot signs its message (no user credentials)
        const b = JSON.parse(body || "{}"); const random = req.headers["x-nextcloud-talk-bot-random"] || "", sig = req.headers["x-nextcloud-talk-bot-signature"] || "";
        const want = crypto.createHmac("sha256", talkSecret).update(random + (b.message || "")).digest("hex");
        if (req.headers["ocs-apirequest"] !== "true" || sig !== want || random.length < 32) { fake.talk.push({ refused: true, token: tb[1] }); return json(401, { ocs: { meta: { status: "failure" } } }); }
        fake.talk.push({ token: tb[1], message: b.message, referenceId: b.referenceId }); return json(201, { ocs: { meta: { status: "ok" }, data: [] } });
      }
      const auth = req.headers.authorization || "";
      if (auth !== "Basic " + Buffer.from(`${loginName}:${fake.appPassword}`).toString("base64") || fake.revoked) return out(401, "", { "WWW-Authenticate": "Basic realm=\"Nextcloud\"" });
      if (P === "/ocs/v2.php/core/apppassword" && M === "DELETE") { fake.revoked = true; return json(200, { ocs: { meta: { status: "ok" }, data: [] } }); }
      if (P === "/ocs/v2.php/apps/files_sharing/api/v1/shares" && M === "POST") {
        const f = new URLSearchParams(body); fake.shares.push(Object.fromEntries(f));
        return json(200, { ocs: { meta: { status: "ok" }, data: { id: "7", url: `${fake.base}/s/AbCdEf`, path: f.get("path") } } });
      }
      if (P === "/remote.php/dav/" || P === "/remote.php/dav") {
        if (M === "PROPFIND") return xml(ok("/remote.php/dav/", `<d:current-user-principal><d:href>/remote.php/dav/principals/users/${user}/</d:href></d:current-user-principal>`));
      }
      if (P === `/remote.php/dav/principals/users/${user}/` && M === "PROPFIND") return xml(ok(P, `<c:calendar-home-set><d:href>${home}</d:href></c:calendar-home-set><d:displayname>Alex</d:displayname>`));
      if (P === home && M === "PROPFIND") {
        let b = ok(home, "<d:resourcetype><d:collection/></d:resourcetype>");
        for (const [href, c] of fake.cols) b += ok(href, `<d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:displayname>${esc(c.display)}</d:displayname><c:supported-calendar-component-set>${c.comps.map(x => `<c:comp name="${x}"/>`).join("")}</c:supported-calendar-component-set><cs:getctag>${colMax(c)}</cs:getctag><d:sync-token>${tokenOf(colMax(c))}</d:sync-token><x1:calendar-color>#0082C9FF</x1:calendar-color>`);
        return xml(b);
      }
      const col = fake.cols.get(P);
      if (col && M === "REPORT") {
        if (body.includes("sync-collection")) {
          if (fake.noSyncCollection) return out(501, "");
          const m = /<d:sync-token>([^<]*)<\/d:sync-token>/.exec(body); const tok = m ? m[1] : "";
          let since = 0;
          if (tok) { const n = /\/sync\/(\d+)$/.exec(tok); if (!n) return out(403, `<?xml version="1.0"?><d:error xmlns:d="DAV:"><d:valid-sync-token/></d:error>`, { "Content-Type": "application/xml" }); since = +n[1]; }
          const latest = new Map(); for (const l of col.log) if (l.ver > since) latest.set(l.href, l);
          if (fake.pageSize && latest.size > fake.pageSize) { // RFC 6578 3.6: cut short, 507 for the collection, and a token for the rest
            const part = [...latest].sort((a, z) => a[1].ver - z[1].ver).slice(0, fake.pageSize);
            return xml(part.filter(([h]) => col.items.has(h)).map(([h]) => ok(h, `<d:getetag>${esc(col.items.get(h).etag)}</d:getetag>`)).join("") + `<d:response><d:href>${esc(P)}</d:href><d:status>HTTP/1.1 507 Insufficient Storage</d:status></d:response><d:sync-token>${tokenOf(part[part.length - 1][1].ver)}</d:sync-token>`);
          }
          let b = "";
          for (const [href, l] of latest) b += l.gone || !col.items.has(href) ? (since ? `<d:response><d:href>${esc(href)}</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>` : "") : ok(href, `<d:getetag>${esc(col.items.get(href).etag)}</d:getetag>`);
          return xml(b + `<d:sync-token>${tokenOf(colMax(col))}</d:sync-token>`);
        }
        const wantData = body.includes("calendar-data");
        let hrefs;
        if (body.includes("calendar-multiget")) hrefs = [...body.matchAll(/<d:href>([^<]+)<\/d:href>/g)].map(x => x[1]);
        else { const comp = body.includes('name="VEVENT"') ? "VEVENT" : "VTODO"; hrefs = [...col.items.keys()].filter(h => col.items.get(h).data.includes("BEGIN:" + comp)); }
        let b = "";
        for (const h of hrefs) { const it = col.items.get(h); b += it ? ok(h, `<d:getetag>${esc(it.etag)}</d:getetag>${wantData ? `<c:calendar-data>${esc(it.data)}</c:calendar-data>` : ""}`) : `<d:response><d:href>${esc(h)}</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>`; }
        return xml(b);
      }
      const parent = P.slice(0, P.lastIndexOf("/") + 1); const pc = fake.cols.get(parent);
      if (pc && P.endsWith(".ics")) {
        const it = pc.items.get(P);
        const im = req.headers["if-match"], inm = req.headers["if-none-match"];
        if (M === "GET") return it ? out(200, it.data, { "Content-Type": "text/calendar", ETag: it.etag }) : out(404, "");
        if (M === "PUT") {
          if (fake.failPut && fake.failPut(P)) return out(500, "");
          if (inm === "*" && it) return out(412, "");
          if (im && (!it || it.etag !== im)) return out(412, "");
          const n = ++fake.seq; const e = `"e${n}"`; pc.items.set(P, { data: body, etag: e, ver: n }); pc.log.push({ href: P, ver: n });
          return out(it ? 204 : 201, "", { ETag: e });
        }
        if (M === "DELETE") { if (!it) return out(404, ""); if (im && it.etag !== im) return out(412, ""); fake.removeItem(parent.slice(home.length, -1), P); return out(204, ""); }
      }
      if (P.startsWith(filesRoot)) {
        const key = P; const f = fake.files.get(key) || fake.files.get(key + "/");
        if (M === "PROPFIND") {
          if (!f) return out(404, "");
          const k = fake.files.has(key) ? key : key + "/";
          const entry = (href, x) => ok(href, `<d:resourcetype>${x.dir ? "<d:collection/>" : ""}</d:resourcetype>${x.dir ? "" : `<d:getcontentlength>${x.body.length}</d:getcontentlength><d:getcontenttype>${x.type}</d:getcontenttype>`}<d:getlastmodified>Sat, 05 Dec 2026 10:00:00 GMT</d:getlastmodified><oc:fileid>${x.id}</oc:fileid>`);
          let b = entry(k, f);
          if (req.headers.depth === "1" && f.dir) for (const [h, x] of fake.files) { if (h !== k && h.startsWith(k) && !h.slice(k.length).replace(/\/$/, "").includes("/")) b += entry(h, x); }
          return xml(b);
        }
        if (M === "MKCOL") { const k = key.endsWith("/") ? key : key + "/"; if (fake.files.has(k)) return out(405, ""); fake.files.set(k, { dir: true, id: fake.fileSeq++ }); return out(201, ""); }
        if (M === "PUT") { fake.files.set(key, { dir: false, id: fake.fileSeq++, type: req.headers["content-type"] || "application/octet-stream", body: raw }); return out(201, ""); }
        if (M === "GET") return f && !f.dir ? out(200, f.body, { "Content-Type": f.type }) : out(404, "");
        if (M === "DELETE") { if (!f) return out(404, ""); fake.files.delete(key); return out(204, ""); }
      }
      return out(404, "");
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => { fake.base = `http://127.0.0.1:${server.address().port}`; fake.close = () => new Promise(c => server.close(c)); r(fake); }));
}

module.exports = { startFakeNextcloud };
