/* Break message: ${duration} = time worked since the last break (w7u).
 * Loads at start-up (an index.html script).
 * Registers: ALERT_AFTER, Pipes: break:msg, sp:settings.
 * Tests: wave7-ui.smoke.js.
 */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $all = $$;
  const W = W7U;

  /* ======================================================================
     3. BREAK MESSAGE ${duration} (Super Productivity SP-I09)
     ====================================================================== */
  const DUR = "${duration}";
  const workedText = () => { try { return typeof SPX !== "undefined" && typeof SP !== "undefined" ? SP.fmtHM(SPX.noBreak) : ""; } catch (e) { return ""; } };
  W.fillBreak = (msg, dur) => String(msg || "").split(DUR).join(dur == null ? workedText() : dur);
  Pipes.add("break:msg", (msg, hm) => (msg.includes(DUR) ? W.fillBreak(msg, hm) : msg)); // the notification text (js/tasks/super-productivity-extras.js spBreakAlertFx)
  ALERT_AFTER.push(() => {
    try { $all(".alert.sp-break .w5u-brkmsg").forEach(m => { const raw = ((S.settings.sp || {}).breakMsg || "").trim(); if (raw.includes(DUR)) m.textContent = W.fillBreak(raw); }); } catch (e) {}
  });
  Pipes.add("sp:settings", h => {
    const i = h.indexOf('data-k="sp.breakMsg"'); if (i < 0) return h; const j = h.indexOf("</label>", i); if (j < 0) return h;
    return h.slice(0, j + 8) + `<p class="muted w7u-small w7u-brkhint">${esc(IT("brkDur", "Tip: ${duration} in the message shows how long you have worked since your last break."))}</p>` + h.slice(j + 8);
  });
})();
