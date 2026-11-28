/* Plane required properties, notification preferences, status updates and project pages (PlaneUpdates; prefix plr, strings plx.*).
 * Loads at start-up (index.html). Registers: ROUTES, BODY, ACT plr-*, SETTINGS_SECTIONS plr-notif, DRAWER_SECTIONS.
 * Tests: test/r2-plane.smoke.js. */
"use strict";
const PlaneUpdates = (() => {
  const H = { test: {} };
  if (!globalThis.document) return H;
  const T = LXP("plx.");
  const P = Plane;
  const rid = () => newId();

  /* ---------- required properties ---------- */
  const typeFor = t => { const p = S.projects[t.projectId]; const list = p && Array.isArray(p.itemTypes) ? p.itemTypes : null; if (!list) return null; return list.find(x => x.id === t.typeId) || (t.typeId ? null : list[0]) || null; };
  /** The required properties of a task's work-item type that it leaves empty. → [label] */
  function requiredMissing(t) {
    const p = t && S.projects[t.projectId]; const ty = t && typeFor(t); if (!p || !ty || !Array.isArray(ty.required) || !ty.required.length) return [];
    return (p.fields || []).filter(f => ty.required.includes(f.id)).filter(f => { let v; try { v = AFDB.get(t, f); } catch (e) { v = (t.cf || {})[f.id]; } return v == null || v === "" || (Array.isArray(v) && !v.length); });
  }
  AFDB.requiredMissing = requiredMissing; H.requiredMissing = requiredMissing;
  DRAWER_SECTIONS.push(t => { if (t.deletedAt) return ""; const miss = requiredMissing(t); return miss.length ? `<div class="banner plr-req" role="status">${ic("star")}<span>${esc(T("reqFlag", "Missing required: {names}", { names: miss.map(f => f.name).join(", ") }))}</span></div>` : ""; });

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
  /** The status chip of an object's latest update (on track, at risk, off track), or "". */
  const badge = o => { const u = latest(o); if (!u) return ""; const [, l, c] = stInfo(u.status); return `<span class="chip plr-badge" style="--sc:${c}" title="${esc(T("lastUpdate", "Last update {when}", { when: new Date(u.at).toLocaleDateString() }))}">${esc(l)}</span>`; };
  P.statusBadge = badge; H.badge = badge;
  const objOf = (kind, id) => (kind === "cycle" ? (S.settings.cycles || []).find(c => c.id === id) : S.projects[id]);
  const saveObj = (kind, o) => { if (kind === "cycle") saveSettings(); else saveProject(o); };
  /** The updates panel of a project, cycle or module: the list (newest first) with reactions and replies, and the new-update form. */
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
  H.latest = latest; // js/plane/home-widgets.js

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
  .plr-rx{gap:4px}.plr-cms{display:flex;flex-direction:column;gap:2px;font-size:13px}
  `);
  return H;
})();
const PlaneR2 = PlaneUpdates;
