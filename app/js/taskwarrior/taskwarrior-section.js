/* Settings → Data → Taskwarrior: the section's HTML (section twa), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/taskwarrior/taskwarrior.js, which hands the names it needs over in Lazy.ctx("twa"). Loads lazily: the Lazy group
 * "twa" (js/taskwarrior/taskwarrior.js), when Settings first draws the section. Tests: test/features.smoke.js. */
"use strict";
(function () {
  const TT = LXP("twa.");
  const C = Lazy.ctx("twa");
  C["twa"] = () => `<div class="fl-inline"><label class="btn sm io-file">${ic("note")}${esc(LX("io.twBtn", "Taskwarrior export (JSON)"))}<input type="file" hidden accept=".json,.jsonl,.txt,application/json,text/plain" data-act-change="io-import-taskwarrior"></label><button type="button" class="btn sm" data-act="twa-export">${ic("archive")}${esc(TT("expBtn", "Export Taskwarrior JSON"))}</button></div>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaComments" ${S.settings.twaComments ? "checked" : ""}><span>${esc(TT("showComments", "Show comments under task titles"))}</span></label>
    <label class="switch"><input type="checkbox" data-act-change="twa-set" data-k="twaShortIds" ${S.settings.twaShortIds ? "checked" : ""}><span>${esc(TT("shortIds", "Short task numbers in lists"))}<div class="sub">${esc(TT("shortIdsSub", "Each list numbers its tasks 1, 2, 3… when you open it. Type #12 or 12-15 in Quick Open or a filter."))}</div></span></label>
    <label class="lbl">${esc(TT("expAction", "When a task's expiry date passes"))}<select class="ctl" data-act-change="twa-set" data-k="twaExpire"><option value="" ${S.settings.twaExpire !== "archive" ? "selected" : ""}>${esc(TT("expTrash", "Move it to the Trash"))}</option><option value="archive" ${S.settings.twaExpire === "archive" ? "selected" : ""}>${esc(TT("expArchive", "Archive it"))}</option></select></label>`;
})();
