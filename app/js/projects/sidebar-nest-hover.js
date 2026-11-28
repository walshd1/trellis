/* Sidebar nesting needs a short hover (or Alt); Convert-to-project default explained (w7u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7u-tp-set. Registers: AFTER, Layers: act:d-to-project.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;
  const say = msg => { const l = $1("#w6uLive") || $1("#w7uLive"); if (l) l.textContent = msg; };

  /* ======================================================================
     9. THINGS: NESTING NEEDS A SHORT HOVER (OR ALT); CONVERT-TO-PROJECT DEFAULT EXPLAINED
     ====================================================================== */
  const NEST_MS = 600;
  const sd = { id: null, el: null, since: 0, timer: null };
  const middle = (el, e) => { const r = el.getBoundingClientRect(); const y = e.clientY - r.top; return y >= r.height * 0.3 && y <= r.height * 0.7; };
  const clearHints = () => $all("#side .w7u-sd-wait").forEach(x => x.classList.remove("w7u-sd-wait"));
  window.addEventListener("dragstart", e => { const el = e.target.closest && e.target.closest(".pnav[data-proj-drag]"); sd.id = el ? el.dataset.projDrag : null; sd.el = null; }, true);
  window.addEventListener("dragover", e => {
    if (!sd.id) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]");
    if (!el || el.dataset.projDrag === sd.id) { sd.el = null; clearHints(); return; }
    if (sd.el !== el) { sd.el = el; sd.since = Date.now(); clearHints(); }
    if (e.altKey || !middle(el, e)) { el.classList.remove("w7u-sd-wait"); return; } // edges: reorder (js/projects/sidebar-drag.js); Alt: nest now
    if (Date.now() - sd.since >= NEST_MS) { el.classList.remove("w7u-sd-wait"); return; } // hovered long enough: nesting offered (dashed outline)
    // not yet: show the reorder line for the nearer half, plus a "hold to nest" hint
    e.preventDefault(); e.stopImmediatePropagation();
    $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in, #side .pj-over").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in", "pj-over"));
    const r = el.getBoundingClientRect(); el.classList.add(e.clientY - r.top < r.height / 2 ? "w6u-sd-before" : "w6u-sd-after", "w7u-sd-wait");
    try { e.dataTransfer.dropEffect = "move"; } catch (err) {}
    clearTimeout(sd.timer); sd.timer = setTimeout(() => { if (sd.el === el && el.classList.contains("w7u-sd-wait")) { el.classList.remove("w6u-sd-before", "w6u-sd-after", "w7u-sd-wait"); el.classList.add("w6u-sd-in"); } }, NEST_MS + 20);
  }, true);
  window.addEventListener("drop", e => {
    if (!sd.id) return; const el = e.target.closest && e.target.closest("#side [data-proj-drag]"); clearTimeout(sd.timer); clearHints();
    if (!el || el.dataset.projDrag === sd.id || e.altKey || !middle(el, e)) return;
    const dwell = sd.el === el ? Date.now() - sd.since : 0; if (dwell >= NEST_MS) return; // nest (js/projects/project-pages.js)
    e.preventDefault(); e.stopImmediatePropagation();
    $all("#side .w6u-sd-before, #side .w6u-sd-after, #side .w6u-sd-in, .pj-over").forEach(x => x.classList.remove("w6u-sd-before", "w6u-sd-after", "w6u-sd-in", "pj-over"));
    const r = el.getBoundingClientRect(); const id = sd.id; sd.id = null;
    if (window.W6U && W6U.sideReorder) W6U.sideReorder(id, el.dataset.projDrag, e.clientY - r.top >= r.height / 2);
  }, true);
  window.addEventListener("dragend", () => { sd.id = null; sd.el = null; clearTimeout(sd.timer); clearHints(); }, true);
  AFTER.push(() => { $all("#side [data-proj-drag]").forEach(el => { const h = IT("sideHold", "Hold to make a sub-project"); if (el.getAttribute("data-w7u-hold") !== h) el.setAttribute("data-w7u-hold", h); }); });
  // Convert to project: say where the default comes from.
  if (ACT["d-to-project"]) {
    Layers.add("act:d-to-project", (a, inner) => {
      const r = inner(a);
      try {
        const x = $1('#modalWrap input[name="expand"]'); const lab = x && x.closest("label");
        if (lab && !$1("#modalWrap .w7u-tpdef")) {
          const v = S.settings.toProjExpand; const things = S.settings.keyPreset === "things";
          const why = v === "on" ? IT("tpDefOn", "On by default (your setting).") : v === "off" ? IT("tpDefOff", "Off by default (your setting).") : things ? IT("tpDefThings", "On by default because you use the Things keys.") : IT("tpDefMw", "Off by default (Mindwtr); on by default with the Things keys.");
          lab.insertAdjacentHTML("afterend", `<p class="muted w7u-small w7u-tpdef">${esc(why)} <button type="button" class="linkbtn w7u-link" data-act="w7u-tp-set">${esc(IT("tpChange", "Change the default"))}</button></p>`);
        }
      } catch (e) {}
      return r;
    });
  }
  ACT["w7u-tp-set"] = () => { if (typeof closeModal === "function") closeModal(); go("settings/general"); setTimeout(() => { const s = $1('#viewBody select[data-k="toProjExpand"]'); if (s) { try { s.scrollIntoView({ block: "center" }); } catch (e) {} s.focus(); } }, 120); };

  addStyle(`
  #side .pnav.w7u-sd-wait{position:relative}
  #side .pnav.w7u-sd-wait::after{content:attr(data-w7u-hold);position:absolute;inset-inline-end:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--muted);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  .w7u-link{background:none;border:0;padding:0;color:var(--accent);text-decoration:underline;cursor:pointer;font:inherit}
  `);
})();
