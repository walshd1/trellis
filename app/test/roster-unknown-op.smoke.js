/* Red team R16-07 in a real browser (js/spaces/spaces-ui.js): an end-to-end encrypted space whose roster holds an operation of a type
   this version does not know shows "update the app" on its members screen.
   R16S-07  a space record with e2eUpdate (js/spaces/spaces-e2e.js warnOf: flags.update, set by refresh() on an unknown op type)
            shows the warning, in English and in another language; without it, none.
   Run: node app/test/roster-unknown-op.smoke.js   (ONLY=R16S-07 to run one case) */
"use strict";
const { suite } = require("./smoke-lib.js"); // the shared runner: blocked network, page errors fail a case
const S_ = suite("roster-unknown-op.smoke.js");
/** A device: one more page (c.open) on the app served over HTTP. */
async function device(c) {
  const p = await c.open();
  return { p, ctx: p.ctx, ev: (f, a) => p.evaluate(f, a) };
}
/* A case gets dev(), which opens a device on the app served over HTTP at #next (1280 × 900). */
const T = (id, fn) => S_.T(id, c => fn({ ok: c.ok, dev: () => device(c) }), { http: true, noPage: true, hash: "#next", height: 900 });

S_.run(async () => {
  await T("R16S-07", async ({ ok, dev }) => {
    const A = await dev();
    const ws = "spAAAAAAAAAAAAAAAAAAAAAA";
    const put = upd => A.ev(([ws, upd]) => { const c = TrellisStorage.meta.get("spaces", null) || { on: true, list: {} }; c.on = true; c.list[ws] = Object.assign({ host: "http://127.0.0.1:9", spaceId: ws.slice(2), name: "Team", memberId: "m0123456789abcdef", role: "editor", status: "active", e2e: true, genesis: "a".repeat(64), members: [] }, upd ? { e2eUpdate: true } : {}); TrellisStorage.meta.set("spaces", c); }, [ws, upd]);
    await put(true);
    await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await A.p.waitForSelector("[data-spu]", { timeout: 10000 });
    await A.p.waitForSelector("[data-spu-update]", { timeout: 10000 });
    ok(/newer version of Trellis/.test(await A.p.textContent("[data-spu-update]")), "the members screen asks to update the app");
    await put(false); await A.ev(ws => TrellisSpaces.loadUI().then(U => U.open(ws)), ws); await A.p.waitForTimeout(300);
    ok(!(await A.p.$("[data-spu-update]")), "without the flag, no warning");
    const de = await A.ev(async () => (await (await fetch("locales/de.json")).json())["sp.e2eUpdateWarn"] || "");
    ok(/neuere Version/.test(de), "the German catalogue has it: " + de);
    ok(await A.ev(() => I18n.t("sp.e2eUpdateWarn") === I18n.EN["sp.e2eUpdateWarn"] && /newer version/.test(I18n.EN["sp.e2eUpdateWarn"])), "the page's English block has it");
  });
});
