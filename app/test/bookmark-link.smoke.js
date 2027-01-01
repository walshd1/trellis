/* Linked computers (js/projects/bookmark-link.js, js/projects/bookmark-run.js): the page's side of signed bookmarks. Two pages
 * stand for two computers; the test carries the synced setting between them, and a stand-in for the desktop shell makes the
 * messages (the real keys, digits and refusals are tested in desktop/src-tauri/src/signed_marks.rs).
 *   BML-01 two computers link: the three messages in order, one question on each, the library left clean
 *   BML-02 one says no, a failed step, a closed dialog: nothing is linked and the attempt is over
 *   BML-03 hostile or old entries in the library are left out, and a hostile name is shown as text
 *   BML-04 a bookmark from a computer that is not linked: refused, with the way to link it; removing a computer
 * Run: node app/test/bookmark-link.smoke.js */
"use strict";
const { suite } = require("./smoke-lib.js");
const { until } = require("./browser-lib.js");
const { T, run } = suite("bookmark-link smoke");
/** The shell's stand-in: messages that name their step, and a list. @param {string} me */
const SHELL = me => {
  const X = window.__sh = { calls: [], list: [], yes: true, fail: null, hello: null };
  const invoke = async (c, a) => {
    X.calls.push(c); if (X.fail === c) throw "Linking failed: start again"; const J = JSON.stringify;
    if (c === "bookmark_links") return { me, list: X.list.slice() };
    if (c === "bookmark_link_start") return J({ n: me, c: "commit" });
    if (c === "bookmark_link_answer") { X.other = JSON.parse(a.hello).n; return J({ n: me, k: me, r: "r" }); }
    if (c === "bookmark_link_reveal") { X.other = JSON.parse(a.answer).n; return J({ k: me, r: "r" }); }
    if (c === "bookmark_link_confirm") { X.reveal = a.reveal; if (X.yes) X.list.push({ k: "k-" + X.other, name: X.other, at: 1 }); return X.yes; }
    if (c === "bookmark_link_remove") { X.list = X.list.filter(l => l.k !== a.k); return null; }
    if (c === "bookmark_open") throw "bookmark:unlinked";
    return null;
  };
  window.__TAURI__ = { core: { invoke } }; W5BUI.test.tauri = true;
};
const open = async p => { await p.evaluate(() => Lazy.load("w5b-bm")); await p.evaluate(() => ACT["bml-open"]()); await until(p, () => !!document.querySelector("#modalWrap .bml .row-btns")); };
/** Bring both pages' linking messages together, as the library's merge does per entry. */
const carry = async (a, b) => {
  const [x, y] = [await a.evaluate(() => S.settings.bookmarkLink || {}), await b.evaluate(() => S.settings.bookmarkLink || {})];
  for (const p of [a, b]) await p.evaluate(m => setSetting("bookmarkLink", m), Object.assign({}, x, y));
};
const text = p => p.evaluate(() => document.querySelector("#modalWrap").innerText);
const calls = p => p.evaluate(() => window.__sh.calls.filter(c => c !== "bookmark_links").map(c => c.replace("bookmark_link_", "")).join());

run(async () => {
  await T("BML-01", async ({ p, ok, ctx }) => {
    const other = await ctx.browser().newContext(), q = await other.newPage(); await q.goto(p.url()); // its own profile: two tabs of one would share storage
    await until(q, () => typeof S !== "undefined" && S.ready === true);
    await p.evaluate(SHELL, "Laptop"); await q.evaluate(SHELL, "Study PC");
    await open(p); await open(q);
    ok(/No other computer is linked/.test(await text(p)), "nothing is linked at first");
    await p.click('[data-act="bml-start"]'); await until(p, () => /Waiting/.test(document.querySelector("#modalWrap").innerText));
    await carry(p, q); await until(q, () => !!document.querySelector('[data-act="bml-answer"]'));
    ok(/Link with Laptop/.test(await text(q)), "the other computer offers to link with the first");
    ok(await p.evaluate(() => !document.querySelector('[data-act="bml-answer"]')), "the first is not offered its own attempt");
    await q.click('[data-act="bml-answer"]'); await until(q, () => !!Object.keys(S.settings.bookmarkLink).find(k => k.endsWith(":2")));
    await carry(p, q); await until(p, () => /Linked\./.test(document.querySelector("#modalWrap").innerText));
    await carry(p, q); await until(q, () => /Linked\./.test(document.querySelector("#modalWrap").innerText));
    ok(await calls(p) === "start,reveal,confirm" && await calls(q) === "answer,confirm", "each step once, in order: " + await calls(p) + " | " + await calls(q));
    ok(await p.evaluate(() => window.__sh.reveal === null) && await q.evaluate(() => JSON.parse(window.__sh.reveal).k === "Laptop"), "only the one that answered checks a reveal");
    ok(/Study PC/.test(await text(p)) && /Laptop/.test(await text(q)), "each lists the other");
    ok(await q.evaluate(() => Object.keys(S.settings.bookmarkLink).length === 0), "the messages are taken out of the library");
    ok(await p.evaluate(() => TrellisSync.SYNC_KEYS ? TrellisSync.SYNC_KEYS.includes("bookmarkLink") : true), "the setting syncs");
    await other.close();
  });

  await T("BML-02", async ({ p, ev, ok }) => {
    await ev(SHELL, "Laptop"); await open(p);
    const answer = () => ev(() => { const k = Object.keys(S.settings.bookmarkLink).find(k => k.endsWith(":1")), at = Date.now(); setSetting("bookmarkLink", { ...S.settings.bookmarkLink, [k.replace(/1$/, "2")]: { m: '{"n":"Study PC"}', at, updatedAt: at } }); });
    await ev(() => { window.__sh.yes = false; }); await p.click('[data-act="bml-start"]'); await until(p, () => Object.keys(S.settings.bookmarkLink || {}).length === 1); await answer();
    await until(p, () => /Not linked/.test(document.querySelector("#modalWrap").innerText)); ok(await ev(() => !window.__sh.list.length), "the person's no links nothing");
    await ev(() => { window.__sh.yes = true; window.__sh.fail = "bookmark_link_reveal"; setSetting("bookmarkLink", {}); }); await p.click('[data-act="bml-start"]'); await until(p, () => Object.keys(S.settings.bookmarkLink).length === 1); await answer();
    await until(p, () => /Linking failed/.test(document.querySelector("#modalWrap").innerText)); ok(await ev(() => !window.__sh.list.length && !!document.querySelector('[data-act="bml-start"]')), "a step the shell refuses ends the attempt, and a new one can start");
    await ev(() => { window.__sh.fail = null; window.__sh.calls = []; setSetting("bookmarkLink", {}); }); await p.click('[data-act="bml-start"]'); await until(p, () => Object.keys(S.settings.bookmarkLink).length === 1);
    await ev(() => closeModal()); await answer(); await ev(() => new Promise(r => setTimeout(r, 1500)));
    ok(await calls(p) === "start", "closing the dialog gives the attempt up: " + await calls(p));
  });

  await T("BML-03", async ({ p, ev, ok }) => {
    await ev(SHELL, "Laptop"); const hello = n => JSON.stringify({ n, c: "x" });
    await ev(([bad, now]) => setSetting("bookmarkLink", Object.assign(JSON.parse(bad), { "old:1": { m: '{"n":"Old","c":"x"}', at: now - 2 * 864e5 }, "ahead:1": { m: '{"n":"Ahead","c":"x"}', at: now + 2 * 864e5 } })),
      [JSON.stringify({ "a:1": null, "b:1": { m: 5, at: Date.now() }, "c:1": { m: "not json", at: Date.now() }, "d:9": { m: hello("Nine"), at: Date.now() }, "e f:1": { m: hello("Space"), at: Date.now() }, "g:1": { m: hello("x".repeat(2000)), at: Date.now() }, "h:1": { m: "null", at: Date.now() } }), Date.now()]);
    await open(p); ok(await ev(() => !document.querySelector('[data-act="bml-answer"]') && !!document.querySelector('[data-act="bml-start"]')), "nothing in them is an offer");
    await ev(m => { const at = Date.now(); setSetting("bookmarkLink", { "z:1": { m, at, updatedAt: at } }); }, hello('<img src=x onerror="window.__ran=1">'));
    await until(p, () => !!document.querySelector('[data-act="bml-answer"]')); ok(/Link with <img/.test(await text(p)) && await ev(() => !window.__ran && !document.querySelector("#modalWrap img")), "a name is shown as text");
  });

  await T("BML-04", async ({ p, ev, ok, go }) => {
    await ev(SHELL, "Laptop"); await ev(() => { window.__sh.list = [{ k: "k1", name: "Old PC", at: 1 }]; const q = createProject({ name: "P" }); q.bookmarks = [{ id: "b", title: "Build", kind: "command", target: "make", sig: { k: "k9", s: "s" } }]; saveProject(q); window.__q = q.id; });
    await go("project-" + await ev(() => window.__q)); await p.click("#viewBody .w5b-bm"); await until(p, () => !!document.querySelector("#modalWrap .w5b-code"));
    ok(/isn't linked to this one/.test(await text(p)), "says the computer isn't linked");
    await p.click('#modalWrap [data-act="bml-open"]'); await until(p, () => !!document.querySelector('[data-act="bml-remove"]'));
    await p.click('[data-act="bml-remove"]'); await until(p, () => /Removed\./.test(document.querySelector("#modalWrap").innerText));
    ok(await ev(() => !window.__sh.list.length && !document.querySelector('[data-act="bml-remove"]') && document.querySelector("#modalWrap").contains(document.activeElement)), "a removed computer leaves the list, and the focus stays in the dialog");
  });
});
