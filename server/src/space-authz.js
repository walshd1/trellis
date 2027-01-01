"use strict";
/**
 * The role gate of shared spaces (docs/P2P-MULTIUSER-PLAN.md 2.3; src/spaces.js). Node built-ins only, no state.
 *
 * A member token (tmem_…, one member of one space) is checked here before any /v1 route runs (src/app.js v1(), the same
 * place checkScope runs for API tokens). DEFAULT DENY: a request is allowed only when the first POLICY entry that matches
 * its method and path names a role the member has; an entry with {deny} and a path no entry matches are refused with
 * 403 {code: "space_forbidden"}. The member's role is read from space.json on every request (src/spaces.js), so a role
 * change or a removal applies to the next request, and Store.update re-checks it under the namespace lock (an in-flight
 * request is refused too).
 *
 * POLICY is also the route register of /v1: every route family (first path segment after /v1) the server has must be
 * named here, as a role or as {deny: reason}. test/space-authz.test.js finds the families in the source of every
 * src/*.js file (seg[0] === "x" comparisons, "/v1/x" strings and /v1/x regular expressions) and fails for a family with
 * no entry, so a builder who adds a route decides what a member may do with it; it fails as well for an entry whose
 * family no longer exists. Granting a role (rather than {deny}) also needs the test's own expectation table changed.
 *
 * Entry: [methods ("GET HEAD", "*" = any), path pattern below /v1 (segments: a literal, ":x" = any one segment, "**" =
 * any number of segments, also none), rule (a role name: the lowest role allowed; {deny: reason}: nobody; scoped(min):
 * the role min, or, for a member holding project roles or page shares (src/space-share.js), any member: the route then
 * checks the member's rank on each record it touches (src/space-content.js scope rules, comments, live editing))].
 *
 * Guests (round 10: a member of role "guest", src/space-share.js) are not ranked: GUEST is their whole list, default deny
 * (the space's name, the pages shared with them, comments, leaving; G11: the projects shared with them, read through a fixed
 * field list, and intake into one). Nothing of POLICY applies to a guest.
 */

const ROLES = ["viewer", "commenter", "editor", "admin", "owner", "guest"]; // ROLES[rank - 1] names a rank (guest: no rank)
/** pending: joined through an approve-mode invite and not approved yet (may only read its own status). */
const RANK = Object.freeze({ pending: 0, viewer: 1, commenter: 2, editor: 3, admin: 4, owner: 5 });
const rankOf = role => (Object.prototype.hasOwnProperty.call(RANK, role) ? RANK[role] : -1);

const deny = reason => ({ deny: reason });
/** min for everyone; any member (viewer and up) with project roles or page shares, checked per record by the route. */
const scoped = min => ({ min, scoped: "viewer" });
const PERSONAL = deny("not available in shared spaces v1: it acts on the server token's personal library (secret addresses, tokens, integrations, outgoing requests)");

const POLICY = [
  // ---- sync (plan 2.3: viewers read and pull; editors push) ----
  ["GET HEAD", "data", "viewer"],
  ["PUT", "data", scoped("editor")], // a member with project roles: the scope rules check every record it changes
  ["POST", "delta", "viewer"], // a pull; pushing entries, records, settings or a sealed batch needs editor (src/app.js canWrite)
  // ---- REST over the space's library ----
  ["GET HEAD", "tasks/**", "viewer"],
  ["POST PATCH DELETE", "tasks/**", scoped("editor")],
  ["GET HEAD", "projects/**", "viewer"],
  ["POST PATCH DELETE", "projects/**", scoped("editor")],
  ["GET HEAD", "areas/**", "viewer"],
  ["POST PATCH DELETE", "areas/**", "editor"],
  ["GET HEAD", "sections/**", "viewer"],
  ["POST PATCH DELETE", "sections/**", "editor"],
  ["GET HEAD", "search", "viewer"],
  ["*", "people", deny("the people list (round 10, N7) is for server and API tokens")],
  ["*", "contexts/**", deny("Taskwarrior contexts (the command line's context command) are for server and API tokens in v1")],
  ["*", "import", deny("importing a Taskwarrior file is for server and API tokens in v1")],
  ["*", "webdav/**", PERSONAL],
  ["GET HEAD", "pages/**", "viewer"],
  // ---- attachments and blobs (the space's own storage budget) ----
  ["POST DELETE", "attachments/orphans", "admin"], // deletes files nobody references
  ["GET HEAD", "attachments/**", "viewer"],
  ["PUT DELETE", "attachments/**", scoped("editor")], // with project roles or page shares: editor on every record naming the file (src/handlers/attachments.js attachmentWritable)
  // ---- the space itself (src/spaces.js) ----
  ["GET HEAD", "spaces/:id", "pending"],
  ["PATCH", "spaces/:id", "admin"],
  ["DELETE", "spaces/:id", "owner"],
  ["GET HEAD POST", "spaces/:id/invites", "admin"], // invites for roles the inviter may grant (admins: editor and below)
  ["DELETE", "spaces/:id/invites/:iid", "admin"],
  ["POST", "spaces/:id/members/:mid", "admin"], // role changes and approvals; admins never grant admin (src/spaces.js)
  ["DELETE", "spaces/:id/members/:mid", "viewer"], // leave (yourself); removing others: admin (editors and below) / owner
  ["POST", "spaces/:id/transfer", "owner"],
  ["GET HEAD", "spaces/:id/audit", "admin"],
  ["POST", "spaces/:id/comments", scoped("commenter")], // S4: add, edit-own, delete-own comments (src/spaces.js); the commenter's only write
  // round 10 (src/space-share.js): pages shared with chosen members and guests, project roles; the routes check each page
  ["GET HEAD", "spaces/:id/shared/**", "viewer"],
  ["PUT", "spaces/:id/shared/:pid", "viewer"], // editor on that page (a share, a project role or the space role)
  ["GET HEAD POST", "spaces/:id/shares", "admin"],
  ["GET HEAD POST", "spaces/:id/project-roles", "admin"],
  ["GET HEAD POST", "spaces/:id/project-shares", "admin"], // G11: a guest's access to one project (src/space-share.js)
  // S8 (src/space-e2e.js): end-to-end encrypted spaces. The roster's own signed rules decide what a POST may do (any member
  // may leave or claim a node for itself; admins and the owner manage); members read the roster, their own key wraps and the
  // sealed comment operations
  ["GET HEAD", "spaces/:id/comments", "viewer"],
  ["GET HEAD POST", "spaces/:id/roster", "viewer"],
  ["GET HEAD", "spaces/:id/keys/mine", "viewer"],
  // WS4 (src/space-convert.js): the owner turns on end-to-end encryption (G9); a member's device registers its keys once in a
  // converted space; a member's device restored from the recovery phrase continues (plain) or waits to be let in (e2e, G10)
  ["POST", "spaces/:id/convert", "owner"],
  ["POST", "spaces/:id/keys", "viewer"],
  ["POST", "spaces/:id/rejoin", "viewer"],
  // round "collab" (src/space-collab.js): the chat (viewers read; commenters and up post, edit and delete their own), notices
  // (mentions: commenters and up send; each member reads only its own inbox) and the member's own push subscription
  ["GET HEAD", "spaces/:id/chat", "viewer"],
  ["POST", "spaces/:id/chat", "commenter"],
  ["POST", "spaces/:id/notify", "commenter"],
  ["GET HEAD", "spaces/:id/inbox", "viewer"],
  ["GET HEAD POST DELETE", "spaces/:id/push", "viewer"],
  ["*", "spaces", deny("listing and creating spaces needs a server token")],
  ["*", "spaces/**", deny("no such space route")],
  // ---- public routes: the bearer token is not read, so a member token adds nothing ----
  ["*", "join/**", deny("public route (the invite secret is the credential; answered before authentication)")],
  ["*", "health", deny("public route (answered before authentication)")],
  ["*", "abuse/**", deny("public route (proof-of-work challenges of the abuse controls, package p-edge src/edge.js; answered before authentication)")],
  ["*", "replica/**", deny("the primary's replica API (package n-ha, src/ha.js): its own replica token, answered before authentication")],
  ["*", "email-in/**", deny("public route (a path secret of a personal library is the credential)")],
  ["*", "connect/**", deny("public route (the connect endpoint, src/connect.js: a connection token is the credential; answered before authentication)")],
  ["*", "connectors/**", PERSONAL], // the connect endpoint's connections (src/connect.js manage): the library's own token
  // ---- not in spaces v1 (plan 2.3, last row) ----
  // ---- the live channel (step S6, src/live.js): every member receives, and sends presence and cursors; "op" and "changed"
  // messages need editor (checked by the route, like a delta push) ----
  ["GET", "live", "viewer"],
  ["POST", "live", "viewer"],
  ["*", "events", deny("the live channel of shared spaces is /v1/live (step S6); /v1/events is the personal library's")],
  ["*", "presence", deny("presence in shared spaces goes over /v1/live (step S6)")],
  ["*", "signal", deny("direct sync's signalling relay (step P6, src/signal.js) takes server tokens only; it refuses members itself, before this gate")],
  ["*", "convert", deny("document conversion (LibreOffice) is a server-token feature: it is resource-heavy and stores nothing a space needs; members convert with their personal token")],
  ["*", "models/**", deny("speech models (wave H, src/models.js) are for server and API tokens: members download them with their personal token")],
  // S4: publishing a space's content to the web (a public link anyone can open) is a decision for the space's admins and
  // owner, like inviting people; editors and below cannot publish (nor list, update or unpublish) the space's items
  ["*", "publish", "admin"],
  ["*", "publish/**", "admin"],
  ["*", "capture", deny("capture is not available to member tokens (SRV2-04: a capture replay could read records)")],
  ["*", "api-tokens/**", PERSONAL],
  ["*", "recovery", PERSONAL], // wave G: recovery-phrase sign-in (a library's own token only)
  ["*", "access/**", PERSONAL], // what opens the library from outside, and cutting it off (src/handlers/access.js)
  ["*", "devices/**", PERSONAL], // j-devices: the library's devices, pairing and removal (src/devices.js)
  ["*", "setup-key", PERSONAL], // j-devices: rotating the library's setup key
  ["*", "capture-tokens/**", PERSONAL],
  ["*", "calendar-feed", PERSONAL],
  ["*", "mcp-url", PERSONAL],
  ["*", "mcp-keys/**", PERSONAL],
  ["*", "broker-url", PERSONAL],
  ["*", "integrations/**", PERSONAL],
  ["*", "push/**", PERSONAL],
  ["*", "hooks/**", PERSONAL],
  ["*", "oauth/**", PERSONAL], // Google token exchange for the web page (src/oauth-google.js)
  ["*", "workspace/**", PERSONAL], // wave Q: Microsoft 365 / Google Workspace connections (src/int-ws.js)
  ["*", "plugins/**", PERSONAL],
  ["*", "fetch-ics", PERSONAL],
  ["*", "link-preview", PERSONAL],
  ["*", "unsplash/**", PERSONAL],
  ["*", "nextcloud/**", PERSONAL], // wave Q: Nextcloud and CalDAV accounts (src/int-nextcloud.js)
  ["*", "chat-notify/**", PERSONAL],
  ["*", "suites/**", PERSONAL],
].map(([m, p, rule]) => Object.freeze({ methods: m === "*" ? null : new Set(m.split(" ")), pattern: p.split("/"), path: p, rule }));

/** A guest's whole list (default deny): [methods, pattern]. */
const GUEST = [
  ["GET HEAD", "spaces/:id"], // the space's name and the guest's own entry (src/spaces.js view)
  ["GET HEAD", "spaces/:id/shared/**"],
  ["PUT", "spaces/:id/shared/:pid"],
  ["POST", "spaces/:id/comments"], // on a page shared with it for comments or edits (G11: or a task of a project shared with it)
  ["GET HEAD", "spaces/:id/guest-projects/**"], // G11: the projects shared with it, one project with its tasks (fixed fields)
  ["POST", "spaces/:id/guest-projects/:pid/intake"], // G11: add a task to a project shared with it at the intake level
  ["DELETE", "spaces/:id/members/:mid"], // leave (yourself only: src/spaces.js)
].map(([m, p]) => Object.freeze({ methods: new Set(m.split(" ")), pattern: p.split("/"), path: p }));

function matches(pattern, seg) {
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "**") return true;
    if (i >= seg.length) return false;
    if (pattern[i][0] === ":") continue;
    if (pattern[i] !== seg[i]) return false;
  }
  return pattern.length === seg.length;
}

/** The decision for a member of `role` on method M and path segments seg (below /v1); hasGrants: the member holds project
    roles or page shares (a scoped entry then lets it through for the route's per-record check):
    {allow, min (the lowest role allowed, when an entry allows anyone), scoped?, guest?, reason, entry}. */
function decide(role, M, seg, hasGrants = false) {
  if (role === "guest") {
    const g = GUEST.find(x => x.methods.has(M) && matches(x.pattern, seg));
    return g ? { allow: true, min: null, guest: true, reason: null, entry: g } : { allow: false, min: null, guest: true, reason: "a guest reaches only the pages shared with it", entry: null };
  }
  const e = POLICY.find(x => (!x.methods || x.methods.has(M)) && matches(x.pattern, seg));
  if (!e) return { allow: false, min: null, reason: "this route is not available to shared-space members", entry: null };
  if (e.rule.deny) return { allow: false, min: null, reason: e.rule.deny, entry: e };
  const min = typeof e.rule === "string" ? e.rule : e.rule.min;
  if (rankOf(role) >= RANK[min]) return { allow: true, min, reason: null, entry: e };
  if (e.rule.scoped && hasGrants && rankOf(role) >= RANK[e.rule.scoped]) return { allow: true, min: e.rule.scoped, scoped: true, reason: null, entry: e };
  return { allow: false, min, reason: `this needs the ${min} role in the space`, entry: e };
}

/** Every route family POLICY names (the first segment of each pattern). */
const families = () => [...new Set(POLICY.map(e => e.pattern[0]))];

module.exports = { ROLES, RANK, rankOf, POLICY, GUEST, decide, matches, families };
