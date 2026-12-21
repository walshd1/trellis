/* Settings sections of the spv features: adding tasks (short syntax on edit, add at top, default estimates, notes
 * template), reminders (all off, tracking reminder) and the bookmarklet.
 * Loads at start-up (an index.html script).
 * Tests: sp-vik.smoke.js, fixes-data.smoke.js, extension-order.smoke.js.
 */
"use strict";
(() => {
  const { T, addTop, bookmarkletCode } = spvChecklist._h;
  if (typeof SETTINGS_CATEGORY_OF !== "undefined") Object.assign(SETTINGS_CATEGORY_OF, { "spv-add": "quickadd", "spv-rem": "reminders", "spv-bm": "integrations" });
  /* ======================================================================
     Settings
     ====================================================================== */
  const sw = (k, on, label, sub, act) => `<label class="switch"><input type="checkbox" data-act-change="${act || "spv-set"}" data-k="${k}" ${on ? "checked" : ""}><span>${esc(label)}${sub ? `<div class="sub">${esc(sub)}</div>` : ""}</span></label>`;
  SETTINGS_SECTIONS.push({ id: "spv-add", title: () => T("setTitle"), html: () => `${sw("spvReparse", S.settings.spvReparse !== false, T("setReparse"), T("setReparseSub"))}${sw("spvAddTop", addTop(), T("setTop"))}
    <div class="fl-grid"><label class="lbl">${esc(T("setEst"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstTask" value="${esc(S.settings.spvEstTask || "")}"></label><label class="lbl">${esc(T("setEstSub"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvEstSub" value="${esc(S.settings.spvEstSub || "")}"></label></div><p class="muted spv-small">${esc(T("setEstHint"))}</p>
    <label class="lbl">${esc(T("setNotesTpl"))}<textarea class="ctl" rows="3" data-act-change="spv-set-s" data-k="spvNotesTpl" placeholder="${esc(T("setNotesTplPh"))}">${esc(S.settings.spvNotesTpl || "")}</textarea></label>` });
  SETTINGS_SECTIONS.push({ id: "spv-rem", title: () => T("remTitle"), html: () => sw("spvRemOff", !!S.settings.spvRemOff, T("remOff"), T("remOffSub")) + `<label class="lbl">${esc(T("setTrack"))}<input class="ctl sm" type="number" min="0" data-act-change="spv-set-n" data-k="spvTrackRemind" value="${esc(S.settings.spvTrackRemind || "")}"></label><p class="muted spv-small">${esc(T("setTrackSub"))}</p>` });
  SETTINGS_SECTIONS.push({ id: "spv-bm", title: () => T("bmSettings"), html: () => `<p><a class="btn sm spv-bm-link" href="${esc(bookmarkletCode())}" data-act="spv-bm-noop" draggable="true">${ic("plus")}${esc(T("bmDrag"))}</a></p><p class="muted spv-small">${esc(T("bmHelp"))}</p>` });
  ACT["spv-set"] = el => { const k = el.dataset.k; S.settings[k] = k === "spvReparse" ? !!el.checked : !!el.checked; saveSettings(); if (k === "spvRemOff" && typeof renderAlerts === "function") renderAlerts(); };
  ACT["spv-set-s"] = el => { S.settings[el.dataset.k] = el.value.trim() ? el.value : null; saveSettings(); };
  ACT["spv-set-n"] = el => { const v = Math.max(0, Math.round(+el.value || 0)); S.settings[el.dataset.k] = v || null; saveSettings(); };
})();
