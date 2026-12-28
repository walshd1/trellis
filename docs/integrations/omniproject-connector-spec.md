# A Trellis connector for OmniProject (spec)

Status: proposal for the OmniProject side. Nothing here is written into the OmniProject repository; this page describes what
a Trellis connector there would need from Trellis, so the OmniProject maintainers can build it when they choose.

## Why

Trellis already reaches OmniProject (docs/integrations/omniproject.md): it reads the items assigned to a person, refreshes
on OmniProject's webhook, and sends reminders through OmniProject's notification routing. The other direction is missing:
OmniProject cannot show a person's Trellis tasks (their own GTD next actions, often the bulk of what they actually do) next
to the Jira, ServiceNow and SAP items it already shows. A Trellis entry in OmniProject's backend catalogue would close that
gap and fits OmniProject's "no second copy" rule, because Trellis stays the system of record for those tasks.

There is already one bridge: Trellis implements OmniProject's broker HTTP binding (`POST /broker/<secret>`,
server/src/broker.js, server/README.md "OmniProject broker"), so an OmniProject deployment can use one Trellis library as
its whole backend. A connector is different: Trellis would be one backend among several, read through the normal
connector path, for the tasks of the signed-in person.

## Shape on the OmniProject side

- A manifest `lib/backend-catalogue/vendors/backends/trellis.json` like the other vendors: id `trellis`, label
  `Trellis`, kind `task`, capabilities `{ tasks: true, issues: false, financials: false, scheduling: true }` (due and start
  dates), auth by bearer token, and the actions below.
- Mapped to OmniProject's GTD `Task` entity (openapi `Task`): Trellis is a GTD tool, so its statuses map one to one
  (`inbox`, `next`, `waiting`, `scheduled`, `someday`, `done`, `dropped`), with `context`, `energy`, `waitingOn`,
  `dueDate`, `startDate`, `recurrence`, `tags` and `url`.
- Per-user tokens: each person pastes a Trellis token into their own OmniProject profile (or the operator stores one per
  user in OmniProject's vault). The connector never holds one shared token for everyone.

## What Trellis would expose

These are described generically. A versioned public API (`/api/v1`) is being built in Trellis in parallel; the connector
should call whatever paths that API settles on, with the behaviour below. Today's equivalents under `/v1` are given in
brackets.

| Need | Method and path (generic) | Notes |
| --- | --- | --- |
| Who am I | `GET /api/v1/me` | The token's owner and the scopes it has. Lets OmniProject show "connected as". |
| List tasks | `GET /api/v1/tasks?status=&updatedSince=&project=&limit=&cursor=` | Paged, newest change first. Only the fields above, plus `id`, `title`, `updatedAt`, `projectId`, and a `url` that opens the task in Trellis. [`GET /v1/tasks`] |
| One task | `GET /api/v1/tasks/{id}` | [`GET /v1/tasks/{id}`] |
| Projects | `GET /api/v1/projects` | Id, name, status. OmniProject would show them as Trellis "projects" under one connector. [`GET /v1/projects`] |
| Change status | `PATCH /api/v1/tasks/{id}` `{status}` with `If-Match: <version>` | 412 (or 409) with the current task when the version is stale, so OmniProject's optimistic-concurrency rule (`expectedVersion`) maps directly. [`PATCH /v1/tasks/{id}`, `POST /v1/tasks/{id}/complete`] |
| Create a task | `POST /api/v1/tasks` | For OmniProject's "create task" action and its import. Accepts the GTD fields; returns the task with its id. [`POST /v1/tasks`] |
| Change feed | `GET /api/v1/changes?since=<cursor>` or a signed outbound webhook | So OmniProject's live views don't have to poll every list. Trellis already has signed outbound webhooks (`task.created`, `task.updated`, `task.completed`, `task.deleted`; Settings → Automation, docs/automation.md); a connector can subscribe its n8n webhook node to those. |

Requirements on those endpoints:

- **Tokens with scopes.** A token limited to read, or to read and write, and optionally to some projects (Trellis API
  tokens already work this way: `read`, `write`, project limits). OmniProject's ruleset decides what a person may change;
  Trellis enforces what the token may change.
- **No second copy.** Responses carry only what the connector maps; OmniProject caches nothing beyond its short read
  cache, which matches its own rules.
- **Loop guard.** Writes accept an `origin` (or `X-Origin`) value, and Trellis's webhook deliveries say who made the change,
  so OmniProject can drop the echo of its own writes (its `lastUpdatedBy` / `origin` rule).
- **Encrypted libraries.** A Trellis library with end-to-end encryption cannot be read by the server, so the API answers
  409 for it. The connector should show that plainly ("this Trellis library is encrypted") rather than as an error.

## What Trellis needs from OmniProject

For Trellis to write statuses back (completing a linked Jira item from Trellis, docs/integrations/omniproject.md "Writing
back"), OmniProject would need a credential a program may write with. Today `API_TOKENS` are read-only by design
(`routes/index.ts` `requireAuth`). One way that keeps OmniProject's safety posture:

- A token kind with an explicit write scope and a role cap, for example `API_TOKENS_WRITE=<token>@<programmeId>:contributor`,
  allowed only on the issue and task update routes, going through the same ruleset, scope guard and audit as a person,
  and recorded with an autonomous-actor identity (OmniProject already models `automation` and `agent` principals).
- Or OAuth 2.0 with a user-delegated grant (authorisation code with PKCE) so Trellis acts as the person who connected it.

Until then, Trellis reads, refreshes and notifies, and says plainly that write-back is refused.
