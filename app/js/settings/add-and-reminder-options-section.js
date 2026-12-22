/* Settings → Adding tasks: the section's HTML (section spv-add), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/settings/add-and-reminder-options.js, which hands the names it needs over in Lazy.ctx("spv-add"). Loads lazily: the Lazy group
 * "spv-add" (js/settings/add-and-reminder-options.js), when Settings first draws the section. Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js. */
"use strict";
(function () {
  const { T, addTop } = spvChecklist._h;
  const C = Lazy.ctx("spv-add");
  const { sw } = C;
  C["spv-add"] = () => `${sw("spvReparse", S.settings.spvReparse !== false, T("setReparse"), T("setReparseSub"))}${sw("spvAddTop", addTop(), T("setTop"))}
    <div class="fl-grid"><label class="lbl">${esc(T("setEst"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstTask" value="${esc(S.settings.spvEstTask || "")}"></label><label class="lbl">${esc(T("setEstSub"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstSub" value="${esc(S.settings.spvEstSub || "")}"></label></div><p class="muted spv-small">${esc(T("setEstHint"))}</p>
    <label class="lbl">${esc(T("setNotesTpl"))}<textarea class="ctl" rows="3" data-act-change="spv-set-s" data-k="spvNotesTpl" placeholder="${esc(T("setNotesTplPh"))}">${esc(S.settings.spvNotesTpl || "")}</textarea></label>`;
})();
