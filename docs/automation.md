# Automation recipes: Zapier, Make, IFTTT, Slack and your own scripts

Your Trellis Sync server can talk to other apps in three ways. Set them up in Trellis under **Settings → Integrations → Automation** (installed web app or Trellis apps connected to the server), or with the REST calls below. All of them need a server token (`TRELLIS_SYNC_TOKENS`); scoped API tokens can't manage them.

| What | Direction | Where |
| --- | --- | --- |
| Outgoing webhooks | Trellis → other app, on *task created / changed / completed / deleted* | `PATCH /v1/hooks {"outgoing": [...]}` |
| Incoming webhook address | other app → new Trellis task | `POST /v1/hooks/incoming` → a private URL |
| Slack daily digest | Trellis → a Slack channel, once a day | `PATCH /v1/hooks {"slack": {...}}` |
| Slack reminders and Send to Slack | Trellis → a Slack channel, when a reminder comes due / from the task menu | `PATCH /v1/hooks {"slack": {"reminders": true}}`, `POST /v1/hooks/slack/send` |
| Capture from Slack | a Slack slash command or message action → new Inbox task | `POST /v1/hooks/slack/capture` → a private request URL |

The examples use `$SYNC` for your server address and `$TOKEN` for your token.

## Outgoing webhooks

```bash
curl -X PATCH "$SYNC/v1/hooks" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{
  "outgoing": [{"url": "https://hooks.zapier.com/hooks/catch/123/abc", "events": ["task.created", "task.completed"], "label": "Zapier"}]
}'
```

The answer contains `secrets: {"<hook id>": "whsec_…"}`: the signing secret, shown only this once (send `"rotateSecret": true` with the hook's `id` for a new one). To change the list later, send the whole `outgoing` array again with each hook's `id`.

Each event is a `POST` with a JSON body:

```json
{ "id": "6c0b…", "event": "task.completed", "createdAt": "2026-11-17T09:02:00.000Z",
  "task": { "id": "…", "title": "Draft the Q4 report", "notes": "", "status": "done", "priority": 0, "due": "2026-11-20", "planned": null, "start": null,
            "projectId": "…", "project": "Work", "tags": ["work"], "contexts": [], "completedAt": 1795424520000, "updatedAt": 1795424520000, "createdAt": 1795420800000 } }
```

Events: `task.created`, `task.updated` (any change), `task.completed`, `task.deleted`. They fire for every way a task changes on the server: the apps' sync, the REST API, CalDAV, e-mail-in, the capture webhook, MCP and incoming webhooks. Turning a hook on doesn't replay tasks that already exist.

Headers:

| Header | Value |
| --- | --- |
| `X-Trellis-Event` | the event name (`ping` for **Send test**) |
| `X-Trellis-Delivery` | delivery id (the same on every retry, so you can drop duplicates) |
| `X-Trellis-Timestamp` | Unix seconds when this attempt was sent |
| `X-Trellis-Signature` | `sha256=` + hex HMAC-SHA-256 of `<timestamp>.<raw body>` with the signing secret |

**Retries.** Anything other than a 2xx answer (or no answer within 10 seconds) is retried after 1, 5, 30, 120 and 720 minutes, then dropped. The last 50 deliveries are listed in `GET /v1/hooks` (`deliveries`).

**Check the signature** (Node):

```js
const crypto = require("node:crypto");
function verify(req, rawBody, secret) {
  const ts = req.headers["x-trellis-timestamp"];
  const want = "sha256=" + crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const got = String(req.headers["x-trellis-signature"] || "");
  const fresh = Math.abs(Date.now() / 1000 - Number(ts)) < 300; // refuse old replays
  return fresh && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
```

Webhook addresses must be public `https://` (or `http://`) addresses. A receiver on your own network (`localhost`, `10.x`, `192.168.x` …) only works when the server operator lists it in `TRELLIS_SYNC_HOOK_ALLOW_HOSTS`. The same rule applies to the Slack digest and Web Push endpoints. The server checks the address's DNS when you save it and again before every delivery (a name that later points at a private address is refused), connects only to the address it checked, and does not follow redirects. A delivery that could not reach its target shows "the address could not be reached", without details.

### Zapier

1. New Zap → trigger **Webhooks by Zapier → Catch Hook**. Copy the URL Zapier shows.
2. In Trellis, add it as a webhook, pick the events, press **Send test**.
3. In Zapier, **Test trigger**: the fields appear as `task__title`, `task__due`, `event` and so on. Add a **Filter** step on `event` if one hook carries several events.
4. Add any action (Google Sheets row, Gmail, Todoist …).

### Make (Integromat)

1. New scenario → **Webhooks → Custom webhook** → Add → copy the address.
2. Add it in Trellis and press **Send test**; Make learns the data structure from it ("Redetermine data structure" if you change events later).
3. Use a **Router** with a filter on `event` to branch per event.

### IFTTT

IFTTT's **Webhooks** service receives events at `https://maker.ifttt.com/trigger/<event name>/json/with/key/<your key>`. Add that address in Trellis; in the applet's action, the JSON is available as `{{JsonPayload}}`.

## Incoming webhook: create tasks from other apps

```bash
curl -X POST "$SYNC/v1/hooks/incoming" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"label": "Zapier"}'
# → {"id": "…", "url": "https://sync.example.com/hooks/in/thin_…", …}   (the URL is shown once; up to 10 addresses)
```

The URL is the credential: anyone with it can add tasks (only add tasks). Revoke it with `DELETE /v1/hooks/incoming/<id>` or in Settings.

Send a `POST` with JSON, a form (`application/x-www-form-urlencoded`) or plain text:

| Field | Also accepted | Meaning |
| --- | --- | --- |
| `title` | `text`, `name`, `summary`, `content`, `value1` | Task title, read like Quick add (dates, `#tags`, `@contexts`, `+Project` in your quick-add style). Send `"raw": true` to take it literally. |
| `notes` | `description`, `body`, `value2` | Notes |
| `due` | `due_date`, `dueDate`, `value3` | `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM` |
| `project` | `list` | Project name; created when it doesn't exist (the task then goes to Next instead of the Inbox) |
| `tags` | | Array or comma-separated text |
| `priority` | | 0 – 5 |
| `id` | `external_id` | Your own id: sending the same id again doesn't add a second task (answers `200 {"ok": true, "id": "…", "replayed": true}`, without the task's title) |

```bash
curl -X POST "https://sync.example.com/hooks/in/thin_…" -H "Content-Type: application/json" \
  -d '{"title": "Reply to Ana tomorrow 9am #email", "notes": "https://mail.example/123", "id": "gmail-123"}'
# → 201 {"ok": true, "id": "…", "title": "Reply to Ana", "replayed": false}
```

- **Zapier**: action **Webhooks by Zapier → POST**, URL = the incoming address, payload type *json*, data `title` = the trigger's subject (and `id` = its id to avoid duplicates).
- **Make**: module **HTTP → Make a request**, method POST, body type *Raw*, content type JSON.
- **IFTTT**: action **Webhooks → Make a web request**, method POST, content type `application/json`, body `{"value1": "{{Subject}}", "value2": "{{BodyPlain}}"}` (IFTTT's own `value1`–`value3` names work as-is).
- **Apple Shortcuts / Tasker / scripts**: any HTTP POST.

## Slack daily digest

1. In Slack: **Apps → Incoming Webhooks** (or a Slack app with *Incoming Webhooks* on) → pick a channel → copy the `https://hooks.slack.com/services/…` address.
2. In Trellis: Settings → Integrations → Automation → *Slack daily digest*: paste it, choose a time, turn the digest on. **Post now** sends one right away.

```bash
curl -X PATCH "$SYNC/v1/hooks" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"slack": {"url": "https://hooks.slack.com/services/T000/B000/XXXX", "digest": true, "time": "08:00"}}'
```

The digest lists overdue and due-today tasks (the same rules as the e-mail digest) once a day, at or after the chosen time in the server's time zone. The address is stored on the server and never shown again.

### Slack reminders and Send to Slack

With the webhook address saved, Settings → Integrations → *Slack: reminders, capture and sending tasks* has two more options:

- **Post reminders to Slack when they come due**: each reminder (the same times as e-mail reminders: a reminder's own time, or its offset from the start or due time) is posted once, within a minute of its time.
- **Send to Slack** in a task's menu (right-click or ⋯) posts the selected tasks: title, project, due date, the start of the notes and, when the server knows its public address (`TRELLIS_SYNC_PUBLIC_URL`), an *Open in Trellis* link. Your device writes the message, so this works for end-to-end encrypted accounts too (reminders need the server to read your tasks, so they don't).

```bash
curl -X PATCH "$SYNC/v1/hooks" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"slack": {"reminders": true}}'
curl -X POST "$SYNC/v1/hooks/slack/send" -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"task": {"title": "Review the budget", "project": "Work", "due": "2026-11-19T15:00", "notes": "Numbers in the sheet"}}'
```

### Capture from Slack (slash command and message action)

This needs a Slack app of your own (free; nothing is sent to Slack's app directory):

1. <https://api.slack.com/apps> → **Create New App** → *From scratch* → pick your workspace.
2. **Basic Information → App Credentials**: copy the **Signing Secret**.
3. In Trellis: Settings → Integrations → *Slack: reminders, capture and sending tasks* → *Add tasks from Slack*: paste the signing secret → **Save and create the request URL**. Copy the URL (`https://sync.example.com/slack/in/tslk_…`); it is shown once. Creating a new one replaces the old; **Turn off capture** revokes it.
4. Back in the Slack app: **Slash Commands → Create New Command**: command `/trellis`, request URL = that URL, short description *Add a task to Trellis*.
5. Optional, to turn any message into a task: **Interactivity & Shortcuts** → turn on, request URL = the same URL → **Create New Shortcut** → *On messages*, callback ID `trellis_add`.
6. **Install to Workspace**.

`/trellis Call Sam tomorrow 3pm #work` adds an Inbox task read like Quick add and answers only you. The message shortcut adds the message with its first line as the title and the rest, the sender and the channel in the notes; using it twice on the same message adds it once. The server refuses every request without Slack's valid signature (HMAC-SHA256 of the request with your signing secret; requests older than five minutes are refused too), and it never contacts Slack's `response_url`. The signing secret stays on the server and is never shown again. The server must be reachable from the internet over `https` for Slack to call it. Anyone in the Slack workspace where you install the app can use its command and shortcut, so install it in a workspace whose members you trust to add tasks to your Inbox.

## Notifications with Trellis closed (Web Push)

Not an automation, but set up the same way: in the installed web app, Settings → Reminders → *Notifications with Trellis closed* → **Turn on for this device**. The server pushes each due reminder to every subscribed device; the notification's **Complete** and **Snooze 10 min** buttons work without opening Trellis. The Trellis desktop and mobile apps schedule reminders on the device instead, and the claude.ai page can't receive push messages.

## Your own plug-in catalogue

Settings → Integrations → *Install plug-ins* can list a catalogue from any address (downloaded through your sync server or the Trellis apps). The file:

```json
{ "format": "trellis-plugin-index", "version": 1, "name": "Our team's plug-ins",
  "plugins": [
    { "id": "com.example.timer", "name": "Timer", "version": "1.2.0", "description": "…", "author": "…",
      "url": "https://example.com/plugins/timer-1.2.0.zip", "sha256": "<hex SHA-256 of the ZIP>" } ] }
```

A plug-in package is a ZIP with `manifest.json` (`{"manifestVersion": 1, "id": "com.example.timer", "name": "Timer", "version": "1.2.0", "main": "plugin.js", "minTrellis": "2.0.0", "permissions": ["tasks.read"]}`) and the `main` file, which runs like a pasted plug-in (sandboxed, task API only). When `sha256` is given, a download that doesn't match is refused. Entries may also carry `manifest` and `code` inline instead of `url`.
