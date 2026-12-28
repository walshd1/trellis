/* Settings → General → Zettelkasten (prefix zk, part of ZK): the section's HTML. The mode, its switches (ACT zk-set-*) and
 * the slip box stay in js/notes/zettel.js, which shares cfg, OW and extra through Lazy.ctx("zk-settings"). Loads lazily: the Lazy group "zk-settings"
 * (js/notes/zettel.js), when Settings first draws the section. Tests: test/zettel.smoke.js. */
"use strict";
(function () {
  const IT = LXP("zk.");
  const DEF = "default";
  const W = ZK;
  const C = Lazy.ctx("zk-settings");
  const { cfg, OW, extra } = C;
  C["zk"] = () => {
    const c = cfg(); const o = OW(); const wsl = o && o.multi() ? [{ id: DEF, name: o.name(DEF) }].concat(o.list().filter(w => w.id !== DEF)) : [];
    return `<label class="switch"><input type="checkbox" data-act-change="zk-set-on" ${c.on ? "checked" : ""}><span>${esc(IT("setOn", "Zettelkasten mode"))}<div class="sub">${esc(IT("setOnSub", "Adds a Slip box with note IDs, note types, backlinks, a graph and an inbox to process. Notes are pages, so they sync like pages."))}</div></span></label>`
      + (wsl.length ? `<div class="lbl">${esc(IT("setWs", "Per workspace"))}</div>${wsl.map(w => { const v = c.ws && typeof c.ws[w.id] === "boolean" ? (c.ws[w.id] ? "on" : "off") : ""; return `<label class="zk-wsrow">${esc(w.name)}<select class="ctl sm" data-act-change="zk-set-ws" data-v="${esc(w.id)}"><option value="" ${!v ? "selected" : ""}>${esc(IT("wsDefault", "Like the switch above"))}</option><option value="on" ${v === "on" ? "selected" : ""}>${esc(IT("wsOn", "On"))}</option><option value="off" ${v === "off" ? "selected" : ""}>${esc(IT("wsOff", "Off"))}</option></select></label>`; }).join("")}` : "")
      + `<label>${esc(IT("setIds", "Note IDs"))}<select class="ctl" data-act-change="zk-set-ids"><option value="time" ${c.idStyle !== "luhmann" ? "selected" : ""}>${esc(IT("idTime", "Timestamp (YYYYMMDDHHmm)"))}</option><option value="luhmann" ${c.idStyle === "luhmann" ? "selected" : ""}>${esc(IT("idLuhmann", "Folgezettel (1, 1a, 1a1, 1b)"))}</option><option value="custom" ${c.idStyle === "custom" ? "selected" : ""}>${esc(LX("zkx.idCustom", "Custom pattern"))}</option></select></label>` + extra(W.setExtra, c)
      + `<label>${esc(IT("setWords", "Soft word limit per note"))}<input class="ctl" type="number" min="0" max="10000" step="50" value="${esc(c.wordLimit)}" data-act-change="zk-set-words" style="max-width:140px"></label>`
      + `<div class="hstack zk-wrap"><button type="button" class="btn" data-act="zk-import">${esc(IT("import", "Import Markdown folder"))}</button><button type="button" class="btn" data-act="zk-export">${esc(IT("export", "Export slip box (.zip)"))}</button></div>`;
  };
})();
