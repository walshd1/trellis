/* Slip-box tools, start-up part (ZettelTools; prefix w12n; CONTRACT.md notes chapter, "Slip-box tools"). The tools themselves (copy a
 * note's ID or link, change its ID, #tag autocomplete, the [[ index warm-up, the note head, outline and local graph, footnotes,
 * ```query blocks, large attachments of an import) are js/notes/zettel-note-tools.js, in the Lazy group "editor" of
 * js/notes/editor-core.js: everything they draw is on a page (a note is a page), which waits for that group. ZettelTools is defined
 * here (citation styles add to it, the "cite" group) with the #tag autocomplete's key listener at its old place.
 * Citation formatting comes from js/notes/csl.js (Csl, the Lazy group "cite").
 * The second module, ZKX (prefix zkx), is the start-up side of the slip-box extras: the Lazy group "zettelkasten"
 * (js/notes/zettel-more-ui.js; Features → Slip box tools, featZettelkasten, following zk.on until set), its ACT stubs, tabs,
 * whiteboard card hooks, the CSS snippets Settings section and the live folder (js/notes/zettel-folder.js). Settings →
 * Citation styles (js/notes/citation-styles.js) keeps its place at the end.
 * Globals: ZettelTools {csl, perf, test, files, lastCopy, tacKey, … (js/notes/zettel-note-tools.js)}, ZKX {load(), M, test}.
 * Registers: zkx-focus / -xh / -board stubs; AFTER, SETTINGS_SECTIONS (zkx-css, w12n-csl), SETTINGS_CATEGORY_OF,
 * PALETTE_PROVIDERS, ZK.tabs / setExtra, Layers edg:embed.html, Edgeless._.hooks.topbar. Loads at start-up.
 * Tests: test/csl-citations.smoke.js (ZettelTools-xx), test/csl-citations.test.js, test/slip-box-extras.smoke.js (ZKX-xx), test/features.smoke.js, test/notes-lazy.smoke.js. */
"use strict";
const ZettelTools = globalThis.document && globalThis.ZK && ZK.createNote && globalThis.AFP ? { get csl() { try { return Csl; } catch (e) { return undefined; } }, perf: {}, test: {}, files: [], lastCopy: "" } : null; // csl: the Lazy group "cite"
if (ZettelTools) window.addEventListener("keydown", e => { if (ZettelTools.tacKey) ZettelTools.tacKey(e); }, true); // #tag autocomplete keys (js/notes/zettel-note-tools.js)
/* Slip-box extras (prefix zkx), start-up registrations: CONTRACT.md "Slip-box extras". */
const ZKX = (() => {
  if (!globalThis.document || !globalThis.ZK || !ZK.tabs) return null;
  const X = { M: null, test: {} };
  let lp = null;
  const load = X.load = () => lp || (lp = Lazy.load("zettelkasten").then(() => X.M, e => { lp = null; throw e; }));
  /* The slip box's extra views and tools as a Lazy group (CONTRACT.md section 5 "Lazy groups"): loaded when the browser is idle
     while Settings → Choose how Trellis works → Features → Slip box tools is on (featZettelkasten; unset, it follows the
     Zettelkasten switch zk.on), and on first use as before. */
  Lazy.group("zettelkasten", { files: ["js/notes/zettel-more-ui.js"], needs: ["cite", "zkview"], key: "featZettelkasten", def: s => !!(s.zk && s.zk.on), eager: "idle", kb: 61, area: "notes", tools: ["zettlr"],
    label: () => LX("lzf.zk", "Slip box tools"), help: () => LX("lzf.zkH", "Extra slip box views and tools, made ready in the background. Until you set it, it follows the Zettelkasten switch.") });
  const again = () => load().then(() => renderBody(), () => {});
  "focus xh board".split(" ").forEach(a => { const n = "zkx-" + a, f = (el, e, c) => load().then(() => ACT[n] !== f && ACT[n](el, e, c)); ACT[n] = f; });
  [["zk-table", "afe.slash.table", "Table", "table"], ["zk-reg", "zkx.tabReg", "Register", "reg"], ["zk-stats", "tw2.statsTitle", "Statistics", "stats"]].forEach(([r, k, fb, f]) => ZK.tabs.push({ r, label: () => LX(k, fb), title: () => LX(k, fb), body: () => (X.M ? X.M[f]() : (again(), "")) }));
  let css = 0;
  AFTER.push(m => {
    if (!css++ && (S.settings.customCss || {}).on !== false && ((S.settings.customCss || {}).items || []).length) load(); // CSS snippets (row 124)
    if (m && (m.kind === "afp-page" || m.kind === "edg-page") && ZK.on()) load().then(M => M.after(m));
  });
  const fill = (id, f) => { load().then(M => { const el = document.getElementById(id); if (el) el.outerHTML = M[f](ZK.cfg()); }, () => {}); return `<div id="${id}"></div>`; }; // no re-render
  ZK.setExtra.push(c => (X.M ? X.M.setHTML(c) : fill("zkx-setph", "setHTML")));
  SETTINGS_SECTIONS.push({ id: "zkx-css", title: () => LX("zkx.cssTitle", "CSS snippets"), html: () => (X.M ? X.M.cssHTML() : fill("zkx-cssph", "cssHTML")) });
  SETTINGS_CATEGORY_OF["zkx-css"] = "appearance";
  document.addEventListener("DOMContentLoaded", () => { const R = Edgeless._; // whiteboard cards (row 126); edgeless loads later
    R.hooks.topbar.push(() => (ZK.on() && !R.ro() ? R.btn("zkx-board", "zkbox", LX("zkx.board", "Add slip-box notes"), {}) : ""));
    Layers.add("edg:embed.html", (args, inner) => (X.M ? X.M.card(args[0], inner(args)) : inner(args)));
  }, { once: true });
  PALETTE_PROVIDERS.push(() => [["focus", "Focus mode"], ["xh", "Extract heading into a new note"]].map(([a, fb]) => ({ group: "Commands", label: () => { if (!ZK.on()) throw new Error("off"); return LX("zkx." + a, fb); }, run: () => setTimeout(() => ACT["zkx-" + a](null, null, {}), 0) })));
  if (TrellisStorage.meta.get("zkxFolder", null)) setTimeout(() => load().then(() => lzJS("notes/zettel-folder")).then(() => ZKF.boot()).catch(() => {}), 1500); // live folder (row 102)
  return X;
})();
/* Settings → Citation styles keeps its place here; the section is js/notes/citation-styles.js (the Lazy group "cite" of
   js/notes/search.js), filled once the group is loaded. */
if (ZettelTools) {
  Lazy.settings("cite", { id: "w12n-csl", title: () => LX("w12n.cslTitle", "Citation styles"), html: () => (ZettelTools && ZettelTools.cslSettingsHTML ? ZettelTools.cslSettingsHTML() : "") });
  if (window.SETTINGS_CATEGORY_OF && typeof window.SETTINGS_CATEGORY_OF === "object") window.SETTINGS_CATEGORY_OF["w12n-csl"] = "general";
}
