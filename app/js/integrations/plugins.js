/* Plug-ins at start-up (pure: OrgX.pluginTask / pluginFields, Node; prefix ox): the plug-in task view and field check that
 * js/taskwarrior/hooks.js and the plug-in files use, and the "plugins" Lazy group with what must be in place before it loads.
 * The group (Settings → Choose how Trellis works → Features → Plug-ins, featPlugins, on by default) is the runner
 * (js/integrations/plugin-runner.js, window.OrgPlugins), the wider API and shared plug-ins (plugins-api.js), folders
 * (plugin-api-folders.js), commands and the catalogue (plugin-commands.js), the object model (plugin-objects.js) and packages
 * (plugin-packages.js). It loads at start-up once plug-ins are allowed on this device (localStorage trellis-plugins-v1
 * enabled), so installed plug-ins start as soon as Trellis is ready, with the whole API; otherwise when the browser is idle
 * or on first use (a plug-in Settings section). Off: no plug-in script loads, nothing runs and the sections hide.
 * Registers: SETTINGS_SECTIONS ox-plugins, w5b-plg, w7d-plgcmd, w7d-catalog, w10i-plg (Lazy.settings, here together in the
 * section order), COMPLETE_HOOKS (taskCompleted to running plug-ins), PALETTE_PROVIDERS and TASK_MENU (plug-in commands,
 * W7D.palette / W7D.taskMenu once loaded), Layer point orgx:pluginTask. Tests: test/plugins-switch.smoke.js, test/org-extra.smoke.js,
 * test/r11.smoke.js, test/features.smoke.js. CONTRACT.md section 5 "Lazy groups". */
"use strict";
(() => {
  const DONE_ST = ["done", "archived"];
  const STATUSES = ["inbox", "next", "waiting", "someday", "reference", "done"];
  const DATE_RE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/;
  /** A task as plug-ins see it: id, title, notes (capped), status, done, dates, tags, contexts, project name. Layered (Layers orgx:pluginTask). */
  function pluginTask(t, projects = {}) {
    const p = t.projectId && projects[t.projectId];
    return { id: t.id, title: t.title || "", notes: String(t.notes || "").slice(0, 5000), status: t.status, done: DONE_ST.includes(t.status), due: t.due || null, planned: t.planned || null, start: t.start || null,
      tags: (t.tags || []).slice(), contexts: (t.contexts || []).slice(), priority: t.priority || 0, projectId: t.projectId || null, project: p ? p.name : null, timeSpent: t.timeSpent || 0, estimate: t.estimate || null };
  }
  /** Fields a plugin may set on a task; anything else is dropped. Returns {fields, errors}. */
  function pluginFields(o) {
    const f = {}; const errors = [];
    if (!o || typeof o !== "object") return { fields: f, errors: ["fields must be an object"] };
    if (o.title !== undefined) { if (typeof o.title === "string" && o.title.trim()) f.title = o.title.trim().slice(0, 500); else errors.push("title must be text"); }
    if (o.notes !== undefined) f.notes = String(o.notes).slice(0, 20000);
    ["due", "planned", "start"].forEach(k => { if (o[k] === undefined) return; if (o[k] === null || o[k] === "") f[k] = null; else if (typeof o[k] === "string" && DATE_RE.test(o[k])) f[k] = o[k]; else errors.push(k + " must be YYYY-MM-DD or YYYY-MM-DDTHH:MM"); });
    if (o.status !== undefined) { if (STATUSES.includes(o.status)) f.status = o.status; else errors.push("unknown status"); }
    ["tags", "contexts"].forEach(k => { if (o[k] === undefined) return; if (Array.isArray(o[k])) f[k] = [...new Set(o[k].map(x => String(x).trim().replace(/^[#@]/, "").toLowerCase()).filter(Boolean))].slice(0, 30); else errors.push(k + " must be a list"); });
    if (o.priority !== undefined) { const n = Math.round(+o.priority); if (n >= 0 && n <= 5) f.priority = n; else errors.push("priority must be 0–5"); }
    if (o.estimate !== undefined) { const n = Math.round(+o.estimate); if (o.estimate === null) f.estimate = null; else if (n > 0 && n < 100000) f.estimate = n; else errors.push("estimate must be minutes"); }
    if (o.projectId !== undefined) f.projectId = o.projectId === null ? null : String(o.projectId);
    return { fields: f, errors };
  }
  const api = { pluginTask, pluginFields };
  Object.assign(this.document ? OrgX : this, api); // this: window, or exports in Node
  if (this.document) entryLayers(OrgX, "orgx:")("pluginTask"); // Layers "orgx:pluginTask"
})();

(() => {
  if (!globalThis.OrgWs) return; // Node
  /** Whether plug-ins are allowed on this device (the runner's own switch, localStorage trellis-plugins-v1). */
  const allowed = () => !!(lsGetJSON("trellis-plugins-v1", null) || {}).enabled;
  Lazy.group("plugins", { files: ["js/integrations/plugin-runner.js", "js/integrations/plugins-api.js", "js/integrations/plugin-api-folders.js", "js/integrations/plugin-commands.js", "js/integrations/plugin-objects.js", "js/integrations/plugin-packages.js"],
    key: "featPlugins", eager: "idle", eagerWhen: allowed, kb: 95, area: "integrations",
    label: () => LX("lzf.plg", "Plug-ins"), help: () => LX("lzf.plgH", "Run your own or catalogue plug-ins in a sandbox, with their commands in the palette and task menu. Installed plug-ins stay on this device while this is off.") });
  // The plug-in Settings sections, drawn by the group once it is loaded (OrgPlugins.sections[id]); hidden while it is off.
  [["ox-plugins", "ox.plgTitle", "Plugins"], ["w5b-plg", "w5b.plgTitle", "Plug-in sharing and API"], ["w7d-plgcmd", "w7d.cmdTitle", "Plug-in commands"], ["w7d-catalog", "w7d.catTitle", "Plug-in catalogue"], ["w10i-plg", "w10i.plgTitle", "Install plug-ins"]]
    .forEach(([id, k, fb]) => { Lazy.settings("plugins", { id, title: () => LX(k, fb), html: () => OrgPlugins.sections[id]() }); settingsCategory(id, "integrations"); });
  COMPLETE_HOOKS.push(t => { if (window.OrgPlugins) OrgPlugins.completed(t); });
  const W7 = () => (window.W7D && W7D.taskMenu ? W7D : null); // js/integrations/plugin-commands.js, once loaded
  PALETTE_PROVIDERS.push(Object.assign(() => (W7() ? W7().palette() : []), { order: 2 })); // after settings search
  TASK_MENU.push({ html: (t, mb) => (W7() ? W7().taskMenu.html(t, mb) : ""), run: (cm, v, ids) => !!W7() && W7().taskMenu.run(cm, v, ids) });
})();
