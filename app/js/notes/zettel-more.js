/* Slip-box extras, start-up part (prefix zkx): registrations only; CONTRACT.md "Slip-box extras". Tests: test/zk-more.smoke.js. */
"use strict";
const ZKX = (() => {
  if (!globalThis.document || !globalThis.ZK || !ZK.tabs) return null;
  const X = { M: null, test: {} };
  let lp = null;
  const load = X.load = () => lp || (lp = lzJS("notes/zettel-more-ui").then(() => X.M, e => { lp = null; throw e; }));
  const again = () => load().then(() => renderBody(), () => {});
  "focus xh board".split(" ").forEach(a => { const n = "zkx-" + a, f = (el, e, c) => load().then(() => ACT[n] !== f && ACT[n](el, e, c)); ACT[n] = f; });
  [["zk-table", "afe.slash.table", "Table", "table"], ["zk-reg", "zkx.tabReg", "Register", "reg"], ["zk-stats", "tw2.statsTitle", "Statistics", "stats"]].forEach(([r, k, fb, f]) => ZK.tabs.push({ r, label: () => LX(k, fb), title: () => LX(k, fb), body: () => (X.M ? X.M[f]() : (again(), "")) }));
  let css = 0;
  AFTER.push(m => {
    if (!css++ && (S.settings.customCss || {}).on !== false && ((S.settings.customCss || {}).items || []).length) load(); // CSS snippets (row 124)
    if (m && (m.kind === "afp-page" || m.kind === "edg-page") && ZK.on()) load().then(M => M.after(m));
  });
  ZK.setExtra.push(c => (X.M ? X.M.setHTML(c) : (again(), "")));
  SETTINGS_SECTIONS.push({ id: "zkx-css", title: () => LX("zkx.cssTitle", "CSS snippets"), html: () => (X.M ? X.M.cssHTML() : (again(), "")) });
  SETTINGS_CATEGORY_OF["zkx-css"] = "appearance";
  const R = Edgeless._; // whiteboard: slip-box notes as cards (row 126)
  if (R) {
    R.hooks.topbar.push(() => (ZK.on() && !R.ro() ? R.btn("zkx-board", "zkbox", LX("zkx.board", "Add slip-box notes"), {}) : ""));
    Layers.add("edg:embed.html", (args, inner) => (X.M ? X.M.card(args[0], inner(args)) : inner(args)));
  }
  PALETTE_PROVIDERS.push(() => [["focus", "Focus mode"], ["xh", "Extract heading into a new note"]].map(([a, fb]) => ({ group: "Commands", label: () => { if (!ZK.on()) throw new Error("off"); return LX("zkx." + a, fb); }, run: () => setTimeout(() => ACT["zkx-" + a](null, null, {}), 0) })));
  if (TrellisStorage.meta.get("zkxFolder", null)) setTimeout(() => load().then(() => lzJS("notes/zettel-folder")).then(() => ZKF.boot()).catch(() => {}), 1500); // live folder (row 102)
  return X;
})();
