"use strict";
/* Hosted accounts in cluster mode (package p-accounts): sign-up, verification and a device credential through the proxy;
 * the new library and the account's secrets reach the cluster's secret index, so the proxy routes the device to the node
 * holding it. Real node, control and proxy processes; a local fake SMTP server (node:net). Test ids PC-xx. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const crypto = require("node:crypto");
const H = require("./o-cluster-helpers");
const { client, newDevice, tokenIn, PASS } = require("./p-accounts-helpers");
const U = require("../src/account-util");

const sha = s => crypto.createHash("sha256").update(s).digest("hex");

/** A minimal fake SMTP server (AUTH PLAIN), recording each message's recipient and decoded body. */
function fakeSmtp() {
  const messages = [];
  const server = net.createServer(sock => {
    let buf = "", data = false, body = [], rcpt = [];
    sock.write("220 fake ESMTP\r\n");
    sock.on("data", d => {
      buf += d.toString("utf8"); let i;
      while ((i = buf.indexOf("\r\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) {
          if (line === ".") { data = false; const raw = body.join("\r\n"); messages.push({ to: rcpt.slice(), text: Buffer.from(raw.split("\r\n\r\n").slice(1).join("").replace(/\r\n/g, ""), "base64").toString("utf8") }); body = []; sock.write("250 ok\r\n"); }
          else body.push(line.startsWith("..") ? line.slice(1) : line);
          continue;
        }
        const up = line.toUpperCase();
        if (up.startsWith("EHLO")) sock.write("250-fake\r\n250 AUTH PLAIN\r\n");
        else if (up.startsWith("AUTH PLAIN")) sock.write("235 ok\r\n");
        else if (up.startsWith("MAIL FROM:")) { rcpt = []; sock.write("250 ok\r\n"); }
        else if (up.startsWith("RCPT TO:")) { rcpt.push(line.slice(line.indexOf("<") + 1, line.lastIndexOf(">"))); sock.write("250 ok\r\n"); }
        else if (up === "DATA") { data = true; sock.write("354 go\r\n"); }
        else if (up === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
        else sock.write("502 unknown\r\n");
      }
    });
    sock.on("error", () => {});
  });
  return new Promise(r => server.listen(0, "127.0.0.1", () => r({ port: server.address().port, messages, close: () => new Promise(c => server.close(c)) })));
}

test("PC-01 sign-up, verification and a device through the proxy; the cluster index knows the new library", { timeout: 90000 }, async () => {
  const smtp = await fakeSmtp();
  const c = await H.startCluster({ nodes: 2, envNode: { TRELLIS_SYNC_SAAS: "1", TRELLIS_SYNC_SAAS_SECRET: "cluster-saas-secret-0123456789abcdefghijkl", TRELLIS_SYNC_SAAS_SIGNUP_MAX: "0", TRELLIS_SYNC_SAAS_SIGNIN_MAX: "0",
    TRELLIS_SYNC_SMTP_HOST: "127.0.0.1", TRELLIS_SYNC_SMTP_PORT: String(smtp.port), TRELLIS_SYNC_SMTP_STARTTLS: "off", TRELLIS_SYNC_SMTP_USER: "u", TRELLIS_SYNC_SMTP_PASS: "p", TRELLIS_SYNC_SMTP_FROM: "Trellis <noreply@example.org>" } });
  try {
    const email = "cluster@example.org";
    const b = client(c.proxy.base);
    const s = await b.call("POST", "/account/api/signup", { email, passphrase: PASS });
    assert.equal(s.status, 202, s.text);
    const m = await H.waitUntil(async () => smtp.messages.find(x => x.to.includes(email) && x.text.includes("#trellis-verify=")), 15000, "no verification mail");
    const v = await b.call("POST", "/account/api/verify", { token: tokenIn(m.text, "verify"), passphrase: PASS });
    assert.equal(v.status, 201, v.text);
    // the session cookie routes to the node that holds the account
    const me = await b.call("GET", "/account/api/me");
    assert.equal(me.status, 200, me.text); assert.equal(me.json.email, email);
    const d = newDevice();
    const r = await b.call("POST", "/account/api/devices", Object.assign({ name: "Laptop" }, d));
    assert.equal(r.status, 201, r.text);
    // the device credential works through the proxy
    const t = await H.waitUntil(async () => { const x = await H.api(c.proxy.base, "GET", "/v1/tasks", { token: d.credential }); return x.status === 200 ? x : null; }, 15000, "the device never reached its library");
    assert.deepEqual(t.json.tasks, []);
    // exactly one node's secret index holds the device credential and the e-mail key; it maps to one library
    const want = [sha(d.credential).slice(0, 32), sha(U.emailKey(email)).slice(0, 32)];
    const holders = [];
    for (const n of c.nodes) {
      const res = await fetch(n.base + "/_cluster/index", { headers: { Authorization: "Bearer " + H.NODE_TOKEN } });
      const lines = (await res.text()).trim().split("\n").map(l => JSON.parse(l)).filter(Array.isArray);
      const idx = new Map(lines);
      if (want.every(h => idx.has(h))) holders.push({ n, ns: idx.get(want[0]) });
    }
    assert.equal(holders.length, 1, "one node holds the account");
    assert.match(holders[0].ns, /^[a-f0-9]{64}$/);
    assert.notEqual(holders[0].ns, sha(email), "the library id is not derived from the address");
    // the control node's map places the new library on that node
    await H.waitUntil(async () => { const map = (await c.ctl("GET", "/cluster/map")).json.map; return map.ns[holders[0].ns] === holders[0].n.id; }, 15000, "the library is not in the map");
    // signing in again through the proxy (routed by the e-mail key) reaches the same account
    const b2 = client(c.proxy.base);
    const si = await b2.call("POST", "/account/api/signin", { email, passphrase: PASS });
    assert.equal(si.status, 200, si.text);
    assert.equal((await b2.call("GET", "/account/api/me")).json.id, me.json.id);
    // an unknown address answers like a wrong passphrase (no enumeration across nodes)
    assert.equal((await client(c.proxy.base).call("POST", "/account/api/signin", { email: "nobody@example.org", passphrase: PASS })).status, 401);
  } finally { await c.stop(); await smtp.close(); }
});
