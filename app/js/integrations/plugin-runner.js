/* Plug-in runner, loaded lazily (lazy, loaded by js/integrations/plugins.js Lazy.group("plugins")), not at start-up: user code in
 * a sandboxed iframe with a narrow task API (window.OrgPlugins; prefix ox). The other files of the group extend OrgPlugins.API,
 * PLUGIN_BOOT and OrgPlugins.sections; the last one calls OrgPlugins.ready(), which emits Hooks "plugins:loaded" (OrgPlugins;
 * js/taskwarrior/hooks.js adds its hook calls) and then starts the enabled plug-ins, so they start with the whole API.
 * ACT: ox-plg-enable, form:ox-plg-add, ox-plg-example, ox-plg-toggle, ox-plg-del, ox-plg-run, ox-plg-panel.
 * Registers: OrgPlugins.sections ox-plugins, Layer point plugin:command. Stored: localStorage trellis-plugins-v1.
 * Tests: test/plugins-switch.smoke.js, test/org-extra.smoke.js, test/r11.smoke.js, test/html-tag.smoke.js (HT-57). */
"use strict";
(() => {
  if (!globalThis.OrgWs) return; // Node
  const { IT, blurBody, curRoute, own, ui } = OrgWs._h;
  const { html, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  /* 11. Plugins (Super Productivity SP-D15): user code in a sandboxed iframe with a narrow task API
     Off by default. Each plugin runs in <iframe sandbox="allow-scripts"> (no same-origin: no access to this page, its
     storage or the sign-in) and talks to Trellis only through postMessage calls that are checked here. Plugins and the
     switch are stored on this device only and never sync, so a plugin can't start running on another device by itself. */
  const PKEY = "trellis-plugins-v1";
  /** The device's plug-in state {enabled, list} from localStorage (the one reader: plugin-commands.js and plugin-packages.js use OrgPlugins.state). */
  const pstate = () => { try { return SafeJSON.or(localStorage.getItem(PKEY), null) || { enabled: false, list: [] }; } catch (e) { return { enabled: false, list: [] }; } };
  /** Save the device's plug-in state. → false when the browser refused (plugin-commands.js and plugin-packages.js say why) */
  const save = s => { try { localStorage.setItem(PKEY, JSON.stringify(s)); return true; } catch (e) { return false; } };
  const psave = s => { if (!save(s)) toast(IT("plgSaveFail", "Couldn't save plugins on this device.")); };
  const running = {}; // id → {frame, commands: [{id,label}], calls, windowStart, adds}
  const BOOT = `(function(){var n=0,p={},h={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply){var q=p[d.oxReply];if(!q)return;delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}else if(d.oxEvent){(h[d.oxEvent]||[]).forEach(function(f){try{f(d.data)}catch(x){console.error(x)}});}});function c(m,a){return new Promise(function(r,j){var id=++n;p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
window.trellis={tasks:{list:function(q){return c("tasks.list",[q||""])},add:function(f){return c("tasks.add",[f])},update:function(id,f){return c("tasks.update",[id,f])},complete:function(id){return c("tasks.complete",[id])}},projects:{list:function(){return c("projects.list",[])}},toast:function(m){return c("toast",[String(m)])},command:function(id,label,fn){h["command:"+id]=[fn];return c("command",[String(id),String(label)])},on:function(ev,fn){(h[ev]=h[ev]||[]).push(fn)}};})();`;
  const EXAMPLE = `// Example: a command that counts open tasks, and a log of completions.
trellis.command("count", "Count open tasks", async () => {
  const tasks = await trellis.tasks.list("done = false");
  trellis.toast(tasks.length + " open tasks");
});
trellis.on("taskCompleted", t => { document.body.textContent = "Last completed: " + t.title; });`;
  // A srcdoc frame inherits the page's CSP: when the sync server serves the app with a script nonce (server/src/webapp.js),
  // the plug-in's scripts carry the same nonce, or the browser would block them (wave 11, docs/SECURITY-MODEL.md).
  const cspNonce = () => { try { const el = document.querySelector("script[nonce]"); const n = el && (el.nonce || el.getAttribute("nonce")); return n && /^[A-Za-z0-9+/=]+$/.test(n) ? ` nonce="${n}"` : ""; } catch (e) { return ""; } };
  // Package plug-ins (installed from a manifest, js/integrations/plugin-packages.js) get only what their manifest asks for (wave 11): without
  // the "network" permission their frame carries a CSP that blocks every request (fetch, images, sockets), and API calls
  // outside their permissions are refused (PLG_PERM below). Pasted plug-ins keep the full API, as their warning says.
  const NO_NET_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'">`;
  // The page's CSP has no 'unsafe-inline' (app/index.html): the bridge and the plug-in's code sit in inert <script data-plg>
  // blocks and this one fixed loader (its sha256 is in that policy; test/csp-hashes.test.js) runs each, in order, as a blob:
  // script with the loader's nonce. It does nothing outside a sandbox: the policy lets this text run anywhere on the page, so
  // planted markup could otherwise use it to run its own <script data-plg> (test/no-code.smoke.js). Inside, the frame
  // may build its own page as it likes (the page's rule for text, js/security/no-code.js, is inherited and answered here).
  const FRAME_LOADER = "(function(){if(self.origin!=='null')return;var i=function(x){return x};if(self.trustedTypes)trustedTypes.createPolicy('default',{createHTML:i,createScript:i,createScriptURL:i});var n=document.currentScript.nonce;[].forEach.call(document.querySelectorAll('script[data-plg]'),function(t){var s=document.createElement('script');s.src=URL.createObjectURL(new Blob([t.textContent],{type:'text/javascript'}));s.async=false;if(n)s.nonce=n;document.body.appendChild(s)})})()";
  // Without "network" the plug-in's code runs in a dedicated worker the frame starts, not in the frame itself: a worker has no
  // WebRTC (RTCPeerConnection would reach a STUN / TURN server the CSP doesn't govern), no DOM to make a fresh frame or
  // document from, and can't navigate the frame to one. The frame keeps only this relay (calls up, answers and events down);
  // the worker's prelude gives the bridge its window / parent / message-source shape.
  const WORKER_HOST = "(function(){var t=document.querySelector('script[data-plw]');var w=new Worker(URL.createObjectURL(new Blob([t.textContent],{type:'text/javascript'})));t.remove();addEventListener('message',function(e){if(e.source===parent)w.postMessage(e.data)});w.onmessage=function(e){parent.postMessage(e.data,'*')}})();";
  const WORKER_PRE = "var window=self,parent={postMessage:function(m){self.postMessage(m)}};(function(a){self.addEventListener=function(t,f,o){return a.call(self,t,t==='message'&&f instanceof Function?function(e){f({data:e.data,source:parent})}:f,o)}})(self.addEventListener);\n";
  /** The sandboxed iframe document for a plug-in: CSP with a nonce (network only when allowed), the bridge script and its
   *  code (without the network permission: both in a worker, WORKER_HOST). */
  function srcdoc(code, perms) {
    const safe = String(code).replace(/<\/script/gi, "<\\/script"); const N = cspNonce(); const net = !Array.isArray(perms) || perms.includes("network");
    const boot = `${BOOT}${PLUGIN_BOOT.join("\n").replace(/<\/script/gi, "<\\/script")}`;
    const run = net ? `<script type="text/plain" data-plg>${boot}<\/script><script type="text/plain" data-plg>${safe}<\/script>` : `<script type="text/plain" data-plw>${WORKER_PRE}${boot}\n;${safe}<\/script><script type="text/plain" data-plg>${WORKER_HOST}<\/script>`;
    return `<!doctype html><html><head><meta charset="utf-8">${net ? "" : NO_NET_CSP}<style>body{font:13px system-ui,sans-serif;margin:8px;color:#333;background:#fff}</style></head><body>${run}<script${N}>${FRAME_LOADER}<\/script></body></html>`;
  }
  let hostEl = null;
  /** The hidden container for plug-in panels, made on first use and kept by reference (an element elsewhere with the same id
   *  is never used); the DOM safety net (js/security/sanitizer.js W11X.pluginHost) exempts this element only. */
  function host() {
    if (!hostEl || !hostEl.isConnected) {
      const h = hostEl = document.createElement("div"); h.id = "oxPluginHost"; h.hidden = true; h.setAttribute("aria-label", IT("plgPanels", "Plugin panels"));
      if (window.W11X && W11X.pluginHost) W11X.pluginHost(h);
      document.body.appendChild(h);
    }
    return hostEl;
  }
  /** Start a plug-in in its own sandboxed iframe (allow-scripts only), stopping any earlier copy. */
  function startPlugin(pl) {
    stopPlugin(pl.id);
    const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.setAttribute("title", IT("plgFrame", "Plugin {name}", { name: pl.name })); f.dataset.plugin = pl.id; f.referrerPolicy = "no-referrer";
    const perms = pl.pkg && Array.isArray(pl.pkg.permissions) ? pl.pkg.permissions.map(String) : null;
    NoCode.frame(f, srcdoc(pl.code, perms)); host().appendChild(f);
    running[pl.id] = { frame: f, commands: [], calls: 0, windowStart: Date.now(), adds: 0, name: pl.name, perms };
  }
  function stopPlugin(id) { const r = running[id]; if (r) { r.frame.remove(); delete running[id]; } }
  /** Plug-ins may run: allowed on this device and Features → Plug-ins on (turning the feature off stops them at once, not at
      the next start: security review e-sec, test/lazy-features-security.smoke.js ESEC-P1). */
  const mayRun = () => !!pstate().enabled && Lazy.on("plugins");
  /** Start the enabled plug-ins (this device's and the shared ones it allowed) and stop the rest; nothing while plug-ins are off or in the sandbox. */
  function syncPlugins() {
    const s = pstate(); const list = s.list.concat(typeof window.OXPLG_EXTRA === "function" ? window.OXPLG_EXTRA() : []); // + plug-ins shared through sync that this device allowed (js/integrations/plugins-api.js)
    const want = new Set(mayRun() ? list.filter(p => p.on).map(p => p.id) : []);
    Object.keys(running).forEach(id => { if (!want.has(id)) stopPlugin(id); });
    list.forEach(p => { if (want.has(p.id) && !running[p.id]) startPlugin(p); });
  }
  /** The manifest permission(s) an API call needs (package plug-ins only): null = always allowed (toast), a name or a list
   * of names (all needed), false = refused: a call this table doesn't know is never granted (red team R11-01). Hooks see
   * task contents, so registering one needs tasks.read; the before* hooks (which may change a write) and their answers
   * need tasks.write as well. */
  const PLG_PERM = (call, args) => {
    const c = String(call);
    if (c === "toast") return null;
    if (c === "hooks.register") return /^before/.test(String(args && args[0])) ? ["tasks.read", "tasks.write"] : "tasks.read";
    if (c === "hooks.answer") return ["tasks.read", "tasks.write"];
    if (c === "folders.list") return "projects.read";
    if (/^folders\./.test(c)) return "projects.write";
    if (c === "tasks.list" || c === "tags.list" || c === "perspectives.list" || c === "perspectives.tasks") return "tasks.read";
    if (/^(tasks|tags|perspectives)\./.test(c)) return c === "perspectives.open" ? "ui.commands" : "tasks.write";
    if (c === "projects.list") return "projects.read";
    if (/^projects\./.test(c)) return "projects.write";
    if (c === "command") return "ui.commands";
    if (/^ui\./.test(c)) return "ui.panel";
    return false;
  };
  const API = {
    "tasks.list": ([q]) => { let list = all(); if (q) { const f = compileFilter(String(q)); list = list.filter(f.test); } return list.slice(0, 500).map(t => OrgX.pluginTask(t, S.projects)); },
    "tasks.add": ([f], r) => { if (++r.adds > 100) throw new Error("too many new tasks from one plugin"); const { fields, errors } = OrgX.pluginFields(f); if (errors.length) throw new Error(errors.join("; ")); if (!fields.title) throw new Error("title is required"); if (fields.projectId && !own(S.projects, fields.projectId)) delete fields.projectId; const t = createTask(Object.assign({ status: "inbox" }, fields), { by: "plugin " + r.name }); return OrgX.pluginTask(t, S.projects); },
    "tasks.update": ([id, f], r) => { const t = own(S.tasks, id) && S.tasks[id]; if (!t || t.deletedAt) throw new Error("task not found"); const { fields, errors } = OrgX.pluginFields(f); if (errors.length) throw new Error(errors.join("; ")); if (fields.projectId && !own(S.projects, fields.projectId)) delete fields.projectId; updateTask(id, fields, { by: "plugin " + r.name }); return OrgX.pluginTask(S.tasks[id], S.projects); },
    "tasks.complete": ([id]) => { const t = own(S.tasks, id) && S.tasks[id]; if (!t || t.deletedAt) throw new Error("task not found"); completeTask(id); return OrgX.pluginTask(S.tasks[id], S.projects); },
    "projects.list": () => activeProjects().map(p => ({ id: p.id, name: p.name, status: p.status })),
    toast: ([m], r) => { toast(IT("plgToast", "{name}: {msg}", { name: r.name, msg: String(m).slice(0, 200) })); return true; },
    command: ([id, label], r) => { id = String(id).slice(0, 40); r.commands = r.commands.filter(c => c.id !== id).concat([{ id, label: String(label).slice(0, 60) }]).slice(0, 10); if (/^settings/.test(curRoute())) renderBody(); return true; },
  };
  entryLayers(API, "plugin:")("command");
  // a plug-in frame's call (inbound boundary, lib/inbound.js): only from one of our running frames, and only
  // {oxCall: a call name, id, args: up to 3 JSON-like values}; anything else is dropped before the API sees it
  const REFUSED = { proto: "that name isn't allowed: __proto__, constructor and prototype keys are refused", depth: "the call is nested too deeply", nodes: "the call is too large", size: "the call is too large", other: "the call was refused: it isn't plain JSON-like data" };
  const CALL = { type: "object", extra: "drop", keys: { oxCall: { type: "text", max: 64, pattern: /^[A-Za-z][\w.:-]*$/ }, id: { type: "oneOf", of: [{ type: "integer", min: 0 }, { type: "text", max: 64 }] },
    args: { type: "array", max: 8, optional: true, items: { type: "any" } } } };
  /* Record ids name an own property of S.tasks / S.projects …: a value that names a member every object inherits ("__proto__",
     "constructor", "toString" …) or "prototype" is never an id. Refused wherever a call carries an id: a plain text argument, a
     list of them, or a field named id / ids / …Id / …Ids at any depth (the keys themselves are checked by CALL above). */
  const notId = v => typeof v === "string" && (v === "prototype" || v in Object.prototype);
  /** Whether a call's value v (under key k) holds such an id anywhere, 16 levels deep at most (deeper counts as bad). */
  const badId = (v, k, d = 0) => d > 16 ? true : Array.isArray(v) ? v.some(x => badId(x, k, d + 1)) : v && typeof v === "object" ? Object.keys(v).some(x => badId(v[x], x, d + 1)) : (k === null || /^ids?$|Ids?$/.test(k)) && notId(v);
  window.addEventListener("message", e => {
    if (!e.data || typeof e.data !== "object" || !e.data.oxCall) return; // not a plug-in call: another listener's message
    const id = Object.keys(running).find(k => running[k].frame.contentWindow === e.source); if (!id) return;
    const chk = TrellisInbound.check(e.data, CALL, { maxDepth: 16, maxNodes: 20000, maxChars: 1048576 });
    if (!chk.ok) { // refused before the API sees it; still answer a well-formed call id, so the plug-in's await ends with the reason
      TrellisInbound.accept("plugin.call", e.data, CALL, { maxDepth: 16, maxNodes: 20000, maxChars: 1048576 }); // counts the rejection
      const rid = e.data.id; if ((Number.isSafeInteger(rid) && rid >= 0) || (typeof rid === "string" && /^[\w.:-]{1,64}$/.test(rid))) { try { e.source.postMessage({ oxReply: rid, error: REFUSED[chk.code] || REFUSED.other }, "*"); } catch (x) { /* the plug-in was stopped */ } }
      return;
    }
    const d = chk.value;
    const r = running[id]; const reply = o => { try { e.source.postMessage(Object.assign({ oxReply: d.id }, o), "*"); } catch (x) { /* the plug-in was stopped */ } };
    if (!mayRun()) return reply({ error: "plugins are turned off" });
    const now = Date.now(); if (now - r.windowStart > 1000) { r.windowStart = now; r.calls = 0; } if (++r.calls > 60) return reply({ error: "too many calls" });
    const fn = own(API, d.oxCall) ? API[d.oxCall] : null; if (!fn) return reply({ error: "unknown call " + String(d.oxCall).slice(0, 40) });
    if (d.oxCall !== "toast" && badId(Array.isArray(d.args) ? d.args : [], null)) return reply({ error: REFUSED.proto });
    if (r.perms) { const need = PLG_PERM(d.oxCall, d.args); if (need === false) return reply({ error: "package plug-ins can't use " + String(d.oxCall).slice(0, 40) }); const miss = [].concat(need || []).find(p => !r.perms.includes(p)); if (miss) return reply({ error: `this plug-in's manifest doesn't ask for the ${miss} permission` }); }
    const fail = err => reply({ error: String(err && err.message || err).slice(0, 300) });
    try { const args = Array.isArray(d.args) ? d.args.slice(0, 3) : []; Promise.resolve(fn(args, r)).then(v => reply({ result: JSON.parse(JSON.stringify(v ?? null)) }), fail); } catch (err) { fail(err); } // calls may answer later (dialogs)
  });
  /** Tell every running plug-in that a task was completed (COMPLETE_HOOKS, from js/integrations/plugins.js). */
  const completed = t => { Object.values(running).forEach(r => { try { r.frame.contentWindow.postMessage({ oxEvent: "taskCompleted", data: OrgX.pluginTask(t, S.projects) }, "*"); } catch (e) { /* the plug-in was stopped */ } }); };
  ACT["ox-plg-enable"] = el => { const s = pstate(); s.enabled = !!el.checked; psave(s); syncPlugins(); renderBody(); };
  ACT["form:ox-plg-add"] = f => { const name = f.name.value.trim().slice(0, 60) || IT("plgUntitled", "Untitled plugin"); const code = f.code.value; if (!code.trim()) return; const s = pstate(); s.list.push({ id: "pl" + newId(), name, code: code.slice(0, 200000), on: true }); psave(s); syncPlugins(); blurBody(); toast(IT("plgAdded", "Added {name}", { name })); };
  ACT["ox-plg-example"] = () => { const ta = $('form[data-form="ox-plg-add"] textarea[name="code"]'); const nm = $('form[data-form="ox-plg-add"] input[name="name"]'); if (ta) ta.value = EXAMPLE; if (nm && !nm.value) nm.value = IT("plgExampleName", "Open task counter"); };
  ACT["ox-plg-toggle"] = (el, e, c) => { const s = pstate(); const p = s.list.find(x => x.id === c.v); if (!p) return; p.on = !!el.checked; psave(s); syncPlugins(); renderBody(); };
  ACT["ox-plg-del"] = (el, e, c) => { const u = ui(); if (u.confirm !== "plg:" + c.v) { u.confirm = "plg:" + c.v; renderBody(); return; } u.confirm = null; const s = pstate(); s.list = s.list.filter(x => x.id !== c.v); psave(s); syncPlugins(); renderBody(); };
  ACT["ox-plg-run"] = el => { const r = running[el.dataset.id]; if (!r) return; try { r.frame.contentWindow.postMessage({ oxEvent: "command:" + el.dataset.v, data: null }, "*"); } catch (e) { /* the plug-in was stopped */ } };
  ACT["ox-plg-panel"] = el => { const r = running[el.dataset.id]; if (!r) return; const h = host(); const showing = !h.hidden && h.dataset.show === el.dataset.id; [...h.children].forEach(f => { f.hidden = f.dataset.plugin !== el.dataset.id; }); h.dataset.show = el.dataset.id; h.hidden = showing; renderBody(); };
  const sections = {}; // Settings section id → html(), drawn by the stubs in js/integrations/plugins.js
  sections["ox-plugins"] = () => {
    const s = pstate(); const u = ui(); const h0 = hostEl;
    return String(html`<div class="callout ox-warn">${icH("lock")}<span>${IT("plgWarn", "Plugins run code that you paste in. Only add code you trust and have read. Each plugin runs in a sandboxed frame without access to this page, your sign-in or your other data; it can list, add, change and complete tasks only through the plugin API, and it may reach the internet. Plugins stay on this device and don't sync.")}</span></div>
      <label class="switch"><input type="checkbox" data-act-change="ox-plg-enable" ${s.enabled ? "checked" : ""}><span>${IT("plgEnable", "Allow plugins on this device")}</span></label>
      ${s.list.length ? html`<div class="ox-plg-list">${s.list.map(p => { const r = running[p.id]; return html`<div class="ox-plg"><label class="switch"><input type="checkbox" data-act-change="ox-plg-toggle" data-v="${p.id}" ${p.on ? "checked" : ""} ${s.enabled ? "" : "disabled"}><span><b>${p.name}</b> <span class="muted ox-small">${r ? IT("plgRunning", "running") : IT("plgStopped", "stopped")}</span></span></label><span class="sp"></span>${r ? html`${r.commands.map(c => html`<button type="button" class="btn sm" data-act="ox-plg-run" data-id="${p.id}" data-v="${c.id}">${c.label}</button>`)}<button type="button" class="btn sm" data-act="ox-plg-panel" data-id="${p.id}">${h0 && !h0.hidden && h0.dataset.show === p.id ? IT("plgHide", "Hide panel") : IT("plgShow", "Show panel")}</button>` : ""}<button type="button" class="btn sm ${u.confirm === "plg:" + p.id ? "danger" : ""}" data-act="ox-plg-del" data-v="${p.id}">${u.confirm === "plg:" + p.id ? IT("plgDelConfirm", "Confirm remove") : IT("plgDel", "Remove")}</button></div>`; })}</div>` : ""}
      <form class="stack ox-plg-form" data-form="ox-plg-add" autocomplete="off"><label class="lbl">${IT("plgName", "Plugin name")}<input class="ctl" name="name" maxlength="60"></label><label class="lbl">${IT("plgCode", "Code (JavaScript)")}<textarea class="ctl mono" name="code" rows="6" spellcheck="false" placeholder="trellis.command(&quot;hello&quot;, &quot;Say hello&quot;, () => trellis.toast(&quot;Hello&quot;));"></textarea></label>
      <div class="row-btns"><button class="btn primary">${icH("plus")}${IT("plgAdd", "Add plugin")}</button><button type="button" class="btn" data-act="ox-plg-example">${IT("plgExample", "Insert example")}</button></div></form>
      <details class="ox-small"><summary>${IT("plgApi", "Plugin API")}</summary><pre class="code">trellis.tasks.list(query) → tasks (query uses the filter syntax, e.g. "done = false")
trellis.tasks.add({title, notes, due, planned, start, status, tags, contexts, priority, estimate, projectId})
trellis.tasks.update(id, fields) · trellis.tasks.complete(id)
trellis.projects.list() · trellis.toast(text)
trellis.command(id, label, fn) adds a button here · trellis.on("taskCompleted", fn)</pre></details>`);
  };
  let isReady = false;
  /** The whole group is loaded (js/integrations/plugin-packages.js calls this last): Hooks "plugins:loaded", then start the enabled plug-ins. */
  const ready = () => { if (isReady) return; isReady = true; Hooks.emit("plugins:loaded", window.OrgPlugins); syncPlugins(); };
  /** The sync other files call (shared plug-ins changed, a package installed): nothing until ready(), so no plug-in starts with only part of its API. */
  const syncWhenReady = () => { if (isReady) syncPlugins(); };
  Hooks.on("settings:saved", syncWhenReady); // Features → Plug-ins turned off (or on again): stop or start the plug-ins now
  window.OrgPlugins = { running, sync: syncWhenReady, API, PLG_PERM, state: pstate, save, sections, completed, ready, badId }; // API: js/integrations/plugins-api.js adds projects, tags, perspectives and dialogs

  scheduleRender();

  addStyle(`
  .ox-warn{display:flex;gap:8px;align-items:flex-start}.ox-plg-list{display:flex;flex-direction:column;gap:6px}.ox-plg{display:flex;align-items:center;gap:6px;flex-wrap:wrap;border:1px solid var(--line);border-radius:8px;padding:6px 8px}
  #oxPluginHost{position:fixed;right:12px;bottom:12px;width:min(360px,calc(100vw - 24px));height:260px;z-index:60;background:var(--surface);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow);overflow:hidden}
  #oxPluginHost[hidden]{display:block;visibility:hidden;pointer-events:none;width:1px;height:1px;opacity:0}
  #oxPluginHost iframe{width:100%;height:100%;border:0;background:#fff}#oxPluginHost iframe[hidden]{display:none}
  `);
})();
