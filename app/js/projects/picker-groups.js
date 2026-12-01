/* Project pickers: active first, Someday / Waiting grouped (w6u).
 * Loads at start-up (an index.html script).
 * Tests: wave6-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w6u.");
  const $all = $$;
  const W = W6U;

  /* ======================================================================
     3. PROJECT PICKERS: ACTIVE FIRST, SOMEDAY / WAITING UNDER THEIR OWN HEADING (Mindwtr A20)
     ====================================================================== */
  const PARKED = new Set(["someday", "waiting"]);
  const projOfVal = v => { if (!v) return null; const id = String(v).replace(/^p:/, ""); const p = S.projects && S.projects[id]; return p && !p.deletedAt ? p : null; };
  /** Regroup a project select: active projects first, Someday / Waiting ones in their own optgroup; false when it is not a single project select. */
  function groupProjectSelect(sel) {
    if (!sel || sel.tagName !== "SELECT" || sel.multiple) return false;
    const opts = [...sel.querySelectorAll("option")]; if (!opts.some(o => projOfVal(o.value))) return false;
    const parked = opts.filter(o => { const p = projOfVal(o.value); return p && PARKED.has(p.status); });
    let grp = sel.querySelector(":scope > optgroup.w6u-parked");
    if (!parked.length) { if (grp && !grp.children.length) grp.remove(); return false; }
    if (parked.every(o => o.parentElement === grp) && grp === sel.lastElementChild) return false;
    if (!grp) { grp = document.createElement("optgroup"); grp.className = "w6u-parked"; grp.label = IT("pgParked", "Someday and waiting projects"); }
    const v = sel.value;
    parked.sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach(o => grp.appendChild(o));
    sel.appendChild(grp); [...sel.querySelectorAll("optgroup:not(.w6u-parked)")].forEach(g => { if (!g.children.length) g.remove(); });
    if (sel.value !== v) sel.value = v;
    return true;
  }
  W.groupProjectSelect = groupProjectSelect;
  const groupAll = root => { try { $all("select", root || document).forEach(groupProjectSelect); } catch (e) { console.error(e); } };
  let pgQueued = false;
  const pgObs = new MutationObserver(muts => {
    if (pgQueued) return;
    if (!muts.some(m => [...m.addedNodes].some(n => n.nodeType === 1 && (n.tagName === "SELECT" || n.tagName === "OPTION" || (n.querySelector && n.querySelector("select")))))) return;
    pgQueued = true; Promise.resolve().then(() => { pgQueued = false; groupAll(); });
  });
  if (document.body) pgObs.observe(document.body, { childList: true, subtree: true });
})();
