/* Inbox mode, start-up part: the setting; loads js/projects/inbox-project.js (CONTRACT.md "Inbox mode"; ibx). */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const IT = k => L("ibx." + k), load = () => lzJS("projects/inbox-project");
  let asked = 0;
  Store.on("change", cs => { if (!asked && cs.ops.some(o => o.coll === "projects") && Store.records("projects").some(p => p && p.inbox === true)) { asked = 1; load().then(() => render(), () => { asked = 0; }); } });
  SETTINGS_SECTIONS.push({ id: "ibx-mode", title: () => IT("title"), html: () => { const v = Engine.liveInbox(Store.all("projects"), wsActive()) ? "project" : "status"; load().catch(() => {}); // ready before a switch made offline
    return `<label class="lbl">${esc(IT("as"))} <select class="ctl" data-act-change="ibx-mode">${["status", "project"].map(k => `<option value="${k}" ${v === k ? "selected" : ""}>${esc(IT(k))}</option>`).join("")}</select></label><p class="muted">${esc(IT("sub"))}</p>`; } });
  ACT["ibx-mode"] = el => load().then(() => TrellisInbox.ask(el.value), () => {});
})();
