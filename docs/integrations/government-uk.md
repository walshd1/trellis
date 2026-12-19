# UK government: GOV.UK One Login and GOV.UK Notify

For public-sector teams that run their own Trellis sync server. Both parts are optional and off until you set their
variables. Trellis works fully without them.

- **GOV.UK One Login** signs administrators in to the server's admin page (`/admin`). Libraries (the task data) still use
  their own tokens and device credentials: One Login does not give anyone access to tasks.
- **GOV.UK Notify** sends the e-mail reminders and daily digest that Trellis would otherwise send over SMTP, and adds text
  message (SMS) reminders and an SMS digest.

The code is in `server/src/int-gov-oidc.js` and `server/src/int-gov-notify.js`. It was written from the public One Login
and Notify documentation and tested only against local fakes (`server/test/qd-gov-oidc.test.js`,
`server/test/qd-notify.test.js`). Test it against the One Login **integration** environment and a Notify **test** key
before you go live.

## GOV.UK One Login (administrator sign-in)

### What Trellis does

- Authorization code flow with PKCE (S256), `state` and `nonce`.
- Client authentication with `private_key_jwt`: Trellis signs a short-lived client assertion with your private key. No
  shared secret is sent.
- Asks for the vector of trust `vtr=["Cl.Cm"]` (medium-level authentication with two factors) by default, and refuses an
  ID token whose `vot` is not one it asked for.
- Reads the e-mail address from the userinfo endpoint (One Login does not put it in the ID token) and checks that the
  userinfo `sub` matches the ID token.
- Verifies the ID token: ES256 or RS256 only, the key from One Login's JWKS, issuer, audience, expiry and nonce.
- Supports back-channel logout: when someone signs out of One Login, One Login tells Trellis and their admin session
  ends.
- Records the level of assurance in the admin session: `Cl` counts as eIDAS *low* and `Cl.Cm` as *substantial*. This is
  an approximation for the minimum-level check; One Login has no *high* credential level.

### Steps for the owner

1. Register a service with GOV.UK One Login (the self-service admin tool for the integration environment; production
   needs onboarding with the One Login team).
2. Make a key pair. Either kind works:

   ```sh
   # EC P-256 (ES256)
   openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out onelogin-private.pem
   # or RSA (RS256)
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out onelogin-private.pem
   ```

   Keep the private key on the server only (`chmod 600`, owned by the Trellis user).
3. In the One Login registration:
   - **Redirect URL:** `https://<your server>/admin/oidc/callback`
   - **Public key:** either paste the public key (`openssl pkey -in onelogin-private.pem -pubout`) or give the JWKS
     address `https://<your server>/admin/oidc/jwks.json`, which Trellis publishes once the key is configured.
   - **Back-channel logout URL:** `https://<your server>/admin/oidc/backchannel-logout`
   - **Scopes:** `openid email`
   - **Token auth method:** `private_key_jwt`
4. Set the variables (next section) and restart the server.
5. Open `https://<your server>/admin` and choose **Sign in with single sign-on**.

### Variables

| Variable | Example | Notes |
| --- | --- | --- |
| `TRELLIS_SYNC_OIDC_PRESET` | `govuk-one-login` | `govuk-one-login-integration` points at the integration environment. |
| `TRELLIS_SYNC_OIDC_CLIENT_ID` | from One Login | |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE` | `/run/secrets/onelogin-private.pem` | Or `TRELLIS_SYNC_OIDC_PRIVATE_KEY` with the PEM text. |
| `TRELLIS_SYNC_OIDC_KEY_ID` | optional | The `kid` Trellis puts in its assertions and JWKS; default the key's RFC 7638 thumbprint. |
| `TRELLIS_SYNC_OIDC_ALLOWED` | `jo.bloggs@example.gov.uk` | Who may administer: One Login subject ids, or e-mail addresses One Login reports as verified. |
| `TRELLIS_SYNC_OIDC_VTR` | `Cl.Cm` (default) | Comma-separated vectors of trust. |
| `TRELLIS_SYNC_OIDC_MIN_LOA` | `substantial` | Optional minimum (`low`, `substantial`, `high`). |
| `TRELLIS_SYNC_OIDC_UI_LOCALES` | `cy` | Optional: Welsh-language sign-in pages. |
| `TRELLIS_SYNC_OIDC_TRUST_MFA` | `1` | One Login's two-factor sign-in then counts as the admin page's second factor. |
| `TRELLIS_SYNC_OIDC_ISSUER` | optional | Overrides the preset's issuer (`https://oidc.account.gov.uk`). |

Identity proving (the `P2` vectors and the core identity claim) is not used: Trellis needs to know that an
administrator signed in, not who they are in law.

## GOV.UK Notify (reminders and digests)

### What Trellis does

- Every request carries a fresh JWT signed with your API key (HS256, as the Notify API documents). The key stays on the
  server; it is never returned by the API or written to logs.
- With an e-mail template configured, the e-mail reminders, the daily digest and follow-up mails (Settings →
  Integrations) go through Notify instead of SMTP.
- With an SMS template configured, each library can add a mobile number and turn on SMS reminders and an SMS digest
  (`/v1/integrations/govuk-notify`).
- Requests go through the server's SSRF-safe fetcher with a 15-second time limit.

### Steps for the owner

1. Create a service in GOV.UK Notify.
2. Create the templates. Trellis fills in these placeholders:
   - **E-mail template:** subject `((subject))`, message `((body))`.
   - **Digest e-mail template** (optional, if you want a different layout): the same placeholders.
   - **Text message template:** `((body))`.
   - **Digest text message template** (optional): `((body))`.
3. Create an API key (**API integration** page). Use a *test* key first (nothing is delivered), then a *team and guest
   list* key, then a *live* key once your service is live.
4. Set the variables and restart the server.

### Variables

| Variable | Notes |
| --- | --- |
| `TRELLIS_SYNC_NOTIFY_API_KEY_FILE` | A file holding the API key (or `TRELLIS_SYNC_NOTIFY_API_KEY` with the key itself). |
| `TRELLIS_SYNC_NOTIFY_EMAIL_TEMPLATE_ID` | Turns on e-mail through Notify. |
| `TRELLIS_SYNC_NOTIFY_DIGEST_EMAIL_TEMPLATE_ID` | Optional separate digest template. |
| `TRELLIS_SYNC_NOTIFY_SMS_TEMPLATE_ID` | Turns on text messages. |
| `TRELLIS_SYNC_NOTIFY_DIGEST_SMS_TEMPLATE_ID` | Optional separate SMS digest template. |
| `TRELLIS_SYNC_NOTIFY_BASE_URL` | Only for testing against a local fake. Default `https://api.notifications.service.gov.uk`. |
| `TRELLIS_SYNC_NOTIFY_ALLOW_HOSTS` | Only for a fake or proxy on a private network. |

### For library users

```sh
# add a mobile number and turn on SMS reminders and a digest at 08:30 (the library's own token)
curl -X PATCH https://sync.example.gov.uk/v1/integrations/govuk-notify \
  -H "Authorization: Bearer $LIBRARY_TOKEN" -H "Content-Type: application/json" \
  -d '{"phone": "+447700900123", "reminders": true, "digest": true, "digestTime": "08:30"}'
# send a test message
curl -X POST https://sync.example.gov.uk/v1/integrations/govuk-notify/test -H "Authorization: Bearer $LIBRARY_TOKEN"
```

A failed delivery answers HTTP 424 with Notify's own error text (for example "Can't send to this recipient using a
team-only API key").

## Other notification channels

Government messengers based on Matrix are covered by the Matrix notifier another part of this release adds; see its own
document under `docs/integrations/`.
