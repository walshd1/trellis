"use strict";
/**
 * Warm standby, part 4 (package n-ha): an exhaustive model check of the failover rules (src/ha.js, src/witness.js).
 * Run: `cd server && node --test test/n-ha-model.test.js` (Node built-ins only; about 10 s, 1.4 million states).
 *
 * An explicit-state, breadth-first model checker with a visited-state set explores every interleaving of two servers (A,
 * configured primary; B, configured standby), one witness and the environment within small bounds, and checks safety
 * invariants in every reachable state and on every step. Breadth-first order makes the first counterexample of each
 * invariant a shortest one; it is printed as a numbered trace.
 *
 * What is modelled (the source line each rule mirrors is cited where it is coded):
 * - the witness's lease rules (decide: acquire, takeover, renew, release; held / superseded / not_holder; the epoch only
 *   rises; a restart keeps the last unreleased lease live for one more ttl);
 * - the holder's lease client: the lease counts from the moment the request was SENT, for HOLDER_FRACTION of the ttl, on
 *   the holder's own monotonic clock; a denial ends it, a failure leaves it to lapse;
 * - leaseTick (renew at the lease's epoch, else acquire; not_holder → acquire; superseded → fence), the write gate, the
 *   commit (a write passes the gate, may wait (a slow request body), then commits and is acknowledged), the epoch file,
 *   promotion (takeover → promoteDir → the app restarted in place by server.js), the offline `promote` command, the peer
 *   check (fence on a primary peer with a higher epoch), the standby's pull (whole copy; a lower-epoch primary is not
 *   followed; a higher epoch is learnt), an operator re-seeding a fenced node with `standby`;
 * - the environment: lease requests and answers delayed, lost or timed out (a timed-out takeover may still reach the
 *   witness later), partitions of any of the three links and healing, a crash or a graceful stop (releasing the lease) of
 *   either server and its restart (a new lease holder id per process), witness restarts, clients writing to either server
 *   (a write passes the gate and commits later), time steps in which each server's clock advances at its own rate (one of
 *   `serverRates` per step against the witness's `witnessRate`: bounded rate drift; clock offsets do not matter because
 *   every comparison is a duration on one clock, witness.js:94 and :165).
 *
 * Bounds and abstractions. ttl = 10 witness units = 2 time steps (renewals may be sent at any moment, not only every
 * ttl/3); at most one lease request per process in flight, plus one timed-out takeover still travelling and one release;
 * steps that would raise an epoch above maxEpoch are cut. Four scenarios (SCENARIOS below), each explored completely:
 * "promotions" (epochs ≤ 2: B takes over, then A back; no restarts), "restarts" (one crash or graceful stop of either
 * server and its restart, one offline `promote`, epochs ≤ 1), "drift" (holder clocks 20 % slow or 20 % fast, chosen anew
 * every step, epochs ≤ 1) and "noWitness". Sound reductions: (a) no link state: nothing is ever forced to arrive (a
 * message may wait, be lost or time out; pulls and peer checks may not happen), so every partition of any pair, for any
 * time, and its healing are already among the interleavings; (b) a holder clock only times its own lease, so the slowest
 * allowed clock (80 % of the witness's rate) dominates for safety: a faster one only ends the lease sooner, which is the
 * same as clients not writing; "drift" checks both directions anyway; (c) one tracked write: commits are unbounded (each
 * server's set of epochs it acknowledged writes under is kept for one-server-per-epoch) and one write, picked at any
 * commit, is followed for acked-writes-survive, a property of each write on its own; (d) a late (timed-out) renew or
 * acquire is not kept: it can only extend or re-grant its own holder's lease at the witness, which only makes the
 * witness refuse others longer. Lease traffic, pulls, peer checks, writes and time are unbounded (the state stays
 * finite: times are kept as remaining durations, 4 bits per field).
 *
 * Invariants (all checked with a witness; without one, `one-writer` is known not to hold, see SECURITY-MODEL.md §7):
 * - one-writer: no state in which both servers would accept a write (primary, and with a witness a valid lease);
 * - commit-under-lease: every write commits while the witness counts the committing process's lease as live, so two
 *   servers' commits can never overlap in real time (with a witness);
 * - epochs-only-rise: no server's epoch file and no witness epoch ever goes down;
 * - one-server-per-epoch: two servers never acknowledge writes under the same epoch;
 * - acked-writes-survive: every acknowledged write is on the current primary (a writable server at the highest epoch)
 *   or was acknowledged under a lower epoch than it, so its device re-pushes it (the promotion starts a new epoch in every
 *   delta log, ha.js:115-129, and devices then take the snapshot exchange). Replication is asynchronous: the promoted
 *   standby's disk can lack the last acknowledged writes (asserted reachable below: the documented recovery-point window).
 *
 * Not modelled: X-Trellis-Min-Epoch (it only narrows what a device accepts), more than one lease request of one process
 * in flight, the time between the commit-time lease check and the rename (two fsyncs; the model makes them one step, so
 * a disk slower than the 20 % margin, 2 s by default, could still commit late), writes outside Store.update and the
 * attachment upload (_secrets.json, the admin page's own settings), file-level replication order, the devices' merge.
 *
 * The rules the model found broken and that were fixed in src/ (each has a broken variant below and a regression test
 * against the real code in test/n-ha-witness.test.js or test/n-ha-fence.test.js):
 * 1. a write checked the lease only at the gate, before its body was read: a slow upload committed after the lease had
 *    lapsed and the standby had been promoted (fix: Store.update and the attachment upload re-check, store.writeGuard);
 * 2. the app restarted in place after a promotion released the lease it had just taken; that release could reach the
 *    witness after the fresh app's acquire, leaving a writer whose lease the witness no longer counted (fix: no release
 *    while a promotion restarts the app);
 * 3. a fenced node promoted again (or re-seeded, then promoted) started from its own epoch, not from the higher one it was
 *    fenced by, and could reuse the other server's epoch (fix: promoteFrom and markStandby keep the fence's peerEpoch).
 * And one rule the model shows is not needed for safety: a promotion that went ahead without the witness's grant would
 * still not let two servers write, because the promoted server needs the lease for every write as well.
 */
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");
const { HOLDER_FRACTION } = require("../src/witness");

/* The rules as implemented, with the model's bounds. A variant overrides some of them. */
const RULES = {
  witness: true,
  ttl: 10, // witness clock units: 2 time steps at witnessRate
  witnessRate: 5,
  serverRates: [4, 6], // per time step: a holder clock 20 % slow or 20 % fast relative to the witness's (see SCENARIOS)
  holderFraction: HOLDER_FRACTION, // witness.js:49 (0.8)
  countFromSend: true, // witness.js:158 sent = now() before the request, :165 validUntil = sent + …
  takeoverWaits: true, // witness.js:111 a takeover is refused while another holder's lease is live
  raiseEpoch: true, // witness.js:112 takeover → max(W.epoch + 1, …); ha.js:156 promoteDir → from + 1
  needGrant: true, // ha.js:419 + :432-443 a refused or failed takeover throws: nothing is promoted (not needed for safety)
  commitGuard: true, // fix 1: store.writeGuard (ha.js:200-202) re-checks the lease when a write commits (store.js:118)
  releaseOnPromotionRestart: false, // fix 2: stop() does not release while a promotion restarts the app (ha.js:471)
  fencedEpochKept: true, // fix 3: promoteFrom / markStandby count the fence's peerEpoch (ha.js:148, :166)
  reseedAny: true, // the operator may re-seed any stopped node (false: only a fenced one, the documented flow)
  maxEpoch: 3, maxCrashes: 1, maxCli: 1,
};

// state layout: a flat array of small integers, per server NS fields, then the witness and the tracked write
const F = { UP: 0, INC: 1, ROLE: 2, FEP: 3, FROLE: 4, FFEN: 5, REP: 6, LEP: 7, LVAL: 8, RQ: 9, RQOP: 10, RQEP: 11, RQAGE: 12, RSG: 13, RSEP: 14, RSC: 15, RLM: 16, RLH: 17, ORPH: 18, ORPHEP: 19, ORPHH: 20, PROM: 21, PROMG: 22, PEND: 23, HAS: 24, CEP: 25 };
const NS = 26, G = 2 * NS;
const W = { EP: G, HS: G + 1, EXP: G + 2, REL: G + 3, TW: G + 4, NCLI: G + 5 };
const LEN = G + 6, KEYLEN = Math.ceil(LEN / 4);
const S_ = 0, P_ = 1, F_ = 2; // roles: standby, primary, fenced
const ROLE_NAME = ["standby", "primary", "fenced"];
const ACQ = 0, RENEW = 1, TAKEOVER = 2; // lease operations (a takeover is acquire with takeover: true)
const OP_NAME = ["acquire", "renew", "acquire+takeover"];
const GRANTED = 0, HELD = 1, SUPERSEDED = 2, NOT_HOLDER = 3;
const CODE_NAME = ["granted", "held", "superseded", "not_holder"];
const SRV = ["A", "B"];
const NONE = [];
const SLOT = [F.RQ, F.RQOP, F.RQEP, F.RQAGE, F.RSG, F.RSEP, F.RSC]; // a lease request and its answer
const MEMORY = [F.UP, F.ROLE, F.LEP, F.LVAL, F.PROM, F.PROMG, F.PEND]; // what a process loses when it stops
const BOTH = [0, 1];

/**
 * The model of the protocol under `rules` (RULES overridden): {initial(), successors(st, emit), key(st), unkey(k),
 * invariants(st) → names violated, goals(st) → reachability goals met, describe(st)}. emit(label, next, stepViolations).
 */
function createModel(rules = {}) {
  const R = Object.assign({}, RULES, rules);
  if (R.maxEpoch > 3 || R.ttl > 15) throw new Error("the state packs every field into 4 bits: maxEpoch ≤ 3, ttl ≤ 15");
  const FT = Math.floor(R.ttl * R.holderFraction); // witness.js:165 Math.floor(granted * HOLDER_FRACTION)
  const o = s => s * NS;
  // the lease holder id: one per process (ha.js:82 PROCESS_HOLDER), so a restart is a new holder; the CLI's are 5, 6, …
  const holderOf = (st, s) => 1 + s * 2 + st[o(s) + F.INC];
  const holderName = h => (h === 0 ? "nobody" : h >= 5 ? "promote-cli#" + (h - 5) : SRV[(h - 1) >> 1] + "#" + ((h - 1) & 1));
  /** ha.js:197 writable(): the primary, and with a witness a valid lease (witness.js:175 now() < validUntil). */
  const writable = (st, s) => st[o(s) + F.UP] === 1 && st[o(s) + F.ROLE] === P_ && (!R.witness || st[o(s) + F.LVAL] > 0);
  /** ha.js:146-151 promoteFrom: max(own epoch, the followed primary's); with fix 3 also the epoch it was fenced by. */
  const promoteFrom = (st, s) => { const b = o(s); return Math.max(st[b + F.FEP], st[b + F.REP], R.fencedEpochKept && st[b + F.FFEN] ? st[b + F.FFEN] - 1 : 0); };
  /** ha.js:109-113 effectiveRole: fenced, else the epoch file's role, else the configured one (A primary, B standby). */
  const effectiveRole = (st, s) => { const b = o(s); return st[b + F.FFEN] ? F_ : st[b + F.FROLE] === 1 ? P_ : st[b + F.FROLE] === 2 ? S_ : s === 0 ? P_ : S_; };

  /** The start: A primary and B standby at epoch 0, every link up, the witness empty (witness.js:77, expiresAt 0). */
  function initial() {
    const st = new Array(LEN).fill(0);
    st[F.UP] = 1; st[F.ROLE] = P_; st[NS + F.UP] = 1; st[NS + F.ROLE] = S_;
    st[W.REL] = 1;
    return st;
  }
  /** witness.js:90-115 decide(): one lease operation on the witness's state in st → {g, ep, code} (null for release). */
  function decide(st, op, holder, epoch, isRelease = false) {
    const live = st[W.HS] !== 0 && st[W.EXP] > 0, mine = st[W.HS] === holder; // :94
    const deny = code => ({ g: 0, ep: st[W.EP], code }); // :95
    const grant = e => { st[W.EP] = e; st[W.HS] = holder; st[W.EXP] = R.ttl; st[W.REL] = 0; return { g: 1, ep: e, code: GRANTED }; }; // :96-101
    if (isRelease) { if (mine && st[W.EP] === epoch && !st[W.REL]) { st[W.EXP] = 0; st[W.REL] = 1; } return null; } // :102-105
    if (op === RENEW) return mine && st[W.EP] === epoch ? grant(epoch) : deny(st[W.EP] > epoch ? SUPERSEDED : live ? HELD : NOT_HOLDER); // :106-109
    if (live && !mine && (op !== TAKEOVER || R.takeoverWaits)) return deny(HELD); // :111
    if (op === TAKEOVER) return grant(mine && live ? Math.max(st[W.EP], epoch) : Math.max(st[W.EP] + (R.raiseEpoch ? 1 : 0), epoch)); // :112
    if (st[W.EP] > epoch) return deny(SUPERSEDED); // :113
    return grant(epoch); // :114
  }
  /** ha.js:355-364 fence(): role fenced, kept in the epoch file with the peer's epoch. */
  function fence(st, s, peerEpoch) { const b = o(s); if (st[b + F.ROLE] === F_) return; st[b + F.ROLE] = F_; st[b + F.FFEN] = peerEpoch + 1; }
  /** Put a lease request in s's slot (witness.js:157-158: the send time is the age's zero). */
  function send(st, s, op, epoch) { const b = o(s); st[b + F.RQ] = 1; st[b + F.RQOP] = op; st[b + F.RQEP] = epoch; st[b + F.RQAGE] = 0; }
  /** Clear s's request slot. */
  function clearSlot(st, s) { const b = o(s); for (const f of SLOT) st[b + f] = 0; }
  /**
   * The lease client's answer handling (witness.js:157-167) and its caller's: leaseTick (ha.js:382-396) or a promotion's
   * takeLease (ha.js:432-443). r null: the request failed (timed out, lost).
   */
  function onAnswer(st, s, op, age, r) {
    const b = o(s);
    clearSlot(st, s);
    if (r) {
      if (r.g) { st[b + F.LEP] = r.ep + 1; st[b + F.LVAL] = Math.max(0, FT - (R.countFromSend ? age : 0)); } // :163-165
      else st[b + F.LVAL] = 0; // :166 a denial ends the lease at once
    }
    if (op === TAKEOVER) { // takeLease: granted → promoteDir with the witness's epoch; else refused (409 / 503)
      if (r && r.g) { st[b + F.PROM] = 2; st[b + F.PROMG] = r.ep; } else if (R.needGrant) { st[b + F.PROM] = 0; st[b + F.PROMG] = 0; } else { st[b + F.PROM] = 2; st[b + F.PROMG] = 0; }
      return;
    }
    if (!r) return; // ha.js:388-389 the witness did not answer: the lease lapses on its own
    if (op === RENEW && !r.g && r.code === NOT_HOLDER) { send(st, s, ACQ, st[b + F.FEP]); return; } // ha.js:386
    if (!r.g && st[b + F.ROLE] === P_ && r.code === SUPERSEDED) fence(st, s, r.ep); // ha.js:391-392
  }
  /** A process stops (crash, or graceful = ha.js:466-472 stop() releasing a valid lease first): its memory is gone. */
  function stopProcess(st, s, graceful) {
    const b = o(s);
    if (graceful && R.witness && st[b + F.LVAL] > 0 && st[b + F.RLM] === 0) { st[b + F.RLM] = st[b + F.FEP] + 1; st[b + F.RLH] = holderOf(st, s); }
    if (st[b + F.RQ] === 1 && st[b + F.RQOP] === TAKEOVER && st[b + F.ORPH] === 0) { st[b + F.ORPH] = st[b + F.RQOP] + 1; st[b + F.ORPHEP] = st[b + F.RQEP]; st[b + F.ORPHH] = holderOf(st, s); } // already sent: may still arrive
    clearSlot(st, s);
    for (const f of MEMORY) st[b + f] = 0;
    st[b + F.INC]++;
  }
  /** promoteDir (ha.js:154-161): the epoch file {epoch: max(from + 1, the witness's grant), role primary} replaces the old. */
  function promoteDir(st, s, granted) {
    const b = o(s); const from = promoteFrom(st, s);
    st[b + F.FEP] = Math.max(from + (R.raiseEpoch ? 1 : 0), granted); st[b + F.FROLE] = 1; st[b + F.FFEN] = 0;
  }
  /**
   * One write commits on s (store.js update → atomicWrite), acknowledged under s's epoch → step violations. track: this
   * write becomes the tracked one (its acknowledged epoch in W.TW, which disks hold it in HAS).
   */
  function commit(st, s, track) {
    const b = o(s); const viol = [];
    if (R.witness && !(st[W.HS] === holderOf(st, s) && st[W.EXP] > 0)) viol.push("commit-under-lease");
    st[b + F.CEP] |= 1 << st[b + F.FEP]; st[b + F.PEND] = 0;
    if (track) { st[W.TW] = st[b + F.FEP] + 1; st[b + F.HAS] = 1; st[o(1 - s) + F.HAS] = 0; }
    return viol;
  }

  /** Every successor of st within the epoch bound: emit(label thunk, next, stepViolations?). */
  function successors(st, emitAll) {
    const next = () => st.slice();
    const over = n => n[W.EP] > R.maxEpoch || n[F.FEP] > R.maxEpoch || n[NS + F.FEP] > R.maxEpoch || n[F.PROMG] > R.maxEpoch || n[NS + F.PROMG] > R.maxEpoch;
    const emit = (label, n, viol) => { if (!over(n)) emitAll(label, n, viol); };
    for (const s of BOTH) {
      const b = o(s), N = SRV[s], ob = o(1 - s), M = SRV[1 - s];
      if (st[b + F.UP]) {
        if (R.witness && st[b + F.ROLE] === P_ && st[b + F.RQ] === 0) { // leaseTick (ha.js:382-387; at start ha.js:455, then every ttl/3 :447)
          const n = next(); const renew = n[b + F.LEP] - 1 === n[b + F.FEP];
          send(n, s, renew ? RENEW : ACQ, n[b + F.FEP]);
          emit(() => `${N} asks the witness: ${renew ? "renew" : "acquire"} at epoch ${n[b + F.FEP]}`, n);
        }
        if (st[b + F.ROLE] !== P_ && st[b + F.PROM] === 0 && st[b + F.RQ] === 0 && promoteFrom(st, s) + 1 <= R.maxEpoch && (!R.witness || st[W.EP] + 1 <= R.maxEpoch)) { // promote (ha.js:414-422)
          const n = next(); const minEpoch = promoteFrom(n, s) + 1;
          if (R.witness) { send(n, s, TAKEOVER, minEpoch); n[b + F.PROM] = 1; } else { n[b + F.PROM] = 2; n[b + F.PROMG] = 0; } // ha.js:103-107
          emit(() => `operator promotes ${N} (${ROLE_NAME[st[b + F.ROLE]]})` + (R.witness ? `: takeover request, minEpoch ${minEpoch}` : ""), n);
        }
        if (st[b + F.PROM] === 2) { // promoteDir: the epoch file write (the puller stopped first, ha.js:420)
          const n = next(); promoteDir(n, s, n[b + F.PROMG]); n[b + F.PROM] = 3; n[b + F.PROMG] = 0;
          emit(() => `${N} writes its epoch file: epoch ${n[b + F.FEP]}, role primary (still answering as ${ROLE_NAME[st[b + F.ROLE]]})`, n);
        }
        if (st[b + F.PROM] === 3) { // server.js:126-134 restart(): old ha.stop() (ha.js:471), then a fresh app (same process holder)
          const n = next();
          let lab = `${N}'s app restarts in place as primary`;
          if (R.witness && R.releaseOnPromotionRestart && n[b + F.LVAL] > 0 && n[b + F.RLM] === 0) { n[b + F.RLM] = n[b + F.FEP] + 1; n[b + F.RLH] = holderOf(n, s); lab += ` (the old app sends release at epoch ${n[b + F.FEP]})`; }
          clearSlot(n, s); n[b + F.ROLE] = effectiveRole(n, s); n[b + F.LEP] = 0; n[b + F.LVAL] = 0; n[b + F.PROM] = 0; n[b + F.PEND] = 0;
          emit(() => lab, n);
        }
        if (st[b + F.ROLE] === S_ && st[b + F.PROM] <= 1 && st[ob + F.UP] && st[ob + F.ROLE] === P_ && st[ob + F.FEP] >= st[b + F.FEP]) { // pull (replica-pull.js:123-128; ha.js:300 only from a primary)
          const n = next(); n[b + F.HAS] = n[ob + F.HAS]; n[b + F.REP] = n[ob + F.FEP]; n[b + F.FEP] = Math.max(n[b + F.FEP], n[ob + F.FEP]); // ha.js:461 setEpoch
          if (n.some((v, i) => v !== st[i])) emit(() => `${N} pulls from ${M} (epoch ${n[ob + F.FEP]})`, n);
        }
        if (st[b + F.ROLE] === P_ && st[ob + F.UP] && st[ob + F.ROLE] === P_ && st[ob + F.FEP] > st[b + F.FEP]) { // checkPeer (ha.js:366-376)
          const n = next(); fence(n, s, n[ob + F.FEP]);
          emit(() => `${N}'s peer check sees ${M} primary at epoch ${n[ob + F.FEP]}: ${N} fences itself`, n);
        }
        if (writable(st, s) && st[b + F.PEND] === 0) { // the gate passes (ha.js:249)
          const n = next(); n[b + F.PEND] = 1;
          emit(() => `a client's write to ${N} passes the gate (epoch ${n[b + F.FEP]}); its body is still arriving`, n);
        }
        if (st[b + F.PEND] === 1) { // the write commits (store.js update); with fix 1 writeGuard re-checks first
          const n = next();
          if (R.witness && R.commitGuard && n[b + F.ROLE] !== S_ && !writable(n, s)) { n[b + F.PEND] = 0; emit(() => `${N} refuses the write at commit: no valid lease (503 no_lease)`, n); }
          else {
            const viol = commit(n, s, false); emit(() => `${N} commits and acknowledges a write at epoch ${n[b + F.FEP]}`, n, viol);
            if (!st[W.TW]) { const m = next(); commit(m, s, true); emit(() => `${N} commits and acknowledges write W (followed from here on) at epoch ${m[b + F.FEP]}`, m, viol); }
          }
        }
        if (st[F.INC] + st[NS + F.INC] < R.maxCrashes) { // the crash budget is shared by both servers
          for (const graceful of [false, true]) { const n = next(); stopProcess(n, s, graceful); emit(() => `${N} ${graceful ? "stops gracefully" : "crashes"}`, n); }
        }
        if (st[b + F.RQ] === 1) { // a request travelling to the witness
          const op = st[b + F.RQOP];
          {
            const n = next(); const r = decide(n, op, holderOf(n, s), n[b + F.RQEP]);
            n[b + F.RQ] = 2; n[b + F.RSG] = r.g; n[b + F.RSEP] = r.g || r.code === SUPERSEDED ? r.ep : 0; n[b + F.RSC] = r.code; // a held / not_holder epoch is unused
            emit(() => `the witness handles ${N}'s ${OP_NAME[op]} (epoch ${st[b + F.RQEP]}) → ${CODE_NAME[r.code]}, epoch ${r.ep}`, n);
          }
          const n = next(); // timed out (witness.js:149, 161): it may still reach the witness, its answer is lost
          if (op === TAKEOVER && n[b + F.ORPH] === 0) { n[b + F.ORPH] = op + 1; n[b + F.ORPHEP] = n[b + F.RQEP]; n[b + F.ORPHH] = holderOf(n, s); }
          onAnswer(n, s, op, 0, null);
          emit(() => `${N}'s ${OP_NAME[op]} times out (the request is still on its way)`, n);
        }
        if (st[b + F.RQ] === 2) { // an answer travelling back
          const op = st[b + F.RQOP], r = { g: st[b + F.RSG], ep: st[b + F.RSEP], code: st[b + F.RSC] }, age = st[b + F.RQAGE];
          { const n = next(); onAnswer(n, s, op, age, r); emit(() => `${N} receives ${CODE_NAME[r.code]} (epoch ${r.ep}) for its ${OP_NAME[op]}, sent ${age} units ago on its clock`, n); }
          const n = next(); onAnswer(n, s, op, age, null); emit(() => `${N}'s ${OP_NAME[op]} answer is lost (time-out)`, n);
        }
      } else {
        { // the process starts again: a new holder id, the role from the epoch file
          const n = next(); n[b + F.UP] = 1; n[b + F.ROLE] = effectiveRole(n, s);
          emit(() => `${N} starts again as ${ROLE_NAME[n[b + F.ROLE]]} (holder ${holderName(holderOf(n, s))})`, n);
        }
        if ((R.reseedAny || st[b + F.FFEN]) && st[b + F.FROLE] !== 2) { // `standby` command (ha.js:164-167 markStandby)
          const n = next(); if (R.fencedEpochKept && n[b + F.FFEN]) n[b + F.FEP] = Math.max(n[b + F.FEP], n[b + F.FFEN] - 1);
          n[b + F.FROLE] = 2; n[b + F.FFEN] = 0;
          emit(() => `operator re-seeds ${N} as a standby (epoch ${n[b + F.FEP]})`, n);
        }
        if (!(st[b + F.FROLE] === 1 && !st[b + F.FFEN]) && st[W.NCLI] < R.maxCli && promoteFrom(st, s) + 1 <= R.maxEpoch && (!R.witness || st[W.EP] + 1 <= R.maxEpoch)) { // `promote` offline (ha.js:493-524)
          const n = next(); const h = 5 + n[W.NCLI]; n[W.NCLI]++;
          if (!R.witness) { promoteDir(n, s, 0); emit(() => `operator runs promote on stopped ${N}: epoch ${n[b + F.FEP]}`, n); }
          else {
            const r = decide(n, TAKEOVER, h, promoteFrom(n, s) + 1);
            if (r.g || !R.needGrant) {
              promoteDir(n, s, r.g ? r.ep : 0);
              emit(() => `operator runs promote on stopped ${N}: granted, epoch ${n[b + F.FEP]}; its release is lost`, n);
              const m = n.slice(); decide(m, 0, h, n[b + F.FEP], true);
              emit(() => `operator runs promote on stopped ${N}: granted, epoch ${n[b + F.FEP]}, released`, m);
            }
          }
        }
      }
      if (st[b + F.ORPH]) { // a timed-out request or one sent before a crash: reaches the witness (answer lost) or not
        const op = st[b + F.ORPH] - 1;
        { const n = next(); const r = decide(n, op, n[b + F.ORPHH], n[b + F.ORPHEP]); n[b + F.ORPH] = 0; n[b + F.ORPHEP] = 0; n[b + F.ORPHH] = 0; emit(() => `the witness handles a late ${OP_NAME[op]} of ${holderName(st[b + F.ORPHH])} → ${CODE_NAME[r.code]}, epoch ${r.ep}`, n); }
        const n = next(); n[b + F.ORPH] = 0; n[b + F.ORPHEP] = 0; n[b + F.ORPHH] = 0; emit(() => `a late ${OP_NAME[op]} of ${holderName(st[b + F.ORPHH])} is lost`, n);
      }
      if (st[b + F.RLM]) { // a release on its way (best effort, witness.js:174)
        { const n = next(); decide(n, 0, n[b + F.RLH], n[b + F.RLM] - 1, true); n[b + F.RLM] = 0; n[b + F.RLH] = 0; emit(() => `the witness handles ${holderName(st[b + F.RLH])}'s release at epoch ${st[b + F.RLM] - 1}`, n); }
        const n = next(); n[b + F.RLM] = 0; n[b + F.RLH] = 0; emit(() => `${holderName(st[b + F.RLH])}'s release is lost`, n);
      }
    }
    if (R.witness && st[W.HS] && !st[W.REL] && st[W.EXP] < R.ttl) { // witness restart (witness.js:78-85): unreleased → live one more ttl
      const n = next(); n[W.EXP] = R.ttl; emit(() => "the witness restarts (the last lease counts as live for one more ttl)", n);
    }
    // network partitions: no link state is needed, because nothing is ever forced to arrive. A message may wait any number
    // of steps, be lost or time out, and pulls and peer checks may not happen, so every partition of any link, for any
    // time, and its healing are already among the interleavings explored
    // a time step: the witness's clock advances witnessRate, each running server's by one of serverRates
    const ra = st[F.UP] ? R.serverRates : [0], rb = st[NS + F.UP] ? R.serverRates : [0];
    for (const da of ra) for (const db of rb) {
      const n = next();
      n[W.EXP] = Math.max(0, n[W.EXP] - R.witnessRate);
      for (let s = 0; s < 2; s++) {
        const b = o(s), d = s ? db : da; if (!n[b + F.UP]) continue;
        n[b + F.LVAL] = Math.max(0, n[b + F.LVAL] - d);
        if (n[b + F.RQ] && R.countFromSend) n[b + F.RQAGE] = Math.min(FT, n[b + F.RQAGE] + d);
      }
      emit(() => `time passes (clocks: A +${da}, B +${db}, witness +${R.witnessRate})`, n);
    }
  }

  /** The state invariants st breaks → names. */
  function invariants(st) {
    const out = [];
    if (writable(st, 0) && writable(st, 1)) out.push("one-writer");
    if (st[F.CEP] & st[NS + F.CEP]) out.push("one-server-per-epoch");
    // the current primary: a writable server whose epoch is the highest any epoch file holds (a writable server below it
    // is the other side of a split brain, which devices that saw the higher epoch refuse: X-Trellis-Min-Epoch)
    const top = Math.max(st[F.FEP], st[NS + F.FEP]);
    const cur = [0, 1].find(s => writable(st, s) && st[o(s) + F.FEP] === top);
    if (cur !== undefined && st[W.TW] && !st[o(cur) + F.HAS] && st[W.TW] - 1 >= st[o(cur) + F.FEP]) out.push("acked-writes-survive");
    return out;
  }
  /** Step invariants of prev → next (besides those the step itself reports). */
  function stepInvariants(prev, next) {
    return next[F.FEP] < prev[F.FEP] || next[NS + F.FEP] < prev[NS + F.FEP] || next[W.EP] < prev[W.EP] ? ["epochs-only-rise"] : NONE;
  }
  /** Reachability goals met in st (windows the real code has, asserted to exist). */
  function goals(st) {
    const out = [];
    for (const s of [0, 1]) if (writable(st, s) && st[W.TW] && !st[o(s) + F.HAS]) out.push("acked-write-missing-on-writer");
    if (writable(st, 1) && st[NS + F.FEP] > 0) out.push("standby-promoted-and-writing");
    return out;
  }
  /** The visited-set key of st: every field fits 4 bits (epochs ≤ 3, times ≤ 15), four fields per UTF-16 code unit. */
  function key(st) {
    const u = new Array(KEYLEN);
    for (let i = 0, j = 0; j < KEYLEN; i += 4, j++) u[j] = st[i] | (st[i + 1] << 4) | ((st[i + 2] | 0) << 8) | ((st[i + 3] | 0) << 12);
    return String.fromCharCode.apply(null, u);
  }
  /** A state key back to its array. */
  function unkey(k) {
    const st = new Array(LEN);
    for (let i = 0; i < LEN; i++) st[i] = (k.charCodeAt(i >> 2) >> ((i & 3) * 4)) & 15;
    return st;
  }
  /** A one-line summary of st for a trace's end. */
  function describe(st) {
    const srv = s => { const b = o(s); return st[b + F.UP] ? `${SRV[s]}: ${ROLE_NAME[st[b + F.ROLE]]} epoch ${st[b + F.FEP]}${R.witness ? ` lease ${st[b + F.LVAL] > 0 ? "valid " + st[b + F.LVAL] : "none"}` : ""}` : `${SRV[s]}: down (epoch file ${st[b + F.FEP]})`; };
    const wit = R.witness ? ` | witness: epoch ${st[W.EP]}, holder ${holderName(st[W.HS])}, ${st[W.EXP]} left` : "";
    return `${srv(0)} | ${srv(1)}${wit}`;
  }
  return { rules: R, initial, successors, invariants, stepInvariants, goals, describe, key, unkey };
}

/**
 * Breadth-first search over every reachable state → {states, transitions, depth, ms, violations: {name: trace},
 * goals: {name: trace}}. A trace is the list of step labels from the start (the shortest, by BFS order). stopOn: stop
 * once every named invariant / goal has been found.
 */
function explore(model, { stopOn = [] } = {}) {
  const t0 = performance.now();
  const keys = [], parent = [], depth = [], index = new Map();
  const violations = {}, goals = {};
  let transitions = 0, stop = false;
  const done = () => stopOn.length > 0 && stopOn.every(n => violations[n] || goals[n]);
  const traceTo = i => { const out = []; while (parent[i] >= 0) { out.push(i); i = parent[i]; } return out.reverse(); };
  /** The labels of the path to state i (re-running each parent's successors to find the step's label). */
  const labels = (i, extra) => {
    const steps = traceTo(i).map(j => { const p = model.unkey(keys[parent[j]]); let lab = null; model.successors(p, (l, n) => { if (lab === null && model.key(n) === keys[j]) lab = l(); }); return lab; });
    if (extra) steps.push(extra);
    return steps;
  };
  const record = (bag, name, i, extra, st) => { if (!bag[name]) bag[name] = { steps: labels(i, extra), end: model.describe(st) }; };
  const add = (st, p) => {
    const k = model.key(st);
    if (index.has(k)) return;
    const i = keys.length; index.set(k, i); keys.push(k); parent.push(p); depth.push(p < 0 ? 0 : depth[p] + 1);
    for (const v of model.invariants(st)) record(violations, v, i, null, st);
    for (const g of model.goals(st)) record(goals, g, i, null, st);
  };
  add(model.initial(), -1);
  for (let i = 0; i < keys.length && !stop; i++) {
    const st = model.unkey(keys[i]);
    model.successors(st, (label, n, stepViol) => {
      transitions++;
      if (stepViol) for (const v of stepViol) record(violations, v, i, label(), n);
      for (const v of model.stepInvariants(st, n)) record(violations, v, i, label(), n);
      add(n, i);
    });
    if (done()) stop = true;
  }
  return { states: keys.length, transitions, depth: depth.length ? depth[depth.length - 1] : 0, ms: Math.round(performance.now() - t0), violations, goals, complete: !stop };
}

/** A trace as numbered lines, for the log. */
const show = (name, t) => `${name} (${t.steps.length} steps):\n` + t.steps.map((s, i) => `  ${String(i + 1).padStart(2)}. ${s}`).join("\n") + `\n  → ${t.end}`;

/* The bounded scenarios the rules are explored in (each exhaustively; together they cover every action of the model). */
const SCENARIOS = {
  // two promotions (B takes over, then A back) with every lease, network and write interleaving; no process restarts
  promotions: { serverRates: [4], maxEpoch: 2, maxCrashes: 0, maxCli: 0 },
  // one crash or graceful stop of either server and its restart, the offline promote command, one promotion
  restarts: { serverRates: [4], maxEpoch: 1, maxCrashes: 1, maxCli: 1 },
  // holder clocks running 20 % slow or 20 % fast, chosen anew at every time step (one promotion, no restarts)
  drift: { serverRates: [4, 6], maxEpoch: 1, maxCrashes: 0, maxCli: 0 },
  // no witness, the documented operator flow (promote a standby or a fenced node, re-seed a fenced one)
  noWitness: { witness: false, reseedAny: false, maxCli: 0 },
};

/** Explore one scenario of the rules as implemented, log the count and any violation → the result. */
function run(name, rules = {}) {
  const r = explore(createModel(Object.assign({}, SCENARIOS[name], rules)));
  console.log(`n-ha model, scenario ${name}${Object.keys(rules).length ? " " + JSON.stringify(rules) : ""}: ${r.states} states, ${r.transitions} transitions, depth ${r.depth}, ${r.ms} ms`);
  for (const [n, t] of Object.entries(r.violations)) console.log(show("violation of " + n, t));
  assert.ok(r.complete);
  return r;
}

describe("the failover rules as implemented, explored exhaustively", () => {
  for (const name of ["promotions", "restarts", "drift"]) {
    test(`with a witness, scenario ${name}: every invariant holds in every reachable state`, () => {
      const r = run(name);
      assert.deepEqual(Object.keys(r.violations), [], "no invariant is broken");
      assert.ok(r.states > 10000, "the space is not trivially small");
      assert.ok(r.goals["standby-promoted-and-writing"], "a failover happens in the model");
      const lost = r.goals["acked-write-missing-on-writer"];
      assert.ok(lost, "asynchronous replication: the promoted standby can lack the last acknowledged writes");
      if (name === "promotions") console.log(show("the recovery-point window (expected; the device re-pushes under the new epoch)", lost));
    });
  }
  test("without a witness: the model finds two writers (the documented limit); the epoch invariants still hold", () => {
    const r = run("noWitness");
    const two = r.violations["one-writer"];
    assert.ok(two, "a partition lets both servers take writes");
    assert.deepEqual(Object.keys(r.violations).filter(n => n !== "one-writer"), [], "epochs only rise, one server per epoch, acknowledged writes survive");
  });
  test("without a witness and any operator action, nothing arbitrates epochs either (documented)", () => {
    const r = explore(createModel({ witness: false }), { stopOn: ["one-server-per-epoch"] });
    const t = r.violations["one-server-per-epoch"];
    assert.ok(t, "promote on a node that never heard of the other's promotion can reuse its epoch");
    console.log(show("one epoch on two servers without a witness (expected: no arbiter)", t));
  });
  test("a promotion without the witness's grant would still not let two servers write (the lease gate catches it)", () => {
    const r = run("promotions", { needGrant: false, maxEpoch: 1 });
    assert.deepEqual(Object.keys(r.violations), []);
  });
});

describe("the checker has teeth: broken variants of the rules are caught", () => {
  /** Explore a broken variant of the promotions scenario until `name` is found → its trace (asserted found). */
  const catches = (rules, name) => {
    const r = explore(createModel(Object.assign({}, SCENARIOS.promotions, rules)), { stopOn: [name] });
    const t = r.violations[name];
    assert.ok(t, `the variant ${JSON.stringify(rules)} breaks ${name}`);
    console.log(`variant ${JSON.stringify(rules)}: ${name} found after ${r.states} states, ${r.ms} ms`);
    console.log(show(name, t));
    return t;
  };
  test("the holder counting its lease for 100 % of the ttl (its clock 20 % slow)", () => { catches({ holderFraction: 1 }, "one-writer"); });
  test("clock rates further apart than the 80 % fraction allows (holder 40 % slow)", () => { catches({ serverRates: [3], maxEpoch: 1 }, "one-writer"); });
  test("the holder counting its lease from the answer instead of the send time", () => { catches({ countFromSend: false }, "one-writer"); });
  test("an epoch that is not raised on promotion", () => { catches({ raiseEpoch: false }, "one-server-per-epoch"); });
  test("the witness granting a takeover while the old primary's lease is live", () => { catches({ takeoverWaits: false }, "one-writer"); });
  test("bug 1 (fixed): no lease re-check when a slow write commits", () => { catches({ commitGuard: false }, "commit-under-lease"); });
  test("bug 2 (fixed): the app restarted after a promotion releases the lease it just took", () => { catches({ releaseOnPromotionRestart: true }, "commit-under-lease"); catches({ releaseOnPromotionRestart: true }, "one-writer"); });
  test("bug 3 (fixed): a fenced node promoted again forgets the epoch it was fenced by (no witness)", () => {
    const r = explore(createModel(Object.assign({}, SCENARIOS.noWitness, { fencedEpochKept: false })), { stopOn: ["one-server-per-epoch"] });
    assert.ok(r.violations["one-server-per-epoch"]);
    console.log(show("one-server-per-epoch", r.violations["one-server-per-epoch"]));
  });
});

module.exports = { createModel, explore, RULES };
