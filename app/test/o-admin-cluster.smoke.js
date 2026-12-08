/* The server administration page's Cluster tab (server/src/admin-page.js clusterTab; package o-scale). Ids OACS-xx. A real
   cluster runs locally (server/test/o-cluster-helpers.js: a control node, two nodes, a routing proxy; temporary folders,
   free ports, never the network) with an administrator made by `admin create` on the control data directory.
   OACS-01 sign in through the proxy's /admin (password, then enrol an authenticator); the console shows the Cluster tab
   OACS-02 the tab lists both nodes with state, health and library counts; a node id that is markup would show as text
   OACS-03 Weight… sets a node's weight; Drain asks first (declined: nothing happens), then drains: the library moves off
   OACS-04 Remove asks first and removes the empty node; the control node's audit log has the changes under the administrator
   OACS-05 the page ran under its CSP with no script errors or violations
   Run: node app/test/o-admin-cluster.smoke.js */
"use strict";
const { browserType: chromium } = require("./browser-lib.js"); // TRELLIS_BROWSER picks the engine (default chromium)
const TOTP = require("../../server/src/totp");
const H = require("../../server/test/o-cluster-helpers");
const CLI = require("../../server/src/admin-cli");
let n = 0; let id = "OACS-00";
const ok = (c, m) => { n++; if (!c) throw new Error(id + " check failed: " + m); console.log("  ok - " + id + ": " + m); };

(async () => {
  const browser = await chromium.launch(); let c = null;
  try {
    const controlDir = H.tmpDir("oacs-control");
    const PW = "a long admin password";
    if (await CLI.main(["admin", "create", "alice", "--data-dir", controlDir], { env: {}, out: () => {}, err: () => {}, readSecret: async () => PW }) !== 0) throw new Error("admin create failed");
    c = await H.startCluster({ nodes: 2, controlDir });
    for (let i = 0; i < 2; i++) { const r = await H.api(c.proxy.base, "PUT", "/v1/data", { token: c.tokens[i][0], body: H.snapWith("t" + i, "x") }); if (r.status !== 200) throw new Error("library " + i + ": " + r.status); }
    const base = c.proxy.base.replace("127.0.0.1", "localhost");
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "en-US" });
    const p = await ctx.newPage(); const errs = [];
    p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    let answer = true; const asked = [];
    p.on("dialog", d => { asked.push(d.message()); if (d.type() === "prompt") d.accept("3"); else if (answer) d.accept(); else d.dismiss(); });
    await p.route(/^https?:\/\//, r => (r.request().url().startsWith(base) ? r.continue() : r.abort()));

    id = "OACS-01";
    await p.goto(base + "/admin");
    await p.waitForSelector('input[name="password"]');
    await p.fill('input[name="name"]', "alice"); await p.fill('input[name="password"]', PW); await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="totp-secret"]');
    const secret = await p.textContent('[data-test="totp-secret"]');
    await p.fill('input[name="code"]', TOTP.totp(TOTP.base32Decode(secret), Date.now())); await p.click('button[type="submit"]');
    await p.waitForSelector('[data-test="recovery-codes"]'); await p.click("text=I have saved them, continue");
    await p.waitForSelector('nav [data-tab="cluster"]');
    ok(true, "signed in; the console offers the Cluster tab");

    id = "OACS-02";
    await p.click('[data-tab="cluster"]'); await p.waitForSelector('[data-test="cl-node"]');
    const nodes = await p.$$eval('[data-test="cl-node"]', rs => rs.map(r => [r.dataset.node, r.querySelector('[data-test="cl-state"]').textContent, r.querySelector('[data-test="cl-health"]').textContent, r.querySelector('[data-test="cl-libraries"]').textContent]));
    ok(nodes.length === 2 && nodes.every(x => x[1] === "active" && /ready/.test(x[2]) && x[3] === "1"), "both nodes, active, ready, one library each: " + JSON.stringify(nodes));
    ok(/is the leader, map version \d+/.test(await p.textContent("#tab")), "the leader and the map version");
    ok(!(await p.$('#tab script, #tab img')), "built from text nodes only");

    id = "OACS-03";
    const row = sel => `[data-test="cl-node"][data-node="n2"] [data-test="${sel}"]`;
    await p.click(row("cl-weight")); await p.waitForFunction(s => document.querySelector(s) && document.querySelector(s).textContent === "3", row("cl-weight-v"));
    ok(true, "Weight… set n2's weight to 3");
    answer = false; await p.click(row("cl-drain")); await p.waitForTimeout(400);
    ok(/^Drain n2\?/.test(asked[asked.length - 1]) && (await p.textContent(row("cl-state"))) === "active", "Drain asks first; declined, nothing changes");
    answer = true; await p.click(row("cl-drain"));
    await p.waitForFunction(() => /Draining n2: 1 move/.test((document.querySelector('[data-test="cl-out"]') || {}).textContent || ""));
    await H.waitMoves(c);
    await p.click('[data-tab="cluster"]');
    await p.waitForFunction(s => (document.querySelector(s) || {}).textContent === "0", row("cl-libraries"));
    ok((await p.textContent(row("cl-state"))) === "draining" && (await p.textContent('[data-test="cl-node"][data-node="n1"] [data-test="cl-libraries"]')) === "2", "drained: n2 is draining and empty, n1 holds both libraries");
    ok((await p.$$eval('[data-test="cl-move"]', rs => rs.map(r => r.textContent))).some(t => /n2 → n1/.test(t) && /done/.test(t)), "the move is listed as done");

    id = "OACS-04";
    await p.click(row("cl-remove"));
    await p.waitForFunction(() => document.querySelectorAll('[data-test="cl-node"]').length === 1);
    ok(/^Remove n2 from the cluster\?/.test(asked[asked.length - 1]), "Remove asks first, then the node is gone");
    const audit = H.fs.readFileSync(H.path.join(controlDir, "_audit.log"), "utf8");
    ok(["cluster.drain", "cluster.move"].every(ev => new RegExp('"event":"' + ev.replace(".", "[.]") + '"[^}]*"actor":"admin:').test(audit)) && /"op":"node.remove"/.test(audit), "the control node audited the drain, the move and the removal under the administrator");
    await p.click('[data-test="cl-node"][data-node="n1"] [data-test="cl-audit"]'); await p.waitForSelector('[data-test="cl-audit-row"]');
    ok((await p.$$('[data-test="cl-audit-row"]')).length > 0, "a node's audit log opens from its row");

    id = "OACS-05";
    ok(errs.length === 0, "no script errors or CSP violations" + (errs.length ? ": " + errs.join(" | ") : ""));
    console.log(`o-admin-cluster.smoke.js: ${n} checks passed`);
  } catch (e) { console.error("FAILED " + id + ": " + (e && e.stack || e)); process.exitCode = 1; }
  finally { if (c) await c.stop(); await browser.close(); }
})();
