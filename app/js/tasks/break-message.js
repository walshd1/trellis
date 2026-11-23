/* Break message: ${duration} = time worked since the last break (w7u). */
"use strict";
(() => {
  const IT = LXP("w7u.");
  const $all = (s, r = document) => [...r.querySelectorAll(s)];
  const W = W7U;

  /* ======================================================================
     3. BREAK MESSAGE ${duration} (Super Productivity SP-I09)
     ====================================================================== */
  const DUR = "${duration}";
  const workedText = () => { try { return typeof SPX !== "undefined" && typeof SP !== "undefined" ? SP.fmtHM(SPX.noBreak) : ""; } catch (e) { return ""; } };
  W.fillBreak = (msg, dur) => String(msg || "").split(DUR).join(dur == null ? workedText() : dur);
  if (typeof window.spBreakAlertFx === "function") {
    const f0 = window.spBreakAlertFx;
    window.spBreakAlertFx = function (hm) {
      const sp = S.settings.sp; const raw = sp && sp.breakMsg;
      if (raw && raw.includes(DUR)) { sp.breakMsg = W.fillBreak(raw, hm); try { return f0.apply(this, arguments); } finally { sp.breakMsg = raw; } }
      return f0.apply(this, arguments);
    };
  }
  wrapGlobal("renderAlerts", orig => function () {
    const r = orig.apply(this, arguments);
    try { $all(".alert.sp-break .w5u-brkmsg").forEach(m => { const raw = ((S.settings.sp || {}).breakMsg || "").trim(); if (raw.includes(DUR)) m.textContent = W.fillBreak(raw); }); } catch (e) {}
    return r;
  });
  wrapGlobal("spSettingsHTML", orig => function () {
    const h = orig.apply(this, arguments); const i = h.indexOf('data-k="sp.breakMsg"'); if (i < 0) return h; const j = h.indexOf("</label>", i); if (j < 0) return h;
    return h.slice(0, j + 8) + `<p class="muted w7u-small w7u-brkhint">${esc(IT("brkDur", "Tip: ${duration} in the message shows how long you have worked since your last break."))}</p>` + h.slice(j + 8);
  });
})();
