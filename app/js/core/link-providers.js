/* Link providers: the apps allowed to add tasks through trellis:// links (Shortcuts, Raycast, Alfred, Tasker, a
 * bookmarklet …), their pairing, tokens and limits, the "Ask each time" confirmation, the Settings list, and the exact
 * schema for the json command's items (global LinkProviders; prefix lp). Loaded on demand by js/core/url-scheme.js (lzJS
 * "core/link-providers"): on the first pair, create or json link, and when Settings → Integrations → URL scheme is shown.
 *
 * Pairing: trellis://pair?client=<name>[&x-success=<app url>][&x-error=<app url>] opens one dialog at a time (repeats are
 * ignored while it is open): allow <name> to add tasks, for 7 / 30 / 90 / 365 days (default 90), "Ask each time" (default:
 * each link shows its tasks first) or "Add silently". Allow makes a 32-byte token (crypto.getRandomValues, no fallback),
 * "tlp_" + 64 hex digits, and stores only its SHA-256 with {id, client, createdAt, expiresAt, lastUsedAt, mode, created, scope:
 * "create"} in device meta "linkProviders" (TrellisStorage.meta: this device only, never synced, exported or backed up). The
 * token goes back to x-success (token= and client= appended) only when that address has an app callback scheme
 * (FixesUI.cbScheme), else it is shown once to copy. Deny opens x-error (error=denied) when it is such an address.
 * Use: create(act, a) for add / paste / json: the json items are checked first (checkJson), then the URL token (it may also
 * update), else the provider token: hashed and compared in constant time with every unexpired entry (expired ones are
 * pruned), FixesUI.rateOk per provider, the confirmation in "Ask each time" mode, the entry looked up again (revoked
 * meanwhile: refused), then FixesUI.runCreate marks the new tasks (activity by "link", via the client) and lastUsedAt and
 * created are written. Provider tokens never update, complete or delete (an update item refuses the whole link).
 * Settings: listHTML() (client, mode, created, expires, last used, items added, Revoke, Revoke all, Pair an app).
 * ACT: form:lp-pair, lp-pair-deny, form:lp-ask, lp-ask-no, lp-token-copy, lp-revoke, lp-revoke-all, lp-mode, form:lp-manual.
 * Stored: meta linkProviders. Tests: test/link-providers.test.js, test/link-providers.smoke.js. */
"use strict";
const LinkProviders = (() => {
  const FXU = FixesUI, LIM = FXU.LINK_LIMITS, V = FXU.LINK_VALUES;
  const IT = LXP("lp.");
  const KEY = "linkProviders";
  const DAY = 864e5;
  const meta = () => TrellisStorage.meta;
  const hex = a => [...a].map(x => x.toString(16).padStart(2, "0")).join("");

  /* ---------- the store (device meta, hashes only) ---------- */
  /** A stored entry that has the expected shape (another tab or version may have written the meta). */
  const valid = e => !!e && typeof e === "object" && typeof e.id === "string" && /^[0-9a-f]{16}$/.test(e.id) && typeof e.hash === "string" && /^[0-9a-f]{64}$/.test(e.hash)
    && typeof e.client === "string" && e.client.length > 0 && e.client.length <= LIM.client && Number.isFinite(e.createdAt) && Number.isFinite(e.expiresAt) && (e.mode === "ask" || e.mode === "silent") && e.scope === "create";
  /** Write the entries (only the listed fields). */
  function save(list) {
    meta().set(KEY, { v: 1, list: list.map(e => ({ id: e.id, client: e.client, hash: e.hash, createdAt: e.createdAt, expiresAt: e.expiresAt, lastUsedAt: Number.isFinite(e.lastUsedAt) ? e.lastUsedAt : null, mode: e.mode, created: Math.max(0, Math.floor(Number(e.created) || 0)), scope: "create" })) });
  }
  /** The live entries: well-formed and unexpired; expired or broken ones are pruned from the store. */
  function list() {
    const raw = meta().get(KEY, null); const arr = raw && Array.isArray(raw.list) ? raw.list : [];
    const now = Date.now(); const live = arr.filter(e => valid(e) && e.expiresAt > now);
    if (live.length !== arr.length) save(live);
    return live;
  }
  /** SHA-256 of a token, as hex. */
  async function hashOf(tok) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(tok))))); }
  /** A new provider token: 32 bytes from crypto.getRandomValues (no fallback: it throws without it), "tlp_" + 64 hex digits. */
  function newToken() { const a = new Uint8Array(32); crypto.getRandomValues(a); return "tlp_" + hex(a); }
  /** Make and store a provider for client (o.days of LIM.days, o.mode "ask" | "silent") → {token, entry}. Only the hash is
   * stored; the token is returned once. */
  async function pair(client, o = {}) {
    client = V.client(client);
    const days = LIM.days.includes(Number(o.days)) ? Number(o.days) : LIM.defDays; const mode = o.mode === "silent" ? "silent" : "ask";
    const cur = list(); if (cur.length >= LIM.providers) throw new Error(IT("full", "Too many paired apps. Revoke one first."));
    const token = newToken(); const id = new Uint8Array(8); crypto.getRandomValues(id);
    const now = Date.now(); const entry = { id: hex(id), client, hash: await hashOf(token), createdAt: now, expiresAt: now + days * DAY, lastUsedAt: null, mode, created: 0, scope: "create" };
    save(list().concat([entry]));
    return { token, entry };
  }
  /** The live entry whose hash matches token (each entry compared in constant time, all of them every time), or null. */
  async function find(token) {
    if (typeof token !== "string" || !/^tlp_[0-9a-f]{64}$/.test(token)) return null;
    const h = await hashOf(token); let hit = null;
    for (const e of list()) { const same = FXU.ctEq(e.hash, h); if (same && !hit) hit = e; }
    return hit;
  }
  /** Remove one provider (or every provider when id is null). → how many were removed */
  function revoke(id) { const cur = list(); const keep = id == null ? [] : cur.filter(e => e.id !== id); save(keep); return cur.length - keep.length; }
  /** Change a provider's mode ("ask" | "silent"). */
  function setMode(id, mode) { const cur = list(); const e = cur.find(x => x.id === id); if (!e || (mode !== "ask" && mode !== "silent")) return false; e.mode = mode; save(cur); return true; }
  /** Note a use: lastUsedAt now, created + n. */
  function used(id, n) { const cur = list(); const e = cur.find(x => x.id === id); if (!e) return; e.lastUsedAt = Date.now(); e.created = (e.created || 0) + Math.max(0, n | 0); save(cur); }

  /* ---------- the json command's exact schema ---------- */
  const fail = FXU.linkBad;
  const isObj = isPlainObj; // js/core/core.js
  /** Check x's keys against allowed (an unknown or prototype key refuses the whole link). */
  function keysIn(x, allowed) { if (!isObj(x)) fail("json"); for (const k of Object.keys(x)) { if (TrellisSyncMerge.UNSAFE_KEY(k)) fail("prototype"); if (!allowed.includes(k)) fail("json"); } }
  const boolOf = x => (typeof x === "boolean" ? x : V.bool(x));
  /** A list attribute (tags or checklist items) as checked strings: an array (checklist items may be {type:
   * "checklist-item", attributes: {title}}) or text (tags: comma separated, checklist: one per line). */
  function strList(x, max, kind) {
    if (typeof x === "string") return kind === "tags" ? V.tags(x).split(",").map(s => s.trim()).filter(Boolean) : V.steps(x).split("\n").map(s => s.trim()).filter(Boolean);
    if (!Array.isArray(x) || x.length > max) fail(Array.isArray(x) ? "length" : "json");
    return x.map(y => {
      if (kind === "steps" && isObj(y)) { keysIn(y, ["type", "attributes"]); if (y.type !== undefined && y.type !== "checklist-item") fail("json"); keysIn(y.attributes, ["title", "completed"]); if (y.attributes.completed !== undefined) boolOf(y.attributes.completed); return V.title(y.attributes.title); }
      const s = kind === "tags" ? V.name(y) : V.title(y); if (kind === "tags" && s.length > LIM.tag) fail("length"); return s;
    });
  }
  const STR = { title: V.title, notes: V.notes, "prepend-notes": V.notes, "append-notes": V.notes, when: V.when, deadline: V.date, list: V.name, "list-id": V.id, heading: V.name, area: V.name, "area-id": V.id };
  const TODO_NEW = ["title", "notes", "when", "deadline", "tags", "checklist-items", "list", "list-id", "heading", "completed", "canceled", "area", "area-id"];
  const TODO_UPD = TODO_NEW.concat(["prepend-notes", "append-notes", "add-tags", "prepend-checklist-items", "append-checklist-items"]);
  const PROJ_NEW = ["title", "notes", "when", "deadline", "tags", "area", "area-id", "items"];
  const PROJ_UPD = ["title", "notes", "deadline"];
  /** Checked attributes: every key allowed, every value of its kind (lists as arrays of strings). */
  function attrs(x, allowed, need) {
    if (x === undefined) x = {}; keysIn(x, allowed); const out = {};
    for (const k of Object.keys(x)) {
      const v = x[k];
      if (k === "items") continue;
      if (k === "completed" || k === "canceled") out[k] = boolOf(v);
      else if (k === "tags" || k === "add-tags") out[k] = strList(v, LIM.tags, "tags");
      else if (/checklist-items$/.test(k)) out[k] = strList(v, LIM.steps, "steps");
      else out[k] = STR[k](v);
    }
    if (need && !String(out.title || "").trim()) fail("missing");
    return out;
  }
  /** Check the json command's text: SafeJSON within LIM.json / LIM.jsonDepth / LIM.jsonNodes, no prototype keys, then the
   * exact Things schema (to-dos, projects with headings and to-dos; create, or update with an id), at most LIM.batch new
   * to-dos and projects. → {ok: true, items, updates} or {ok: false, why} */
  function checkJson(text) {
    try {
      const r = SafeJSON.parse(String(text == null ? "" : text), { maxBytes: LIM.json, maxDepth: LIM.jsonDepth, maxNodes: LIM.jsonNodes });
      if (!r.ok) fail(r.error && (r.error.code === "size" || r.error.code === "depth" || r.error.code === "nodes") ? "length" : "json");
      if (r.dropped && r.dropped.length) fail("prototype");
      const data = Array.isArray(r.value) ? r.value : [r.value];
      let made = 0, updates = 0;
      const todo = (x, inProject) => {
        keysIn(x, inProject ? ["type", "attributes"] : ["type", "operation", "id", "attributes"]);
        const upd = x.operation === "update"; if (x.operation !== undefined && x.operation !== "create" && !upd) fail("json");
        const out = { type: "to-do", attributes: attrs(x.attributes, upd ? TODO_UPD : TODO_NEW, !upd) };
        if (upd) { out.operation = "update"; out.id = V.id(x.id); updates++; } else { if (x.id !== undefined) fail("json"); made++; }
        return out;
      };
      const items = data.map(x => {
        if (!isObj(x)) fail("json");
        if (x.type === "project") {
          keysIn(x, ["type", "operation", "id", "attributes"]);
          const upd = x.operation === "update"; if (x.operation !== undefined && x.operation !== "create" && !upd) fail("json");
          if (upd) { updates++; return { type: "project", operation: "update", id: V.id(x.id), attributes: attrs(x.attributes, PROJ_UPD, false) }; }
          if (x.id !== undefined) fail("json");
          const at = attrs(x.attributes, PROJ_NEW, true); made++;
          const raw = (x.attributes || {}).items; if (raw !== undefined && (!Array.isArray(raw) || raw.length > LIM.batch)) fail(Array.isArray(raw) ? "length" : "json");
          at.items = (raw || []).map(it => {
            if (isObj(it) && it.type === "heading") { keysIn(it, ["type", "attributes"]); return { type: "heading", attributes: attrs(it.attributes, ["title"], true) }; }
            if (!isObj(it) || (it.type !== undefined && it.type !== "to-do")) fail("json");
            return todo(it, true);
          });
          return { type: "project", attributes: at };
        }
        if (x.type !== undefined && x.type !== "to-do") fail("json");
        return todo(x, false);
      });
      if (made > LIM.batch || data.length > LIM.batch * 2) fail("length");
      return { ok: true, items, updates, made };
    } catch (e) { if (e && e.gate) return { ok: false, why: e.gate }; throw e; }
  }
  /** The titles a create link would add (for the confirmation): add, paste or checked json items. */
  function preview(act, a, items) {
    if (act === "json") { const out = []; items.forEach(x => { if (x.operation) return; out.push(x.attributes.title); if (x.type === "project") x.attributes.items.forEach(it => { if (it.type !== "heading") out.push(it.attributes.title); }); }); return out; }
    const src = act === "paste" ? a.content || a.text || a.taskpaper || "" : a.titles || [a.title || a.text || "", a.url || ""].filter(Boolean).join(" ");
    return String(src).split("\n").map(s => s.trim()).filter(Boolean);
  }

  /* ---------- dialogs ---------- */
  let pairing = null, asking = null;
  const open = sel => !!document.querySelector("#modalWrap " + sel);
  /** Enable the dialog's main button after a short pause (a click meant for something else can't land on it). */
  const arm = sel => setTimeout(() => { const b = document.querySelector("#modalWrap " + sel); if (b) b.disabled = false; }, 600);
  /** Open an app callback address (an <a> click; tests replace LinkProviders.openUrl). */
  function openUrl(url) { const a = document.createElement("a"); a.href = url; a.rel = "noopener noreferrer"; a.style.display = "none"; document.body.appendChild(a); try { a.click(); } finally { a.remove(); } }
  /** url (an app callback address, checked by the gate) with params appended. */
  function withParams(url, params) { const u = new URL(url); Object.keys(params).forEach(k => u.searchParams.set(k, params[k])); return u.href; }
  /** A pair request from a link (or the manual pair in Settings, without callbacks): the dialog, one at a time. → true
   * when it was shown, false when another is still open (ignored). */
  function pairRequest(client, cb = {}) {
    if (pairing && open("[data-lp-pair]")) return false;
    client = V.client(client); pairing = { client, cb };
    const life = LIM.days.map(d => `<option value="${d}"${d === LIM.defDays ? " selected" : ""}>${esc(IT("days", "{n} days", { n: d }))}</option>`).join("");
    const where = cb.success ? IT("toApp", "The token goes back to the app that asked ({scheme}:).", { scheme: FXU.cbScheme(cb.success) }) : IT("toYou", "The token is shown to you once, to copy into the app.");
    openModal(`<form class="stack lp-dlg" data-form="lp-pair" data-lp-pair><h2>${esc(IT("pairTitle", "Allow “{client}” to add tasks?", { client }))}</h2>
      <p>${esc(IT("pairSub", "“{client}” will be able to add tasks to Trellis with links. It can't read, change, complete or delete anything. Only allow an app you are setting up yourself.", { client }))}</p>
      <label class="lbl">${esc(IT("life", "Allow for"))}<select class="ctl" name="days">${life}</select></label>
      <fieldset class="stack" style="border:0;padding:0;margin:0"><legend class="lbl">${esc(IT("modeLbl", "When it sends a task"))}</legend>
        <label><input type="radio" name="mode" value="ask" checked> ${esc(IT("modeAsk", "Ask each time (shows the task first)"))}</label>
        <label><input type="radio" name="mode" value="silent"> ${esc(IT("modeSilent", "Add silently"))}</label></fieldset>
      <p class="muted" style="font-size:12px">${esc(where)}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="lp-pair-deny">${esc(IT("deny", "Deny"))}</button><button type="submit" class="btn primary" data-lp-allow disabled>${esc(IT("allow", "Allow"))}</button></div></form>`);
    arm("[data-lp-allow]");
    return true;
  }
  /** Answer the open pair request: allow (o: {days, mode}) or deny. → {token, entry} on allow, else null */
  async function answerPair(yes, o) {
    const p = pairing; pairing = null; if (!p) return null;
    closeModal();
    if (!yes) { if (p.cb.error) LinkProviders.openUrl(withParams(p.cb.error, { error: "denied" })); toast(IT("denied", "Not paired: “{client}” can't add tasks.", { client: p.client })); return null; }
    let r; try { r = await pair(p.client, o || {}); } catch (e) { toast(String((e && e.message) || e)); return null; }
    if (p.cb.success) { LinkProviders.openUrl(withParams(p.cb.success, { token: r.token, client: p.client })); toast(IT("sent", "Paired “{client}”; its token was sent back to it.", { client: p.client })); }
    else showToken(p.client, r.token);
    FXU.reSettings();
    return r;
  }
  /** Show a new token once, to copy, with a warning. */
  function showToken(client, token) {
    openModal(`<div class="stack lp-dlg" data-lp-token><h2>${esc(IT("tokTitle", "Token for “{client}”", { client }))}</h2>
      <p>${esc(IT("tokWarn", "Copy it into the app now: it is shown only this once. Anyone who has it can add tasks to Trellis until it expires or you revoke it."))}</p>
      <input class="ctl mono" readonly value="${esc(token)}" data-lp-tok>
      <p class="muted" style="font-size:12px">${esc(IT("tokUse", "Add &token=<token> to its trellis://add links."))}</p>
      <div class="row-btns"><button type="button" class="btn" data-act="lp-token-copy">${esc(IT("copy", "Copy"))}</button><button type="button" class="btn primary" data-act="close-modal">${esc(IT("done", "Done"))}</button></div></div>`);
  }
  /** "Ask each time": show what client wants to add; → Promise<boolean>. One at a time (another link meanwhile: false). */
  function ask(client, titles) {
    if (asking && !open("[data-lp-ask]")) settleAsk(false); // dismissed without an answer
    if (asking) { toast(IT("busy", "Another link is waiting for your answer.")); return Promise.resolve(false); }
    const shown = titles.slice(0, 5).map(t => `<li>${esc(String(t).slice(0, 120))}</li>`).join("") + (titles.length > 5 ? `<li class="muted">${esc(IT("more", "and {n} more", { n: titles.length - 5 }))}</li>` : "");
    return new Promise(res => {
      asking = { res };
      openModal(`<form class="stack lp-dlg" data-form="lp-ask" data-lp-ask><h2>${esc(IT("askTitle", "Add from “{client}”?", { client }))}</h2><ul class="lp-items">${shown}</ul>
        <div class="row-btns"><button type="button" class="btn" data-act="lp-ask-no">${esc(IT("askNo", "Don't add"))}</button><button type="submit" class="btn primary" data-lp-ask-ok disabled>${esc(IT("askYes", "Add"))}</button></div></form>`);
      arm("[data-lp-ask-ok]");
    });
  }
  /** Answer the open confirmation. */
  function settleAsk(yes) { const a = asking; asking = null; if (open("[data-lp-ask]")) closeModal(); if (a) a.res(!!yes); }

  /* ---------- a create link ---------- */
  /** Authorise and run a create link (act add / paste / json; a: the gate's checked values). → Promise<boolean> */
  async function create(act, a) {
    let items = null;
    if (act === "json") { const c = checkJson(a.data); if (!c.ok) return FXU.refuse(c.why); items = c.items; if (c.updates && a["auth-token"] == null) { if (a.token != null) { toast(IT("createOnly", "A paired app can only add tasks; changing existing items needs your URL token.")); return false; } return FXU.denyToken(); } }
    if (a["auth-token"] != null) {
      if (!FXU.tokenOk(a["auth-token"])) return FXU.denyToken();
      if (!FXU.rateOk("master")) return false;
      await FXU.runCreate(act, a, LX("fx.urlViaToken", "URL token"), items); return true;
    }
    if (a.token == null) return FXU.refuseUnpaired();
    const e = await find(a.token);
    if (!e) { toast(IT("unknown", "That link's app token is unknown, expired or revoked. Pair the app again in Settings → Integrations → URL scheme.")); return false; }
    if (!FXU.rateOk(e.id)) return false;
    if (e.mode === "ask" && !(await ask(e.client, preview(act, a, items)))) return false;
    const cur = list().find(x => x.id === e.id);
    if (!cur) { toast(IT("unknown", "That link's app token is unknown, expired or revoked. Pair the app again in Settings → Integrations → URL scheme.")); return false; }
    const n = await FXU.runCreate(act, a, cur.client, items);
    used(cur.id, n); return true;
  }

  /* ---------- Settings → Integrations → URL scheme → Link providers ---------- */
  const day = ms => (Number.isFinite(ms) ? new Date(ms).toLocaleDateString() : IT("never", "never"));
  /** The Link providers list for the URL scheme section. */
  function listHTML() {
    const l = list();
    const rows = l.map(e => `<tr data-lp-id="${esc(e.id)}"><td>${esc(e.client)}</td><td><select class="ctl sm" data-act-change="lp-mode" data-id="${esc(e.id)}" aria-label="${esc(IT("modeLbl", "When it sends a task"))}"><option value="ask"${e.mode === "ask" ? " selected" : ""}>${esc(IT("modeAskS", "Ask each time"))}</option><option value="silent"${e.mode === "silent" ? " selected" : ""}>${esc(IT("modeSilent", "Add silently"))}</option></select></td>
      <td>${esc(day(e.createdAt))}</td><td>${esc(day(e.expiresAt))}</td><td>${esc(day(e.lastUsedAt))}</td><td>${esc(String(e.created || 0))}</td><td><button type="button" class="btn sm danger" data-act="lp-revoke" data-id="${esc(e.id)}">${esc(IT("revoke", "Revoke"))}</button></td></tr>`).join("");
    const head = [IT("colClient", "App"), IT("colMode", "Mode"), IT("colMade", "Paired"), IT("colExp", "Expires"), IT("colUsed", "Last used"), IT("colItems", "Tasks added")].map(h => `<th>${esc(h)}</th>`).join("");
    return `<div class="lp-list" data-lp-list><h3 style="margin:0 0 4px;font-size:14px">${esc(IT("listTitle", "Link providers"))}</h3>
      <p class="muted" style="margin:0 0 8px;font-size:12px">${esc(IT("listHelp", "Apps allowed to add tasks with trellis://add, add-project, json and paste links. None are allowed until you pair one: open trellis://pair?client=<name> from the app, or pair it here and copy its token. Paired apps can only add, never change or delete; tokens expire and are kept on this device only (as a hash), never synced, exported or backed up."))}</p>
      ${l.length ? `<div style="overflow-x:auto"><table class="lp-tbl"><thead><tr>${head}<th></th></tr></thead><tbody>${rows}</tbody></table></div><button type="button" class="btn sm danger" data-act="lp-revoke-all" style="margin-top:6px">${esc(IT("revokeAll", "Revoke all"))}</button>` : `<p class="muted" style="font-size:12px">${esc(IT("none", "No app can add tasks through links."))}</p>`}
      <form class="hstack" data-form="lp-manual" style="gap:6px;margin-top:8px"><input class="ctl" name="client" maxlength="${LIM.client}" placeholder="${esc(IT("clientPh", "App name, e.g. Raycast"))}" aria-label="${esc(IT("clientPh", "App name, e.g. Raycast"))}"><button type="submit" class="btn sm">${esc(IT("pairNew", "Pair an app"))}</button></form></div>`;
  }
  ACT["form:lp-pair"] = f => { const m = f.querySelector('[name="mode"]:checked'); return answerPair(true, { days: f.querySelector('[name="days"]').value, mode: m ? m.value : "ask" }); };
  ACT["lp-pair-deny"] = () => answerPair(false);
  ACT["form:lp-ask"] = () => settleAsk(true);
  ACT["lp-ask-no"] = () => settleAsk(false);
  ACT["lp-token-copy"] = () => { const i = document.querySelector("#modalWrap [data-lp-tok]"); const v = i ? i.value : ""; Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(v)).then(() => toast(IT("copied", "Token copied")), () => { if (i) i.select(); }); };
  ACT["lp-revoke"] = el => { if (revoke(el.dataset.id)) toast(IT("revoked", "Revoked: that app can no longer add tasks.")); FXU.reSettings(); };
  ACT["lp-revoke-all"] = () => { const n = revoke(null); toast(IT("revokedAll", "Revoked {n} link providers.", { n })); FXU.reSettings(); };
  ACT["lp-mode"] = el => { setMode(el.dataset.id, el.value); FXU.reSettings(); };
  ACT["form:lp-manual"] = f => { const i = f.querySelector('[name="client"]'); let c; try { c = V.client(i ? i.value : ""); } catch (e) { toast(IT("badName", "Type the app's name first (letters or digits).")); return; } pairRequest(c, {}); };

  return { list, pair, find, revoke, setMode, checkJson, preview, pairRequest, answerPair, ask, answerAsk: settleAsk, create, listHTML, hashOf, openUrl, KEY };
})();
