# Scaling the sync server: the plan

Status: steps 1 and 2 are built (step 2: package o-scale, see [Built](#built-package-o-scale) at the end for what
differs from this plan). Operations: [OPERATIONS.md](OPERATIONS.md#cluster-many-nodes-behind-a-routing-proxy); sizing:
[CAPACITY.md](CAPACITY.md).

The Trellis sync server is one Node process per data directory. Everything that must agree lives in that process's
memory or in its data directory: rate limits and lock-outs, the per-key write lock, live-update streams, background jobs
and the hash-chained audit log. That keeps it simple and correct, and one modest server carries many libraries. This
document says how it grows when one machine is no longer enough, or must not be a single point of failure.

| Step | What | State |
|------|------|-------|
| 1 | **Warm standby**: a second server copies the first and is promoted when it fails; devices fail over by themselves | Built (package n-ha): [OPERATIONS.md](OPERATIONS.md#high-availability-warm-standby) |
| 2 | **One library per node**: many primaries, each owning a set of libraries, behind a routing proxy; each node paired with its own standby | Built (package o-scale): [OPERATIONS.md](OPERATIONS.md#cluster-many-nodes-behind-a-routing-proxy), [CAPACITY.md](CAPACITY.md) |
| 3–5 | Several active nodes per library, or a shared database | Not proposed now (see the end) |

## Step 2 in one paragraph

A library (one namespace: the sha256 of its library token, the folder name in the data directory) always lives on exactly
one node. A small routing proxy in front of the nodes finds the library a request belongs to and forwards it to that node.
Each node is today's server, unchanged in its model: one process, one data directory, its own standby from step 1. Moving a
library between nodes uses the step 1 replication for that library only, then flips the map. Nothing about merging,
encryption or the device protocol changes: a device still talks to "its server", which happens to be a proxy.

## 1. Routing: which library a request belongs to

**The id.** The routing key is the library's namespace id (64 hex characters). It is stable for the life of the library,
it is not secret (it is a hash), and it is already the unit of storage, quotas and backups.

**Where the proxy finds it.** Most requests carry a bearer secret, not the namespace, so the proxy needs a lookup it can
do without the node:

- *Library token, device credential, API token, capture token, recovery-phrase sign-in token, member token:* today the
  server hashes the presented secret and looks it up in its secret index (`store.lookupSecret`), which yields the namespace.
  The proxy keeps a **secret index of its own**: sha256 of each secret → namespace (never the secret itself). Nodes publish
  additions and removals to it when they mint or revoke a secret (a device paired, a token made, a member joined). A miss
  is not an error: the proxy asks every node once (or the "home" node from the hash, below) and caches the answer.
- *Configured library tokens* hash straight to the namespace, so they need no lookup.
- *Routes without a secret:*
  - **Device pairing** (the new device has no credential yet): the pairing request already names the request id the
    existing device created; the proxy records request id → namespace when the existing device opens the request, and
    routes the new device's calls by it.
  - **Phrase sign-in**: the phrase derives the recovery sign-in token on the device, so it arrives as a bearer secret and
    follows the secret index.
  - **Capture links and email-in addresses**: the secret in the link or address is looked up in the secret index the same
    way.
  - **Publish links** (`/p/<slug>`) and their form posts: the proxy keeps slug hash → namespace, published by the node on
    publish and removed on unpublish.
  - **Shared spaces**: a space is its own namespace with member tokens; the invite secret (in the link's fragment, sent in
    the join request) and member tokens go into the secret index; a space is routed like any library.
  - **CalDAV and WebDAV**: authenticated with library or API tokens, so routed through the index.
  - **/health**, **/ready** and static files: answered by the proxy itself, or by any node.

**Consistent hashing as the default home.** A new library is placed by consistent hashing of its namespace id over the
current node list (with virtual nodes so a node's share can be weighted). The hash only decides the *first* home; after
that the **node map** (below) is the truth, so a library never moves just because a node was added.

## 2. The node map and rebalancing

- The **node map** is a small table: namespace → node, plus the list of nodes with their weights and states (active,
  draining, down). It lives with the proxy (a JSON file replicated to every proxy instance, or a tiny key-value store if
  there are several proxies), and every change to it is audited.
- **Moving a library** (to drain a node or balance load):
  1. the destination node starts a per-library standby of the source (the step 1 replication, filtered to that one
     namespace folder plus the matching secret-index entries);
  2. when the lag is zero, the proxy pauses that library's writes for a moment (requests wait up to a few seconds),
     the last changes are copied, the map is flipped, and requests resume on the new node;
  3. the source keeps the old copy read-only for a grace period, then deletes it.
  Devices notice nothing but a short pause; an open live stream is closed and reconnects through the proxy.
- **Adding a node:** it joins the hash ring for new libraries only; existing ones move only when an operator (or a
  rebalancer with a rate limit) decides.

## 3. What still has to be shared, and how

| Concern | Today | Step 2 |
|---------|-------|--------|
| Rate limits and lock-outs | In memory per process | Per-library limits stay on the node that owns the library. Per-address limits (failed sign-ins, unknown tokens) move to the proxy, which sees every request; a node trusts the proxy's client address header only from the proxy. |
| Server administrators, sessions, audit log | `_admin.json`, sessions in memory, `_audit.log` per server | One **control node** (or the proxy's own small store) holds administrator accounts and sessions; each node keeps its own hash-chained audit log for its libraries, and the control node keeps the log for administrator and map changes. The admin page lists nodes and their libraries through the control node. |
| Shared spaces across libraries | Same process | A space is its own namespace and is routed on its own; members' devices already talk to it separately from their own library, so nothing has to span nodes. |
| OIDC sign-in state | In memory | The proxy pins an OIDC flow to one node by its state parameter (or the control node runs OIDC for administrators). |
| Background jobs (reminders, IMAP, fetchers, digests) | One process runs all | Each node runs the jobs of the libraries it owns, so there is no global leader to elect. Jobs that are not per library (none today besides housekeeping) run on the control node. A library being moved has its jobs paused until the flip. |
| Live updates (SSE) fan-out | In memory | All devices of a library reach the same node through the proxy, so fan-out stays in one process. The proxy only needs to keep long-lived connections open (and close them on a map flip). |
| Secrets index, publish slugs, pairing requests | In the data directory | The proxy's index (section 1), fed by the nodes. |

**Optional message bus.** `TRELLIS_BUS=amqp|kafka|hybrid` (docs/OPERATIONS.md "Message bus", `server/src/bus/`) adds a broker
to this picture without changing it. Webhook, Web Push and e-mail jobs can run on any node. Proxies hear about map changes,
revocations and new secrets at once instead of at the next long poll or cache expiry. Library-changed, audit and connect
events stream to Kafka for outside consumers. HTTP stays the source of truth: every broadcast is a hint, and a node without a
broker behaves exactly as described above. Each process keeps an fsynced outbox, so a broker outage delays jobs and never
fails requests until the outbox is full (then 503 for requests that queue a job). The outbox is per process and is not
copied to an HA standby.

## 4. Failure handling per node

Each node is paired with its own warm standby (step 1): same replication, same promote runbook, same fencing. The proxy
health-checks `/ready` on both members of each pair and routes to the one that answers `200`, so promotion no longer needs
a DNS change. A node that is down affects only its libraries; devices keep working offline and catch up. A proxy failure
is handled like any stateless web tier: two proxies behind a floating IP, sharing the node map.

## 5. Observability

- Per node: `/ready`, replication lag (step 1), request rates and error rates per library, disk use per library.
- Proxy: requests per node, lookup misses, map version, libraries in motion and their lag.
- One dashboard per pair and one overall; alerts on `/ready` flapping, lag over a minute, a library stuck in a move,
  and two primaries in a pair.

## 6. Migration from one node

1. Today's server becomes node 1 unchanged; put the proxy in front with a map that sends every library to node 1. The
   proxy builds its secret index by asking node 1 for its index (hashes only).
2. Add node 2 (with its standby); new libraries hash onto both nodes.
3. Move libraries to node 2 one by one with the procedure in section 2 until the load is balanced.
Devices do not change their server address at any point: the address now points at the proxy.

## 7. Effort estimate

| Part | Estimate |
|------|----------|
| Routing proxy (forwarding, secret index, slug and pairing lookups, health checks) | 3–4 weeks |
| Node map, per-library replication filter, move procedure with the write pause | 2–3 weeks |
| Control node: administrators, sessions, audit and the admin page across nodes | 2 weeks |
| Moving per-address rate limits to the proxy; trusted client-address header | 1 week |
| Observability and runbooks | 1 week |
| Tests (multi-node integration, moves under load, failover per pair), docs | 2 weeks |
| **Total** | **about 11–13 weeks** for one engineer |

## 8. Open questions

- Is the secret index at the proxy acceptable from a security standpoint (it maps secret hashes to libraries: a leak
  reveals which secrets belong together, not the secrets), or should nodes answer lookups and the proxy only cache?
- Write pause during a move: how long can devices wait before the client times out and retries (today 30 s)?
- Should very large libraries get a node of their own (a weight per library in the map)?
- Where do the node map and the control node live for small operators who want two machines, not five?
- Do self-hosters want this at all, or is step 1 plus a bigger machine enough for nearly everyone? Measure before
  building.

## 9. Why not levels 4 and 5 (several active nodes per library, or a shared database) now

Several nodes writing the same library at once would need a shared lock or a consensus protocol for the per-key write
order, shared rate limits and shared live fan-out for every request, and they would change the failure model from "one
library is down" to "the cluster is degraded". A shared database (level 5) would replace the file store that backups,
restore, replication, the encrypted envelopes and the tests are all built on, and it would make every self-hoster run and
secure a database. The data model does not need it: a library is small, independent and already merged on the devices,
so one owner per library scales out cleanly. Revisit only if a single library outgrows a single machine, which no
measurement so far suggests.

## Built (package o-scale)

Everything in sections 1 to 6 is built: `src/cluster/` (proxy.js, control.js, node.js, map.js, ring.js, health.js,
lock.js, move-pull.js, map-client.js, net.js, cli.js), the `proxy`, `control` and `cluster` sub-commands, the load-test
tool (`scripts/loadtest/`) and the capacity model ([CAPACITY.md](CAPACITY.md)). Tests: `server/test/o-cluster*.test.js`,
`app/test/cluster-move.smoke.js`, `scripts/loadtest/loadtest.test.js`. Where the build differs from the plan above:

- **The index is pulled, not pushed.** Nodes do not push additions to the proxies; each proxy loads each node's index
  (`GET /_cluster/index`, NDJSON) at start and follows its changes with a long poll. A proxy restart rebuilds from the
  nodes, so there is nothing to replicate between proxies. `TRELLIS_PROXY_INDEX=lookup` drops the index (lookups and a
  cache only). Index entries are the first 128 bits of the hash.
- **The node map lives on the control node,** not with the proxies: `map.json` plus an fsynced append-only `map.log`,
  read by proxies and nodes with a long poll. Several control replicas take a lock (a file lock on a shared folder, or a
  Kubernetes Lease); only the leader answers.
- **The control node runs the admin page and single sign-on** (the same `src/admin.js`), so OIDC state needs no
  pinning. Library, device and space views are forwarded to the owning node with the administrator's name.
- **Placements are reported by nodes.** A node reports the namespaces it holds (at start and when it creates one); a
  library configured on several nodes and holding data on none is placed by the control node (the ring's home among
  the candidates). The ring decides only first homes, as planned.
- **Pairing requests are handed over.** A pairing request lives on the node that created it; when a library on another
  node claims its code, the proxy moves the request there (export / import with the node token).
- **Moves copy through the replica API, scoped to a namespace,** with a freeze on the source (not a pause in the proxy):
  the source holds writes for at most `TRELLIS_CLUSTER_PAUSE_MS`, so a proxy restart cannot leave a library paused.
  Requests that reach the old node answer `421` and the proxy replays them on the new one.
- **Not built:** an admin page tab for the cluster (the API and the CLI are there: `/admin/api/cluster/*`,
  `trellis-sync-server cluster …`); stopping IMAP watchers of a moved library before the old node restarts
  (SECURITY-MODEL §7); pairing codes started before a proxy restart and claimed after it on another node are not handed
  over (the device starts pairing again).
