# Test file renames (clean code audit A11)

The old → new names for test files named after a build round, a batch or another product (clean code audit A11 step 2,
docs/CLEAN-CODE-AUDIT-2026-12.md). Each new name comes from the file's TESTMAP sentence (docs/TESTMAP.md). Steps 3 and 4
of A11 rename the files in batches with `git mv`; the headers and docs that name them follow, and
`node app/test/contract.test.js` (CONTRACT-5) fails while a stale path is left. Test ids never change: TESTMAP, CONTRACT.md,
SECURITY-MODEL.md and old commits cite them.

Rules: the `.smoke.js` / `.test.js` suffix stays; a smoke and a unit suite of one feature share a base name; no new name
matches a file in the other test folder, so a bare `test/<name>` in a doc points at one file. The rows are read as data:
`` `old` → `new` `` per line, the old name first.

This file is in docs/archive so the old names here do not trip the stale-path check.

## Renamed as they are

These suites each cover one feature.

### App (app/test)

| Old | New |
|---|---|
| `appflowy-ai.smoke.js` | `ai-writer.smoke.js` |
| `appflowy-db.smoke.js` | `database-views.smoke.js` |
| `appflowy-editor.smoke.js` | `block-editor.smoke.js` |
| `appflowy-pages.smoke.js` | `page-tree.smoke.js` |
| `bugs.smoke.js` | `benchmark-regressions.smoke.js` |
| `d-ai.smoke.js` | `ai-switch.smoke.js` |
| `d-calendar.smoke.js` | `calendar-lazy.smoke.js` |
| `d-collab.smoke.js` | `restricted-projects.smoke.js` |
| `d-notes.smoke.js` | `notes-lazy.smoke.js` |
| `d-plugins.smoke.js` | `plugins-switch.smoke.js` |
| `e-lazy.smoke.js` | `lazy-groups.smoke.js` |
| `e-sec.smoke.js` | `lazy-features-security.smoke.js` |
| `h-gtasks.smoke.js` | `google-tasks.smoke.js` |
| `h-gtasks.test.js` | `google-tasks.test.js` |
| `h-speech.smoke.js` | `speech-offline.smoke.js` |
| `h-speech.test.js` | `speech-offline.test.js` |
| `i-phrase.smoke.js` | `phrase-sign-in.smoke.js` |
| `j-devices.smoke.js` | `device-pairing.smoke.js` |
| `j-devices.test.js` | `device-pairing.test.js` |
| `k-a11y.smoke.js` | `a11y-audit.smoke.js` |
| `k-backup.smoke.js` | `server-backup-drill.smoke.js` |
| `k-diag.smoke.js` | `diagnostics.smoke.js` |
| `k-interrupt.smoke.js` | `sync-interrupted.smoke.js` |
| `k-upgrade.smoke.js` | `upgrade-paths.smoke.js` |
| `l-atrest.smoke.js` | `atrest.smoke.js` |
| `l-atrest.test.js` | `atrest.test.js` |
| `l-auth.smoke.js` | `admin-page.smoke.js` |
| `l-crypto.smoke.js` | `key-derivation.smoke.js` |
| `l-crypto.test.js` | `key-derivation.test.js` |
| `m-webauthn.smoke.js` | `admin-passkeys.smoke.js` |
| `n-ha.smoke.js` | `sync-failover.smoke.js` |
| `n-ha-failover.test.js` | `sync-failover.test.js` |
| `o-admin-cluster.smoke.js` | `admin-cluster.smoke.js` |
| `o-cluster.smoke.js` | `cluster-move.smoke.js` |
| `p-accounts.smoke.js` | `accounts.smoke.js` |
| `p-admin-console.smoke.js` | `admin-consoles.smoke.js` |
| `p-billing.smoke.js` | `billing-plan.smoke.js` |
| `plane-home.test.js` | `home-analytics.test.js` |
| `plane-import.test.js` | `tracker-importers.test.js` |
| `qa-nextcloud.smoke.js` | `nextcloud.smoke.js` |
| `qb-workspace.smoke.js` | `workspace-connections.smoke.js` |
| `r13.smoke.js` | `e2e-spaces-hostile.smoke.js` |
| `r13.test.js` | `e2e-spaces-hostile.test.js` |
| `r15.smoke.js` | `p2p-admin-key.smoke.js` |
| `r16.smoke.js` | `roster-unknown-op.smoke.js` |
| `r19-files.smoke.js` | `files-safety.smoke.js` |
| `redteam-depth.smoke.js` | `deep-nesting.smoke.js` |
| `things-of.smoke.js` | `planning.smoke.js` |
| `w13-dates.test.js` | `calendar-display-dates.test.js` |
| `w13-ics.test.js` | `ics-recurrence.test.js` |
| `w13-import.test.js` | `outlook-tasks-import.test.js` |
| `w13-native.smoke.js` | `native-shell.smoke.js` |
| `w13-native.test.js` | `native-shell.test.js` |
| `wave7-lunar.test.js` | `lunar-calendar.test.js` |
| `wave10-data.test.js` | `sync-block-merge.test.js` |
| `wave11-notes.test.js` | `note-text.test.js` |
| `wave11-search.smoke.js` | `search-citations.smoke.js` |
| `wave11-search.test.js` | `search-citations.test.js` |
| `wave11-sec.smoke.js` | `render-safety.smoke.js` |
| `wave11-sec.test.js` | `render-safety.test.js` |
| `wave12-core.smoke.js` | `live-upload-switch.smoke.js` |
| `wave12-core.test.js` | `live-upload-switch.test.js` |
| `wave12-notes.smoke.js` | `csl-citations.smoke.js` |
| `wave12-notes.test.js` | `csl-citations.test.js` |
| `ws1-gaps.smoke.js` | `task-list-polish.smoke.js` |
| `ws1-gaps.test.js` | `task-list-polish.test.js` |
| `ws4-spaces.smoke.js` | `spaces-people.smoke.js` |
| `zk-more.smoke.js` | `slip-box-extras.smoke.js` |

### Server (server/test)

| Old | New |
|---|---|
| `e-sec.test.js` | `lazy-features-security.test.js` |
| `g-cli.test.js` | `cli-completion.test.js` |
| `h-speech-models.test.js` | `speech-models.test.js` |
| `k-pairrate.test.js` | `pairing-rate-limits.test.js` |
| `l-admin.test.js` | `admin-second-factor.test.js` |
| `l-audit.test.js` | `audit-log.test.js` |
| `l-oidc.test.js` | `admin-oidc.test.js` |
| `m-webauthn.test.js` | `admin-webauthn.test.js` |
| `n-ha.test.js` | `ha.test.js` |
| `n-ha-fence.test.js` | `ha-fence.test.js` |
| `n-ha-model.test.js` | `ha-model.test.js` |
| `n-ha-witness.test.js` | `ha-witness.test.js` |
| `o-cluster.test.js` | `cluster.test.js` |
| `o-cluster-attach.test.js` | `cluster-attach.test.js` |
| `o-cluster-breaker.test.js` | `cluster-breaker.test.js` |
| `o-cluster-control.test.js` | `cluster-control.test.js` |
| `o-cluster-move-refusals.test.js` | `cluster-move-refusals.test.js` |
| `o-cluster-ops.test.js` | `cluster-ops.test.js` |
| `o-cluster-remove.test.js` | `cluster-remove.test.js` |
| `o-cluster-routes.test.js` | `cluster-routes.test.js` |
| `o-cluster-unit.test.js` | `cluster-unit.test.js` |
| `o-drain.test.js` | `drain.test.js` |
| `o-healthcheck.test.js` | `healthcheck.test.js` |
| `o-metrics.test.js` | `metrics.test.js` |
| `o-monitoring.test.js` | `metrics-alerts.test.js` |
| `o-node-metrics.test.js` | `node-metrics.test.js` |
| `o-obs.test.js` | `observability.test.js` |
| `o-wire.test.js` | `cluster-metrics-wiring.test.js` |
| `p-abuse.test.js` | `abuse.test.js` |
| `p-abuse-pow.test.js` | `abuse-pow.test.js` |
| `p-abuse-publish.test.js` | `abuse-publish.test.js` |
| `p-abuse-reports.test.js` | `abuse-reports.test.js` |
| `p-accounts.test.js` | `accounts.test.js` |
| `p-accounts-abuse.test.js` | `accounts-abuse.test.js` |
| `p-accounts-cluster.test.js` | `accounts-cluster.test.js` |
| `p-accounts-cross-origin.test.js` | `accounts-cross-origin.test.js` |
| `p-accounts-gdpr.test.js` | `accounts-gdpr.test.js` |
| `p-accounts-org-spaces.test.js` | `accounts-org-spaces.test.js` |
| `p-accounts-refusals.test.js` | `accounts-refusals.test.js` |
| `p-accounts-tenant.test.js` | `accounts-tenant.test.js` |
| `p-accounts-zip64.test.js` | `accounts-zip64.test.js` |
| `p-admin-console.test.js` | `admin-consoles.test.js` |
| `p-billing.test.js` | `billing.test.js` |
| `p-billing-cluster.test.js` | `billing-cluster.test.js` |
| `p-billing-gaps.test.js` | `billing-seats-tax.test.js` |
| `p-billing-limits.test.js` | `billing-limits.test.js` |
| `p-saas-cluster.test.js` | `hosted-cluster.test.js` |
| `p-status.test.js` | `status-page.test.js` |
| `p-status-uptime.test.js` | `status-page-uptime.test.js` |
| `qa-nextcloud.test.js` | `nextcloud.test.js` |
| `qb-oidc.test.js` | `admin-oidc-providers.test.js` |
| `qb-workspace.test.js` | `workspace-connections.test.js` |
| `qc-omniproject.test.js` | `omniproject.test.js` |
| `qd-api.test.js` | `public-api.test.js` |
| `qd-api-openapi.test.js` | `public-api-openapi.test.js` |
| `qd-gov-oidc.test.js` | `gov-oidc.test.js` |
| `qd-notify.test.js` | `gov-notify.test.js` |
| `w10-hello.test.js` | `event-stream-hello.test.js` |
| `w12-sources.test.js` | `issue-sources-more.test.js` |
| `w13-api.test.js` | `rest-concurrency.test.js` |
| `w13-imap.test.js` | `imap-capture.test.js` |
| `w13-mail-charset.test.js` | `mail-charset.test.js` |
| `w4-auth.test.js` | `auth-hardening.test.js` |
| `wave6-data.test.js` | `fetch-ics.test.js` |
| `wave9-pages.test.js` | `pages-collection.test.js` |
| `wave10-data.test.js` | `event-stream-blobs.test.js` |
| `wave10-sources.test.js` | `issue-providers.test.js` |
| `ws2-templates.test.js` | `source-templates.test.js` |

The helpers move with their suites: `o-cluster-helpers.js` → `cluster-helpers.js`, `o-cluster-slow-final.js` →
`cluster-slow-final.js`.

## Split first

These suites check several unrelated features each (one round's or one batch's fixes), so no single name fits. Each is
split by feature before it is renamed: its cases move, with their ids, to the suite of the feature they check (an
existing one, or a new one named after that feature). A split is one commit per suite; the case count stays the same.

| Suite | What it mixes |
|---|---|
| app `d-integrations.smoke.js`, `d-integrations.test.js`; server `d-integrations.test.js` | Google Calendar direct sync, Slack, native capture intents and the Android build |
| app `fixes-data.smoke.js`, `fixes-data.test.js`, `fixes-ui.smoke.js` | the round-2 audit's data and UI fixes |
| app `g-collab.smoke.js`, `g-notes.smoke.js`, `g-platform.smoke.js`, `g-tasks.smoke.js`, `g-tasks.test.js` | the round-11 audit fixes |
| app `mindwtr-gaps.smoke.js`, `parity.smoke.js`, `parity2.smoke.js`, `parity3.smoke.js`, `todo-tt.smoke.js` | gap closers against other tools |
| app `plane-a.smoke.js`, `plane-b.smoke.js` | layouts, filters, cycles, work items, analytics, importers and the look |
| app `r2-affine`, `r2-anytype`, `r2-bugs`, `r2-plane`, `r3-affine` (`.smoke.js`) | the round-2 and round-3 audit gaps |
| app `r10.smoke.js`, `r10-collab`, `r10-notes`, `r10-presets`, `r10-tasks`, `r10-views` (`.smoke.js`); server `r10-cli.test.js` | the round-10 audit and red-team fixes |
| app `r11.smoke.js`, `r11.test.js`, `r12.smoke.js` | red-team rounds 11 and 12 (Taskwarrior, plug-ins, import, spaces) |
| app `r14.test.js`, `r15.test.js`, `r16.test.js`, `r17.test.js` | red-team rounds 14 to 17 on spaces, the roster and P2P |
| server `redteam-r2`, `redteam-r10` … `redteam-r17` (`.test.js`) | the server side of red-team rounds 2 and 10 to 17 |
| app `redteam-client.smoke.js`, `redteam-client2.smoke.js`, `redteam-client3.smoke.js`, `redteam-crypto2.smoke.js`, `redteam-crypto2.test.js` | red-team client and crypto findings |
| app `w13-cal`, `w13-hooks`, `w13-org`, `w13-tasks`, `w13-wave-e` (`.smoke.js`) | the clean-room build waves |
| app `wave5-big.smoke.js`, `wave5-big.test.js`, `wave5-data.smoke.js`, `wave5-ui.smoke.js`; server `wave5-data.test.js` | wave 5 |
| app `wave6-data.smoke.js`, `wave6-ui.smoke.js`, `wave7-data.smoke.js`, `wave7-ui.smoke.js` | waves 6 and 7 |
| app `wave9-ai`, `wave9-data`, `wave9-pages`, `wave9-ui` (`.smoke.js`), `wave9-pages.test.js`; server `wave9-data.test.js` | wave 9 |
| app `wave10-ai`, `wave10-data`, `wave10-int`, `wave10-ui` (`.smoke.js`), `wave10-int.test.js`; server `wave10-int.test.js` | wave 10 |
| app `wave11-notes.smoke.js`, `wave12-ui.smoke.js` | waves 11 and 12 |
| app `ws2-gaps.smoke.js`, `ws2-gaps.test.js`; server `ws2-cli.test.js` | workstream 2 (Taskwarrior uuids, source templates, `trellis calc`) |
