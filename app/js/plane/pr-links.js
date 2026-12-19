/* Plane-style importers and pull-request links, the start-up part (prefix pli, strings plx.*; split out of js/plane/importers.js
 * for the start-up weight). Loads at start-up (an index.html script, at importers.js's old place).
 * Keeps what other start-up code and synced data need: the "Jira, Linear or Asana" card on Settings → Import (its file input is a
 * Lazy.act stub), the Pull requests section of project settings (P.psSections, in its old order) with its field actions, the
 * task drawer's Pull requests chips, the token (sealed in TrellisVault) and last-run helpers (Plane._pr, which importers.js uses),
 * the styles, and the one-minute timer, which loads the group only once a project has a repository and a token.
 * Registers the Lazy group "planeimport" (js/plane/importers.js: the Jira / Linear / Asana parsers, the mapping wizard and the
 * pull-request fetch and linking; no switch, loaded on first use); ACT stubs pli-file, pli-map, pli-name, pli-cancel, pli-go,
 * pli-pr-run. Registers: AFTER, DRAWER_SECTIONS, ACT pli-pr, pli-pr-map, pli-tok.
 * Tests: test/plane-b.smoke.js (PLB-9x), test/tracker-importers.test.js (the pure part, in Node). */
"use strict";
if (globalThis.document) (() => {
  const SJ = TrellisSyncMerge.safeJSON; // safe JSON (lib/sync-merge.js)
  const { list: LST } = SJ;
  const T = LXP("plx.");
  const P = Plane;
  Lazy.group("planeimport", { files: ["js/plane/importers.js"], kb: 24, area: "plane" });
  Lazy.act("planeimport", "pli-file", "pli-map", "pli-name", "pli-cancel", "pli-go", "pli-pr-run");
  /** Entry point on Settings → Import, beside the other importers. */
  AFTER.push(() => {
    const anchor = document.querySelector('input[type=file][data-do="imp-generic"]'); if (!anchor || document.querySelector("[data-pli-entry]")) return;
    const card = anchor.closest(".fl-card, .card, section, .fl-row, div");
    (card || anchor).insertAdjacentHTML("afterend", `<div class="card pli-entry" data-pli-entry><b>${esc(T("planeImport", "Jira, Linear or Asana"))}</b><p class="muted pl-small">${esc(T("planeImportSub", "A CSV or JSON export becomes a project with workflow states. You map statuses, priorities, labels and people before anything is added."))}</p><label class="btn sm">${ic("import") || ic("archive")}${esc(T("chooseFile", "Choose a file"))}<input type="file" accept=".csv,.json,text/csv,application/json" data-act-change="pli-file" hidden></label></div>`);
  });

  /* the token is sealed in the vault (js/security/secrets-and-allowlists.js, "plx:<project>"), never plain localStorage */
  const tokKey = pid => "plx:" + pid;
  /** The project's pull-request token: from the vault, or a plain copy an older version left (moved into the vault on read). */
  const getTok = pid => {
    const V = window.TrellisVault; const v = V && V.peek(tokKey(pid)); if (v) return v;
    let old = ""; try { old = localStorage.getItem("trellis-plx-pr-token:" + pid) || ""; if (old && V) { V.set(tokKey(pid), old); localStorage.removeItem("trellis-plx-pr-token:" + pid); } } catch (e) { /* no storage */ }
    return old;
  };
  P.psSections = P.psSections || [];
  P.psSections.push(p => {
    const c = p.prLink || { provider: "github", repo: "", base: "", map: {} }; const stl = P.projectStates(p.id);
    const stOpts = cur => `<option value="">${esc(T("noChange", "Don't change"))}</option>${(stl ? P.sortStates(stl) : []).map(s => `<option value="${esc(s.id)}" ${cur === s.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}`;
    return `<section class="pli-pr"><h3>${esc(T("pullRequests", "Pull requests"))}</h3><p class="muted pl-small">${esc(T("prSub", "A pull request (GitHub) or merge request (GitLab) that names an item, like {key}-12, in its title, description or branch is linked to it, and its state can move the item.", { key: p.identifier || "KEY" }))}</p>
      ${p.identifier ? "" : `<p class="pl-err">${esc(T("needIdent", "Give the project an identifier (Edit project) first."))}</p>`}
      <div class="pl-2col"><label>${esc(T("provider", "Service"))}<select class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="provider"><option value="github" ${c.provider === "github" ? "selected" : ""}>GitHub</option><option value="gitlab" ${c.provider === "gitlab" ? "selected" : ""}>GitLab</option></select></label>
      <label>${esc(T("repo", "Repository (owner/name or group/project)"))}<input class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="repo" value="${esc(c.repo)}"></label></div>
      <div class="pl-2col"><label>${esc(T("server", "Server address (self-hosted)"))}<input class="ctl sm" data-act-change="pli-pr" data-pid="${esc(p.id)}" data-k="base" value="${esc(c.base || "")}" placeholder="https://api.github.com"></label>
      <label>${esc(T("token", "Access token (kept on this device)"))}<input class="ctl sm" type="password" data-act-change="pli-tok" data-pid="${esc(p.id)}" value="${esc(getTok(p.id))}" autocomplete="off"></label></div>
      ${stl ? `<div class="pli-map">${[["open", T("pr.open", "Opened")], ["merged", T("pr.merged", "Merged")], ["closed", T("pr.closed", "Closed")]].map(([k, l]) => `<label class="lbl">${esc(l)} → <select class="ctl sm" data-act-change="pli-pr-map" data-pid="${esc(p.id)}" data-k="${k}">${stOpts((c.map || {})[k] || "")}</select></label>`).join("")}</div>` : `<p class="muted pl-small">${esc(T("prNoStates", "Turn on workflow states to move items when a pull request changes."))}</p>`}
      <button class="btn sm" data-act="pli-pr-run" data-pid="${esc(p.id)}">${esc(T("linkNow", "Link pull requests now"))}</button>${(l => (l ? `<p class="muted pl-small pli-last" role="status">${esc(T("prLast", "Checked {when}: {n} pull requests.", { when: new Date(l.at).toLocaleString(), n: l.prs }))}${l.err ? ` <span class="pl-err">${esc(l.err)}</span>` : ""}</p>` : `<p class="muted pl-small">${esc(T("prAuto", "Checked again every 15 minutes while Trellis is open."))}</p>`))(getLast(p.id))}</section>`;
  });
  const prCfg = p => (p.prLink = Object.assign({ provider: "github", repo: "", base: "", map: {} }, p.prLink));

  /* the last run per project (this device), shown in project settings; every 15 minutes while the app is open */
  const lastKey = pid => "trellis-plx-pr-last:" + pid;
  const getLast = pid => { try { return SJ.or(localStorage.getItem(lastKey(pid)), null); } catch (e) { return null; } };
  const setLast = (pid, v) => { try { localStorage.setItem(lastKey(pid), JSON.stringify(v)); } catch (e) { /* storage blocked */ } };

  // The timer loads the importer group only once some active project has a repository and a token (PLI.autoRun links them).
  setInterval(() => {
    if (!S.ready || document.visibilityState === "hidden" || !activeProjects().some(p => p.prLink && p.prLink.repo && getTok(p.id))) return;
    Lazy.load("planeimport").then(() => PLI.autoRun()).catch(() => {});
  }, 60000);

  Object.assign(ACT, {
    "pli-pr": el => { const p = S.projects[el.dataset.pid]; if (!p) return; prCfg(p)[el.dataset.k] = el.value.trim(); saveProject(p); },
    "pli-pr-map": el => { const p = S.projects[el.dataset.pid]; if (!p) return; const c = prCfg(p); c.map = Object.assign({}, c.map, { [el.dataset.k]: el.value || undefined }); saveProject(p); },
    "pli-tok": el => { if (!window.TrellisVault) return toast(T("noStorage", "This device can't keep the token.")); TrellisVault.set(tokKey(el.dataset.pid), el.value || null); },
  });

  DRAWER_SECTIONS.push(t => (LST(t.prs).length ? `<div class="pli-dr"><div class="section-t">${esc(T("pullRequests", "Pull requests"))}</div><div class="hstack pl-wrap">${t.prs.map(pr => `<a class="chip pli-prc pli-${esc(pr.state)}" href="${esc(/^https?:\/\//.test(pr.url) ? pr.url : "#")}" target="_blank" rel="noopener">${pr.provider === "gitlab" ? "!" : "#"}${esc(pr.number)} ${esc(pr.title.slice(0, 60))} · ${esc({ open: T("pr.open", "Opened"), merged: T("pr.merged", "Merged"), closed: T("pr.closed", "Closed") }[pr.state] || pr.state)}</a>`).join("")}</div></div>` : ""));

  addStyle(`
  .pli-wiz{display:flex;flex-direction:column;gap:10px}
  .pli-step h3{display:flex;align-items:center;gap:8px;margin:6px 0}
  .pli-n{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--accent-ink);font-size:12px}
  .pli-tb td{padding:3px 6px}
  .pli-entry{margin:10px 0;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
  .pli-map{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
  .pli-pr .pl-2col{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:8px}
  .pli-pr .pl-2col .ctl{width:100%;min-width:0;max-width:100%;box-sizing:border-box}
  .plt-type input.ctl{max-width:100%}
  .pli-merged{border-color:#8b5cf6}
  .pli-closed{opacity:.7}
  `);
  P._pr = { tokKey, getTok, getLast, setLast, prCfg }; // js/plane/importers.js
})();
