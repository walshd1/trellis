/* Trellis shared spaces: the members screens (prefix spu), loaded on demand by js/spaces/spaces.js (Settings → Sync → Shared
 * spaces, a #join= link). Minimal, on the server's S2 endpoints (server/src/spaces.js): create a space, join with a link
 * (the host and the space's name are shown before anything is sent), invite (role, expiry, uses, link or approve mode, copy
 * the link), approve pending members, change roles, remove, leave, transfer ownership, the audit log, and "include shared
 * spaces in exports". Member names and ids come from other people: every one goes through esc(), and ids used in
 * selectors through CSS.escape (R4-02). No state of its own besides what is on screen (SpacesUI.view).
 * Loaded lazily (loaded by js/spaces/spaces.js). ACT: spu-go, spu-home, spu-export, form:spu-create, form:spu-paste,
 * form:spu-join, form:spu-invite, spu-copy, spu-letin, spu-approve, spu-role (proposes) / spu-role-ok …, spx-pv / spx-go (WS4 G9: the owner turns on end-to-end
 * encryption, src/space-convert.js). Tests: test/spaces-people.smoke.js, test/roster-unknown-op.smoke.js, test/spaces-e2e.smoke.js,
 * test/spaces-r3.smoke.js, test/spaces.smoke.js. */
"use strict";
(function () {
  if (typeof window !== "object" || typeof TrellisSpaces !== "object" || !TrellisSpaces.registerUI) return;
  const X = TrellisSpaces; const SP = X.SP;
  const V = { ws: null, invite: null, audit: null, confirm: null, confirmTo: null, root: null, busy: false, msg: "", pending: null, joinErr: "", e2e: null };
  const roleName = r => (r === "guest" ? LX("r10c.guest", "Guest") : SP("r." + r, r));
  const GRANT = { owner: ["admin", "editor", "commenter", "viewer"], admin: ["editor", "commenter", "viewer"] };
  /** The roles role may grant in space s: guests only in a plain space (round 10, server/src/space-share.js). */
  const grantList = (role, s) => (GRANT[role] || []).concat(GRANT[role] && s && !s.e2e ? ["guest"] : []);
  const canManage = (actor, target) => (actor === "owner" ? target !== "owner" : actor === "admin" ? X.rank(target) < X.RANK.admin : false);
  /** A readable message for a space API error: the translated text for its error code (sp.e.<code>), else its message. */
  const errText = e => { const c = e && e.body && e.body.code; return c && /^[a-z_]{2,40}$/.test(c) ? SP("e." + c, (e.body && e.body.error) || e.message || String(c)) : String((e && e.message) || e); };
  /* CU-06: the panel element this module drew (V.root) is the only place its actions run from (see the end of the file) */
  const show = html => { openModal(`<div class="spu" data-spu>${html}</div>`); V.root = mw.querySelector("[data-spu]"); };
  const btn = (act, label, extra = "") => `<button type="button" class="btn sm" data-act="${act}" ${extra}>${esc(label)}</button>`;
  /** A member's role picker: picking a role only proposes it (V.confirm "role:<id>"); the button beside it makes the change. */
  const roleSel = (id, roles, cur) => {
    const ask = V.confirm === "role:" + id, want = ask ? V.confirmTo : cur;
    return `<select class="ctl sm" data-act-change="spu-role" data-v="${esc(id)}" aria-label="${esc(SP("role", "Role"))}">${roles.concat(roles.includes(cur) ? [] : [cur]).map(r => `<option value="${esc(r)}" ${r === want ? "selected" : ""}>${esc(roleName(r))}</option>`).join("")}</select>${ask ? " " + btn("spu-role-ok", SP("sure", "Click again to confirm"), `data-v="${esc(id)}"`) : ""}`;
  };

  /* ---------- the list: create, join ---------- */
  /** Shared spaces are not end-to-end encrypted yet (step S8): the Create and Join screens say who can read them (round-3
      audit fix, FULL-ANYTYPE B9). */
  const plainWarn = host => `<p class="spu-warn" role="note" data-spu-plain>${ic("lock")}<span><b>${esc(SP("plainTitle", "Not end-to-end encrypted."))}</b> ${esc(SP("plainWarn2", "Whoever runs the sync server {host} can read everything in this space: its items, pages and comments. Your personal library's encryption does not cover shared spaces; an end-to-end encrypted space keeps them sealed.", { host: X.hostLabel(host) }))}</span></p>`;
  /** Step S8: what an end-to-end encrypted space protects, and what it does not (stated where it is made, joined and managed). */
  const e2eNote = host => `<p class="spu-note" role="note" data-spu-e2e>${ic("lock")}<span><b>${esc(SP("e2eTitle", "End-to-end encrypted."))}</b> ${esc(SP("e2eNote2", "Only members' devices hold this space's key; the server {host} stores sealed data it cannot read. A removed member keeps what was already synced to them. Once an admin's device has given the space a new key, they cannot read what is written after that; a member's device that has not yet seen the removal may keep writing under the old key for up to 48 hours.", { host: X.hostLabel(host) }))} ${esc(SP("e2eJsNote", "This holds only as long as the app itself is genuine: a server that also serves you the Trellis app could serve a changed one."))}</span></p>`; // (red team R13: E2E is only as strong as the served code)
  const fpText = kid => String(kid || "").match(/.{1,5}/g) ? String(kid).match(/.{1,5}/g).join(" ") : "";
  /** WS4 G10: spaces the sealed personal record lists that this device is not in (js/spaces/space-accounts.js). */
  function restoreHTML() {
    const rec = S.settings && S.settings.spaceAccounts; if (!rec || typeof rec !== "object") return "";
    const n = new Set(Object.values(rec).map(e => e && e.s).filter(id => typeof id === "string" && !(X.get(X.wsIdOf(id)) && X.get(X.wsIdOf(id)).status !== "removed"))).size;
    return n ? `<div class="row-btns" data-rsp>${btn("rsp-go", LX("rsp.restore", "Re-join shared spaces from your other devices ({n})", { n }))}</div>` : "";
  }
  ACT["rsp-go"] = () => act(async () => { const r = await (await X.accounts()).restore(); return r; }, r => (r && r.length ? "" : LX("rsp.none", "Nothing to re-join here: turn on sync encryption and sync first.")));
  /** The shared spaces screen: the spaces on this device, and the forms to create a space on the sync server and to
   * join with an invite link. */
  function homeHTML() {
    const rows = X.list().map(s => `<li><button type="button" class="btn sm" data-act="spu-go" data-v="${esc(s.wsId)}">${esc(s.name || s.spaceId)}</button> <span class="muted">${esc(X.hostLabel(s.host))} · ${esc(s.status === "active" ? roleName(s.role) : SP("st." + s.status, s.status))}</span></li>`).join("");
    const srv = (TrellisStorage.meta.get("w5dServer", {}) || {}).url || "";
    return `<h2>${esc(SP("title", "Shared spaces (Labs)"))}</h2>
      ${rows ? `<ul class="spu-list">${rows}</ul>` : `<p class="muted">${esc(SP("none", "No shared spaces on this device yet."))}</p>`}
      ${restoreHTML()}
      <h3>${esc(SP("createTitle", "Create a space"))}</h3>
      <p class="muted">${esc(srv ? SP("createOn", "On your sync server {host}. You become its owner.", { host: X.hostLabel(X.cleanBase(srv)) }) : SP("needServer", "Set up a Trellis Sync server in Settings → Sync first: a space is created there."))}</p>
      ${srv ? plainWarn(X.cleanBase(srv)) : ""}
      <form data-form="spu-create" class="stack"><div class="hstack"><input class="ctl" name="name" maxlength="100" placeholder="${esc(SP("namePh", "Space name"))}" aria-label="${esc(SP("namePh", "Space name"))}" ${srv ? "" : "disabled"}><button class="btn primary" ${srv ? "" : "disabled"}>${esc(SP("create", "Create"))}</button></div>
      <label class="switch"><input type="checkbox" name="e2e" data-spu-e2e-opt ${srv ? (SyncE2E.classify("selfhosted-web", srv).remote ? "checked" : "") : "disabled"}><span>${esc(SP("e2eOpt", "End-to-end encrypted: the server stores only sealed data (Labs)"))}</span></label></form>
      <h3>${esc(SP("joinTitle", "Join with an invite link"))}</h3>
      <form data-form="spu-paste" class="hstack"><input class="ctl" name="link" placeholder="${esc(SP("linkPh", "Paste the invite link"))}" aria-label="${esc(SP("linkPh", "Paste the invite link"))}"><button class="btn">${esc(SP("next", "Continue"))}</button></form>
      <label class="switch"><input type="checkbox" data-act-change="spu-export" ${X.conf().exportSpaces === true ? "checked" : ""}><span>${esc(SP("export", "Include shared spaces in exports and backups"))}</span></label>
      ${V.msg ? `<p class="spu-msg" role="status">${esc(V.msg)}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(SP("close", "Close"))}</button></div>`;
  }

  /* ---------- the join flow: preview (host + name), then join ---------- */
  async function joinFlow(j) {
    V.pending = j; V.joinErr = ""; show(`<p>${esc(SP("checking", "Checking the invite…"))}</p>`);
    try { const p = await X.preview(j); V.pending = Object.assign({}, j, { preview: p }); }
    catch (e) { V.joinErr = errText(e); }
    show(joinHTML());
  }
  /** The join screen for a pending invite link: the error when the link could not be read, else the space's name,
   * server and role with Join / Cancel. */
  function joinHTML() {
    const j = V.pending; if (!j) return homeHTML();
    if (!j.preview) return `<h2>${esc(SP("joinTitle", "Join with an invite link"))}</h2><p class="spu-host">${esc(SP("host", "Server"))}: <b>${esc(X.hostLabel(j.host))}</b></p><p class="spu-msg" role="alert">${esc(V.joinErr || SP("badLink", "This is not a Trellis invite link."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(SP("close", "Close"))}</button></div>`;
    const p = j.preview;
    return `<h2>${esc(SP("joinQ", "Join this shared space?"))}</h2>
      <dl class="spu-dl"><dt>${esc(SP("space", "Space"))}</dt><dd data-spu-name>${esc(p.name)}</dd><dt>${esc(SP("host", "Server"))}</dt><dd data-spu-host>${esc(X.hostLabel(j.host))}</dd><dt>${esc(SP("role", "Role"))}</dt><dd>${esc(roleName(p.role))}</dd></dl>
      ${j.genesis ? e2eNote(j.host) : plainWarn(j.host)}
      <p class="muted">${esc(p.mode === "approve" ? SP("approveMode", "An admin of the space lets you in after you join.") : SP("linkMode", "You join at once."))} ${esc(SP("joinNote", "The space becomes a workspace of its own; nothing from your other workspaces is shared."))}</p>
      <form data-form="spu-join"><label class="lbl">${esc(SP("yourName", "Your name in the space"))}<input class="ctl" name="name" maxlength="80" value="${esc((S.settings && S.settings.myName) || "")}"></label>
      ${V.joinErr ? `<p class="spu-msg" role="alert">${esc(V.joinErr)}</p>` : ""}
      <div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(SP("cancel", "Cancel"))}</button><button class="btn primary">${esc(SP("join", "Join"))}</button></div></form>`;
  }

  /* ---------- one space ---------- */
  /** Red team R13-09: the members of an e2e space as the VERIFIED roster gives them (js/spaces/spaces-e2e.js e2eMembers): each row
      is a key, with its fingerprint; role changes, removal and transfer act on that key. Members the server lists that the
      roster does not hold yet (link joiners this device did not let in) wait for a person; who this device let in by link
      is listed too (R13-02). */
  function e2eMembersHTML(wsId, s, admin) {
    const ed = V.e2e && V.e2e.ws === wsId ? V.e2e.data : null;
    if (!ed) return `<h3>${esc(SP("members", "Members"))}</h3><p class="muted" data-spu-roster-wait>${esc(SP("rosterLoading", "Reading the signed member list…"))}</p>`;
    const role = ed.myRole;
    let h = `<h3>${esc(SP("members", "Members"))}</h3><table class="spu-table" data-spu-roster><tbody>${ed.members.map(m => {
      const can = !m.self && canManage(role, m.role);
      const sel = can ? roleSel(m.kid, GRANT[role] || [], m.role) : esc(roleName(m.role));
      const rm = can ? btn("spu-remove", V.confirm === "rm:" + m.kid ? SP("sureRmFp", "Click again to remove {name} (fingerprint {fp})", { name: m.name || "?", fp: fpText(m.kid) }) : SP("remove", "Remove"), `data-v="${esc(m.kid)}"`) : "";
      return `<tr data-kid="${esc(m.kid)}"><td>${esc(m.name)}${m.self ? ` <span class="muted">(${esc(SP("you", "You"))})</span>` : ""}<br><span class="mono muted" data-spu-mfp>${esc(fpText(m.kid))}</span></td><td>${sel}</td><td>${rm}</td></tr>`;
    }).join("")}</tbody></table>`;
    if (admin && ed.waiting.length) h += `<h3>${esc(SP("linkWaitT", "Joined by link, not confirmed"))}</h3><ul class="spu-list" data-spu-linkwait>${ed.waiting.map(w => `<li>${esc(w.name)} <span class="muted">${esc(roleName(w.role))}</span> <span class="mono" data-spu-pfp>${esc(SP("fp", "Fingerprint: {fp}", { fp: fpText(w.kid) }))}</span> ${btn("spu-letin", SP("approve", "Let in"), `data-v="${esc(w.kid)}"`)}</li>`).join("")}</ul><p class="muted">${esc(SP("linkWaitHint", "This device did not make their invite for the current key, so it does not let them in by itself. Compare the fingerprint with the one on their device before letting them in."))}</p>`;
    if (admin && ed.auto.length) h += `<h3>${esc(SP("autoT", "Let in by this device through a link"))}</h3><ul class="spu-list" data-spu-auto>${ed.auto.map(a => `<li>${esc(a.name)} <span class="muted">${esc(roleName(a.role))}</span> <span class="mono">${esc(SP("fp", "Fingerprint: {fp}", { fp: fpText(a.kid) }))}</span></li>`).join("")}</ul>`;
    return h;
  }
  /** The notes of an end-to-end encrypted space: what it protects, this device's fingerprint, waiting for the key, and the
   * warnings (red team R13-10: a roster fork or a stale epoch is visible here). */
  function e2eNotesHTML(s) {
    let h = e2eNote(s.host); if (s.fp) h += `<p class="muted" data-spu-fp>${esc(SP("myFp", "Your device's fingerprint: {fp}", { fp: fpText(s.fp) }))}</p>`; if (s.e2eWaiting && s.status === "active") h += `<p class="spu-msg" role="status">${esc(SP("e2eWait", "Waiting for an admin's device to give this device the space key."))}</p>`;
    if (s.e2eNewer) h += `<p class="spu-warn" role="alert" data-spu-newer>${ic("lock")}<span>${esc(SP("e2eNewerWarn", "Other members' devices use a newer space key that this device was not given, so it stopped writing to the space. The server may be showing this device an old member list."))}</span></p>`;
    if (s.e2eUpdate) h += `<p class="spu-warn" role="alert" data-spu-update>${ic("lock")}<span>${esc(SP("e2eUpdateWarn", "Another member uses a newer version of Trellis: update the app to keep this space's member list current."))}</span></p>`; // red team R16-07
    // a hosted organisation took someone out (server/src/space-e2e.js "rekey"): an owner's or admin's device signs it (spaces-e2e.js maintain)
    if (s.rekey && s.status === "active") h += `<p class="spu-msg" role="status" data-spu-rekey>${ic("lock")}<span>${esc(SP("e2eRekey", "The organisation removed someone from this space. The server no longer gives them anything; the space key changes as soon as an owner's or admin's device opens the space, and until then new changes are sealed under the old key."))}</span></p>`;
    // key upkeep after a change to the member list failed twice or more in a row (js/spaces/spaces-e2e.js e2eMaintain)
    if (s.upkeepFails > 1) h += `<p class="spu-warn" role="alert" data-spu-upkeep>${ic("lock")}<span>${esc(SP("e2eUpkeepWarn", "This device could not renew the space key after a change to the member list, and keeps trying. Until it works, someone removed may still be able to read new changes."))}</span></p>`;
    if (s.e2eStale) h += `<p class="spu-warn" role="alert" data-spu-stale>${ic("lock")}<span>${esc(SP("e2eStaleWarn", "A member's device wrote under the space's previous key without having seen the latest change to the member list: someone removed may be able to read what it wrote. If this keeps happening, the server may be showing that member an old member list."))}</span></p>`;
    return h;
  }
  /** The members of a plain space, with the role and Remove controls for those this role manages. */
  function membersHTML(s, role) {
    const me = s.memberId, members = (s.members || []);
    return `<h3>${esc(SP("members", "Members"))}</h3><table class="spu-table"><tbody>${members.map(m => {
      const self = m.id === me; const can = !self && canManage(role, m.role);
      const sel = can ? roleSel(m.id, grantList(role, s), m.role) : esc(roleName(m.role));
      const rm = can ? btn("spu-remove", V.confirm === "rm:" + m.id ? SP("sure", "Click again to confirm") : SP("remove", "Remove"), `data-v="${esc(m.id)}"`) : "";
      return `<tr data-mid="${esc(m.id)}"><td>${esc(m.name)}${self ? ` <span class="muted">(${esc(SP("you", "You"))})</span>` : ""}</td><td>${sel}</td><td>${rm}</td></tr>`;
    }).join("")}</tbody></table>`;
  }
  /** An admin's part: the invite form (and the link just made), the audit log and project roles. */
  function adminHTML(wsId, s, role) {
    let h = `<h3>${esc(SP("inviteT", "Invite"))}</h3><form data-form="spu-invite" class="spu-inv">
          <label class="lbl">${esc(SP("role", "Role"))}<select class="ctl" name="role">${grantList(role, s).map(r => `<option value="${r}" ${r === "editor" ? "selected" : ""}>${esc(roleName(r))}</option>`).join("")}</select></label>
          <label class="lbl">${esc(SP("expires", "Expires after"))}<select class="ctl" name="ttl"><option value="3600">${esc(SP("h1", "1 hour"))}</option><option value="86400">${esc(SP("d1", "1 day"))}</option><option value="172800" selected>${esc(SP("d2", "2 days"))}</option><option value="604800">${esc(SP("d7", "7 days"))}</option></select></label>
          <label class="lbl">${esc(SP("uses", "Number of uses"))}<input class="ctl" type="number" name="uses" min="1" max="100" value="1"></label>
          <label class="lbl">${esc(SP("mode", "Joining"))}<select class="ctl" name="mode"><option value="approve">${esc(SP("modeApprove", "after I let them in"))}</option><option value="link">${esc(SP("modeLink", "at once"))}</option></select></label>
          <button class="btn primary">${esc(SP("makeLink", "Make an invite link"))}</button></form>`;
    if (V.invite && V.invite.ws === wsId) h += `<div class="spu-link"><input class="ctl mono" id="spu-link" readonly value="${esc(V.invite.link)}" aria-label="${esc(SP("linkLbl", "Invite link"))}">${btn("spu-copy", SP("copy", "Copy link"))}${V.invite.key ? "" : btn("spu-mail", LX("pmail.menu", "Send by e-mail"))}<p class="muted">${esc(V.invite.key ? SP("linkKeyWarn", "Anyone who has this link before it expires or is used up gets the space's key. Send it privately.") : SP("linkWarn", "Anyone with this link can join until it expires or is used up. Send it privately."))}</p></div>`;
    h += `<div class="row-btns">${btn("spu-audit", SP("audit", "Audit log"), `data-v="${esc(wsId)}"`)}${s.e2e ? "" : btn("shr-proj", LX("r10c.projRoles", "Project roles…"), `data-v="${esc(wsId)}"`)}</div>`; // round 10: js/spaces/share-ui.js
    if (V.audit && V.audit.ws === wsId) h += `<ol class="spu-audit">${V.audit.list.slice(-50).reverse().map(a => `<li><span class="mono">${esc(String(a.t || "").replace("T", " ").slice(0, 16))}</span> ${esc(a.event)}${a.member ? " · " + esc(who(a.member)) : ""}${a.role ? " · " + esc(roleName(a.role)) : ""}${a.by ? " · " + esc(SP("by", "by {name}", { name: who(a.by) })) : ""}</li>`).join("")}</ol>`;
    return h;
  }
  /** The owner's Transfer ownership form (empty with nobody to transfer to). */
  function transferHTML(wsId, s) {
    const me = s.memberId, members = (s.members || []);
    // R13-09: in an e2e space the new owner is a roster key (its fingerprint shown), never a server member id
    const ed = s.e2e && V.e2e && V.e2e.ws === wsId ? V.e2e.data : null;
    const others = s.e2e ? (ed ? ed.members.filter(m => !m.self).map(m => ({ id: m.kid, name: m.name + " · " + fpText(m.kid).slice(0, 11) })) : []) : members.filter(m => m.id !== me);
    return others.length ? `<h3>${esc(SP("transferT", "Transfer ownership"))}</h3><form data-form="spu-transfer" class="hstack"><select class="ctl" name="to" aria-label="${esc(SP("newOwner", "New owner"))}">${others.map(m => `<option value="${esc(m.id)}" ${s.e2e && V.confirmTo === m.id ? "selected" : ""}>${esc(m.name)}</option>`).join("")}</select><button class="btn">${esc(V.confirm === "transfer" ? (s.e2e && V.confirmTo ? SP("sureTrFp", "Click again to make the key {fp} the owner", { fp: fpText(V.confirmTo) }) : SP("sure", "Click again to confirm")) : SP("transfer", "Transfer"))}</button></form><p class="muted">${esc(SP("transferNote", "You become an admin."))}</p>` : "";
  }
  const CX = LXP("spx.");
  /** WS4 G9: the owner turns on end-to-end encryption: what stands in the way (guests, people waiting, published items) and
   * what the server deletes, then a confirm step. */
  function convertHTML(wsId) {
    const pv = V.cv && V.cv.ws === wsId ? V.cv.pv : null;
    let h = `<h3>${esc(CX("title", "End-to-end encryption"))}</h3><div data-spx>`;
    if (!pv) return h + `<p class="muted">${esc(CX("explain", "Only members' devices can then read the space. The server deletes its readable copy; each member's device is let in again by fingerprint."))}</p><div class="row-btns">${btn("spx-pv", CX("turnOn", "Turn on end-to-end encryption…"), `data-v="${esc(wsId)}"`)}</div></div>`;
    if (pv.guests || pv.pending || pv.published) return h + `<p class="spu-warn" role="alert">${esc(CX("blocked", "First remove guests ({guests}), answer people waiting ({pending}) and unpublish items ({published}).", pv))}</p></div>`;
    return h + `<p class="spu-warn" role="alert">${esc(CX("goes", "The server deletes its copy: items, {files} files, comments and the chat history. Devices keep theirs. This cannot be undone.", pv))}</p><div class="row-btns">${btn("spx-go", CX("go", "Encrypt the space"), `data-v="${esc(wsId)}"`)}</div></div>`;
  }
  ACT["spx-pv"] = (el, e, c) => act(async () => { V.cv = { ws: c.v, pv: await X.e2eConvert(c.v, true) }; });
  ACT["spx-go"] = (el, e, c) => act(async () => { await X.e2eConvert(c.v); V.cv = null; X.sync(c.v).catch(() => {}); }, CX("done", "The space is end-to-end encrypted. Let members in when their devices ask."));
  /** One space's screen: name, server and role, waiting and end-to-end notes with fingerprints, members with role
   * controls for admins, invites, the audit log and leave / delete actions. */
  function spaceHTML(wsId) {
    const s = X.get(wsId); if (!s) return homeHTML();
    const role = s.status === "active" ? s.role : null; const admin = X.rank(role) >= X.RANK.admin;
    let h = `<h2>${esc(s.name || s.spaceId)}</h2><p class="muted">${esc(X.hostLabel(s.host))} · ${esc(role ? SP("yourRole", "Your role: {role}", { role: roleName(role) }) : SP("st." + s.status, s.status))}</p>`;
    if (s.status === "pending") h += `<p class="spu-msg" role="status">${esc(SP("waiting", "Waiting for an admin to let you in. This device checks every few seconds."))}</p>`;
    if (s.e2e) h += e2eNotesHTML(s);
    // a plain space on a server that is not this device: the same quiet marker as the sync status (js/sync/sync-settings.js)
    else if (SyncE2E.classify("selfhosted-web", s.host).remote) h += `<p class="muted spu-mark" role="note" data-e2e-mark="space">${ic("lock")}<span><b>${esc(LX("e2e.mark", "Not end-to-end encrypted"))}.</b> ${esc(LX("e2e.spacePlain", "Whoever runs {host}, and anyone who intercepts the connection, can read and change this space.", { host: X.hostLabel(s.host) }))}</span></p>`;
    if (s.status === "removed") h += `<p class="spu-msg" role="status">${esc(SP("removedNote", "You are no longer a member. What was synced stays on this device, read-only."))}</p><div class="row-btns">${btn("spu-forget", SP("forget", "Remove from this device"), `data-v="${esc(wsId)}"`)}</div>`;
    if (s.status === "unavailable") h += `<p class="spu-msg" role="status">${esc(SP("noSpaces", "This server does not offer shared spaces (any more)."))}</p>`;
    if (role) {
      h += s.e2e ? e2eMembersHTML(wsId, s, admin) : membersHTML(s, role);
      if (admin && (s.pending || []).length) h += `<h3>${esc(SP("pendingT", "Waiting to join"))}</h3><ul class="spu-list">${s.pending.map(p => `<li data-pid="${esc(p.id)}">${esc(p.name)} <span class="muted">${esc(roleName(p.role))}</span>${s.e2e && typeof p.kid === "string" ? ` <span class="mono" data-spu-pfp>${esc(SP("fp", "Fingerprint: {fp}", { fp: fpText(p.kid) }))}</span>` : ""} ${btn("spu-approve", SP("approve", "Let in"), `data-v="${esc(p.id)}"`)} ${btn("spu-remove", SP("decline", "Decline"), `data-v="${esc(p.id)}"`)}</li>`).join("")}</ul>${s.e2e ? `<p class="muted">${esc(SP("fpHint", "Compare the fingerprint with the one on their device before letting them in."))}</p>` : ""}`;
      if (admin) h += adminHTML(wsId, s, role);
      if (role === "owner") h += transferHTML(wsId, s) + (s.e2e ? "" : convertHTML(wsId)); // WS4 G9
      else h += `<div class="row-btns">${btn("spu-leave", V.confirm === "leave" ? SP("sure", "Click again to confirm") : SP("leave", "Leave the space"), `data-v="${esc(wsId)}"`)}</div>`;
    }
    h += V.msg ? `<p class="spu-msg" role="status">${esc(V.msg)}</p>` : "";
    h += `<div class="row-btns">${btn("spu-home", SP("all", "All spaces"))}<button type="button" class="btn" data-act="close-modal">${esc(SP("close", "Close"))}</button></div>`;
    return h;
  }
  const redraw = () => show(V.ws ? spaceHTML(V.ws) : homeHTML());
  /** Show the screen of space wsId (or the home screen), then refresh the space and its roster and redraw. */
  async function open(wsId) {
    V.ws = wsId && X.get(wsId) ? wsId : null; V.msg = ""; V.confirm = null; V.audit = null; V.invite = null;
    redraw();
    if (V.ws) { try { await X.refresh(V.ws); await loadRoster(V.ws); } catch (e) { V.msg = errText(e); } if (V.ws === wsId) redraw(); }
  }
  /** An e2e space's members from its verified roster (R13-09). */
  async function loadRoster(wsId) { const s = X.get(wsId); if (!s || !s.e2e || s.status !== "active") return; V.e2e = { ws: wsId, data: await X.e2eAct(wsId, "members") }; }
  /** Run a member request, show its outcome, read the space again. */
  async function act(fn, done) {
    if (V.busy) return; V.busy = true; V.msg = "";
    try { const r = await fn(); if (done) V.msg = done.call ? done(r) : done; }
    catch (e) { V.msg = errText(e); }
    finally { V.busy = false; }
    if (V.ws && X.get(V.ws) && X.get(V.ws).status !== "removed") { try { await X.refresh(V.ws); await loadRoster(V.ws); } catch (e) { /* state noted */ } }
    redraw();
  }
  const P = sub => X.spacePath(V.ws, sub);
  ACT["spu-go"] = (el, e, c) => open(c.v);
  ACT["spu-home"] = () => open(null);
  ACT["spu-export"] = el => { const c = Object.assign({}, X.conf(), { exportSpaces: !!el.checked }); X.saveConf(c); };
  ACT["form:spu-create"] = f => { const name = f.name.value.trim(); if (!name) return; act(() => X.create({ name, e2e: !!(f.e2e && f.e2e.checked) }), r => { V.ws = r.wsId; return SP("created", "Created {name}. Invite people below.", { name: r.name }); }); };
  ACT["form:spu-paste"] = f => { const j = X.parseJoin(f.link.value); if (!j) { V.msg = SP("badLink", "This is not a Trellis invite link."); redraw(); return; } joinFlow(j); };
  ACT["form:spu-join"] = f => {
    const j = V.pending; if (!j || V.busy) return; V.busy = true;
    X.join(j, { name: f.name.value.trim() }).then(r => { V.busy = false; V.pending = null; V.ws = r.wsId; V.msg = r.status === "pending" ? SP("joinedPending", "Joined. An admin of the space lets you in.") : SP("joined", "Joined {name}.", { name: r.name }); redraw(); },
      e => { V.busy = false; V.joinErr = errText(e); show(joinHTML()); });
  };
  ACT["form:spu-invite"] = f => {
    const body = { role: f.role.value, expiresIn: Number(f.ttl.value), maxUses: Math.max(1, Math.min(100, parseInt(f.uses.value, 10) || 1)), mode: f.mode.value };
    const s = X.get(V.ws);
    // step S8: an e2e space's link names its roster's genesis; a link invite also carries k_inv (the server keeps the space
    // key wrapped with it, never k_inv itself)
    // (R13-02/03: the invite's role is sealed in its key wrap, and this device keeps the invite's record: only then does it
    // let a link joiner in, with that role)
    act(async () => { let kw = null; if (s.e2e && body.mode === "link") { kw = await X.e2eAct(V.ws, "link", { role: body.role, expiresIn: body.expiresIn, maxUses: body.maxUses }); body.keyWrap = kw.keyWrap; } const r = await X.api(V.ws, "POST", P("/invites"), body); if (kw) await X.e2eAct(V.ws, "linkMade", kw.tag, r.inviteId); return Object.assign({}, r, { kinv: kw ? kw.kinv : null }); },
      r => { V.invite = { ws: V.ws, key: !!r.kinv, link: X.linkOf(s.host, s.spaceId, r.secret, s.e2e ? s.genesis : null, r.kinv) }; return SP("linkMade", "Invite link made."); });
  };
  // Invite by e-mail (docs/benchmarks/GAPS-XWIKI.md row 39): the reader's own mail program opens with the link (mailto:; nothing
  // is sent by Trellis). Not offered for a link that carries the space's key: e-mail is read by mail providers, and the
  // other kind of link lets nobody in until an admin has compared the fingerprint. Tests: test/collab.smoke.js COLL-10
  ACT["spu-mail"] = () => { const i = V.invite, s = i && !i.key && X.get(i.ws); if (!s) return; const a = document.createElement("a"); a.href = `mailto:?subject=${encodeURIComponent(LX("wkx.invSubject", "Invitation to {space} on Trellis", { space: s.name || s.spaceId }))}&body=${encodeURIComponent(LX("wkx.invBody", "Open this link in Trellis to join the space:") + "\n\n" + i.link)}`; a.hidden = true; document.body.appendChild(a); try { a.click(); } finally { a.remove(); } };
  ACT["spu-copy"] = () => { const i = document.getElementById("spu-link"); if (!i) return; const done = () => toast(SP("copied", "Copied the link.")); if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(i.value).then(done, () => { i.select(); }); else { i.select(); } };
  /* step S8: in an e2e space, letting in, roles, removal, leaving and transfer are signed roster operations */
  const e2e = () => !!(X.get(V.ws) && X.get(V.ws).e2e);
  // R13-09: e2e rows carry the roster kid itself (data-v); nothing maps a server member id to a key
  ACT["spu-letin"] = (el, e, c) => act(() => { const w = V.e2e && V.e2e.data.waiting.find(x => x.kid === c.v); if (!w) throw new Error("gone"); return X.e2eAct(V.ws, "approve", w); }, SP("approvedOne", "Let in."));
  ACT["spu-approve"] = (el, e, c) => act(() => (e2e() ? X.e2eAct(V.ws, "approve", (X.get(V.ws).pending || []).find(p => p.id === c.v)) : X.api(V.ws, "POST", P("/members/" + encodeURIComponent(c.v)), { approve: true })), SP("approvedOne", "Let in."));
  ACT["spu-role"] = el => { V.confirm = "role:" + el.dataset.v; V.confirmTo = el.value; redraw(); };
  ACT["spu-role-ok"] = (el, e, c) => {
    if (V.confirm !== "role:" + c.v) return;
    const role = V.confirmTo; V.confirm = V.confirmTo = null;
    act(() => (e2e() ? X.e2eAct(V.ws, "role", c.v, role) : X.api(V.ws, "POST", P("/members/" + encodeURIComponent(c.v)), { role })), SP("roleSet", "Role changed."));
  };
  ACT["spu-remove"] = (el, e, c) => {
    const pend = (X.get(V.ws).pending || []).some(p => p.id === c.v);
    if (!pend && V.confirm !== "rm:" + c.v) { V.confirm = "rm:" + c.v; redraw(); return; }
    V.confirm = null; act(() => (!pend && e2e() ? X.e2eAct(V.ws, "remove", c.v) : X.api(V.ws, "DELETE", P("/members/" + encodeURIComponent(c.v)))), SP("removedOne", "Removed."));
  };
  ACT["spu-leave"] = (el, e, c) => {
    if (V.confirm !== "leave") { V.confirm = "leave"; redraw(); return; }
    V.confirm = null; const s = X.get(c.v);
    act(async () => { if (s.e2e) await X.e2eAct(c.v, "leave"); else await X.api(c.v, "DELETE", P("/members/" + encodeURIComponent(s.memberId))); X.patchSpace(c.v, { status: "removed", role: null }); }, SP("left", "You left the space. Its items stay on this device, read-only."));
  };
  ACT["form:spu-transfer"] = f => {
    // R13-09: the confirm step names the key it acts on (its fingerprint) in an e2e space
    if (V.confirm !== "transfer" || (e2e() && V.confirmTo !== f.to.value)) { V.confirm = "transfer"; V.confirmTo = f.to.value; redraw(); return; }
    V.confirm = null; V.confirmTo = null; act(() => (e2e() ? X.e2eAct(V.ws, "transfer", f.to.value) : X.api(V.ws, "POST", P("/transfer"), { to: f.to.value })), SP("transferred", "Ownership transferred."));
  };
  ACT["spu-audit"] = (el, e, c) => act(async () => { const r = await X.api(c.v, "GET", P("/audit")); V.audit = { ws: c.v, list: Array.isArray(r && r.audit) ? r.audit : [], names: r && r.names && typeof r.names === "object" ? r.names : {} }; });
  /** A member id in the audit log → a name: current members, then the names the log came with (removed and pending members,
      round-3 audit fix), else "Former member". */
  function who(id) { const n = X.memberName(id); if (n) return n; const m = V.audit && V.audit.names && Object.prototype.hasOwnProperty.call(V.audit.names, id) ? V.audit.names[id] : ""; return typeof m === "string" && m ? m.slice(0, 80) : SP("former", "Former member"); }
  ACT["spu-forget"] = (el, e, c) => { if (V.confirm !== "forget") { V.confirm = "forget"; V.msg = SP("forgetQ", "This deletes the space's items on this device. Click again to confirm."); redraw(); return; } V.confirm = null; X.forget(c.v, { removeData: true }).then(() => { V.ws = null; V.msg = ""; redraw(); }); };

  addStyle(`.spu h3{margin:16px 0 6px;font-size:14px}.spu-list{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px}
.spu-table{width:100%;border-collapse:collapse}.spu-table td{padding:4px 6px;border-bottom:1px solid var(--line);vertical-align:middle}
.spu-inv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end}.spu-link{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.spu-link input{flex:1;min-width:200px}
.spu-msg{margin:10px 0;color:var(--warn)}.spu-dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px}.spu-dl dt{color:var(--muted)}.spu-dl dd{margin:0;word-break:break-all}
.spu-audit{font-size:12px;max-height:240px;overflow:auto;padding-left:18px}
.spu :is(.btn,.ctl):disabled{opacity:.5;cursor:not-allowed;filter:saturate(.4)}
.spu-note{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin:8px 0;font-size:13px}.spu-note .i{flex:none;margin-top:2px}
.spu-warn{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--warn);border-radius:8px;padding:8px 10px;margin:8px 0;font-size:13px}.spu-warn .i{flex:none;margin-top:2px}
.spu-mark{display:flex;gap:6px;align-items:flex-start;margin:4px 0;font-size:12.5px}.spu-mark .i{flex:none;margin-top:2px}`);
  /* CU-06: these actions (role changes, removals, ownership, deleting a space's data …) run only from controls inside the
     panel this module drew, never from a data-act / data-form copied into other markup */
  Object.keys(ACT).filter(k => /^(form:)?(sp[ux]|rsp)-/.test(k)).forEach(k => {
    const f = ACT[k]; ACT[k] = (el, ...a) => (V.root && V.root.isConnected && V.root.contains(el) ? f(el, ...a) : undefined);
  });
  X.registerUI({ open, joinFlow, view: V });
})();
