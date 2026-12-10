# Runbooks for Trellis alerts

Every alert in `deploy/observability/rules/` (also shipped in the Helm chart's PrometheusRule) links here through its
`runbook_url`. Each section says what the alert means, how to check it and what to do. Severities: **critical** pages
someone now, **warning** is a ticket for working hours, **info** is for the dashboard.

The alerts expect the scrape jobs `trellis-node` (nodes and standbys), `trellis-proxy`, `trellis-control` and
`trellis-blackbox`, and the label `trellis_pair` (a node and its standby), as `deploy/observability/prometheus/prometheus.yml`
and the Helm ServiceMonitor set them. Metrics: [OPERATIONS.md "Metrics"](OPERATIONS.md#metrics). Dashboards:
`deploy/observability/grafana/dashboards/`.

Commands below use Docker Compose (`docker compose -f docker-compose.yml …` in `server/`) or Kubernetes
(`kubectl -n trellis …`, release `trellis`). The image has no shell: run the server's own commands with
`docker compose exec trellis-sync /usr/local/bin/node /app/src/server.js <command>` or
`kubectl exec <pod> -- /usr/local/bin/node /app/src/server.js <command>`.

**Contents.** Availability: [TrellisNodeDown](#trellisnodedown), [TrellisProxyDown](#trellisproxydown),
[TrellisNotReady](#trellisnotready), [TrellisNoReadyPrimary](#trellisnoreadyprimary),
[TrellisReadyFlapping](#trellisreadyflapping), [TrellisErrorRateHigh](#trelliserrorratehigh),
[TrellisEventLoopLag](#trelliseventlooplag), [TrellisNodeTargetMissing](#trellisnodetargetmissing),
[TrellisNodeRestarting](#trellisnoderestarting), [TrellisSyncWriteErrors](#trellissyncwriteerrors),
[TrellisHttpLatencyP95High](#trellishttplatencyp95high), [TrellisSyncLatencyP99High](#trellissynclatencyp99high). SLOs: [TrellisSyncAvailabilityBurnFast](#trellissyncavailabilityburnfast),
[TrellisSyncAvailabilityBurnSlow](#trellissyncavailabilityburnslow), [TrellisSyncLatencyBurnFast](#trellissynclatencyburnfast),
[TrellisSyncLatencyBurnSlow](#trellissynclatencyburnslow). High availability: [TrellisStandbyLagHigh](#trellisstandbylaghigh),
[TrellisFenced](#trellisfenced), [TrellisTwoPrimaries](#trellistwoprimaries), [TrellisReplicationAlert](#trellisreplicationalert),
[TrellisFailoverOccurred](#trellisfailoveroccurred), [TrellisPeerUnreachable](#trellispeerunreachable).
Cluster: [TrellisControlNoLeader](#trelliscontrolnoleader), [TrellisControlLeaseRenewFailures](#trelliscontrolleaserenewfailures),
[TrellisProxyNodeNotReady](#trellisproxynodenotready), [TrellisProxyUpstreamErrors](#trellisproxyupstreamerrors),
[TrellisLibraryMoveStuck](#trellislibrarymovestuck). Capacity: [TrellisDiskUsageHigh](#trellisdiskusagehigh),
[TrellisDiskUsageCritical](#trellisdiskusagecritical), [TrellisQuotaNearLimit](#trellisquotanearlimit), [TrellisMemoryNearLimit](#trellismemorynearlimit),
[TrellisHeapNearLimit](#trellisheapnearlimit), [TrellisSseStreamsNearLimit](#trellisssestreamsnearlimit),
[TrellisWebhookBacklog](#trelliswebhookbacklog), [TrellisWebhookDeadLetters](#trelliswebhookdeadletters). Security:
[TrellisAuthFailureSpike](#trellisauthfailurespike), [TrellisLockoutSpike](#trellislockoutspike),
[TrellisAdminSignInFailures](#trellisadminsigninfailures), [TrellisAuditChainBroken](#trellisauditchainbroken),
[TrellisTLSCertExpiringSoon](#trellistlscertexpiringsoon), [TrellisTLSProbeFailing](#trellistlsprobefailing), [TrellisRateLimitingHigh](#trellisratelimitinghigh),
[TrellisClockSkew](#trellisclockskew), [TrellisClientClockSkew](#trellisclientclockskew). Operations:
[TrellisBackupTooOld](#trellisbackuptooold), [TrellisJobFailing](#trellisjobfailing),
[TrellisMetricsSeriesDropped](#trellismetricsseriesdropped).

## Availability

### TrellisNodeDown

**Meaning.** Prometheus could not scrape a node or standby (`up == 0`) for 2 minutes: the process is down, the container is
restarting, or the metrics listener is unreachable (network policy, wrong token).

**Check.** `docker compose ps` / `kubectl get pods -l app.kubernetes.io/instance=trellis`; the container's logs (the last
lines say why it stopped: a config error exits 1 at start); Prometheus → Status → Targets shows the scrape error (`401`
means the metrics token differs between Trellis and Prometheus).

**Fix.** Restart it (`docker compose up -d`, or let Kubernetes restart the pod). A config error names the variable. If it was
the primary of a pair and does not come back within minutes, follow the promote runbook in
[OPERATIONS.md](OPERATIONS.md#promote-runbook) — after making sure the old primary stays off.

### TrellisProxyDown

**Meaning.** A routing proxy (cluster mode) cannot be scraped. Clients reach the other replicas while at least one is up.

**Check.** `kubectl get pods -l app.kubernetes.io/component=proxy`; logs; `TrellisProxyNodeNotReady` at the same time points
to the nodes instead.

**Fix.** Let the Deployment restart it; if every replica crashes, roll back the image (`helm rollback trellis`).

### TrellisNotReady

**Meaning.** A server that is the primary answers `/ready` with 503 for 2 minutes. Reasons: `lock` (another process holds
`_server.lock`), `disk` (the probe write in the data directory fails or is slower than `TRELLIS_SYNC_READY_TIMEOUT_MS`),
`fenced`, or `draining` (it is shutting down).

**Check.** `curl -s http://<server>:8787/ready` shows the reason. `disk`: free space (`TrellisDiskUsageCritical`), a
read-only or failing volume (`dmesg`, the storage provider). `lock`: two processes on one data directory (an old container
still running, two pods on a ReadWriteMany volume).

**Fix.** Free disk space or replace the volume; stop the second process. Never delete `_server.lock` while a server may
still run.

### TrellisNoReadyPrimary

**Meaning.** No server of a pair answers `/ready` 200: clients of that pair cannot sync. This is the outage alert.

**Check.** Which servers are up (`TrellisNodeDown`) and why each is not ready (`/ready` reason). In ha mode the standby is
never ready by design; if the primary is gone, the standby must be promoted.

**Fix.** Bring the primary back, or cut it off and promote the standby ([promote runbook](OPERATIONS.md#promote-runbook)).

### TrellisReadyFlapping

**Meaning.** `trellis_ready` changed more than 4 times in 15 minutes: the server keeps losing readiness (a slow disk near
the probe timeout, restarts, a fencing loop).

**Check.** Logs around the changes; disk latency; whether the pod restarts (`kubectl get pods` RESTARTS); peer checks
(`TRELLIS_SYNC_PEER`) that fence and unfence.

**Fix.** Fix the slow disk or raise `TRELLIS_SYNC_READY_TIMEOUT_MS` a little; for restarts see the crash reason.

### TrellisErrorRateHigh

**Meaning.** More than 5 % of a server's HTTP answers are 5xx for 5 minutes (with real traffic).

**Check.** Logs at `"level":"error"` (every 5xx is logged with its request id `rid`; the client gets the same id in
`X-Request-Id`); the "Trellis node" dashboard's errors by route group; disk and readiness alerts.

**Fix.** Depends on the cause: a full disk, a failing integration, a bug after an update (roll back:
[OPERATIONS.md "Updates and rollbacks"](OPERATIONS.md#updates-and-rollbacks)).

### TrellisEventLoopLag

**Meaning.** The Node.js event loop's p99 delay is above 200 ms for 10 minutes: the process is CPU-starved or blocked, and
every request waits.

**Check.** CPU usage and throttling (`container_cpu_cfs_throttled_seconds_total`, the CPU limit); very large libraries
(snapshot sizes); GC time (`nodejs_gc_duration_seconds_total`).

**Fix.** Raise the CPU limit or move large libraries to another node (cluster mode); update if a release fixes a hot path.

### TrellisNodeTargetMissing

**Meaning.** Prometheus has no `trellis-node` target at all for 10 minutes. `TrellisNodeDown` needs a target that answers
`up == 0`; when service discovery loses every target (a deleted or relabelled ServiceMonitor, a renamed job, a NetworkPolicy
change that hides the Service, a Prometheus that no longer selects the ServiceMonitor's labels), every other node alert goes
silent too.

**Check.** Prometheus → Status → Targets and Service discovery: is there a `trellis-node` job? `kubectl -n trellis get
servicemonitor`; whether the Prometheus Operator selects it (its `serviceMonitorSelector` against the chart's
`metrics.serviceMonitor.labels`); the Service label `trellis.dev/metrics: "true"`. With Compose: `prometheus.yml`.

**Fix.** Restore the scrape configuration (`helm upgrade` with `metrics.serviceMonitor.enabled=true` and the labels your
Prometheus selects). If you removed Trellis on purpose, remove its rules too.

### TrellisNodeRestarting

**Meaning.** A node's process started more than twice in 30 minutes (`process_start_time_seconds` changed): a crash loop, an
out-of-memory kill, or a liveness probe that keeps failing. Each restart drops live streams and in-flight uploads (devices
retry).

**Check.** `kubectl get pods` (RESTARTS, `Last State: OOMKilled`), `kubectl describe pod`; the last log lines before each
stop; `TrellisMemoryNearLimit` / `TrellisHeapNearLimit` beforehand point to memory.

**Fix.** For OOM kills raise `node.resources.limits.memory` (and check for one very large library); for a config or start-up
error fix the named variable; for probe failures see `TrellisNotReady`. Roll back a bad release
([OPERATIONS.md "Updates and rollbacks"](OPERATIONS.md#updates-and-rollbacks)).

### TrellisSyncWriteErrors

**Meaning.** More than 1 % of sync uploads (snapshot `PUT /v1/data` and `POST /v1/delta`: `trellis_sync_requests_total` with
`op` `data_put` or `delta`) on one server end in a server error for 10 minutes. Devices keep their edits and retry, but
nothing they change reaches other devices meanwhile. `507` (disk full, record ceiling) counts here.

**Check.** Logs at `"level":"error"` for `/v1/data` and `/v1/delta` (the request id `rid` matches the client's
`X-Request-Id`); disk space (`TrellisDiskUsageCritical`) and readiness; a before-write hook that times out (the logs name it).

**Fix.** Free disk space or fix the volume; turn off a broken before-write hook; roll back a release that introduced the
errors.

### TrellisHttpLatencyP95High

**Meaning.** The 95th percentile answer time of one server's HTTP requests (`trellis_http_request_duration_seconds`; health
checks, web assets and live streams excluded) is above 1 second for 15 minutes, with real traffic.

**Check.** The "Trellis: node" dashboard's latency by route group (which group is slow); `TrellisEventLoopLag`, CPU
throttling and GC time; disk latency of the data volume; very large libraries.

**Fix.** As for `TrellisEventLoopLag`: more CPU, a faster volume, or move a large library to another node.

### TrellisSyncLatencyP99High

**Meaning.** The 99th percentile sync answer time (`trellis_sync_duration_seconds`) of one server is above 2.5 seconds for 15
minutes. The latency SLO alerts judge all nodes together against 300 ms; this one points at the single slow node.

**Check.** Which operation is slow ("Sync latency p99 by operation" on the node dashboard); snapshot sizes of the libraries on
that node; disk latency; event-loop lag.

**Fix.** Move the largest libraries to a less loaded node (cluster mode), give the node more CPU, or a faster volume.

## Service level objectives

The objectives, over 30 days: **99.9 %** of sync requests (`GET`/`PUT /v1/data`, `GET /v1/delta`) succeed (no 5xx, not
aborted by the server), and **99 %** finish within **300 ms** (p99 < 300 ms). The alerts use multi-window burn rates (fast:
14.4× over 1 h and 5 min, or 6× over 6 h and 30 min; slow: 3× over 1 day and 2 h, or 1× over 3 days and 6 h).

### TrellisSyncAvailabilityBurnFast

**Meaning.** Sync requests fail fast enough to spend the month's error budget within about two days. Page.

**Check.** The "Trellis SLO" dashboard; `TrellisErrorRateHigh` and `TrellisNoReadyPrimary`; logs with `"level":"error"` and
path `/v1/data` or `/v1/delta`.

**Fix.** Restore the failing server (disk, readiness, crash) or fail over; roll back a bad release.

### TrellisSyncAvailabilityBurnSlow

**Meaning.** A low but steady error rate that would use the budget within the month.

**Check.** Which server and operation (`trellis_sync_requests_total{outcome="error"}` by `instance`, `op`); recurring errors
in logs.

**Fix.** Ticket: find the recurring cause (a library hitting a limit, an intermittent disk).

### TrellisSyncLatencyBurnFast

**Meaning.** More than 14 % (or 6 % over 6 hours) of sync requests take longer than 300 ms.

**Check.** `trellis:sync_latency:p99_5m`; `TrellisEventLoopLag`; disk latency; libraries with very large snapshots;
whether one server or all are slow.

**Fix.** More CPU or faster storage; move the heaviest libraries (cluster mode).

### TrellisSyncLatencyBurnSlow

**Meaning.** Latency slightly over the objective for days.

**Check / fix.** As above, at ticket priority: look at growth (library sizes, request rates) and plan capacity.

## High availability

### TrellisStandbyLagHigh

**Meaning.** A standby last caught up with its primary more than a minute ago: a failover now loses that much.

**Check.** `trellis_ha_replication_lag_changes`, the standby's logs (`replica` errors), the `trellis_ha_alert` codes, network
between the pair, the primary's replica API (`TRELLIS_SYNC_REPLICA_TOKEN` equal on both).

**Fix.** Fix the network or token; restart the standby (it resumes from its position); if it reports refused files,
re-seed it (`server.js standby --from <primary>`).

### TrellisFenced

**Meaning.** A server fenced itself: it saw a peer that is primary with a higher epoch. It serves no clients. Normal right
after a failover for the old primary; a page because someone must re-seed it.

**Check.** `/ready` says `fenced`; which server is the real primary now (highest `trellis_ha_epoch`).

**Fix.** Rebuild it as the new standby: `server.js standby --from https://<new primary>` (its own files go to
`_before-standby-<time>/`). If the fence was wrong, promote it again only after cutting the other one off.

### TrellisTwoPrimaries

**Meaning.** Two servers of one pair both report the primary role: split brain. Both may take writes.

**Check.** `trellis_ha_role{role="primary"}` and `trellis_ha_epoch` of both; which one the load balancer sends traffic to.

**Fix.** Cut one off **now** (stop it, or firewall it): keep the one with the higher epoch, or the one taking traffic.
Rebuild the other as standby; its files are kept aside for a manual look ([fencing](OPERATIONS.md#fencing-and-split-brain)).

### TrellisReplicationAlert

**Meaning.** The standby reports a replication alert: `primary_epoch_lower` (it is pointed at an old primary),
`primary_unavailable` (it cannot reach the primary) or `not_configured`.

**Check.** The standby's `TRELLIS_SYNC_REPLICA_FROM` and logs; the primary's health.

**Fix.** Point the standby at the current primary; fix the network; set the missing variables.

### TrellisFailoverOccurred

**Meaning.** A server's epoch (`trellis_ha_epoch`) changed within the last 30 minutes: a standby was promoted (by hand, with
`SIGUSR2`, or automatically). Clients now sync with the new primary; the old primary must not come back as a primary.

**Check.** Which server is primary now (`trellis_ha_role`) and the epoch of each; the logs of both around the change
(`promoted`, `fenced`); why the old primary failed (`TrellisNodeDown`, disk, the machine).

**Fix.** Rebuild the old primary as the new standby ([promote runbook](OPERATIONS.md#promote-runbook)) so the pair has a
standby again. If nobody meant to promote, look for a network split and check `TrellisTwoPrimaries`.

### TrellisPeerUnreachable

**Meaning.** A primary configured with `TRELLIS_SYNC_PEER` failed its last peer check for 10 minutes
(`trellis_ha_peer_reachable == 0`). The peer is down or cut off, so a failover now would lose recent changes.

**Check.** Whether the peer runs (`TrellisNodeDown`); the network path and NetworkPolicy between them; the replication token
on both; `TrellisStandbyLagHigh` on the standby.

**Fix.** Restore the peer or the network path; fix a mismatched replication token.

## Cluster

These alerts come from the routing proxy and control node of cluster mode ([SCALING-PLAN.md](SCALING-PLAN.md)).

### TrellisControlNoLeader

**Meaning.** No control replica holds the leadership lock for 2 minutes: node-map changes, library moves and node
registrations stop. Proxies keep routing with the map they have.

**Check.** `kubectl get pods -l app.kubernetes.io/component=control`; its logs; the Lease (`kubectl get lease`) and the
control ServiceAccount's RBAC; the control volume.

**Fix.** Restart the control pod; fix RBAC or the volume.

### TrellisControlLeaseRenewFailures

**Meaning.** The control node failed to renew its lock more than 3 times in 10 minutes: leadership may move or drop.

**Check / fix.** API server latency and errors, network to the API server, clock skew; then as above.

### TrellisProxyNodeNotReady

**Meaning.** The proxies see a node whose `/ready` fails for 5 minutes: libraries on it cannot sync.

**Check.** That node's pod and `/ready` reason (`TrellisNotReady` for it); its standby.

**Fix.** As for TrellisNotReady; fail the node's pair over to its standby when it has one.

### TrellisProxyUpstreamErrors

**Meaning.** The proxies fail to forward more than 0.1 requests a second to a node (connection refused, timeouts).

**Check.** The node's pod, restarts and readiness; NetworkPolicies (proxy → node on port 8787).

**Fix.** Restore the node; fix the policy.

### TrellisLibraryMoveStuck

**Meaning.** A library being moved between nodes has been more than 5 minutes behind for 15 minutes.

**Check.** The control node's move status (admin page), both nodes' logs and disk space.

**Fix.** Let it finish if lag falls; otherwise cancel the move on the control node and retry later.

## Capacity

### TrellisDiskUsageHigh

**Meaning.** The data volume is more than 80 % full.

**Check.** `du -sh` of the data directory's biggest entries (attachments, backups kept in the volume, `_before-standby-*`
folders); growth over the last weeks on the "Trellis node" dashboard.

**Fix.** Grow the volume (`persistence.size`, then expand the PVC if the storage class allows it); remove old
`_before-standby-*` folders after checking them; set per-library quotas.

### TrellisDiskUsageCritical

**Meaning.** More than 90 % full: writes fail when it fills, and `/ready` turns 503.

**Fix.** As above, now. Freeing a few hundred MB buys time; never delete files of libraries.

### TrellisQuotaNearLimit

**Meaning.** At least one library uses 90 % or more of its storage budget (`TRELLIS_SYNC_STORAGE_QUOTA_BYTES`). Its owner will soon get
`413` answers.

**Fix.** Tell the owner, or raise that library's budget.

### TrellisMemoryNearLimit

**Meaning.** A node's resident memory (`process_resident_memory_bytes`) is above 90 % of its container memory limit
(`process_memory_limit_bytes`, read from the cgroup; the alert stays silent where there is no limit) for 10 minutes. At the
limit the kernel kills the process (`OOMKilled`).

**Check.** The "Memory" panel of the node dashboard (resident memory against the limit, heap); open streams and libraries; a
recent upload of a very large library.

**Fix.** Raise `node.resources.limits.memory` (and the request) or move libraries to another node. A steady climb that never
falls after traffic drops is a leak: report it with the version.

### TrellisHeapNearLimit

**Meaning.** The V8 heap in use (`nodejs_heap_used_bytes`) is above 85 % of the heap limit (`nodejs_heap_size_limit_bytes`)
for 10 minutes. Past the limit the process stops with "JavaScript heap out of memory", even if the container has room.

**Check.** GC time (`nodejs_gc_duration_seconds_total`) rising with it; the container memory limit (Node sizes its default
heap from it).

**Fix.** Raise the container memory limit (the default heap grows with it) or set `NODE_OPTIONS=--max-old-space-size=<MB>`
below the limit; move large libraries off the node.

### TrellisSseStreamsNearLimit

**Meaning.** Open live-update streams of one channel (`trellis_sse_connections{channel}`) use more than 80 % of that
process's cap (`trellis_sse_connections_limit`: 1000 for `events`, `TRELLIS_SYNC_LIVE_MAX_SUBS` for `live`) for 10 minutes.
Past the cap new streams get 503 and devices fall back to polling.

**Check.** The "Open live-update streams" panels; whether the count follows real users or one client opens many (logs of
`/v1/events` and `/v1/live`); connection limits in the Ingress.

**Fix.** Spread libraries over more nodes (cluster mode), raise `TRELLIS_SYNC_LIVE_MAX_SUBS` if memory allows, or block a
misbehaving client.

### TrellisWebhookBacklog

**Meaning.** More than 500 outgoing webhook deliveries (first attempts and retries) wait across libraries for 30 minutes
(`trellis_webhook_queue_depth`, measured at each scheduler run). A receiver is down or slow; each library keeps at most 1000
waiting deliveries and drops the oldest beyond that.

**Check.** `GET /v1/hooks` of the affected library shows `queued` and the last status and error per hook;
`trellis_webhook_deliveries_total{outcome="retry"}` rising; `TrellisJobFailing` for `push_webhooks`.

**Fix.** Usually the receiver (Zapier, Make, a self-hosted endpoint) must come back; tell the library's owner. Deliveries are
retried after 1, 5, 30, 120 and 720 minutes, then dropped.

### TrellisWebhookDeadLetters

**Meaning.** Outgoing webhook deliveries were dropped in the last hour (`trellis_webhook_deliveries_total` with outcome
`gave_up`: the last of 6 attempts failed or the webhook was removed; or `overflow`: a library's queue passed 1000). The
receiver missed those events for good.

**Check.** `GET /v1/hooks` of the library: its delivery log shows `gaveUp: true` with the status or error.

**Fix.** Nothing on the server; tell the owner which receiver failed so they can fix it.

## Security

### TrellisAuthFailureSpike

**Meaning.** More than 0.5 failed authentications a second for 10 minutes: someone guessing tokens or secret addresses, or a
device with a revoked token retrying.

**Check.** `_audit.log` and request logs for the client addresses; `trellis_ratelimited_total`.

**Fix.** A revoked device: re-pair or remove it. Guessing: block the addresses at the proxy or firewall; the lock-out
already slows them.

### TrellisLockoutSpike

**Meaning.** More than 5 client addresses were locked out in 15 minutes.

**Check / fix.** As above. Many addresses behind one NAT can also trip it: check `TRELLIS_SYNC_TRUST_PROXY` so the real
client address is used.

### TrellisAdminSignInFailures

**Meaning.** Repeated failed administrator or setup-key sign-ins, or an administrator account locked.

**Check.** `_audit.log` in the data directory (or the admin page's audit view) for `admin.*` and `setup-key.*` failures and their addresses.

**Fix.** If it was not one of your administrators, block the address, rotate the setup key and check the admin accounts;
treat it as an attack on the admin page.

### TrellisAuditChainBroken

**Meaning.** The audit log's hash chain no longer verifies: a line was edited, removed or inserted. Possible intrusion.

**Check.** `server.js audit verify` names the first bad line. Compare with backups of `_audit.log`.

**Fix.** Treat the server as compromised until shown otherwise: preserve the data directory, rotate tokens, the replica,
metrics and node tokens and the setup key, and review recent administrator actions. Follow your incident process.

### TrellisTLSCertExpiringSoon

**Meaning.** The public certificate expires within 14 days (blackbox probe).

**Fix.** Caddy and cert-manager renew by themselves: check their logs (DNS, rate limits, port 80/443 reachability).

### TrellisTLSProbeFailing

**Meaning.** The external HTTPS probe of `/health` fails for 5 minutes: clients on the internet probably cannot connect.

**Check.** DNS, the certificate, the reverse proxy or Ingress, the firewall; whether the servers themselves are up.

**Fix.** Restore the failing part of the path.

### TrellisRateLimitingHigh

**Meaning.** One server refuses more than 1 request per second with 429 for 15 minutes (`trellis_ratelimited_total`, by
`reason`: `ip` = the per-client-address limit `TRELLIS_SYNC_RATE_MAX`, `token` = the per-token limit).

**Check.** Logs of the 429 answers (request ids, routes); whether many clients share one address because the server does not
see real client addresses (`TRELLIS_SYNC_TRUST_PROXY` behind an Ingress or proxy: otherwise every client looks like the
proxy); a device or script in a retry loop.

**Fix.** Set `TRELLIS_SYNC_TRUST_PROXY` correctly; stop the looping client (revoke its token); raise the limits only if real
use needs it.

### TrellisClockSkew

**Meaning.** The server's wall clock (`trellis_time_seconds`, read at every scrape) differs from Prometheus' scrape time by
more than 30 seconds for 10 minutes. Newest-edit-wins merging, TOTP sign-in codes, OIDC token checks and TLS validity all
depend on the clock. (If Prometheus' own clock is wrong, every target alerts at once.)

**Check.** `date -u` on the host against a reference; `timedatectl` or `chronyc tracking`; whether every Trellis server
alerts (Prometheus' clock) or only one (that host).

**Fix.** Start or fix time synchronisation (chrony, systemd-timesyncd, the cloud provider's NTP) on the host. Never set a
serving server's clock backwards by hand.

### TrellisClientClockSkew

**Meaning.** More than 10 sync uploads in an hour were answered with a clock-skew warning
(`trellis_sync_clock_skew_warnings_total`): the device's clock is more than 5 minutes off the server's, or it sent records
dated in the future (the server clamps those to now).

**Check.** If `TrellisClockSkew` fires too, the server is wrong, not the devices. Otherwise it is one or a few devices; the
apps show the warning to their users.

**Fix.** Nothing on the server. Users fix their device clocks; the server already keeps future dates out of merges.

## Operations

### TrellisBackupTooOld

**Meaning.** No successful backup of a primary recorded in 26 hours (`_backup-status.json`, written by `server.js backup`).

**Check.** The backup job's logs (cron, systemd timer, Kubernetes CronJob); disk space at the destination.

**Fix.** Run `server.js backup` by hand and fix the schedule. A value of decades means no backup was ever recorded.

### TrellisJobFailing

**Meaning.** A background job (`task`: `integrations`, `push_webhooks`, `imap`, `audit_verify`, `omniproject`) failed 3 or more times in an
hour.

**Check.** Logs for `integrations tick failed`, `w10i tick failed`, `imap watcher stopped`; usually an outside service is
down or a credential expired.

**Fix.** Renew the credential or wait for the service; the jobs retry by themselves.

### TrellisMetricsSeriesDropped

**Meaning.** A metric reached its series cap and new label values were dropped (`trellis_metrics_series_dropped_total`, by
metric). Dashboards may miss some series; no request is affected.

**Fix.** Report it with the metric name: label values are fixed lists, so this points to a bug or an unexpected value.
