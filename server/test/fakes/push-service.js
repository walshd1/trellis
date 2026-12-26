"use strict";
/* A local Web Push service for the server tests (a stand-in for FCM, Mozilla autopush or APNs web push, written from
   RFC 8030, RFC 8291 and RFC 8292). It checks each message's VAPID signature and content encoding, decrypts it with the
   subscription's private key and records it in `got`. Used by wave10-int.test.js and push-reminders-e2e.test.js. */
const http = require("node:http");
const crypto = require("node:crypto");
const WP = require("../../src/webpush");

/** A local push service (stand-in for FCM / Mozilla autopush / APNs web push). */
function fakePushService() {
  const got = []; let mode = 201;
  const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
  const auth = crypto.randomBytes(16);
  const server = http.createServer((req, res) => {
    const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", async () => {
      const body = Buffer.concat(chunks);
      const m = /^vapid t=([^,]+),\s*k=(\S+)$/.exec(req.headers.authorization || "");
      const claims = m ? await WP.verifyVapidJwt(m[1], m[2]) : null;
      const rec = { path: req.url, headers: req.headers, claims, vapidKey: m && m[2], payload: null, error: null };
      if (!claims) { rec.error = "bad vapid"; got.push(rec); res.writeHead(401); return res.end(); }
      if (req.headers["content-encoding"] !== "aes128gcm") { rec.error = "encoding"; got.push(rec); res.writeHead(400); return res.end(); }
      try { rec.payload = JSON.parse(WP.decrypt(body, { uaPrivate: WP.b64u(ua.getPrivateKey()), auth: WP.b64u(auth) }).toString("utf8")); } catch (e) { rec.error = String(e.message); }
      got.push(rec); res.writeHead(mode); res.end();
    });
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => {
    const base = `http://127.0.0.1:${server.address().port}`;
    r({ base, got, setMode: m => { mode = m; }, subscription: id => ({ endpoint: `${base}/push/${id}`, keys: { p256dh: WP.b64u(ua.getPublicKey()), auth: WP.b64u(auth) } }), close: () => new Promise(c => server.close(c)) });
  }));
}

module.exports = { fakePushService };
