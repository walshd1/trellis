# openDesk and La Suite numérique

openDesk (Germany) and La Suite numérique (France) are bundles of open-source workplace tools. Trellis does not need
either bundle: it connects to the pieces one by one, using integrations that already exist. **Settings → Integrations →
Nextcloud → Workplace suites** shows a checklist of what is set up. `GET /v1/suites` returns the same list.

| Piece | openDesk | La Suite | How Trellis connects |
| --- | --- | --- | --- |
| Admin sign-in | Keycloak | ProConnect | `TRELLIS_SYNC_OIDC_PRESET` (below) |
| Files, tasks, calendar | Nextcloud | Nextcloud, where run | [nextcloud.md](nextcloud.md) |
| Projects | OpenProject | | the OpenProject task source (Settings → Integrations → task sources) |
| Mail calendar and tasks | Open-Xchange | | Other CalDAV account |
| Chat | Element (Matrix) | Tchap (Matrix) | Chat notifications → Matrix |
| Tables | | Grist | not connected (see below) |

## Sign-in presets

The administrator page can use single sign-on (see `TRELLIS_SYNC_OIDC_*` in the server README). A preset fills in what a
provider expects. Anything you set yourself wins. The issuer, client id, client secret and allow-list are always yours.

| `TRELLIS_SYNC_OIDC_PRESET` | Issuer | Scopes | Also |
| --- | --- | --- | --- |
| `keycloak` | `https://<host>/realms/<realm>` | `openid email profile` | |
| `nextcloud` | `https://<cloud host>` (the "OpenID Connect Provider" app) | `openid email profile` | |
| `proconnect` | `https://auth.proconnect.gouv.fr/api/v2` (testing: `https://fca.integ01.dev-agentconnect.fr/api/v2`) | `openid email given_name usual_name uid siret idp_id` | `acr_values=eidas1`, the ID token must say `acr: eidas1`; a claims request asks for `amr` |

ProConnect's ID token carries no e-mail address, so `TRELLIS_SYNC_OIDC_ALLOWED` must list subjects (`sub`). ProConnect
support, or your agency's identity team, can tell you the subject of your account.

`TRELLIS_SYNC_OIDC_CLAIMS` sends any other claims request (OpenID Connect Core section 5.5) as JSON, for example
`{"id_token":{"acr":{"essential":true}}}`.

Example for openDesk:

```
TRELLIS_SYNC_OIDC_PRESET=keycloak
TRELLIS_SYNC_OIDC_ISSUER=https://id.example.org/realms/opendesk
TRELLIS_SYNC_OIDC_CLIENT_ID=trellis
TRELLIS_SYNC_OIDC_CLIENT_SECRET=<from Keycloak>
TRELLIS_SYNC_OIDC_ALLOWED=admin@example.org
```

Register `<public URL>/admin/oidc/callback` as the redirect URL in Keycloak or with ProConnect.

## Open-Xchange

OX App Suite serves calendars and tasks over CalDAV. Use **Other CalDAV account** with the OX address (Trellis finds
the calendars through `/.well-known/caldav`), your user name and an app password if your OX has them. Task lists and
calendars then work as described in [nextcloud.md](nextcloud.md), minus files and backups.

## Matrix (Element, Tchap)

Use a separate bot account, join it to the room, and copy its access token (Element: Settings → Help & About →
Access token). For Tchap, ask your administrator whether bot accounts are allowed and which homeserver to use. Then
fill in **Chat notifications → Matrix**.

## Not done, and why

- **Grist:** its records are free-form tables, so a task mapping would need a column-mapping editor. That is too much
  for a small, optional piece. Grist can still pull Trellis data through the existing REST API or CSV export.
- **Docs, XWiki, Collabora:** no task or calendar data to sync. Links to them work like any other link on a task.
- **CardDAV contacts (OX, Nextcloud):** Trellis has no contacts to sync.

## Tests

The presets are tested in `server/test/qa-nextcloud.test.js` (QA-12, QA-13) against a local fake identity provider.
The OX path is tested against the same local CalDAV fake as Nextcloud (QA-08). None of these has been run against a real
Keycloak, ProConnect or OX in this repository.
