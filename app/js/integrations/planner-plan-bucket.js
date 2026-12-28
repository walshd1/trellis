/* Microsoft Planner: default plan and bucket per source, in Settings → Integrations (W6D; prefix w6d). Loads at start-up
 * (index.html). ACT: w6d-pl-load, w6d-pl-plan, w6d-pl-bucket. Registers: SETTINGS_SECTIONS, Layer points:
 * settings:w6d-planner.html. Tests: test/wave6-data.smoke.js. */
"use strict";
(() => {
  if (!window.W6D) return;
  const W = W6D;
  const IT = LXP("w6d.");
  const { refresh, say, msgHTML, cat, sources } = W._h;

  /* ======================================================================
     MICROSOFT PLANNER: default plan + bucket (new tasks are created in Planner)
     ====================================================================== */
  const plannerDef = () => (Sources.SOURCES && Sources.SOURCES.planner) || null;
  /** Microsoft Graph options for Planner calls: the network function and the gxMs account's auth. */
  const graphOpts = () => ({ fetch: (window.SourcesUI && SourcesUI.net && SourcesUI.net()) || (typeof fetch === "function" ? fetch.bind(window) : null), auth: window.SourcesUI && SourcesUI.authFor ? SourcesUI.authFor("gxMs", "microsoft") : null });
  /** A task source with the gxMs account's Graph address (graphBase) when the account sets one. */
  const graphP = src => { const a = window.SourcesUI && SourcesUI.acct ? SourcesUI.acct("gxMs") : {}; return Object.assign({}, src, a.graphBase ? { graphBase: a.graphBase } : {}); };
  /** Save a change to task source id (marked for sending to the sync server again). */
  const saveSrc = (id, patch) => { if (!window.SourcesUI || !SourcesUI.srcSave) return; SourcesUI.srcSave(SourcesUI.srcList().map(s => (s.id === id ? Object.assign(s, patch, { sentToServer: false }) : s))); };
  const errMsg = e => String((e && (e.message || e.code)) || e || "error").slice(0, 200);
  /** Load the Planner plans the account can see for source id. */
  async function loadPlans(id) {
    const src = sources().find(s => s.id === id); const def = plannerDef(); if (!src || !def || !def.plans) return;
    W.busy.planner = true; refresh();
    try { const o = graphOpts(); const plans = await def.plans(graphP(src), o); W.planner[id] = Object.assign({}, W.planner[id], { plans }); if (src.planId) await loadBuckets(id, src.planId, true); say("planner", plans.length ? "" : IT("plNoPlans", "No Planner plans found for this account."), plans.length ? "" : "err"); }
    catch (e) { say("planner", IT("plErr", "Microsoft Planner reported a problem: {msg}", { msg: errMsg(e) }), "err"); }
    finally { W.busy.planner = false; refresh(); }
  }
  /** Load a plan's buckets for source id (quiet: no status message). */
  async function loadBuckets(id, planId, quiet) {
    const src = sources().find(s => s.id === id); const def = plannerDef(); if (!src || !def || !def.buckets || !planId) return;
    try { const buckets = await def.buckets(graphP(src), planId, graphOpts()); W.planner[id] = Object.assign({}, W.planner[id], { buckets, bucketsFor: planId }); }
    catch (e) { if (!quiet) say("planner", IT("plErr", "Microsoft Planner reported a problem: {msg}", { msg: errMsg(e) }), "err"); }
    refresh();
  }
  W.loadPlans = loadPlans; W.loadBuckets = loadBuckets;
  /** Settings → Integrations → Microsoft Planner: the default plan and bucket per Planner source. */
  function plannerHTML() {
    const list = sources().filter(s => s.type === "planner");
    if (!list.length) return `<p class="muted">${esc(IT("plNone", "Add a Microsoft Planner source above (Task sources) to choose where new tasks go."))}</p>`;
    return `<p class="muted w6d-note">${esc(IT("plNote", "Pick a plan (and bucket) for each Planner source. Tasks you add to the source's project in Trellis are then created in that plan, and tasks you delete are deleted in Planner; edits and completions already flow both ways."))}</p>` + list.map(s => {
      const st = W.planner[s.id] || {}; const plans = st.plans || (s.planId ? [{ id: s.planId, title: s.planTitle || s.planId }] : []);
      const buckets = st.bucketsFor === s.planId && st.buckets ? st.buckets : (s.bucketId ? [{ id: s.bucketId, name: s.bucketName || s.bucketId }] : []);
      return `<div class="card w6d-pl" data-src="${esc(s.id)}"><div class="hstack"><b>${esc(s.projectName || "Microsoft Planner")}</b><span class="sp"></span><button type="button" class="btn sm" data-act="w6d-pl-load" data-v="${esc(s.id)}" ${W.busy.planner ? "disabled" : ""}>${esc(W.busy.planner ? IT("plLoading", "Loading…") : IT("plLoad", "Load plans"))}</button></div>
        <div class="fl-grid"><label>${esc(IT("plPlan", "Plan for new tasks"))}<select class="ctl" data-act-change="w6d-pl-plan" data-v="${esc(s.id)}"><option value="">${esc(IT("plNoPlan", "None: new tasks stay in Trellis"))}</option>${plans.map(p => `<option value="${esc(p.id)}" ${p.id === s.planId ? "selected" : ""}>${esc(p.title)}</option>`).join("")}</select></label>
        <label>${esc(IT("plBucket", "Bucket"))}<select class="ctl" data-act-change="w6d-pl-bucket" data-v="${esc(s.id)}" ${s.planId ? "" : "disabled"}><option value="">${esc(IT("plAnyBucket", "Planner's default bucket"))}</option>${buckets.map(b => `<option value="${esc(b.id)}" ${b.id === s.bucketId ? "selected" : ""}>${esc(b.name)}</option>`).join("")}</select></label></div>
        ${s.planId ? `<p class="muted w6d-small">${esc(IT("plOn", "Two-way: new and deleted tasks in “{project}” go to Planner on the next sync.", { project: s.projectName || "Microsoft Planner" }))}</p>` : ""}</div>`;
    }).join("") + msgHTML("planner");
  }
  cat("w6d-planner", "integrations");
  SETTINGS_SECTIONS.push({ id: "w6d-planner", title: () => IT("plTitle", "Microsoft Planner: new tasks"), html: plannerHTML });
  entryLayers(SETTINGS_SECTIONS.find(x => x.id === "w6d-planner"), "settings:w6d-planner.")("html");
  ACT["w6d-pl-load"] = el => loadPlans(el.dataset.v);
  ACT["w6d-pl-plan"] = el => {
    const id = el.dataset.v; const st = W.planner[id] || {}; const p = (st.plans || []).find(x => x.id === el.value);
    // Creating tasks there is a write to Planner, so the source's write-back switch turns on with it.
    saveSrc(id, el.value ? { planId: el.value, planTitle: p ? p.title : "", bucketId: "", bucketName: "", writeBack: true } : { planId: "", planTitle: "", bucketId: "", bucketName: "" });
    if (el.value) loadBuckets(id, el.value); else refresh();
  };
  ACT["w6d-pl-bucket"] = el => { const id = el.dataset.v; const st = W.planner[id] || {}; const b = (st.buckets || []).find(x => x.id === el.value); saveSrc(id, { bucketId: el.value, bucketName: b ? b.name : "" }); refresh(); };

  addStyle(`
    .w6d-pl{padding:10px;margin:8px 0}.w6d-pl select{max-width:100%}.w6d-small{font-size:12px}
  `);
})();
