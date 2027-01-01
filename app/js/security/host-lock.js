/* "Only contact the places I use" (global HostLock; docs/ASSUMED-BREACH.md stage 4): while settings.hostLock is on, this page
 * sends nothing to, and loads no picture, sound or document from, a host that is not set up in Trellis or on the person's own
 * list. In a browser it adds a second content policy to the page. Browsers combine policies by the strictest, and one can't be
 * taken back while the page is open, so script that gets in later can't widen it; a new host therefore needs a reload. The
 * phone app's own requests (js/platform/platform.js http(), which no content policy sees) ask check() before each one.
 * What is refused is counted by host in this section, with an Add button, and a refused request is said once per host.
 * It is a barrier, not a wall: a page can still be made to open an address, and the list itself is stored on this device.
 * Loads lazily: the Lazy group "hostlock" (js/review/flows.js), at start while the switch is on, else with its Settings
 * section. Settings (this device only, not synced): hostLock, hostList [origin]. ACT hl-on, hl-add, hl-del, hl-allow,
 * hl-reload. Strings hl.*. Tests: test/host-lock.smoke.js (HL-xx). */
"use strict";
const HostLock = (() => {
  const { html } = HtmlTag; const IT = LXP("hl.");
  /** Hosts the app itself loads its pinned libraries and fonts from (the page's own policy names them too). */
  const OWN = ["https://cdnjs.cloudflare.com", "https://cdn.jsdelivr.net", "https://fonts.gstatic.com", "https://fonts.googleapis.com"];
  const ADDRESS_KEY = /(url|uri|base|host|server|endpoint|origin|feed|site|instance|address)s?$/i, LIST_MAX = 200;
  const refused = new Map(); let locked = null; // origins refused since the page opened → times; the origins of the policy in force

  /** What a person types or a setting holds → its origin ("https://host[:port]"; "https://*.domain" stays), or "". */
  function originOf(v) {
    const t = String(v || "").trim(); if (!t || t.length > 2048) return "";
    const wild = /^(?:https:\/\/)?(\*\.)([a-z0-9-]+(?:\.[a-z0-9-]+)+)\/?$/i.exec(t); if (wild) return "https://*." + wild[2].toLowerCase();
    let u; try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^[^/]+:\d+(\/|$)/.test(t) ? t.replace(/^webcals?:/i, "https:").replace(/^ws/i, "http") : "https://" + t); } catch (e) { return ""; }
    return /^https?:$/.test(u.protocol) && /^[a-z0-9.[\]:-]+$/i.test(u.host) ? u.origin : "";
  }
  /** The origins of every address under a key that names one, in the settings and this device's set-up (never in notes or tasks). */
  function configured() {
    const out = new Set(); let left = 20000;
    const walk = (v, named, depth) => {
      if (left-- <= 0 || depth > 8 || v == null) return;
      if (typeof v === "string") { if (named && /^(https?|webcals?|wss?):\/\//i.test(v.trim())) { const o = originOf(v); if (o) out.add(o); } return; }
      if (typeof v === "object") for (const k of Object.keys(v)) walk(v[k], Array.isArray(v) ? named : ADDRESS_KEY.test(k), depth + 1);
    };
    walk(Object.assign({}, S.settings, { hostList: null }), false, 0); walk(TrellisStorage.meta.all(), false, 0);
    try { walk(SafeJSON.or(localStorage.getItem("trellis-platform-v1"), {}), false, 0); } catch (e) { /* no storage */ }
    out.delete(location.origin); return [...out].sort();
  }
  const mine = () => (Array.isArray(S.settings.hostList) ? S.settings.hostList : []).map(originOf).filter(Boolean).slice(0, LIST_MAX);
  const isOn = () => S.settings.hostLock === true;
  /** Every origin the page may contact besides its own. */
  const allowed = () => [...new Set(OWN.concat(configured(), mine()))];
  /** Whether an address may be contacted under list (the one in force, else the one that would be). */
  function allows(url, list = locked || allowed()) {
    let u; try { u = new URL(url, location.href); } catch (e) { return false; }
    if (/^(data|blob):$/.test(u.protocol) || u.origin === location.origin) return true;
    return list.some(o => (o.startsWith("https://*.") ? u.protocol === "https:" && !u.port && u.hostname.endsWith(o.slice(9)) : o === u.origin));
  }
  /** For the phone app's own requests: throws when the switch is on and the address is not allowed. */
  function check(url) { if (!isOn() || allows(url, allowed())) return; note(url, true); throw new Error(IT("refused", "Trellis did not contact {host}: it is not on your list (Settings → General)", { host: hostOf(url) })); }
  const hostOf = url => { try { return new URL(url).host; } catch (e) { return String(url).slice(0, 80); } };
  /** Count a refused address; a refused request (not a picture) is also said, once per host. */
  function note(url, say) {
    const o = originOf(url); if (!o) return;
    const first = !refused.has(o); if (first && refused.size >= LIST_MAX) return; refused.set(o, (refused.get(o) || 0) + 1);
    if (first && say) toast(IT("refused", "Trellis did not contact {host}: it is not on your list (Settings → General)", { host: hostOf(url) }));
    if (first && String(S.route).startsWith("settings")) refreshSettingsPage();
  }
  /** Put the policy into the page, once. */
  function lock() {
    if (locked || !isOn()) return; locked = allowed();
    const live = locked.filter(o => !OWN.includes(o)).map(o => o.replace(/^http/, "ws")), list = ["'self'", ...locked].join(" ");
    const m = document.createElement("meta"); m.httpEquiv = "Content-Security-Policy";
    m.content = `connect-src ${list} ${live.join(" ")} data: blob: ipc: http://ipc.localhost; img-src ${list} data: blob:; media-src ${list} data: blob:; object-src ${list} blob:`;
    document.addEventListener("securitypolicyviolation", e => { if (/^(connect|img|media|object)-src/.test(e.effectiveDirective || "")) note(e.blockedURI, e.effectiveDirective === "connect-src"); });
    document.head.appendChild(m);
  }

  /* ----- Settings → General ----- */
  /** One row: an origin and its button. */
  const row = (o, act, label, sub) => html`<li class="hstack" data-hl="${o}"><span>${o.replace(/^https:\/\//, "")}${sub ? html` <span class="muted">${sub}</span>` : ""}</span>${act ? html`<button type="button" class="btn sm" data-act="${act}" data-v="${o}" aria-label="${label + ": " + o}">${label}</button>` : ""}</li>`;
  /** The Settings section "Only contact the places I use". */
  function sectionHTML() {
    const own = mine(), set = configured(), stale = locked ? !isOn() || allowed().some(o => !locked.includes(o)) : false;
    const no = [...refused].filter(([o]) => !allows(o + "/", allowed()));
    return String(html`<div class="stack"><label class="switch"><input type="checkbox" data-act-change="hl-on" ${isOn() ? "checked" : ""}><span>${IT("on", "Only contact the places I use")}</span></label>
      <p class="muted">${IT("onP", "Trellis then sends nothing to, and loads no picture from, any other host, so something harmful in a note or a plug-in has nowhere to send your data. Pictures from other web sites stay hidden until you add their host.")}</p>
      ${stale ? html`<p role="status">${IT("reloadP", "Your change counts after a reload.")} <button type="button" class="btn sm" data-act="hl-reload">${IT("reload", "Reload now")}</button></p>` : ""}
      ${isOn() ? html`${no.length ? html`<h4>${IT("no", "Not contacted since you opened Trellis")}</h4><ul class="plain">${no.map(([o, n]) => row(o, "hl-allow", IT("add", "Add"), "× " + n))}</ul>` : ""}
      <h4>${IT("set", "Set up in Trellis")}</h4>${set.length ? html`<ul class="plain">${set.map(o => row(o))}</ul>` : html`<p class="muted">${IT("none", "None")}</p>`}
      <h4>${IT("mine", "Added by you")}</h4>${own.length ? html`<ul class="plain">${own.map(o => row(o, "hl-del", IT("del", "Remove")))}</ul>` : ""}
      <div class="hstack"><label class="lbl">${IT("host", "Host")}<input class="ctl" id="hlHost" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="api.example.com"></label><button type="button" class="btn" data-act="hl-add">${IT("add", "Add")}</button></div>` : ""}</div>`);
  }
  Lazy.ctx("hostlock")["hl"] = sectionHTML;
  /** Keep the person's own list and draw the section again. */
  const keep = l => { setSetting("hostList", [...new Set(l)].slice(0, LIST_MAX)); refreshSettingsPage(); };
  ACT["hl-on"] = el => { setSetting("hostLock", !!el.checked); lock(); refreshSettingsPage(); };
  ACT["hl-add"] = () => { const i = /** @type {HTMLInputElement} */ ($("#hlHost")), o = originOf(i.value); if (!o) { toast(IT("bad", "That is not a host name")); i.focus(); return; } keep(mine().concat(o)); };
  ACT["hl-allow"] = el => keep(mine().concat(originOf(el.dataset.v)));
  ACT["hl-del"] = el => keep(mine().filter(o => o !== el.dataset.v));
  ACT["hl-reload"] = () => location.reload();
  document.addEventListener("keydown", e => { if (e.key === "Enter" && /** @type {Element} */ (e.target).id === "hlHost") { e.preventDefault(); ACT["hl-add"](); } });
  lock();
  return { check, allows, _A: { originOf, configured, allowed } };
})();
