// Generated from app/src/lib/device-auth.js by scripts/esm-lib.js: do not edit; change the source and run node scripts/esm-lib.js.
"use strict";
const TrellisDeviceAuth = (() => {
const { safeJSON } = typeof TrellisSyncMerge !== "undefined" ? TrellisSyncMerge : typeof require === "function" ? require("./sync-merge.js") : undefined;
const C = globalThis.crypto; const S = () => C.subtle;
const TE = new TextEncoder(); const enc = ( s) => TE.encode(String(s));
function b64u(u) { const a = u instanceof Uint8Array ? u : new Uint8Array(u); let s = ""; for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/(?<!=)=+$/, ""); }
function unb64u(v) {
  const s = String(v); if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) throw new Error("not base64url");
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
const rnd = ( n) => { const u = new Uint8Array(n); C.getRandomValues(u); return u; };
const sha = async ( u) => new Uint8Array(await S().digest("SHA-256", u));
const cat = ( ...a) => { const n = a.reduce((x, y) => x + y.length, 0); const o = new Uint8Array(n); let i = 0; a.forEach(x => { o.set(x, i); i += x.length; }); return o; };
const newGuid = () => b64u(rnd(16));
async function publicId(guid) { return b64u((await sha(cat(enc("trellis-device-id-v1|"), unb64u(guid)))).slice(0, 16)); }
const randomCredential = () => "tdv_" + b64u(rnd(32));
async function credential(guid, key) {
  const raw = key instanceof Uint8Array ? key : new Uint8Array(await S().exportKey("raw", key));
  const base = await S().importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const mac = await S().deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc("trellis-device-auth-v1") }, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
  return "tdv_" + b64u(await S().sign("HMAC", mac, unb64u(guid)));
}
async function keyPair() { const k = await S().generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]); return { priv: k.privateKey, pub: b64u(await S().exportKey("raw", k.publicKey)) }; }
const nonce = () => b64u(rnd(32));
async function commit(pubN, pubA, nonceN) { return b64u(await sha(enc(`trellis-pair-commit-v1|${pubN}|${pubA}|${nonceN}`))); }
async function sas(pubN, pubA, nonceN, nonceA) { const d = await sha(enc(`trellis-pair-sas-v1|${pubN}|${pubA}|${nonceN}|${nonceA}`)); const n = ((d[0] << 24) >>> 0) + (d[1] << 16) + (d[2] << 8) + d[3]; const s = String(n % 1000000).padStart(6, "0"); return s.slice(0, 3) + " " + s.slice(3); }
async function boxKey(priv, otherPub, ctx) {
  const pub = await S().importKey("raw", unb64u(otherPub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const bits = await S().deriveBits({ name: "ECDH", public: pub }, priv, 256);
  const base = await S().importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  return S().deriveKey({ name: "HKDF", hash: "SHA-256", salt: await sha(enc(ctx.id)), info: enc(`trellis-pair-box-v1|${ctx.pubN}|${ctx.pubA}|${ctx.nonceN}|${ctx.nonceA}`) }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function seal(priv, otherPub, ctx, obj) {
  const iv = rnd(12); const k = await boxKey(priv, otherPub, ctx);
  return { iv: b64u(iv), ct: b64u(await S().encrypt({ name: "AES-GCM", iv, additionalData: enc(ctx.id) }, k, enc(JSON.stringify(obj)))) };
}
async function open(priv, otherPub, ctx, box) {
  try { return await openBox(priv, otherPub, ctx, box); } catch (e) { throw new Error("bad box"); }
}
async function openBox(priv, otherPub, ctx, box) {
  const k = await boxKey(priv, otherPub, ctx);
  const pt = await S().decrypt({ name: "AES-GCM", iv: unb64u(box.iv), additionalData: enc(ctx.id) }, k, unb64u(box.ct));
  const txt = new TextDecoder().decode(pt);
  const SJ = safeJSON;
  const v = SJ.parse(txt, { maxBytes: 65536, maxDepth: 8 });
  if (!v.ok) throw new Error("bad box");
  return v.value;
}

return { b64u, unb64u, newGuid, publicId, credential, randomCredential, keyPair, nonce, commit, sas, seal, open };
})();
if (typeof module === "object" && module) module.exports = TrellisDeviceAuth;
else globalThis.TrellisDeviceAuth = TrellisDeviceAuth;
