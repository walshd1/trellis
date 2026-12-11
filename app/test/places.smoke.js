/* Places on tags and the Nearby list while Trellis is open (gap G14, OmniFocus 9 web part; js/projects/places.js, the
 * "places" Lazy group of js/projects/tags.js), with a fake position (Playwright context geolocation and permissions) and a
 * count of every navigator.geolocation call. Every request the pages make is recorded: none may go to another host.
 *   PLC-10 off by default: no Nearby entry, places.js not requested, no Place… button in the tag details, the Features
 *          switch is off, and nothing asks for the position
 *   PLC-11 turned on in Settings → Choose how Trellis works → Features: the entry shows; the place editor refuses words,
 *          out-of-range and malformed coordinates and an invalid radius (nothing saved), accepts a geo: URI and a maps
 *          link, "Use my current location" fills the field from the position, and the place is saved in tagMeta
 *   PLC-12 Nearby (permission already granted: no button needed) lists only available tasks of tags whose place is within
 *          its radius (not deferred, someday, done or farther ones); moving updates it; the position is in no storage
 *   PLC-13 permission denied: Nearby explains and lists nothing, the editor says so; leaving Nearby stops the watch; a
 *          browser without geolocation gets its own message
 *   PLC-14 the place syncs (tagMeta in the sync snapshot, settings group "tags"), but neither a published view copy, the
 *          settings file nor a shared space's sync carries it
 *   PLC-15 after start-up, no request went to any other host (no map tiles, geocoding or scripts; the page's own CDN
 *          library and font fallbacks at start-up are not this feature's)
 * Run: NODE_PATH=$(npm root -g) node app/test/places.smoke.js   (TRELLIS_APP_DIR=dist/web runs it on a build; ONLY=PLC-12) */
"use strict";
const { browserType: chromium, until, lazyIdle, onLoad, appPath, bundled } = require("./browser-lib.js");
const path = require("path");
const APP = "file://" + path.join(path.resolve(__dirname, ".."), "index.html");
let n = 0; const fails = []; let browser; const offHost = [];
const HOME = { latitude: 51.5, longitude: -0.12 }; // the "home" tag's place (radius 200 m)
const NEAR_HOME = { latitude: 51.5009, longitude: -0.1201 }; // about 100 m from it
const SHOP = { latitude: 51.53, longitude: -0.1 }; // the "shop" tag's place (radius 300 m), about 3.6 km away
const now = Date.now();
const task = (id, title, tags, o = {}) => Object.assign({ id, title, status: "next", tags, contexts: [], createdAt: now - 1000, updatedAt: now - 1000 }, o);
const LIB = settings => ({
  tasks: {
    t1: task("t1", "Water the plants", ["home"], { projectId: "p1" }),
    t2: task("t2", "Paint the fence later", ["home"], { start: "2099-01-01" }),
    t3: task("t3", "Someday tidy the loft", ["home"], { status: "someday" }),
    t4: task("t4", "Buy oat milk", ["shop"]),
    t5: task("t5", "Fixed the tap", ["home"], { status: "done", completedAt: now - 500 }),
    t6: task("t6", "Call the bank", ["work"]),
  },
  projects: { p1: { id: "p1", name: "House", status: "active", createdAt: now - 2000, updatedAt: now - 2000 } },
  settings: Object.assign({ contexts: [] }, settings),
});
const PLACED = { home: { place: { lat: HOME.latitude, lng: HOME.longitude, r: 200 }, updatedAt: now - 900 }, shop: { place: { lat: SHOP.latitude, lng: SHOP.longitude, r: 300 }, updatedAt: now - 900 } };
/* Counts the page's position requests, keeping the browser's own geolocation working underneath. */
const COUNT_GEO = () => {
  window.__geo = { get: 0, watch: 0, clear: 0 };
  const g = navigator.geolocation; if (!g) return;
  const get = g.getCurrentPosition.bind(g), watch = g.watchPosition.bind(g), clear = g.clearWatch.bind(g);
  g.getCurrentPosition = (...a) => { window.__geo.get++; return get(...a); };
  g.watchPosition = (...a) => { window.__geo.watch++; return watch(...a); };
  g.clearWatch = (...a) => { window.__geo.clear++; return clear(...a); };
};
const NO_GEO = () => { try { Object.defineProperty(Navigator.prototype, "geolocation", { get: () => undefined, configurable: true }); } catch (e) { /* */ } };

const T = async (id, fn, o = {}) => {
  if (process.env.ONLY && !process.env.ONLY.split(",").includes(id)) return;
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, locale: "en-US" }, o.ctx || {}));
  const ok = (c, m) => { n++; if (!c) throw new Error("check failed: " + m); console.log("  ok - " + id + ": " + m); };
  try {
    /* The page's own library and font fallbacks (CDN, before the feature is touched) are not this feature's: only requests
       to other hosts after start-up, that the page had not already made, count. */
    let armed = false; const before = new Set();
    ctx.on("request", r => { const u = r.url(); if (!/^https?:/i.test(u) || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u)) return; if (!armed) before.add(u); else if (!before.has(u)) offHost.push(id + " " + u); });
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    p.loaded = []; await onLoad(p, u => { const r = appPath(u); if (r) p.loaded.push(r); });
    await p.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    await p.addInitScript(lib => { if (!localStorage.getItem("trellis-tasks-v1")) localStorage.setItem("trellis-tasks-v1", JSON.stringify(lib)); }, LIB(o.settings || {}));
    await p.addInitScript(o.noGeo ? NO_GEO : COUNT_GEO);
    await p.goto(APP + "#inbox"); await p.waitForFunction(() => typeof S !== "undefined" && S.ready, null, { timeout: 30000 });
    await p.addStyleTag({ content: "#alerts{display:none!important}" });
    await lazyIdle(p); armed = true;
    const ev = (f, a) => p.evaluate(f, a);
    await fn({ p, ok, ev, ctx });
    ok(p.errs.length === 0, "no page errors" + (p.errs.length ? ": " + p.errs.join("; ") : ""));
  } catch (e) { fails.push(id + ": " + e.message); console.log("  FAIL - " + id + ": " + e.message); }
  await ctx.close();
};
const rowsIn = ev => ev(() => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id).sort().join(","));
/** Open the place editor of tag through its Details dialog. */
async function openEditor(p, ev, tag) {
  await ev(t => go("tag-" + encodeURIComponent(t)), tag);
  await p.waitForSelector('#viewBody [data-act="ox-tag-details"]'); await p.click('#viewBody [data-act="ox-tag-details"]');
  await p.waitForSelector('#modalWrap [data-act="plc-edit"]'); await p.click('#modalWrap [data-act="plc-edit"]');
  await p.waitForSelector('#modalWrap form[data-form="plc-edit"]');
}
async function submitWith(p, ev, text, r) {
  await p.fill('#modalWrap input[name="where"]', text);
  if (r) await p.evaluate(v => { const s = document.querySelector('#modalWrap select[name="r"]'); const o = document.createElement("option"); o.value = v; o.textContent = v; s.appendChild(o); s.value = v; }, r);
  await p.click('#modalWrap form[data-form="plc-edit"] button.primary');
}

(async () => {
  browser = await chromium.launch();

  await T("PLC-10", async ({ p, ok, ev }) => {
    ok(await ev(() => Lazy.list().some(g => g.id === "places" && g.key === "featPlaces") && !Lazy.on("places")), "the places group exists and is off by default");
    ok(await ev(() => !document.querySelector('#side [data-route="nearby"]')), "no Nearby entry in the sidebar");
    await ev(() => go("tag-home")); await p.waitForSelector('#viewBody [data-act="ox-tag-details"]'); await p.click('#viewBody [data-act="ox-tag-details"]');
    await p.waitForSelector('#modalWrap form[data-form="ox-tag-details"]');
    ok(await ev(() => !document.querySelector('#modalWrap [data-act="plc-edit"]')), "no Place… button in the tag details");
    await ev(() => closeModal());
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-places", { timeout: 10000 });
    ok(await ev(() => !document.querySelector("#cho-F-places").checked && /Nearby/.test(document.querySelector('[data-cho="F-places"]').textContent)), "Choose how Trellis works → Features: Nearby is off");
    const f = bundled("js/projects/places.js");
    ok(!(await ev(() => Lazy.loaded("places") || typeof Places !== "undefined")) && (f !== "js/projects/places.js" || !p.loaded.includes(f)), "places.js was not loaded");
    ok(await ev(() => window.__geo.get + window.__geo.watch === 0), "nothing asked for the position");
  });

  await T("PLC-11", async ({ p, ok, ev }) => {
    await ev(() => openSettingsAt("cho")); await p.waitForSelector("#cho-F-places", { timeout: 10000 });
    await p.click("#cho-F-places");
    ok(await until(p, () => S.settings.featPlaces === true && !!document.querySelector('#side [data-route="nearby"]')), "turning Nearby on saves featPlaces and shows the sidebar entry");
    ok(await ev(() => window.__geo.get + window.__geo.watch === 0), "turning it on asks for nothing yet");
    await openEditor(p, ev, "home");
    ok(await ev(() => !!document.querySelector("#modalWrap .plc-prev svg") && /No place yet/.test(document.querySelector("#modalWrap .plc-sum").textContent)), "the editor opens with an empty preview");
    for (const bad of ["Paris", "91, 0", "0, 181", "1e1, 2", "<img src=x onerror=alert(1)>", "geo:abc,def", "https://example.com/?q=Paris"]) {
      await submitWith(p, ev, bad);
      ok(await until(p, () => { const e = document.querySelector("#modalWrap .plc-err"); return e && !e.hidden && /latitude from -90 to 90/.test(e.textContent); }) && (await ev(() => !(S.settings.tagMeta.home || {}).place)), "refused, nothing saved: " + bad);
    }
    ok(await ev(() => !document.querySelector("#modalWrap img")), "typed markup is never drawn");
    await submitWith(p, ev, "51.5, -0.12", "10");
    ok(await until(p, () => /radius from 25 to 50000/.test(document.querySelector("#modalWrap .plc-err").textContent)) && (await ev(() => !(S.settings.tagMeta.home || {}).place)), "an invalid radius is refused");
    await p.selectOption('#modalWrap select[name="r"]', "250");
    await p.fill('#modalWrap input[name="where"]', "https://www.openstreetmap.org/#map=17/51.5/-0.12");
    ok(await until(p, () => /Within 250 m of 51\.500000, -0\.120000/.test(document.querySelector("#modalWrap .plc-sum").textContent) && !!document.querySelector("#modalWrap .plc-ring")), "a maps link is read; the preview draws the circle");
    await p.click('#modalWrap [data-act="plc-here"]');
    ok(await until(p, () => document.querySelector('#modalWrap input[name="where"]').value === "51.500900, -0.120100"), "Use my current location fills in the position");
    ok(await ev(() => window.__geo.get === 1 && window.__geo.watch === 0 && /you are \d+ m away/.test(document.querySelector("#modalWrap .plc-sum").textContent) && !!document.querySelector("#modalWrap .plc-here")), "one reading, shown in the preview");
    await p.fill('#modalWrap input[name="where"]', "geo:51.5,-0.12;u=20");
    await p.selectOption('#modalWrap select[name="r"]', "500");
    await p.click('#modalWrap form[data-form="plc-edit"] button.primary');
    ok(await until(p, () => { const pl = (S.settings.tagMeta.home || {}).place; return pl && pl.lat === 51.5 && pl.lng === -0.12 && pl.r === 500 && document.getElementById("modalWrap").hidden; }), "a geo: URI and a radius are saved as tagMeta.home.place = {lat, lng, r}");
    await openEditor(p, ev, "home");
    ok(await ev(() => document.querySelector('#modalWrap input[name="where"]').value === "51.500000, -0.120000" && !!document.querySelector('#modalWrap [data-act="plc-clear"]')), "the editor shows the saved place and offers Remove place");
    await p.click('#modalWrap [data-act="plc-clear"]');
    ok(await until(p, () => !(S.settings.tagMeta.home || {}).place), "Remove place clears it");
  }, { ctx: { geolocation: NEAR_HOME, permissions: ["geolocation"] } });

  await T("PLC-12", async ({ p, ok, ev, ctx }) => {
    await ev(() => go("nearby"));
    ok(await until(p, () => !!document.querySelector('#viewBody .row[data-id="t1"]'), 15000), "permission already granted: Nearby shows without a button");
    ok((await rowsIn(ev)) === "t1", "only the available task of the tag around us (not deferred, someday, done, or the farther shop): " + (await rowsIn(ev)));
    ok(await ev(() => /#home/.test(document.querySelector("#viewBody .group-h").textContent) && /\d+ m away/.test(document.querySelector("#viewBody .group-h").textContent) && /Farther away: #shop 3\.\d km/.test(document.querySelector("#viewBody").textContent)), "the tag's distance and the farther places are shown");
    ok(await ev(() => window.__geo.watch === 1), "one position watch while the page is open");
    await ctx.setGeolocation(SHOP);
    ok(await until(p, () => [...document.querySelectorAll("#viewBody .row[data-id]")].map(r => r.dataset.id).join(",") === "t4", 15000), "moving to the shop lists its task instead");
    ok(await ev(() => !/51\.5009|-0\.1201/.test(Object.keys(localStorage).map(k => localStorage.getItem(k)).join("\n") + JSON.stringify(S.settings) + JSON.stringify(S.ui || {}))), "the position is in no storage (localStorage, settings, UI state)");
    await p.click('#viewBody [data-act="plc-stop"]');
    ok(await until(p, () => window.__geo.clear === 1 && !!document.querySelector('#viewBody [data-act="plc-locate"]') && !document.querySelector("#viewBody .row[data-id]")), "Stop using my location ends the watch and clears the list");
    await ev(() => renderBody());
    ok(await ev(() => window.__geo.watch === 1 && !!document.querySelector('#viewBody [data-act="plc-locate"]')), "and a redraw does not start it again although permission is granted");
    await p.click('#viewBody [data-act="plc-locate"]');
    ok(await until(p, () => window.__geo.watch === 2 && !!document.querySelector('#viewBody .row[data-id="t4"]'), 15000), "Show what's nearby starts it again");
    await ev(() => go("inbox"));
    ok(await until(p, () => window.__geo.clear === 2), "leaving Nearby stops the watch");
  }, { settings: { featPlaces: true, tagMeta: PLACED }, ctx: { geolocation: NEAR_HOME, permissions: ["geolocation"] } });

  await T("PLC-13", async ({ p, ok, ev, ctx }) => {
    await ctx.clearPermissions();
    await ev(() => go("nearby"));
    await p.waitForSelector("#viewBody");
    const btn = await until(p, () => !!document.querySelector('#viewBody [data-act="plc-locate"]') || /isn't allowed/.test(document.querySelector("#viewBody").textContent), 10000);
    ok(btn, "without permission: the button (or the denied message) and no list");
    if (await ev(() => !!document.querySelector('#viewBody [data-act="plc-locate"]'))) await p.click('#viewBody [data-act="plc-locate"]');
    ok(await until(p, () => /isn't allowed to use your location/.test(document.querySelector('#viewBody [role="alert"]').textContent), 15000), "denied: Nearby explains how to allow it");
    ok(await ev(() => !document.querySelector("#viewBody .row[data-id]")), "and lists no task");
    await openEditor(p, ev, "home");
    await p.click('#modalWrap [data-act="plc-here"]');
    ok(await until(p, () => /type the coordinates/.test(document.querySelector("#modalWrap .plc-err").textContent), 15000), "the editor says so and the field stays usable");
  }, { settings: { featPlaces: true, tagMeta: PLACED }, ctx: { geolocation: NEAR_HOME } });

  await T("PLC-13b", async ({ p, ok, ev }) => {
    await ev(() => go("nearby"));
    ok(await until(p, () => /Location isn't available/.test(document.querySelector("#viewBody").textContent)), "a browser without geolocation: Nearby says it can't work here");
  }, { settings: { featPlaces: true, tagMeta: PLACED }, noGeo: true });

  await T("PLC-14", async ({ p, ok, ev }) => {
    const r = await ev(async () => {
      const SM = TrellisSyncMerge;
      const snap = SM.buildSnapshotFrom({ tasks: S.tasks, projects: S.projects, settings: S.settings }, { deviceId: "d1", deviceName: "d1" }, Date.now()).snapshot;
      const synced = JSON.stringify(((snap.settings || {}).tagMeta || {}).home || null);
      const tagsGroup = SM.SYNC_GROUPS ? (SM.SYNC_GROUPS.find(g => g.id === "tags") || { keys: [] }).keys.includes("tagMeta") : true;
      await Lazy.load("publish").catch(() => {}); await Lazy.load("pjpages").catch(() => {});
      let pub = ""; try { pub = JSON.stringify(DXP.docFor("view:project:p1")); } catch (e) { pub = "error " + e.message; }
      await lzJS("io/settings-file"); const file = SettingsFile.text();
      return { synced, tagsGroup, spaceSkips: SM.SYNC_KEYS.includes("tagMeta"), pub, file };
    });
    ok(/"lat":51\.5/.test(r.synced) && /"r":200/.test(r.synced), "the place is in the sync snapshot's tagMeta: " + r.synced);
    ok(r.tagsGroup, "it travels in the settings group \"tags\" (own devices)");
    ok(/Water the plants/.test(r.pub) && /home/.test(r.pub) && !/51\.5|-0\.12|"place"|"lat"/.test(r.pub), "a published view copy shows the tag name but not its place");
    ok(!/tagMeta|51\.5|"place"/.test(r.file), "the settings file (shared with other people) carries no place");
    ok(r.spaceSkips, "a shared space's sync applies and sends none of the personal settings (tagMeta is a SYNC_KEY it skips)");
  }, { settings: { featPlaces: true, tagMeta: PLACED } });

  await browser.close();
  if (!process.env.ONLY || process.env.ONLY.includes("PLC-15")) { n++; if (offHost.length) { fails.push("PLC-15: requests to other hosts: " + offHost.slice(0, 5).join(", ")); console.log("  FAIL - PLC-15"); } else console.log("  ok - PLC-15: no request went to any host but the app's own (no map tiles, no geocoding)"); }
  console.log(`\nplaces.smoke.js: ${n - fails.length}/${n} checks passed`);
  if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
