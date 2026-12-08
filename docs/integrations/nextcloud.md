# Nextcloud (and any CalDAV server)

Trellis can connect to a Nextcloud through your own Trellis Sync server. Everything is opt-in: nothing connects until
you add an account in **Settings → Integrations → Nextcloud**, and you can switch the whole feature off on the server
with `TRELLIS_SYNC_NEXTCLOUD=0`.

The server does the talking. The web page and apps never see your Nextcloud password, app password or bot secret: they
are stored in the server's data directory, next to your library, and the API only ever says whether one is set.

| Piece | What it does | Where |
| --- | --- | --- |
| Sign-in | Login Flow v2: Nextcloud asks you to approve, then gives the server an app password | `POST /v1/nextcloud/login`, `/login/poll` |
| Tasks | Task lists (CalDAV VTODO) sync both ways, one Trellis project per list | `src/int-dav-sync.js` |
| Calendar | One calendar's events sync both ways with tasks that have a start time | `src/int-dav-sync.js` |
| Files | Browse your files and add a link to a task (private link or public share) | task menu → Link a Nextcloud file |
| Backups | A daily JSON backup of your library into a Nextcloud folder, keeping the last N | account → Backups |
| Deck | Adds a Deck task source (the existing source in `src/integrations.js`) with the same app password | account → Add Deck |
| Talk | Reminders and a daily digest in a Talk conversation, through a bot | Chat notifications → Talk |
| Matrix | The same in a Matrix room (Element, Tchap) | Chat notifications → Matrix |
| Sign-in for admins | Nextcloud as the OpenID Connect provider for the server's admin page | `TRELLIS_SYNC_OIDC_PRESET=nextcloud` |

## Connecting

1. **Settings → Integrations → Nextcloud → Sign in with Nextcloud.** Type your Nextcloud's address (https only).
2. A Nextcloud page opens. Sign in there and choose **Grant access**. The Trellis page waits; the server polls
   Nextcloud until you approve (at most 20 minutes).
3. The account appears with its calendars and task lists. Each one starts as **Off**.

For another CalDAV server (Open-Xchange, Radicale, Baïkal, a hosted calendar), use **Other CalDAV account** and give
the server's address, your user name and an app-specific password. The server finds your calendars through
`/.well-known/caldav` (RFC 6764), then the principal and calendar home.

Up to five accounts per library. **Disconnect** deletes the stored password and, for Nextcloud, also revokes the app
password on the Nextcloud side. Connecting and disconnecting are written to the audit log.

## Tasks

Set a task list to **Tasks** and pick a project (or let Trellis make one named after the list). Then **Sync now**, or
choose an automatic interval.

- Changes are fetched with `sync-collection` (RFC 6578) when the server supports it, and with a full listing otherwise.
  If Nextcloud says the sync token is no longer valid, Trellis starts again with a full listing.
- Every write uses the item's ETag (`If-Match`, or `If-None-Match: *` for a new item), so Trellis never overwrites a
  change it has not seen. On a conflict (HTTP 412) it fetches the item again and the newer change wins, by the item's
  `LAST-MODIFIED` against the task's own last change.
- A task deleted in Trellis is deleted in the list. A task deleted in the list is deleted in Trellis, unless it was
  changed in Trellis since the last sync (then it is sent back).
- Properties Trellis does not understand are kept when it rewrites an item.

## Calendar events

Set one calendar per account to **Events**. Tasks with a start time in the chosen projects become events; events made in
Nextcloud can be imported as tasks into a project you choose. The engine is the same one the web page uses for Google
and Microsoft calendars. Recurring events, single changed occurrences and cancelled events are left alone.

## Files

Open a task's menu and choose **Link a Nextcloud file**. Browse to the file and pick it. Trellis adds a private link
(`/index.php/f/<file id>`, which works for anyone who can already see the file). Tick **public link** to make a
read-only public share instead. File paths with `..` or control characters are refused.

## Backups

Turn on **Backups** for a Nextcloud account and choose a folder (default "Trellis backups") and how many to keep
(default 7). After 03:00 server time, once a day, the server writes `trellis-backup-YYYY-MM-DD.json` there and removes
the oldest ones beyond the limit. **Back up now** runs one straight away. An encrypted library cannot be backed up this
way (the server cannot read it); use the normal backup instead.

## Talk notifications

Talk bots are installed by a Nextcloud administrator:

```
occ talk:bot:install "Trellis" "<secret, 40 to 128 characters>" "https://<your trellis server>/" --feature=response
occ talk:bot:state <bot id> 1          # or enable it per conversation: Conversation settings → Bots
```

Then in Trellis give the Nextcloud address, the conversation token (the letters after `/call/` in its link) and the
same secret. Each message is signed: a random value goes in `X-Nextcloud-Talk-Bot-Random` and the hex HMAC-SHA256 of
random + message in `X-Nextcloud-Talk-Bot-Signature`. **Send a test** checks the set-up.

Trellis only sends; it does not read messages posted to the bot.

## Matrix notifications

Give the homeserver address, a room id (`!abc:example.org`) or alias (`#team:example.org`), and an access token for a
bot account that has joined the room. Messages are sent as `m.notice`, so other bots ignore them. The token is never
shown again after you save it.

## What is not done

- **Contacts (CardDAV):** Trellis has no use for an address book yet.
- **Recurring events:** left alone, so a series is never broken by a partial edit.
- **Incoming Talk messages:** there is a signature check ready (`verifyTalk`), but no command handling.

## Tests

`server/test/qa-nextcloud.test.js` runs every piece against `server/test/fakes/nextcloud.js`, a local fake written
from the public protocol documents (WebDAV, CalDAV, the Login Flow and Talk bot documentation). It has not been run
against a real Nextcloud in this repository.
