# Capacity model for a Trellis sync cluster

How many nodes and proxies a large deployment needs, from benchmarks on one test machine. The cluster itself is
described in [SCALING-PLAN.md](SCALING-PLAN.md) and run as in [OPERATIONS.md](OPERATIONS.md#cluster-many-nodes-behind-a-routing-proxy).
Every per-process number below was **measured** on the machine in [The test machine](#the-test-machine); everything
about 1 million libraries is **extrapolated** from those numbers and must be checked on real hardware
([Validate on your own infrastructure](#validate-on-your-own-infrastructure)).

## Target

| Quantity | Target |
|----------|--------|
| Libraries | 1,000,000 |
| Daily active libraries | about 200,000 |
| Concurrent live-update streams (SSE) | up to 100,000 devices |
| Sync requests at peak | about 5,000 per second |
| Latency | p99 below 300 ms at the proxy |

## Headline

- **Measured:** one node process (one core of a 2.1 GHz cloud vCPU) sustains **350 mixed sync requests per second at
  p99 27 ms** and misses the target at 400 (p99 302 ms); it costs **2.1–2.9 ms of CPU per request** with 40 KB libraries.
  The routing proxy costs **0.4–0.6 ms of CPU per request** and adds a few ms at p50. Proxy + 2 nodes: **800 requests per
  second at p99 64 ms**, knee between 800 and 900: throughput grows with the number of nodes, the proxy is not the limit.
- **Measured:** 5,000 live-update streams held on each topology with none dropped; memory **10–13 KiB per stream at the
  proxy** and **30–55 KiB per stream at a node**; a change reaches the streams in 112–124 ms at p50 (100 ms of that is the
  server's deliberate coalescing).
- **Extrapolated for the target** (1M libraries, 5,000 req/s peak, 100,000 streams): **20 node processes** (each with a
  warm standby, so 40), 50,000 libraries and up to 5,000 streams each, on about 7 + 7 hosts of 4 vCPUs and 8 GiB; **6 proxy
  processes** on 3 hosts of 4 vCPUs and 8 GiB behind a layer-4 load balancer; **2 control replicas** on small hosts. That is
  about 60 % of the measured knee per node and per proxy, leaving room for skew and failover.

## The test machine

| | |
|---|---|
| CPU | 4 vCPUs, Intel Xeon Processor @ 2.10 GHz (a cloud VM) |
| Memory | 15.7 GiB |
| Disk | virtio block device, ext4; small file write + fsync + rename: 3.7 ms median, 11 ms p99 one at a time (about 270 per second), about 2,500 per second with 600 in parallel at 220 ms each |
| OS | Linux 6.18, open-file limit 20,000 |
| Runtime | Node.js 22.23.4 |
| Date | December 2026, commit of package o-scale |

All servers, the load generators and the aggregator ran on this one machine, over loopback, without TLS. The load
generator used about a tenth of a core per worker. Numbers on a real network with TLS at a load balancer will differ:
TLS adds CPU at whatever terminates it, the network adds latency, and separate machines remove the contention between
the processes measured here.

## What was measured

Tool: `scripts/loadtest/bench.js` drives `scripts/loadtest/loadtest.js` in distributed mode (two worker processes and
one aggregator) against three topologies of real server processes:

- **node**: one sync node, no cluster;
- **proxy1**: a control node, a routing proxy and one node behind it;
- **proxy2**: a control node, a routing proxy and two nodes (the libraries split between them).

Each run used 3,000 libraries of 200 tasks each (about 40 KB of `data.json` per library), seeded first. Load is open-loop
(arrivals on the clock, latency counted from each arrival's due time, so a slow server cannot slow the generator down and
hide its own queueing). Scenarios:

- **steady**: per arrival, a device sync on a random library: 85 % delta pulls (`POST /v1/delta` with the device's epoch
  and vector), 15 % task writes (`POST /v1/tasks`); 15 s per step, rising rates until a step misses p99 < 300 ms;
- **burst**: steady at a third of the best rate with 3 times that for the first 5 s, as after an outage;
- **pairing**: 50 whole pairings per second (request, poll, claim by a library, poll);
- **attachments**: 40 new 256 KiB blobs per second (10 MB/s);
- **sse**: 5,000 event streams opened at 1,000 per second and held 20 s while 20 task writes per second land on their
  libraries; resident memory of each server sampled before and while the streams are open.

### Steady sync (85 % delta pulls, 15 % writes), latency at the client in ms

| Rate (req/s) | node p50 / p99 | node CPU (cores) | proxy1 p50 / p99 | proxy1 CPU node / proxy | proxy2 p50 / p99 | proxy2 CPU per node / proxy |
|---|---|---|---|---|---|---|
| 150 | 5.5 / 17 | 0.42 | 9.5 / 30 | 0.67 / 0.13 | 8.6 / 29 | 0.31 / 0.11 |
| 250 | 5.0 / 18 | 0.60 | 6.3 / 27 | 0.71 / 0.16 | 5.8 / 30 | 0.38 / 0.15 |
| 300 | 4.8 / 24 | 0.74 | 6.1 / 40 | 0.82 / 0.19 | 5.6 / 51 | 0.44 / 0.19 |
| 350 | 4.4 / 27 | 0.84 | 7.1 / 58 | 0.93 / 0.22 | 5.6 / 32 | 0.53 / 0.22 |
| 400 | 26 / **302** | 1.14 | 40 / **724** | 1.15 / 0.28 | 5.5 / 38 | 0.57 / 0.24 |
| 500 | | | | | 6.5 / 45 | 0.69 / 0.26 |
| 600 | | | | | 5.7 / 39 | 0.70 / 0.28 |
| 700 | | | | | 6.2 / 50 | 0.75 / 0.31 |
| 800 | | | | | 8.4 / 64 | 0.83 / 0.33 |
| 900 | | | | | 197 / **1,215** | 0.97 / 0.37 |
| 1,000 | | | | | 37 / **1,067** | 0.94 / 0.38 |

(proxy2 rows from 500 on come from two further runs of the same topology.) Errors: none in any step. Delta pulls alone: p99 12–17 ms on the node
up to 350 req/s; writes: p99 21–42 ms (they rewrite and fsync two files).

### Other scenarios (per topology: node / proxy1 / proxy2)

| Scenario | Load | p50 ms | p99 ms | Notes |
|---|---|---|---|---|
| Burst | 117–133 req/s, 3× for the first 5 s | 4.4 / 8.6 / 6.2 | 22 / 129 / 71 | no errors; one node behind a proxy is near its knee during the burst |
| Pairing (whole flow) | 50 per second | 5.7 / 11.8 / 8.7 | 12 / 34 / 18 | request, poll, claim, poll; claims on the other node handed over |
| Attachments | 40 × 256 KiB per second (10 MB/s) | 4.9 / 7.0 / 5.3 | 18 / 24 / 17 | streamed through the proxy, sha256 checked |
| SSE open (ramp 1,000/s) | 5,000 streams | 235 / 901 / 10 | 2,058 / 4,796 / 108 | opening costs a `data.json` read and hash per library; one node opens about 500 per second without queueing |
| SSE notify | 20 writes/s on streamed libraries | 117 / 124 / 112 | 143 / 361 / 143 | 100 ms is the server's coalescing window |

### Memory

| Process | Idle (MiB) | With 5,000 streams (MiB) | Per stream |
|---|---|---|---|
| node (direct) | 113 | 266 | 31 KiB |
| node behind proxy (proxy1) | 275 | 322 | 9 KiB (the heap had already grown during the earlier steps) |
| each node behind proxy (proxy2, 2,500 streams each) | 95–110 | 228–241 | 54 KiB |
| proxy | 130–150 | 177–214 | 10–13 KiB |
| control node | 70 | 70 | none |
| proxy index (micro benchmark, 1M entries in the proxy's structure) | | | 156 bytes per indexed secret |

Disk after a run: 333 MB for 3,000 libraries, of which 157 MB are the attachment blobs: about 59 KB per library of 200
tasks with its delta log.

Reproduce any of these runs with `node scripts/loadtest/bench.js --topology node|proxy1|proxy2 --libraries 3000
--rates 150,200,250,300,350,400 --keep-going --sse 5000 --out report.json` (about five minutes each; the reports are not
kept in the repository).

## Hot spots found and fixed

- **The file thread pool.** Every library read, fsync and rename runs on libuv's thread pool, 4 threads by default. Under
  load a few fsyncs (about 4 ms each on this disk, 220 ms when 600 queue at once) held all four threads and every other
  request's `data.json` read waited behind them, with the CPU mostly idle: a delta pull's p99 was 1.4 s at 250 requests
  per second. The server now sets `UV_THREADPOOL_SIZE=16` before anything uses the pool (an operator's value wins): the
  same run's p99 fell to 30–76 ms. Test: O-UN-09.
- **One timer per event stream.** Each open stream had its own 25 s keep-alive interval; at tens of thousands of streams
  that is as many timers and wake-ups. One shared timer now writes the keep-alive to every stream. Tests: W10D-S1…S5.
- **The event stream cap was fixed at 1,000 per process.** `TRELLIS_SYNC_EVENTS_MAX` now sets it (default unchanged), so a
  node sized as below can hold 10,000 or more. Test: W10D-S5.
- **Event streams filled the proxy's connection pool.** The proxy forwarded event streams through the same keep-alive
  pool as ordinary requests (`TRELLIS_PROXY_MAX_SOCKETS`, 1,024 per node); the SSE soak hung at stream 1,025, and every
  sync request to that node queued behind it. Long-lived requests (event streams, the live channel, signalling long polls)
  now use their own agent without a cap or reuse. Test: O-OP-11.
- **Secrets on a node with many libraries** (earlier in this package): `_secrets.json` was rewritten whole on every new
  device or token; from 5,000 secrets on, changes are appended to `_secrets.journal` and folded back now and then, and
  lookups by library use an index instead of a scan. Test: O-UN-06.

Not fixed, and the main limit on a node today: **every write rewrites the library's whole `data.json` and `delta.json`**
(read, merge, write, fsync, twice), and every pull reads and parses both. A node's cost per request therefore grows with
library size, and a node is one CPU core. The delta log already holds what an append-only store would need; changing the
storage format is the next step if per-node throughput matters more than adding nodes.

## Per-component limits

| Component | Measured here (one process) | Planning figure | Bound by |
|---|---|---|---|
| Node: sync requests | knee 350–400 req/s; 2.1–2.9 ms CPU per request | 250 req/s per node process | one CPU core (the event loop); per-request cost grows with library size |
| Node: event streams | 5,000 held; 30–55 KiB each; opens about 500/s | 5,000 per node, `TRELLIS_SYNC_EVENTS_MAX=10000` | memory; open rate after an outage |
| Node: writes | 15 % of requests; each rewrites and fsyncs two files | about 40 writes/s per node at the planning rate | disk fsync latency (SSD) |
| Node: disk | about 60 KB per library of 200 tasks (attachments extra) | 1 MB per library on average including attachments | size |
| Proxy: requests | 0.4–0.6 ms CPU per request (knee not reached at 900 req/s) | 1,000 req/s per proxy process | one CPU core |
| Proxy: event streams | 10–13 KiB each | 20,000 per proxy process | memory, file descriptors (two per stream) |
| Proxy: index | 156 B per secret (follow mode) | 4 secrets per library → about 620 MB per proxy for 1M libraries, or `TRELLIS_PROXY_INDEX=lookup` | memory |
| Control node | 0.01–0.07 s CPU per 15 s step | 2 replicas, 1 vCPU, 1 GiB each | map size (1M entries: about 80 MB on disk, extrapolated) |

## Sizing for the target

All of this is **extrapolated** from the numbers above with a 40 % margin under each measured knee.

| Need | Arithmetic | Result |
|---|---|---|
| Peak sync | 5,000 req/s ÷ 250 per node process | **20 node processes** |
| Libraries | 1,000,000 ÷ 20 | 50,000 libraries per node; about 50 GB of disk per node at 1 MB per library (and the same on its standby) |
| Event streams | 100,000 ÷ 20 | 5,000 per node (about 270 MB at 54 KiB); cap at 10,000 so a lost node's devices fit elsewhere |
| Hosts for nodes | 3 node processes per 4 vCPU / 8 GiB host (one core left for the OS, TLS-free loopback and GC) | **7 hosts + 7 standby hosts** |
| Proxy CPU | 5,000 req/s × 0.6 ms = 3 cores; at 1,000 req/s per process | 5 processes, plus one for failover: **6 proxy processes** |
| Proxy streams | 100,000 ÷ 6 ≈ 17,000 per process × 13 KiB | about 220 MB per process; 34,000 file descriptors per process |
| Proxy index | 1M libraries × about 4 secrets × 156 B | about 620 MB per proxy process in follow mode |
| Hosts for proxies | 2 proxy processes per 4 vCPU / 8 GiB host | **3 hosts** behind a layer-4 load balancer (TLS at the load balancer or in front of each proxy) |
| Control | leadership and the admin page only | **2 replicas** (1 vCPU, 1 GiB) with a file lock on shared storage or a Kubernetes Lease |
| Reconnect after an outage | 100,000 streams over 20 nodes at about 500 opens per second each | about 10 s for every device to be back (clients retry after 5 s, with jitter) |

Daily active libraries (200,000) do not change the count: inactive libraries cost only disk, and the peak request rate
is what the nodes are sized for. If libraries are much larger than 200 tasks, per-request cost grows roughly with
`data.json` size: measure with real data (below) and scale the node count by the ratio.

## OS and runtime tuning

On every node and proxy host:

- **Open files:** `LimitNOFILE=1048576` (systemd) or `ulimit -n 1048576`. A node needs one descriptor per client
  connection plus a few per request in flight; a proxy two per connection (client and node side). With
  `TRELLIS_SYNC_EVENTS_MAX=10000`, a node needs at least 12,000.
- **Listen backlog:** `net.core.somaxconn=65535` and `net.ipv4.tcp_max_syn_backlog=65535`, so a reconnect wave after an
  outage is queued, not refused.
- **Ephemeral ports** on proxies (they open connections to nodes): `net.ipv4.ip_local_port_range="1024 65535"` and
  `net.ipv4.tcp_tw_reuse=1`. The proxy keeps connections to each node alive (`TRELLIS_PROXY_MAX_SOCKETS`, 1024 per node),
  so ports churn little.
- **Keep-alive:** keep idle client connections at the load balancer for at least 60 s; event streams send a comment every
  25 s, so idle timeouts must be above that (75 s or more). Timeouts below 25 s close every live-update stream.
- **Memory:** one node process uses one core; give it 1 GiB plus about 40 KiB per expected event stream. Run several
  node processes per host (one per core, each its own data directory and port), not one big one.
- **Thread pool:** keep the default `UV_THREADPOOL_SIZE=16` or raise it on fast NVMe with many libraries.
- **Disk:** a file system with cheap fsync (ext4 or XFS on SSD/NVMe). Node writes are small and fsynced; IOPS matter more
  than bandwidth.

## Validate on your own infrastructure

Before a large deployment, the owner runs the load tester on the real hardware:

1. Build a staging cluster with the planned node, proxy and load balancer sizes, TLS on, real libraries copied in or
   seeded (`loadtest.js run --scenario steady --seconds 0 --tasks 200` seeds each library once).
2. Start one aggregator: `node scripts/loadtest/loadtest.js aggregate --port 9100 --expect 4 --report-token <secret> --out run.json`.
3. On four or more load machines (not the servers): `node scripts/loadtest/loadtest.js run --target https://sync.example.org
   --tokens-file libs.txt --scenario steady --rate 1250 --seconds 300 --state-dir state --report-to http://agg:9100
   --report-token <secret> --worker-id wN --start-at <same epoch ms>`. Raise the rate until `steady.arrival` p99 passes
   300 ms; repeat with `--scenario sse --connections 25000` per machine and `--scenario burst`.
4. Compare with the tables above: per node, requests per second at the knee and CPU per request; per proxy, CPU and memory
   per stream. Adjust the counts in [Sizing](#sizing-for-the-target) by the ratio, keeping 30 % headroom.
5. Run the move and failover runbooks under that load (a drain of one node, a standby promotion, a control failover) and
   check that the error rate stays near zero and p99 recovers within a minute.

The tool needs only Node 20 or later and no packages. `--slice i/n` gives each worker its own libraries; `--start-at`
lines the workers up; the aggregator merges their histograms (1 % buckets, so percentiles over all workers are exact to
1 %).
