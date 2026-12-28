# Releasing Trellis

One version number covers every deliverable: the web app and PWA, the desktop and mobile apps, the sync server and the
`trellis` CLI. The root `package.json` holds it; `scripts/version.js` copies it everywhere else.

## Cutting a release

1. **Pick the version.** `MAJOR.MINOR.PATCH`, optionally `-alpha.N`, `-beta.N` or `-rc.N` (N from 1 to 29; the stores need
   increasing build numbers, so other pre-release shapes are refused).
2. **Set it everywhere:** `node scripts/version.js set 2.0.0-beta.2`. This updates every `package.json` and lockfile,
   `server/package.json` (reported at `GET /health` and by `trellis version`), `desktop/src-tauri/tauri.conf.json` (plus the
   numeric MSI version `bundle.windows.wix.version`), `Cargo.toml` / `Cargo.lock`, the Helm chart's `appVersion`
   (`deploy/helm/trellis/Chart.yaml`, the default image tag) and `app/js/core/version.js`; then re-render the example
   manifests with `node scripts/k8s-render.js` (they carry the image tag). The Android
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
   (and a signed IPA when the iOS secrets are set), then `SHA256SUMS`, the SBOMs (`trellis-vX.Y.Z-sbom.cdx.json` for
   everything, `trellis-web-vX.Y.Z-sbom.cdx.json`, `trellis-sync-server-vX.Y.Z-sbom.cdx.json`) and build-provenance
   attestations for every file. The [Container image workflow](../.github/workflows/container.yml), started by the same
   tag, adds the image's SPDX SBOM `trellis-sync-server-image-vX.Y.Z-sbom.spdx.json` once the draft exists.
6. **Check the draft:** download one installer per platform and run the manual checklist in [native.md](native.md); then
   publish the release.
7. The server's Docker image is built, scanned, signed and pushed to `ghcr.io` by the Container image workflow on the
   same tag (or by whoever deploys it: `docker build -f server/Dockerfile .`); see [OPERATIONS.md](OPERATIONS.md).

## Signing secrets

Every signing step runs only when its secrets exist; without them the workflow still produces unsigned builds (a debug
APK on Android, an unsigned archive on iOS). Add them as secrets of the `release` environment (Settings → Environments →
release → Environment secrets), so that only the jobs that run in it, after approval, can read them.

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
gh attestation verify trellis-web-v2.0.0-beta.1-sbom.cdx.json --repo walshd1/trellis \
  --signer-workflow walshd1/trellis/.github/workflows/release.yml          # and pin the workflow that built it
gh attestation verify trellis-sync-server-image-v2.0.0-beta.1-sbom.spdx.json --repo walshd1/trellis \
  --signer-workflow walshd1/trellis/.github/workflows/container.yml
gh attestation verify oci://ghcr.io/walshd1/trellis-sync-server@sha256:<digest> --repo walshd1/trellis   # the image
```

The attestations are SLSA build provenance (`actions/attest-build-provenance`, signed keyless through Sigstore with the
workflow's OIDC identity): `gh attestation verify` checks the signature, that the file's SHA-256 is the attested subject,
and that a workflow of this repository built it; `--format json` shows the commit, workflow and run. The Release
workflow's `checksums` job attests every file of the release; the Container image workflow's `publish` job attests the
image and its SBOM file. The image SBOM may arrive after `SHA256SUMS` was written, so check it with its attestation
rather than the checksum list. Only the jobs that sign hold `id-token: write` and `attestations: write`.

A failed build-provenance attestation fails the release: the `checksums` job stops before it attaches `SHA256SUMS` and
the SBOMs, so a release without provenance cannot look like one with it. (Attestations need a public repository or
GitHub Enterprise Cloud; this repository is public.) More on the image (cosign signature, SBOM attestation): [OPERATIONS.md "Verify the image"](OPERATIONS.md#verify-the-image).

## The release environment

The jobs that sign or publish run in a GitHub Environment named `release`: the Release workflow's `desktop`, `android`,
`ios` and `checksums` jobs, and the Container image workflow's `publish` job (push, cosign signature, attestations). The
maintainer creates it once, by hand (a workflow cannot):

1. Settings → Environments → New environment → `release`.
2. **Required reviewers:** the maintainer (and "Prevent self-review" off when there is only one). Each release run then
   waits until someone approves it, so no token or automation alone can sign or publish.
3. **Deployment branches and tags:** "Selected branches and tags", add the tag rule `v*`.
4. Move the signing secrets (table above) from the repository secrets to the environment's secrets.

Until the environment exists, GitHub creates it on the first run without protection rules, so releases keep working but
without the approval step. cosign is installed at a fixed version (`cosign-release: v3.1.6` in container.yml, the first
release with the December 2026 verification fixes); raise it, never lower it.

## Supply chain

- **SBOM:** `node scripts/sbom.js` writes `dist/sbom.cdx.json` (CycloneDX 1.5): the browser libraries the builds vendor
  (with their SHA-384 pins), the files the app loads from a CDN on first use (KaTeX, fonts), every npm package of the root,
  desktop and mobile lockfiles, every crate of `desktop/src-tauri/Cargo.lock`, and the sync server's packages (`server/package-lock.json`). The
  Gradle and CocoaPods libraries of the generated mobile projects are not listed. Per deliverable:
  `node scripts/sbom.js --all` writes all three in one run (CI and releases use it);
  `node scripts/sbom.js --part web` (`dist/sbom-web.cdx.json`: the web app's vendored DOMPurify, marked, SortableJS,
  hash-wasm and the other pinned libraries, and its CDN-loaded files) and `--part server`
  (`dist/sbom-server.cdx.json`: the sync server package, the third-party files of `server/vendor` hashed from disk with
  `trellis:matches-pin`, and the web app it serves). The container image's SBOM (SPDX, every OS and Node file in the
  image) is made by `anchore/sbom-action` in container.yml, attested with cosign and attached to the release. The
  CycloneDX files are deterministic for a commit (timestamp from `SOURCE_DATE_EPOCH` or the last commit).
- **Reproducible web build:** two builds of the same commit give byte-identical files. CI's `build-web` job builds the
  PWA a second time into another folder and compares the SHA-256 of every file (step "Reproducible build"). The build
  writes no timestamps, lists files in sorted order (directory order differs between file systems, and the service
  worker names those files), and derives the service worker's cache name from file contents. Check locally:

  ```bash
  node scripts/build-web.js pwa --out /tmp/a && node scripts/build-web.js pwa --out /tmp/b
  diff <(cd /tmp/a && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) \
       <(cd /tmp/b && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) && echo identical
  ```

  The inputs must match too: the same `package.json` version, the same vendored library versions (pinned with SHA-384)
  and the same `TRELLIS_GOOGLE_CLIENT_ID*` variables, which are baked into the page.
- **Audits:** CI runs `npm audit` (root: all dependencies, since the vendored libraries ship; desktop and mobile: shipped
  dependencies) and `cargo audit` on the desktop lockfile. Locally: `npm audit`, and `cargo install cargo-audit --locked`
  then `cargo audit --file desktop/src-tauri/Cargo.lock` (it needs network access to the RustSec advisory database).
- **Dependabot** ([.github/dependabot.yml](../.github/dependabot.yml)) opens weekly grouped updates for npm, Cargo, GitHub
  Actions, the server's Docker base image and the Terraform modules, each with a 7-day cooldown (a version is proposed
  once it is a week old; security updates are not delayed). Actions are pinned by commit SHA with the release in a comment.
- **Vendored libraries:** when `sortablejs`, `marked` or `dompurify` change, update the pin and SHA-384 in
  `scripts/build-web.js` `VENDOR`, the CDN `<script>` and preload tags in `app/index.html`, and THIRD_PARTY_NOTICES.md;
  `node scripts/build-web.test.js` checks that the notices name every vendored version.
