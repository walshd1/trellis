/* Published views: layout, visitor votes and comments, and moderation (prefix dxpt, strings dx.pubt.*; FULL-PLANE 48).
 * Loaded on first use by js/notes/docs-publish.js when the Share dialog shows a view. The owner picks the public page's
 * layout (table, list or kanban grouped by state) and whether visitors may vote and comment (off by default; "approve
 * first" holds new comments until shown). The choice is kept on the project (or saved filter) as `pubView` {layout, votes,
 * comments, approve} (synced with the record) and travels in the published copy (doc.layout / doc.interact); the server
 * (server/src/publish.js "Visitor votes and comments") enforces it. Moderation: the comments the server holds for the
 * view, each with Show / Hide / Delete, and the vote count per item.
 * Row keys (security review v80): the published copy names rows by HMAC-SHA-256(salt, task id) (16 base64url characters), the
 * salt made per publication and kept with it in "dxp-pubs-v1" on the publishing device, so the public page never shows task ids;
 * moderation maps the keys back through the view's current tasks.
 * API: DXP.talk = {fill(), keys(ids, salt), salt(), test}. Tests: test/docs-publish.smoke.js (PGS-48*). */
"use strict";
(() => {
  const P = DocsPublish; const { IT, esc } = DX;
  const T = (k, fb, v) => IT("pubt." + k, fb, v);
  const W = { test: {} };
  /** The project or saved filter a published view reference ("view:project:<id>" / "view:filter:<id>") points at, or null. */
  const objOf = ref => { const [, kind, id] = String(ref).split(":"); return kind === "project" ? S.projects[id] : kind === "filter" ? (S.settings.filters || []).find(f => f.id === id) : null; };
  const talk = {}; // ref → {comments, votes, map} | "loading" | {error}
  const b64u = a => btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, "");
  const salt = () => b64u(crypto.getRandomValues(new Uint8Array(18)));
  /** Row keys for a published view: HMAC-SHA-256 of each task id with the publication's salt, base64url (the public page never shows task ids). @param {string[]} ids @param {string} s @returns {Promise<string[]>} */
  async function keys(ids, s) {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(s), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return Promise.all(ids.map(async id => b64u(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(String(id))))).slice(0, 16)));
  }
  /** The published view's part of the Share dialog: layout, visitor votes and comments (approve first), and moderation of the comments the server holds (Show / Hide / Delete) with the vote counts. */
  function html(ref) {
    const o = objOf(ref); if (!o) return ""; const pv = o.pubView || {}; const d = P.docFor(ref); const lay = (d && d.doc.layout) || "table";
    const cur = P.mine()[ref]; const sw = (k, l) => `<label class="switch"><input type="checkbox" data-act-change="dxpt-opt" data-k="${k}" data-v="${esc(ref)}" ${pv[k] ? "checked" : ""}><span>${esc(l)}</span></label>`;
    let h = `<h3>${esc(T("title", "Public page"))}</h3><label class="lbl">${esc(LX("vx.layout", "Layout"))}<select class="ctl sm" data-act-change="dxpt-opt" data-k="layout" data-v="${esc(ref)}">${[["table", LX("ix.lit.table", "Table")], ["list", LX("ix.lit.list", "List")], ["kanban", LX("ix.lit.kanban", "Kanban")]].map(([v, l]) => `<option value="${v}" ${lay === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`
      + sw("votes", T("votes", "Visitors can vote")) + sw("comments", T("comments", "Visitors can comment")) + (pv.comments ? sw("approve", T("approve", "Approve comments before they show")) : "")
      + `<p class="muted dxp-small">${esc(T("help", "No account needed; votes and comments are limited per visitor."))}</p>`;
    if (cur && (pv.comments || pv.votes)) {
      const t = talk[ref];
      if (!t) h += `<button type="button" class="btn sm" data-act="dxpt-load" data-v="${esc(ref)}">${esc(T("load", "Show visitor comments"))}</button>`;
      else if (t === "loading") h += `<p class="muted" role="status">${esc(LX("dx.hist.loading", "Loading…"))}</p>`;
      else if (t.error) h += `<p class="muted" role="alert">${esc(t.error)}</p>`;
      else {
        const name = k => ((S.tasks[(t.map || {})[k] || k] || {}).title || k);
        if (t.heldFull) h += `<p class="afa-err" role="alert">${esc(T("heldFull", "Many comments are waiting for your approval: new ones are refused until you show or delete some."))}</p>`;
        const votes = Object.entries(t.votes || {}).sort((a, b) => b[1] - a[1]).slice(0, 10);
        if (votes.length) h += `<ul class="dxpt-votes">${votes.map(([k, n]) => `<li><b class="mono">▲ ${n}</b> ${esc(name(k))}</li>`).join("")}</ul>`;
        const cs = (t.comments || []).slice().sort((a, b) => b.at - a.at);
        h += cs.length ? `<div class="stack dxpt-list">${cs.map(c => `<div class="dxpt-c ${c.st !== "shown" ? "off" : ""}" data-dxpt-c="${esc(c.id)}"><div class="hstack"><b>${esc(c.name || LX("dx.cm.someone", "Someone"))}</b><span class="muted dxp-small">${esc(name(c.k))} · ${esc(new Date(c.at).toLocaleString())}</span>${c.st === "held" ? `<span class="chip warnchip">${esc(T("held", "Waiting for approval"))}</span>` : c.st === "hidden" ? `<span class="chip">${esc(T("hidden", "Hidden"))}</span>` : ""}</div><p class="dxpt-txt">${esc(c.text)}</p><div class="hstack">${c.st === "shown" ? `<button type="button" class="btn sm" data-act="dxpt-mod" data-op="hide" data-id="${esc(c.id)}" data-v="${esc(ref)}">${esc(LX("alerts.hide", "Hide"))}</button>` : `<button type="button" class="btn sm" data-act="dxpt-mod" data-op="show" data-id="${esc(c.id)}" data-v="${esc(ref)}">${esc(LX("alerts.show", "Show"))}</button>`}<button type="button" class="btn sm" data-act="dxpt-mod" data-op="delete" data-id="${esc(c.id)}" data-v="${esc(ref)}">${esc(LX("dx.cm.delete", "Delete"))}</button></div></div>`).join("")}</div>` : `<p class="muted">${esc(T("none", "No visitor comments yet."))}</p>`;
      }
    }
    return h;
  }
  function fill() { document.querySelectorAll("#modalWrap [data-dxp-talk]").forEach(b => { b.innerHTML = html(b.dataset.dxpTalk); }); }
  /** Fetch the comments and votes visitors left on a published view from the server, then redraw the dialog. */
  async function load(ref) {
    const cur = P.mine()[ref]; if (!cur) return; talk[ref] = "loading"; fill();
    try { const t = await P.call("GET", `/v1/publish/${cur.id}/talk`, undefined, cur.ws || null); const d = P.docFor(ref); const ids = (d && d.doc.keys) || []; const ks = cur.salt ? await keys(ids, cur.salt) : ids; t.map = {}; ks.forEach((k, i) => { t.map[k] = ids[i]; }); talk[ref] = t; } catch (e) { talk[ref] = { error: e.message }; }
    fill(); return talk[ref];
  }
  ACT["dxpt-opt"] = async el => {
    const ref = el.dataset.v; const o = objOf(ref); if (!o) return; const k = el.dataset.k;
    const pv = Object.assign({}, o.pubView); pv[k] = k === "layout" ? el.value : !!el.checked; if (!pv.comments) delete pv.approve;
    o.pubView = pv; if (String(ref).split(":")[1] === "project") saveProject(o); else saveSettings();
    fill();
    if (P.mine()[ref]) { try { await P.publish(ref); W.test.published = (W.test.published || 0) + 1; } catch (e) { toast(e.message); } fill(); }
  };
  ACT["dxpt-load"] = el => { load(el.dataset.v); };
  ACT["dxpt-mod"] = async el => {
    const ref = el.dataset.v; const cur = P.mine()[ref]; if (!cur) return;
    try { await P.call("POST", `/v1/publish/${cur.id}/talk`, { op: el.dataset.op, ids: [el.dataset.id] }, cur.ws || null); } catch (e) { toast(e.message); }
    load(ref);
  };
  addStyle(`.dxp-talk{margin-top:12px;border-top:1px solid var(--line);padding-top:10px;display:flex;flex-direction:column;gap:6px}.dxp-talk h3{margin:0}.dxp-small{font-size:12px}
  .dxpt-votes{margin:0;padding-left:18px;font-size:13px}.dxpt-c{border:1px solid var(--line);border-radius:8px;padding:6px 8px}.dxpt-c.off{opacity:.7}.dxpt-c .hstack{flex-wrap:wrap;gap:6px}.dxpt-txt{margin:4px 0;white-space:pre-wrap;overflow-wrap:anywhere}`);
  P.talk = Object.assign(W, { fill, load, html, keys, salt });
})();
