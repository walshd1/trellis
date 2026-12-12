# Security policy

## Supported versions

The app (web, PWA, desktop, mobile), the Trellis Sync server (`server/`) and the `trellis` CLI share one version number.

| Version | Supported |
| --- | --- |
| 2.0.x pre-releases (2.0.0-beta.N, 2.0.0-rc.N) | Yes: fixes go into the next pre-release; update to the newest one |
| 2.0.0 and later 2.x releases | Yes, once released: the latest minor release gets security fixes |
| 1.x (the earlier web-only app and sync server 1.0.0) | No |

Older releases are not patched; update to the latest one. The sync server reports its version at `GET /health`.

## Reporting a vulnerability

Please report vulnerabilities privately, not in a public issue:

- use GitHub's private vulnerability reporting: **Security → Advisories → Report a vulnerability** on this repository
  (<https://github.com/walshd1/trellis/security/advisories/new>), or
- e-mail the maintainers at the address listed on the repository owner's GitHub profile, with "Trellis security" in the subject.

Include what you found, the version or commit, the steps or a proof of concept, and the impact you expect. If the report
involves data you obtained, include only what is needed to show the problem.

What to expect:

| Step | Target |
| --- | --- |
| Acknowledgement | within 3 working days |
| First assessment (confirmed or not, severity) | within 10 working days |
| Fix or mitigation for high and critical issues | within 30 days of confirmation |
| Public advisory and credit (if you want it) | when a fixed release is out |

We will keep you informed while we work on it and agree a disclosure date with you. We don't take legal action against good-
faith research that respects this policy.

### Disclosure policy

- **Embargo.** Please keep a report private until a fixed release is out or 90 days have passed since the
  acknowledgement, whichever comes first. We may ask for a short extension when a fix needs a coordinated release
  (for example a client and a server change); we will say why.
- **Credit.** The advisory names you if you want it, in the form you choose; tell us if you prefer to stay anonymous.
- **Supported versions.** Fixes go to the versions marked "Yes" in the table above; there are no back-ports to
  unsupported versions.
- **Advisories.** Fixed vulnerabilities are published as GitHub Security Advisories on this repository, with a CVE where
  one applies, and listed in [CHANGELOG.md](CHANGELOG.md).
- **Machine-readable contact.** Every Trellis Sync server serves `/.well-known/security.txt` (RFC 9116) with the
  advisory form as Contact and this file as Policy; an operator can point Contact at their own address with
  `TRELLIS_SYNC_SECURITY_CONTACT` (docs/OPERATIONS.md).

## Scope

In scope: the app in `app/`, the build scripts in `scripts/`, the sync server in `server/` (including its MCP connector,
CalDAV, broker binding and web-app serving), the desktop (`desktop/`) and mobile (`mobile/`) shells.

Especially interesting: anything that breaks the guarantees in [docs/SECURITY-MODEL.md](docs/SECURITY-MODEL.md), such as
reading or changing another namespace on a shared server, bypassing API-token scopes, SSRF from the server, script execution
through rendered content, imports or plug-ins, and forging, reading or rolling back end-to-end encrypted sync data.

Out of scope: attacks that need full control of the user's unlocked device; denial of service by a sync provider that simply
withholds data; self-XSS that needs the victim to paste code into the developer console; findings in third-party services
(AI providers, Google, Microsoft, GitHub) themselves; reports from automated scanners without a demonstrated impact.

## Running the server safely

See [docs/OPERATIONS.md](docs/OPERATIONS.md) (deployment, HTTPS, hardening checklist), `server/README.md` (configuration)
and `docs/SECURITY-MODEL.md` (threat model, residual risks). In short: serve it over
HTTPS (set `TRELLIS_SYNC_TRUST_PROXY=1` only behind your own proxy), use long random tokens or `TRELLIS_SYNC_TOKEN_HASHES`, give
each person their own token, set `TRELLIS_SYNC_STORAGE_QUOTA_BYTES` on shared servers, and keep `DATA_DIR` private
(it holds `_secrets.json`, `_audit.log` and the Web Push keys).

## Verifying a release

Each GitHub Release carries `SHA256SUMS`, CycloneDX software bills of materials (everything, the web app, the sync
server), the container image's SPDX SBOM, and SLSA build-provenance attestations for every file
(`gh attestation verify <file> --repo walshd1/trellis`); the web build is reproducible (CI builds it twice and compares).
See [docs/RELEASING.md](docs/RELEASING.md#verifying-a-download).
