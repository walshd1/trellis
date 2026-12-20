/* Red team R15-05 in a real browser (js/spaces/p2p-app.js create, js/spaces/p2p-ui.js): remembering the P2P group's admin key is a choice
   made at creation, off by default (docs/SECURITY-MODEL.md 5c).
   R15S-05a the create form has a "Remember the admin key on this device" switch, unticked, with the help text; a group made
            without ticking it: the recovery code is shown, the admin key works until the page closes, and after a reload the
            device holds no admin key (nothing under "p2p-admin:" in IndexedDB "trellis-identity"), so a pairing offer is
            refused until the recovery code is typed.
   R15S-05b ticked: after a reload the device still holds the admin key and can show a pairing offer.
   R15S-01  a junk roster op persisted in IndexedDB "trellis-peer" (correct id, no valid signature: what a paired device
            could pass on before R15-01) is refused on load and deleted from storage.
   Run: node app/test/p2p-admin-key.smoke.js   (ONLY=R15S-05a to run one case) */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const S_ = suite("p2p-admin-key.smoke.js");
/** A device: one more page (c.open) on the app served over HTTP. */
async function device(c) {
  const p = await c.open();
  await p.evaluate(() => { TrellisStorage.meta.set("deviceName", "Laptop"); TrellisStorage.meta.set("p2p", { on: true }); });
  return { p, ctx: p.ctx, ev: (f, a) => p.evaluate(f, a) };
}
const openP2p = async D => { await D.ev(() => TrellisP2P.open()); await D.p.waitForSelector("[data-p2p]", { timeout: 15000 }); await D.p.waitForFunction(() => typeof TrellisP2PApp === "object" && !!TrellisP2PApp.current, null, { timeout: 15000 }); };
const reload = async D => { await D.p.reload(); await D.p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 20000 }); await D.ev(() => TrellisP2P.load()); };
const adminRecords = D => D.ev(() => new Promise(res => { const q = indexedDB.open("trellis-identity"); q.onsuccess = () => { const d = q.result; const names = [...d.objectStoreNames]; if (!names.length) return res([]); const t = d.transaction(names, "readonly"); const out = []; let left = names.length; names.forEach(nm => { const k = t.objectStore(nm).getAllKeys(); k.onsuccess = () => { out.push(...k.result.map(String)); if (!--left) res(out.filter(x => /^p2p-admin:/.test(x))); }; }); }; q.onerror = () => res([]); }));
const pairOffer = D => D.ev(async () => { const a = await TrellisP2P.load(); try { const t = await a.pairOffer(); a.cancel(); return t.slice(0, 12); } catch (e) { return "refused:" + (e.code || e); } });
async function create(D, tick) {
  await openP2p(D);
  await D.p.fill('form[data-form="p2p-create"] input[name="name"]', "Home");
  if (tick) await D.p.check('form[data-form="p2p-create"] input[name="remember"]');
  await D.p.click('form[data-form="p2p-create"] button.primary');
  await D.p.waitForSelector("[data-p2p-code]", { timeout: 20000 });
  return (await D.p.textContent("[data-p2p-code]")).trim();
}

/* A case gets dev(), which opens a device on the app served over HTTP at #next (1280 × 900). */
const T = (id, fn) => S_.T(id, c => fn({ ok: c.ok, dev: () => device(c) }), { http: true, noPage: true, hash: "#next", height: 900 });

S_.run(async () => {
  await T("R15S-05a", async ({ ok, dev }) => {
    const A = await dev(); await openP2p(A);
    const box = await A.p.$('form[data-form="p2p-create"] input[type="checkbox"][name="remember"]');
    ok(!!box && !(await box.isChecked()), "the create form has a remember switch, unticked by default");
    const help = await A.p.textContent('form[data-form="p2p-create"] p.muted');
    ok(/recovery code/.test(help || "") && /never be changed/.test(help || ""), "with a help text: the recovery code is needed once the page closes; the admin key never changes");
    const code = await create(A, false);
    ok(/^[A-Z2-7]{4}(-[A-Z2-7]{4}){6}$/.test(code), "the recovery code is shown once");
    ok(/^TRELLIS-P2P:/.test(await pairOffer(A)), "until the page closes the admin key is at hand (a pairing offer)");
    ok((await adminRecords(A)).length === 0, "nothing of the admin key is stored in IndexedDB");
    await reload(A);
    ok(await A.ev(async () => !(await (await TrellisP2P.load()).hasAdmin())), "after a reload the device holds no admin key");
    ok(await pairOffer(A) === "refused:needs_admin", "a pairing offer needs the recovery code first");
    ok(await A.ev(async c => (await TrellisP2P.load()).unlockAdmin(c, false), code), "the recovery code unlocks it again");
  });
  await T("R15S-05b", async ({ ok, dev }) => {
    const A = await dev(); await create(A, true);
    ok((await adminRecords(A)).length === 1, "ticked: the admin key is kept (non-extractable) in IndexedDB");
    await reload(A);
    ok(await A.ev(async () => (await TrellisP2P.load()).hasAdmin()), "after a reload the device still holds it");
    ok(/^TRELLIS-P2P:/.test(await pairOffer(A)), "and shows a pairing offer without the code");
  });
  await T("R15S-01", async ({ ok, dev }) => {
    const A = await dev(); await create(A, false);
    // junk a paired device passed on before ops were verified on arrival: a well-formed op with a correct id and no valid
    // signature, persisted in IndexedDB "trellis-peer"
    const junkId = await A.ev(async () => {
      const app = await TrellisP2P.load(); const g = app.group(); const gen = app.conf().genesis; const me = await TrellisIdentity.get();
      const body = { v: 1, ch: g.ch, parents: [gen], at: "0000000000000zzzzjunk", by: me.kid, op: { type: "nodes", kid: me.kid, add: ["junk1"] } };
      const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TrellisRoster.canon(body))))].map(x => x.toString(16).padStart(2, "0")).join("");
      const db = TrellisP2PApp.peerDb(); await db.put("roster", id, Object.assign({}, body, { id, sig: "AAAA" })); await db.flush(); return id;
    });
    await reload(A);
    const r = await A.ev(async id => { const app = await TrellisP2P.load(); const all = await TrellisP2PApp.peerDb().all("roster"); return { inDb: all.some(o => o && o.id === id), inRoster: app.roster().has(id), size: app.roster().size }; }, junkId);
    ok(!r.inRoster && r.size === 2, "on load the roster refuses the persisted junk op (its signature does not verify)");
    ok(!r.inDb, "and it is deleted from IndexedDB");
  });
});
