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
 * any number of segments, also none), rule (a role name: the lowest role allowed; {deny: reason}: nobody)].
 */

const ROLES = ["viewer", "commenter", "editor", "admin", "owner"];
/** pending: joined through an approve-mode invite and not approved yet (may only read its own status). */
const RANK = Object.freeze({ pending: 0, viewer: 1, commenter: 2, editor: 3, admin: 4, owner: 5 });
const rankOf = role => (Object.prototype.hasOwnProperty.call(RANK, role) ? RANK[role] : -1);

const deny = reason => ({ deny: reason });
const PERSONAL = deny("not available in shared spaces v1: it acts on the server token's personal library (secret addresses, tokens, integrations, outgoing requests)");

const POLICY = [
  // ---- sync (plan 2.3: viewers read and pull; editors push) ----
  ["GET HEAD", "data", "viewer"],
  ["PUT", "data", "editor"],
  ["POST", "delta", "viewer"], // a pull; pushing entries, records, settings or a sealed batch needs editor (src/app.js canWrite)
  // ---- REST over the space's library ----
  ["GET HEAD", "tasks/**", "viewer"],
  ["POST PATCH DELETE", "tasks/**", "editor"],
  ["GET HEAD", "projects/**", "viewer"],
  ["POST PATCH DELETE", "projects/**", "editor"],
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
  ["PUT DELETE", "attachments/**", "editor"],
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
  ["POST", "spaces/:id/comments", "commenter"], // S4: add, edit-own, delete-own comments (src/spaces.js); the commenter's only write
  // S8 (src/space-e2e.js): end-to-end encrypted spaces. The roster's own signed rules decide what a POST may do (any member
  // may leave or claim a node for itself; admins and the owner manage); members read the roster, their own key wraps and the
  // sealed comment operations
  ["GET HEAD", "spaces/:id/comments", "viewer"],
  ["GET HEAD POST", "spaces/:id/roster", "viewer"],
  ["GET HEAD", "spaces/:id/keys/mine", "viewer"],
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
  ["*", "email-in/**", deny("public route (a path secret of a personal library is the credential)")],
  // ---- not in spaces v1 (plan 2.3, last row) ----
  // ---- the live channel (step S6, src/live.js): every member receives, and sends presence and cursors; "op" and "changed"
  // messages need editor (checked by the route, like a delta push) ----
  ["GET", "live", "viewer"],
  ["POST", "live", "viewer"],
  ["*", "events", deny("the live channel of shared spaces is /v1/live (step S6); /v1/events is the personal library's")],
  ["*", "presence", deny("presence in shared spaces goes over /v1/live (step S6)")],
  ["*", "signal", deny("direct sync's signalling relay (step P6, src/signal.js) takes server tokens only; it refuses members itself, before this gate")],
  ["*", "convert", deny("document conversion (LibreOffice) is a server-token feature: it is resource-heavy and stores nothing a space needs; members convert with their personal token")],
  // S4: publishing a space's content to the web (a public link anyone can open) is a decision for the space's admins and
  // owner, like inviting people; editors and below cannot publish (nor list, update or unpublish) the space's items
  ["*", "publish", "admin"],
  ["*", "publish/**", "admin"],
  ["*", "capture", deny("capture is not available to member tokens (SRV2-04: a capture replay could read records)")],
  ["*", "api-tokens/**", PERSONAL],
  ["*", "capture-tokens/**", PERSONAL],
  ["*", "calendar-feed", PERSONAL],
  ["*", "mcp-url", PERSONAL],
  ["*", "broker-url", PERSONAL],
  ["*", "integrations/**", PERSONAL],
  ["*", "push/**", PERSONAL],
  ["*", "hooks/**", PERSONAL],
  ["*", "plugins/**", PERSONAL],
  ["*", "fetch-ics", PERSONAL],
  ["*", "link-preview", PERSONAL],
  ["*", "unsplash/**", PERSONAL],
].map(([m, p, rule]) => Object.freeze({ methods: m === "*" ? null : new Set(m.split(" ")), pattern: p.split("/"), path: p, rule }));

function matches(pattern, seg) {
  for (let i = 0; i < pattern.length; i++) {
    if (pattern[i] === "**") return true;
    if (i >= seg.length) return false;
    if (pattern[i][0] === ":") continue;
    if (pattern[i] !== seg[i]) return false;
  }
  return pattern.length === seg.length;
}

/** The decision for a member of `role` on method M and path segments seg (below /v1):
    {allow, min (the lowest role allowed, when an entry allows anyone), reason, entry}. */
function decide(role, M, seg) {
  const e = POLICY.find(x => (!x.methods || x.methods.has(M)) && matches(x.pattern, seg));
  if (!e) return { allow: false, min: null, reason: "this route is not available to shared-space members", entry: null };
  if (typeof e.rule !== "string") return { allow: false, min: null, reason: e.rule.deny, entry: e };
  return { allow: rankOf(role) >= RANK[e.rule], min: e.rule, reason: rankOf(role) >= RANK[e.rule] ? null : `this needs the ${e.rule} role in the space`, entry: e };
}

/** Every route family POLICY names (the first segment of each pattern). */
const families = () => [...new Set(POLICY.map(e => e.pattern[0]))];

module.exports = { ROLES, RANK, rankOf, POLICY, decide, matches, families };
