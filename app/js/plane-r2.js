/* Plane, round-2 additions (prefix plr, strings plx.*; FULL-PLANE 28, 116/117, 144, 143, 93, 94, 142). Plane is AGPL-3.0:
 * behaviour from its documentation only, no code copied. CONTRACT.md "Plane".
 *   - Required properties per work-item type (project.itemTypes[].required = [field ids], set in project settings):
 *     AFDB.requiredMissing(task) lists the empty ones; the form view refuses to save without them; an item missing one
 *     shows "Missing required: …" in its panel.
 *   - Pull requests: the sync server fetches them (POST /v1/integrations/prs, SSRF-safe) when there is one; js/plane/importers.js pages past
 *     100 and checks every 15 minutes while the app is open.
 *   - Settings → Notifications: per event (state change, property change, comment, mention, assignment) in-app and e-mail
 *     switches; e-mail goes through the sync server (follow e-mails, batched every 15 minutes, src/integrations.js).
 *   - Status updates on cycles and projects: on track / at risk / off track with text, reactions and comments, newest
 *     first; the latest status is a badge on cycle cards and project pages, and a Home widget lists them.
 *   - Home: a quick-links widget (add, edit, delete, reorder, open in a new tab) and dashboard widgets bound to a saved filter
 *     or a project (number, bar or pie by state, priority, assignee, label or project).
 *   - Project pages: pages with projectId; a Pages strip and page list on the project, "New page in this project", and a
 *     page's "Move to project…". */
"use strict";
const PlaneR2 = (() => {
  const H = { test: {} };
  if (!globalThis.document) return H;
  const T = (k, fb, v) => LX("plx." + k, fb, v);
  const P = Plane;
  const rid = () => newId();
  const lc = s => String(s || "").trim().toLowerCase();

  /* ---------- required properties ---------- */
  const typeFor = t => { const p = S.projects[t.projectId]; const list = p && Array.isArray(p.itemTypes) ? p.itemTypes : null; if (!list) return null; return list.find(x => x.id === t.typeId) || (t.typeId ? null : list[0]) || null; };
  function requiredMissing(t) {
    const p = t && S.projects[t.projectId]; const ty = t && typeFor(t); if (!p || !ty || !Array.isArray(ty.required) || !ty.required.length) return [];
    return (p.fields || []).filter(f => ty.required.includes(f.id)).filter(f => { let v; try { v = AFDB.get(t, f); } catch (e) { v = (t.cf || {})[f.id]; } return v == null || v === "" || (Array.isArray(v) && !v.length); });
  }
  AFDB.requiredMissing = requiredMissing; H.requiredMissing = requiredMissing;
  DRAWER_SECTIONS.push(t => { if (t.deletedAt) return ""; const miss = requiredMissing(t); return miss.length ? `<div class="banner plr-req" role="status">${ic("star")}<span>${esc(T("reqFlag", "Missing required: {names}", { names: miss.map(f => f.name).join(", ") }))}</span></div>` : ""; });

  /* ---------- pull requests through the sync server ---------- */
  PLI.viaServer = async () => { const srv = await DX.server(); return srv ? { post: (path, body) => fetch(srv.base + path, { method: "POST", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => { if (!r.ok) return r.json().catch(() => ({})).then(j => { throw new Error(j.error || "HTTP " + r.status); }); return r; }) } : null; };

  /* ---------- notification preferences ---------- */
  const EVENTS = () => [["state", T("ev.state", "State changes")], ["prop", T("ev.prop", "Property changes")], ["comment", T("ev.comment", "New comments")], ["mention", LX("afa.menTitle", "Mentions")], ["assign", T("ev.assign", "Assignments")]];
  const pref = (ev, ch) => { const p = (S.settings.notifPrefs || {})[ev]; return ch === "mail" ? !!(p && p.mail) : !p || p.app !== false; };
  SETTINGS_SECTIONS.push({ id: "plr-notif", title: () => T("notifications", "Notifications"), html: () => `<p class="muted">${esc(T("notifPrefSub", "For the items you follow: what shows in the Notifications inbox, and what the sync server e-mails you (at most every 15 minutes; it needs e-mail set up under Integrations)."))}</p><table class="plr-np"><thead><tr><th></th><th>${esc(T("inApp", "In the app"))}</th><th>${esc(T("byMail", "E-mail"))}</th></tr></thead><tbody>${EVENTS().map(([k, l]) => `<tr><th scope="row">${esc(l)}</th><td><input type="checkbox" data-act-change="plr-np" data-k="${k}" data-c="app" ${pref(k, "app") ? "checked" : ""} aria-label="${esc(l + " · " + T("inApp", "In the app"))}"></td><td><input type="checkbox" data-act-change="plr-np" data-k="${k}" data-c="mail" ${pref(k, "mail") ? "checked" : ""} aria-label="${esc(l + " · " + T("byMail", "E-mail"))}"></td></tr>`).join("")}</tbody></table><p class="muted pl-small plr-npst" role="status">${esc(H.mailMsg || "")}</p>` });
  try { SETTINGS_CATEGORY_OF["plr-notif"] = "reminders"; } catch (e) { /* older settings layout */ }
  ACT["plr-np"] = async el => {
    const np = Object.assign({}, S.settings.notifPrefs); np[el.dataset.k] = Object.assign({ app: true, mail: false }, np[el.dataset.k], { [el.dataset.c]: el.checked }); S.settings.notifPrefs = np; saveSettings();
    if (el.dataset.c !== "mail") return;
    const evs = EVENTS().map(x => x[0]).filter(k => pref(k, "mail"));
    try {
      const srv = await DX.server(); if (!srv) { H.mailMsg = T("mailNoServer", "E-mail needs your Trellis Sync server (Settings → Sync)."); }
      else { const r = await fetch(srv.base + "/v1/integrations", { method: "PATCH", headers: { Authorization: "Bearer " + srv.token, "Content-Type": "application/json" }, body: JSON.stringify({ email: { follow: evs.length > 0, followEvents: evs.length ? evs : ["state"] } }) }); const j = await r.json().catch(() => ({})); H.mailMsg = r.ok ? (evs.length ? T("mailOn", "The server e-mails you about these changes.") : T("mailOff", "No e-mail about followed items.")) : String(j.error || "HTTP " + r.status); }
    } catch (e) { H.mailMsg = String(e.message || e); }
    const st = document.querySelector("#viewBody .plr-npst"); if (st) st.textContent = H.mailMsg;
  };

  /* ---------- status updates on cycles and projects ---------- */
  const STATUS = () => [["on", T("st.on", "On track"), "var(--ok)"], ["risk", T("st.risk", "At risk"), "var(--warn)"], ["off", T("st.off", "Off track"), "var(--p1)"]];
  const stInfo = k => STATUS().find(x => x[0] === k) || STATUS()[0];
  const updatesOf = o => (Array.isArray(o && o.updates) ? o.updates : []);
  const latest = o => updatesOf(o).slice().sort((a, b) => b.at - a.at)[0] || null;
  const badge = o => { const u = latest(o); if (!u) return ""; const [, l, c] = stInfo(u.status); return `<span class="chip plr-badge" style="--sc:${c}" title="${esc(T("lastUpdate", "Last update {when}", { when: new Date(u.at).toLocaleDateString() }))}">${esc(l)}</span>`; };
  P.statusBadge = badge; H.badge = badge;
  const objOf = (kind, id) => (kind === "cycle" ? (S.settings.cycles || []).find(c => c.id === id) : S.projects[id]);
  const saveObj = (kind, o) => { if (kind === "cycle") saveSettings(); else saveProject(o); };
  function bodyHTML(kind, o) {
    if (!o) return ""; const ups = updatesOf(o).slice().sort((a, b) => b.at - a.at); const me = S.settings.myName || T("me", "Me");
    const one = u => { const [, l, c] = stInfo(u.status); const rx = u.reactions || {};
      return `<div class="plr-up" data-u="${esc(u.id)}"><div class="plr-uph"><span class="chip plr-badge" style="--sc:${c}">${esc(l)}</span><b>${esc(u.by || "")}</b><span class="muted pl-small">${esc(new Date(u.at).toLocaleString())}</span></div><div class="plr-upt md-notes">${esc(u.text || "").replace(/\n/g, "<br>")}</div>`
        + `<div class="hstack plr-rx">${["👍", "🎉", "👀"].map(e => `<button type="button" class="chip btnchip ${(rx[e] || []).includes(me) ? "on" : ""}" data-act="plr-rx" data-k="${kind}" data-v="${esc(o.id)}" data-u="${esc(u.id)}" data-e="${e}">${e} ${(rx[e] || []).length || ""}</button>`).join("")}</div>`
        + `<div class="plr-cms">${(u.comments || []).map(cm => `<div class="plr-cm"><b>${esc(cm.by || "")}</b> ${esc(cm.text)}</div>`).join("")}<form class="hstack" data-form="plr-cm" data-k="${kind}" data-v="${esc(o.id)}" data-u="${esc(u.id)}"><input class="ctl sm" name="t" maxlength="2000" placeholder="${esc(T("upComment", "Comment on this update"))}" aria-label="${esc(T("upComment", "Comment on this update"))}"></form></div></div>`; };
    return `<form class="stack plr-upf" data-form="plr-up" data-k="${kind}" data-v="${esc(o.id)}"><div class="hstack">${STATUS().map(([k, l], i) => `<label class="chip"><input type="radio" name="s" value="${k}" ${i === 0 ? "checked" : ""}> ${esc(l)}</label>`).join("")}</div><textarea class="ctl" name="t" rows="2" maxlength="8000" placeholder="${esc(T("upPh", "What changed? Progress, risks, next steps…"))}" aria-label="${esc(T("upText", "Update"))}"></textarea><div><button class="btn sm primary">${esc(T("upPost", "Post update"))}</button></div></form>${ups.map(one).join("") || `<p class="muted">${esc(T("upNone", "No updates yet."))}</p>`}`;
  }
  /** The card on a cycle page: its form and feed are drawn only while it is open (nothing hidden in the page's forms). */
  function updatesHTML(kind, o) {
    if (!o) return ""; const open = S.ui.plrOpen === kind + ":" + o.id;
    return `<details class="card pl-sec plr-ups" ${open ? "open" : ""} data-plr-ups="${kind}:${esc(o.id)}"><summary class="section-t">${esc(T("updates", "Updates"))} ${badge(o)}</summary><div class="plr-upbody">${open ? bodyHTML(kind, o) : ""}</div></details>`;
  }
  document.addEventListener("toggle", e => {
    const d = e.target; if (!d.classList || !d.classList.contains("plr-ups")) return; const [kind, id] = d.dataset.plrUps.split(":");
    if (d.open) { S.ui.plrOpen = d.dataset.plrUps; const b = d.querySelector(".plr-upbody"); if (b && !b.innerHTML) b.innerHTML = bodyHTML(kind, objOf(kind, id)); } else if (S.ui.plrOpen === d.dataset.plrUps) S.ui.plrOpen = null;
  }, true);
  /** A project's updates open from its header strip, in a dialog. */
  function openUpdates(kind, id) { const o = objOf(kind, id); if (!o) return; openModal(`<div class="plr-modal" data-k="${kind}" data-v="${esc(o.id)}"><h2>${esc(T("updates", "Updates"))} · ${esc(o.name || "")} ${badge(o)}</h2>${bodyHTML(kind, o)}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("dx.close", "Close"))}</button></div>`); }
  ACT["plr-up-open"] = el => { closeModal(); openUpdates(el.dataset.k, el.dataset.v); };
  const refreshUps = (kind, o) => { if (document.querySelector("#modalWrap .plr-modal")) openUpdates(kind, o.id); else { S.ui.plrOpen = kind + ":" + o.id; renderBody(); } };
  P.updatesHTML = updatesHTML; H.updatesHTML = updatesHTML;
  ACT["form:plr-up"] = f => { const kind = f.dataset.k; const o = objOf(kind, f.dataset.v); const text = f.t.value.trim(); if (!o || !text) return; o.updates = updatesOf(o).concat([{ id: rid(), status: (f.querySelector("input[name=s]:checked") || {}).value || "on", text: text.slice(0, 8000), at: Date.now(), by: S.settings.myName || T("me", "Me"), reactions: {}, comments: [] }]); saveObj(kind, o); refreshUps(kind, o); };
  ACT["plr-rx"] = el => { const kind = el.dataset.k; const o = objOf(kind, el.dataset.v); const u = o && updatesOf(o).find(x => x.id === el.dataset.u); if (!u) return; const me = S.settings.myName || T("me", "Me"); const rx = Object.assign({}, u.reactions); const set = new Set(rx[el.dataset.e] || []); if (set.has(me)) set.delete(me); else set.add(me); rx[el.dataset.e] = [...set]; u.reactions = rx; saveObj(kind, o); refreshUps(kind, o); };
  ACT["form:plr-cm"] = f => { const kind = f.dataset.k; const o = objOf(kind, f.dataset.v); const u = o && updatesOf(o).find(x => x.id === f.dataset.u); const t = f.t.value.trim(); if (!u || !t) return; u.comments = (u.comments || []).concat([{ id: rid(), text: t.slice(0, 2000), by: S.settings.myName || T("me", "Me"), at: Date.now() }]); saveObj(kind, o); refreshUps(kind, o); };

  /* ---------- Home: quick links, dashboards, updates ---------- */
  const homeW = () => (Array.isArray(S.settings.homeWidgets) ? S.settings.homeWidgets : []);
  const wOf = id => homeW().find(w => w && w.id === id);
  const saveW = () => { S.settings.homeWidgets = homeW().slice(); saveSettings(); renderBody(); };
  const safeHttp = u => (/^https?:\/\/[^\s"'<>]+$/i.test(String(u || "").trim()) ? String(u).trim() : "");
  function linksHTML(w) {
    const ls = Array.isArray(w.links) ? w.links : [];
    return `<div class="plr-links">${ls.map((l, i) => `<div class="plr-link"><a href="${esc(safeHttp(l.url) || "#")}" target="_blank" rel="noopener noreferrer">${ic("link", "i mini")}${esc(l.title || l.url)}</a><span class="hstack"><button type="button" class="icon-btn sm" data-act="plr-l-move" data-w="${esc(w.id)}" data-v="${esc(l.id)}" data-d="-1" ${i === 0 ? "disabled" : ""} aria-label="${esc(T("moveUp", "Move up"))}">↑</button><button type="button" class="icon-btn sm" data-act="plr-l-edit" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("editLink", "Edit {name}", { name: l.title || l.url }))}">${ic("edit")}</button><button type="button" class="icon-btn sm" data-act="plr-l-del" data-w="${esc(w.id)}" data-v="${esc(l.id)}" aria-label="${esc(T("delLink", "Delete {name}", { name: l.title || l.url }))}">${ic("x")}</button></span></div>`).join("") || `<p class="muted">${esc(T("noLinks", "No links yet."))}</p>`}</div>`
      + `<form class="hstack plr-lf" data-form="plr-l-add" data-w="${esc(w.id)}"><input class="ctl sm" name="title" maxlength="120" placeholder="${esc(LX("sort.title", "Title"))}" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl sm" name="url" required placeholder="https://" aria-label="${esc(LX("dx.em.url", "Address"))}"><button class="btn sm">${esc(T("addLink", "Add link"))}</button></form>`;
  }
  ACT["form:plr-l-add"] = f => { const w = wOf(f.dataset.w); const url = safeHttp(f.url.value) || safeHttp("https://" + f.url.value.trim()); if (!w || !url) { toast(T("badUrl", "That isn't a web address.")); return; } w.links = (w.links || []).concat([{ id: rid(), title: f.title.value.trim().slice(0, 120), url }]); saveW(); };
  ACT["plr-l-del"] = el => { const w = wOf(el.dataset.w); if (!w) return; w.links = (w.links || []).filter(l => l.id !== el.dataset.v); saveW(); };
  ACT["plr-l-move"] = el => { const w = wOf(el.dataset.w); if (!w) return; const a = w.links || []; const i = a.findIndex(l => l.id === el.dataset.v), j = i + +el.dataset.d; if (i < 0 || j < 0 || j >= a.length) return; const [x] = a.splice(i, 1); a.splice(j, 0, x); saveW(); };
  ACT["plr-l-edit"] = el => { const w = wOf(el.dataset.w); const l = w && (w.links || []).find(x => x.id === el.dataset.v); if (!l) return; openModal(`<form class="stack" data-form="plr-l-save" data-w="${esc(w.id)}" data-v="${esc(l.id)}"><h2>${esc(T("editLinkT", "Edit link"))}</h2><input class="ctl" name="title" value="${esc(l.title || "")}" maxlength="120" aria-label="${esc(LX("sort.title", "Title"))}"><input class="ctl" name="url" value="${esc(l.url)}" required aria-label="${esc(LX("dx.em.url", "Address"))}"><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button><button class="btn primary">${esc(LX("drawer.save", "Save"))}</button></div></form>`); };
  ACT["form:plr-l-save"] = f => { const w = wOf(f.dataset.w); const l = w && (w.links || []).find(x => x.id === f.dataset.v); const url = safeHttp(f.url.value); if (!l || !url) return; l.title = f.title.value.trim().slice(0, 120); l.url = url; closeModal(); saveW(); };
  /* dashboards */
  const AXES = () => [["state", T("state", "State")], ["priority", T("priority", "Priority")], ["assignee", T("assignees", "Assignees")], ["label", T("labels", "Labels")], ["project", T("projects", "Projects")]];
  const sourceTasks = src => { const [k, id] = String(src || "").split(":"); if (k === "project") return all().filter(t => t.projectId === id && !t.deletedAt); if (k === "filter") { const f = (S.settings.filters || []).find(x => x.id === id); if (!f) return []; try { return all().filter(compileFilter(f.query).test); } catch (e) { return []; } } return all().filter(t => !t.deletedAt && isOpen(t)); };
  const keysOf = (t, axis) => axis === "state" ? [((planeStateOf(t) || {}).name) || t.status || "—"] : axis === "priority" ? [t.priority ? prioLabel(t.priority) : T("noPriority", "No priority")] : axis === "assignee" ? (PLV.assigneesOf(t).length ? PLV.assigneesOf(t) : [T("unassigned", "Unassigned")]) : axis === "label" ? ((t.tags || []).length ? t.tags.map(x => "#" + x) : [T("noLabel", "No label")]) : [(S.projects[t.projectId] || {}).name || T("noProject", "No project")];
  function dashHTML(w) {
    const ts = sourceTasks(w.src); const counts = new Map(); ts.forEach(t => keysOf(t, w.axis || "state").forEach(k => counts.set(k, (counts.get(k) || 0) + 1)));
    const rows = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10); const max = Math.max(1, ...rows.map(r => r[1]));
    const COLS = ["#5b8def", "#e8a33d", "#43a36b", "#d9534f", "#8e6bd8", "#2bb3b1", "#c96bb0", "#8a8f98", "#b6c33a", "#f07b3f"];
    let chart = "";
    if (w.chart === "number") chart = `<div class="plr-num"><b>${ts.length}</b><span class="muted">${esc(LX("tt.items", "items"))}</span></div>`;
    else if (w.chart === "pie") { let a0 = 0; const tot = rows.reduce((s, r) => s + r[1], 0) || 1; chart = `<svg viewBox="0 0 120 120" class="plr-pie" role="img" aria-label="${esc(w.name || "")}">${rows.map(([k, n], i) => { const a1 = a0 + n / tot * Math.PI * 2; const big = a1 - a0 > Math.PI ? 1 : 0; const p = `M60 60 L${(60 + 50 * Math.sin(a0)).toFixed(2)} ${(60 - 50 * Math.cos(a0)).toFixed(2)} A50 50 0 ${big} 1 ${(60 + 50 * Math.sin(a1)).toFixed(2)} ${(60 - 50 * Math.cos(a1)).toFixed(2)} Z`; a0 = a1; return rows.length === 1 ? `<circle cx="60" cy="60" r="50" fill="${COLS[0]}"><title>${esc(k)}: ${n}</title></circle>` : `<path d="${p}" fill="${COLS[i % COLS.length]}"><title>${esc(k)}: ${n}</title></path>`; }).join("")}</svg><div class="plr-legend">${rows.map(([k, n], i) => `<span><i style="background:${COLS[i % COLS.length]}"></i>${esc(k)} ${n}</span>`).join("")}</div>`; }
    else chart = `<div class="plr-bars">${rows.map(([k, n]) => `<div class="plr-bar"><span class="plr-bl">${esc(k)}</span><span class="plr-bt"><i style="width:${(n / max * 100).toFixed(1)}%"></i></span><b>${n}</b></div>`).join("") || `<p class="muted">${esc(T("noItems", "No items."))}</p>`}</div>`;
    const srcOpts = [["", T("allOpen", "All open items")]].concat(activeProjects().map(p => ["project:" + p.id, p.name]), (S.settings.filters || []).map(f => ["filter:" + f.id, f.name]));
    return `<div class="hstack plr-dctl"><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="src" aria-label="${esc(T("dSource", "Items"))}">${srcOpts.map(([v, l]) => `<option value="${esc(v)}" ${(w.src || "") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="axis" aria-label="${esc(LX("afd.chartBy", "By"))}">${AXES().map(([v, l]) => `<option value="${v}" ${(w.axis || "state") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select><select class="ctl sm" data-act-change="plr-d-set" data-w="${esc(w.id)}" data-k="chart" aria-label="${esc(LX("afd.k.chart", "Chart"))}">${[["bar", LX("afd.chBar", "Bar")], ["pie", LX("afd.chPie", "Pie")], ["number", T("cNum", "Number")]].map(([v, l]) => `<option value="${v}" ${(w.chart || "bar") === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>${chart}`;
  }
  ACT["plr-d-set"] = el => { const w = wOf(el.dataset.w); if (!w) return; w[el.dataset.k] = el.value; saveW(); };
  function updatesWidget() {
    const objs = activeProjects().map(p => ({ k: "project", o: p, route: "project-" + p.id, name: p.name })).concat((S.settings.cycles || []).filter(c => !c.archivedAt).map(c => ({ k: "cycle", o: c, route: "cycle-" + c.id, name: c.name }))).filter(x => latest(x.o)).sort((a, b) => latest(b.o).at - latest(a.o).at).slice(0, 8);
    return objs.length ? `<div class="list">${objs.map(x => `<button type="button" class="row plr-uw" data-act="nav" data-route="${esc(x.route)}">${badge(x.o)}<b>${esc(x.name)}</b><span class="muted pl-small">${esc(String(latest(x.o).text || "").slice(0, 80))}</span></button>`).join("")}</div>` : `<p class="muted">${esc(T("upNoneHome", "Post an update on a project or cycle to see it here."))}</p>`;
  }
  PLH.kinds.push(w => (w && w.kind === "links" ? { title: () => w.name || T("quickLinks", "Quick links"), html: () => linksHTML(w) } : w && w.kind === "dash" ? { title: () => w.name || T("dashboard", "Dashboard"), html: () => dashHTML(w) } : w && w.kind === "updates" ? { title: () => T("updatesW", "Status updates"), html: updatesWidget } : null));
  AFTER.push(m => {
    if (!m || m.kind !== "plh-home") return; const vb = document.getElementById("viewBody"); if (!vb || vb.querySelector(".plr-addw")) return;
    vb.insertAdjacentHTML("beforeend", `<div class="hstack plr-addw"><span class="muted pl-small">${esc(T("addWidget", "Add a widget"))}:</span><button type="button" class="btn sm" data-act="plr-w-add" data-v="links">${ic("link")}${esc(T("quickLinks", "Quick links"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="dash">${ic("chart")}${esc(T("dashboard", "Dashboard"))}</button><button type="button" class="btn sm" data-act="plr-w-add" data-v="updates">${ic("star")}${esc(T("updatesW", "Status updates"))}</button></div>`);
  });
  ACT["plr-w-add"] = (el, e, c) => { const k = c.v; if (k === "updates" && homeW().some(w => w && w.kind === "updates")) { toast(T("haveW", "That widget is already on Home.")); return; } S.settings.homeWidgets = homeW().concat([Object.assign({ id: "plr-" + k + "-" + rid(), on: true, kind: k }, k === "links" ? { links: [] } : k === "dash" ? { axis: "state", chart: "bar", src: "" } : {})]); saveSettings(); renderBody(); };

  /* ---------- project pages ---------- */
  const projPages = pid => AFP.pages().filter(p => p.projectId === pid && !p.deletedAt).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  // Updates and Pages open from the project's settings dialog and the Pages strip (no change to the project view's layout)
  P.psSections = P.psSections || [];
  P.psSections.unshift(p => `<section class="plr-ps"><h3>${esc(T("updates", "Updates"))} ${badge(p)}</h3><div class="hstack pl-wrap"><button type="button" class="btn sm" data-act="plr-up-open" data-k="project" data-v="${esc(p.id)}">${esc(T("upPost", "Post update"))}…</button>${!P.featureOn || P.featureOn(p.id, "pages") ? `<button type="button" class="btn sm" data-act="nav" data-route="projpages-${esc(p.id)}">${ic("note")}${esc(T("pagesN", "Pages ({n})", { n: projPages(p.id).length }))}</button><button type="button" class="btn sm" data-act="plr-pg-new" data-v="${esc(p.id)}">${ic("plus")}${esc(T("newPageHere", "New page in this project"))}</button>` : ""}</div></section>`);
  ROUTES.push(r => { const m = /^projpages-(.+)$/.exec(String(r || "")); const p = m && S.projects[m[1]]; return p ? { kind: "plr-pages", pid: p.id, title: T("pagesOf", "{name}: pages", { name: p.name }), noQuickAdd: true, actions: `<button class="btn primary" data-act="plr-pg-new" data-v="${esc(p.id)}">${ic("plus")}${esc(LX("afp.newPage", "New page"))}</button>` } : null; });
  BODY["plr-pages"] = m => { const ps = projPages(m.pid); return ps.length ? `<div class="list">${ps.map(pg => `<div class="row" data-act="nav" data-route="page-${esc(pg.id)}"><span class="row-title">${esc(AFP.titleOf(pg))}</span><span class="muted pl-small">${esc(DX.ago(pg.updatedAt))}</span></div>`).join("")}</div>` : emptyHTML("note", T("noPages", "No pages in this project"), T("noPagesSub", "Pages you create here belong to the project.")); };
  ACT["plr-pg-new"] = (el, e, c) => { closeModal(); const pg = AFP.create({ title: "" }); AFP.update(pg.id, { projectId: c.v }); go("page-" + pg.id); };
  AFP.moreItems.push((p, b) => b("plr-pg-move", "folder", T("moveToProject", "Move to project…")));
  ACT["plr-pg-move"] = (el, e, c) => { const pid = c.v; closeModal(); const cur = (AFP.get(pid) || {}).projectId || ""; openModal(`<h2>${esc(T("moveToProject", "Move to project…"))}</h2><div class="stack afp-menu"><button type="button" class="choice ${cur ? "" : "on"}" data-act="plr-pg-move-do" data-v="" data-p="${esc(pid)}"><b>${esc(T("noProjectWs", "The workspace (no project)"))}</b></button>${activeProjects().map(p => `<button type="button" class="choice ${cur === p.id ? "on" : ""}" data-act="plr-pg-move-do" data-v="${esc(p.id)}" data-p="${esc(pid)}"><b>${esc(p.name)}</b></button>`).join("")}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button></div>`); };
  ACT["plr-pg-move-do"] = el => { AFP.update(el.dataset.p, { projectId: el.dataset.v || null }); closeModal(); toast(el.dataset.v ? T("movedTo", "Moved to {name}.", { name: (S.projects[el.dataset.v] || {}).name || "" }) : T("movedWs", "Moved to the workspace.")); renderBody(); };

  addStyle(`
  .plr-req{margin:8px 16px 0}.afd-req-err{outline:2px solid var(--p1);outline-offset:1px}
  .plr-np{border-collapse:collapse}.plr-np th,.plr-np td{padding:4px 10px;text-align:left}.plr-np td{text-align:center}
  .plr-badge{border-color:var(--sc);color:var(--sc);font-weight:600}.plr-ups summary{cursor:pointer;display:flex;gap:8px;align-items:center}
  .plr-upf{margin:8px 0}.plr-up{border-top:1px solid var(--line);padding:8px 0;display:flex;flex-direction:column;gap:4px}.plr-uph{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.plr-upt p{margin:0}
  .plr-rx{gap:4px}.plr-cms{display:flex;flex-direction:column;gap:2px;font-size:13px}.plr-uw{display:flex;gap:8px;align-items:center;text-align:left;width:100%}
  .plr-links{display:flex;flex-direction:column;gap:2px}.plr-link{display:flex;justify-content:space-between;align-items:center;gap:6px}.plr-link a{display:inline-flex;gap:6px;align-items:center;min-width:0;overflow:hidden;text-overflow:ellipsis}.plr-lf{flex-wrap:wrap;margin-top:6px}.plr-lf .ctl{flex:1 1 120px;min-width:0}
  .plr-dctl{flex-wrap:wrap;gap:4px}.plr-num{display:flex;gap:6px;align-items:baseline}.plr-num b{font-size:34px}.plr-bars{display:flex;flex-direction:column;gap:4px}.plr-bar{display:grid;grid-template-columns:minmax(60px,35%) 1fr auto;gap:6px;align-items:center;font-size:12.5px}.plr-bl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.plr-bt{background:var(--surface-2);border-radius:4px;height:10px;overflow:hidden}.plr-bt i{display:block;height:100%;background:var(--accent)}
  .plr-pie{width:120px;height:120px}.plr-legend{display:flex;flex-wrap:wrap;gap:6px;font-size:12px}.plr-legend i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:4px}
  .plr-addw{flex-wrap:wrap;gap:6px;margin-top:12px}.plr-acts{display:contents}
  `);
  return H;
})();
