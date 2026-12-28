/* Fixture for app/test/html-tag.smoke.js (HT-22): js/notes/docs-publish-ui.js exactly as it was before its markup moved
 * to the html tag (hand-escaped template literals), run in the same page after the current file to require the same
 * markup. Never loaded by the app. The original header follows. */
/* Publish to the web, the dialogs (prefix dxp, strings dx.pub.*): the Share dialog (Publish / Update / Unpublish / New link,
 * the public address with Copy, page or whiteboard, the published view's options through js/notes/docs-publish-talk.js), the
 * "What do you want to share?" chooser of project and saved-filter headers, "Export as standalone HTML" (rendered by
 * lib/doc-render.js) and Settings → Published to the web (list, copy, open, unpublish, fetch form answers). Building the
 * copies, publishing, the auto-update of published items and the form answers stay at start-up in js/notes/docs-publish.js
 * (DocsPublish / DXP), which loads lib/doc-render.js and this file as the Lazy group "publish" (Features → Publishing,
 * featPublish) on first use. Sets DXP.open, draw, htmlOf, exportHTML and pubsSection.
 * Registers: ACT dxp-open, dxp-mode, dxp-publish, dxp-update, dxp-rotate, dxp-unpublish, dxp-copy, dxp-html, dxp-html-page,
 * dxp-share-view, dxp-load, dxp-un-id, dxp-pull, dxp-alias (a custom address, round 10: server/src/publish.js setAlias); a
 * style sheet. The "People with access" box of a shared space's page (js/spaces/share-ui.js) is filled after each draw. Lazy (not at start-up).
 * Tests: test/docs-publish.smoke.js (DXP-xx), test/r10.smoke.js, test/pages-parity.smoke.js, test/spaces-r3.smoke.js,
 * test/features.smoke.js. */
"use strict";
(() => {
  if (!globalThis.document) return;
  const W = DocsPublish;
  const { IT, esc, $1 } = DX;
  const R = TrellisDocRender;
  const { docFor, mine, list, listAll, publish, unpublish, rotate, pullAnswers, call, spaceOf, mayPublish, e2eSpace, personalViewInSpace, encOn, hasBoard, spaceName, PKEY } = W;
  /* ---------- standalone HTML ---------- */
  function htmlOf(ref) {
    const d = docFor(ref); if (!d) return "";
    const body = d.kind === "page" ? (d.doc.board ? R.board(d.doc.board, d.title) : "") + R.render(d.doc.md, { images: d.doc.images }) : d.kind === "view" ? R.table(d.doc) : R.render(d.doc.desc || "") + R.table({ columns: [IT("pub.colField", "Field"), IT("pub.colType", "Type")], rows: d.doc.fields.map(f => [f.label, f.type]) });
    return R.page({ title: d.title, bodyHTML: body, lang: (document.documentElement.lang || "en"), footer: IT("pub.footer", "Exported from Trellis on {date}", { date: new Date().toLocaleDateString() }) });
  }
  /** Save a reference as a standalone HTML file (the same page the server would serve). @returns {string|null} the HTML */
  function exportHTML(ref) { const h = htmlOf(ref); if (!h) return null; const d = docFor(ref); DX.deliver(DX.safeName(d.title) + ".html", h, "text/html"); return h; }

  /* ---------- UI ---------- */
  const EXP = [["", "Never"], ["1", "In 1 day"], ["7", "In 7 days"], ["30", "In 30 days"]];
  const UI = { ref: null, busy: false, err: "", confirm: false, ok: false };
  /** The Share dialog: Publish / Update / Unpublish / New address, the address with Copy, what to share (page or board), the published view's options and the HTML export. */
  function dialogHTML(srv) {
    const d = docFor(UI.ref); if (!d) return "";
    const cur = mine()[UI.ref]; const isPage = d.kind === "page";
    let h = `<div class="dxp"><h2>${esc(IT("pub.title", "Share “{name}”", { name: d.title }))}</h2>`;
    const [rk, rid] = String(UI.ref).split(":");
    if ((rk === "page" || rk === "board") && hasBoard(rid)) h += `<div class="seg dxp-mode" role="group" aria-label="${esc(IT("pub.mode", "What to share"))}"><button type="button" class="${rk === "page" ? "on" : ""}" data-act="dxp-mode" data-v="page:${esc(rid)}" aria-pressed="${rk === "page"}">${esc(LX("afp.page", "Page"))}</button><button type="button" class="${rk === "board" ? "on" : ""}" data-act="dxp-mode" data-v="board:${esc(rid)}" aria-pressed="${rk === "board"}">${esc(IT("pub.mBoard", "Edgeless"))}</button></div>`;
    const sws = spaceOf(UI.ref);
    if (sws && !mayPublish(UI.ref)) {
      h += `<p class="sub dxp-admins" role="note">${esc(IT("pub.spaceAdmins", "Only admins of {space} can publish its items.", { space: spaceName(sws) }))}</p>`;
    } else if (personalViewInSpace(UI.ref)) {
      h += `<p class="sub dxp-admins" role="note">${esc(IT("pub.personalOnly", "Saved filters publish your personal tasks only. Open a personal workspace to publish or update this view."))}</p>`;
    } else if (!srv && !sws) {
      h += `<p class="sub">${esc(IT("pub.needServer", "Publishing to the web needs your own Trellis Sync server (Settings → Sync). Without one you can save a standalone web page and share the file."))}</p>`;
    } else if (cur) {
      h += `<p class="sub">${esc(e2eSpace(UI.ref) ? IT("pub.e2eManual", "Anyone with the link can see this copy. This item is in an end-to-end encrypted space, so changes are not published automatically: use Update now.") : IT("pub.isLive", "Anyone with the link can see this {kind}. Changes you make here are published automatically.", { kind: d.kind === "form" ? IT("pub.kForm", "form") : d.kind === "view" ? IT("pub.kView", "view") : IT("pub.kPage", "page") }))}</p>`
        + `<div class="hstack dxp-link"><input class="ctl dxp-url" readonly value="${esc(cur.url)}" aria-label="${esc(IT("pub.link", "Public link"))}"><button type="button" class="btn sm" data-act="dxp-copy">${ic("copy")}${esc(IT("pub.copy", "Copy link"))}</button><a class="btn sm" href="${esc(cur.url)}" target="_blank" rel="noopener noreferrer">${esc(IT("pub.open", "Open"))}</a></div>`
        + aliasHTML(cur)
        + `<div class="hstack dxp-acts"><button type="button" class="btn sm" data-act="dxp-update">${esc(IT("pub.update", "Update now"))}</button><button type="button" class="btn sm" data-act="dxp-rotate">${esc(IT("pub.rotate", "New link"))}</button><button type="button" class="btn sm ${UI.confirm ? "danger" : ""}" data-act="dxp-unpublish">${esc(UI.confirm ? IT("pub.confirmUn", "Confirm unpublish") : IT("pub.unpublish", "Unpublish"))}</button></div>`;
    } else {
      h += `<p class="sub">${esc(IT("pub.what", "Publishing puts a read-only copy of this {kind} on your Trellis Sync server at a link nobody can guess. Only this item is shared: not its sub-pages, linked views or other records.", { kind: d.kind === "form" ? IT("pub.kForm", "form") : d.kind === "view" ? IT("pub.kView", "view") : IT("pub.kPage", "page") }))}</p>`
        + `<label class="lbl">${esc(IT("pub.expires", "Link expires"))}<select class="ctl" id="dxp-exp">${EXP.map(([v, l]) => `<option value="${v}">${esc(IT("pub.exp" + (v || "0"), l))}</option>`).join("")}</select></label>`
        + (e2eSpace(UI.ref) ? `<label class="switch dxp-warn" data-dxp-e2e><input type="checkbox" id="dxp-ack"><span><b>${esc(IT("pub.e2eWarn", "This shared space is end-to-end encrypted."))}</b> ${esc(IT("pub.e2eWarn2", "Publishing uploads a readable copy of this item to the space's server: the server and anyone with the link can read it. It is not updated automatically. Everything else in the space stays sealed."))}</span></label>` : encOn() ? `<label class="switch dxp-warn"><input type="checkbox" id="dxp-ack"><span><b>${esc(IT("pub.encWarn", "Your library is end-to-end encrypted."))}</b> ${esc(IT("pub.encWarn2", "Publishing uploads a separate, unencrypted copy of this item only. Your sync server can read that copy, and so can anyone with the link. Everything else stays encrypted."))}</span></label>` : "")
        + `<div class="row-btns"><button type="button" class="btn primary" data-act="dxp-publish" ${UI.busy ? "disabled" : ""}>${ic("link")}${esc(IT("pub.publish", "Publish to the web"))}</button></div>`;
    }
    if (UI.err) h += `<p class="afa-err" role="alert">${esc(UI.err)}</p>`;
    if (d.kind === "view" && (srv || sws) && mayPublish(UI.ref)) h += `<div class="dxp-talk" data-dxp-talk="${esc(UI.ref)}"></div>`;
    if (isPage && sws && !e2eSpace(UI.ref)) h += `<div class="dxp-people" data-dxp-people="${esc(rid)}" data-ws="${esc(sws)}"></div>`; // round 10: people with access (js/spaces/share-ui.js)
    if (isPage || d.kind === "view") h += `<div class="dxp-exp"><button type="button" class="btn sm" data-act="dxp-html">${ic("copy")}${esc(IT("pub.html", "Export as standalone HTML"))}</button></div>`;
    return h + `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div></div>`;
  }
  /** A custom address under the random link (round 10, FULL-APPFLOWY 130): host/p/<alias>, unique on the server. */
  function aliasHTML(cur) {
    const host = String(cur.url || "").replace(/\/p\/[^/]*$/, "/p/");
    return `<div class="hstack dxp-alias"><label class="lbl">${esc(LX("r10c.aliasLbl", "Custom address"))}<span class="hstack"><span class="muted mono">${esc(host)}</span><input class="ctl mono" id="dxp-alias" maxlength="60" value="${esc(cur.alias || "")}" placeholder="team-plan" aria-label="${esc(LX("r10c.aliasLbl", "Custom address"))}" autocapitalize="none" spellcheck="false"></span></label><button type="button" class="btn sm" data-act="dxp-alias">${esc(LX("r10c.aliasSave", "Save address"))}</button>${cur.aliasUrl ? `<a class="btn sm" href="${esc(cur.aliasUrl)}" target="_blank" rel="noopener noreferrer">${esc(IT("pub.open", "Open"))}</a>` : ""}</div><p class="sub">${esc(LX("r10c.aliasHelp", "Lower-case letters, digits and hyphens. Anyone can guess a readable address; the random link keeps working."))}</p>`;
  }
  /** Redraw the Share dialog (opening it if needed). */
  async function draw() {
    const srv = await DX.server(); const box = $1("#modalWrap .dxp"); if (box) box.outerHTML = dialogHTML(srv); else openModal(dialogHTML(srv));
    if ($1("#modalWrap [data-dxp-talk]")) lzJS("notes/docs-publish-talk").then(() => W.talk.fill(), () => {});
    if ($1("#modalWrap [data-dxp-people]")) lzJS("spaces/share-ui").then(() => globalThis.TrellisShareUI.fill(), () => {}); // round 10: per-page sharing
  }
  /** Open the Share dialog for a reference (loading what is already published when a server or space allows it). */
  async function open(ref) {
    UI.ref = ref; UI.err = ""; UI.confirm = false; const ws = spaceOf(ref);
    if (ws ? mayPublish(ref) : await DX.server()) { try { await list(ws); } catch (e) { UI.err = e.message; } }
    await draw();
  }
  /** Run a dialog action with the busy flag set, turning an error into the dialog's message, then redraw. */
  const guard = async fn => { UI.busy = true; UI.err = ""; try { await fn(); } catch (e) { UI.err = e.noServer ? e.message : IT("pub.err", "That didn't work: {msg}", { msg: e.message }); } UI.busy = false; await draw(); };
  ACT["dxp-open"] = (el, e, c) => { closeModal(); open(c.v); };
  ACT["dxp-mode"] = (el, e, c) => { UI.ref = c.v; UI.err = ""; UI.confirm = false; draw(); };
  ACT["dxp-publish"] = () => {
    if ((encOn() || e2eSpace(UI.ref)) && !($1("#dxp-ack") || {}).checked) { UI.err = IT("pub.ackNeeded", "Tick the box to confirm you want an unencrypted copy on the server."); draw(); return; }
    const days = +(($1("#dxp-exp") || {}).value || 0);
    guard(async () => { await publish(UI.ref, days ? { expiresAt: Date.now() + days * 864e5 } : {}); toast(IT("pub.done1", "Published. Copy the link to share it.")); });
  };
  ACT["dxp-update"] = () => guard(async () => { await publish(UI.ref); toast(IT("pub.updated", "The published copy is up to date.")); });
  ACT["dxp-rotate"] = () => guard(async () => { await rotate(UI.ref); toast(IT("pub.rotated", "Made a new link. The old one no longer works.")); });
  ACT["dxp-unpublish"] = () => { if (!UI.confirm) { UI.confirm = true; draw(); return; } UI.confirm = false; guard(async () => { await unpublish(UI.ref); toast(IT("pub.unpublished", "Unpublished. The link no longer works.")); }); };
  ACT["dxp-alias"] = () => {
    const cur = mine()[UI.ref]; if (!cur) return; const v = String(($1("#dxp-alias") || {}).value || "").trim().toLowerCase();
    guard(async () => { await call("PUT", "/v1/publish/" + cur.id, { alias: v || null }, cur.ws || null); await list(cur.ws || null); toast(v ? LX("r10c.aliasDone", "The page is now also at its custom address.") : LX("r10c.aliasOff", "Custom address removed.")); });
  };
  ACT["dxp-copy"] = () => { const cur = mine()[UI.ref]; if (cur) DX.copy(cur.url, IT("pub.copied", "Link copied")); };
  ACT["dxp-html"] = () => { exportHTML(UI.ref); };
  ACT["dxp-html-page"] = (el, e, c) => { closeModal(); exportHTML("page:" + c.v); };
  ACT["dxp-share-view"] = (el, e, c) => {
    const [kind, id] = c.v.split(":");
    openModal(`<h2>${esc(IT("pub.shareWhat", "What do you want to share?"))}</h2><div class="stack afp-menu"><button type="button" class="choice afp-mi" data-act="dxp-open" data-v="view:${esc(kind)}:${esc(id)}">${ic("table")}<b>${esc(IT("pub.shareView", "This view as a public page"))}</b></button>${kind === "project" ? `<button type="button" class="choice afp-mi" data-act="dxp-open" data-v="form:${esc(id)}">${ic("form")}<b>${esc(IT("pub.shareForm", "An intake form: answers arrive in the Inbox"))}</b></button>` : ""}</div><div class="row-btns"><button class="btn" data-act="close-modal">${esc(IT("close", "Close"))}</button></div>`);
  };
  /** Settings → Published to the web: the intro, then the list (once asked for) or the button that fetches it. */
  W.pubsSection = () => `<p class="muted">${esc(IT("pub.setSub", "Pages, views and forms you published on your Trellis Sync server. Unpublishing stops a link at once."))}</p><div id="dxp-list" class="stack">${pubs ? pubsHTML() : `<button type="button" class="btn sm" data-act="dxp-load">${esc(IT("pub.load", "Show published items"))}</button>`}</div>`;
  /* The list lives in `pubs` (null: not asked yet), so a re-render of Settings while it loads (the sync status arriving
     just after Settings opens) keeps the answer: the section draws it from here, and the reply fills the current box. */
  let pubs = null;
  /** Settings → Published to the web: everything this device published, each with its address and Unpublish. */
  const pubsHTML = () => {
    if (pubs === "loading") return `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
    if (pubs && pubs.error) return `<p class="muted">${esc(pubs.error)}</p>`;
    const items = pubs || [];
    return items.length ? items.map(x => `<div class="dxp-row"><span class="dxp-rt"><b>${esc(x.title)}</b><span class="muted">${esc(IT("pub.k_" + x.kind, x.kind))} · ${esc(IT("pub.viewsN", "{count, plural, one {# view} other {# views}}", { count: x.views || 0 }))}${x.expiresAt ? " · " + esc(IT("pub.expOn", "expires {date}", { date: new Date(x.expiresAt).toLocaleDateString() })) : ""}${x.pending ? " · " + esc(IT("pub.pendingN", "{count, plural, one {# answer waiting} other {# answers waiting}}", { count: x.pending })) : ""}</span></span><a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(IT("pub.open", "Open"))}</a><button type="button" class="btn sm" data-act="dxp-un-id" data-v="${esc(x.id)}"${x.ws ? ` data-ws="${esc(x.ws)}"` : ""}>${esc(IT("pub.unpublish", "Unpublish"))}</button></div>`).join("") + `<button type="button" class="btn sm" data-act="dxp-pull">${esc(IT("pub.pull", "Fetch form answers"))}</button>` : `<p class="muted">${esc(IT("pub.none", "Nothing is published."))}</p>`;
  };
  ACT["dxp-load"] = async () => {
    if (pubs === "loading") return;
    pubs = "loading"; const fill = () => { const box = $1("#dxp-list"); if (box) box.innerHTML = pubsHTML(); }; fill();
    try { pubs = await listAll(); } catch (e) { pubs = { error: e.message }; }
    fill();
  };
  ACT["dxp-un-id"] = async (el, e, c) => { if (!el.dataset.confirm) { el.dataset.confirm = "1"; el.textContent = IT("pub.confirmUn", "Confirm unpublish"); return; } try { await call("DELETE", "/v1/publish/" + c.v, undefined, el.dataset.ws || null); const m = mine(); Object.keys(m).forEach(k => { if (m[k].id === c.v) delete m[k]; }); DX.sl(PKEY, m); } catch (x) { toast(x.message); } ACT["dxp-load"](); };
  ACT["dxp-pull"] = async () => { try { const n = await pullAnswers(); if (!n) toast(IT("pub.noAnswers", "No new form answers.")); } catch (x) { toast(x.message); } };

  addStyle(`
  .dxp-link{flex-wrap:nowrap}.dxp-url{flex:1;min-width:0;font-family:var(--f-mono);font-size:12px}
  .dxp-acts{flex-wrap:wrap;margin-top:8px}.dxp-warn{border:1px solid var(--warn);border-radius:8px;padding:8px 10px;margin:8px 0}
  .dxp-exp{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}
  .dxp-row{display:flex;gap:8px;align-items:center;padding:6px 8px;border:1px solid var(--line);border-radius:8px;flex-wrap:wrap}.dxp-rt{flex:1;min-width:0;display:flex;flex-direction:column}
  @media (max-width:520px){.dxp-link{flex-wrap:wrap}}
  `);
  Object.assign(W, { open, draw, htmlOf, exportHTML });
})();
