/* Settings → URL scheme: the section's HTML (section fx-url), moved out of start-up in 2026-12. Its handlers and what it
 * shows stay in js/core/url-scheme.js, which hands the names it needs over in Lazy.ctx("fx-url"). Loads lazily: the Lazy group
 * "fx-url" (js/core/url-scheme.js), when Settings first draws the section. Tests: test/fixes-ui.smoke.js, test/link-providers.test.js, test/link-providers.smoke.js. */
"use strict";
(function () {
  const FX = LXP("fx.");
  const C = Lazy.ctx("fx-url");
  const { providersHTML } = C;
  C["fx-url"] = () => {
    const tok = S.settings.urlToken || "";
    return `<p class="muted" style="margin:0 0 8px;font-size:12px">${esc(FX("urlSub2", "Links such as trellis://show?id=today work like Things' URL scheme. Adding tasks (add, add-project, json, paste) needs an app you paired below (token=…) or your URL token; links that change existing items (update, or json with \"operation\":\"update\") need auth-token=<your URL token>. Every link is checked strictly and refused if anything in it is unexpected."))}</p>
      ${tok ? `<label class="lbl">${esc(FX("urlToken", "URL token"))}<input class="ctl mono" readonly value="${esc(tok)}" id="fx-url-token" onfocus="this.select()"></label><div class="hstack" style="gap:6px;margin-top:6px"><button type="button" class="btn sm" data-act="fx-url-copy">${esc(FX("urlCopy", "Copy token"))}</button><button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlNew", "New token"))}</button><button type="button" class="btn sm danger" data-act="fx-url-off">${esc(FX("urlOff", "Turn off updates"))}</button></div>`
        : `<button type="button" class="btn sm" data-act="fx-url-new">${esc(FX("urlEnable", "Allow links to change items (create a token)"))}</button>`}
      <div class="lp-host" style="margin-top:12px">${providersHTML()}</div>`;
  };
})();
