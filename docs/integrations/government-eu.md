# EU government sign-in: EU Login, eIDAS brokers, FranceConnect

For public-sector teams in the EU that run their own Trellis sync server. Like the UK presets
([government-uk.md](government-uk.md)), these sign **administrators** in to the server's admin page (`/admin`); libraries
keep using their own tokens. Everything here is off until you set `TRELLIS_SYNC_OIDC_PRESET`.

Trellis speaks OpenID Connect only. Many national schemes speak SAML or their own protocol: put a broker (Keycloak, or
the scheme's own OIDC gateway) in front and connect Trellis to the broker. Trellis never parses SAML or checks XML
signatures itself.

The code is in `server/src/int-gov-oidc.js`. It was written from the providers' public OIDC documentation and tested only
against local fakes (`server/test/qd-gov-oidc.test.js`). Check the issuer address and the `acr` values in each provider's
current documentation and test in its acceptance environment before going live.

## Presets

| Preset | For | Client authentication | Issuer default |
| --- | --- | --- | --- |
| `eu-login` | EU Login (European Commission) | `private_key_jwt` | `https://ecas.ec.europa.eu/cas/oauth2` |
| `eu-login-acceptance` | EU Login acceptance | `private_key_jwt` | `https://ecas.acceptance.ec.europa.eu/cas/oauth2` |
| `franceconnect` | FranceConnect (citizens) | `client_secret_post` | `https://oidc.franceconnect.gouv.fr/api/v2` |
| `franceconnect-integration` | FranceConnect sandbox | `client_secret_post` | `https://fcp-low.sbx.dev-franceconnect.fr/api/v2` |
| `bundid` | BundID / Nutzerkonto Bund and the German eID (Online-Ausweis) through a Keycloak broker | `client_secret_post` | none: set the broker's realm URL |
| `keycloak-broker` | Any eIDAS node or national scheme behind Keycloak | `client_secret_post` | none |
| `spid-cie-broker` | Italy's SPID and CIE behind a broker | `client_secret_post` | none |

A preset only sets defaults. Any variable you set wins: `TRELLIS_SYNC_OIDC_ISSUER`, `TRELLIS_SYNC_OIDC_CLIENT_AUTH`
(`client_secret_post`, `client_secret_basic`, `private_key_jwt`, `none`), `TRELLIS_SYNC_OIDC_SCOPES`,
`TRELLIS_SYNC_OIDC_USERINFO` (`0` / `1`).

ProConnect (French public servants) is covered by the La Suite preset that another part of this release adds.

## Levels of assurance (eIDAS low, substantial, high)

Set a minimum per deployment with `TRELLIS_SYNC_OIDC_MIN_LOA` (`low`, `substantial` or `high`). Trellis then:

1. asks for it with `acr_values` when the preset knows the value (or sends your own list from
   `TRELLIS_SYNC_OIDC_REQUIRE_ACR`), and
2. maps the `acr` in the ID token to a level and refuses the sign-in (`loa_too_low`) when it is below the minimum. A
   missing or unknown value counts as below any minimum.

Built-in mapping:

| Values | Level |
| --- | --- |
| `http://eidas.europa.eu/LoA/low`, `…/substantial`, `…/high` | low, substantial, high |
| FranceConnect `eidas1`, `eidas2`, `eidas3` | low, substantial, high |
| SPID `https://www.spid.gov.it/SpidL1`, `SpidL2`, `SpidL3` | low, substantial, high |
| BundID `STORK-QAA-Level-1` and `-2`, `-3`, `-4` | low, substantial, high |
| EU Login `https://ecas.ec.europa.eu/loa/basic`, `medium`, `high` | low, substantial, high |
| GOV.UK One Login `Cl`, `Cl.Cm` (from `vot`) | low, substantial |

Brokers often pass their own values. Add or override entries with `TRELLIS_SYNC_OIDC_LOA_MAP`, for example
`TRELLIS_SYNC_OIDC_LOA_MAP=eid-ausweis=high,elster=substantial`.

## EU Login

1. Register an OIDC client with EU Login (through your DG's EU Login contact; acceptance first).
2. Make a key pair as in [government-uk.md](government-uk.md) step 2, and register its public key or the JWKS address
   `https://<your server>/admin/oidc/jwks.json`.
3. Redirect URL `https://<your server>/admin/oidc/callback`; back-channel logout URL
   `https://<your server>/admin/oidc/backchannel-logout` if your registration offers it.
4. Set:

   ```sh
   TRELLIS_SYNC_OIDC_PRESET=eu-login
   TRELLIS_SYNC_OIDC_CLIENT_ID=<client id>
   TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE=/run/secrets/eulogin-private.pem
   TRELLIS_SYNC_OIDC_ALLOWED=<EU Login user ids or verified e-mail addresses>
   TRELLIS_SYNC_OIDC_MIN_LOA=substantial   # optional
   ```

## Germany: BundID, Nutzerkonto Bund and the German eID

Trellis does not connect to BundID or an eID service directly. Run Keycloak (or another OIDC broker) as the service
provider towards BundID (SAML) or your eID service, and register Trellis as an OIDC client of that Keycloak realm.

1. In Keycloak, add BundID (or the eID service) as an identity provider in a realm, following its connection guide.
2. Map the level the scheme reports (BundID: `STORK-QAA-Level-1` … `-4`) into the `acr` claim (Keycloak's ACR to LoA
   mapping, or a mapper on the client).
3. Add a confidential OIDC client for Trellis: redirect URL `https://<your server>/admin/oidc/callback`, back-channel
   logout URL `https://<your server>/admin/oidc/backchannel-logout`.
4. Set:

   ```sh
   TRELLIS_SYNC_OIDC_PRESET=bundid
   TRELLIS_SYNC_OIDC_ISSUER=https://keycloak.example.de/realms/bund
   TRELLIS_SYNC_OIDC_CLIENT_ID=trellis
   TRELLIS_SYNC_OIDC_CLIENT_SECRET=<from Keycloak>
   TRELLIS_SYNC_OIDC_ALLOWED=<subjects or verified e-mail addresses>
   TRELLIS_SYNC_OIDC_MIN_LOA=high          # e.g. only the eID card
   TRELLIS_SYNC_OIDC_ALLOW_HOSTS=keycloak.internal   # only if Keycloak is on a private network
   ```

## France: FranceConnect

FranceConnect v2 is a clean OIDC provider, so the preset talks to it directly. Trellis checks the signed ID token and
reads the userinfo answer, which FranceConnect sends as a signed JWT.

1. Create a service in the FranceConnect partner space (sandbox first).
2. Redirect URL `https://<your server>/admin/oidc/callback`.
3. Set:

   ```sh
   TRELLIS_SYNC_OIDC_PRESET=franceconnect
   TRELLIS_SYNC_OIDC_CLIENT_ID=<client id>
   TRELLIS_SYNC_OIDC_CLIENT_SECRET=<client secret>
   TRELLIS_SYNC_OIDC_ALLOWED=<verified e-mail addresses>
   ```

FranceConnect is meant for citizens. For public servants, use ProConnect.

## Italy (SPID, CIE) and other countries

These are documented presets only: no direct integration. Connect a broker that speaks the scheme (for SPID and CIE, a
certified SPID/CIE OIDC gateway or Keycloak with the scheme's SAML set-up) and use `spid-cie-broker` or
`keycloak-broker` with the broker's issuer. For other eIDAS countries, connect Keycloak to your national eIDAS node and use
`keycloak-broker`; its default mapping reads the standard `http://eidas.europa.eu/LoA/…` values.

## Notifications

German and EU public-sector messengers are based on Matrix. Trellis notifies them through the Matrix notifier another
part of this release adds; there is no separate integration here.

## Common variables

| Variable | Notes |
| --- | --- |
| `TRELLIS_SYNC_OIDC_PRESET` | One of the presets above. |
| `TRELLIS_SYNC_OIDC_MIN_LOA` | `low`, `substantial` or `high`. |
| `TRELLIS_SYNC_OIDC_LOA_MAP` | Extra `value=level` pairs, comma-separated. |
| `TRELLIS_SYNC_OIDC_PRIVATE_KEY_FILE` / `_PRIVATE_KEY` | The `private_key_jwt` signing key (RSA or EC P-256 PEM). |
| `TRELLIS_SYNC_OIDC_KEY_ID` | The key id; default its RFC 7638 thumbprint. |
| `TRELLIS_SYNC_OIDC_ALLOW_HOSTS` | Broker hosts on a private network. Every other address must be public https. |
| `TRELLIS_SYNC_OIDC_USERINFO` | `0` / `1`; presets turn it on. |
| `TRELLIS_SYNC_OIDC_UI_LOCALES` | Sent as `ui_locales`. |
