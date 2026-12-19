# OmniProject

[OmniProject](https://github.com/walshd1/Omniproject) (Apache-2.0) is a hub over other project tools: Jira, ServiceNow,
SAP, OpenProject and some 40 more. Connect Trellis to it once and the work assigned to you in any of those tools shows up
in Trellis as linked tasks, without a separate connection to each tool.

Everything here is optional and off until you set it up. It runs on your Trellis Sync server (the hub does not usually
answer requests from a web page), so connect a sync server first (Settings → Sync).

## What it does

- **Linked tasks.** Items assigned to you in OmniProject come in as tasks in an "OmniProject" project, each with a link
  back and the tool's name, for example "Jira via OmniProject · Engineering". Both kinds of OmniProject item are read:
  issues (work items) of every project, and its GTD tasks if your hub has them.
- **Only a live window.** OmniProject keeps no copy of your data; every read goes to the tool that owns it. Trellis
  follows the same rule: a linked task holds only the item's id, title, status, due date and link. The description,
  labels, custom fields and money fields are never copied. Trellis refreshes them on the automatic sync interval for task sources, or straight away when OmniProject's webhook says something changed.
- **Closed there, completed here.** An item done or cancelled in its tool is completed in Trellis on the next refresh.
- **Completed here, closed there (when allowed).** With "Completing the task closes it there" on, completing a linked task
  sends the new status back (`PATCH /api/projects/{project}/issues/{id}` with `origin: "trellis"` and the item's version,
  or `PATCH /api/tasks/{id}`). OmniProject's API tokens are read-only today, so your hub refuses this with "API token
  is read-only" and Trellis says so under the source's last error. The status stays as it is in the tool. See
  "Writing back" below.
- **Notifications through OmniProject.** Reminders that come due can go to OmniProject's notification ingest. Its routing
  rules pass them on to Slack, Teams, e-mail and so on, so you set up chat in one place. When OmniProject routes a
  reminder to no chat channel (or cannot be reached), the Slack incoming webhook you saved under Settings → Automation
  posts it instead, unless Slack reminders are already on there (so nothing is posted twice).
- **Adding tasks from Slack** is already in Trellis: the `/trellis` slash command and message action under Settings →
  Slack (docs/automation.md). OmniProject has no slash command of its own, so nothing new is needed for this.

## Setup

### 1. In OmniProject (your OmniProject operator does this)

1. **An API token for Trellis.** OmniProject reads `API_TOKENS` (comma-separated). Make one with
   `openssl rand -hex 32` and add it. To limit Trellis to some programmes, add `@<programmeId>` (or
   `@<progA>|<progB>`) after the token. These tokens are read-only: they can read projects, issues and tasks but cannot
   change anything.
2. **Optional, for notifications:** set `NOTIFY_INGEST_SECRET` (for example `openssl rand -hex 32`). Check the
   notification routes (`GET /api/setup/notification-routes`): with the shipped routes
   the kinds `assignment` and `mention` go to e-mail, Slack and Teams, `due_soon` and `overdue` to e-mail only, and
   `incident` and `blocker` to PagerDuty, Opsgenie and Slack. The Slack delivery itself is done by OmniProject's broker
   (its Slack channel in the n8n workflow).
3. **Optional, for instant refreshes:** outbound webhooks are an OmniProject premium feature (`webhooks` entitlement). An
   OmniProject admin adds one (`POST /api/webhooks`, admin with a fresh step-up; adding one may need a sign-off there) with the address Trellis gives you in step 3
   below and the event `notification`. OmniProject shows the signing secret once: copy it.

### 2. On the Trellis Sync server (only if the hub is on a private network)

If your OmniProject address resolves to a private or local address (a LAN or VPN host), add its host name to
`TRELLIS_SYNC_SOURCE_ALLOW_HOSTS`, as for any self-hosted task source. Public addresses need nothing. No other settings or
environment variables are needed.

### 3. In Trellis

Settings → Integrations → **OmniProject (Jira, ServiceNow, SAP …)**:

1. **Connect:** your OmniProject address (for example `https://omniproject.example.org`), the API token, and who you are
   in OmniProject: the e-mail address or name that appears as the assignee on your items. Several are fine, separated by
   commas, for example `alex@example.org, Alex Doe` (OmniProject's own "my work" calendar matches the same way, ignoring
   capitals). Optionally list only some project ids, bring in unassigned items too, and turn on write-back. Trellis checks
   the address and token with the hub before saving anything. The token is never shown again.
2. **Show connectors and projects** lists the tools behind your hub (with how many projects each has) and its projects, so
   you can pick project ids for the filter.
3. **Sync now**, or let the automatic sync interval for task sources do it (`sourcesAuto` in `PATCH /v1/integrations`).
4. **Notifications (optional):** paste OmniProject's ingest secret, choose the kind (it decides OmniProject's route;
   `mention` reaches e-mail and chat with the shipped routes), optionally your e-mail in OmniProject (so the in-app bell
   of that user gets it), and turn on "Send reminders to OmniProject". "Send a test" shows which channels OmniProject
   chose.
5. **Refresh on change (optional):** paste the webhook signing secret from step 1.3 and choose "Create the address and
   save". Copy the address it shows (once) into the OmniProject webhook. Requests without a valid signature, older than
   five minutes, or sent twice are refused.

**Disconnect** deletes the token, the ingest secret and the webhook secret from the server and revokes the webhook
address. Linked tasks stay in Trellis as ordinary tasks.

Connecting and disconnecting, and turning notifications on or off, are recorded in the server's audit log
(`integration.connect`, `integration.disconnect`; never the token).

## Writing back

OmniProject only lets a signed-in person change items: its `requireAuth` gate turns any change made with an API token into
`403 API token is read-only`, and there is no token for programs that may write. So with today's OmniProject, Trellis can
read and notify but cannot close items there. Trellis already sends the right request (status, `origin: "trellis"` so the
hub's loop guard can ignore the echo, and `expectedVersion` so a stale change is refused with 409), so write-back works as
soon as OmniProject offers a write-capable credential for programs. What it would need is described in
[omniproject-connector-spec.md](omniproject-connector-spec.md).

## API (sync server)

All with your full sync token; API tokens can't manage integrations.

| Route | What it does |
| --- | --- |
| `GET /v1/integrations/omniproject` | The settings: source (address, identities, filter, `hasToken`, last sync and error), notifications (`hasSecret`, kind, last result), webhook (whether an address and secret exist, last event). Never a token or secret. |
| `POST /v1/integrations/omniproject/connect` | `{baseUrl, token?, user, projects?, includeUnassigned?, writeBack?, projectName?}`: checks the hub, then saves the source (type `omniproject`). Answers the settings plus `catalogue`. |
| `DELETE /v1/integrations/omniproject/connect` | Disconnect (see above). |
| `GET /v1/integrations/omniproject/catalogue` | `{connectors: [{id, name, projects}], projects: [{id, name, connector, via, issues}]}`. |
| `POST /v1/integrations/omniproject/sync` | Refresh now (the same result as `POST /v1/integrations/sources/sync`). |
| `PATCH /v1/integrations/omniproject` | `{notify: {secret?, kind?, target?, fallbackSlack?, on?}, webhookSecret?}`. |
| `POST /v1/integrations/omniproject/notify/test` | Sends a test notification: `{ok, via, dispatch, error}`. |
| `POST` / `DELETE /v1/integrations/omniproject/webhook` | Creates (`{url}`, shown once) or revokes the webhook address. |
| `POST /omni/in/<secret>` | OmniProject's webhook deliveries (public; checked by signature). |

The source also appears in `GET /v1/integrations` like the other task sources, with type `omniproject`.

## What is tested, and against what

Everything is tested against a local stand-in for OmniProject (`server/test/fakes/omniproject-fake.js`) that reproduces the
shapes and rules in OmniProject's own code, and a local Slack receiver. Nothing was run against a real OmniProject
instance, Jira, ServiceNow, SAP or Slack. Tests: `server/test/qc-omniproject.test.js` and `app/test/qc-omniproject.test.js`.

The shapes come from these OmniProject files:

- `lib/api-spec/openapi.yaml`: `Project`, `Issue`, `Task`, `IssueUpdate`, `ConflictResponse`, `Notification`, and the
  paths `/projects`, `/projects/{projectId}/issues`, `/projects/{projectId}/issues/{issueId}`, `/tasks`.
- `artifacts/api-server/src/routes/projects.ts` (`issueEntity`: issue update is `PATCH`, contributor or above; 409 on
  `expectedVersion`) and `lib/entity-pipeline.ts` (`mountEntity`: updates are `PATCH`).
- `artifacts/api-server/src/routes/tasks.ts` (`GET /api/tasks`, `taskEntity`: `PATCH /api/tasks/:taskId`, 501 without a
  task model).
- `artifacts/api-server/src/routes/index.ts` (`requireAuth`: a session, or an API token for `GET` only; 403
  `API token is read-only`) and `lib/api-token.ts` (`API_TOKENS`, `Authorization: Bearer` or `X-API-Key`, programme
  scopes).
- `artifacts/api-server/src/routes/notifications-stream.ts` (`POST /api/notifications/ingest`: `NOTIFY_INGEST_SECRET` as
  Bearer or `X-Notify-Secret`, the body limits, the answer `{delivered, connected, bus, dispatch, severity}`) and
  `lib/backend-catalogue/src/notification-routing.ts` with `lib/backend-catalogue/assets/notification-routes/*.json`
  (the dispatch decision).
- `artifacts/api-server/src/lib/webhooks.ts` and `artifacts/api-server/src/broker/contract.ts` (`OUTBOUND_EVENT_NAMES`,
  `OUTBOUND_HEADERS`, `SIGNATURE_SCHEME`, the `OutboundEvent` envelope).
- `artifacts/api-server/src/lib/calendar-feed.ts` (how an item counts as "mine"), `artifacts/api-server/src/broker/vocabulary.ts`
  (status words meaning done or cancelled), `lib/backend-catalogue/vendors/backends/*.json` (connector ids and names) and
  `lib/backend-catalogue/vendors/notifications/slack.json`.

Not covered: OmniProject's OIDC sign-in (Trellis does not sign in to OmniProject as a person), its MCP endpoint (read-only
tools that duplicate the REST reads used here), its OData feed, and the reverse direction, OmniProject using Trellis as a
backend, which is the separate broker binding (`/broker/<secret>`, server/README.md "OmniProject broker").
