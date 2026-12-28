/* Microsoft Planner: tasks assigned to me, their plan on the row (W9D; prefix w9d). Loads at start-up (index.html). ACT:
 * form:w9d-me, w9d-pl-un. Registers: ROUTES, NAV_EXTRA, DRAWER_SECTIONS, ROW_META, BODY, Layers: settings:w6d-planner.html. Tests:
 * test/wave9-data.smoke.js. */
"use strict";
(() => {
  if (!window.W9D) return;
  const W = W9D;
  const IT = LXP("w9d.");
  const { META, refresh, live } = W._h;

  /* ======================================================================
     MICROSOFT PLANNER (MS To Do 48 / 11)
        Imported Planner tasks show "plan · bucket" (ext.ref.plan / ext.ref.bucket, js/integrations/sources.js).
        "Assigned to me" (route assigned): open Planner tasks assigned to the signed-in user, plus tasks whose person is
        your own name (settings.myName). With a default plan, unassigned plan tasks import only when the source opts in.
     ====================================================================== */
  const plRef = t => (t && t.ext && t.ext.system === "planner" && t.ext.ref) || null;
  ROW_META.push(t => { const r = plRef(t); if (!r || !(r.plan || r.bucket)) return ""; const s = [r.plan, r.bucket].filter(Boolean).join(" · "); return `<span class="w9d-plan" title="${esc(IT("plannerAt", "Microsoft Planner: {where}", { where: s }))}">${ic("list")}${esc(s)}</span>`; });
  DRAWER_SECTIONS.push(t => { const r = plRef(t); if (!r || !(r.plan || r.bucket)) return ""; return `<p class="muted w9d-small w9d-plan-d">${esc(IT("plannerAt", "Microsoft Planner: {where}", { where: [r.plan, r.bucket].filter(Boolean).join(" · ") }))}</p>`; });
  const myName = () => String(S.settings.myName || "").trim().toLowerCase();
  /** Whether an open task is assigned to me: Planner's assignment, a shared space's assignee, or my name among its assignees. */
  function assignedToMe(t) {
    if (!live(t) || !isOpen(t)) return false;
    const r = plRef(t); if (r && r.mine !== false && !r.unassigned) return true;
    if (TrellisSpaces.isMe(t.assigneeId)) return true; // assigned to this device's space member
    const me = myName(); return !!me && [].concat(t.assignees || [], t.assignee || []).some(n => String(n).trim().toLowerCase() === me); // several assignees (js/plane/work-items.js)
  }
  W.assignedToMe = assignedToMe;
  if (typeof SMART_NAV_ALL !== "undefined" && Array.isArray(SMART_NAV_ALL) && !SMART_NAV_ALL.includes("assigned")) SMART_NAV_ALL.push("assigned");
  NAV_EXTRA.push({ group: "more", route: "assigned", label: IT("asgTitle", "Assigned to me"), icon: "person", count: () => Object.values(Store.all("tasks")).filter(assignedToMe).length || "" }); // every workspace
  ROUTES.push(route => (route === "assigned" ? { kind: "w9d-assigned", title: IT("asgTitle", "Assigned to me"), sub: IT("asgSub", "Planner tasks assigned to you, and tasks with your name as the person."), noQuickAdd: true } : null));
  BODY["w9d-assigned"] = () => {
    const list = areaFiltered(wsAllScope(() => all()).filter(assignedToMe)) // every workspace and space.sort(typeof byDefault === "function" ? byDefault : () => 0);
    const form = `<form class="hstack w9d-me" data-form="w9d-me" autocomplete="off"><label class="lbl">${esc(IT("asgName", "Your name as a person on tasks"))}<input class="ctl sm" name="me" value="${esc(S.settings.myName || "")}" maxlength="80" list="w9dPeople"></label><datalist id="w9dPeople">${(S.settings.people || []).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist><button class="btn sm">${esc(IT("asgSave", "Save"))}</button></form>`;
    if (!list.length) return form + emptyHTML("person", IT("asgEmpty", "Nothing assigned to you"), IT("asgEmptySub", "Connect Microsoft Planner in Settings → Integrations, or set your name above."));
    const by = {}; list.forEach(t => { const r = plRef(t); const k = r ? [r.plan || "Planner", r.bucket].filter(Boolean).join(" · ") : IT("asgOther", "Other tasks"); (by[k] = by[k] || []).push(t); });
    return form + Object.keys(by).map(k => groupHTML(k, by[k], { key: "w9d-asg-" + k })).join("");
  };
  ACT["form:w9d-me"] = form => { setSetting("myName", form.me.value.trim().slice(0, 80) || null); renderBody(); };
  const plSec = SETTINGS_SECTIONS.find(x => x && x.id === "w6d-planner");
  if (plSec) Layers.add("settings:w6d-planner.html", (args, inner) => {
      let html = inner(args);
      const srcs = (() => { try { return (window.SourcesUI && SourcesUI.srcList ? SourcesUI.srcList() : META().get("gxSources", [])) || []; } catch (e) { return []; } })();
      srcs.filter(s => s.type === "planner").forEach(s => {
        const box = `<div class="w9d-pl-un">${`<label class="switch"><input type="checkbox" data-act-change="w9d-pl-un" data-v="${esc(s.id)}" ${s.includeUnassigned ? "checked" : ""} ${s.planId ? "" : "disabled"}><span>${esc(IT("plUnassigned", "Also import the plan's unassigned tasks"))}<div class="sub">${esc(IT("plUnassignedSub", "Off: only tasks assigned to you come in, like To Do's Assigned to me."))}</div></span></label>`}</div>`;
        const marker = `data-src="${esc(s.id)}">`; const i = html.indexOf(marker); if (i < 0) return;
        const end = html.indexOf("</div>", html.indexOf("fl-grid", i)); // after the plan / bucket grid
        html = end > 0 ? html.slice(0, end + 6) + box + html.slice(end + 6) : html;
      });
      return html;
  });
  ACT["w9d-pl-un"] = el => {
    if (!(window.SourcesUI && SourcesUI.srcList && SourcesUI.srcSave)) return;
    SourcesUI.srcSave(SourcesUI.srcList().map(s => (s.id === el.dataset.v ? Object.assign({}, s, { includeUnassigned: !!el.checked, sentToServer: false }) : s)));
    refresh();
  };

  addStyle(`.w9d-plan{display:inline-flex;align-items:center;gap:3px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
})();
