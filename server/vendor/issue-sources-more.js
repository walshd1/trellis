/* Vendored from the Trellis app (js/integrations/issue-sources-more.js) by `npm run vendor`. Do not edit here; edit the app and re-run. */
/* Trellis wave 12: more issue providers on the Sources.SOURCES contract (Super Productivity SP-D07: ClickUp, Trello as an issue
 * provider, Nextcloud Deck). Pure module (no DOM): the app installs it in the browser (js/integrations/issue-providers.js) and the sync server
 * vendors it (server/scripts/vendor.js) for its source runner (server/src/integrations.js, SSRF-safe fetch).
 * Clean-room, from the services' public API documentation:
 *   ClickUp API v2 (personal token in the Authorization header): GET /user, GET /team, GET /team/{id}/task?assignees[]=me,
 *     GET /list/{id} (statuses with type open / custom / done / closed), PUT /task/{id} {status}.
 *   Trello REST API 1 (API key + token, sent as the documented OAuth header): GET /members/me/cards, GET /members/me/boards,
 *     PUT /cards/{id} {dueComplete}.
 *   Nextcloud Deck REST API v1.0 (login + app password, Basic auth, OCS-APIRequest header): GET /boards, GET /boards/{id}/stacks,
 *     PUT /boards/{b}/stacks/{s}/cards/{c} (done).
 * Unverified against the real services (tests use local fakes that follow the documented shapes).
 * API: IssueSourcesMore {installSources(Sources) → added type names, TYPES, normalizeClickup, normalizeTrello, normalizeDeck}. */
"use strict";
const IssueSourcesMore = (() => {
  /** A date (ms, seconds text or ISO) as epoch ms; 0 when empty or unreadable. */
  const msOf = v => { if (v == null || v === "") return 0; if (typeof v === "number") return v; if (/^\d{10,}$/.test(String(v))) return +v; const n = Date.parse(v); return Number.isFinite(n) ? n : 0; };
  const trim = (s, n = 4000) => String(s == null ? "" : s).slice(0, n);
  const base = p => String((p && p.baseUrl) || "").trim().replace(/(?<!\/)\/+$/, "");
  const need = (cond, msg) => { if (!cond) throw { code: "tool_error", message: msg }; };
  const b64 = s => (globalThis.Buffer ? Buffer.from(String(s), "utf8").toString("base64") : btoa(unescape(encodeURIComponent(String(s)))));
  const pad = n => String(n).padStart(2, "0");
  const dayOfMs = ms => { const d = new Date(+ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const jsonH = h => Object.assign({ "Content-Type": "application/json" }, h);
  let GXR = null;
  const H = (f, url, o) => GXR.http(f, url, o);

  /* ---------- ClickUp ---------- */
  const CU = "https://api.clickup.com/api/v2";
  const cuBase = p => base(p) || CU;
  const cuH = p => ({ Accept: "application/json", Authorization: String(p.token || "") });
  const CU_PRI = { 1: 4, 2: 3, 3: 2, 4: 1 }; // urgent, high, normal, low → Trellis 4..1
  /** ClickUp tasks as source items (status type closed = done, due date, tags, list name). */
  function normalizeClickup(list) {
    return (Array.isArray(list) ? list : []).filter(t => t && t.id).map(t => {
      const type = t.status && String(t.status.type || "").toLowerCase();
      return { key: String(t.id), title: `${t.name || "Task"} (${t.custom_id || t.id})`, notes: trim(t.text_content || t.description || ""), url: t.url || `https://app.clickup.com/t/${t.id}`,
        state: type === "closed" || type === "done" ? "closed" : "open", updatedAt: msOf(t.date_updated), due: t.due_date ? dayOfMs(t.due_date) : null,
        labels: (t.tags || []).map(x => x && x.name).filter(Boolean).map(String), priority: t.priority ? CU_PRI[+t.priority.id || +t.priority.orderindex] || 0 : 0,
        list: (t.list && t.list.name) || "ClickUp", ref: { id: String(t.id), listId: t.list && t.list.id ? String(t.list.id) : "" } };
    });
  }
  /** Set a ClickUp task to its list's first closed (or done) status, or back to the first open one. */
  async function cuSetStatus(p, item, o, done) {
    need(item.ref && item.ref.listId, "This ClickUp task has no list.");
    const r = await H(o.fetch, `${cuBase(p)}/list/${encodeURIComponent(item.ref.listId)}`, { headers: cuH(p) });
    const st = ((r.json && r.json.statuses) || []).slice().sort((a, b) => (a.orderindex || 0) - (b.orderindex || 0));
    const target = done ? st.find(s => s.type === "closed") || st.find(s => s.type === "done") : st.find(s => s.type === "open") || st.find(s => s.type === "custom");
    need(target, done ? "This ClickUp list has no closed status." : "This ClickUp list has no open status.");
    await H(o.fetch, `${cuBase(p)}/task/${encodeURIComponent(item.ref.id)}`, { method: "PUT", headers: jsonH(cuH(p)), body: JSON.stringify({ status: target.status }) });
  }

  /* ---------- Trello ---------- */
  const TR = "https://api.trello.com/1";
  const trBase = p => base(p) || TR;
  /** API key + token: the key in "user" (or "KEY:TOKEN" in the token field). */
  function trCreds(p) { let key = String(p.user || "").trim(), tok = String(p.token || "").trim(); if (!key && tok.includes(":")) { const i = tok.indexOf(":"); key = tok.slice(0, i); tok = tok.slice(i + 1); } return { key, tok }; }
  const trH = p => { const c = trCreds(p); return { Accept: "application/json", Authorization: `OAuth oauth_consumer_key="${c.key}", oauth_token="${c.tok}"` }; };
  /** Trello cards as source items (dueComplete or archived = closed, labels, board name). */
  function normalizeTrello(cards, boards) {
    const bn = new Map((Array.isArray(boards) ? boards : []).map(b => [b.id, b.name]));
    return (Array.isArray(cards) ? cards : []).filter(c => c && c.id).map(c => ({
      key: String(c.id), title: c.name || "Card", notes: trim(c.desc || ""), url: c.shortUrl || c.url || "", state: c.dueComplete || c.closed ? "closed" : "open", updatedAt: msOf(c.dateLastActivity),
      due: c.due ? String(c.due).slice(0, 10) : null, labels: (c.labels || []).map(l => l && (l.name || l.color)).filter(Boolean).map(String), priority: 0,
      list: bn.get(c.idBoard) || "Trello", ref: { id: String(c.id), boardId: c.idBoard || "" } }));
  }
  /** Mark a Trello card's due date complete or not. */
  const trSet = (p, item, o, done) => H(o.fetch, `${trBase(p)}/cards/${encodeURIComponent(item.ref.id)}`, { method: "PUT", headers: jsonH(trH(p)), body: JSON.stringify({ dueComplete: !!done }) });

  /* ---------- Nextcloud Deck ---------- */
  const deckApi = p => `${base(p)}/index.php/apps/deck/api/v1.0`;
  const deckH = p => ({ Accept: "application/json", "OCS-APIRequest": "true", Authorization: "Basic " + b64(`${p.user}:${p.token}`) });
  /** Nextcloud Deck cards as source items (done or archived = closed; only cards assigned to me when me is given; board name as list). */
  function normalizeDeck(rows, b, me) {
    return (Array.isArray(rows) ? rows : []).filter(r => r && r.card && r.card.id != null).filter(r => !me || (r.card.assignedUsers || []).some(a => a && a.participant && a.participant.uid === me)).map(({ card: c, board, stack }) => ({
      key: String(c.id), title: c.title || "Card", notes: trim(c.description || ""), url: b ? `${b}/index.php/apps/deck/#/board/${board.id}/card/${c.id}` : "",
      state: c.done || c.archived ? "closed" : "open", updatedAt: c.lastModified ? +c.lastModified * 1000 : 0, due: c.duedate ? String(c.duedate).slice(0, 10) : null,
      labels: (c.labels || []).map(l => l && l.title).filter(Boolean).map(String), priority: 0, list: board.title || "Deck",
      ref: { id: c.id, boardId: board.id, stackId: stack.id, owner: (c.owner && (c.owner.uid || c.owner)) || "", title: c.title || "", description: c.description || "", duedate: c.duedate || null } }));
  }
  /** Mark a Nextcloud Deck card done or not (the card is written back with its other fields). */
  async function deckSet(p, item, o, done) {
    const r = item.ref;
    await H(o.fetch, `${deckApi(p)}/boards/${r.boardId}/stacks/${r.stackId}/cards/${r.id}`, { method: "PUT", headers: jsonH(deckH(p)),
      body: JSON.stringify({ title: r.title || item.title, type: "plain", owner: r.owner || p.user, description: r.description || "", duedate: r.duedate || null, done: done ? new Date().toISOString() : null }) });
  }

  /** Add ClickUp, Trello and Nextcloud Deck to Sources.SOURCES (skipping types already there). → names added. */
  function installSources(Sources) {
    if (!Sources || !Sources.SOURCES || !Sources.http) return [];
    GXR = Sources; const S = Sources.SOURCES; const added = [];
    const def = (k, d) => { if (S[k]) return; S[k] = d; added.push(k); };
    def("clickup", {
      label: "ClickUp tasks", system: "clickup", needsToken: true,
      async fetch(p, o) {
        need(p.token, "Paste a ClickUp personal API token (Settings → Apps).");
        const u = await H(o.fetch, `${cuBase(p)}/user`, { headers: cuH(p) }); const uid = u.json && u.json.user && u.json.user.id;
        const teams = ((await H(o.fetch, `${cuBase(p)}/team`, { headers: cuH(p) })).json || {}).teams || [];
        const out = [];
        for (const t of teams.slice(0, 10)) {
          for (let page = 0; page < 10; page++) {
            const r = await H(o.fetch, `${cuBase(p)}/team/${encodeURIComponent(t.id)}/task?page=${page}&include_closed=true&subtasks=true${uid != null ? `&assignees[]=${encodeURIComponent(uid)}` : ""}`, { headers: cuH(p) });
            const l = (r.json && r.json.tasks) || []; out.push(...l);
            if (!l.length || (r.json && r.json.last_page) || l.length < 100) break;
          }
        }
        return normalizeClickup(out);
      },
      close(p, item, o) { return cuSetStatus(p, item, o, true); },
      reopen(p, item, o) { return cuSetStatus(p, item, o, false); },
    });
    def("trello", {
      label: "Trello cards", system: "trello", needsToken: true,
      async fetch(p, o) {
        const c = trCreds(p); need(c.key && c.tok, "Enter your Trello API key (in the account field) and a token.");
        const cards = (await H(o.fetch, `${trBase(p)}/members/me/cards?filter=all&fields=name,desc,due,dueComplete,closed,shortUrl,url,dateLastActivity,labels,idBoard,idList`, { headers: trH(p) })).json || [];
        const boards = (await H(o.fetch, `${trBase(p)}/members/me/boards?fields=name`, { headers: trH(p) })).json || [];
        return normalizeTrello(cards.slice(0, 2000), boards);
      },
      close(p, item, o) { return trSet(p, item, o, true); },
      reopen(p, item, o) { return trSet(p, item, o, false); },
    });
    def("deck", {
      label: "Nextcloud Deck cards", system: "deck", needsToken: true, needsBase: true, needsUser: true,
      async fetch(p, o) {
        need(base(p), "Enter your Nextcloud address, like https://cloud.example.com");
        need(p.user, "Enter your Nextcloud login name (in the account field) and an app password.");
        const boards = ((await H(o.fetch, `${deckApi(p)}/boards`, { headers: deckH(p) })).json || []).filter(b => b && !b.archived && !b.deletedAt).slice(0, 50);
        const rows = [];
        for (const b of boards) {
          const stacks = (await H(o.fetch, `${deckApi(p)}/boards/${b.id}/stacks`, { headers: deckH(p) })).json || [];
          for (const s of stacks) for (const c of s.cards || []) rows.push({ card: c, board: b, stack: s });
        }
        return normalizeDeck(rows, base(p), p.user);
      },
      close(p, item, o) { return deckSet(p, item, o, true); },
      reopen(p, item, o) { return deckSet(p, item, o, false); },
    });
    return added;
  }
  const TYPES = ["clickup", "trello", "deck"];
  return { installSources, TYPES, normalizeClickup, normalizeTrello, normalizeDeck };
})();
if (typeof module === "object") module.exports = IssueSourcesMore;
