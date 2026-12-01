/* Features: optional Lazy groups switched in Settings → Choose how Trellis works → Features (js/core/ui-base.js Lazy,
 * js/settings/choices.js rows F-<group>; CONTRACT.md section 5 "Lazy groups"), ids FT-xx. A profile with the features off
 * requests none of their files; turning one on loads it without a reload; every group's `when` is covered; presets switch
 * groups; the feature keys survive a settings file round trip. Run: node app/test/features.smoke.js (ONLY=FT-03 runs one) */
"use strict";
const { chromium } = require("playwright");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser;
const ready = p => p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
/* The files of each group, and the global each one defines once loaded */
const GROUPS = {
  office: { files: ["lib/docmodel.js", "lib/odf.js", "lib/ooxml.js", "js/notes/office-export.js"], global: "OfficeExport", key: "featOffice" },
  taskwarrior: { files: ["js/taskwarrior/reports-ui.js", "js/taskwarrior/timers-and-stats-ui.js", "js/taskwarrior/shortcuts.js"], global: "TWRUI", key: "featTaskwarrior" },
  zettelkasten: { files: ["js/notes/zettel-more-ui.js"], key: "featZettelkasten" },
  activity: { files: ["js/projects/activity-log-ui.js"], key: "featActivity" },
  gallery: { files: ["js/tasks/template-gallery.js", "js/tasks/template-gallery-categories.js"], global: "galleryHTML", key: "featGallery" },
  reports: { files: ["js/views/reports.js"], key: "featReports" },
  whiteboard: { files: ["lib/edgeless-geom.js", "js/whiteboard/edgeless.js", "js/whiteboard/edgeless-elements.js", "js/whiteboard/edgeless-arrange.js", "js/whiteboard/edgeless-notes.js", "js/whiteboard/edgeless-mindmap.js",
    "js/whiteboard/edgeless-present.js", "js/whiteboard/edgeless-export.js", "js/whiteboard/edgeless-templates.js", "js/whiteboard/edgeless-frame-pictures.js", "js/whiteboard/edgeless-note-order.js",
    "js/whiteboard/edgeless-embeds.js", "js/whiteboard/edgeless-quick-connect.js"], global: "TrellisEdgelessGeom", key: "featWhiteboard" },
  connectors: { files: ["js/integrations/jira-omni.js"], global: "Integrations", key: "featConnectors" },
  obsidian: { files: ["js/integrations/obsidian-watch.js"], key: "featObsidian" },
  calsync: { files: ["js/calendar/two-way-sync.js"], key: "featCalSync" },
  planehome: { files: ["js/plane/home-ui.js", "js/plane/home-widgets.js"], key: "featPlaneHome" },
  importers: { files: ["js/io/importers.js", "js/io/importers-more.js", "js/io/import-preview.js", "js/io/export-formats.js"], global: "IOX", key: "featImporters" },
};
const ALL = Object.values(GROUPS).flatMap(g => g.files);
/* A profile stored before the page loads (the plain page keeps its data in localStorage) */
const profile = settings => ([s, pages]) => { try { localStorage.setItem("trellis-tasks-v1", JSON.stringify({ tasks: {}, projects: {}, pages: pages || {}, settings: s })); } catch (e) {} };

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: "en-US" });
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.loaded = []; p.on("request", r => { const u = r.url(); const i = u.indexOf("/app/"); if (u.startsWith("file:") && i >= 0) p.loaded.push(u.slice(i + 5)); });
    await p.route(/^https?:\/\//, r => r.abort());
    if (o.settings) await p.addInitScript(profile(o.settings), [o.settings, o.pages || null]);
    await p.goto(APP + "#inbox"); await ready(p);
    const ev = (f, a) => p.evaluate(f, a); const wait = (ms = 150) => p.waitForTimeout(ms);
    const idle = () => ev(() => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => setTimeout(r, 50), { timeout: 3000 }) : setTimeout(r, 300))));
    await fn({ p, ok, ev, wait, idle });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
const requested = (p, files) => files.filter(f => p.loaded.includes(f));
const tagsOf = (ev, files) => ev(fs => fs.filter(f => document.querySelector(`script[src="${f}"]`)), files);

(async () => {
  browser = await chromium.launch();

  await T("FT-01", async ({ p, ok, ev, idle, wait }) => {
    ok(JSON.stringify(await ev(() => Lazy.list().map(g => g.id).sort())) === JSON.stringify(Object.keys(GROUPS).sort()), "the registered groups are the ones this suite covers: " + Object.keys(GROUPS).join(", "));
    ok(await ev(g => Lazy.list().every(x => JSON.stringify(x.files) === JSON.stringify(g[x.id].files) && x.key === g[x.id].key), GROUPS), "each group's files and key");
    const html = require("fs").readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    ok(ALL.every(f => !html.includes(`src="${f}"`) && !html.includes(`href="${f}"`)), "no group file is a start-up script or preload of index.html");
    await idle(); await wait(300);
    ok(await ev(() => Lazy.loaded("office") && typeof OfficeExport === "object" && typeof TrellisOoxml === "object"), "default profile: the office group loads when the browser is idle (today's behaviour)");
    ok(!(await ev(() => Lazy.loaded("taskwarrior"))) && requested(p, GROUPS.taskwarrior.files).length === 0, "Taskwarrior tools still load only on first use");
    ok(!(await ev(() => Lazy.loaded("activity"))) && requested(p, GROUPS.activity.files).length === 0 && (await ev(() => !!document.querySelector('#side [data-route="activity"]'))), "the Activity page loads only on first visit; its sidebar entry shows by default");
    ok(await ev(() => Lazy.loaded("gallery") && typeof galleryHTML === "function"), "the template gallery loads when the browser is idle (today: at start-up)");
    await ev(() => go("templates")); await wait(200);
    ok(await ev(() => document.querySelectorAll("#viewBody .w7u-gal-card").length >= 40), "the Templates page shows the gallery");
    ok(await ev(() => Lazy.loaded("reports") && typeof VX.metricsHTML === "function"), "reports load when the browser is idle");
    await ev(() => go("progress")); await wait(200);
    ok(await ev(() => !!document.querySelector("#viewBody .vx-metrics") && !!document.querySelector('#side [data-route="summary"]')), "Progress shows the metrics charts; the Summary entry shows");
    await ev(() => go("inbox"));
    ok(!(await ev(() => Lazy.loaded("zettelkasten"))) && requested(p, GROUPS.zettelkasten.files).length === 0, "slip box tools do not load while Zettelkasten is off");
    ok(await ev(() => /Burndown and history/.test(document.querySelector("#side").textContent)), "the Taskwarrior sidebar entry shows by default");
    ok(await ev(() => Lazy.loaded("whiteboard") && typeof Edgeless.mount === "function" && typeof TrellisEdgelessGeom === "object"), "default profile: the whiteboard loads when the browser is idle");
    ok(await ev(() => /Whiteboards/.test(document.querySelector("#side").textContent)), "the Whiteboards sidebar entry shows by default");
    ok(!(await ev(() => Lazy.loaded("connectors"))) && requested(p, GROUPS.connectors.files).length === 0, "Jira and Omni apps load only on first use");
    ok(!(await ev(() => Lazy.loaded("obsidian"))) && requested(p, GROUPS.obsidian.files).length === 0, "the Obsidian vault watch does not load without a connected vault");
    ok(await ev(() => [...document.querySelectorAll("#side [data-route]")].some(a => a.dataset.route === "jira")), "the Jira sidebar entry shows by default");
    await ev(() => go("settings/integrations")); await wait(800);
    ok(await ev(() => Lazy.loaded("connectors") && typeof Integrations === "object" && /OpenProject/.test(document.querySelector("#viewBody").textContent)), "opening Settings loads them and shows their Integrations section");
    await ev(() => go("inbox"));
  });

  await T("FT-02", async ({ p, ok, ev, idle, wait }) => {
    await idle(); await wait(1200); await ev(() => { go("inbox"); go("upcoming"); }); await idle(); await wait(300);
    ok(requested(p, ALL).length === 0, "a profile with every feature off requests none of their files (network log): " + requested(p, ALL).join(", "));
    ok((await tagsOf(ev, ALL)).length === 0, "and adds none of their script tags");
    ok(await ev(() => typeof OfficeExport === "undefined" && typeof TrellisDocModel === "undefined" && typeof TWRUI === "undefined" && typeof Integrations === "undefined"), "their globals are not defined");
    ok(!(await ev(() => [...document.querySelectorAll("#side [data-route]")].some(a => a.dataset.route === "jira"))), "the Jira sidebar entry is hidden");
    ok(!(await ev(() => /Burndown and history|Active timers|Statistics/.test(document.querySelector("#side").textContent))), "Taskwarrior sidebar entries are hidden");
    ok(!(await ev(() => /Whiteboards/.test(document.querySelector("#side").textContent))) && (await ev(() => typeof Edgeless === "object" && typeof Edgeless.mount)) === "undefined", "the Whiteboards sidebar entry is hidden and the canvas is not loaded");
    await ev(() => go("settings")); await wait(500);
    ok(!(await ev(() => !!document.querySelector('[data-sec="tw4-usc"], #set-tw4-usc') || /User shortcuts/.test(document.querySelector("#viewBody, #modalWrap").textContent))), "the Taskwarrior settings section is hidden");
    const noZk = ALL.filter(f => !GROUPS.zettelkasten.files.includes(f)); // Settings → CSS snippets (zkx-css) is drawn by zettel-more-ui.js: that section loads it on first use, as before
    ok(requested(p, noZk).length === 0, "opening Settings loads none of the others: " + requested(p, noZk).join(", "));
    ok(!(await ev(() => !!document.querySelector('#side [data-route="activity"]'))), "the Activity sidebar entry is hidden");
    await ev(() => go("templates")); await wait(300);
    ok(!(await ev(() => !!document.querySelector("#viewBody .w7u-gal"))) && requested(p, GROUPS.gallery.files).length === 0, "the Templates page shows no gallery and loads none of its files");
    await ev(() => go("progress")); await wait(300);
    ok(!(await ev(() => !!document.querySelector("#viewBody .vx-metrics"))) && !(await ev(() => !!document.querySelector('#side [data-route="summary"]'))), "Progress shows no metrics charts and the Summary entry is hidden");
    ok(requested(p, GROUPS.reports.files).length === 0, "reports.js is not requested");
    await ev(() => go("inbox"));
  }, { settings: { featOffice: false, featTaskwarrior: false, featZettelkasten: false, zk: { on: false }, featActivity: false, featGallery: false, featReports: false, featWhiteboard: false, featConnectors: false, featObsidian: false, featImporters: false, featCalSync: false, featPlaneHome: false } });

  await T("FT-03", async ({ p, ok, ev, wait }) => {
    await wait(800);
    ok(!(await ev(() => Lazy.loaded("office"))) && requested(p, GROUPS.office.files).length === 0, "off at start: not loaded");
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-office", { timeout: 10000 });
    ok(await ev(() => document.querySelector('.cho-area[data-cho-area="features"]') === document.querySelector(".cho-area")), "Features is the first area of Choose how Trellis works");
    ok(await ev(() => !document.querySelector("#cho-F-office").checked && /About \d+ KB/.test(document.querySelector('[data-cho="F-office"]').textContent) && /next time Trellis starts/.test(document.querySelector('[data-cho="F-office"]').textContent)), "its switch is off and shows the size and when off applies");
    await p.click("#cho-F-office"); await p.waitForFunction(() => typeof OfficeExport === "object", null, { timeout: 10000 });
    ok(await ev(() => S.settings.featOffice === true && Lazy.loaded("office")), "turning it on saves featOffice and loads the group without a reload");
    ok(requested(p, GROUPS.office.files).length === 4 && (await tagsOf(ev, GROUPS.office.files)).length === 4, "all four files, once");
    await p.click("#cho-F-taskwarrior"); await wait(300);
    ok(await ev(() => S.settings.featTaskwarrior === true && /Burndown and history/.test(document.querySelector("#side").textContent)), "turning Taskwarrior tools on shows its sidebar entries at once");
  }, { settings: { featOffice: false, featTaskwarrior: false } });

  await T("FT-04", async ({ ok, ev }) => {
    const cases = await ev(() => {
      const keep = S.settings; const out = [];
      const at = (s, id) => { S.settings = s; try { return Lazy.on(id); } finally { S.settings = keep; } };
      for (const [id, key] of [["office", "featOffice"], ["taskwarrior", "featTaskwarrior"], ["activity", "featActivity"], ["gallery", "featGallery"], ["reports", "featReports"], ["whiteboard", "featWhiteboard"], ["connectors", "featConnectors"], ["obsidian", "featObsidian"], ["importers", "featImporters"], ["calsync", "featCalSync"], ["planehome", "featPlaneHome"]]) out.push([id, at({}, id), at({ [key]: false }, id), at({ [key]: true }, id)]);
      out.push(["zettelkasten", at({}, "zettelkasten"), at({ zk: { on: true } }, "zettelkasten"), at({ zk: { on: true }, featZettelkasten: false }, "zettelkasten"), at({ zk: { on: false }, featZettelkasten: true }, "zettelkasten")]);
      return out;
    });
    ok(JSON.stringify(cases[0]) === '["office",true,false,true]', "office: on unless featOffice is false");
    ok(JSON.stringify(cases[1]) === '["taskwarrior",true,false,true]', "taskwarrior: on unless featTaskwarrior is false");
    ok(JSON.stringify(cases[9]) === '["calsync",true,false,true]', "calsync: on unless featCalSync is false");
    ok(JSON.stringify(cases[10]) === '["planehome",true,false,true]', "planehome: on unless featPlaneHome is false");
    ok(JSON.stringify(cases[11]) === '["zettelkasten",false,true,false,true]', "zettelkasten: unset follows zk.on; the feature key wins once set");
    ok(JSON.stringify(cases[8]) === '["importers",true,false,true]', "importers: on unless featImporters is false");
    ok(JSON.stringify(cases[7]) === '["obsidian",true,false,true]', "obsidian: on unless featObsidian is false");
    ok(JSON.stringify(cases[6]) === '["connectors",true,false,true]', "connectors: on unless featConnectors is false");
    ok(JSON.stringify(cases[5]) === '["whiteboard",true,false,true]', "whiteboard: on unless featWhiteboard is false");
    ok(JSON.stringify(cases[4]) === '["reports",true,false,true]', "reports: on unless featReports is false");
    ok(JSON.stringify(cases[3]) === '["gallery",true,false,true]', "gallery: on unless featGallery is false");
    ok(JSON.stringify(cases[2]) === '["activity",true,false,true]', "activity: on unless featActivity is false");
    ok(await ev(() => Lazy.list().every(g => ["office", "taskwarrior", "zettelkasten", "activity", "gallery", "reports", "whiteboard", "connectors", "obsidian", "importers", "calsync", "planehome"].includes(g.id))), "every group's when is covered above");
  });

  await T("FT-05", async ({ ok, ev, wait, idle }) => {
    await idle(); await wait(300);
    ok(await ev(() => Lazy.loaded("zettelkasten")), "with Zettelkasten on (zk.on), slip box tools load when idle");
  }, { settings: { zk: { on: true } } });

  await T("FT-10", async ({ p, ok, ev, wait }) => {
    await ev(() => localStorage.setItem("w5b-obs-v1", JSON.stringify({ group: "note", writeBack: true, vault: "Notes" })));
    await p.reload(); await ready(p); await wait(400);
    ok(await ev(() => Lazy.loaded("obsidian") && typeof W5BUI.writeBack === "function"), "a vault connected on this device loads the watch at start-up");
    await ev(() => { S.settings.featObsidian = false; saveSettings(); if (window.flushPendingWrites) flushPendingWrites(); }); await wait(800); await p.reload(); await ready(p); await wait(400);
    ok(!(await ev(() => Lazy.loaded("obsidian"))), "switched off, it does not load even with a vault");
  });

  await T("FT-11", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(300);
    ok(!(await ev(() => Lazy.loaded("importers"))) && requested(p, GROUPS.importers.files).length === 0, "the importers and export formats load only on first use");
    ok(await ev(() => typeof IOXUI.deliver === "function" && typeof IOXUI.applyPlan === "function" && typeof IOXUI.checkDue === "function"), "saving files, applying plans and backups stay at start-up");
    await ev(() => go("settings/data")); await wait(600);
    ok(await ev(() => /More importers/.test(document.querySelector("#viewBody").textContent) && /Export formats/.test(document.querySelector("#viewBody").textContent)) && !(await ev(() => Lazy.loaded("importers"))) && requested(p, GROUPS.importers.files).length === 0, "Settings → Data shows both sections without loading them");
    await ev(() => ACT["io-export-html"]()); await p.waitForFunction(() => IOXUI.saved.some(f => /\.html$/.test(f.filename)), null, { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("importers") && typeof Importers.backup === "function" && typeof IOXUI.parseKind === "function"), "an export button loads the group and runs the export (parsers and preview are there too)");
  });

  await T("FT-12", async ({ p, ok, ev, wait }) => {
    ok(await ev(() => IOXUI.runBackup("manual").then(r => !!r)) && !(await ev(() => Lazy.loaded("importers"))), "with the feature off a backup is still made, without loading the importers");
    await ev(() => go("settings/data")); await wait(700);
    ok(!/More importers|Export formats/.test(await ev(() => document.querySelector("#viewBody").textContent)) && requested(p, GROUPS.importers.files).length === 0, "Settings → Data hides both sections and loads nothing");
    ok(await ev(() => Lazy.use("importers").then(() => Importers.backup(JSON.stringify({ version: 2, tasks: [], projects: [] })).ok)), "a restore still loads the parsers it needs (Lazy.use)");
  }, { settings: { featImporters: false } });

  await T("FT-13", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(300);
    ok(!(await ev(() => Lazy.loaded("calsync"))) && requested(p, GROUPS.calsync.files).length === 0, "two-way calendar sync does not load while it isn't set up");
    await ev(() => go("settings/calendar")); await wait(900);
    ok(await ev(() => Lazy.loaded("calsync") && typeof GXUI.calSyncNow === "function" && !!document.querySelector('#viewBody [data-act-change="gx-cal-on"]')), "its Settings section loads it and shows the switch");
  });

  await T("FT-14", async ({ p, ok, ev, wait }) => {
    await wait(500);
    ok(await ev(() => Lazy.loaded("calsync") && typeof GXUI.calSyncNow === "function"), "switched on in its section (gxCal.on), it loads at start-up (eagerWhen), so its hook and timer run from boot");
  }, { settings: { gxCal: { on: true, provider: "google" } } });

  await T("FT-15", async ({ p, ok, ev, wait }) => {
    await wait(500); await ev(() => go("settings/calendar")); await wait(500);
    ok(!(await ev(() => Lazy.loaded("calsync"))) && requested(p, GROUPS.calsync.files).length === 0 && !(await ev(() => /Two-way calendar sync/.test(document.querySelector("#viewBody").textContent))), "set up but switched off: it does not load and its section hides");
  }, { settings: { gxCal: { on: true, provider: "google" }, featCalSync: false } });

  await T("FT-16", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(300);
    ok(!(await ev(() => Lazy.loaded("planehome"))) && requested(p, GROUPS.planehome.files).length === 0, "Plane Home, widgets and analytics load only on first use");
    ok(await ev(() => ["home", "your-work", "dashboards"].every(r => !!document.querySelector(`#side [data-route="${r}"]`))), "the Home, Your work and Dashboards sidebar entries show by default");
    ok(await ev(() => typeof PLH.kinds.push === "function" && typeof PLH.layout === "function" && typeof Plane.featureOn === "function"), "widget kinds, the layout and per-project features stay at start-up");
    const t = await ev(() => createTask({ title: "Made here", status: "next" }).createdBy);
    ok(!!t, "new items still record who created them: " + t);
    await ev(() => go("home")); await p.waitForSelector("#viewBody .plh-grid", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("planehome") && !!document.querySelector("#viewBody .plr-addw")), "opening Home loads the group and shows the widgets and the Add a widget bar");
  });

  await T("FT-17", async ({ p, ok, ev, wait }) => {
    await wait(500);
    ok(!(await ev(() => ["home", "your-work", "dashboards"].some(r => !!document.querySelector(`#side [data-route="${r}"]`)))), "switched off: the Home, Your work and Dashboards entries are hidden");
    ok(await ev(() => !!createTask({ title: "Made here", status: "next" }).createdBy), "and new items still record who created them");
    ok(requested(p, GROUPS.planehome.files).length === 0, "nothing of the group is requested");
  }, { settings: { featPlaneHome: false } });

  await T("FT-09", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(600);
    ok(!(await ev(() => Lazy.loaded("zettelkasten"))) && requested(p, GROUPS.zettelkasten.files).length === 0, "Zettelkasten on but slip box tools switched off: nothing preloads (the slip box still loads them on first use)");
  }, { settings: { zk: { on: true }, featZettelkasten: false } });

  await T("FT-06", async ({ ok, ev, wait }) => {
    await ev(() => lzJS("settings/choices").then(() => lzJS("settings/presets")));
    const plan = await ev(() => Presets.plan("taskwarrior").filter(c => /^feat/.test(c.key)).map(c => c.key + ":" + c.to));
    ok(JSON.stringify(plan) === '["featTaskwarrior:true"]', "the Taskwarrior preset turns Taskwarrior tools on: " + plan);
    await ev(() => Presets.apply("taskwarrior")); await wait(200);
    ok(await ev(() => S.settings.featTaskwarrior === true && Lazy.on("taskwarrior") && /Burndown and history/.test(document.querySelector("#side").textContent)), "applying it switches the group on");
    ok(await ev(() => Presets.plan("zettlr").some(c => c.key === "featZettelkasten" && c.to === true)), "the Zettlr preset turns slip box tools on");
    await ev(() => { S.settings.featWhiteboard = false; });
    ok(await ev(() => Presets.plan("affine").some(c => c.key === "featWhiteboard" && c.to === true)), "the AFFiNE preset turns whiteboards on");
    await ev(() => { S.settings.featOffice = false; Presets.apply("trellis"); }); await wait(200);
    ok(await ev(() => S.settings.featOffice === true && S.settings.featTaskwarrior === true), "Trellis defaults put the features back to their defaults");
  }, { settings: { featTaskwarrior: false } });

  await T("FT-07", async ({ ok, ev }) => {
    const r = await ev(async () => {
      await lzJS("io/settings-file"); S.settings.featOffice = false; S.settings.featTaskwarrior = true; S.settings.featZettelkasten = false; saveSettings();
      const file = SettingsFile.text();
      const out = JSON.parse(file).settings;
      S.settings.featOffice = true; S.settings.featTaskwarrior = false; delete S.settings.featZettelkasten; saveSettings();
      const pl = SettingsFile.plan(file); SettingsFile.apply(pl);
      const bad = SettingsFile.plan(JSON.stringify({ format: "trellis-settings", version: 1, settings: { featOffice: "yes" } }));
      return { out: [out.featOffice, out.featTaskwarrior, out.featZettelkasten], back: [S.settings.featOffice, S.settings.featTaskwarrior, S.settings.featZettelkasten], badSkipped: !(bad.changes || []).some(c => c.key === "featOffice") };
    });
    ok(JSON.stringify(r.out) === "[false,true,false]", "the settings file carries the feature keys");
    ok(JSON.stringify(r.back) === "[false,true,false]", "importing it puts them back");
    ok(r.badSkipped, "a non-boolean feature value is refused");
    ok(await ev(() => { const g = TrellisSync.SYNC_GROUPS.find(x => x.id === "choices"); return ["featOffice", "featTaskwarrior", "featZettelkasten", "featWhiteboard"].every(k => g.keys.includes(k)); }), "the feature keys sync in the choices group");
  });

  await T("FT-08", async ({ p, ok, ev, wait }) => {
    await wait(600);
    ok(!(await ev(() => Lazy.loaded("office"))), "office off and not loaded");
    await ev(() => ACT["xo-open-tasks"]()); await p.waitForSelector("#modalWrap .xo-fmt", { timeout: 10000 });
    ok(await ev(() => typeof OfficeExport === "object"), "an office action still loads the group on first use and opens its dialog");
    await ev(() => closeModal());
  }, { settings: { featOffice: false } });

  /* FT-10: whiteboards switched off: nothing of the canvas preloads and doc pages lose the Page / Edgeless switch, but a board's
     record is still in the backup snapshot (so it syncs, exports and backs up), and opening the board loads the group. */
  const BOARD = { wb1: { id: "wb1", title: "Plan board", body: "", mode: "edgeless", edgeless: [{ id: "s1", type: "shape", kind: "rect", x: 10, y: 10, w: 80, h: 40, z: "a0", text: "Kick-off" }], createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" },
    doc1: { id: "doc1", title: "Notes", body: "hello", createdAt: "2026-01-01T09:00", updatedAt: "2026-01-01T09:00" } };
  await T("FT-10", async ({ p, ok, ev, wait, idle }) => {
    await idle(); await wait(600);
    ok(!(await ev(() => Lazy.loaded("whiteboard"))) && requested(p, GROUPS.whiteboard.files).length === 0, "off at start: none of the canvas files is requested");
    await ev(() => go("page-doc1")); await wait(400);
    ok(await ev(() => !!document.querySelector("#viewBody .afp-doc") && !document.querySelector('#viewBody [data-act="edg-mode"]')), "a doc page has no Page / Edgeless switch while the feature is off");
    ok(await ev(() => { const ps = buildSnapshot().pages; const pg = Array.isArray(ps) ? ps.find(x => x.id === "wb1") : ps && ps.wb1; return !!pg && pg.mode === "edgeless" && pg.edgeless.length === 1 && pg.edgeless[0].text === "Kick-off"; }), "the board's record (mode and elements) is in the backup snapshot");
    await ev(() => go("page-wb1")); await p.waitForSelector("#viewBody .edg", { timeout: 10000 });
    ok(await ev(() => Lazy.loaded("whiteboard") && Edgeless.state && Edgeless.state.pid === "wb1" && Edgeless.state.els.size === 1), "opening the board loads the canvas on first use and shows its element");
  }, { settings: { featWhiteboard: false }, pages: BOARD });

  await browser.close();
  console.log(fails.length ? `\n${fails.length} failed:\n${fails.join("\n")}` : `\nAll ${n} checks passed`);
  process.exit(fails.length ? 1 : 0);
})();
