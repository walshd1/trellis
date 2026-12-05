/* Settings → Appearance: which smart lists sit in the Smart lists group (window.smartNavSettingsHTML, drawn by the Appearance
 * category; prefix fx, strings fx.*). The choice is per device (localStorage "smartNav"). Loads at start-up (index.html).
 * ACT: fx-smart-nav. Tests: test/fixes-ui.smoke.js. */
"use strict";
(() => {
  const FX = LXP("fx.");

  /* ======================================================================
     4. Settings → Appearance: Sidebar lists (which smart lists sit in the open Smart lists group)
     ====================================================================== */
  window.smartNavSettingsHTML = cat => {
    if (typeof SMART_NAV_ALL === "undefined") return "";
    const on = smartNavKeys(); const keys = SMART_NAV_ALL.filter(k => cat.items[k]);
    return `<h3 class="fl-h" style="margin-top:14px">${esc(FX("smartTitle", "Sidebar lists"))}</h3><p class="muted" style="margin:0;font-size:12px">${esc(FX("smartSub", "Lists ticked here sit in the open Smart lists group. The others stay in Extras."))}</p><div class="st-check">${keys.map(k => `<label class="switch"><input type="checkbox" data-act-change="fx-smart-nav" data-v="${esc(k)}" ${on.includes(k) ? "checked" : ""}><span>${esc(cat.items[k].label)}</span></label>`).join("")}</div>`;
  };
  ACT["fx-smart-nav"] = el => { const k = el.dataset.v; const cur = smartNavKeys().filter(x => x !== k); if (el.checked) cur.push(k); lpSet("smartNav", cur); renderSide(); };
})();
