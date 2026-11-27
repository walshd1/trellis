/* AI builder entry points: chat "Make changes", starter space, whiteboard and picture AI, page chat context (aib; lazy ai-build/canvas/context.js). */
"use strict";
(() => {
  const L = k => LX("aib." + k), H = { build: false };
  const B = () => lzJS("ai/ai-build"), lz = { 0: B, c: () => B().then(() => lzJS("ai/ai-canvas")), x: () => B().then(() => lzJS("ai/ai-context")) };
  const run = (f, m, ...a) => lz[f]().then(() => window.AIB[m](...a)).catch(e => toast(String((e && e.message) || e)));
  Layers.add("body:afa-chat", (a, inner) => inner(a).replace('<form class="afa-chat-form"', `<label class="switch aib-mode"><input type="checkbox" data-act-change="aib-mode"${H.build ? " checked" : ""}><span>${esc(L("mode"))}</span></label>$&`));
  ACT["aib-mode"] = el => { H.build = el.checked; };
  Layers.add("act:form:afa-chat", (a, inner) => { if (!H.build) return inner(a); const q = a[0].q.value; a[0].q.value = ""; return run(0, "send", q); });
  ACT["aib-start"] = () => run(0, "starter");
  PALETTE_PROVIDERS.push(() => [{ group: "Create", label: () => L("st"), run: () => ACT["aib-start"]() }]);
  AFTER.push(m => { const b = m && m.kind === "om-lib" && document.querySelector("#viewBody .om-bar"); if (b && !b.querySelector(".aib-st")) b.insertAdjacentHTML("beforeend", `<button type="button" class="btn aib-st" data-act="aib-start">${ic("spark")}${esc(L("st"))}</button>`); });
  const R = Edgeless._;
  R.hooks.menu.push(s => (R.ro() ? [] : [[L("wbBrain"), "aib-wb"]].concat(s.length ? [[L("wbTasks"), "aib-wb-tasks"], [L("wbReal"), "aib-wb-real"]] : [])));
  ["", "-tasks", "-real"].forEach(k => { ACT["aib-wb" + k] = () => { R.closeMenus(); run("c", "wb" + k); }; });
  AFE.registerBlockMenu((st, b) => (b.closest("#viewBody .afp-seg") && (b.tagName === "FIGURE" || b.querySelector(":scope > img")) ? [{ icon: "✦", label: L("img"), run: (s, x) => run("c", "touchUp", s, x) }] : []));
  DocsAI.ctxMore.push({ id: "aib", opts: () => `<optgroup label="${esc(L("more"))}">${["file", "att", "ws"].map(k => `<option value="x:aib:${k}">${esc(L("c" + k))}</option>`).join("")}</optgroup>`, pick: (v, add, pid) => run("x", "pick", v, add, pid) });
})();
