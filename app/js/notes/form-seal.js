/* Form answers of an encrypted library on the device: fetched, opened, made into tasks (server/src/form-seal.js has the format and the reasons): a key pair for each form
 * published from an end-to-end encrypted library, its private half sealed under a key made from the sync key, and the opening of
 * the answers that wait on the server. Nothing of it is stored on the device.
 * Lazy: js/notes/docs-publish.js loads it when a form is published while sync encryption is on, and when answers wait.
 * API: FormSeal = {dress(doc) → the form's copy with a seal (as it is while encryption is off or locked), collect(forms) → the
 * waiting answers made into Inbox tasks: how many. One this device lacks the key for, or that was changed, stays there}.
 * Tests: test/docs-publish.smoke.js DXP-02b. */
"use strict";
const FormSeal = (() => {
  const te = new TextEncoder(), sub = crypto.subtle, IT = DX.IT, EC = { name: "ECDH", namedCurve: "P-256" };
  const gcm = (/** @type {Uint8Array} */ iv, /** @type {string} */ aad) => ({ name: "AES-GCM", iv, additionalData: te.encode(aad) });
  /** An AES-GCM key out of raw secret bytes. @param {BufferSource} raw @param {BufferSource} salt @param {string} info */
  async function keyFrom(raw, salt, info) {
    const base = await sub.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
    return sub.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: te.encode(info) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  /** The key that seals private halves, from the sync key of salt; null when this device lacks it. @param {string} salt */
  async function wrapKey(salt) {
    const k = SyncEnc.ring.getKey(salt); return k ? keyFrom(await sub.exportKey("raw", k), new Uint8Array(32), "trellis-form-key-v1") : null;
  }
  /** A seal for one form, or null while encryption is off or locked. */
  async function make() {
    const s = SyncEnc.state(), wrap = s.on && s.unlocked && s.salt ? await wrapKey(s.salt) : null; if (!wrap) return null;
    const pair = /** @type {CryptoKeyPair} */ (await sub.generateKey(EC, true, ["deriveBits"])), pub = b64FromBytes(new Uint8Array(await sub.exportKey("spki", pair.publicKey)));
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await sub.encrypt(gcm(iv, pub), wrap, await sub.exportKey("pkcs8", pair.privateKey))), priv = new Uint8Array(12 + ct.length);
    priv.set(iv); priv.set(ct, 12); return { v: 1, pub, salt: s.salt, priv: b64FromBytes(priv) };
  }
  /** The fields of a waiting answer, or null. @param {string} formId @param {any} a */
  async function open(formId, a) {
    try {
      const x = a.sealed, B = (/** @type {string} */ s) => bytesFromB64(s), wrap = await wrapKey(x.salt); if (!wrap) return null;
      const p = B(x.priv), mine = await sub.importKey("pkcs8", await sub.decrypt(gcm(p.slice(0, 12), x.pub), wrap, p.slice(12)), EC, false, ["deriveBits"]);
      const epk = B(x.epk), pub = B(x.pub), both = new Uint8Array(epk.length + pub.length); both.set(epk); both.set(pub, epk.length);
      const shared = await sub.deriveBits({ name: "ECDH", public: await sub.importKey("spki", epk, EC, false, []) }, mine, 256);
      const text = new TextDecoder().decode(await sub.decrypt(gcm(B(x.iv), `${formId}|${a.id}|${a.at}`), await keyFrom(shared, both, "trellis-form-answer-v1"), B(x.data)));
      const o = SafeJSON.or(text, null, { maxDepth: 8 }); return o && Array.isArray(o.fields) ? o.fields : null;
    } catch (e) { return null; }
  }
  /** The form copy doc with a seal, when this device can make one. @param {any} doc */
  async function dress(doc) { const seal = await make(); return seal ? Object.assign({}, doc, { seal }) : doc; }
  let /** @type {Promise<number>|null} */ running = null;
  /** The answers of forms (the server's list of them) → Inbox tasks on this device, then removed from the server. One run at a
   *  time: two would each make the task. → how many. @param {any[]} forms */
  const collect = forms => running || (running = take(forms).finally(() => { running = null; }));
  /** The Inbox task of one answer f (its fields) to the form it. @param {any} it @param {any[]} f */
  function toTask(it, f) {
    const tf = f.find(x => x.role === "title") || f[0];
    const notes = [IT("pub.fromForm", "From the form “{name}”.", { name: it.title })].concat(f.filter(x => x !== tf).map(x => `**${x.label}:** ${x.value}`)).join("\n\n");
    const fp = /^form:(.+)$/.exec(String(it.ref || "")); const proj = fp && S.projects[fp[1]] && !S.projects[fp[1]].deletedAt ? fp[1] : null; // the form's project: its intake queue
    const mail = (f.find(x => /@/.test(String(x.value || "")) && /^[^\s@]+@[^\s@][^\s@.]*\.[^\s@]+$/.test(String(x.value).trim())) || {}).value;
    Store.withOrigin("import", () => createTask({ title: String((tf && tf.value) || it.title).split("\n")[0].slice(0, 500), notes, status: "inbox", projectId: proj, formSource: Object.assign({ pub: it.id, title: it.title, ref: it.ref }, mail ? { email: String(mail).trim().slice(0, 254) } : {}) }));
  }
  /** One run of collect. @param {any[]} forms */
  async function take(forms) {
    let n = 0; const salt = SyncEnc.state().on && SyncEnc.state().unlocked ? SyncEnc.state().salt : "";
    for (const it of forms.filter(x => x.pending)) {
      const j = await DXP.call("GET", `/v1/publish/${it.id}/submissions`); const done = [];
      for (const s of j.items || []) {
        const f = s.sealed ? await open(it.id, s) : s.fields || []; if (!f) continue; // it waits for a device with the key
        toTask(it, f); done.push(s.id); n++;
      }
      if (done.length) await DXP.call("DELETE", `/v1/publish/${it.id}/submissions?ids=${done.map(encodeURIComponent).join(",")}`);
    }
    // a form published before encryption was turned on, or under an older key: again, with a seal under this one
    if (salt) for (const it of forms) if (it.sealSalt !== salt && DXP.mine()[it.ref]) await DXP.publish(it.ref, { auto: true }).catch(() => {});
    if (n) toast(IT("pub.answers", "{count, plural, one {# form answer arrived in the Inbox} other {# form answers arrived in the Inbox}}", { count: n }));
    return n;
  }
  return { dress, collect };
})();
