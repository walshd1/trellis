/* The "hold to nest" hint text and style of the sidebar drag (js/projects/sidebar-drag.js); Convert-to-project default
 * explained (w7u).
 * Loads at start-up (an index.html script).
 * ACT handlers: w7u-tp-set. Registers: AFTER, Layers: act:d-to-project.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $1 = (s, r = document) => r.querySelector(s);
  const $all = $$;

  /* ======================================================================
     THINGS: NESTING NEEDS A SHORT HOVER (OR ALT); CONVERT-TO-PROJECT DEFAULT EXPLAINED
     ====================================================================== */
  // the drag itself (the hold, the hint class w7u-sd-wait and the switch to nesting) is in js/projects/sidebar-drag.js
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
      } catch (e) { /* an extra on the page: it works without */ }
      return r;
    });
  }
  // the setting is in a lazily loaded Settings section (Lazy group w5u-lists): focus it once that has arrived
  /* "Change the default" opens Settings and focuses the setting. Its section (Lazy group w5u-lists) is drawn by a batched
     redraw some time after its file loads, so this looks for the control every 100 ms (for up to 5 s) rather than once after
     a fixed delay, which missed it on a slow machine (wave7-ui W7U-11). */
  ACT["w7u-tp-set"] = () => {
    closeModal(); go("settings/general");
    let n = 0; const tryFocus = () => { if (S.route !== "settings/general") return; const s = $1('#viewBody select[data-k="toProjExpand"]'); if (s) { try { s.scrollIntoView({ block: "center" }); } catch (e) { /* scrolling or focus is a convenience */ } s.focus(); } else if (++n < 50) setTimeout(tryFocus, 100); };
    Lazy.load("w5u-lists").then(() => setTimeout(tryFocus, 50));
  };

  addStyle(`
  #side .pnav.w7u-sd-wait{position:relative}
  #side .pnav.w7u-sd-wait::after{content:attr(data-w7u-hold);position:absolute;inset-inline-end:6px;top:50%;transform:translateY(-50%);font-size:10.5px;color:var(--muted);background:var(--surface);padding:0 4px;border-radius:4px;pointer-events:none}
  .w7u-link{background:none;border:0;padding:0;color:var(--accent);text-decoration:underline;cursor:pointer;font:inherit}
  `);
})();
