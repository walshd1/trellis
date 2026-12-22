/* Settings → Notes → Templates and daily notes: the section's HTML (section w11n), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/notes/templates-and-daily-ui.js, which hands the names it needs over in Lazy.ctx("w11n"). Loads lazily: the Lazy group
 * "w11n" (js/notes/templates-and-daily-ui.js), when Settings first draws the section. Tests: test/wave11-notes.smoke.js (W11N-xx), test/csl-citations.smoke.js. */
"use strict";
(function () {
  const IT = LXP("w11n.");
  const C = WikiLinks;
  const LC = Lazy.ctx("w11n");
  const { templates, tplFor, dailyTpl, zkOn, titleOf, lang, now, TYPES, typeLabel, dayFmt } = LC;
  LC["w11n"] = () => {
      const ts = templates(); const opt = (cur, sel) => `<option value="" ${!sel ? "selected" : ""}>${esc(IT("none", "None"))}</option>` + ts.map(t => `<option value="${esc(t.id)}" ${sel && sel.id === t.id ? "selected" : ""}>${esc(titleOf(t))}</option>`).join("");
      return `<p class="muted">${esc(IT("setSub", "Templates are pages under the Templates page. New slip-box notes of a type and new daily notes start from the template chosen here."))}</p>`
        + `<div class="hstack w11n-wrap"><button type="button" class="btn" data-act="w11n-tpl-open">${esc(IT("openTpl", "Open the Templates page"))}</button><button type="button" class="btn" data-act="w11n-starters">${esc(IT("starters", "Add starter templates"))}</button><button type="button" class="btn" data-act="w11n-today">${esc(IT("today", "Today's note"))}</button></div>`
        + (zkOn() ? TYPES.map(t => `<label>${esc(IT("defFor", "Template for new {type} notes", { type: typeLabel(t) }))}<select class="ctl" data-act-change="w11n-set-def" data-what="${t}">${opt(t, tplFor(t))}</select></label>`).join("") : "")
        + `<label>${esc(IT("defDaily", "Template for daily notes"))}<select class="ctl" data-act-change="w11n-set-def" data-what="daily">${opt("daily", dailyTpl())}</select></label>`
        + `<label>${esc(IT("dayFmt", "Daily note title format"))}<input class="ctl" data-act-change="w11n-set-fmt" value="${esc(dayFmt())}" style="max-width:220px"><span class="muted w11n-small">${esc(IT("dayFmtSub", "For example YYYY-MM-DD or dddd D MMMM YYYY. Today: {ex}", { ex: C.formatDate(now(), dayFmt(), lang()) }))}</span></label>`;
    };
})();
