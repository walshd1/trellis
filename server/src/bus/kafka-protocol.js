"use strict";
/** Request encoders and response decoders for the Kafka APIs the bus adapter uses, at one non-flexible version each
 *  (request header v1, response header v0, no tagged fields). Every chosen version is inside the ranges that Kafka 3.x
 *  and 4.x brokers accept (4.0 dropped the pre-2.1 versions, KIP-896), and connect() checks them against the broker's
 *  ApiVersions answer, refusing clearly when one is missing. Field lists follow kafka.apache.org/protocol. */
const { Writer, Reader } = require("./kafka-codec");

const str = (w, s) => w.string(s);
const i32 = (w, v) => w.int32(v);

/* key, the versions this client speaks (highest preferred), encode(writer, request, version), decode(reader, version) */
const APIS = {
  Produce: {
    key: 0, versions: [3],
    encode: (w, q) => w.string(q.transactionalId ?? null).int16(q.acks).int32(q.timeoutMs)
      .array(q.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => w.int32(p.partition).bytes(p.records))),
    decode: r => ({
      topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), errorCode: r.int16(), baseOffset: r.int64(), logAppendTime: r.int64() })) })),
      throttleTimeMs: r.int32(),
    }),
  },
  Fetch: {
    key: 1, versions: [4],
    encode: (w, q) => w.int32(-1).int32(q.maxWaitMs).int32(q.minBytes).int32(q.maxBytes).int8(0)
      .array(q.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => w.int32(p.partition).int64(p.offset).int32(p.maxBytes))),
    decode: r => ({
      throttleTimeMs: r.int32(),
      topics: r.array(r => ({
        name: r.string(),
        partitions: r.array(r => ({
          partition: r.int32(), errorCode: r.int16(), highWatermark: r.int64(), lastStableOffset: r.int64(),
          aborted: r.array(r => ({ producerId: r.int64(), firstOffset: r.int64() })), records: r.bytes(),
        })),
      })),
    }),
  },
  ListOffsets: {
    key: 2, versions: [1],
    encode: (w, q) => w.int32(-1).array(q.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => w.int32(p.partition).int64(p.timestamp))),
    decode: r => ({ topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), errorCode: r.int16(), timestamp: r.int64(), offset: r.int64() })) })) }),
  },
  Metadata: {
    key: 3, versions: [5],
    encode: (w, q) => w.array(q.topics, str).bool(!!q.allowAutoTopicCreation),
    decode: r => ({
      throttleTimeMs: r.int32(),
      brokers: r.array(r => ({ nodeId: r.int32(), host: r.string(), port: r.int32(), rack: r.string() })),
      clusterId: r.string(), controllerId: r.int32(),
      topics: r.array(r => ({
        errorCode: r.int16(), name: r.string(), internal: r.bool(),
        partitions: r.array(r => ({ errorCode: r.int16(), partition: r.int32(), leader: r.int32(), replicas: r.array(r => r.int32()), isr: r.array(r => r.int32()), offline: r.array(r => r.int32()) })),
      })),
    }),
  },
  OffsetCommit: {
    key: 8, versions: [2],
    encode: (w, q) => w.string(q.groupId).int32(q.generationId).string(q.memberId).int64(-1)
      .array(q.topics, (w, t) => w.string(t.name).array(t.partitions, (w, p) => w.int32(p.partition).int64(p.offset).string(p.metadata ?? null))),
    decode: r => ({ topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), errorCode: r.int16() })) })) }),
  },
  OffsetFetch: {
    key: 9, versions: [1],
    encode: (w, q) => w.string(q.groupId).array(q.topics, (w, t) => w.string(t.name).array(t.partitions, i32)),
    decode: r => ({ topics: r.array(r => ({ name: r.string(), partitions: r.array(r => ({ partition: r.int32(), offset: r.int64(), metadata: r.string(), errorCode: r.int16() })) })) }),
  },
  FindCoordinator: {
    key: 10, versions: [1],
    encode: (w, q) => w.string(q.key).int8(q.keyType || 0),
    decode: r => ({ throttleTimeMs: r.int32(), errorCode: r.int16(), errorMessage: r.string(), nodeId: r.int32(), host: r.string(), port: r.int32() }),
  },
  JoinGroup: {
    key: 11, versions: [2],
    encode: (w, q) => w.string(q.groupId).int32(q.sessionTimeoutMs).int32(q.rebalanceTimeoutMs).string(q.memberId).string(q.protocolType)
      .array(q.protocols, (w, p) => w.string(p.name).bytes(p.metadata)),
    decode: r => ({
      throttleTimeMs: r.int32(), errorCode: r.int16(), generationId: r.int32(), protocolName: r.string(), leader: r.string(), memberId: r.string(),
      members: r.array(r => ({ memberId: r.string(), metadata: r.bytes() })),
    }),
  },
  Heartbeat: {
    key: 12, versions: [1],
    encode: (w, q) => w.string(q.groupId).int32(q.generationId).string(q.memberId),
    decode: r => ({ throttleTimeMs: r.int32(), errorCode: r.int16() }),
  },
  LeaveGroup: {
    key: 13, versions: [1],
    encode: (w, q) => w.string(q.groupId).string(q.memberId),
    decode: r => ({ throttleTimeMs: r.int32(), errorCode: r.int16() }),
  },
  SyncGroup: {
    key: 14, versions: [1],
    encode: (w, q) => w.string(q.groupId).int32(q.generationId).string(q.memberId).array(q.assignments, (w, a) => w.string(a.memberId).bytes(a.assignment)),
    decode: r => ({ throttleTimeMs: r.int32(), errorCode: r.int16(), assignment: r.bytes() }),
  },
  SaslHandshake: {
    key: 17, versions: [1],
    encode: (w, q) => w.string(q.mechanism),
    decode: r => ({ errorCode: r.int16(), mechanisms: r.array(r => r.string()) }),
  },
  ApiVersions: {
    key: 18, versions: [0],
    encode: w => w,
    decode: r => ({ errorCode: r.int16(), apis: r.array(r => ({ key: r.int16(), min: r.int16(), max: r.int16() })) }),
  },
  CreateTopics: {
    key: 19, versions: [2],
    encode: (w, q) => w.array(q.topics, (w, t) => w.string(t.name).int32(t.partitions).int16(t.replicationFactor).array([], () => {}).array([], () => {}))
      .int32(q.timeoutMs).bool(false),
    decode: r => ({ throttleTimeMs: r.int32(), topics: r.array(r => ({ name: r.string(), errorCode: r.int16(), errorMessage: r.string() })) }),
  },
  InitProducerId: {
    key: 22, versions: [0],
    encode: (w, q) => w.string(null).int32(q.transactionTimeoutMs ?? 60000),
    decode: r => ({ throttleTimeMs: r.int32(), errorCode: r.int16(), producerId: r.int64(), producerEpoch: r.int16() }),
  },
  SaslAuthenticate: {
    key: 36, versions: [0],
    encode: (w, q) => w.bytes(q.authBytes),
    decode: r => ({ errorCode: r.int16(), errorMessage: r.string(), authBytes: r.bytes() }),
  },
};
const API_BY_KEY = new Map(Object.entries(APIS).map(([name, a]) => [a.key, Object.assign({ name }, a)]));

/** the error codes the adapter acts on (protocol guide, "Error Codes") */
const ERR = {
  NONE: 0, OFFSET_OUT_OF_RANGE: 1, CORRUPT_MESSAGE: 2, UNKNOWN_TOPIC_OR_PARTITION: 3, LEADER_NOT_AVAILABLE: 5, NOT_LEADER_OR_FOLLOWER: 6,
  REPLICA_NOT_AVAILABLE: 9, NOT_CONTROLLER: 41,
  REQUEST_TIMED_OUT: 7, MESSAGE_TOO_LARGE: 10, NETWORK_EXCEPTION: 13, COORDINATOR_LOAD_IN_PROGRESS: 14, COORDINATOR_NOT_AVAILABLE: 15,
  NOT_COORDINATOR: 16, RECORD_LIST_TOO_LARGE: 18, NOT_ENOUGH_REPLICAS: 19, NOT_ENOUGH_REPLICAS_AFTER_APPEND: 20, ILLEGAL_GENERATION: 22,
  INCONSISTENT_GROUP_PROTOCOL: 23, UNKNOWN_MEMBER_ID: 25, INVALID_SESSION_TIMEOUT: 26, REBALANCE_IN_PROGRESS: 27, TOPIC_AUTHORIZATION_FAILED: 29,
  GROUP_AUTHORIZATION_FAILED: 30, CLUSTER_AUTHORIZATION_FAILED: 31, UNSUPPORTED_SASL_MECHANISM: 33, ILLEGAL_SASL_STATE: 34, UNSUPPORTED_VERSION: 35,
  TOPIC_ALREADY_EXISTS: 36, OUT_OF_ORDER_SEQUENCE_NUMBER: 45, DUPLICATE_SEQUENCE_NUMBER: 46, INVALID_PRODUCER_EPOCH: 47,
  KAFKA_STORAGE_ERROR: 56, SASL_AUTHENTICATION_FAILED: 58, UNKNOWN_PRODUCER_ID: 59, FENCED_LEADER_EPOCH: 74, UNKNOWN_LEADER_EPOCH: 75,
  MEMBER_ID_REQUIRED: 79, PRODUCER_FENCED: 90, UNSTABLE_OFFSET_COMMIT: 88,
};
const ERR_NAME = Object.fromEntries(Object.entries(ERR).map(([k, v]) => [v, k]));
const errName = c => ERR_NAME[c] || "ERROR_" + c;
/** errors that mean "metadata is stale: refresh and retry" */
const STALE_METADATA = new Set([ERR.UNKNOWN_TOPIC_OR_PARTITION, ERR.LEADER_NOT_AVAILABLE, ERR.NOT_LEADER_OR_FOLLOWER, ERR.FENCED_LEADER_EPOCH, ERR.UNKNOWN_LEADER_EPOCH, ERR.KAFKA_STORAGE_ERROR]);
const RETRIABLE = new Set([...STALE_METADATA, ERR.REQUEST_TIMED_OUT, ERR.NETWORK_EXCEPTION, ERR.NOT_ENOUGH_REPLICAS, ERR.NOT_ENOUGH_REPLICAS_AFTER_APPEND,
  ERR.COORDINATOR_LOAD_IN_PROGRESS, ERR.COORDINATOR_NOT_AVAILABLE, ERR.NOT_COORDINATOR, ERR.UNSTABLE_OFFSET_COMMIT]);
const COORDINATOR_MOVED = new Set([ERR.COORDINATOR_NOT_AVAILABLE, ERR.NOT_COORDINATOR]);

class KafkaError extends Error {
  constructor(code, where, msg) {
    super(`${where}: ${errName(code)}${msg ? " (" + msg + ")" : ""}`);
    this.name = "KafkaError"; this.errorCode = code; this.retriable = RETRIABLE.has(code); this.code = "KAFKA_" + errName(code);
  }
}

/** a framed request: size, header v1 (api key, version, correlation id, client id), body */
function encodeRequest(apiName, version, correlationId, clientId, body) {
  const api = APIS[apiName];
  const w = new Writer(128);
  w.int32(0).int16(api.key).int16(version).int32(correlationId).string(clientId);
  api.encode(w, body || {}, version);
  const out = w.result(); out.writeInt32BE(out.length - 4, 0);
  return out;
}
function decodeResponse(apiName, version, payload, offset) {
  return APIS[apiName].decode(new Reader(payload, offset), version);
}

/* consumer protocol embedded in JoinGroup / SyncGroup (protocol_type "consumer") */
function encodeSubscription(topics, userData = null) {
  return new Writer(64).int16(0).array(topics, str).bytes(userData).result();
}
function decodeSubscription(buf) {
  const r = new Reader(buf); const version = r.int16();
  if (version < 0) throw new RangeError("bad subscription version");
  return { version, topics: r.array(r => r.string()) || [] }; // later versions append fields we do not need
}
function encodeAssignment(byTopic) {
  return new Writer(64).int16(0).array(Object.keys(byTopic).sort(), (w, t) => w.string(t).array(byTopic[t], i32)).bytes(null).result();
}
function decodeAssignment(buf) {
  if (!buf || !buf.length) return {};
  const r = new Reader(buf); r.int16();
  const out = {};
  for (const t of r.array(r => ({ topic: r.string(), partitions: r.array(r => r.int32()) })) || []) out[t.topic] = t.partitions || [];
  return out;
}

/** Range assignor (per topic: partitions in order, members sorted by id, the first n % m members take one extra). */
function rangeAssign(members, partitionCounts) {
  const out = {}; for (const m of members) out[m.memberId] = {};
  const topics = [...new Set(members.flatMap(m => m.topics))].sort();
  for (const t of topics) {
    const n = partitionCounts[t] || 0;
    const subs = members.filter(m => m.topics.includes(t)).map(m => m.memberId).sort();
    if (!n || !subs.length) continue;
    const per = Math.floor(n / subs.length), extra = n % subs.length;
    subs.forEach((id, i) => {
      const start = i * per + Math.min(i, extra), len = per + (i < extra ? 1 : 0);
      if (len) out[id][t] = Array.from({ length: len }, (_, k) => start + k);
    });
  }
  return out;
}

module.exports = { APIS, API_BY_KEY, ERR, errName, STALE_METADATA, RETRIABLE, COORDINATOR_MOVED, KafkaError, encodeRequest, decodeResponse,
  encodeSubscription, decodeSubscription, encodeAssignment, decodeAssignment, rangeAssign };
