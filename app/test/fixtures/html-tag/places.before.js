/* Fixture for app/test/html-tag.smoke.js (HT-88): js/projects/places.js exactly as it was before its markup moved to the
 * html tag (hand-escaped template literals); the test runs it in the same page after the current file and requires the same
 * markup. Never loaded by the app. The original header follows. */
/* Places on tags and the Nearby list while Trellis is open (gap G14, OmniFocus 9 web part; prefix plc, strings plc.*).
 * Loads lazily: the "places" Lazy group of js/projects/tags.js (Settings → Choose how Trellis works → Features → Nearby,
 * featPlaces, off by default), which keeps the switch, the sidebar entry (Extras, hidden while off), the route `nearby`,
 * a loading body and the ACT stub plc-edit behind the Place… button of the tag details dialog.
 * Data: settings.tagMeta[tag].place = {lat, lng, r} (degrees, metres; synced with the rest of tagMeta, settings group
 *   "tags"). Written through OrgWs._h.setTagMeta; read back only through Places.valid, so a malformed or hostile value
 *   from another device is ignored, never drawn.
 * Privacy (docs/SECURITY-MODEL.md "Places on tags"): the device's position is read only while the Nearby page is on screen
 *   and visible (watchPosition, stopped on leaving the page or hiding the tab) or once on "Use my current location" in
 *   the editor, only after the feature is on and the browser grants permission. It is kept in memory only: never stored,
 *   synced, logged or sent anywhere. No map tiles, geocoding or other outside requests: places are typed or pasted
 *   coordinates, and the preview is drawn here (SVG).
 * ACT: plc-edit, plc-here, plc-clear, form:plc-edit, plc-locate, plc-stop. Registers: BODY plc-near, AFTER.
 * API (pure, also Node): Places = {parse(text), coords(lat, lng), radius(v), valid(place), distance(a, b), nearby(meta, pos),
 *   preview(place, pos), RADII}.
 * Tests: test/places.test.js PLC-0x (pure), test/places.smoke.js PLC-1x (browser, fake geolocation).
 */
"use strict";
const Places = (() => {
  const RADII = [100, 250, 500, 1000, 2000, 5000], R_MIN = 25, R_MAX = 50000;
  const NUM = /^[+-]?\d{1,3}(?:\.\d{1,15})?$/;
  /** A coordinate written as a plain decimal number (no exponent, no hex, at most 3 integer digits), else NaN. */
  const num = s => (typeof s === "number" ? s : typeof s === "string" && NUM.test(s.trim()) ? Number(s.trim()) : NaN);
  const round6 = x => Math.round(x * 1e6) / 1e6 || 0; // || 0: no -0
  /** {lat, lng} rounded to 6 decimals (about 10 cm) when both are finite numbers in range, else null. */
  function coords(lat, lng) {
    const a = num(lat), b = num(lng);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < -90 || a > 90 || b < -180 || b > 180) return null;
    return { lat: round6(a), lng: round6(b) };
  }
  /** A radius in whole metres, R_MIN to R_MAX (a number, or a string of digits), else null. */
  function radius(v) {
    const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,6}$/.test(v.trim()) ? Number(v.trim()) : NaN;
    return Number.isInteger(n) && n >= R_MIN && n <= R_MAX ? n : null;
  }
  /** A stored place as {lat, lng, r} when every field is valid, else null (read side: synced data is not trusted). */
  function valid(p) {
    if (!p || typeof p !== "object" || Array.isArray(p) || typeof p.lat !== "number" || typeof p.lng !== "number" || typeof p.r !== "number") return null;
    const c = coords(p.lat, p.lng), r = radius(p.r);
    return c && r ? { lat: c.lat, lng: c.lng, r } : null;
  }
  /** Two numbers "lat, lng" (one comma or semicolon and / or spaces between) → {lat, lng} or null. */
  const pair = s => {
    const t = String(s || "").trim(); if ((t.match(/[,;]/g) || []).length > 1) return null;
    const parts = t.replace(/[,;]/, " ").trim().split(/\s+/); return parts.length === 2 ? coords(parts[0], parts[1]) : null;
  };
  /** Coordinates from what a person pastes: "48.8584, 2.2945", a geo: URI (RFC 5870), or a maps link that carries them
   *  (…/@lat,lng,zoom, ?q= / ll= / query= / center= / destination=lat,lng, !3dlat!4dlng, OpenStreetMap mlat / mlon or
   *  #map=zoom/lat/lng). Only the text is read: nothing is fetched. → {lat, lng} or null. */
  function parse(text) {
    const raw = String(text == null ? "" : text); if (raw.length > 2048) return null; const s = raw.trim(); if (!s) return null;
    let m = /^geo:([+-]?[\d.]+),([+-]?[\d.]+)(?:,[+-]?[\d.]+)?(?:[;?].*)?$/i.exec(s);
    if (m) return coords(m[1], m[2]);
    if (!/^https?:\/\//i.test(s)) return pair(s);
    let u; try { u = new URL(s); } catch (e) { return null; }
    const tries = [];
    if ((m = /@([+-]?[\d.]+),([+-]?[\d.]+)/.exec(decodeURIComponent(u.pathname)))) tries.push(coords(m[1], m[2]));
    if ((m = /!3d([+-]?[\d.]+)!4d([+-]?[\d.]+)/.exec(s))) tries.push(coords(m[1], m[2]));
    ["q", "query", "ll", "sll", "center", "destination", "daddr"].forEach(k => { const v = u.searchParams.get(k); if (v) tries.push(pair(v)); });
    if (u.searchParams.get("mlat") && u.searchParams.get("mlon")) tries.push(coords(u.searchParams.get("mlat"), u.searchParams.get("mlon")));
    if ((m = /map=\d{1,2}(?:\.\d+)?\/([+-]?[\d.]+)\/([+-]?[\d.]+)/.exec(u.hash))) tries.push(coords(m[1], m[2]));
    return tries.find(Boolean) || null;
  }
  const RAD = Math.PI / 180, EARTH = 6371008.8;
  /** Great-circle distance in metres between two {lat, lng} (haversine). */
  function distance(a, b) {
    const dLat = (b.lat - a.lat) * RAD, dLng = (b.lng - a.lng) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /** Every tag of meta ({tag: {place}}) with a valid place, nearest first, as {tag, place, d, near} (near: d ≤ r) for
   *  position pos ({lat, lng}). */
  function nearby(meta, pos) {
    const here = pos && coords(pos.lat, pos.lng); if (!here) return [];
    return Object.keys(meta && typeof meta === "object" ? meta : {}).map(tag => { const place = valid(meta[tag] && meta[tag].place); if (!place) return null; const d = distance(here, place); return { tag, place, d, near: d <= place.r }; })
      .filter(Boolean).sort((x, y) => x.d - y.d || (x.tag < y.tag ? -1 : 1));
  }
  /** A small SVG of the place's circle (the radius) and, when pos is given, the position relative to it (a filled dot
   *  inside the drawing, a hollow one at its edge when farther). Numbers only: no text from the data goes in. */
  function preview(place, pos) {
    const p = valid(place); const S = 160, C = S / 2, R = 44, EDGE = 72;
    let h = `<svg class="plc-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg" focusable="false" aria-hidden="true">`;
    h += `<rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="10" class="plc-bg"/><path d="M${C} 8V${S - 8}M8 ${C}H${S - 8}" class="plc-axis"/>`;
    if (p) {
      h += `<circle cx="${C}" cy="${C}" r="${R}" class="plc-ring"/><circle cx="${C}" cy="${C}" r="3.5" class="plc-centre"/>`;
      const q = pos && coords(pos.lat, pos.lng);
      if (q) {
        const dx = (q.lng - p.lng) * 111320 * Math.cos(p.lat * RAD), dy = (q.lat - p.lat) * 110540;
        let x = dx * (R / p.r), y = -dy * (R / p.r); const len = Math.hypot(x, y); const off = len > EDGE;
        if (off) { x = (x / len) * EDGE; y = (y / len) * EDGE; }
        h += `<circle cx="${(C + x).toFixed(1)}" cy="${(C + y).toFixed(1)}" r="5" class="plc-here${off ? " off" : ""}"/>`;
      }
    }
    return h + `<text x="${C}" y="14" class="plc-n" text-anchor="middle">N</text></svg>`;
  }
  return { parse, coords, radius, valid, distance, nearby, preview, RADII, R_MIN, R_MAX };
})();
if (typeof module === "object" && module.exports) module.exports = Places;

(() => {
  if (typeof document === "undefined" || !globalThis.OrgWs) return; // Node
  const { setTagMeta, tagMeta, rerender } = OrgWs._h;
  const T = LXP("plc.");
  const geo = () => (typeof navigator !== "undefined" && navigator.geolocation) || null;
  /* The position: memory only, while the Nearby page is on screen (never stored, synced or sent). */
  let here = null, watchId = null, state = "idle", paused = false; // state: idle | asking | ok | denied | unavailable | error; paused: "Stop using my location" until the page is left
  const onNearby = () => !S.search && S.route === "nearby";
  const GEO_OPTS = { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 };
  /** End the position watch; with forget, also drop the position and go back to "idle". */
  function stop(forget) { const g = geo(); if (watchId !== null && g) g.clearWatch(watchId); watchId = null; if (forget) { here = null; state = "idle"; } }
  const errState = e => (e && e.code === 1 ? "denied" : e && e.code === 2 ? "unavailable" : "error");
  /** Watch the position while the Nearby page is visible (the browser asks for permission on the first call). */
  function watch() {
    const g = geo(); if (!g || watchId !== null || document.hidden || !Lazy.on("places")) return;
    if (!here) state = "asking";
    watchId = g.watchPosition(p => {
      const c = Places.coords(p.coords.latitude, p.coords.longitude); if (!c) return;
      const moved = !here || Places.distance(here, c) > 15; here = c; const was = state; state = "ok";
      if (onNearby() && (moved || was !== "ok")) renderBody();
    }, e => { state = errState(e); if (state === "denied") stop(); if (onNearby()) renderBody(); }, GEO_OPTS);
  }
  /** Ask the browser only once it would not prompt (permission already granted); otherwise wait for the button. */
  function autoWatch() {
    if (watchId !== null || state === "denied" || paused) return;
    try { navigator.permissions.query({ name: "geolocation" }).then(r => { if (r.state === "granted" && onNearby()) { watch(); renderBody(); } else if (r.state === "denied") { state = "denied"; if (onNearby()) renderBody(); } }, () => {}); } catch (e) { /* no Permissions API: the button asks */ }
  }
  AFTER.push(m => { if (!m || m.kind !== "plc-near") { stop(true); paused = false; } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else if (onNearby() && !paused && state !== "denied" && (here || state === "asking")) watch(); });

  const fmtDist = m => (m < 1000 ? T("m", "{n} m", { n: String(Math.round(m)) }) : T("km", "{n} km", { n: (m / 1000).toFixed(m < 10000 ? 1 : 0) }));
  /** Whether task t carries tag or a tag nested under it (own, project or area tags), as the tag's own list counts it. */
  const hasTag = (t, tag, meta) => { const fam = OrgX.tagFamily(tag, meta); return [...window.effectiveTags(t)].some(x => fam.has(x) || [...fam].some(f => x.startsWith(f + "/"))); };
  const note = (txt, cls = "") => `<p class="muted plc-note ${cls}">${esc(txt)}</p>`;

  BODY["plc-near"] = () => {
    if (!Lazy.on("places")) return emptyHTML("plc", esc(T("offT", "Nearby is off")), esc(T("off", "Turn it on in Settings → Choose how Trellis works → Features.")));
    const priv = note(T("privacy", "Your location stays on this device. Trellis reads it only while this page is open and doesn't save or sync it."));
    if (!geo()) return emptyHTML("plc", esc(T("noGeoT", "Location isn't available")), esc(T("noGeo", "This browser can't share your location with Trellis, so Nearby can't work here.")));
    const meta = tagMeta(); const placed = Object.keys(meta).filter(t => Places.valid(meta[t] && meta[t].place));
    if (!placed.length) return emptyHTML("plc", esc(T("noneT", "No places yet")), esc(T("none", "Open a tag's Details and choose Place… to give it a place."))) + `<p class="plc-row"><button type="button" class="btn" data-act="nav" data-route="contexts">${esc(T("toTags", "Open Tags"))}</button></p>`;
    if (state === "denied") return `<div class="plc-msg" role="alert">${esc(T("denied", "Trellis isn't allowed to use your location. Allow it for this site in the browser's settings, then open Nearby again."))}</div>` + priv;
    if (!here) {
      autoWatch();
      const err = state === "unavailable" ? T("unavail", "Your location isn't available right now.") : state === "error" ? T("timeout", "Finding your location took too long. Try again.") : "";
      return (err ? `<div class="plc-msg" role="alert">${esc(err)}</div>` : "") + (state === "asking" ? `<p class="muted" role="status">${esc(T("finding", "Finding your location…"))}</p>` : `<p class="plc-row"><button type="button" class="btn primary" data-act="plc-locate">${ic("plc")}${esc(T("locate", "Show what's nearby"))}</button></p>`) + priv;
    }
    const list = Places.nearby(meta, here); const near = list.filter(x => x.near), far = list.filter(x => !x.near);
    const c = ctx(); const later = Engine.laterMap(S.projects, all(), c);
    const avail = areaFiltered(all()).filter(t => Engine.isAvailable(t, c, later)); const seen = new Set();
    let h = "";
    near.forEach(x => { // a task under the nearest of its tags only
      const ts = avail.filter(t => !seen.has(t.id) && hasTag(t, x.tag, meta)).sort(byDefault); ts.forEach(t => seen.add(t.id));
      h += groupHTML(`${ic("plc")} #${esc(x.tag)} <span class="muted plc-d">${esc(T("away", "{dist} away", { dist: fmtDist(x.d) }))}</span>`, ts, { key: "plc-" + x.tag, always: true, emptyText: esc(T("emptyTag", "No available tasks with this tag.")) });
    });
    if (!near.length) h += emptyHTML("plc", esc(T("nothingT", "Nothing nearby")), esc(T("nothing", "None of your tagged places is within its radius right now.")));
    if (far.length) h += note(T("farther", "Farther away: {list}", { list: far.slice(0, 12).map(x => "#" + x.tag + " " + fmtDist(x.d)).join(", ") }), "plc-far");
    return h + `<p class="plc-row"><button type="button" class="btn sm" data-act="plc-stop">${esc(T("stop", "Stop using my location"))}</button></p>` + priv;
  };
  ACT["plc-locate"] = () => { paused = false; state = "asking"; watch(); renderBody(); };
  ACT["plc-stop"] = () => { stop(true); paused = true; renderBody(); };

  /* ---------- the place editor (tag details → Place…) ---------- */
  let edHere = null; // the editor's own one-off reading (memory only), for the preview
  const form = () => /** @type {any} */ (document.querySelector('#modalWrap form[data-form="plc-edit"]'));
  const radiusLabel = r => T("within", "Within {r}", { r: fmtDist(r) });
  /** Redraw the editor's preview and summary from its fields (and the one-off reading, if any). */
  function refresh(f) {
    const c = Places.parse(f.where.value), r = Places.radius(f.r.value);
    const p = c && r ? { lat: c.lat, lng: c.lng, r } : null;
    f.querySelector(".plc-prev").innerHTML = Places.preview(p, edHere); // numbers only (Places.preview)
    f.querySelector(".plc-sum").textContent = p ? T("sum", "{within} of {lat}, {lng}", { within: radiusLabel(r), lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) }) + (edHere ? " · " + T("youAre", "you are {dist} away", { dist: fmtDist(Places.distance(edHere, p)) }) : "") : T("noPlace", "No place yet.");
  }
  const showErr = (f, msg) => { const e = f.querySelector(".plc-err"); e.textContent = msg || ""; e.hidden = !msg; };
  ACT["plc-edit"] = (el, e, ctxv) => {
    const tag = (ctxv && ctxv.v) || el.dataset.v; if (!tag) return;
    const cur = Places.valid((tagMeta()[tag] || {}).place); edHere = null;
    const r = cur ? cur.r : 250; const radii = Places.RADII.includes(r) ? Places.RADII : Places.RADII.concat(r).sort((a, b) => a - b);
    openModal(`<h2>${esc(T("edTitle", "Place for #{tag}", { tag }))}</h2><p class="sub">${esc(T("edIntro", "Nearby lists this tag's available tasks while you are inside the circle. Paste coordinates such as 48.8584, 2.2945, a geo: link or a map link that contains coordinates, or use your current location. No map is loaded from the internet."))}</p>
      <form class="stack" data-form="plc-edit" data-v="${esc(tag)}" autocomplete="off" novalidate>
      <label class="lbl">${esc(T("coords", "Coordinates (latitude, longitude)"))}<input class="ctl" name="where" maxlength="2048" spellcheck="false" value="${cur ? esc(cur.lat.toFixed(6) + ", " + cur.lng.toFixed(6)) : ""}" placeholder="48.8584, 2.2945"></label>
      <div class="plc-row"><button type="button" class="btn sm" data-act="plc-here">${ic("plc")}${esc(T("here", "Use my current location"))}</button><span class="muted plc-st" role="status"></span></div>
      <label class="lbl">${esc(T("radius", "Radius"))}<select class="ctl" name="r">${radii.map(x => `<option value="${x}" ${x === r ? "selected" : ""}>${esc(fmtDist(x))}</option>`).join("")}</select></label>
      <div class="plc-box"><div class="plc-prev"></div><p class="muted plc-sum" aria-live="polite"></p></div>
      <p class="plc-err" role="alert" hidden></p>
      <div class="row-btns"><button class="btn primary">${esc(T("save", "Save place"))}</button>${cur ? `<button type="button" class="btn" data-act="plc-clear" data-v="${esc(tag)}">${esc(T("remove", "Remove place"))}</button>` : ""}<button type="button" class="btn" data-act="close-modal">${esc(T("cancel", "Cancel"))}</button></div></form>`);
    const f = form(); if (!f) return;
    const upd = () => { showErr(f, ""); refresh(f); };
    f.where.addEventListener("input", upd); f.r.addEventListener("change", upd); refresh(f);
  };
  ACT["plc-here"] = () => {
    const f = form(); if (!f) return; const g = geo(); const st = f.querySelector(".plc-st");
    if (!g) { showErr(f, T("noGeo", "This browser can't share your location with Trellis, so Nearby can't work here.")); return; }
    st.textContent = T("finding", "Finding your location…");
    g.getCurrentPosition(p => {
      const c = Places.coords(p.coords.latitude, p.coords.longitude); const f2 = form(); if (!f2) return;
      f2.querySelector(".plc-st").textContent = "";
      if (!c) { showErr(f2, T("unavail", "Your location isn't available right now.")); return; }
      edHere = c; f2.where.value = c.lat.toFixed(6) + ", " + c.lng.toFixed(6); showErr(f2, ""); refresh(f2);
    }, e => {
      const f2 = form(); if (!f2) return; f2.querySelector(".plc-st").textContent = "";
      const s = errState(e);
      showErr(f2, s === "denied" ? T("deniedEd", "Trellis isn't allowed to use your location. Allow it for this site in the browser's settings, or type the coordinates.") : s === "unavailable" ? T("unavail", "Your location isn't available right now.") : T("timeout", "Finding your location took too long. Try again."));
    }, GEO_OPTS);
  };
  ACT["form:plc-edit"] = f => {
    const tag = f.dataset.v; const c = Places.parse(f.where.value); const r = Places.radius(f.r.value);
    if (!c) { showErr(f, T("errCoords", "Enter a latitude from -90 to 90 and a longitude from -180 to 180, for example 48.8584, 2.2945.")); f.where.focus(); return; }
    if (!r) { showErr(f, T("errRadius", "Choose a radius from {min} to {max} metres.", { min: String(Places.R_MIN), max: String(Places.R_MAX) })); return; }
    setTagMeta(tag, { place: { lat: c.lat, lng: c.lng, r } }); edHere = null;
    closeModal(); toast(T("saved", "Place saved for #{tag}", { tag })); rerender();
  };
  ACT["plc-clear"] = (el, e, ctxv) => {
    const tag = (ctxv && ctxv.v) || el.dataset.v; if (!tag) return;
    setTagMeta(tag, { place: null }); edHere = null; closeModal(); toast(T("removed", "Place removed from #{tag}", { tag })); rerender();
  };

  addStyle(`
  .plc-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}.plc-note{font-size:12px;margin-top:12px}
  .plc-msg{padding:10px 12px;border-radius:8px;background:var(--bg2,rgba(127,127,127,.12));margin:8px 0}
  .plc-err{color:var(--danger,#c0392b);margin:0}.plc-d{font-weight:400;font-size:12px;margin-left:6px}
  .plc-box{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.plc-sum{margin:0;flex:1;min-width:160px}
  .plc-svg .plc-bg{fill:var(--bg2,rgba(127,127,127,.08));stroke:var(--line,rgba(127,127,127,.3))}.plc-svg .plc-axis{stroke:var(--line,rgba(127,127,127,.25));stroke-dasharray:3 4}
  .plc-svg .plc-ring{fill:color-mix(in srgb,var(--accent,#3a7) 18%,transparent);stroke:var(--accent,#3a7);stroke-width:2}
  .plc-svg .plc-centre{fill:var(--accent,#3a7)}.plc-svg .plc-here{fill:var(--text,#222);stroke:var(--bg,#fff);stroke-width:2}
  .plc-svg .plc-here.off{fill:none;stroke:var(--text,#222)}.plc-svg .plc-n{font-size:10px;fill:var(--muted,#888)}
  `);
})();
