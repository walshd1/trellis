"use strict";
/**
 * Settings of the message bus (src/bus/index.js; docs/OPERATIONS.md "Message bus"). Read by src/config.js (one spread
 * line) and by the cluster's proxy and control processes (src/cluster/cli.js). A misconfiguration throws at start with a
 * readable message that never echoes a key, password or broker URL. Node built-ins only. Tests: test/bus-core.test.js
 * (BC-CFG-*).
 *
 *   TRELLIS_BUS                      memory (default: in-process, today's behaviour) | amqp | kafka | hybrid (queue and
 *                                    broadcast topics on RabbitMQ, log topics on Kafka)
 *   TRELLIS_BUS_KEY / _FILE          the key that signs (HMAC-SHA256) and seals (AES-256-GCM) every message: 32 to 512
 *                                    characters, the same on every process of the deployment; required for amqp, kafka, hybrid
 *   TRELLIS_BUS_KEY_PREVIOUS / _FILE the key before a rotation: still accepted on messages received, never used to send
 *   TRELLIS_AMQP_URL / _FILE         amqps://user:password@host:5671/vhost (amqp, hybrid)
 *   TRELLIS_KAFKA_BROKERS            host:port[,host:port…] (kafka, hybrid)
 *   TRELLIS_KAFKA_CLIENT_ID          the Kafka client id (default trellis-sync)
 *   TRELLIS_KAFKA_TLS                1 / 0; default: TLS unless every broker is a loopback address
 *   TRELLIS_KAFKA_SASL_MECHANISM     plain | scram-sha-256 | scram-sha-512 (unset: no SASL)
 *   TRELLIS_KAFKA_SASL_USERNAME, TRELLIS_KAFKA_SASL_PASSWORD / _FILE
 *   TRELLIS_BUS_CA_FILE              a PEM file with the CA of the brokers' certificates (added to the system roots)
 *   TRELLIS_BUS_ALLOW_PLAINTEXT      1: plain TCP to a broker that is not on a loopback address (a lab only)
 *   TRELLIS_BUS_MAX_MESSAGE_BYTES    largest message sent or accepted (default 262144)
 *   TRELLIS_BUS_MAX_AGE_MS           queue and broadcast messages older than this are refused (default 86400000; log topics: no limit)
 *   TRELLIS_BUS_RETRY_ATTEMPTS       handler attempts before a message goes to its dead-letter topic (default 5)
 *   TRELLIS_BUS_RETRY_BASE_MS / _MAX_MS  exponential back-off between attempts (default 1000 / 60000)
 *   TRELLIS_BUS_CONCURRENCY          messages one subscription handles at once (default 4)
 *   TRELLIS_BUS_DEDUP_SIZE           message ids remembered per subscription to drop redeliveries (default 10000)
 *   TRELLIS_BUS_OUTBOX_MAX_ENTRIES / _MAX_BYTES  the outbox's bound (default 50000 / 67108864); past it publishing a job
 *                                    answers 503 and events are dropped (counted, logged)
 */
const fs = require("node:fs");

const KINDS = ["memory", "amqp", "kafka", "hybrid"];
/** The adapters TRELLIS_BUS=kind runs: none in memory, both for hybrid (src/bus/topics.js adapterFor picks per topic). */
const adapterKinds = kind => (kind === "memory" ? [] : kind === "hybrid" ? ["amqp", "kafka"] : [kind]);
const LOOPBACK = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?)$/i;

function int(v, def, min = 0, max = Number.MAX_SAFE_INTEGER) { const n = Number(v); return v !== undefined && v !== "" && Number.isInteger(n) && n >= min && n <= max ? n : def; }
const bool = v => /^(1|true|yes|on)$/i.test(String(v || "").trim());
/** A secret from its variable or its _FILE variable (trimmed); "" when neither is set. Never echoes the value. */
function secret(value, file, name) {
  if (file) { try { return fs.readFileSync(String(file), "utf8").trim(); } catch (e) { throw new Error(`${name}_FILE: cannot read the file (${e.code || "error"})`); } }
  return String(value || "").trim();
}
const keyOk = k => k.length >= 32 && k.length <= 512 && !/\s/.test(k);

/** host[:port] → {host, port}; throws on anything else. */
function hostPort(s, name) {
  const m = /^(\[[0-9a-fA-F:]+\]|[A-Za-z0-9.-]{1,253}):(\d{1,5})$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) throw new Error(`${name}: each broker must be host:port`);
  return { host: m[1], port: Number(m[2]) };
}

/** The bus settings from env → {bus: {kind, …}} (see the header). kind "memory" needs nothing else. */
function busConfig(env = process.env) {
  const kind = String(env.TRELLIS_BUS || "memory").trim().toLowerCase() || "memory";
  if (!KINDS.includes(kind)) throw new Error("TRELLIS_BUS must be memory, amqp, kafka or hybrid");
  const limits = {
    maxMessageBytes: int(env.TRELLIS_BUS_MAX_MESSAGE_BYTES, 256 * 1024, 1024, 16 * 1024 * 1024),
    maxAgeMs: int(env.TRELLIS_BUS_MAX_AGE_MS, 24 * 3600 * 1000, 1000),
    retryAttempts: int(env.TRELLIS_BUS_RETRY_ATTEMPTS, 5, 1, 100),
    retryBaseMs: int(env.TRELLIS_BUS_RETRY_BASE_MS, 1000, 1),
    retryMaxMs: int(env.TRELLIS_BUS_RETRY_MAX_MS, 60000, 1),
    concurrency: int(env.TRELLIS_BUS_CONCURRENCY, 4, 1, 256),
    dedupSize: int(env.TRELLIS_BUS_DEDUP_SIZE, 10000, 16, 1000000),
    outboxMaxEntries: int(env.TRELLIS_BUS_OUTBOX_MAX_ENTRIES, 50000, 10),
    outboxMaxBytes: int(env.TRELLIS_BUS_OUTBOX_MAX_BYTES, 64 * 1024 * 1024, 64 * 1024),
  };
  if (kind === "memory") return { bus: Object.assign({ kind }, limits) };

  const key = secret(env.TRELLIS_BUS_KEY, env.TRELLIS_BUS_KEY_FILE, "TRELLIS_BUS_KEY");
  if (!keyOk(key)) throw new Error(`TRELLIS_BUS=${kind} needs TRELLIS_BUS_KEY (or _FILE): 32 to 512 characters without spaces, the same on every process`);
  const previousKey = secret(env.TRELLIS_BUS_KEY_PREVIOUS, env.TRELLIS_BUS_KEY_PREVIOUS_FILE, "TRELLIS_BUS_KEY_PREVIOUS");
  if (previousKey && !keyOk(previousKey)) throw new Error("TRELLIS_BUS_KEY_PREVIOUS (or _FILE) must be 32 to 512 characters without spaces");
  const allowPlaintext = bool(env.TRELLIS_BUS_ALLOW_PLAINTEXT);
  let ca = null;
  if (env.TRELLIS_BUS_CA_FILE) { try { ca = fs.readFileSync(String(env.TRELLIS_BUS_CA_FILE), "utf8"); } catch (e) { throw new Error(`TRELLIS_BUS_CA_FILE: cannot read the file (${e.code || "error"})`); } if (!/-----BEGIN CERTIFICATE-----/.test(ca)) throw new Error("TRELLIS_BUS_CA_FILE must be a PEM file of certificates"); }

  let amqp = null, kafka = null;
  if (kind === "amqp" || kind === "hybrid") {
    const url = secret(env.TRELLIS_AMQP_URL, env.TRELLIS_AMQP_URL_FILE, "TRELLIS_AMQP_URL");
    if (!url) throw new Error(`TRELLIS_BUS=${kind} needs TRELLIS_AMQP_URL (or _FILE)`);
    let u; try { u = new URL(url); } catch (e) { throw new Error("TRELLIS_AMQP_URL is not a valid amqp:// or amqps:// address"); }
    if (u.protocol !== "amqps:" && u.protocol !== "amqp:") throw new Error("TRELLIS_AMQP_URL must start with amqps:// (or amqp:// to a loopback address)");
    const loop = LOOPBACK.test(u.hostname);
    if (u.protocol === "amqp:" && !loop && !allowPlaintext) throw new Error("TRELLIS_AMQP_URL must use amqps:// (TLS); plain amqp:// only to a loopback address, or with TRELLIS_BUS_ALLOW_PLAINTEXT=1 in a lab");
    if (u.search || u.hash) throw new Error("TRELLIS_AMQP_URL must not carry a query or fragment (TLS settings come from TRELLIS_BUS_CA_FILE)");
    amqp = { url, tls: u.protocol === "amqps:", host: u.hostname, ca, allowPlaintext };
  }
  if (kind === "kafka" || kind === "hybrid") {
    const list = String(env.TRELLIS_KAFKA_BROKERS || "").split(",").map(s => s.trim()).filter(Boolean);
    if (!list.length) throw new Error(`TRELLIS_BUS=${kind} needs TRELLIS_KAFKA_BROKERS (host:port, comma-separated)`);
    const brokers = list.map(b => hostPort(b, "TRELLIS_KAFKA_BROKERS"));
    const loop = brokers.every(b => LOOPBACK.test(b.host));
    const tlsVar = String(env.TRELLIS_KAFKA_TLS || "").trim();
    const tls = tlsVar === "" ? !loop : bool(tlsVar);
    if (!tls && !loop && !allowPlaintext) throw new Error("Kafka brokers off loopback need TLS (unset TRELLIS_KAFKA_TLS or set it to 1); plain TCP only with TRELLIS_BUS_ALLOW_PLAINTEXT=1 in a lab");
    const mech = String(env.TRELLIS_KAFKA_SASL_MECHANISM || "").trim().toLowerCase();
    let sasl = null;
    if (mech) {
      if (!["plain", "scram-sha-256", "scram-sha-512"].includes(mech)) throw new Error("TRELLIS_KAFKA_SASL_MECHANISM must be plain, scram-sha-256 or scram-sha-512");
      const username = String(env.TRELLIS_KAFKA_SASL_USERNAME || "").trim();
      const password = secret(env.TRELLIS_KAFKA_SASL_PASSWORD, env.TRELLIS_KAFKA_SASL_PASSWORD_FILE, "TRELLIS_KAFKA_SASL_PASSWORD");
      if (!username || !password) throw new Error("TRELLIS_KAFKA_SASL_MECHANISM needs TRELLIS_KAFKA_SASL_USERNAME and TRELLIS_KAFKA_SASL_PASSWORD (or _FILE)");
      if (mech === "plain" && !tls && !loop) throw new Error("SASL PLAIN sends the password in clear: it needs TLS to brokers off loopback");
      sasl = { mechanism: mech, username, password };
    }
    const clientId = String(env.TRELLIS_KAFKA_CLIENT_ID || "trellis-sync").trim();
    if (!/^[A-Za-z0-9._-]{1,64}$/.test(clientId)) throw new Error("TRELLIS_KAFKA_CLIENT_ID must be 1 to 64 letters, digits, '.', '_' or '-'");
    kafka = { brokers, clientId, tls, ca, sasl, allowPlaintext };
  }
  return { bus: Object.assign({ kind, key, previousKey: previousKey || null, amqp, kafka }, limits) };
}

/** The values a logger must mask for this bus config (keys, passwords, the AMQP URL and its password). */
function busSecrets(bus) {
  if (!bus) return [];
  const out = [bus.key, bus.previousKey];
  if (bus.amqp) { out.push(bus.amqp.url); try { const u = new URL(bus.amqp.url); if (u.password) out.push(decodeURIComponent(u.password), u.password); } catch (e) { /* validated already */ } }
  if (bus.kafka && bus.kafka.sasl) out.push(bus.kafka.sasl.password);
  return out.filter(s => typeof s === "string" && s.length >= 8);
}

module.exports = { busConfig, busSecrets, KINDS, adapterKinds };
