# Trellis P2P sync and multi-user plan

Design only. Nothing in the repository was changed. This plan is grounded in `feat/sync-and-native` at 0f54323: app/CONTRACT.md ("Per-field clocks", "Op log", "Nested arrays and block text", "Delta sync" including Node ownership, Encrypted relay and Log compaction), docs/SECURITY-MODEL.md sections 5 and 7, docs/REFACTOR-PLAN.md section 5, `app/lib/{hlc,crdt-fields,sync-merge,sync-delta}.js`, `app/js/{sync,sync-delta,crdt}.js`, `server/src/{app,service,store,delta,w10-data}.js`, `desktop/src-tauri`, `mobile/`, red-team rounds 1–6 (CRY, SRV2, SUP, WEB, NAT, SYNC, R4, R5, R6), and the Anytype, Plane and AFFiNE audits.

---

## 0. What exists today, and how it shapes both designs

| Existing piece | What it gives | Gap for these features |
|---|---|---|
| HLC (`lib/hlc.js`): a node id per device (`hlcNode`) | Clocks are totally ordered, and every clock names the node that wrote it | Node ids are not bound to any key. Anyone can write any node id into a `_clk` entry. |
| Per-field, per-item and per-block CRDT (`sync-merge.js`, `crdt-fields.js`) | A symmetric, idempotent, absorbing merge. `cleanClk`/`reconcile` (R5-01). Linear work (R5-02). Depth bounds (R4-01). | Text merges per block, last writer wins. There is no character-level merge. |
| Op log (`crdt.js`): `{id, at, node, seq, ops}` | A per-node seq stream. Patches named by SHA-256 of base and result. | One ack cursor, held by "the server". |
| Encrypted relay (`sync-delta.js encSync`, Keyring `sealBatch`/`openBatch`) | Envelope v3 with node and seq bound as AAD, a `prev` IV chain, a sealed `vector`, and replay/gap/fork/tamper/withheld checks. Batches carry whole records, so they do not depend on the receiver's base or the delivery order. | The key is a passphrase-derived group key. Any key holder can forge any node's batch. There are no per-device signatures. The relay collects no tombstones. |
| Server delta (`delta.js`) | Known nodes, acks, `stablePos`, stale nodes (90 d), node keys (R6-01), bounded node tables (R6-02) | One namespace = one token = one user. |
| `/v1/events` SSE plus `/v1/presence` (`w10-data.js`) | A push channel and an ephemeral presence map. With E2E on, presence is blanked (CRY-02). | No cursors or selections. Server-config tokens only. |
| Workspaces plus isolation (`js/projects/workspaces.js`, `js/projects/workspace-isolation.js`, `meta.wsConf.sync="own"`) | A separate provider, credentials, encryption, tombstones and snapshot shape per workspace | Delta sync turns off whenever isolation is used ("with isolation the engine falls back to the provider's snapshot path every time"). |
| Native: Tauri (reqwest, a loopback `TcpStream` capture server, keyring); Capacitor 9 (no network plugin) | Secure secret storage, guarded HTTP (SUP-04/NAT-01 hardened) | No mDNS, no LAN listener, no socket plugin on mobile. |

Later (package j-devices, docs/SECURITY-MODEL.md "5d. Devices"): on the sync server each device of a namespace now signs
in with a credential of its own (`tdv_`, derived from the sync key and a secret device id), can be removed remotely (its
streams close, its tokens go, it erases itself when it next connects) and is added by an approved pairing (ECDH, a
committed 6-digit comparison code, the key sealed end to end) or the recovery words. That is server-side access control for
one user's devices; it does not change the P2P roster below, whose revocation stays admin-key-gated and signed.

Two conclusions drive the whole plan:

1. **The encrypted relay is already a peer-to-peer protocol in disguise.** It stores and forwards opaque, signed-to-be batches by `(node, seq)`. It needs no server merge. It detects replay, gap, fork and withholding on the receiver. Feature 1 replaces "the server holds the batches" with "every peer holds and forwards batches", and adds per-device signatures.
2. **Both features need the same missing primitive:** device or member identity keys, plus a signed roster that binds node ids to keys and roles. Build it once (`lib/roster.js` and `js/spaces/identity.js`) and use it for paired devices (Feature 1) and for E2E space members (Feature 2).

Both features stay **off by default**:
- Client: device meta `p2p = {on:false}` and `spaces = {on:false}`, under Settings → Sync → "Labs".
- Server: `TRELLIS_SYNC_SPACES`, `TRELLIS_SYNC_SIGNAL` and `TRELLIS_SYNC_LIVE` are unset, so their routes answer 404.
- With the flags off, no new code runs at load: modules register lazily, and `perf:quick` budgets and the arch ratchet stay unchanged.

---

## Shared foundation (Feature 1 step P1 and Feature 2 step S6 depend on it)

### F-A. Device identity (`app/js/spaces/identity.js`, about 350 LOC)
- Each device generates two WebCrypto key pairs on first use of a Labs feature:
- ECDSA P-256 for signing;
- ECDH P-256 for key wrapping and handshakes.
- P-256 is used because it is universally available in WebCrypto, including WKWebView, Android WebView and WebView2. Ed25519 and X25519 can be added later as a second `alg`.
- Private keys are created **non-extractable** and stored in IndexedDB through the existing `TrellisVault` pattern (js/security/secrets-and-allowlists.js). They are never kept in localStorage (WEB-03, SUP-05). Native shells may wrap them with the keyring and secure-storage plugin.
- `fingerprint = base32(SHA-256(spkiSign || spkiDH))[0..26]`. It is shown as 4×5 groups in the UI.
- API: `Identity.get() → {devId, signPub, dhPub, fp}`, `sign(bytes)`, `deriveShared(peerDhPub, info)`, `wrapFor(peerDhPub, keyBytes, aad)` and `unwrap(...)`. Wrapping is HPKE base mode (RFC 9180, by the hpke-js library since 2.0; before that our own HPKE-style construction, still readable): an ephemeral ECDH key, then HKDF-SHA256, then AES-256-GCM, with AAD = context.

### F-B. Envelope v4: signed sealed batches (in `app/js/sync/sync.js` Keyring, about 250 LOC)
```
{format:"trellis-sync-enc", v:4, ch, epoch, iv, data, node, seq, kid, sig}
ch    = channel id ("p2p:<gid>" | "space:<spaceId>"); epoch = key epoch (int)
kid   = signer fingerprint; sig = ECDSA-P256-SHA256 over aad4 || SHA-256(data)
aad4  = JSON [format, v, ch, epoch, iv, node, seq, kid]
plaintext = "TRELLIS-ENC4\n" + {node, seq, prev, vector, low, at} + "\n" + {recs, settings}
```
- The format stays v3 everywhere v3 already works (server relay with a passphrase). v4 is only used by the new channels, so v3 tests are untouched.
- `openBatch4` checks, in order:
1. caps and depth (R4-01 and CRY-03);
2. `kid` is in the roster at an active state;
3. `node` belongs to `kid` in the roster (this closes the R6-01 class for peers: a node can be claimed only by its key);
4. the signature;
5. replay, gap and fork, using the existing `bseen`/`bseenIv` logic **scoped per channel**;
6. AES-GCM.
- The Keyring gains `channel(id)`. That returns a sub-state `{bseq, bprev, bpend, bseen, bseenIv}` persisted under `syncEnc.ch[id]`, so a P2P channel and a server relay never share seq streams. Sharing them would couple to the server's `409 seq_conflict`, which requires the server's stream to have no holes.

### F-C. Signed roster (`app/lib/roster.js`, pure UMD, vendored to the server, about 700 LOC)
- A hash-linked DAG of signed operations:
```
{v:1, ch, id: sha256(body), parents:[id…], at: hlc, by: kid, sig, op}
op ∈ {genesis{admin: kid, name},
    add{kid, signPub, dhPub, role, nodes:[node], name},
    role{kid, role}, nodes{kid, add:[node]},
    remove{kid, cutoff:{node: seq}},
    rotate{epoch, wraps:{kid: wrapped}},
    transfer{to: kid}}
```
- Deterministic linearisation:
1. topological order;
2. ties by signer precedence (owner > admin > others);
3. then HLC;
4. then `id`.
- An op is valid only if its signer held the needed role at its position in that order. Invalid ops are kept but ignored, so every device computes the same roster.
- Bounds: 2,000 ops, 500 members or devices, 32 parents, 64 KB per op. Depth-checked before parsing (R4-01). Maps, not plain objects, keyed by kid (R4/R5 prototype lessons).
- `remove.cutoff` freezes the removed key's nodes. Its batches with `seq > cutoff[node]` are refused even under an old epoch. That is how a removed device or member is stopped mid-stream without trusting relays.
- Used by: the P2P group (two roles, `admin` and `device`) and E2E shared spaces (owner, admin, editor, commenter, viewer). Plain (non-E2E) spaces do **not** need it: there the server is the authority.

---

# Feature 1: optional peer-to-peer sync

## 1.1 Goals and non-goals
- Devices of **one user** sync directly, with no Trellis server in the data path.
- Data uses the existing whole-record sealed batches, merged by `mergeSnapshots`/`pickRecord`. There is no new merge semantics.
- Off by default. It coexists with server delta sync, encrypted relay and file sync.
- Non-goals for v1: P2P between different users (shared spaces go through a server in v1), real-time cursors over P2P, TURN hosting, internet-wide discovery.

## 1.2 Transports, and what is possible without any server

| Transport | Discovery and signalling | Works when | Notes |
|---|---|---|---|
| **WebRTC data channel, manual signalling** | Offer as QR or text, then answer as QR or text (two transfers) | Same LAN with host candidates. Across NATs only with a user-set STUN, and not behind symmetric NAT. | **Every new session needs a fresh offer/answer.** Pure browser-only P2P with no server is therefore "sync now with this device" sessions, not background sync. SDP is minimised (ICE-lite fields only, `a=` lines stripped, deflate-raw, base45) to fit QR version ≤ 20. |
| **WebRTC, signalling relayed by an already connected peer** | Through the gossip mesh | Some path exists | Once A–B and B–C are linked, A and C exchange sealed SDP through B (`SIG` message). This needs no server. |
| **WebRTC, signalling via the user's own server** | `POST /v1/signal` plus the SSE `/v1/events` `signal` event | The device can reach the user's server | The server sees only sealed blobs in a rendezvous room `HKDF(K_g, "trellis-rdv-v1")`. No data passes through it. |
| **WebRTC, minimal standalone signalling** | `node server/src/server.js` with `TRELLIS_SYNC_SIGNAL_ONLY=1` (the routes above, no data store) | As above | A small, auditable mode for people who do not want to host sync data. |
| **Native LAN (desktop)** | mDNS `_trellis-p2p._tcp` via the Rust `mdns-sd` crate; a TCP listener in Rust | Same LAN | Needed because WebKitGTK (Tauri on Linux) often ships without WebRTC. WebView2 and WKWebView have it. |
| **Native LAN (mobile)** | A custom Capacitor plugin: Android `NsdManager` plus `ServerSocket`; iOS `NWBrowser`/`NWListener` (Bonjour). iOS needs `NSLocalNetworkUsageDescription` and `NSBonjourServices`. | Same LAN, app in foreground | No background sync on iOS. Android only with a foreground service, which is out of scope. |
| **Existing sync folder as a signalling mailbox** | Sealed `trellis-sig-<rdv>.json` files in WebDAV, Drive or a folder | Slow (polling) | Optional fallback. It reuses `runFileSync` transports. |

- STUN is off by default. A user-entered STUN URL comes with a notice that the STUN host sees the device's IP addresses.
- A TURN URL may be entered but is never required or bundled.
- `iceTransportPolicy` defaults to `all` with no servers, which gives host candidates only.

## 1.3 Session protocol (transport-agnostic, `app/lib/peer-proto.js` pure plus `app/js/spaces/peer-sync.js`)

**Framing.** Each frame is length-prefixed and at most 64 KB, carrying an app message of at most 8 MB, reassembled with a cap. Backpressure follows `bufferedAmount` (WebRTC) or the socket write queue (native). Every message is depth-checked (R4-01) before parsing.

**Handshake (SIGMA-I style with an optional PSK; clean-room).** It runs inside the transport and does not rely on DTLS fingerprints from an untrusted signaller.
```
1 I→R  HS1 {v:1, e_I, n_I, mode: "known"|"psk"|"sas", commit?: H(e_I||n_I)}   (sas: only commit, e_I revealed in 3)
2 R→I  HS2 {e_R, n_R, box_k1({signPub_R, dhPub_R, devId_R, sig_R(transcript)})}
3 I→R  HS3 {e_I?, box_k2({signPub_I, dhPub_I, devId_I, sig_I(transcript)})}
k1,k2,k_IR,k_RI = HKDF-SHA256(ECDH(e_I,e_R) || (mode=="psk" ? psk : ""), salt = SHA-256(transcript), info=…)
```
- `known`: both static keys must already be pinned in the roster as active. Anything else aborts with `BYE{unknown_peer}`.
- `psk` (QR pairing): the QR carries a 128-bit `psk`. Possession of it authenticates the first contact.
- `sas` (short code, no camera): commit-before-reveal numeric comparison, as in ZRTP or Bluetooth Numeric Comparison. Both screens show `SAS = 6 digits of HKDF(transcript,"sas")`. A MITM succeeds with probability 1e-6 per attempt. Retries are limited to 3 per 10 minutes.
- After the handshake, every frame is AES-256-GCM with a 96-bit counter nonce per direction. A counter reuse or a decrypt failure kills the session. A plaintext frame is never accepted (CRY-01 lesson).

**Messages** (all inside the session; the sealed batches inside are v4 and verifiable end to end, so a forwarding peer cannot alter them):
```
HELLO   {gid, devId, node, rosterHead, caps:["batch4","snap4","sig"], have: HAVE}
HAVE    signed statement {devId, node, vector:{node:seq}, low: hlc, at, ctr, sig}   // what I have applied
ROSTER  {want: [head…]} | {ops: [signedOp…]}                                       // roster sync first
WANT    {node, from, to}            // ≤ 200 seqs per request
BATCH   {env: envelope v4}          // origin-signed; forwarded verbatim (store-and-forward)
SNAPW   {} → SNAP {env: v4-sealed snapshot with sealed vector + low, signed by producer}
SIG     {to: devId, blob}           // relayed signalling for other peers (sealed to recipient's dhPub)
PING/PONG, BYE{code}
```
Per-session budgets:
- 50 MB received;
- 2,000 batches;
- merge work ≤ the client's mirror of `TRELLIS_SYNC_MAX_MERGE_ITEMS` (300k), applied in chunks with `setTimeout` yields (R5-02);
- 5 failed verifications end the session and quarantine that peer for an hour.

**Device state** (IndexedDB store `peer`, schema v4; the upgrade only adds the store):
- `roster` ops;
- `batches` keyed `[node, seq]`, capped at 2,000 per node and 50 MB total;
- `peers` (last seen, addresses only for native LAN, signed HAVE);
- channel Keyring state in device meta `syncEnc.ch["p2p:<gid>"]`.

## 1.4 Data flow, gossip and convergence
1. **Producing.** The device's unacknowledged op-log entries for the P2P channel become one v4 batch, built exactly like `encSync`: whole records from `Store.committed`, purges as `{rec:null, tomb}`, and changed settings keys, at most 500 records. The channel cursor `p2pSealed` advances once the batch is stored locally. It does not wait for a peer, because the device itself is now the relay.
2. **Anti-entropy.** On connect, peers exchange `HAVE`. Each side sends the batches the other lacks, from its store, for every roster node (not just its own). The receiver opens them in seq order per node (`openBatch4`). It merges with `applyBatch` (unchanged) and adds to its `later` set whatever its merge holds that the sender lacks, which goes into its next own batch. This is the same "publish what you have that they lack" rule the relay uses today, and it is why delivery order across nodes does not matter.
3. **Withheld or forked.** A later batch whose sealed `vector` names `X:s` that this device lacks and that no peer supplied → `withheld(X)`. The device asks every other connected peer before raising an error. This is stronger than the server case, because a single forwarder cannot hide data that any other peer has.
4. **Truncation.** If a needed batch was dropped from every peer's store, the device asks for `SNAP`. The snapshot is sealed with its **sealed** vector, and the device takes coverage only from that sealed vector, never from the peer's word (R6-03). The `claim` mechanism is not needed here, because v4 snapshots always seal their vector.
5. **Store compaction.** A batch `(n, s)` is dropped once every active, non-stale roster device's signed HAVE covers it. A device past half its store cap produces a signed SNAP, so later peers can catch up from it.
6. **Convergence argument.** Every record version reaches every connected device (flooding over a connected graph, with eventual connectivity). The merge is symmetric, idempotent and absorbing (crdt-converge CC-01…15). Each receiver republishes the merge results its senders lack. So all devices reach the same state once communication quiesces. The digest check (`localDigest`) runs in `HELLO`/`HAVE` when vectors are equal, and a mismatch triggers `SNAP` from the peer.

## 1.5 Device pairing, trust and revocation
- **Create group.** Settings → Sync → Labs → "Sync directly between devices" → Create:
- a random group id `gid` (128 bits) and group key `K_g` epoch 1 (AES-256);
- an admin key pair (ECDSA);
- roster genesis signed by the admin key, then `add{this device, role: device}`.
- The admin private key is wrapped under a **recovery code** shown once (26 base32 characters, 128 bits plus a checksum; PBKDF2 at the current 310k iterations, then AES-GCM wrap). It is stored in the roster as `adminWrap`, so any device can unlock admin rights with the code. "Remember admin on this device" keeps it on the device (as built in P4: a non-extractable key in IndexedDB; red team R15-05: a choice at creation, off by default, and when the code is typed). The admin key is the roster's genesis key: it cannot be rotated, and no other key removes it.
- **Pair a device.**
- A (admin unlocked) shows QR `trellis-pair:1:<base45(deflate({gid, devId, signPub, dhPub, psk, rtcOffer?, rdv?}))>`. B scans it (BarcodeDetector where available, otherwise the camera is not required: paste the text), or the user compares a SAS code.
- After the handshake, A signs `add{kid_B, nodes:[node_B]}`, wraps `K_g` to B's `dhPub` (`rotate`-style wrap entry for the current epoch), and sends the roster ops. B verifies the chain back to genesis.
- B's HLC node for this channel is its existing `hlcNode`, since this is the same user's library.
- **Revoke** (lost or stolen device). This needs admin rights (recovery code or remembered admin):
- signed `remove{kid, cutoff: {node_X: last seq this device has from X}}` plus `rotate{epoch+1, wraps to the remaining devices}`;
- gossiped to every peer;
- every peer then refuses sessions from X's key, refuses X's batches past the cutoff (even if forwarded by others), refuses X's later roster ops, and seals new batches only under epoch+1.
- Old-epoch batches from *non-revoked* nodes are accepted for 7 days for concurrency, then refused.
- **Why admin-key-gated.** If every device could revoke, a stolen device could revoke the honest ones, and concurrent `remove(A)`/`remove(S)` would resolve by attacker-chosen (backdated) HLC. Requiring the admin key means a thief without the recovery code cannot change the roster.
- Residual: a device that had "Remember admin" can. The only remedy is a new group: re-pair and rotate (the admin key itself cannot be rotated).
- Optional hardening: a "cascade" flag on `remove` also removes every device that key added after a chosen time.

## 1.6 Tombstone garbage collection without a server
The server rule ("collect once every known node's ack passed the tombstone's position; drop nodes stale for 90 days") becomes a **group watermark**:
- Every device's signed `HAVE` carries `low`: the largest HLC `L` such that this device has applied every batch of every active roster node whose sealed `at` ≤ `L`. It is computed from its vector and the stored per-batch `at`.
- `W = min(low)` over active roster devices not stale. A device is stale if no signed HAVE or batch has been seen for `TRELLIS_P2P_STALE_DAYS` (default 90, matching `CF.stamp`'s 90-day tombstone age).
- **The rule goes in the merge**, not as a logged write. `cleanClk` drops item and block tombstones (`~del~seen`) and record tombstones whose `del` HLC < `W − SKEW_MS`, when the caller passes `{gcBelow: W}`.
- Every device applies the same pure rule, so devices whose `W` differs only temporarily re-converge. A tombstone re-acquired from a device with a lower `W` is dropped again once that device's `W` passes it.
- This is safe because `W` past a removal means every non-stale device already *applied* that removal, so no device holds the killed version live.
- A logged collection write would not work here: `_clk` merges by per-key maximum, so a collection would be undone by the next merge with any peer that still held the tombstone. The server avoids this through `planApply` server precedence, which P2P lacks.
- Hold-backs:
- **legacy participants** (file sync writers without vectors, or older clients seen in the group's file folder) set `legacyAt` like the server does, and `W` freezes while it is fresh;
- revoked devices leave the min immediately.
- Residual (same as the server): a device stale for more than 90 days that returns can resurrect items whose tombstones were collected. It gets `SNAP` first, which limits this to edits it made while away.
- Bonus: the same watermark (HAVE statements sealed through the relay) lets the **encrypted server relay** collect tombstones, closing the open item in REFACTOR-PLAN section 5 ("the encrypted relay … collects no tombstones").

## 1.7 Coexistence
- **Op log.** One ack cursor per channel: `deltaSync[server].opAck`, `p2p.sealed`, and so on. `compact(min over enabled channels)`. If a disabled or long-unreachable channel would hold more than 1,000 entries, the log truncates, `oplogTrunc` applies, and that channel falls back (server: snapshot exchange; P2P: `SNAP`).
- **Server delta (plain or encrypted) plus P2P.** These are independent channels. A device in both bridges them: it merges what arrives on either and republishes its `later` set on each. Records merge idempotently, so double arrival is harmless.
- **File sync plus P2P.** These are independent too. File snapshots merge through `applySnapshot`. Their presence sets `legacyAt` for GC.
- **Workspace isolation.** P2P covers the shared library (like delta today). An isolated workspace may have its own P2P group (`ws:<id>:p2p` meta prefix, via the existing `WS_KEYS` mechanism).
- **Encryption passphrase.** P2P does not need one (`K_g` is random). With server E2E on, both keys exist independently.

## 1.8 Threat model (P2P)

| Attacker | Can | Cannot (control → red-team lesson) |
|---|---|---|
| **Network attacker / malicious signaller** | See that two IPs talk, the timing and the sizes. Block connections. | MITM the session: SIGMA with pinned keys, PSK or SAS, never DTLS-only. Read data: AES-GCM session plus sealed batches. Inject plaintext: CRY-01/CRY-R2-01, no plaintext path or migrate window. Learn device names from mDNS: instance names are random per session (`trellis-<rand6>`) with no TXT device name (CRY-02 lesson). |
| **Malicious paired peer (a compromised but not revoked device)** | Write any content as itself, as any group member can today. Withhold. Replay its own old data. Flood. | Forge another node's batch: per-device ECDSA plus roster node binding (R6-01 class). Advance another node's seq or ack: vectors only from signed batches and HAVE (R6-01/R6-03). Bloat peer tables: only roster nodes accepted; caps of 2,000 batches per node and 50 MB; vectors trimmed to roster nodes (R6-02). Crash the merge: depth bound, size caps, a merge-work budget with yields, try/catch around each batch so one bad batch only fails that batch (R4-01, R5-02, CRY-03, SYNC-01). Corrupt nested items: unchanged `cleanClk`/`reconcile`/evidence rules (R5-01, R5-03). Pin clocks: `clampFuture` (SRV2-01/02). Hide others' batches: multi-peer `withheld` resolution. Push plug-ins that run: per-device SHA-256 approval unchanged (WEB-01/SUP-01). Change the roster: admin key required. |
| **Stolen paired device** | Read everything it had. Keep syncing until revoked. Add devices only if admin was remembered. | After revocation: read anything new (epoch rotation), get batches accepted past the cutoff, connect to anyone (key unpinned). Without the recovery code: revoke honest devices. |
| **Malicious web page or plug-in in the app origin** | (Same-origin script is game over as today.) | Use the native LAN bridge as an SSRF primitive. Native commands accept only `peer_connect(peerHandle)`, where handles come from native mDNS discovery of paired fingerprints, never host:port from JS. There is no HTTP over the bridge, and the listener runs only while P2P is on (SUP-04/NAT-01 lesson). |

## 1.9 UI (minimal)
- Settings → Sync → Labs → "Sync directly between devices (experimental)":
- Create group or Join;
- Pair a device (QR / code / paste text);
- device list (name, fingerprint, last seen, transport);
- Revoke;
- Show recovery code (needs the code or remembered admin);
- STUN/TURN fields (empty by default);
- toggles for "Use my sync server for signalling" and "Local network (apps only)".
- Status line: "Direct: 2 devices, last 3 min ago". Errors reuse the existing `withheld`/`fork`/`replay` texts. New texts need all 29 locales.

## 1.10 Staged steps (each independently mergeable, all suites green)

| Step | Content | Tests added | Size |
|---|---|---|---|
| **P1** | F-A identity, F-B envelope v4 (Keyring `channel()`, `sealBatch4`/`openBatch4`), F-C `lib/roster.js` (vendored, unused by the server yet). No UI. | `identity.test.js` (sign, wrap, non-extractable); `envelope4.test.js` (tamper, wrong signer, node not owned by kid, cutoff, replay, gap, fork, channel isolation); `roster.test.js`, a seeded property test (random concurrent ops; every permutation and partition linearises identically; invalid ops are ignored; bounds; prototype keys) | ~1,300 LOC, 7–9 d |
| **P2** | `lib/peer-proto.js` (framing, handshake, messages, caps) plus `js/spaces/peer-sync.js` (anti-entropy, batch store, SNAP, withheld across peers), on an in-memory `LoopbackLink` | `peer-proto.test.js` (handshake MITM: swapped keys fail; wrong PSK; SAS commit grinding blocked; counter reuse kills the session; plaintext refused; fuzzed decoder). **`p2p-converge.test.js`**: extend the crdt-converge harness with 3–6 simulated devices, random topologies and partitions, loss, duplicates and reorder, edits during sessions, ±2 min skew, and one device also on the server and one on file sync. Oracle: identical state and digests everywhere, equal to the snapshot merge. | ~1,500 LOC, 8–10 d |
| **P3** | Multi-channel op-log cursors and coexistence (`sync.js _syncNowImpl` runs enabled channels; `compact(min)`) | crdt-converge CC-16 (server delta plus P2P plus file, with truncations); existing CC/DC/DE suites unchanged | ~300 LOC, 2–3 d |
| **P4** | WebRTC transport `js/spaces/peer-rtc.js` (manual offer/answer with SDP minimiser, base45 plus a clean-room QR encoder, ~450 LOC), pairing and revocation UI, recovery code | **2-browser smoke** `p2p.smoke.js`: two Playwright Chromium contexts pair through pasted offer/answer (host candidates on loopback); an edit travels with no server running; revocation then rotation; the revoked context's batches are refused. **3-browser smoke**: A–B and B–C links only; A's edit reaches C through B; B withholding is caught by C via A when A–C connects. | ~1,400 LOC, 8–10 d |
| **P5** | GC watermark (`cleanClk {gcBelow}`, HAVE `low`, `legacyAt`), also for the encrypted server relay | `p2p-gc.test.js` property test: no resurrection while every device is non-stale; a stale device returning resurrects only what the residual allows; a forged low `HAVE` cannot advance `W` (signed, min) | ~400 LOC, 3–4 d |
| **P6** | Signalling: `POST /v1/signal`, an SSE `signal` event, `TRELLIS_SYNC_SIGNAL[_ONLY]`, peer-relayed `SIG`, a file-folder mailbox | `server/test/signal.test.js` (caps: 16 KB per message, 2 min TTL, 30/min per token, 100 rooms per ns, memory only; full-token scope only; sealed blobs only) | ~450 LOC, 3 d |
| **P7a** | Desktop LAN: `mdns-sd`, a Rust TCP listener (random port, bound only while on), commands `p2p_discover`, `p2p_connect(handle)`, `p2p_send`, `p2p_recv`; framing in JS through the same `peer-proto` | Rust unit tests (handle-only connect; listener closes when off); manual checklist | ~700 LOC Rust plus 200 JS, 6–8 d |
| **P7b** | Mobile LAN: Capacitor plugin `TrellisP2P` (Android NsdManager/sockets, iOS Network.framework), Info.plist entries | Instrumented smoke on emulators; manual | ~900 LOC native, 8–10 d |
| **P8** | Docs (CONTRACT "Peer sync", SECURITY-MODEL section 5b), red-team round 7 on P1–P6 | — | 3 d |

Total for Feature 1: about 7,000 LOC, 50–60 engineer-days. P1–P4 alone deliver browser-only "sync with this device".

### P2/P3 status: built

Both steps are in the tree, off by default (no page loads the new files; the channel code in `js/sync/sync.js` runs only with
device meta `p2p.on === true` and a registered channel, and P4 registers the first one). CONTRACT.md "Peer sync" is the
reference.
- **P2.** `app/lib/peer-proto.js` (pure UMD, WebCrypto only): framing (64 KB frames, 8 MB messages, depth before parse),
  the handshake in `known` / `psk` / `sas` modes as in 1.3 (sas adds a fourth message: the responder's identity box goes
  after the initiator's reveal), sealed frames with strict per-direction counters, message shapes and caps, signed HAVE,
  keyless envelope v4 checks (`verify4`), sealed snapshots (`sealSnap` / `openSnap`), per-session budgets, the SAS limiter, a
  deframer and the in-memory `loopback()` link. `app/js/spaces/peer-sync.js`: batch production from the op log, store-and-forward
  of origin-signed batches, anti-entropy by signed HAVE, merge through the encrypted relay's `applyBatch` (exported as the
  `kit` of `js/sync/sync-delta.js`), SNAP, withholding detection across peers, store compaction, quarantine.
- **P3.** `js/sync/crdt.js` `oplog.hold(name, fn)` (channel cursors: compaction keeps what the slowest channel needs),
  `js/sync/sync.js` `syncChannelsRun` / `syncInstallCursors` / `syncChannelsFeed` / `syncRegisterChannel` (syncNow runs the
  provider, then each enabled channel; records cross channels both ways), `js/sync/sync-delta.js` `markFull`, `ackOf` and
  `holdAck`.
- **Tests.** `app/test/peer-proto.test.js` PP-01…12 (MITM with swapped keys, a middle key, a stranger; wrong PSK; SAS
  codes, commit grinding, 3 tries per 10 min; counter reuse / reorder / skip; plaintext refused; a seeded fuzzed decoder);
  `app/test/p2p-converge.test.js` P2C-01…04 on the crdt-converge harness (3–6 devices, random partitions, cut links,
  shuffled and duplicated batches, edits in flight, ±2 min skew, a device also on the server and one on file sync; oracle:
  identical records and digests, equal to the snapshot merge of every device, no lost edit, nothing withheld; 400 seeds ×
  250 steps pass), plus SNAP after truncation, a withholding forwarder, a forging peer quarantined;
  `app/test/crdt-converge.test.js` CC-16 (server delta + direct + file, op-log and server-log truncations, the slower
  cursor's entries kept); `app/test/sync-channels.test.js` SC-01…05 (the js/sync/sync.js channel functions with page stubs).
  CC-01…15, CC-17 and the delta / envelope suites are unchanged (CC-12…15 and CC-17 print the same counts as before).
- **Deviations.** The batch store is memory only (the IndexedDB `peer` store comes with P4's UI; a restarted device serves
  peers by SNAP). SNAP is produced on request, not stored ahead at half the store cap. A gap in a device's own op log
  republishes every record as batches instead of sealing a SNAP of its own. While a direct channel is on, the server
  engines send an empty `ack`, so the server collects no tombstones until P5's group watermark (otherwise a peer the server
  does not know brings a collected tombstone back, which CC-16 showed). The `SIG` message is accepted and ignored (P6).
  `HAVE.low` is sent as null (P5; since P5 it is the per-node low, see "P5 status").
- **Limits.** No transport yet besides the loopback (P4: WebRTC; P7: native LAN). Roster changes (pairing, revocation,
  rotation) arrive by ROSTER gossip but nothing creates them outside tests. The merge budget counts records, not the work
  of each merge.

### P4 status: built

Browser-only "sync now with this device", behind the Labs switch (the page loads only `js/spaces/p2p.js`: Settings → Sync →
"Sync directly between devices (Labs)", device meta `p2p.on`; the rest loads on demand). CONTRACT.md "Peer sync" is the
reference; docs/SECURITY-MODEL.md 5c the threat table.
- **Transport.** `js/spaces/peer-rtc.js`: manual offer/answer, the SDP minimiser (ICE ufrag/pwd, DTLS sha-256 fingerprint, role,
  ≤ 8 candidates incl. mDNS names, rebuilt into a minimal SDP), pairing texts `TRELLIS-P2P:` + base45 (a pairing offer is
  ~263 characters, a version 10 QR code at level M), two negotiated data channels (pairing, sync). `lib/qr.js`: a clean-room
  QR encoder (versions 1–40, L/M/Q/H, all masks) with a matrix reader for the tests.
- **Device side.** `js/spaces/p2p-app.js` + `js/spaces/p2p-ui.js`: create a group (separate admin key, recovery code shown once), pair
  (psk session, fingerprint confirmed on both screens, roster checked from the genesis named in the offer), sync sessions in
  known mode (open sessions carry later edits within ~1 s: `conn.sync()`), device list, revoke (signed remove with
  chain-point cutoffs + rotate), unlock admin with the recovery code (remember or not), STUN field, leave. The first real
  channel, `"p2p"`, registers with js/sync/sync.js. The IndexedDB `peer` store holds roster ops and batches, so a restarted device
  serves everything it held. Strings in all 29 locales.
- **Tests.** `app/test/p2p.smoke.js` P2P-01 (two browsers: pairing through pasted codes, edits both ways with no server,
  restart from IndexedDB, revoke + rotate, the removed device's batch refused with `cutoff`, its next offer refused),
  P2P-02 (three browsers: A–B, B–C only; A's edit reaches C through B; B, holding admin from the recovery code, pairs C; B
  withholding is caught by C and repaired once A and C connect); `app/test/qr.test.js` QR-01…11 and
  `app/test/peer-rtc.test.js` PR-01…07 (vectors derived in the tests); `app/test/p2p-converge.test.js` P2C-05.
- **Deviations.** The `peer` store is its own IndexedDB database (`trellis-peer`, version 1) rather than a version-4 store
  of the main database: the web build keeps its data in localStorage, and a separate database needs no upgrade of a
  database other tabs hold open. Peers' signed HAVEs stay in device meta `p2pSync` (no `peers` store). The channel's Keyring
  state is in device meta `p2pRing`, not `syncEnc.ch` (the server relay's keyring rewrites `syncEnc`). The admin key's
  recovery wrap travels in the pairing exchange (`PAIR.adminWrap`, kept in device meta), not in the roster (its op shapes
  are unchanged). The recovery code is 28 characters (128 bits + an 8-bit check), shown once; there is no "show again". No
  deflate step: the packed SDP is already binary and incompressible (random ICE credentials and fingerprints). No SAS mode
  in the UI (pasting the code is the camera-less path). Old-epoch batches of non-revoked devices have no 7-day limit yet.
- **Limits.** Both devices at hand for every connection (no background sync until P6 signalling, now built, or P7 native LAN); the
  camera scan needs BarcodeDetector; one pending offer per device at a time.

### P5 status: built

The tombstone watermark of 1.6, for direct-sync groups and the encrypted relay of e2e spaces. CONTRACT.md "Tombstone
watermark" is the reference; docs/SECURITY-MODEL.md 5c the threat row.
- **Merge.** lib/sync-merge.js `cleanClk(…, gc)` / `gcClk` / `gcRecord`, `mergeSnapshots(a, b, {gc})`: an item or block
  tombstone goes when its removal's time is more than `SKEW_MS` below the watermark of the removal's own node; current
  clocks only. `lib/gc-mark.js` (pure): `coverage`, `watermark`, `record`, `stale`, `filterKnown`.
- **Statements.** Signed HAVE: `low` = `{node: ms}` (this device applied every operation of that node up to then), plus
  signed-when-present `gc` (the watermark it collects below), `cnt`, `legacyAt`, `ch`. Batches seal `hw` (the origin's own
  coverage). `HAVES` forwards the other devices' latest statements; e2e spaces send theirs with every relay request
  (server/src/delta.js keeps the latest per device, src/space-e2e.js takes only a member's own for its space).
- **Watermark.** Per node, the minimum over the counted devices of the low each stated when its own seq was at most what
  every counted device applied of it. That last condition goes beyond 1.6: "W past a removal" alone is not enough, because
  a batch sealed before its writer applied the removal can still reach a device after the tombstone went (the property test
  found it); the batches a device sealed before a statement must be applied everywhere before that statement counts.
  Removed members' batches applied unevenly stop collection; members without a node (the group's admin key) are not counted.
- **Coexistence.** A device collects only while direct sync is its only channel (js/spaces/p2p-app.js `gc`); with a provider it
  bridges and keeps its tombstones, comparing with the watermark so no record ping-pongs; a file provider sets `legacyAt`.
  The plain server's `holdAck` is unchanged (it collects nothing while a direct channel is on).
- **Stale return.** A device left out of a peer's watermark takes a snapshot first and keeps only the records it changed
  since the producer last had its batches (1.6's "SNAP first"); when two parts of a group left each other out, the one that
  counted fewer devices comes back. A collecting device merges no snapshot copy whose every clock it already covers
  (`filterKnown`), which also stops an old sealed relay snapshot, or one a late joiner writes back, from bringing a
  collected removal back.
- **Tests.** `app/test/p2p-gc.test.js` GC-01 (property: 3–5 devices, partitions, cut links, shuffled batches, edits in
  flight, ±2 min skew; no resurrection, no lost edit, identical state, nothing left under W), GC-02 (stale return; control
  without the rule resurrects), GC-03 (forged, lowered, replayed, misattributed, space-channel HAVEs), GC-04 (removed
  device, never-heard device, legacy freeze, bridging device), GC-05 (units), GC-06 (e2e relay with the real server, a late
  joiner); `server/test/delta-haves.test.js` DH-01/02.
- **Deviations.** Record and settings tombstones keep their 90-day TTL (a record tombstone carries no node). The watermark is
  per node, not one HLC. HAVE statements through the relay are signed, not sealed (they carry positions and times the
  relay sees anyway). E2E spaces have no snapshot-first rule for a member stale past 90 days.
- **Red team R16 (fixed).** Clocks: coverage is taken in the node's HLC space, never past the receiving device's own clock
  (a claim from a fast clock is capped), and a device's HLC clock never stamps below a coverage it stated (an HLC floor,
  device meta `hlcFloor`, honoured by lib/hlc.js up to a day past the wall clock); a tombstone is never collected in the
  merge that delivers it (R16-06; also the e2e `hw` path). A removed device's positions count as its cutoff, so one batch
  past it on one peer no longer freezes collection (R16-05). A device that joins with a library of its own takes a snapshot
  first and the snapshot's copy of each record its copy adds nothing to (R16-09). Two parts of a group that each collected
  apart: HAVEs state the highest watermark ever collected under, one that dominates the other's decides at once, a first
  meeting decides alike on every pair (count, then the watermarks), the part that comes back keeps what its partners changed
  (R16-03). P2P HAVEs name their group (`ch`). Tests: `p2p-gc.test.js` GC-07 (clocks set back while editing), GC-08 (a late
  joiner), `app/test/r16.test.js`.

### P6 status: built

Automatic connections between paired devices, behind "Connect automatically" in the Labs screen (device meta `p2p.auto`,
off by default; code pairs work as before). CONTRACT.md "Signalling" is the reference; docs/SECURITY-MODEL.md 5c the threat
rows; server/README.md "Signalling relay for direct sync" the operator's view.
- **Rendezvous and sealing.** `lib/p2p-rdv.js` (pure): room = HKDF(K_g, salt gid, "trellis-rdv-v1", epoch, day), so it
  rotates with every key rotation and every day (the plan's `HKDF(K_g, "trellis-rdv-v1")` plus epoch and day); a blob is
  AES-GCM under another HKDF of K_g bound to the room, padded to 512-byte steps, holding the sender's signed `{k, from, to,
  n, at, re?, sdp?}`. Devices refuse what does not open under their current rooms, a sender not active in the roster, a bad
  signature, a time more than 2 minutes off, a nonce seen before, and an answer that does not name their own pending offer.
- **Server.** `server/src/signal.js`: `POST /v1/signal {room, blob}`, `GET /v1/signal?rooms&after&wait` (long poll),
  `TRELLIS_SYNC_SIGNAL[_ONLY]`, `TRELLIS_SYNC_SIGNAL_RATE`. Caps as the row asked: 16 KB per blob, a 2-minute TTL, 30 posts a
  minute per token, 100 rooms per namespace, memory only, server tokens only, the sealed shape only; plus a refused repeat
  blob (409), 64 blobs per room, 4 rooms per read, 120 reads a minute and 8 waiting reads per token, 4,000 blobs per process.
- **Device side.** `js/spaces/p2p-signal.js` (loaded on demand with js/spaces/p2p-app.js): hello / offer / answer (the device whose kid
  sorts first offers), background reconnection while the app is open (a hello at start, 2.5 s after a session ends, every
  45 s while a device is missing), through the sync server of device meta `w5dServer` and through connected devices
  (`SIG`, forwarded once to the device it names). The STUN/TURN field of P4 is reused for these connections. Strings in all
  29 locales. Start-up weight: js/spaces/p2p.js only lists the two new files and lost about 1 KB (fallback texts the EN catalogue
  already holds, comments), which pays for the 8 new strings in the embedded EN catalogue: 46 bytes less than before.
- **Tests.** `app/test/p2p-rdv.test.js` RDV-01…06 (an independent HKDF, per-epoch / day / group ids, padding, tampering, other
  rooms, groups and epochs, forged signer, stranger, stale, replay, shapes, fuzz); `server/test/signal.test.js` SG-01…08 (off
  by default, relay, auth and per-namespace rooms, sealed shape only, replay, TTL, caps, long poll, nothing stored,
  signal-only mode); `app/test/p2p-signal.smoke.js` P2PS-01 (two browsers reconnect through the real server after a restart
  with no code exchange; an edit travels both ways and the server holds neither; every request is `{room, blob}` or a read
  of rooms; a hostile relay's tampered and replayed blobs are refused; after a revoke A reads a new room and B's blob for the
  old one does not open), P2PS-02 (three browsers, no server: A and C connect through B).
- **Deviations.** Long polling of `/v1/signal` instead of a `signal` event on the SSE `/v1/events` (EventSource cannot send
  the bearer token, and `/v1/events` belongs to the plain library); the room changes daily as well as per epoch. No
  file-folder mailbox (the slow fallback): left for later. `SIG` forwarding needs the forwarding device to have the switch
  on too. The pairing QR's `rdv?` field is not used (the room comes from the group key, which pairing hands over anyway).
- **Limits.** The relay sees sizes, timing, the room and the client addresses of the devices that use it (see 5c's
  residual). One server process only. Signalling helps only where WebRTC can connect (the same network, or across NATs with
  a STUN server the user typed); no TURN is bundled.

### P7a status: built

Direct sync between paired devices on the same local network, in the desktop app, with no server. Off by default: the
Labs screen's "On this network" switch (device meta `p2p.lan`) or "Pair a new device on this network" turns it on; the
code loads with the rest of the direct-sync files (js/spaces/p2p.js lists one more file: start-up weight +975 bytes with
the 11 English strings). CONTRACT.md "Peer sync" ("Local network") is the reference; docs/SECURITY-MODEL.md 5c the threat
rows; docs/native.md the manual checklist.
- **Native side** (`desktop/src-tauri/src/p2p_lan.rs`). mDNS with the `mdns-sd` crate (0.21.7, MIT OR Apache-2.0, pure Rust;
  first built on 0.13, replaced after P2P-08; its dependencies flume, if-addrs, socket-pktinfo, mio and fastrand are MIT /
  Apache-2.0 / BSD-3-Clause), IPv4 interfaces only; service
  `_trellis-p2p._tcp`, instance and host name `trellis-<6 random base32>` chosen by the web app at each start, TXT `v=1`,
  `t=<tag>` and, while a pairing code is shown, `p=<pairing tag>`. The release profile unwinds (P2P-08); every page load
  of the main window resets it (P2P-09). A TCP listener on a random port, bound only while on, taking connections from private and
  link-local addresses and (owner decision 2026-11, option b of "P8 / S11 status") IPv4 host addresses inside the subnet
  of one of this computer's own interfaces (`if-addrs` 0.15, MIT OR BSD-3-Clause, already a dependency of mdns-sd;
  recomputed at each start and every 30 s; loopback and point-to-point interfaces and masks outside /8…/30 ignored;
  network, broadcast, loopback, multicast and 0.0.0.0 addresses never pass); the same rule for discovered addresses. Commands `p2p_lan_start {inst, tag}`, `p2p_lan_stop`, `p2p_discover`, `p2p_connect {handle}`,
  `p2p_accept`, `p2p_send {conn, data}`, `p2p_recv {conn}`, `p2p_close {conn}` (declared in build.rs, granted to the main
  window only), event `p2p-lan`. Connect takes only a handle discovery returned; a handle maps to at most 4 resolved LAN
  addresses (IPv4 private / link-local or on an own interface's subnet, IPv6 fc00::/7; re-checked when dialled) and a
  port ≥ 1024. Opaque bytes only, base64 over the bridge: 256 KB a
  send, 1 MB queued to send (`busy` past it), 1 MB unread (the reader stops: TCP slows the peer), 16 connections, 8 inbound
  (2 per address, 30 a minute), silent inbound connections closed after 10 s, a peer that reads nothing for 20 s dropped,
  64 discovered services (the one heard from longest ago makes room).
- **Web side** (`app/js/spaces/p2p-lan.js`). The transport next to WebRTC: `link()` turns a native connection into the same
  link end peer-sync and the pairing exchange use (lib/peer-proto.js `deframer()` for the byte stream); `transport()`
  (listen, discover, dial, accept, poll / event); `attach()` the controller the direct-sync app uses. Keys per epoch from
  that epoch's group key (HKDF; P2P-12): a binding secret every LAN session mixes into its handshake (new `bind` option of
  lib/peer-proto.js, any mode) and a tag key; the advertised tag is HMAC(tag key of the newest epoch held, day, instance,
  kid), so devices of the group tell who is who and under which epoch (today's or yesterday's tag of an active roster kid
  under one of the 4 newest epochs held) and nobody else can, a removed device included once the group rotated. Inbound: the first frame's handshake mode routes it ("known"
  → a sync session; "psk" → the pairing this device is showing, at most one, 10 minutes; anything else closed), 10 s for the
  handshake. The device whose kid sorts first dials at once, the other after 20 s without a session (decision 3b), and any
  device at once a device whose tag matched under an older epoch (it missed a rotation and can't recognise us); every 4 s,
  each found device at most every 15 s; "Connect" dials at once. The dialler binds with the epoch it matched, the
  responder with its newest (one handshake can't try several secrets, so the choice is the dialler's, from the tag).
  Pairing on the network: a kind-5 code (js/spaces/peer-rtc.js; gid, pairing secret, genesis, kid; no network details);
  while it is shown the admin's device advertises a pairing tag (HMAC of the pairing secret and the instance), and the new
  device finds that advertisement and runs
  the existing psk pairing exchange (js/spaces/p2p-app.js `pairOn` / `joinOn`, now shared with WebRTC; both screens confirm the
  fingerprints), then dials again for sync. Revocation, roster checks and everything after the handshake are unchanged.
  Feature detection: the desktop commands (Tauri `invoke`) or a Capacitor plugin `TrellisP2P` (step P7b); a browser has
  neither and does not show the section.
- **Tests.** `cargo test --lib p2p_lan` (20; the review's four added: P2P-08…11; the own-subnet decision's five (with `vpn_and_virtual_interfaces_open_nothing`):
  `an_address_on_an_own_public_subnet_is_accepted`, `host_routes_point_to_point_links_and_broken_masks_open_nothing`,
  `the_rule_follows_the_interfaces_when_they_change`, `inbound_sources_use_the_same_rule`, over an injected interface list): handle-only connect (made-up handles, `host:port` strings, a removed service,
  off), listener closes when off, only LAN sources taken, caps and backpressure (`busy`), inbound caps and silent
  connections, malformed base64 / names / tags / ports / addresses, a full discovery table, stop forgets everything.
  `app/test/p2p-lan.test.js` LAN-01…13 over a stub of the native commands (byte streams cut at random places): two devices
  converge over the transport and an open session carries later edits; a stranger completes no handshake and learns no
  device id, a device with the group id but no roster entry gets `unknown_peer`; HTTP, oversized or zero length prefixes,
  sealed frames before a handshake, deep nesting, an unsolicited psk handshake and a silent connection are closed; tags;
  the controller (switch, recognition, the lower kid dials, convergence, off ends the sessions on both sides); a removed
  device refused; the kind-5 code; feature detection; a fresh page drops what an earlier page left (P2P-06); the Labs
  switch off stops it (P2P-09); per-epoch keys and a lagging device reached (P2P-12); the other device dials after 20 s;
  pairing found by its pairing tag.
  `app/test/peer-proto.test.js` PP-13 (the deframer, P2P-01). The two-browser smoke P2P-01/02 still passes (pairing moved
  into `pairOn` / `joinOn`).
- **Deviations.** No mDNS on IPv6 and no IPv6 link-local dialling (a scope id would be needed); the listener binds IPv4 only.
  The tag rotates daily and with each rotation, not per session. The responder does not try each epoch it holds (that
  would take a hint in HS1 naming the epoch to strangers); the dialler picks the responder's epoch from its tag instead.
  Pairing on the network is code-based (paste or scan); no SAS mode, as with WebRTC.
- **Limits.** Both devices need the switches on and the app open (no background service). Public IPv4 addresses work
  when both devices are on the same interface subnet (decision in "P8 / S11 status"); networks with only global IPv6
  addresses are refused (IPv4 only). The first listen may make the
  operating system ask whether Trellis may accept connections (macOS, Windows): the screen says so (decision 5a).

### P7b status: not built — needs devices

There are no Android or iOS SDKs, emulators or devices in this environment, so no native code was written (nothing that
cannot be compiled and tested). The web side is ready: `app/js/spaces/p2p-lan.js` `native()` already detects a Capacitor
plugin and drives it unchanged. What the plugin must provide:
- **Name and detection.** A Capacitor plugin registered as `TrellisP2P` (`Capacitor.Plugins.TrellisP2P`,
  `Capacitor.isPluginAvailable("TrellisP2P")` true on the device), with the methods below; any missing method makes that
  command fail with `no_command`.
- **Same shapes as the desktop commands** (each takes one object and resolves with one object; errors reject with a
  message): `start({inst, tag, ptag?}) → {port}` (≡ `p2p_lan_start`; `ptag` "" or 8–64 hex, advertised as TXT `p`; `inst` = 6 characters `[a-z2-7]`, `tag` = 8–64 hex characters,
  both checked; a second call while running keeps the listener and re-announces under the new names), `stop() → {}`,
  `discover() → {peers: [{handle, inst, tag, ptag}], mdns}` (`handle` = 16 lowercase hex characters minted by the plugin; `inst` taken
  from the instance name `trellis-<inst>`), `connect({handle}) → {conn}` (16 hex), `accept() → {conns: [id]}`,
  `send({conn, data}) → {queued}` (`data` base64, ≤ 256 KB decoded; reject with a message containing `busy` when more than
  1 MB is queued), `recv({conn}) → {data, closed}` (base64 of what arrived, ≤ 256 KB; `closed` once the connection ended and
  nothing is left to read; the id is then forgotten), `close({conn}) → {}`; event `lan` (no payload, via
  `addListener("lan", fn)`) when something changed. Discovery, connect and the caps must follow desktop/src-tauri/src/p2p_lan.rs
  exactly: no host or port parameter anywhere, handles only from discovery, LAN source and target addresses only (IPv4
  private / link-local or a host address on the subnet of one of the device's own interfaces, the same exclusions as
  `own_subnets` / `on_own_subnet`; IPv6 fc00::/7), ports ≥ 1024, 8 inbound (2 per address, 30 a minute), first byte within 10 s, 16
  connections, 64 discovered services (oldest makes room), 1 MB buffers each way with the reader paused while full, a peer
  that reads nothing for 20 s dropped, listener bound only between start and stop, closed connections freeing their
  slots, a handle keeping its first-seen address, and a parser that survives malformed packets (P2P-08). No framing or
  protocol in the plugin.
- **Android.** `NsdManager` (`registerService` with `NsdServiceInfo` service type `_trellis-p2p._tcp`, service name
  `trellis-<inst>`, attributes `v`, `t`; `discoverServices` + `resolveService`, or `registerServiceInfoCallback` on API 34+), a
  `ServerSocket` on port 0 and `Socket`s on a background executor; permissions `INTERNET`, `ACCESS_NETWORK_STATE`,
  `CHANGE_WIFI_MULTICAST_STATE` (and a `WifiManager.MulticastLock` while discovering); API 33+ `NEARBY_WIFI_DEVICES` is not
  needed for NSD. Stop everything in `handleOnPause` unless a foreground service is added (out of scope).
- **iOS.** Network.framework: `NWListener` with `NWListener.Service(name: "trellis-<inst>", type: "_trellis-p2p._tcp",
  txtRecord: v, t)` on port `.any`, `NWBrowser` for `.bonjourWithTXTRecord(type:domain:)`, `NWConnection` to the browse
  result's endpoint (the handle maps to the endpoint, so iOS does the resolving). Info.plist: `NSLocalNetworkUsageDescription`
  (a sentence saying Trellis finds the user's own devices on this network to sync directly) and `NSBonjourServices` =
  [`_trellis-p2p._tcp`]. The local-network permission prompt appears at the first start; a refusal surfaces as a start error.
  Foreground only (iOS suspends sockets in the background).
- **Tests to write with devices.** Instrumented tests mirroring the Rust ones (handle-only connect, listener closed after
  stop, caps, busy, silent inbound closed), then app/test/p2p-lan.test.js's LAN-01 against two emulators, and the manual
  checklist of docs/native.md on a phone and a desktop.
- **Where it plugs in.** A file pair in `mobile/native/` (as the calendar and App Group plugins) copied by
  `mobile/scripts/setup-native.js`, listed in app/test/native-sources.test.js; nothing in the web app changes.

### P8 / S11 status: docs and a security review (findings P2P-NN)

CONTRACT.md "Peer sync" (local network, the `bind` option, the deframer) and "Shared spaces" (a pointer to this review),
docs/SECURITY-MODEL.md 5c (local-network rows and residuals; 5b's spaces rows were reviewed and are unchanged) and this
plan. The review covered what P7a adds and a fresh look at lib/peer-proto.js / js/spaces/peer-sync.js session handling:
the handshake, replay counters, frame and decoder robustness, resource exhaustion from a local-network peer, discovery
spoofing, and what an unpaired device on the network learns.

| Id | Severity | Cause | Status | Test |
| --- | --- | --- | --- | --- |
| P2P-01 | Low | lib/peer-proto.js `deframer()` joined its whole buffer at every piece: a 64 KB frame trickled in 1-byte pieces cost ~0.4 s of the page's thread per frame, from anyone who can open a local-network connection (before any handshake) | Fixed: pieces kept in a list, joined once per frame (linear) | peer-proto PP-13 (fails before: 564 ms) |
| P2P-02 | Medium (found while building P7a) | SIGMA-I hides only the initiator's identity from an active attacker: the responder's identity box (its device id and keys) goes out in HS2 before it knows who connected. Over WebRTC both sides had exchanged codes first; on a LAN anyone can connect, and anyone who copies an advertisement can be dialled | Fixed in P7a: every LAN session mixes a binding secret derived from the group id into its keys (`bind`); without it no box opens on either side | p2p-lan LAN-02 |
| P2P-03 | Medium | The listener bound all IPv4 interfaces and took any source: a computer with a public address (no NAT) would have been reachable from the internet while the switch is on | Fixed: inbound connections from addresses that are not private or link-local are closed at once | cargo `only_lan_sources_are_taken` (fails before) |
| P2P-04 | Low | mDNS announced on IPv6 interfaces too, where SLAAC addresses can carry the hardware address, though no IPv6 link-local address can be dialled here | Fixed: IPv4 interfaces only | (configuration; checked by `cargo check`, no unit test without a network) |
| P2P-05 | Low | A full discovery table (64) refused every new service: a burst of fake announcements froze discovery until the switch was turned off | Fixed: the service heard from longest ago makes room | cargo `a_full_discovery_table_makes_room` (fails before) |
| P2P-06 | Low | A page reload left the previous page's native connections open: nobody read them, their buffers filled, the reader stopped and they kept their slots for good (16 reloads and the LAN transport stopped working until restart) | Fixed: a page that starts the transport afresh stops the native side first | p2p-lan LAN-09 (fails before) |
| P2P-07 | Info | Concurrent `p2p_connect` calls could pass the 16-connection cap (checked before connecting only) | Fixed: checked again when the connection is added | (covered by the cap code path; no race test) |
| P2P-08 | High (independent review) | mdns-sd 0.13.11 `read_char_string` indexed past the end of a truncated HINFO record: one ~25–31-byte packet from any host on the link panicked the daemon thread, and with `panic = "abort"` the whole app ended | Fixed: mdns-sd 0.21.7 (bounds-checked since 0.21's #499, fuzzed upstream); release profile `panic = "unwind"` so a future panic there ends discovery only (`mdns: false`); browse restarted every 10 min and past 300 events a minute to bound the crate's cache; the daemon is shut down if setup fails after it started. Reproduced with a live daemon: 0.13.11 aborts (exit 134, `index out of bounds: the len is 31 but the index is 31`), 0.21.7 keeps running | cargo `mdns_parser_survives_malformed_packets` (the packet, truncations, 4,000 seeded mutations) |
| P2P-09 | Low–Medium (review) | The native side outlived "off": the Labs switch only saved the setting, and after a reload nothing stopped the listener or the announcement | Fixed: both switches gate it, the Labs switch off stops it, and every main-window page load resets the native side (Tauri `on_page_load`) | LAN-10, cargo `a_page_load_reset_closes_everything` |
| P2P-10 | Low (review) | Closed connections kept counting against the listener's caps: about 8 dropped connections filled it | Fixed: closed connections with nothing to read leave the table; only live ones count | cargo `closed_connections_free_their_slots` (fails before) |
| P2P-11 | Low (review) | A later announcement of a known name replaced the handle's addresses and port | Fixed: first-seen address first, new ones only as candidates (≤ 4), a failing one moves to the back | cargo `a_forged_announcement_does_not_move_a_known_handle` (fails before) |
| P2P-12 | Low (review) | `bind` and the tag came from the group id, which kind-1, -3 and -5 codes show in plain text: anyone who saw a code (a sync code pasted through a messenger) could complete the bound layer and learn device ids | Fixed: per-epoch keys from the group key (never in a code, rotated on removal; decision 1b), tags under the newest epoch, epochs tried when recognising, a lagging device dialled by one that holds its epoch; pairing found by a tag from the code's secret | LAN-02, LAN-04, LAN-11, LAN-13 |

Also from the review: an inbound connection silent for 10 s was already closed natively (`first_byte`, cargo
`inbound_caps_and_silent_connections`); the accept thread now blocks (stop wakes it with a loopback connection) instead
of polling every 20 ms.

No finding in the fresh look at the session itself: counters are strict per direction and checked before decryption,
plaintext after the handshake and sealed frames before it end the session, every error is a `{code}`, the depth is checked
before parsing, message, session and handshake sizes are capped (8 MB, 50 MB, 8 KB), the transcript binds the group id and
both roles, and keys are per session. Shared spaces (S11): this round covered only what spaces share with direct sync
(lib/peer-proto.js signed HAVEs and sealed snapshots, the roster's use in sessions); the server routes, the live channel
and the e2e space paths were last red-teamed in R13–R17 and are unchanged here, so 5b is unchanged and a full spaces round
stays open.

**Decisions.** Applied after the review: 1(b) the keys follow the epoch (P2P-12), 3(b) the other device dials after 20 s,
4 accepted as residual, 5(a) a note next to the switch (`p2p.lanFirewall`, 29 locales). Decided later by the owner:
- *Networks with public or global-only addresses* (some campus or ISP-bridged networks, IPv6-only LANs) were refused in
  both directions. Options were: (a) keep LAN-only addresses; (b) also accept addresses on the same subnet as one of this
  computer's interfaces, whatever their range; (c) a per-device "allow this network" setting. **Chosen: (b)**, built in
  desktop/src-tauri/src/p2p_lan.rs (`own_subnets`, `on_own_subnet`, `Lan::addr_ok`): IPv4 interface address + netmask,
  network and broadcast addresses, loopback, multicast and 0.0.0.0 excluded, loopback and point-to-point interfaces and
  masks outside /8…/30 ignored (a /32 or a tunnel opens nothing), re-read at each start and every 30 s; after review,
  VPN / overlay / virtual adapters (by name: Tailscale, WireGuard, wintun, OpenVPN TAP, ZeroTier, utun, Hyper-V …) and
  anything in CGNAT 100.64/10 never open through it (test `vpn_and_virtual_interfaces_open_nothing`); the same rule for
  inbound sources, discovered addresses and dialling; port ≥ 1024, handle-only connect, the caps and IPv4-only mDNS
  unchanged. IPv6-only LANs stay refused.

---

# Feature 2: optional multi-user shared spaces

## 2.1 Model
- **A space is its own server namespace.** `ns = sha256("space:" + spaceId)` (64 hex, which matches `store.nsDir`'s check). So `data.json`, attachments, blobs, quota, the delta log, node keys and the relay are separated per space by the existing code paths.
- **Space metadata:** `DATA_DIR/<ns>/space.json` (mode 0600):
```
{v:1, id, name, createdAt, e2e: bool, ownerId,
 members: {memberId: {name, role, signPub?, dhPub?, nodes:[node], addedBy, addedAt, removedAt?}},
 invites: {sha256(secret): {id, role, mode:"link"|"approve", expiresAt, maxUses, uses, createdBy, revokedAt?, keyWrap?}},
 pending: {memberId: {...}}, keyEpoch, settingsAllow:[…], audit:[last 500]}
```
- **Auth: invite-derived per-member tokens.** There are no passwords or email accounts. A user's personal library keeps using their operator-configured server token, which is the existing "account".
- A member token `tmem_<32B>` is stored hashed in `_secrets.json` as `{kind:"member", ns, spaceId, memberId, device, createdAt}`.
- **The role is read from `space.json` on every request**, so role changes and removals take effect immediately.
- Space ns are **not** added to `nsSet`. Consequently `secretNs` (calendar, MCP, broker), `basicToken` (CalDAV) and every full-token-only route can never resolve to a space.
- Optional later step: real user accounts. Out of scope; member tokens already give per-user identity per space.

## 2.2 Server endpoints and config
Config (all off by default):
- `TRELLIS_SYNC_SPACES=1`;
- `TRELLIS_SYNC_SPACE_CREATORS` (token hashes allowed to create spaces; default: all full tokens);
- `TRELLIS_SYNC_SPACES_MAX` (20 per creator);
- `TRELLIS_SYNC_SPACE_MAX_MEMBERS` (50);
- `TRELLIS_SYNC_INVITE_MAX_TTL` (7 d; default 48 h);
- `TRELLIS_SYNC_LIVE=1`;
- `TRELLIS_SYNC_LIVE_MAX_SUBS` (200 per process);
- `TRELLIS_SYNC_LIVE_RATE` (20 messages/s per device, coalesced).

```
POST   /v1/spaces                      full token → {spaceId, memberId, token}  body {name, e2e, signPub?, dhPub?, node, memberName}
GET    /v1/spaces/:id                  member → {name, e2e, myRole, members[{id,name,role}], keyEpoch}
PATCH  /v1/spaces/:id                  admin+ {name, settingsAllow}
DELETE /v1/spaces/:id                  owner (closes live streams, revokes all member tokens, deletes ns dir)
POST   /v1/spaces/:id/invites          admin+ {role ≤ inviter's grantable, mode, expiresIn, maxUses, keyWrap?} → {inviteId, secret}
DELETE /v1/spaces/:id/invites/:iid     admin+
POST   /v1/join                        public, rate-limited {spaceId, secret, name, node, signPub?, dhPub?} → {memberId, token, role, status:"active"|"pending", keyWrap?}
POST   /v1/spaces/:id/members/:mid     admin+ {role} | {approve:true}
DELETE /v1/spaces/:id/members/:mid     admin+ (owner for admins) → revoke tokens, close streams, drop nodes + node keys from delta log
POST   /v1/spaces/:id/transfer         owner {to}
GET/POST /v1/spaces/:id/roster         E2E: signed roster ops (server verifies signatures with node:crypto and role rules from vendored roster.js)
GET    /v1/spaces/:id/keys/mine        E2E: wrapped space keys for my kid
POST   /v1/spaces/:id/comments         commenter+ (see 2.4)
GET    /v1/live?space=:id  (SSE)       member: events changed, presence, cursor, op (live ops), member (roster/role changes), bye
POST   /v1/live                        member: ephemeral {kind:"presence"|"cursor"|"op", …} ≤ 4 KB
```
- **Invite links:** `https://<app>/#join=<host>/<spaceId>.<secret>[.<k_inv>]`. The secret and `k_inv` sit in the **fragment**, so they never reach server logs or the Referer.
- Join failures count toward `authFailed` per IP. Invite secrets are 128 bits, looked up by sha256 (no comparison of the secret itself).
- Joining shows the **server host and space name** before anything is sent. The member token goes into TrellisVault, never into localStorage (WEB-03).
- Every create, revoke, join, role change, removal and transfer is written to `_audit.log` (existing `createAudit`).

## 2.3 Role enforcement (server): one default-deny gate
`authorizeMember(auth, M, seg, ctx)` runs in `v1()` before any route, the same way `checkScope` runs today. Any route not listed is denied with 403.

| Capability | viewer | commenter | editor | admin | owner |
|---|---|---|---|---|---|
| GET `/v1/data`, `/v1/delta` pull (never becomes a known node, R6-02), GET tasks/projects/pages/search (plain), GET attachments/blobs, `/v1/live` SSE, POST `/v1/live` presence/cursor | ✓ | ✓ | ✓ | ✓ | ✓ |
| POST `/v1/spaces/:id/comments` | – | ✓ | ✓ | ✓ | ✓ |
| `/v1/delta` with entries/full/settings/batch, PUT `/v1/data`, REST writes, attachment/blob PUT, POST `/v1/live` `op` | – | – | ✓ | ✓ | ✓ |
| Invites (≤ editor), approve, remove editors/commenters/viewers, PATCH space | – | – | – | ✓ | ✓ |
| Admins, transfer, delete, E2E `rotate` | – | – | – | – | ✓ |
| api-tokens, capture-tokens, capture, secret addresses (calendar/MCP/broker/e-mail/webhooks), integrations, push, plug-in fetch, fetch-ics, link-preview, unsplash, CalDAV, MCP | – | – | – | – | – (not available in spaces v1) |

Server-side content checks for **plain** spaces. These extend the delta `handle()` and `putData`:
- `settings` writes are limited to `space.settingsAllow` (default `tags`, `contexts`, `tagMeta`, `tagOrder`, `inboxSections`). `syncedPlugins` and `workspaces` are **never** allowed, so an editor cannot push plug-ins to others.
- `createdBy` on a new record must equal the pusher's memberId, and it is immutable afterwards.
- **Clock ownership.** In a plain space the server is the hub, so it already holds every genuine clock. A pushed `_clk` entry (field, item or block) that the server does not already have must name the pusher's node, and the node must be in `members[me].nodes`. Otherwise the server answers 403 `forged_clock`. This makes `_clk`-derived attribution authoritative (2.6).
- Commenter, viewer, capture and similar writes never use delta. `comments` is a dedicated endpoint: the server mutates with `by = memberId` and allows only add, edit-own and delete-own. Owners and admins may delete any comment.

**Route-coverage test.** It parses the route table from `app.js` and the `w10-*.js` modules, and calls every method × path × role with a member token. It asserts 403 or 404 for everything outside the matrix. A new route that does not opt in fails the test. This is the only way to keep "a viewer can't write through *any* endpoint" true as the builders add routes.

## 2.4 End-to-end encrypted spaces (optional per space, `e2e: true`)
- **Converting a plain space (WS4 G9, built).** The owner turns it on (`POST /v1/spaces/:id/convert`,
  server/src/space-convert.js): refused while guests, pending members or published items exist; the server deletes every
  plain file of the space but space.json, the owner's device posts the genesis and a sealed snapshot, other members
  register their keys and are let in by an admin's device. Never back to plain. docs/SECURITY-MODEL.md 5b⁗.
- **Key.** Space key `K_s` (AES-256) per epoch. Batches and snapshots use envelope v4 with `ch = "space:<id>"` and `epoch`. Wraps use HPKE-style P-256 to each member device's `dhPub`, with AAD `[spaceId, epoch, memberId, kid]`, stored server-side under `/keys`.
- **Roster.** `lib/roster.js` with the five roles. The server keeps its own `space.json` in step and refuses roster ops whose signer lacks the role. Clients verify independently, so a malicious server cannot add members.
- **Invites.**
- `approve` mode (default): the invitee joins as pending with its public keys. An admin device that is online sees "X wants to join". It can optionally compare fingerprints out of band. Then it signs `add`, wraps `K_s` and posts both.
- `link` mode: at creation the admin wraps `K_s` with a random `k_inv` that travels only in the link fragment. The server stores `keyWrap`. Anyone holding the link before it expires or is used up gets the key; the UI states this.
- **What the server enforces under E2E:** viewer and commenter cannot push batches or snapshots, and commenters use `/comments`. In E2E mode `/comments` carries signed sealed comment ops `{recordId, field:"comments", put|del, item}` that the server relays opaquely. **What clients enforce:** a comment op is applied only to the `comments` array, only for its signer's own items (`by == signer memberId`), and only if the signer's role in the roster allows it. Editor+ batches are accepted from roster editors only.
- **Removing a member** means signed `remove{kid…, cutoff}` plus `rotate{epoch+1}` (the owner, or an admin for non-admins). The server also revokes their tokens immediately.
- After rotation, compaction re-seals the snapshot under the new epoch and the server deletes old-epoch batches.
- **Limits, stated in the UI:** a removed member keeps everything they synced, and any old-epoch ciphertext they copied (or that a compromised server gives them) stays readable by them. They cannot read anything written after the rotation. The server stops them from fetching even old ciphertext.
- **Attribution in E2E is advisory among editors.** Batches carry whole records, and a relaying editor's batch legitimately contains other members' edits, so clock-node attribution cannot be verified per field without per-field signatures (out of scope). Batch *senders* are authenticated, and comments and roster changes are authenticated.
- GC: the P5 watermark over sealed HAVE statements relayed through the server.

## 2.5 Client: personal plus shared via workspaces
- A space is a workspace entry: `settings.workspaces[] = {id, name, color, space: {host, spaceId}}`. The fact that a workspace is a space is device-local: its credentials live in `ws:<id>:` meta and vault keys, and other devices of the same user join with their own member token or invite. It uses the isolation machinery (`wsConf[id] = {sync:"own", settings:"own"}`). The space's snapshot is a plain library without `workspaceId`, and incoming records are stamped with the workspace on apply (existing interceptor).
- **Required change:** delta sync per isolated workspace. Today isolation forces snapshots.
- Op-log entries get `ws`.
- The stamper uses a **per-space HLC node** (`ws:<id>:hlcNode`, registered at join as a member node). This makes nodes unlinkable across spaces, lets the server bind node keys per space and lets attribution map node → member.
- `oplogSeq` per workspace.
- `TrellisDeltaSync.create({ws})` filters entries and records by workspace.
- **Isolation guards:**
- An interceptor refuses to change `workspaceId` across a space boundary. "Move to space…" is an explicit action: copy with new ids into the space, then delete locally, after a confirmation that names the space and its members.
- The personal snapshot shape hook already excludes isolated workspaces. Personal REST, MCP and AI features read only the personal ns or the open workspace.
- `syncedPlugins` coming from a space are never applied.
- Backups include spaces locally, marked as such.
- **Rendering other people's content** (members are now untrusted *users*):
- remote images and styles in space content are blocked by default and load on click (SUP-R2-02, WEB-R2-01);
- Mermaid and KaTeX rendering of space content runs under time and size budgets (WEB-R3-01/02);
- every id goes through `CSS.escape` (R4-02).
- **UI (minimal):**
- workspace switcher shows a "shared" badge;
- Space settings: members with roles, invite (role, expiry, link or approve), remove, leave, transfer;
- viewer mode: the editor is read-only and list actions are hidden;
- commenter mode: comments only;
- avatars and colors in headers;
- "edited by X" in the detail panel;
- live cursors.

## 2.6 Attribution
- `createdBy: memberId` is stamped on create in a space workspace. Its merge rule is "first clock wins" (immutable, and enforced by the server in plain mode).
- `editedBy` per field, item or block is **derived** from `_clk` HLC node → member, using `space.json` or roster `nodes`. No new fields are added, and no extra merge conflicts appear. "Last edited by" is the node of the record's newest clock.
- `comment.by` / `activity.by` use the memberId in spaces (personal libraries keep `"you"`). The display maps a memberId to a name and shows "you" for the device's own member.

## 2.7 Real-time transport
- SSE (`/v1/live`) plus POST is built on the existing `/v1/events` machinery: Node built-ins only, and it works through proxies. WebSocket (a hand-written RFC 6455 framer) is a later option, not needed in v1.
- A `changed` event triggers an immediate delta pull, which is already how the push nudge works.
- Ephemeral messages are never stored. They are kept in memory for 30 s and dropped for slow subscribers:
```
presence {member, device, view, recordId?, at}
cursor   {member, device, recordId, field:"body"|"notes", block, anchor: RelPos, head: RelPos, color}   // block editor
cursor   {member, device, pageId, canvas:{x,y}, sel:[elementId…]}                                     // edgeless
op       {member, device, recordId, block, ops:[seq-text ops], base: blockHash}                      // live co-editing (2.8)
```
- E2E spaces seal each message with `HKDF(K_s,"trellis-live-v1")`, a per-sender counter and a 30 s window. Cursors are not signed: spoofing someone's cursor is low impact, and signing would cost about 1 ms per message. `op` messages are signed. Cursor positions of viewers are allowed.
- Client module `js/spaces/live.js`. Throttling: 50 ms for cursors and 30 ms for op batches. Presence is shown only for the open workspace.

## 2.8 Character-level conflicts: a sequence CRDT for block text
**Evaluation.** Today a same-block conflict keeps the higher HLC's block and the other text is lost (CONTRACT "Same block edited on both devices"). Options considered:

| Option | Format change | Offline concurrent edits | Cost | Verdict |
|---|---|---|---|---|
| A. **Live-session sequence CRDT** (ephemeral, in memory per co-edited block) | None | Still last writer wins per block | Small: state only while two or more people are in a block | **Do first.** It covers the real-time case users notice. |
| B. Persistent per-block sequence state `_seq` | A new record field, carried as data by older clients | Character merge | Text × 1.3–2 for typical typing (run-length), plus tombstones until GC. Merge O(items) per block. | **Optional later stage**, opt-in per space. |
| C. Whole-document Yjs-style CRDT replacing block text | Breaks snapshot and patch formats, export and editors | Character merge | Large | Rejected |

**The first build, the seq-text module** (pure, clean-room, about 600 LOC; since replaced by Yjs: `app/lib/live-text.js` over `app/lib/yjs.js`, see "S7 status"):
- An RGA list of **runs** `{id:[nodeIdx, ctr], len, origin: leftId, text, del}`.
- Concurrent inserts at the same origin are ordered by `(ctr desc, node)`. Runs are inserted atomically, which avoids interleaving of concurrent multi-character typing.
- Ops: `ins{id, after, text}` and `del{ranges:[[id, len]]}`.
- `RelPos = {id, assoc}` gives stable cursors.
- Map-indexed lookups keep the work linear (the R5-02 lesson). Caps: 20,000 runs or 64 KB per block state; past the cap the session ends and the block falls back to last writer wins.

**A: live sessions.**
1. When a second member focuses a block, the session's seed is the block text with the highest block clock (`"<field>#<id>"`). A joiner whose local block hash differs first flushes its pending save and pulls. Its unsynced local edits to that block are then rebased onto the seed as a text diff, turned into `ins`/`del` ops.
2. Typing produces ops over `/v1/live` (or P2P later). Remote ops apply to the contenteditable block while the caret is preserved through RelPos.
3. Every participant persists the converged text through the normal debounced `W9P.save`/`saveTask`. The texts are identical, so the block merge (higher HLC wins) loses nothing.

The block editor (`js/notes/editor.js`) needs hooks: `onBlockInput(blockId, before, after)` and `applyRemote(blockId, ops)`. The operations work on the block's Markdown source. Concurrent inline-formatting toggles can leave odd markup; this is a known limit.

**B: persistent `_seq`** (if pursued):
- `rec._seq = {"<field>#<blockId>": "<base64 compact runs>"}`, present only for blocks edited while character merge is on.
- The `_seq` entry for a block counts only if `hash(text(seq)) == blockHash` in `_clk`. This is the R5-01 "describes its value" rule. Otherwise the block uses last writer wins as today.
- Merge: union of runs, then the RGA order.
- Delta patch type `q: [[key, ops]]`.
- GC: squash a block's state to a fresh base once the watermark (server `stablePos`, or P5 `W`) passes all its runs. Dropping the state is always safe because it degrades to last writer wins.
- Server: vendored lib, `validateSnapshot` caps, counted in `mergeWork`.
- Migration: none. Absent means last writer wins. Older clients carry `_seq` as data, and their edits make `_clk` stale, which gives the whole-record rule.

## 2.11 Per-page shares, guests and project roles (round 10: built), and restricted projects (built)

WS4 G11 (built): a guest can also be given one project (`projectShares {project: {guest: view|comment|intake}}`), read
through fixed-field guest routes; intake adds tasks to the project's Inbox / Triage section (server/src/space-share.js,
docs/SECURITY-MODEL.md 5b⁗). WS4 G12 (built): each member is a Human object of the space (js/spaces/people-objects.js).

Built (server/src/space-share.js; docs/SECURITY-MODEL.md 5b″): page shares `{page: {member: view|comment|edit}}`, the guest role
(its own default-deny gate list), project roles `{project: {member: viewer|commenter|editor}}` as an override of the space role,
enforced on every write path; "Shared with me", People with access and Project roles on the device. Plain spaces only.

Built in the deferred-items wave (package "d-collab"; app/CONTRACT.md "Restricted projects", docs/SECURITY-MODEL.md 5b‴): a
project role "none" and a project-level `restricted` flag (space.json `restricted: {projectId: true}`): a restricted project is
seen only by admins, the owner and members given a role on it. Every read path filters by the member's view; a delta pull
filters the ops of the shared log by the server's current copy instead of keeping a per-member watermark: an op that may have
moved a record out of sight names it in `hide`, one that moved it into sight brings it back whole in `wanted`, and a change of
access changes the member's epoch (its devices take the filtered snapshot exchange). End-to-end spaces still refuse it.
The round-10 plan, for reference: (1) a project-level `visibility:
"members"` flag in space.json; (2) the server filters what it serves: `GET /v1/data` and REST reads leave out the project, its
tasks and pages for members outside it; delta pulls filter entries by record (the delta log keeps per-entry record ids, so a
filtered pull answers a member-specific HAVE; a member's vector then no longer equals the log position, so the server keeps a
per-member watermark); live `changed` / `op` / `presence` / `cursor` events for those records go only to members who may read
them; search and attachments by record; (3) a member losing access gets tombstone-like "hide" entries so its copy drops the
records; (4) end-to-end spaces would need a per-project key (a sub-roster), out of scope. Size L; the scope rules of 2.11 stay
the write side.

## 2.9 Compatibility and migration
- Single-user installs: nothing changes until the Labs flag is set. Snapshot, delta and envelope v1–v3 formats are unchanged. Spaces use v4 only when E2E.
- Server without spaces: `/v1/spaces` returns 404 and the client hides the feature (the same pattern as delta's 404 memory).
- Clients older than the spaces build cannot join (they cannot parse the invite fragment). If one is given a member token by hand, the role gate still applies.
- Existing workspaces cannot be converted in place. "Share this workspace" creates a space and **copies** its records with their existing ids (a fresh ns, so there is no collision), then switches the workspace to the space provider after confirmation. `activity.by:"you"` becomes the owner's memberId on copy.

## 2.10 Staged steps (each independently mergeable, all suites green)

| Step | Content | Tests | Size | Depends on |
|---|---|---|---|---|
| **S1** | Server: `space.json`, member tokens, `authorizeMember` default-deny gate, `POST/GET/DELETE /v1/spaces`, flag off by default | **Route-coverage authz test** (every route × role); `spaces.test.js` (separate ns per space, quota/delta/relay per ns, space ns absent from `nsSet` so CalDAV, MCP and calendar refuse) | ~900 LOC, 6–7 d | — |
| **S2** | Invites, join, approve, roles, remove, transfer, audit | invite expiry, max uses, revoked, brute-force limiter; immediate effect of removal (an in-flight delta gets 403, the SSE stream closes, node keys drop); admins cannot grant admin | ~600 LOC, 4–5 d | S1 |
| **S3** | Client: space workspaces, join flow (`#join=`), per-workspace delta (op log `ws`, per-space HLC node, `oplogSeq:<ws>`), isolation guards, render guards for member content | crdt-converge CC-17 (two users × two devices each, personal plus space, no leakage either way: personal records never appear in the space ns and vice versa); arch ratchet; **2-browser smoke** (owner and editor edit, convergence) | ~1,500 LOC, 9–11 d | S2, object model (if records change shape) |
| **S4** | Plain-space content checks: settings allow-list, `createdBy` immutability, clock ownership, `/comments`, viewer and commenter UI modes | `spaces-enforce.test.js` (viewer write attempts through delta entries, snapshot PUT, REST, attachments, blob, live op, capture, MCP, CalDAV all fail; commenter edits a title → 403; forged clock naming another node → 403); **3-browser smoke** (owner, editor, viewer: the viewer's UI is read-only and the viewer token's direct fetches are refused) | ~700 LOC, 5–6 d | docs/comments builder (comment model and anchors) |
| **S5** | Attribution: `createdBy`, node → member mapping, "edited by" | unit tests plus a smoke check | ~300 LOC, 2 d | Plane members (assignee ids) |
| **S6** | Live channel: `/v1/live` SSE/POST, presence, block-editor cursors and selections | `live.test.js` (rate and size caps, viewer may send cursors but not ops, removal closes the stream, nothing persisted); **3-browser smoke** (cursors visible within 500 ms) | ~900 LOC, 6–7 d | — |
| **S7** | Live character-level sessions (`lib/live-text.js` on Yjs, first built as the seq-text module; editor hooks) | `live-text.test.js` property test (random concurrent ops in any order with duplicates converge; insert/delete commute; idempotent; RelPos stable; linear time at 20k runs); **3-browser smoke** (three contexts type in one block at once, identical text everywhere, nothing lost after persistence and a sync) | ~1,100 LOC, 8–10 d | S6 |
| **S8** | E2E spaces: F-A, F-B, F-C (shared with P1), wrapping, approve and link invites, rotation on removal, sealed live messages, comment ops, GC watermark | `spaces-e2e.test.js` (a hostile server simulated as in DE-01…11: adds a member, replays, withholds, swaps wraps; a removed member cannot open epoch+1; cutoff enforcement; a commenter's forged field change is ignored) | ~1,600 LOC, 10–12 d | P1 |
| **S9** | Edgeless presence (canvas cursor and selection) plus per-element merge check | smoke | ~350 LOC, 3 d | **whiteboard builder** (`js/whiteboard/edgeless.js` element model: elements must be an id-array field or records so `CF` per-item merge applies) |
| **S10** (optional) | Persistent `_seq` (option B), server vendoring, GC squash | property and convergence tests with old-format devices; perf budget for a 500-block page | ~1,400 LOC, 10–12 d | S7 |
| **S11** | Docs (CONTRACT "Shared spaces", SECURITY-MODEL actors and sections), red-team round | — | 3 d | — |

**S11 status: done.** The docs are current, the code spaces share with direct sync was reviewed with P8 (see "P8 / S11 status" under Feature 1), and the full red-team round of the spaces server, live channel and e2e paths found two Low issues, both fixed (docs/SECURITY-MODEL.md, "Shared spaces red team (round S11)").

Total for Feature 2 without S10: about 8,000 LOC, 55–65 engineer-days. S1–S6 give working plain shared spaces with live presence.

**S7 status: built, and the merge is now Yjs** (option A only; option B is S10). The session's document is a Yjs text: `app/lib/live-text.js` (`TrellisLiveText`) around the Yjs library (`app/lib/yjs.js`, the npm packages `yjs` and `lib0` joined by `scripts/lib-bundle.js`). An op is one Yjs update in base64 (`{u}`), checked by the server and by every member (only plain text of the block's one text; at most 4,096 bytes, 1,024 characters, 64 delete ranges); the base text is built as Yjs client 1 on every device; ops that name characters not seen yet wait inside Yjs (at most 65,536 bytes). Tests: `app/test/live-text.test.js` LVT-01…18. The rest of this paragraph describes the first build, whose session handling (keys, messages, join merge, giving way) is unchanged. First build: the seq-text module (`TrellisSeqText`, clean room): runs with (site, Lamport counter) ids placed after the character they were typed after, higher id first among concurrent inserts; tombstone deletes that keep their text; out-of-order ops wait in a buffer of at most 1,000; RelPos `{id, assoc}`; snapshot/load; `joinMerge` takes a member's own copy of a block into a session without dropping a character. Limits: 20,000 runs, 65,536 visible characters (262,144 with tombstones), 1,024 characters per insert, 256 ranges per delete. `app/js/spaces/live-edit.js` (loaded on demand with `js/spaces/live.js`) keys a session by (record, field, segment, block ordinal `"o<i>"`, hash of the block's text before the first edit), so members starting from the same text share it; it diffs local typing (common prefix and suffix) into ops, sends at most one batch per 50 ms (`q` counts messages), applies remote ops to the block's own text nodes keeping the caret by RelPos, and lets every editor save the converged text through the normal path (`AFE.patch` keeps a session's block in place of an older synced copy; `EditMerge.refresh` after the session). Late join or a gap in `q`: `sync` request, the snapshot answered in pieces to that member's tab only, union with the ops already held, then `joinMerge`. Two sessions for one block (bases differ: someone typed from an older copy): every device orders them by `base|block`; the device whose session sorts second gives way, carrying its own typing and its base text over with `joinMerge`. Sessions end 6 s after the last op; queued ops older than 4 s are not sent. Server: `op` and `sync` for editors and up only (403 `live_forbidden` before parsing further), ops shape-checked with `vendor/seq-text.js`, a separate per-member budget `TRELLIS_SYNC_LIVE_OP_RATE` (30/s, burst 60) beside the unchanged R9 limits; e2e spaces relay neither (S8 TODO in `js/spaces/live-edit.js`). Offline concurrent edits of one paragraph still resolve last writer wins (S10). Tests: the seq-text tests (now `app/test/live-text.test.js`) ST-01…11 (600 seeded three-site rounds, random order with duplicates), `server/test/live.test.js` LV-11…13, `app/test/live-edit.smoke.js` LE-01…04 (three browsers in one paragraph; start and end; a late joiner; two sessions for one block).

**S9 status: built.** Element model: already per element (`page.edgeless` is an "id" array of lib/crdt-fields.js with item cap 2,000, per-element clocks, tombstones and a digest; delta sync sends changed elements only), so no format change and no migration. Concurrent edits of different elements all survive; one element changed on two devices at once keeps the newer change as a whole element (the item has one clock: no merge per key inside an element; a per-key merge would need per-key clocks in the element family, a format change for lib/crdt-fields.js and the server's vendored copy, left for later); a removal loses to a change it never saw. Presence: `app/js/spaces/live-board.js` (clean room), loaded by js/spaces/live.js only once a board of a page in a space opens, takes over the S9-lite board code of js/spaces/live.js: the pointer in board coordinates, re-sent from its last screen point on every pan and zoom of the sender, the sorted selection, `out: true` while the pointer is off the board (server src/live.js passes `out` only as `true`), one closing message when the board closes, at most one message per 60 ms plus a 10 s heartbeat, a board cursor dropped after 15 s without news; drawn clipped to the board, selection outlines from the receiver's own element boxes, a disc with the member's initials at the board's edge for a pointer off the visible board. Sent through js/spaces/live.js `send` (sealed in e2e spaces; nothing new in clear). No "hide my presence" setting exists to respect; nothing animates. No new UI strings; startup weight unchanged (6,143,738 bytes: no startup file touched). Tests: `app/test/edgeless-live.smoke.js` ELV-01/02, `app/test/edgeless-merge.test.js` EM-01…03, `server/test/live.test.js` LV-02 (board cursor fields), `app/test/live.smoke.js` LIVE-03 unchanged.

**S8 status: built** (fixes Anytype audit item B9). Server: `server/src/space-e2e.js` (with `src/spaces.js`, `src/live.js`, `src/delta.js`, `src/service.js`): an e2e space needs the owner's public keys; `GET/POST /v1/spaces/:id/roster` (ops posted by their own signer, verified with `vendor/roster.js`, stored only if applied without undoing an earlier op; space.json follows add / role / remove / rotate / transfer, and an add must name a member the server knows with those keys and nodes); `GET …/keys/mine` read from the signed roster; sealed comment ops (`POST/GET …/comments`, last 2,000); a member's sync carries only v4 envelopes of its own kid; plain approve, role, remove-other and transfer answer `409 e2e_roster`; live `sealed` messages (w = editing, editor only; `to` for sync answers), no presence kept. Client: `app/js/spaces/spaces-e2e.js` (lazy, with lib/roster.js and js/spaces/identity.js): roster pinned to the genesis named in the link; a key wrap is used only if the verified roster holds it for this kid (genesis `wrap` added to lib/roster.js for the creator's own copy); the encSync codec over a v4 channel plus v4 `snap` envelopes (per-writer counter, active-editor writer); read-only members pull without writing; remove = signed remove (cutoff from this device's applied seqs) + rotate, then a fresh snapshot under the new epoch compacts the relay; link invites carry the genesis and `k_inv` in the fragment, the joiner proves it holds `K_s` and an admin's device adds it automatically only with that proof; approve shows fingerprints; commenters send signed sealed comment ops, applied by every member only to the signer's own items while the roster allows; live messages sealed with `HKDF(K_s, "trellis-live-v1")`, per-sender counter, 30 s window, op and sync signed; js/spaces/live-edit.js co-edits e2e spaces. Deviations: wrap AAD is `["trellis-space-key", spaceId, epoch, kid]` (the member id is server-assigned, so not bound); a batch past its cutoff or from a member who may no longer edit is skipped (content dropped, position taken) rather than stopping the sync; a removed writer's snapshot is not read (an admin's device re-seals); the v4 snapshot envelope lives in js/spaces/spaces-e2e.js, not js/sync/sync.js; GC: the relay is compacted by sealed snapshots (rotation included), the P5 tombstone watermark is not built (since built: see "P5 status"); large attachments stay on the uploader's own blob store as in plain spaces. Attribution among editors is advisory (docs/SECURITY-MODEL.md 5b). Tests: `app/test/spaces-e2e.test.js` E2E-01…10 (hostile server), `server/test/spaces-e2e.test.js` SE2-01…08, `app/test/spaces-e2e.smoke.js` SPE-01…03.

**S8 red team R13 (fixed).** Roster: an op must be later than its parents' HLC; removal and demotion win over the target's concurrent ops (fixpoint); rotate wraps only to members whose add it descends from (also the P2P roster). Link invites: role sealed in the wrap (`i2`), proofs `p2` bound to `[spaceId, epoch, kid, invite tag, role]`, accepted only for the current epoch and an invite the admin's device recorded, with the record's role; rotation drops and revokes pending link invites; auto-added and unconfirmed link members are shown. Members screen and actions from the verified roster. Live channel: e2e from the local record, non-sealed events dropped, nothing in clear. Snapshots: chain-point claims `{seq, iv}` bounded by the relay's `have`, never skipping; P2P SNAP only after SNAPW, claims bounded by the producer's HAVE. Batches and snapshots seal the writer's roster heads and epoch (stale-epoch warning, `minEpoch` after 48 h, writers stop sealing on a newer epoch they lack). Comment items signed and checked on every batch and snapshot. Cutoff `{seq, iv, h}` with hash-linked batches (`ph`). REST and search refused for e2e member tokens. Format: spaces made at 089888a keep working; their `i1`/`p1` link joiners wait for a person; old batches without `ph`/`rh` are read as before (no stale check without `rh`; a removed member's pre-cutoff batch without `ph` is not taken when the cutoff is a chain point). Tests: `app/test/e2e-spaces-hostile.test.js`, `app/test/roster.test.js` RO-16/17, `server/test/redteam-r13.test.js`, `app/test/e2e-spaces-hostile.smoke.js`.

**S8 red team R14 (fixed).** Roster: causal authority (a removal or role change applies only if its signer held the role in its own causal past; mutually concurrent removals, or a ring, all apply; a key let in concurrently with its adder's removal cannot remove that remover), revocations recomputed each round over a fixed order, at most 16 rounds, a roster that does not settle refused (`diverged`, server `409 roster_diverged`, `addSettled` for P2P gossip), ancestry as bit sets; an op stamped before its parent is ordered just past it (rosters from 089888a keep their members; the R13 `at` rule is gone, back-dating wins nothing under causal authority). Newer-epoch claims kept per signer and acted on only from an owner/admin or two members. Join proofs `p3` keyed on the link's `k_inv` (`p2` refused). Comment items versioned (`ver`), deletions as signed tombstones (`cmtGone`, sealed del ops), per-device high-water marks. Uncorroborated chain-point claims dropped before the withheld check. A removed member's cutoff chain walked once and across relay answers (held batches, `defer`). Live replay counters apart for signed and unsigned messages. Not done: the signed freshness beacon (docs/SECURITY-MODEL.md 5b says why). Format: roster ops unchanged (v 1); new item field `ver`, record field `cmtGone`, proof `p3`, device meta `flags.newerBy`, `cmtVer`, `liveSeenS`/`liveSeenU`, invite records with `kinv`. Tests: `app/test/r14.test.js`, `app/test/roster.test.js` RO-16/18, `server/test/redteam-r14.test.js`.

**Red team R15 (fixed: P4 and the R14 fixes).** Roster: ops verified when added, unknown signers in a bounded memory pool (never stored, gossiped or persisted; P4 devices delete junk persisted before), keys known only from the genesis, a manager's add or a checkpoint, `heads()` over applied ops (≤ 32, folded step by step); per-signer limits (64, admins 600, owner none) and server budgets a day (24, admins 200); the owner's remove, rotate and checkpoint use a reserve past 2,000 ops; owner-signed checkpoints (snapshot + owner chain of transfers) become the root, fence what came before, are verified against the history by devices holding it and by the chain otherwise, and let the server and P4 devices prune (the owner's device checkpoints at 1,000 ops, the P4 admin key after a revoke past 1,000); revoked removals and demotions stay in force in the causal past of ops that did not see what revoked them (random multi-admin histories settle); a P2P group's genesis admin key is removed by no other key. Spaces: comment versions bounded per signer (records still here kept, ≤ 100 new tombstones of a key per batch); a batch under an epoch the roster lacks holds only its node, is skipped after the grace period, and names its signer; only editors and up count for a newer-epoch claim. P4: a removed device's later batches are not counted against the forwarder, never offered, dropped on removal and compaction; remembering the admin key is a choice at creation (off by default). Format: roster op type `checkpoint` (v 1; a client from before R15 refuses that op as `bad_op` and so cannot compute the roster after a checkpoint once its history is pruned: every device of a space or group needs this version before its owner checkpoints, which the owner's device does only past 1,000 ops), roster.json `rate`, device meta `holds`. Tests: `app/test/r15.test.js`, `app/test/p2p-admin-key.smoke.js`, `server/test/redteam-r15.test.js`.

**Red team R16 (fixed: P5 and the R15 fixes).** Roster: an op a manager's op names is taken past its signer's budget, so budgets never split the stored sets; a removal is signed on heads without its target's ops (R16-02); a space checkpoint whose past is held in part is refused and `prev` is bound when held; each device keeps what it has seen of a space's roster (root, n, owner, applied ops) and refuses a served roster that leaves an op out, goes back, or swaps in a checkpoint it cannot verify unless the owner it knew signed it (R16-01). Server: the daily roster budget is checked before any verification, the stored roster is verified once per space, a member's refused roster requests are limited (R16-08); HAVEs live in `haves.json`, written only when a statement moves (R16-04); a checkpoint waits until every active member's device states the roster protocol that knows checkpoints (`rv` 2 next to its HAVE: `409 roster_old_clients`), and a device shows "update the app" on an operation type it does not know (R16-07). Spaces: a batch under an epoch the roster lacks stays held past the grace period, its position not taken (R16-10). P5: see "P5 status". Format: HAVE `ch` for P2P (signed; one of another group refused), `gc` = the highest watermark ever collected under, an unsigned `rv` next to an e2e HAVE; device meta `hlcFloor` / `ws:<id>:hlcFloor`; e2e meta `rosterSeen`, `flags.update`; `p2pSync[ch]` `join`, `seen`, `seenFloor`, `gcMax`, `gcCnt`; server `haves.json`, space.json member `rv`. Tests: `app/test/r16.test.js`, `app/test/roster-unknown-op.smoke.js`, `server/test/redteam-r16.test.js`, `app/test/p2p-gc.test.js` GC-07/08.

**Red team R17 (fixed: P6 signalling and the R16 fixes).** Shared cause: per-member epoch and protocol signals nobody authenticated gated the whole space. The server refuses a batch or snapshot sealed under an epoch its roster has not reached (`409 e2e_epoch`; space.json `keyEpoch` follows the roster); on the devices only an owner's or admin's claim of a newer epoch stops sealing, never members' claims however many, and a claim counts only within REACH = 2 epochs of the device's roster (R17-03: two editors no longer stop every device, the owner's included). A batch under an epoch past REACH is its writer's bad batch: no claim, held for the 48-h grace period, then skipped with its position taken; within REACH it stays held as R16-10 holds it (R17-02). The roster protocol `rv` is signed in the HAVE, taken by the server only from a verified statement and never lowered, and the checkpoint gate waits at most 14 days from the first checkpoint it refused (`cpAsk`, `until` in the 409), then the owner's checkpoint is taken (R17-01). Trade-offs: a device shown an old roster keeps sealing until an owner's or admin's data under the new epoch reaches it; a server hiding three or more rotations for 48 h makes those batches drop; a device left more than 14 days on a release before R16 sees a checkpointed space as its genesis alone. Format: HAVE `rv` signed (optional; a pre-R17 device's unsigned `rv` is ignored by the server and stripped by readers); space.json `cpAsk`; server `vendor/peer-proto.js`. Tests: `app/test/r17.test.js`, `server/test/redteam-r17.test.js`.

---


## 2.12 Recovery phrase as the account (wave G: first slice built)

Anytype's model is "the 12 words are the account". Built (docs/SECURITY-MODEL.md "Wave G, package collab"): the words derive
the sync key (as before, PBKDF2 with the library's salt) and, independently, a server sign-in token (HKDF, info
`trellis-recovery-signin-v1`) that the first device registers with its Trellis Sync server (`PUT /v1/recovery`, stored as a
hash, revocable); a new web or PWA device signs in with the server address (prefilled with the page's own origin when the
server serves the app) and the words. Follow-up (package i-phrase): phrase sign-in is **off by default** (only an explicit
switch or "Turn on phrase sign-in…" registers it); Settings → Sync shows the server's state (On since <date> / Off) and
turns it off after a confirmation; a revoke (or a replaced token) takes effect on the next request everywhere and also
revokes every secret created through the sign-in and closes its event streams; a request signed in with the recovery token
may revoke but never register (`403 recovery_self`); "Change recovery phrase…" rotates the sync key to new words and replaces
the sign-in token, so the old words neither open new data nor sign in (a failed replace is reported with Try again); a key
changed another way since registering is flagged in Settings. Deferred, in order:
1. **Native apps.** The desktop and mobile "selfhosted" provider keeps its token in the platform keychain
   (js/platform/platform.js secrets): add the same "Sign in with a recovery phrase" form there, writing `selfhosted-token`
   through `secrets.set` and `cfg.sync.selfhosted.url`, and the register / turn-off calls through `nativeFetch`. No server
   change.
2. **Spaces and device-only settings.** Shared-space memberships are member tokens kept in the device vault, so a restored
   device is not a member of anything. Plan: keep a sealed "account record" in the personal library (a settings key that
   syncs only while E2E sync is on, holding {spaceId, server, member token} per space, sealed like the rest of the snapshot);
   a device restored by the phrase re-adds those spaces from it. The member token then lives in two places (vault and the
   sealed library), which needs a SECURITY-MODEL entry; e2e spaces would still need the new device's key added by an admin
   (keys are per device by design), so restore would list them as "waiting for an admin".
   **Built (WS4 G10):** synced setting `spaceAccounts` (js/spaces/space-accounts.js), each token sealed under a key derived
   from the personal sync key and written only while E2E sync is on; the phrase sign-in re-joins through
   `POST /v1/spaces/:id/rejoin` (server/src/space-convert.js): a plain space continues the same member with a new token,
   an encrypted space adds the device as pending for an admin's device to let in. The new token keeps the old one's ties
   (library, device, phrase sign-in), so organisation removal, device removal and phrase-off still reach it; on the
   library's own server the device also presents its library credential. docs/SECURITY-MODEL.md 5b⁗.
3. **Finding the server from the words.** Would need a directory (words → hashed id → address) that a self-hosted setup does
   not have; out of scope. The prefilled origin and the pasted address line cover the common cases.
## 3. Security controls mapped to red-team lessons (both features)

| Lesson | Control in this plan |
|---|---|
| CRY-01, CRY-R2-01 (plaintext injection, migrate window) | P2P sessions and v4 channels have no plaintext path and no migrate state. Handshake or frame failure aborts the session. |
| CRY-R2-02, SYNC-02 (equal-counter replay, missing `seenIv`) | Per-channel `bseen`/`bseenIv` are initialised at pairing or join from signed HAVE or snapshot vectors, never empty-and-permissive. |
| CRY-R2-03 (salt adoption) | `K_g` and `K_s` are generated by the creator and arrive only wrapped to the receiver's key over an authenticated path. |
| CRY-02 (presence leak) | Live messages are sealed in E2E spaces. mDNS uses random instance names. Signalling uses HKDF-derived rendezvous ids, not device ids. |
| CRY-03, SYNC-01 (download size) | Per-frame, per-message and per-session caps. Snapshots ≤ `maxSyncBytes`. Blob caps reused. |
| R4-01 (depth) | Depth check on every P2P message, roster op, live message and space body before parsing or walking. `mergeSnapshots` per batch in try/catch. |
| R4-02 (ids in selectors) | Member- and peer-controlled ids go through `CSS.escape` in new UI (cursors, member lists). |
| R5-01, R5-03 (non-idempotent merge, resurrection) | Merge rules untouched. `_seq` follows the "describes its value" rule. GC drops are pure merge-time rules, never raw `_clk` copies. |
| R5-02 (O(n²) merge DoS) | The live text merge (Yjs behind `lib/live-text.js`) is checked and capped per op and per document. P2P per-session merge budget with yields. Server `mergeWork` counts `_seq`. |
| R6-01 (seq poisoning) | Node ↔ key binding in the roster (P2P, E2E) and in `space.json` (plain). Seq and acks come only from signed or authenticated sources. |
| R6-02 (node-table bloat by read tokens) | Viewers are never known nodes. P2P accepts only roster nodes. Batch stores and peer tables are capped. |
| R6-03 (server coverage vector) | v4 snapshots always seal their vector. Peer or server vectors are claims only. |
| SRV2-01/02 (future timestamps) | `clampFuture` unchanged on every new merge path. |
| SRV2-04 (capture replay read) | Capture is unavailable to member tokens. |
| SUP-04, NAT-01 (native HTTP SSRF) | Native P2P commands take only opaque peer handles, have no URL or host parameters and no HTTP, and the listener runs only while enabled. |
| WEB-01, SUP-01 (plug-in hash) | `syncedPlugins` is never accepted from spaces. P2P keeps the per-device SHA-256 approval. |
| WEB-03, SUP-05 (secrets in localStorage) | Identity keys are non-extractable in IndexedDB. Member tokens and the remembered admin key go in TrellisVault or native secure storage. |
| SUP-R2-02, WEB-R2-01, WEB-R3-01/02 (render exfiltration and DoS) | Space content is treated as hostile: remote loads blocked by default, render budgets. |

## 4. Test strategy summary
- **Property and convergence** (seeded, run in CI with small seeds and nightly with large ones): `roster.test.js` (linearisation is identical under permutation and partition), `p2p-converge.test.js` (N peers, topologies, loss, duplication, reorder, partitions, revocation mid-run, mixed with server and file devices), `p2p-gc.test.js`, crdt-converge CC-16/17, `seq-text.test.js`. Large-run target like the delta step: 200 seeds with no digest mismatch.
- **Adversarial:**
- malicious-peer harness: forge, replay, fork, withhold, flood, deep nesting, oversize, roster spam, inflated `HAVE` and `low`, plaintext frames, handshake MITM, SAS grinding;
- hostile-server harness for E2E spaces (DE-style answer rewriting);
- route-coverage authz for every role;
- fuzzed decoders: peer frames, roster ops, live messages, invite fragments.
- **Smoke (Playwright, 127.0.0.1 only):**
- P2P: two-context pairing and sync with no server, three-context relay and withholding, revoke.
- Spaces: two contexts (owner and editor); three contexts (owner, editor, viewer) for enforcement and cursors; three contexts typing in one block.
- **Native:** Rust unit tests for the handle-only connect and listener lifecycle; emulator instrumentation for the Capacitor plugin; a manual LAN checklist in docs/native.md.
- **Gates after each step:** `npm test` (unit plus smoke shards), `npm run typecheck`, the `arch` ratchet unchanged or improved, and `perf:quick` within budgets with the flags off.

## 5. Risks
- WebRTC in WebKitGTK (Linux desktop) is often unavailable, so the native TCP path is required there. Browsers obfuscate host candidates through mDNS `.local` names, which some LANs and iOS do not resolve. Manual signalling needs two transfers for every session. Expectations need managing ("sync with this device now").
- Losing the recovery code with no remembered admin device freezes the P2P roster. The only way out is a new group, which is safe but inconvenient.
- Per-workspace delta (S3) touches the stamper, the op log and the engine. It is the riskiest client refactor, and the convergence harness must cover isolated workspaces before S3 merges.
- E2E attribution among editors is not verifiable (whole-record relay), and that must be documented clearly.
- Live channel state is in memory per process. Multiple server processes would need a shared bus (out of scope, documented as for rate limits).
- Live character sessions on Markdown source can produce odd inline markup under concurrent formatting.
- Cost of signature verification: about 0.2–1 ms per batch with WebCrypto ECDSA. That is fine for batches; ephemeral cursors are deliberately left unsigned.
- Builder churn: the comment model, the edgeless element model and the object model may change record shapes. S4, S5 and S9 must follow them.

## 6. Explicitly out of scope
- TURN hosting or NAT-traversal guarantees; a DHT or internet discovery; background P2P on mobile.
- P2P between different users, including P2P inside shared spaces (spaces are server-mediated in v1).
- Real-time cursors over P2P.
- User accounts with passwords, email invites, SSO/LDAP; per-project permissions inside a space (Plane-style project members); guests with per-record ACLs.
- Public web publishing, which belongs to the docs/sharing builder; it should reuse `authorizeMember`'s read path rather than add a second permission system.
- In-space chat (since built in round "collab", with sealed attachments in e2e spaces since wave G).
- Per-field signatures and verifiable attribution in E2E spaces.
- CalDAV, MCP, capture, e-mail-in, webhooks and integrations for spaces.
- A WebSocket transport (SSE first). Multi-process live fan-out.
- Converting an existing workspace in place (copy only).

## 7. Dependencies on in-flight builders
- **Whiteboard (`js/whiteboard/edgeless.js`):** S9 needs canvas elements as an id-array field of the page record or as records, so `CF` per-item merge and per-element clocks apply, plus a coordinate system for canvas cursors.
- **Docs, sharing, comments and publishing:** S4 (commenter role, `/comments`, comment anchors to blocks) and E2E comment ops in S8. Publishing should call the space authorization module.
- **Plane gaps (members, notifications):** S5 and S3. Assignees and mentions should reference `memberId` from the space roster instead of free-text names, and notifications need member ids and live `member` events.
- **Object model:** S3 and S5. `createdBy`, attribution and workspace or space partitioning should be defined at the object layer if records are generalised. The per-space HLC node and `ws`-tagged op log must follow any new collection.

## 8. Suggested order
P1 (shared foundation) → S1, S2 (server spaces, independent of P1) → S3, S4, S6 (usable plain shared spaces with presence) → P2–P4 (browser P2P) → S7 (live character editing) → P5, P6 → S8 (E2E spaces, reusing P1 and P5) → P7a, P7b (native LAN) → S9 once the whiteboard lands → S10 if offline character merge proves necessary.

### Critical files for implementation
- /home/user/trellis/app/js/sync.js (Keyring: `channel()`, envelope v4 `sealBatch4`/`openBatch4`, per-channel replay state)
- /home/user/trellis/app/js/sync-delta.js (`encSync`/`applyBatch`, reused by the P2P anti-entropy; per-workspace delta for spaces)
- /home/user/trellis/app/js/crdt.js (per-space HLC node, `ws`-tagged op log, per-channel compaction cursors)
- /home/user/trellis/app/lib/crdt-fields.js and /home/user/trellis/app/lib/sync-merge.js (`cleanClk {gcBelow}` watermark GC; optional `_seq` hook)
- /home/user/trellis/server/src/app.js (`authorizeMember` default-deny gate, space, invite, join and live routes), with /home/user/trellis/server/src/delta.js and /home/user/trellis/server/src/service.js (role-checked pushes, clock ownership, space namespaces)
- New: /home/user/trellis/app/lib/roster.js, /home/user/trellis/app/lib/peer-proto.js, /home/user/trellis/app/lib/seq-text.js, /home/user/trellis/app/js/identity.js, /home/user/trellis/app/js/peer-sync.js, /home/user/trellis/app/js/live.js
