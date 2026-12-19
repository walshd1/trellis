/* Fixture for app/test/html-tag.smoke.js (HT-43): js/integrations/plugin-packages.js exactly as it was before its markup
 * moved to the html tag (hand-escaped template literals); the test runs it in the same page after the current file and
 * requires the same markup. Never loaded by the app. The original header follows. */
/* Plug-in packages (pure: W10I; Node) and their install UI (prefix w10i). Loads lazily (lazy, loaded by js/integrations/plugins.js
 * Lazy.group("plugins"), the group's last file: it calls OrgPlugins.ready()), not at start-up. ACT: w10i-plg-file,
 * form:w10i-plg-url, w10i-plg-cancel, w10i-plg-install, form:w10i-idx, w10i-idx-load, w10i-idx-reset, w10i-cat-pick. Registers:
 * OrgPlugins.sections w10i-plg. Tests: test/redteam-client2.smoke.js, test/wave10-int.smoke.js, test/wave10-int.test.js. */
"use strict";
(() => {
  const SJ = ((typeof TrellisSyncMerge === "object" && TrellisSyncMerge) || require("../../lib/sync-merge.js")).safeJSON; // safe JSON (lib/sync-merge.js; required in Node)
  const trim = (s, n = 4000) => String(s == null ? "" : s).slice(0, n);

  /* ---------------- plug-in packages ---------------- */
  const PLUGIN_MAX = 200000;
  const ID_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
  const VER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
  /** Compare two version strings by major, minor and patch numbers. → -1, 0 or 1 */
  const cmpVer = (a, b) => { const x = String(a).split(/[.+-]/).map(n => parseInt(n, 10) || 0), y = String(b).split(/[.+-]/).map(n => parseInt(n, 10) || 0); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); } return 0; };
  const PERMS = ["tasks.read", "tasks.write", "projects.read", "projects.write", "ui.commands", "ui.panel", "network"];
  /**
   * Check a plug-in manifest (manifest.json) and its files. m: parsed manifest; files: {name: text}.
   * Required: id (letters, digits, . _ -), name, version (x.y.z); main defaults to plugin.js and must be a file in the
   * package; manifestVersion 1 if given; minTrellis (x.y.z) not newer than this app. → {ok, errors[], warnings[], plugin}
   */
  function checkManifest(m, files, { appVersion = "0.0.0" } = {}) {
    const errors = [], warnings = [];
    if (!m || typeof m !== "object" || Array.isArray(m)) return { ok: false, errors: ["manifest.json is missing or isn't a JSON object."], warnings, plugin: null };
    if (m.manifestVersion != null && m.manifestVersion !== 1) errors.push(`manifestVersion ${m.manifestVersion} isn't supported (use 1).`);
    if (typeof m.id !== "string" || !ID_RE.test(m.id)) errors.push("id must be 2-64 letters, digits, dots, dashes or underscores.");
    if (typeof m.name !== "string" || !m.name.trim() || m.name.length > 60) errors.push("name is required (at most 60 characters).");
    if (typeof m.version !== "string" || !VER_RE.test(m.version)) errors.push("version must look like 1.0.0.");
    if (m.minTrellis != null && (!VER_RE.test(String(m.minTrellis)) || cmpVer(m.minTrellis, appVersion) > 0)) errors.push(`needs Trellis ${m.minTrellis} or newer (this is ${appVersion}).`);
    const main = typeof m.main === "string" && m.main ? m.main.replace(/^\.\//, "") : "plugin.js";
    if (/(^|\/)\.\.(\/|$)|^\//.test(main) || !/\.js$/i.test(main)) errors.push("main must be a .js file inside the package.");
    const code = files ? files[main] : undefined;
    if (typeof code !== "string") errors.push(`the package has no ${main}.`);
    else if (!code.trim()) errors.push(`${main} is empty.`);
    else if (code.length > PLUGIN_MAX) errors.push(`${main} is larger than ${PLUGIN_MAX / 1000} kB.`);
    const perms = Array.isArray(m.permissions) ? m.permissions.map(String) : [];
    perms.filter(x => !PERMS.includes(x)).forEach(x => warnings.push(`unknown permission “${x}” is ignored`));
    Object.keys(files || {}).filter(f => f !== main && f !== "manifest.json" && /\.js$/i.test(f)).forEach(f => warnings.push(`${f} isn't loaded (only ${main} runs)`));
    if (m.homepage != null && !/^https:\/\//i.test(String(m.homepage))) warnings.push("homepage isn't an https address and is ignored");
    const ok = !errors.length;
    return { ok, errors, warnings, plugin: ok ? { id: m.id, name: m.name.trim(), version: m.version, main, code, description: trim(m.description || "", 500), author: trim(m.author || "", 120), homepage: /^https:\/\//i.test(String(m.homepage || "")) ? String(m.homepage).slice(0, 300) : "", permissions: perms.filter(x => PERMS.includes(x)) } : null };
  }
  /** Read a plug-in ZIP (manifest.json at the root or inside one top folder) with js/io/zip.js → {manifest, files}. */
  async function unzipPlugin(bytes, Zip) {
    if (!Zip || !Zip.isZip(bytes)) throw new Error("That file isn't a ZIP archive.");
    const ents = await Zip.read(bytes, { maxEntries: 200, maxTotal: 4e6, maxEntry: 2e6 }); // zip-bomb caps (wave 11): a plug-in is small
    const names = ents.map(e => e.name);
    let prefix = "";
    if (!names.includes("manifest.json")) { const m = names.find(n => /^[^/]+\/manifest\.json$/.test(n)); if (!m) throw new Error("The ZIP has no manifest.json."); prefix = m.slice(0, m.indexOf("/") + 1); }
    const dec = new TextDecoder("utf-8"); const files = {};
    let total = 0;
    for (const e of ents) { if (!e.name.startsWith(prefix)) continue; const n = e.name.slice(prefix.length); if (!n || !/\.(js|json|md|txt|css|html)$/i.test(n)) continue; total += e.data.length; if (total > 2e6) throw new Error("The package is too large."); files[n] = dec.decode(e.data); }
    let manifest = null; manifest = SJ.or(files["manifest.json"], null, { maxBytes: 262144, maxDepth: 16 }); if (manifest === null) throw new Error("manifest.json isn't valid JSON.");
    return { manifest, files };
  }
  /** Curated catalogue index → {name, plugins: [{id, name, version, description, author, url, sha256, homepage, code?, manifest?}], errors}.
   * sha256 pins what runs: the ZIP file for a ZIP url, manifest.json followed by its main file for a manifest.json url
   * (SUP-R2-03), the code for an inline entry. */
  function parseIndex(j) {
    const errors = [];
    if (typeof j === "string") { const r = SJ.parse(j, { maxBytes: 4194304, maxDepth: 16 }); if (!r.ok) return { name: "", plugins: [], errors: ["The catalogue isn't valid JSON."] }; j = r.value; }
    if (!j || typeof j !== "object" || j.format !== "trellis-plugin-index" || !Array.isArray(j.plugins)) return { name: "", plugins: [], errors: ['The catalogue must be {"format": "trellis-plugin-index", "plugins": [...]}.'] };
    const plugins = [];
    j.plugins.slice(0, 200).forEach((p, i) => {
      if (!p || typeof p.id !== "string" || !ID_RE.test(p.id) || typeof p.name !== "string" || typeof p.version !== "string" || !VER_RE.test(p.version)) { errors.push(`entry ${i + 1} needs id, name and version`); return; }
      const hasUrl = typeof p.url === "string" && /^https?:\/\//i.test(p.url); const inline = p.manifest && typeof p.code === "string";
      if (!hasUrl && !inline) { errors.push(`${p.id}: needs an http(s) url or inline manifest and code`); return; }
      if (p.sha256 != null && !/^[a-f0-9]{64}$/i.test(String(p.sha256))) { errors.push(`${p.id}: sha256 must be 64 hex digits`); return; }
      plugins.push({ id: p.id, name: trim(p.name, 60), version: p.version, description: trim(p.description || "", 500), author: trim(p.author || "", 120), url: hasUrl ? p.url : "", sha256: p.sha256 ? String(p.sha256).toLowerCase() : "", homepage: /^https:\/\//i.test(String(p.homepage || "")) ? p.homepage : "", manifest: inline ? p.manifest : null, code: inline ? p.code : null });
    });
    return { name: trim(j.name || "", 80), plugins, errors };
  }
  /** SHA-256 of bytes or text → hex (Web Crypto: browsers and Node ≥ 19). */
  async function sha256Hex(data) {
    const c = typeof crypto !== "undefined" && crypto.subtle ? crypto : (typeof globalThis !== "undefined" && globalThis.crypto) || null;
    if (!c || !c.subtle) return "";
    const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
    const h = await c.subtle.digest("SHA-256", buf);
    return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  /** The catalogue that ships with Trellis (inline plug-ins, so it works offline and on the claude.ai page). */
  const DEFAULT_INDEX = {
    format: "trellis-plugin-index", version: 1, name: "Trellis curated plug-ins",
    plugins: [
      { id: "trellis.inbox-zero", name: "Inbox zero badge", version: "1.0.0", author: "Trellis", description: "Adds a command that tells you how many tasks wait in the Inbox, and cheers when it is empty.",
        manifest: { manifestVersion: 1, id: "trellis.inbox-zero", name: "Inbox zero badge", version: "1.0.0", main: "plugin.js", permissions: ["tasks.read", "ui.commands"] },
        code: "trellis.command(\"inbox-count\", \"Count Inbox tasks\", async () => {\n  const list = await trellis.tasks.list(\"status = inbox\");\n  trellis.toast(list.length ? list.length + \" tasks in the Inbox\" : \"Inbox zero\");\n});" },
      { id: "trellis.overdue-digest", name: "Overdue digest", version: "1.0.0", author: "Trellis", description: "A command that lists your overdue tasks in one message.",
        manifest: { manifestVersion: 1, id: "trellis.overdue-digest", name: "Overdue digest", version: "1.0.0", main: "plugin.js", permissions: ["tasks.read", "ui.commands"] },
        code: "trellis.command(\"overdue\", \"Show overdue tasks\", async () => {\n  const list = await trellis.tasks.list(\"overdue\");\n  trellis.toast(list.length ? \"Overdue: \" + list.slice(0, 5).map(t => t.title).join(\", \") : \"Nothing is overdue\");\n});" },
    ],
  };
  const api = { checkManifest, unzipPlugin, parseIndex, sha256Hex, cmpVer, DEFAULT_INDEX, PLUGIN_MAX };
  if (globalThis.window) Object.assign(W10I, api); // the page: W10I is js/platform/web-push.js's
  else module.exports = api; // Node: tests, the server vendor
})();

(function () {
  if (!globalThis.W10IUI) return; // also skips Node (tests, the server vendor)
  const W = W10IUI;
  const { IT, META, PF, api, apps, artifact, cat, errMsg, msgHTML, refresh, say, server } = W._h;
  /* ---------------- Plug-in install: ZIP, URL, catalogue ---------------- */
  const pstate = () => OrgPlugins.state(), psave = s => OrgPlugins.save(s); // js/integrations/plugin-runner.js
  const appVersion = () => (typeof TRELLIS_VERSION !== "undefined" ? TRELLIS_VERSION : "0.0.0");
  const b64bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  /** Download for plug-ins: the apps' native HTTP, else the user's sync server (pages can't reach other hosts). → {bytes, contentType, url} */
  async function download(url) {
    if (W.test.download) return W.test.download(url);
    const P = PF();
    if (apps() && P && P.nativeFetch) {
      const r = await P.nativeFetch(url, { method: "GET", headers: { Accept: "application/zip, application/json, */*" } });
      if (!r.ok) throw { message: IT("dlHttp", "The address answered HTTP {s}.", { s: r.status }) };
      return { bytes: new Uint8Array(await r.arrayBuffer()), contentType: (r.headers && r.headers.get && r.headers.get("content-type")) || "", url };
    }
    if (!(await server())) throw { message: artifact() ? IT("dlArtifact", "The claude.ai page can't download plug-ins. Use a ZIP file, or the installed web app or Trellis apps with a Trellis Sync server.") : IT("dlNeedServer", "Downloading plug-ins needs the Trellis apps or a connected Trellis Sync server. You can install from a ZIP file instead.") };
    const r = await api("POST", "/v1/plugins/fetch", { url });
    return { bytes: b64bytes(r.base64), contentType: r.contentType || "", url: r.url || url };
  }
  const txt = b => new TextDecoder("utf-8").decode(b);
  const isZip = b => b && b.length > 3 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
  /** A package from bytes: a ZIP, or a manifest.json whose "main" is fetched next to it. */
  async function packageFrom(bytes, url) {
    if (isZip(bytes)) { if (typeof Zip === "undefined") throw { message: "ZIP support missing" }; return W10I.unzipPlugin(bytes, Zip); }
    const m = SafeJSON.or(txt(bytes), null, { maxBytes: 262144, maxDepth: 16 }); if (m === null) {   throw { message: IT("notPkg", "That isn't a plug-in package (a ZIP with manifest.json, or a manifest.json address).") }; }
    if (!url) throw { message: IT("notPkg", "That isn't a plug-in package (a ZIP with manifest.json, or a manifest.json address).") };
    const main = (m && typeof m.main === "string" ? m.main : "plugin.js").replace(/^\.\//, "");
    if (/(^|\/)\.\.(\/|$)|^\/|^[a-z]+:/i.test(main)) throw { message: "main must be a .js file inside the package." };
    const d = await download(new URL(main, url).href);
    // SUP-R2-03: the code that runs comes in a second download, so the fingerprint covers manifest.json and that file
    // (their bytes one after the other: the SHA-256 of "manifest.json then plugin.js"), never the manifest alone.
    const both = new Uint8Array(bytes.length + d.bytes.length); both.set(bytes, 0); both.set(d.bytes, bytes.length);
    return { manifest: m, files: { "manifest.json": txt(bytes), [main]: txt(d.bytes) }, hashBytes: both, covers: "manifest.json + " + main };
  }
  /** pkg (+ the downloaded bytes) → the review card. The fingerprint is always over what runs: the ZIP, manifest.json + the
   * main file (packageFrom's hashBytes) or the inline code. A pinned catalogue sha256 that doesn't match, or can't be
   * computed, stops the install (fail closed). */
  async function review(pkg, source, wantSha, rawBytes) {
    const r = W10I.checkManifest(pkg.manifest, pkg.files, { appVersion: appVersion() });
    if (!r.ok) throw { message: IT("badPkg", "This plug-in can't be installed: {e}", { e: r.errors.join(" ") }) };
    const zip = !!(rawBytes && isZip(rawBytes));
    const sha = await W10I.sha256Hex(zip ? rawBytes : pkg.hashBytes || r.plugin.code);
    if (wantSha && (!sha || sha !== wantSha)) throw /* rtc (SUP-01): fail closed when the hash can't be computed */ { message: IT("shaBad", "The download doesn't match the catalogue's SHA-256, so it wasn't installed. It may have been changed.") };
    const covers = zip ? "zip" : pkg.hashBytes ? pkg.covers || "manifest.json" : "code";
    W.plg.review = Object.assign({}, r.plugin, { warnings: r.warnings, sha, source, shaCovers: covers, shaPinned: !!wantSha });
    say("plg", "");
  }
  ACT["w10i-plg-file"] = async el => {
    const file = el.files && el.files[0]; if (!file) return;
    try { const bytes = new Uint8Array(await file.arrayBuffer()); await review(await packageFrom(bytes, null), { kind: "zip", name: file.name }, null, bytes); }
    catch (e) { W.plg.review = null; say("plg", errMsg(e), "err"); }
    el.value = "";
  };
  ACT["form:w10i-plg-url"] = async f => {
    const url = f.url.value.trim(); if (!/^https?:\/\//i.test(url)) { say("plg", IT("urlBad", "Enter an http(s) address of a plug-in ZIP or manifest.json."), "err"); return; }
    say("plg", IT("dlWorking", "Downloading…"));
    try { const d = await download(url); await review(await packageFrom(d.bytes, d.url), { kind: "url", url: d.url }, null, d.bytes); }
    catch (e) { W.plg.review = null; say("plg", errMsg(e), "err"); }
  };
  ACT["w10i-plg-cancel"] = () => { W.plg.review = null; refresh(); };
  ACT["w10i-plg-install"] = () => {
    const p = W.plg.review; if (!p) return;
    const s = pstate(); const id = "pkg-" + p.id; const rec = { id, name: p.name, code: p.code, on: true, v: p.version, pkg: { id: p.id, version: p.version, sha256: p.sha, author: p.author, homepage: p.homepage, permissions: p.permissions, source: p.source, installedAt: Date.now() } };
    const i = s.list.findIndex(x => x.id === id); if (i >= 0) s.list[i] = Object.assign({}, s.list[i], rec); else s.list.push(rec);
    if (!psave(s)) { say("plg", IT("saveFail", "Couldn't save the plug-in on this device."), "err"); return; }
    W.plg.review = null;
    if (window.OrgPlugins && OrgPlugins.sync) try { OrgPlugins.sync(); } catch (e) { /* */ }
    say("plg", s.enabled ? IT("installed", "{name} {v} is installed and running.", { name: p.name, v: p.version }) : IT("installedOff", "{name} {v} is installed. Turn on “Allow plugins on this device” under Plugins to run it.", { name: p.name, v: p.version }), "ok");
  };
  const indexUrl = () => META().get("w10iIndexUrl", "") || "";
  /** Load the plug-in catalogue: the built-in index, or the one at the chosen URL, parsed (W10I.parseIndex) into W.plg.index; skipped entries and errors are shown in Settings. */
  async function loadIndex() {
    const u = indexUrl();
    try {
      let j = W10I.DEFAULT_INDEX;
      if (u) { const d = await download(u); j = txt(d.bytes); }
      const r = W10I.parseIndex(j); W.plg.index = Object.assign({ from: u || "" }, r);
      say("cat", r.errors.length ? IT("idxWarn", "Some catalogue entries were skipped: {e}", { e: r.errors.slice(0, 3).join("; ") }) : "", r.errors.length ? "err" : "");
    } catch (e) { W.plg.index = null; say("cat", errMsg(e), "err"); }
  }
  // The built-in catalogue is parsed once here (no network); a catalogue at a URL loads only when the user asks (Load / Use).
  if (!indexUrl()) { const r0 = W10I.parseIndex(W10I.DEFAULT_INDEX); W.plg.index = Object.assign({ from: "" }, r0); }
  ACT["form:w10i-idx"] = async f => { META().set("w10iIndexUrl", f.url.value.trim()); W.plg.index = null; await loadIndex(); };
  ACT["w10i-idx-load"] = async () => { if (W.busy.idx) return; W.busy.idx = true; refresh(); try { await loadIndex(); } finally { W.busy.idx = false; refresh(); } };
  ACT["w10i-idx-reset"] = async () => { META().set("w10iIndexUrl", ""); await loadIndex(); };
  ACT["w10i-cat-pick"] = async el => {
    const e = W.plg.index && W.plg.index.plugins.find(x => x.id === el.dataset.v); if (!e) return;
    try {
      if (e.code != null) { const main = String((e.manifest && e.manifest.main) || "plugin.js").replace(/^\.\//, ""); await review({ manifest: e.manifest, files: { [main]: e.code } }, { kind: "catalog", index: W.plg.index.from || "built-in" }, e.sha256 || null, null); }
      else { say("plg", IT("dlWorking", "Downloading…")); const d = await download(e.url); await review(await packageFrom(d.bytes, d.url), { kind: "catalog", url: d.url, index: W.plg.index.from }, e.sha256 || null, d.bytes); }
    } catch (err) { W.plg.review = null; say("plg", errMsg(err), "err"); }
  };
  OrgPlugins.sections["w10i-plg"] = () => {
    const p = W.plg.review; const s = pstate(); const pk = s.list.filter(x => x.pkg);
    const idx = W.plg.index;
    const rev = p ? `<div class="card w10i-review" data-w10i-review="${esc(p.id)}"><div class="hstack"><b data-ix-skip>${esc(p.name)}</b> <span class="muted">${esc(p.version)}</span><span class="w10i-grow"></span><span class="muted mono w10i-small">${esc(p.id)}</span></div>
        ${p.description ? `<p class="w10i-small" data-ix-skip>${esc(p.description)}</p>` : ""}${p.author ? `<p class="muted w10i-small">${esc(IT("by", "By {a}", { a: p.author }))}</p>` : ""}
        <p class="muted w10i-small">${esc(IT("perms", "Asks for: {p}", { p: p.permissions.length ? p.permissions.join(", ") : IT("permsNone", "nothing special") }))}</p>
        <p class="muted w10i-small">SHA-256 <code class="mono w10i-wrap" data-w10i-sha>${esc(p.sha || "—")}</code> <span data-w10i-sha-covers="${esc(p.shaCovers || "")}">${esc(p.shaCovers === "zip" ? IT("shaOfZip", "(of the ZIP file)") : p.shaCovers === "code" ? IT("shaOfCode", "(of the code)") : IT("shaOfFiles", "(of {files})", { files: p.shaCovers || "manifest.json" }))}</span>${p.shaPinned ? ` <span class="chip on" data-w10i-sha-ok>${esc(IT("shaPinOk", "matches the catalogue"))}</span>` : ""}</p>
        ${p.warnings.length ? `<p class="px-msg err w10i-small">${esc(p.warnings.join("; "))}</p>` : ""}
        <details open><summary>${esc(IT("code", "Code ({n} characters)", { n: p.code.length }))}</summary><pre class="code w10i-code">${esc(p.code.slice(0, 20000))}</pre></details>
        <div class="row-btns"><button type="button" class="btn" data-act="w10i-plg-cancel">${esc(IT("cancel", "Cancel"))}</button><button type="button" class="btn primary" data-act="w10i-plg-install">${esc(IT("install", "I read the code: install"))}</button></div></div>` : "";
    return `<p class="muted w10i-small">${esc(IT("plgHelp", "Install a plug-in package: a ZIP with manifest.json (id, name, version, main) and its code. Trellis checks the manifest and shows the code and its SHA-256 before anything is installed. Installed plug-ins run in the same sandbox as pasted ones."))}</p>
      <div class="fl-inline"><label class="btn sm w10i-file">${esc(IT("fromZip", "Choose a ZIP file"))}<input type="file" accept=".zip,application/zip" data-act-change="w10i-plg-file" class="w10i-hidden"></label></div>
      <form class="fl-inline w10i-form" data-form="w10i-plg-url" autocomplete="off"><input class="ctl sm w10i-grow" name="url" type="url" placeholder="https://example.org/my-plugin.zip" aria-label="${esc(IT("urlLbl", "Plug-in address"))}" spellcheck="false"><button class="btn sm">${esc(IT("fromUrl", "Download and review"))}</button></form>
      ${artifact() ? `<p class="muted w10i-small">${esc(IT("urlArtifact", "Downloading from an address works in the Trellis apps and the installed web app with a Trellis Sync server; here, use a ZIP file."))}</p>` : ""}
      ${rev}${msgHTML("plg")}
      ${pk.length ? `<p class="muted w10i-small" data-ix-skip>${esc(IT("pkgInstalled", "Installed packages: {list}", { list: pk.map(x => `${x.name} ${x.v || ""}`).join(", ") }))}</p>` : ""}
      <h4 class="w10i-h">${esc(IT("catTitle", "Curated catalogue"))}${idx && idx.name ? ` <span class="muted w10i-small" data-ix-skip>${esc(idx.name)}</span>` : ""}</h4>
      ${idx ? `<div class="stack w10i-cat">${idx.plugins.map(e => { const inst = s.list.find(x => x.id === "pkg-" + e.id); const upd = inst && W10I.cmpVer(e.version, inst.v || "0.0.0") > 0; return `<div class="hstack w10i-row" data-w10i-cat="${esc(e.id)}"><span class="w10i-grow" data-ix-skip><b>${esc(e.name)}</b> <span class="muted">${esc(e.version)}</span><br><span class="muted w10i-small">${esc(e.description)}</span></span>${inst && !upd ? `<span class="chip on">${esc(IT("isInst", "installed"))}</span>` : `<button type="button" class="btn sm" data-act="w10i-cat-pick" data-v="${esc(e.id)}">${esc(upd ? IT("catUpdate", "Review update") : IT("catReview", "Review"))}</button>`}</div>`; }).join("") || `<p class="muted w10i-small">${esc(IT("catEmpty", "This catalogue lists no plug-ins."))}</p>`}</div>` : `<div class="fl-inline"><button type="button" class="btn sm" data-act="w10i-idx-load" ${W.busy.idx ? "disabled" : ""}>${esc(W.busy.idx ? IT("catLoading", "Loading the catalogue…") : IT("idxUse", "Use this catalogue"))}</button></div>`}
      <form class="fl-inline w10i-form" data-form="w10i-idx" autocomplete="off"><input class="ctl sm w10i-grow" name="url" type="url" value="${esc(indexUrl())}" placeholder="${esc(IT("idxPh", "Catalogue address (JSON index); empty: the built-in one"))}" aria-label="${esc(IT("idxLbl", "Catalogue address"))}" spellcheck="false"><button class="btn sm">${esc(IT("idxUse", "Use this catalogue"))}</button>${indexUrl() ? `<button type="button" class="btn sm" data-act="w10i-idx-reset">${esc(IT("idxReset", "Built-in catalogue"))}</button>` : ""}</form>${msgHTML("cat")}`;
  };
  cat("w10i-plg", "integrations");

  addStyle(`.w10i-cat{gap:6px}.w10i-code{max-height:240px;overflow:auto;font-size:11px;white-space:pre-wrap}.w10i-review{display:flex;flex-direction:column;gap:6px;border-color:var(--accent)}
    .w10i-hidden{position:absolute;width:1px;height:1px;opacity:0;overflow:hidden}.w10i-file{position:relative;cursor:pointer}`); // the shared w10i styles: js/platform/web-push-settings.js
})();
if (globalThis.window && window.OrgPlugins) OrgPlugins.ready(); // the group's last file: plug-ins start now, with the whole API
