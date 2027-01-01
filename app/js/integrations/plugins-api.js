/* Plug-ins: the wider API (projects, tags, perspectives, dialogs) and plug-ins shared through sync, allowed per device by SHA-256
 * (prefix w5b). Loads lazily (lazy, loaded by js/integrations/plugins.js Lazy.group("plugins")), not at start-up. ACT: w5b-plg-dlg, form:w5b-plg-form, w5b-plg-share, w5b-plg-unshare,
 * w5b-plg-allow, w5b-plg-block. Registers: OrgPlugins.sections w5b-plg, W5BUI._h.plgWatch, PLUGIN_BOOT, Layer points: plugin:projects.update.
 * Markup is built with the html tag (js/core/html-tag.js). Tests: test/wave5-big.smoke.js, test/html-tag.smoke.js (HT-36). */
"use strict";
(function () {
  const W = globalThis.W5BUI; if (!W) return; // Node
  const { IT, J, META, refresh, ui } = W._h;
  const { html, raw, rawOf } = HtmlTag; // js/core/html-tag.js, which js/core/ui-lazy.js loads before any Lazy group's files
  const icH = rawOf(ic);
  /* 5. Plug-ins (OmniFocus 60): wider API and shared plug-ins (js/integrations/plugins.js runs and checks them)
     Shared plug-ins live in settings.syncedPlugins [{id, name, code, hash, by, updatedAt}]; a device runs one only after
     someone allows it there; changed code needs a new approval.
     Red-team fix (WEB-01 / SUP-01, js/security/secrets-and-allowlists.js, test/redteam-client.smoke.js RTC-01): the approval is the SHA-256 of
     the exact code this device showed when the user allowed it (localStorage w5b-plg-ok-v2 {id: {sha, code, at}}), checked
     against the SHA-256 of the code about to run, computed here. The synced `hash` is never trusted (the sync server
     controls it). Approvals from before (w5b-plg-ok-v1, a 32-bit FNV hash that can be forged by collision) no longer
     count: those plug-ins stop until they are reviewed and allowed again, and Settings says why. */
  const PLG_OK = "w5b-plg-ok-v1", PLG_OK2 = "w5b-plg-ok-v2";
  const okMap = () => { try { return SafeJSON.or(localStorage.getItem(PLG_OK), {}) || {}; } catch (e) { return {}; } }; // legacy (FNV): read only, to explain
  /** Write the old (FNV) approvals back without the ones that were replaced; an empty map removes the key. */
  const okSave = m => { try { if (Object.keys(m).length) localStorage.setItem(PLG_OK, JSON.stringify(m)); else localStorage.removeItem(PLG_OK); } catch (e) { /* storage blocked: nothing was kept */ } };
  const ok2Map = () => { try { const m = SafeJSON.or(localStorage.getItem(PLG_OK2), {}) || {}; return m && typeof m === "object" ? m : {}; } catch (e) { return {}; } };
  const ok2Save = m => { try { localStorage.setItem(PLG_OK2, JSON.stringify(m)); } catch (e) { /* storage full or blocked: the plug-in is asked about again */ } };
  const shaMem = new Map(); // code → SHA-256 hex (computed on this device)
  const PLG_MAX_REVIEW = 200000;
  /** SHA-256 of plug-in code, from the cache; null while it is being computed (then the plug-ins are re-checked). */
  const shaOf = code => {
    code = String(code == null ? "" : code);
    if (shaMem.has(code)) return shaMem.get(code) || null;
    shaMem.set(code, ""); if (shaMem.size > 64) shaMem.delete(shaMem.keys().next().value);
    const H = window.TrellisSafe && TrellisSafe.sha256Hex;
    if (H) H(code).then(h => { if (!h) return; shaMem.set(code, h); plgSig = null; plgWatch(); refresh(); }, () => {});
    return null;
  };
  /** The SHA-256 of a plug-in's code (TrellisSafe.sha256Hex), remembered. → Promise<string> ("" without Web Crypto) */
  const shaNow = async code => { const H = window.TrellisSafe && TrellisSafe.sha256Hex; const h = H ? await H(String(code)) : ""; if (h) shaMem.set(String(code), h); return h; };
  const approvedHere = (p, ok2) => { const a = (ok2 || ok2Map())[p.id]; const h = shaOf(p.code); return !!(a && a.sha && h && a.sha === h); };
  const localPlugins = () => { try { return (SafeJSON.or(localStorage.getItem("trellis-plugins-v1"), null) || { list: [] }).list || []; } catch (e) { return []; } };
  const shared = () => (Array.isArray(S.settings.syncedPlugins) ? S.settings.syncedPlugins : []).filter(p => p && p.id && !p.deleted && typeof p.code === "string");
  window.OXPLG_EXTRA = () => { if (W.sandbox) return []; const mine = new Set(localPlugins().map(p => p.id)); const ok2 = ok2Map(); return shared().filter(p => !mine.has(p.id) && approvedHere(p, ok2)).map(p => ({ id: p.id, name: p.name, code: p.code, on: true, shared: true })); };
  /** Line diff (LCS; large inputs fall back to "all removed / all added") → [[" "|"-"|"+", line]]. */
  function lineDiff(a, b) {
    const A = String(a || "").split("\n"), B = String(b || "").split("\n");
    if (A.length * B.length > 4e6) return A.map(x => ["-", x]).concat(B.map(x => ["+", x]));
    const n = A.length, m = B.length; const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { out.push([" ", A[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push(["-", A[i++]]); else out.push(["+", B[j++]]); }
    while (i < n) out.push(["-", A[i++]]); while (j < m) out.push(["+", B[j++]]);
    return out;
  }
  W.lineDiff = lineDiff; W.shaOf = shaOf;
  const RT = (k, fb, v) => (window.TrellisSafe && TrellisSafe.t ? TrellisSafe.t(k, fb, v) : String(fb).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)));
  /* a once-per-session note when approvals from before the SHA-256 check exist for plug-ins that are still shared */
  setTimeout(() => { try { const legacy = okMap(); const ok2 = ok2Map(); const stale = shared().filter(p => legacy[p.id] && !ok2[p.id]); if (stale.length && !W.plgLegacyToast && typeof toast === "function") { W.plgLegacyToast = true; toast(RT("plgReapprove", "Shared plug-ins now need one new approval on this device (a stronger code check). Settings → Integrations → Plug-in sharing: {names}", { names: stale.map(p => p.name).join(", ").slice(0, 120) })); } } catch (e) { /* only a note: Settings says it too */ } }, 2500);
  const BOOTX = `(function(){var n=0,p={};addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};if(d.oxReply&&p[d.oxReply]){var q=p[d.oxReply];delete p[d.oxReply];d.error?q.j(new Error(d.error)):q.r(d.result);}});function c(m,a){return new Promise(function(r,j){var id="x"+(++n);p[id]={r:r,j:j};parent.postMessage({oxCall:m,id:id,args:a},"*");});}
var t=window.trellis;t.projects.add=function(f){return c("projects.add",[f])};t.projects.update=function(id,f){return c("projects.update",[id,f])};t.projects.complete=function(id){return c("projects.complete",[id])};
t.tags={list:function(){return c("tags.list",[])},rename:function(a,b){return c("tags.rename",[a,b])}};
t.perspectives={list:function(){return c("perspectives.list",[])},add:function(f){return c("perspectives.add",[f])},open:function(id){return c("perspectives.open",[id])},tasks:function(id){return c("perspectives.tasks",[id])}};
t.ui={alert:function(a,b){return c("ui.alert",[a,b])},confirm:function(a,b){return c("ui.confirm",[a,b])},prompt:function(a,b,d){return c("ui.prompt",[a,b,d])},form:function(s){return c("ui.form",[s])}};})();`;
  PLUGIN_BOOT.push(BOOTX);
  const PSTAT = ["active", "waiting", "someday", "archived"];
  const colorOk = c => typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c);
  const dlg = { cur: null, queue: [] };
  function showDialog(r, kind, spec) {
    return new Promise(res => { dlg.queue.push({ r, kind, spec, res }); if (!dlg.cur) nextDialog(); });
  }
  /** Show the next queued plug-in dialog (alert, confirm, prompt or form), one at a time, marked with the plug-in's name. */
  function nextDialog() {
    if (dlg.cur) return; const d = dlg.queue.shift(); if (!d) return; dlg.cur = d;
    const s = d.spec; const head = html`<p class="muted w5b-small w5b-plg-from">${icH("lock")}${IT("plgFrom", "From the plug-in “{name}”", { name: d.r.name })}</p>`;
    let body = html``;
    if (d.kind === "form") body = html`<form class="stack" data-form="w5b-plg-form">${s.fields.map(f => { const id = "w5bf-" + f.key; const lab = html`<span>${f.label}</span>`;
      if (f.type === "checkbox") return html`<label class="switch"><input type="checkbox" name="${f.key}" ${f.value ? "checked" : ""}>${lab}</label>`;
      if (f.type === "select") return html`<label class="lbl" for="${id}">${lab}<select class="ctl" id="${id}" name="${f.key}">${f.options.map(o => html`<option value="${o}" ${o === f.value ? "selected" : ""}>${o}</option>`)}</select></label>`;
      if (f.type === "textarea") return html`<label class="lbl" for="${id}">${lab}<textarea class="ctl" id="${id}" name="${f.key}" rows="3">${f.value || ""}</textarea></label>`;
      return html`<label class="lbl" for="${id}">${lab}<input class="ctl" id="${id}" name="${f.key}" type="${f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}" value="${f.value == null ? "" : f.value}" ${f.required ? "required" : ""}></label>`; })}
      <div class="row-btns"><button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${IT("cancel", "Cancel")}</button><button class="btn primary">${s.submit || IT("ok", "OK")}</button></div></form>`;
    else body = html`${s.message ? html`<p>${s.message}</p>` : ""}${d.kind === "prompt" ? html`<form data-form="w5b-plg-form"><label class="lbl">${s.label || ""}<input class="ctl" name="value" value="${s.value || ""}"></label><div class="row-btns"><button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${IT("cancel", "Cancel")}</button><button class="btn primary">${IT("ok", "OK")}</button></div></form>`
      : html`<div class="row-btns">${d.kind === "confirm" ? html`<button type="button" class="btn" data-act="w5b-plg-dlg" data-v="cancel">${IT("cancel", "Cancel")}</button>` : ""}<button type="button" class="btn primary" data-act="w5b-plg-dlg" data-v="ok">${IT("ok", "OK")}</button></div>`}`;
    openModal(String(html`<div class="w5b-plg-dlg"><h2>${s.title || d.r.name}</h2>${head}${body}</div>`));
  }
  /** Close the current plug-in dialog with val and show the next. */
  function endDialog(val) { const d = dlg.cur; if (!d) return; dlg.cur = null; if (typeof closeModal === "function") closeModal(); d.res(val); setTimeout(nextDialog, 0); }
  ACT["w5b-plg-dlg"] = el => { const d = dlg.cur; if (!d) return; endDialog(el.dataset.v === "ok" ? true : d.kind === "alert" ? true : d.kind === "confirm" ? false : null); };
  ACT["form:w5b-plg-form"] = f => {
    const d = dlg.cur; if (!d) return;
    if (d.kind === "prompt") return endDialog(String(f.value.value).slice(0, 2000));
    const out = {}; d.spec.fields.forEach(x => { const el = f.elements[x.key]; if (!el) return; out[x.key] = x.type === "checkbox" ? !!el.checked : x.type === "number" ? (el.value === "" ? null : +el.value) : String(el.value).slice(0, 5000); });
    endDialog(out);
  };
  const txt = (v, n) => String(v == null ? "" : v).slice(0, n);
  /** A plug-in's form spec, checked and capped (at most 12 fields of known types). Throws a readable message. → the clean spec */
  function formSpec(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.fields) || !s.fields.length) throw new Error("form needs fields");
    const fields = s.fields.slice(0, 12).map((f, i) => {
      const type = ["text", "textarea", "number", "date", "select", "checkbox"].includes(f && f.type) ? f.type : "text";
      const key = txt(f && f.key, 40).replace(/[^\w-]/g, "") || "f" + i;
      const o = { key, type, label: txt(f && f.label, 120) || key, value: f && f.value != null ? (type === "checkbox" ? !!f.value : txt(f.value, 2000)) : "", required: !!(f && f.required) };
      if (type === "select") { o.options = (Array.isArray(f.options) ? f.options : []).slice(0, 50).map(x => txt(x, 120)); if (!o.options.length) throw new Error("select needs options"); }
      return o;
    });
    return { title: txt(s.title, 120), submit: txt(s.submit, 40), fields };
  }
  const tagCounts = () => { const m = {}; all().forEach(t => (t.tags || []).forEach(x => { m[x] = (m[x] || 0) + 1; })); return m; };
  const API_X = {
    "projects.add": ([f], r) => { if (!f || typeof f.name !== "string" || !f.name.trim()) throw new Error("name is required"); if (++r.adds > 100) throw new Error("too many new items from one plug-in"); const fields = { name: f.name.trim().slice(0, 200), notes: txt(f.notes, 20000) }; if (colorOk(f.color)) fields.color = f.color; if (PSTAT.includes(f.status)) fields.status = f.status; const p = createProject(fields); return { id: p.id, name: p.name, status: p.status }; },
    "projects.update": ([id, f]) => { const p = Object.prototype.hasOwnProperty.call(S.projects, id) && S.projects[id]; if (!p || p.deletedAt) throw new Error("project not found"); f = f || {}; if (f.name !== undefined) { if (typeof f.name !== "string" || !f.name.trim()) throw new Error("name must be text"); p.name = f.name.trim().slice(0, 200); } if (f.notes !== undefined) p.notes = txt(f.notes, 20000); if (f.status !== undefined) { if (!PSTAT.includes(f.status)) throw new Error("unknown status"); p.status = f.status; } if (f.color !== undefined) { if (!colorOk(f.color)) throw new Error("color must be #rrggbb"); p.color = f.color; } if (f.reviewAt !== undefined) { if (f.reviewAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(f.reviewAt)) throw new Error("reviewAt must be YYYY-MM-DD"); p.reviewAt = f.reviewAt; } saveProject(p); return { id: p.id, name: p.name, status: p.status }; },
    "projects.complete": ([id]) => { const p = Object.prototype.hasOwnProperty.call(S.projects, id) && S.projects[id]; if (!p || p.deletedAt) throw new Error("project not found"); completeProject(id); return { id, status: S.projects[id].status }; },
    "tags.list": () => { const c = tagCounts(); const hold = S.settings.tagHold || {}, drop = S.settings.tagDropped || {}; return allTags().map(x => ({ name: x, count: c[x] || 0, color: (S.settings.tagColors || {})[x] || null, onHold: !!hold[x], dropped: !!drop[x] })); },
    "tags.rename": ([a, b], r) => { const from = txt(a, 80).replace(/^#/, "").toLowerCase(), to = txt(b, 80).replace(/^#/, "").trim().toLowerCase().replace(/\s+/g, "-"); if (!from || !to) throw new Error("both names are required"); let n = 0; all().filter(t => (t.tags || []).includes(from)).slice(0, 1000).forEach(t => { updateTask(t.id, { tags: [...new Set(t.tags.map(x => (x === from ? to : x)))] }, { by: "plug-in " + r.name }); n++; }); const tc = Object.assign({}, S.settings.tagColors || {}); if (tc[from]) { tc[to] = tc[to] || tc[from]; delete tc[from]; setSetting("tagColors", tc); } return { renamed: n }; },
    "perspectives.list": () => (S.settings.filters || []).map(f => ({ id: f.id, name: f.name, query: f.query || "" })),
    "perspectives.add": ([f]) => { if (!f || !txt(f.name, 80).trim()) throw new Error("name is required"); const q = txt(f.query, 1000); try { compileFilter(q); } catch (e) { throw new Error("the query is not valid"); } const x = { id: newId(), name: txt(f.name, 80).trim(), query: q }; setSetting("filters", (S.settings.filters || []).concat([x])); return x; },
    "perspectives.open": ([id]) => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); go("filter-" + f.id); return true; },
    "perspectives.tasks": ([id]) => { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) throw new Error("perspective not found"); const c = compileFilter(f.query || ""); return all().filter(c.test).slice(0, 500).map(t => OrgX.pluginTask(t, S.projects)); },
    "ui.alert": ([title, msg], r) => showDialog(r, "alert", { title: txt(title, 120), message: txt(msg, 2000) }),
    "ui.confirm": ([title, msg], r) => showDialog(r, "confirm", { title: txt(title, 120), message: txt(msg, 2000) }),
    "ui.prompt": ([title, label, def], r) => showDialog(r, "prompt", { title: txt(title, 120), label: txt(label, 200), value: txt(def, 2000) }),
    "ui.form": ([spec], r) => showDialog(r, "form", formSpec(spec)),
  };
  if (window.OrgPlugins && window.OrgPlugins.API) { Object.assign(window.OrgPlugins.API, API_X); entryLayers(window.OrgPlugins.API, "plugin:")("projects.update"); }
  W.API_X = API_X;
  let plgSig = null;
  /** Restart plug-ins when the shared plug-ins' code changes (compared by the code itself, not the synced hash). */
  const plgWatch = () => { const sig = J(shared().map(p => [p.id, p.code])); /* rtc: the code itself, not the synced hash */ if (sig !== plgSig) { plgSig = sig; if (window.OrgPlugins && window.OrgPlugins.sync) try { window.OrgPlugins.sync(); } catch (e) { /* the plug-ins are looked at again at the next change */ } } };
  ACT["w5b-plg-share"] = async el => {
    const p = localPlugins().find(x => x.id === el.dataset.v); if (!p) return;
    if (ui().plgShare !== p.id) { ui().plgShare = p.id; refresh(); return; }
    ui().plgShare = null;
    const h = await shaNow(p.code); if (!h) { toast(RT("plgNoCrypto", "This browser can't fingerprint plug-in code (Web Crypto is missing), so shared plug-ins are off here.")); return; }
    const list = shared().filter(x => x.id !== p.id).concat([{ id: p.id, name: p.name, code: p.code, hash: "sha256:" + h, by: META().get("deviceName", "") || (typeof defaultDeviceName === "function" ? defaultDeviceName() : ""), updatedAt: Date.now() }]);
    setSetting("syncedPlugins", list); refresh(); toast(IT("plgShared", "{name} is shared. Each of your devices asks before running it.", { name: p.name }));
  };
  ACT["w5b-plg-unshare"] = el => { setSetting("syncedPlugins", shared().filter(x => x.id !== el.dataset.v)); plgWatch(); refresh(); };
  /* The allow button carries the SHA-256 of the code shown next to it (data-sha): if sync replaced the code in between,
     the click is refused and the new code is shown instead. */
  ACT["w5b-plg-allow"] = async el => {
    const p = shared().find(x => x.id === el.dataset.v); if (!p) return;
    if (ui().plgAllow !== p.id) { ui().plgAllow = p.id; refresh(); return; }
    ui().plgAllow = null;
    const h = await shaNow(p.code);
    if (!h) { toast(RT("plgNoCrypto", "This browser can't fingerprint plug-in code (Web Crypto is missing), so shared plug-ins are off here.")); refresh(); return; }
    if (p.code.length > PLG_MAX_REVIEW || (el.dataset.sha && el.dataset.sha !== h)) { toast(RT("plgMoved", "The code of {name} changed while you were reading it. Review the new code.", { name: p.name })); refresh(); return; }
    const m = ok2Map(); m[p.id] = { sha: h, code: p.code.length <= PLG_MAX_REVIEW ? p.code : "", at: Date.now() }; ok2Save(m);
    const legacy = okMap(); if (p.id in legacy) { delete legacy[p.id]; okSave(legacy); }
    plgSig = null; plgWatch(); refresh(); toast(IT("plgAllowed", "{name} allowed on this device", { name: p.name }));
  };
  ACT["w5b-plg-block"] = el => { const m = ok2Map(); delete m[el.dataset.v]; ok2Save(m); const legacy = okMap(); delete legacy[el.dataset.v]; okSave(legacy); plgSig = null; plgWatch(); refresh(); };
  OrgPlugins.sections["w5b-plg"] = () => {
    const mine = localPlugins(); const sh = shared(); const ok = okMap(); const ok2 = ok2Map(); const u = ui(); const mineIds = new Set(mine.map(p => p.id));
    const incoming = sh.filter(p => !mineIds.has(p.id));
    return String(html`<p class="muted w5b-small">${IT("plgShareHelp", "Share a plug-in to send its code to your other devices through sync. Nothing runs there until someone allows it on that device after reading the code, and changed code needs a new approval. Plug-ins still need “Allow plugins on this device”.")}</p>
      ${mine.length ? html`<div class="stack w5b-plg-mine">${mine.map(p => { const s = sh.find(x => x.id === p.id); const hs = shaOf(p.code); const stale = s && (!hs || s.hash !== "sha256:" + hs || s.code !== p.code); return html`<div class="hstack w5b-plg-row"><b>${p.name}</b><span class="sp"></span>${s ? html`<span class="chip on">${stale ? IT("plgStale", "shared (older copy)") : IT("plgIsShared", "shared")}</span>${stale ? html`<button type="button" class="btn sm" data-act="w5b-plg-share" data-v="${p.id}">${u.plgShare === p.id ? IT("plgShareConfirm", "Confirm: send this code to my devices") : IT("plgUpdate", "Share the new code")}</button>` : ""}<button type="button" class="btn sm" data-act="w5b-plg-unshare" data-v="${p.id}">${IT("plgUnshare", "Stop sharing")}</button>` : html`<button type="button" class="btn sm ${u.plgShare === p.id ? "danger" : ""}" data-act="w5b-plg-share" data-v="${p.id}">${u.plgShare === p.id ? IT("plgShareConfirm", "Confirm: send this code to my devices") : IT("plgShare", "Share with my devices")}</button>`}</div>`; })}</div>` : ""}
      ${incoming.length ? html`<div class="lbl">${IT("plgIncoming", "Shared from your other devices")}</div>${incoming.map(p => {
        const h = shaOf(p.code); const a = ok2[p.id]; const allowed = approvedHere(p, ok2); const changed = !!(a && h && a.sha !== h); const legacy = !a && !!ok[p.id]; const big = p.code.length > PLG_MAX_REVIEW;
        const why = !h ? html`<p class="muted w5b-small rtc-plg-why">${RT("plgChecking", "Checking the code…")}</p>`
          : changed ? html`<p class="px-msg err w5b-small rtc-plg-why" role="status" data-rtc-plg="changed">${RT("plgChanged", "The code changed since you allowed it on this device, so it is stopped. Review what changed below.")}</p>`
          : legacy ? html`<p class="px-msg w5b-small rtc-plg-why" role="status" data-rtc-plg="legacy">${RT("plgLegacy", "Trellis now checks shared plug-ins with a stronger fingerprint (SHA-256). Your earlier approval doesn't count any more: review the code and allow it once more.")}</p>` : "";
        const diff = changed && a.code ? html`<details open class="rtc-plg-diff"><summary>${RT("plgDiff", "What changed")}</summary><pre class="code w5b-code rtc-diff">${lineDiff(a.code, p.code).filter((d, i, all) => d[0] !== " " || (all[i - 1] && all[i - 1][0] !== " ") || (all[i + 1] && all[i + 1][0] !== " ")).slice(0, 400).map((d, i) => html`${i ? "\n" : ""}<span class="rtc-d${d[0] === "+" ? "a" : d[0] === "-" ? "r" : "c"}">${d[0] + " " + d[1]}</span>`)}</pre></details>` : "";
        const btn = allowed ? html`<span class="chip on">${IT("plgOk", "allowed here")}</span><button type="button" class="btn sm" data-act="w5b-plg-block" data-v="${p.id}">${IT("plgBlock", "Stop on this device")}</button>`
          : html`<button type="button" class="btn sm ${u.plgAllow === p.id ? "danger" : ""}" data-act="w5b-plg-allow" data-v="${p.id}" data-sha="${h || ""}" ${!h || big ? "disabled" : ""}>${u.plgAllow === p.id ? IT("plgAllowConfirm", "I read the code: allow it here") : changed || legacy ? IT("plgReallow", "Code changed: review and allow") : IT("plgAllow", "Review and allow")}</button>`;
        return html`<div class="w5b-plg-in card"><div class="hstack"><b>${p.name}</b><span class="muted w5b-small">${IT("plgBy", "from {device}", { device: p.by || "?" })}</span><span class="sp"></span>${btn}</div>${allowed ? "" : why}${diff}${u.plgAllow === p.id || !allowed ? html`<details ${u.plgAllow === p.id ? "open" : ""}><summary>${IT("plgCode", "Code ({size})", { size: fmtSize(p.code.length) })}</summary>${big ? html`<p class="px-msg err w5b-small">${RT("plgTooBig", "This plug-in is too large to review here, so it can't be allowed.")}</p>` : ""}<pre class="code w5b-code">${p.code.slice(0, PLG_MAX_REVIEW)}</pre>${h ? html`<p class="muted w5b-small rtc-sha">SHA-256 <code class="mono">${h}</code></p>` : ""}</details>` : ""}</div>`; })}` : ""}
      <details class="w5b-small"><summary>${IT("plgApiMore", "More plug-in API")}</summary><pre class="code">trellis.projects.add({name, notes, color, status}) · trellis.projects.update(id, {name, notes, status, color, reviewAt}) · trellis.projects.complete(id)
trellis.tags.list() → [{name, count, color, onHold, dropped}] · trellis.tags.rename(from, to)
trellis.perspectives.list() · .add({name, query}) · .open(id) · .tasks(id)
await trellis.ui.alert(title, message) · await trellis.ui.confirm(title, message) → true/false
await trellis.ui.prompt(title, label, value) → text or null
await trellis.ui.form({title, submit, fields: [{key, label, type: text|textarea|number|date|select|checkbox, options, value, required}]}) → values or null</pre></details>`);
  };
  W._h.plgWatch = plgWatch; // js/io/sign-in-import.js calls it on every render once this is loaded

  addStyle(`
    .w5b-plg-in{padding:8px;margin:6px 0}.w5b-plg-row{flex-wrap:wrap}
    .w5b-plg-from{display:flex;gap:6px;align-items:center}
  `);
})();
