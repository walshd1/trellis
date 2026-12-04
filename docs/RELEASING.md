# Releasing Trellis

One version number covers every deliverable: the web app and PWA, the desktop and mobile apps, the sync server and the
`trellis` CLI. The root `package.json` holds it; `scripts/version.js` copies it everywhere else.

## Cutting a release

1. **Pick the version.** `MAJOR.MINOR.PATCH`, optionally `-alpha.N`, `-beta.N` or `-rc.N` (N from 1 to 29; the stores need
   increasing build numbers, so other pre-release shapes are refused).
2. **Set it everywhere:** `node scripts/version.js set 2.0.0-beta.2`. This updates every `package.json` and lockfile,
   `server/package.json` (reported at `GET /health` and by `trellis version`), `desktop/src-tauri/tauri.conf.json` (plus the
   numeric MSI version `bundle.windows.wix.version`), `Cargo.toml` / `Cargo.lock` and `app/js/core/version.js`. The Android
   `versionName` / `versionCode` and iOS `MARKETING_VERSION` / build number are written by `mobile/scripts/setup-native.js`
   when the native projects are generated. `node scripts/version.js --check` (CI runs it) fails if anything disagrees.

   | Version | Android versionCode / iOS build | MSI version |
   | --- | --- | --- |
   | 2.0.0-alpha.3 | 2000003 | 2.0.0.3 |
   | 2.0.0-beta.1 | 2000031 | 2.0.0.31 |
   | 2.0.0-rc.2 | 2000062 | 2.0.0.62 |
   | 2.0.0 | 2000099 | 2.0.0.99 |

3. **Update [CHANGELOG.md](../CHANGELOG.md):** move "Unreleased" into a section for the new version with today's date, and
   keep the "Known issues / not verified" list honest.
4. **Commit, tag and push:** `git commit -am "Release v2.0.0-beta.2"`, `git tag v2.0.0-beta.2`, `git push --follow-tags`.
   The tag must be `v` + the version, or the release workflow stops.
5. **The [Release workflow](../.github/workflows/release.yml)** builds a draft GitHub Release (marked as a pre-release when
   the version has a `-`): Windows, macOS (universal) and Linux installers from Tauri, an Android APK, an iOS archive
   (and a signed IPA when the iOS secrets are set), then `SHA256SUMS`, the SBOM `trellis-vX.Y.Z-sbom.cdx.json` and
   build-provenance attestations for every file.
6. **Check the draft:** download one installer per platform and run the manual checklist in [native.md](native.md); then
   publish the release.
7. The server's Docker image is built by whoever deploys it (`docker build -f server/Dockerfile .`); see
   [OPERATIONS.md](OPERATIONS.md).

## Signing secrets

Every signing step runs only when its secrets exist; without them the workflow still produces unsigned builds (a debug
APK on Android, an unsigned archive on iOS). Add them under Settings → Secrets and variables → Actions.

| Secret | Platform | Used for |
| --- | --- | --- |
| `WINDOWS_CERTIFICATE` | Windows | Code-signing certificate as a base64 `.pfx` (`base64 -w0 cert.pfx`) |
| `WINDOWS_CERTIFICATE_PASSWORD` | Windows | Its password. The workflow imports it and has Tauri sign the `.exe`, NSIS setup and MSI |
| `APPLE_CERTIFICATE` | macOS | *Developer ID Application* certificate, base64 `.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | macOS | Its password |
| `APPLE_SIGNING_IDENTITY` | macOS | e.g. `Developer ID Application: Name (TEAMID)` |
| `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID` | macOS | Notarization (app-specific password) |
| `APPLE_CERT_P12_BASE64`, `APPLE_CERT_PASSWORD` | iOS | *Apple Distribution* certificate, base64 `.p12`, and its password |
| `APPLE_PROVISIONING_PROFILE_BASE64` | iOS | Ad Hoc, App Store or Enterprise profile for `app.trellis.tasks` (base64); the export method is read from it |
| `APPLE_TEAM_ID` | iOS | Team ID (also used for notarization) |
| `ANDROID_KEYSTORE_BASE64` | Android | Release keystore, base64 |
| `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Android | Keystore password, key alias and key password |

| Variable (not secret) | Used for |
| --- | --- |
| `WINDOWS_TIMESTAMP_URL` | RFC 3161 timestamp server for Windows signing (default `http://timestamp.digicert.com`) |
| `TRELLIS_GOOGLE_CLIENT_ID`, `TRELLIS_GOOGLE_CLIENT_ID_DESKTOP`, `TRELLIS_GOOGLE_CLIENT_ID_ANDROID`, `TRELLIS_GOOGLE_CLIENT_ID_IOS` | Google OAuth client IDs baked into builds |
| `TRELLIS_GOOGLE_IOS_SCHEME` | iOS reversed client ID URL scheme for Google sign-in |

How to create the Android keystore and the iOS certificate and profile: [native.md, "Release builds and signing"](native.md#release-builds-and-signing).
Secrets are passed only to the steps that need them; the iOS keychain and the Android keystore file are deleted after use.

## Verifying a download

```bash
sha256sum -c SHA256SUMS --ignore-missing          # the files you downloaded match the release
gh attestation verify Trellis_2.0.0-beta.1_x64-setup.exe --repo walshd1/trellis   # built by this repository's Release workflow
```

Attestations need a public repository (or GitHub Enterprise Cloud); the workflow continues without them otherwise.

## Supply chain

- **SBOM:** `node scripts/sbom.js` writes `dist/sbom.cdx.json` (CycloneDX 1.5): the browser libraries the builds vendor
  (with their SHA-384 pins), the files the app loads from a CDN on first use (KaTeX, fonts), every npm package of the root,
  desktop and mobile lockfiles, every crate of `desktop/src-tauri/Cargo.lock`, and the sync server (no dependencies). The
  Gradle and CocoaPods libraries of the generated mobile projects are not listed.
- **Audits:** CI runs `npm audit` (root: all dependencies, since the vendored libraries ship; desktop and mobile: shipped
  dependencies) and `cargo audit` on the desktop lockfile. Locally: `npm audit`, and `cargo install cargo-audit --locked`
  then `cargo audit --file desktop/src-tauri/Cargo.lock` (it needs network access to the RustSec advisory database).
- **Dependabot** ([.github/dependabot.yml](../.github/dependabot.yml)) opens weekly grouped updates for npm, Cargo, GitHub
  Actions and the server's Docker base image. Actions are pinned by commit SHA with the release in a comment.
- **Vendored libraries:** when `sortablejs`, `marked` or `dompurify` change, update the pin and SHA-384 in
  `scripts/build-web.js` `VENDOR`, the CDN `<script>` and preload tags in `app/index.html`, and THIRD_PARTY_NOTICES.md;
  `node scripts/build-web.test.js` checks that the notices name every vendored version.
