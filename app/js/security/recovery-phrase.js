/* Recovery phrase: a generated 12-word key for end-to-end encrypted sync (prefix rp, strings rp.*; FULL-ANYTYPE 103).
 * Loaded on first use (Settings → Sync → encryption, and the direct-sync recovery code screens).
 *
 * The phrase is the standard BIP-39 encoding of 128 random bits (crypto.getRandomValues): 12 words from the BIP-39 English
 * wordlist (2048 words; the 128 bits plus the first 4 bits of their SHA-256 as a checksum, 11 bits a word). The wordlist is
 * reproduced exactly from BIP-0039 (bitcoin/bips, by M. Palatinus, P. Rusnak, A. Voisine, S. Bowe; SHA-256 of the
 * newline-joined list 2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda, checked by test/r3-affine.smoke.js
 * PGS-103) and also ships in the BIP's MIT-licensed reference implementation (python-mnemonic); THIRD_PARTY_NOTICES.md.
 * Only the encoding is used: no BIP-32 wallet derivation.
 *
 * What it unlocks, with nothing about the cryptography changed:
 *  - Sync encryption: the normalised phrase ("word1 word2 … word12", lower case, single spaces) is the sync passphrase. It
 *    goes through the same PBKDF2 → AES-256-GCM path as a typed passphrase (js/sync/sync.js SyncEnc), now with 128 bits of
 *    entropy instead of whatever was typed. Shown once; turning encryption on needs the 12 words typed back; any device
 *    restores with it (the checksum catches a mistyped or swapped word before anything is derived). Words may be typed by
 *    their first four letters (unique in the list).
 *  - Direct sync (P2P) recovery code: its 16 secret bytes are exactly 128 bits, so the same code is also shown as 12 words,
 *    and js/spaces/p2p-app.js accepts either form (wordsToBytes).
 *  - Phrase sign-in (wave G; docs/SECURITY-MODEL.md "Recovery phrase as the account"): with the Trellis Sync server on the
 *    web page (provider selfhosted-web), the person may let the words sign in to that server: OFF by default; only the
 *    "Let these words sign in…" switch of the phrase forms (unchecked) or Settings → Sync → "Turn on phrase sign-in…"
 *    registers a token (PUT /v1/recovery): "trp_" + base64url(HKDF-SHA256(the phrase's 128 bits, zero salt, info
 *    "trellis-recovery-signin-v1", 256 bits)). It is independent of the sync key (PBKDF2 of the words with the library's
 *    salt), so neither the token nor the server can give the key. A new device then needs only the server address and the
 *    12 words ("Sign in with a recovery phrase": the address is prefilled with this page's own address, and a "join line" =
 *    address + words pasted as one text fills both): it derives the token, checks it with GET /v1/recovery, saves the
 *    address and token as the web provider's, turns encryption on with the phrase and syncs. WS4 G10: then it re-joins the
 *    shared spaces the sealed personal library lists (js/spaces/space-accounts.js restore).
 *    Settings → Sync shows the server's state (On since <date> / Off). "Turn off phrase sign-in" asks first, then DELETEs:
 *    devices signed in with the words get 401 at once (the server also drops what they made), and the devices the words
 *    added (listed in the confirmation) are removed too; devices added by approval stay (k-data). "Turn on…" needs the words
 *    typed and checks they open this device's key (matches). A device signed in with the words may turn it off
 *    (itself included) but not register words (the server answers 403 recovery_self).
 *  - Change recovery phrase (Settings → Sync, encryption from a phrase): a new phrase is shown and typed back, the sync key
 *    rotates to it (SyncEnc.rotate) and, when phrase sign-in is on, its token is replaced (PUT), so the old words neither
 *    open new data nor sign in; a failed PUT keeps the dialog open with Try again / Turn off. When the key changed some
 *    other way since the words were registered (device meta rpSignin.salt), Settings warns and offers "Update…".
 * The phrase is never stored or sent: it lives in the dialog until the keys are derived.
 * API: RecoveryPhrase = {bytesToWords(u8) → Promise<string[]>, wordsToBytes(text) → Promise<Uint8Array>, normalise(text),
 *   newPhrase() → Promise<string>, signInToken(text) → Promise<string>, splitJoin(text) → {url, words}, open("new" | "restore"
 *   | "signin" | "regon" | "off" | "change"), settingsHTML(), refreshStatus(), WORDS, test}. Tests: test/g-collab.smoke.js
 *   GCO-04, test/i-phrase.smoke.js. */
"use strict";
const RecoveryPhrase = (() => {
  const WORDS = "abandon ability able about above absent absorb abstract absurd abuse access accident account accuse achieve acid acoustic acquire across act action actor actress actual adapt add addict address adjust admit adult advance advice aerobic affair afford afraid again age agent agree ahead aim air airport aisle alarm album alcohol alert alien all alley allow almost alone alpha already also alter always amateur amazing among amount amused analyst anchor ancient anger angle angry animal ankle announce annual another answer antenna antique anxiety any apart apology appear apple approve april arch arctic area arena argue arm armed armor army around arrange arrest arrive arrow art artefact artist artwork ask aspect assault asset assist assume asthma athlete atom attack attend attitude attract auction audit august aunt author auto autumn average avocado avoid awake aware away awesome awful awkward axis baby bachelor bacon badge bag balance balcony ball bamboo banana banner bar barely bargain barrel base basic basket battle beach bean beauty because become beef before begin behave behind believe below belt bench benefit best betray better between beyond bicycle bid bike bind biology bird birth bitter black blade blame blanket blast bleak bless blind blood blossom blouse blue blur blush board boat body boil bomb bone bonus book boost border boring borrow boss bottom bounce box boy bracket brain brand brass brave bread breeze brick bridge brief bright bring brisk broccoli broken bronze broom brother brown brush bubble buddy budget buffalo build bulb bulk bullet bundle bunker burden burger burst bus business busy butter buyer buzz cabbage cabin cable cactus cage cake call calm camera camp can canal cancel candy cannon canoe canvas canyon capable capital captain car carbon card cargo carpet carry cart case cash casino castle casual cat catalog catch category cattle caught cause caution cave ceiling celery cement census century cereal certain chair chalk champion change chaos chapter charge chase chat cheap check cheese chef cherry chest chicken chief child chimney choice choose chronic chuckle chunk churn cigar cinnamon circle citizen city civil claim clap clarify claw clay clean clerk clever click client cliff climb clinic clip clock clog close cloth cloud clown club clump cluster clutch coach coast coconut code coffee coil coin collect color column combine come comfort comic common company concert conduct confirm congress connect consider control convince cook cool copper copy coral core corn correct cost cotton couch country couple course cousin cover coyote crack cradle craft cram crane crash crater crawl crazy cream credit creek crew cricket crime crisp critic crop cross crouch crowd crucial cruel cruise crumble crunch crush cry crystal cube culture cup cupboard curious current curtain curve cushion custom cute cycle dad damage damp dance danger daring dash daughter dawn day deal debate debris decade december decide decline decorate decrease deer defense define defy degree delay deliver demand demise denial dentist deny depart depend deposit depth deputy derive describe desert design desk despair destroy detail detect develop device devote diagram dial diamond diary dice diesel diet differ digital dignity dilemma dinner dinosaur direct dirt disagree discover disease dish dismiss disorder display distance divert divide divorce dizzy doctor document dog doll dolphin domain donate donkey donor door dose double dove draft dragon drama drastic draw dream dress drift drill drink drip drive drop drum dry duck dumb dune during dust dutch duty dwarf dynamic eager eagle early earn earth easily east easy echo ecology economy edge edit educate effort egg eight either elbow elder electric elegant element elephant elevator elite else embark embody embrace emerge emotion employ empower empty enable enact end endless endorse enemy energy enforce engage engine enhance enjoy enlist enough enrich enroll ensure enter entire entry envelope episode equal equip era erase erode erosion error erupt escape essay essence estate eternal ethics evidence evil evoke evolve exact example excess exchange excite exclude excuse execute exercise exhaust exhibit exile exist exit exotic expand expect expire explain expose express extend extra eye eyebrow fabric face faculty fade faint faith fall false fame family famous fan fancy fantasy farm fashion fat fatal father fatigue fault favorite feature february federal fee feed feel female fence festival fetch fever few fiber fiction field figure file film filter final find fine finger finish fire firm first fiscal fish fit fitness fix flag flame flash flat flavor flee flight flip float flock floor flower fluid flush fly foam focus fog foil fold follow food foot force forest forget fork fortune forum forward fossil foster found fox fragile frame frequent fresh friend fringe frog front frost frown frozen fruit fuel fun funny furnace fury future gadget gain galaxy gallery game gap garage garbage garden garlic garment gas gasp gate gather gauge gaze general genius genre gentle genuine gesture ghost giant gift giggle ginger giraffe girl give glad glance glare glass glide glimpse globe gloom glory glove glow glue goat goddess gold good goose gorilla gospel gossip govern gown grab grace grain grant grape grass gravity great green grid grief grit grocery group grow grunt guard guess guide guilt guitar gun gym habit hair half hammer hamster hand happy harbor hard harsh harvest hat have hawk hazard head health heart heavy hedgehog height hello helmet help hen hero hidden high hill hint hip hire history hobby hockey hold hole holiday hollow home honey hood hope horn horror horse hospital host hotel hour hover hub huge human humble humor hundred hungry hunt hurdle hurry hurt husband hybrid ice icon idea identify idle ignore ill illegal illness image imitate immense immune impact impose improve impulse inch include income increase index indicate indoor industry infant inflict inform inhale inherit initial inject injury inmate inner innocent input inquiry insane insect inside inspire install intact interest into invest invite involve iron island isolate issue item ivory jacket jaguar jar jazz jealous jeans jelly jewel job join joke journey joy judge juice jump jungle junior junk just kangaroo keen keep ketchup key kick kid kidney kind kingdom kiss kit kitchen kite kitten kiwi knee knife knock know lab label labor ladder lady lake lamp language laptop large later latin laugh laundry lava law lawn lawsuit layer lazy leader leaf learn leave lecture left leg legal legend leisure lemon lend length lens leopard lesson letter level liar liberty library license life lift light like limb limit link lion liquid list little live lizard load loan lobster local lock logic lonely long loop lottery loud lounge love loyal lucky luggage lumber lunar lunch luxury lyrics machine mad magic magnet maid mail main major make mammal man manage mandate mango mansion manual maple marble march margin marine market marriage mask mass master match material math matrix matter maximum maze meadow mean measure meat mechanic medal media melody melt member memory mention menu mercy merge merit merry mesh message metal method middle midnight milk million mimic mind minimum minor minute miracle mirror misery miss mistake mix mixed mixture mobile model modify mom moment monitor monkey monster month moon moral more morning mosquito mother motion motor mountain mouse move movie much muffin mule multiply muscle museum mushroom music must mutual myself mystery myth naive name napkin narrow nasty nation nature near neck need negative neglect neither nephew nerve nest net network neutral never news next nice night noble noise nominee noodle normal north nose notable note nothing notice novel now nuclear number nurse nut oak obey object oblige obscure observe obtain obvious occur ocean october odor off offer office often oil okay old olive olympic omit once one onion online only open opera opinion oppose option orange orbit orchard order ordinary organ orient original orphan ostrich other outdoor outer output outside oval oven over own owner oxygen oyster ozone pact paddle page pair palace palm panda panel panic panther paper parade parent park parrot party pass patch path patient patrol pattern pause pave payment peace peanut pear peasant pelican pen penalty pencil people pepper perfect permit person pet phone photo phrase physical piano picnic picture piece pig pigeon pill pilot pink pioneer pipe pistol pitch pizza place planet plastic plate play please pledge pluck plug plunge poem poet point polar pole police pond pony pool popular portion position possible post potato pottery poverty powder power practice praise predict prefer prepare present pretty prevent price pride primary print priority prison private prize problem process produce profit program project promote proof property prosper protect proud provide public pudding pull pulp pulse pumpkin punch pupil puppy purchase purity purpose purse push put puzzle pyramid quality quantum quarter question quick quit quiz quote rabbit raccoon race rack radar radio rail rain raise rally ramp ranch random range rapid rare rate rather raven raw razor ready real reason rebel rebuild recall receive recipe record recycle reduce reflect reform refuse region regret regular reject relax release relief rely remain remember remind remove render renew rent reopen repair repeat replace report require rescue resemble resist resource response result retire retreat return reunion reveal review reward rhythm rib ribbon rice rich ride ridge rifle right rigid ring riot ripple risk ritual rival river road roast robot robust rocket romance roof rookie room rose rotate rough round route royal rubber rude rug rule run runway rural sad saddle sadness safe sail salad salmon salon salt salute same sample sand satisfy satoshi sauce sausage save say scale scan scare scatter scene scheme school science scissors scorpion scout scrap screen script scrub sea search season seat second secret section security seed seek segment select sell seminar senior sense sentence series service session settle setup seven shadow shaft shallow share shed shell sheriff shield shift shine ship shiver shock shoe shoot shop short shoulder shove shrimp shrug shuffle shy sibling sick side siege sight sign silent silk silly silver similar simple since sing siren sister situate six size skate sketch ski skill skin skirt skull slab slam sleep slender slice slide slight slim slogan slot slow slush small smart smile smoke smooth snack snake snap sniff snow soap soccer social sock soda soft solar soldier solid solution solve someone song soon sorry sort soul sound soup source south space spare spatial spawn speak special speed spell spend sphere spice spider spike spin spirit split spoil sponsor spoon sport spot spray spread spring spy square squeeze squirrel stable stadium staff stage stairs stamp stand start state stay steak steel stem step stereo stick still sting stock stomach stone stool story stove strategy street strike strong struggle student stuff stumble style subject submit subway success such sudden suffer sugar suggest suit summer sun sunny sunset super supply supreme sure surface surge surprise surround survey suspect sustain swallow swamp swap swarm swear sweet swift swim swing switch sword symbol symptom syrup system table tackle tag tail talent talk tank tape target task taste tattoo taxi teach team tell ten tenant tennis tent term test text thank that theme then theory there they thing this thought three thrive throw thumb thunder ticket tide tiger tilt timber time tiny tip tired tissue title toast tobacco today toddler toe together toilet token tomato tomorrow tone tongue tonight tool tooth top topic topple torch tornado tortoise toss total tourist toward tower town toy track trade traffic tragic train transfer trap trash travel tray treat tree trend trial tribe trick trigger trim trip trophy trouble truck true truly trumpet trust truth try tube tuition tumble tuna tunnel turkey turn turtle twelve twenty twice twin twist two type typical ugly umbrella unable unaware uncle uncover under undo unfair unfold unhappy uniform unique unit universe unknown unlock until unusual unveil update upgrade uphold upon upper upset urban urge usage use used useful useless usual utility vacant vacuum vague valid valley valve van vanish vapor various vast vault vehicle velvet vendor venture venue verb verify version very vessel veteran viable vibrant vicious victory video view village vintage violin virtual virus visa visit visual vital vivid vocal voice void volcano volume vote voyage wage wagon wait walk wall walnut want warfare warm warrior wash wasp waste water wave way wealth weapon wear weasel weather web wedding weekend weird welcome west wet whale what wheat wheel when where whip whisper wide width wife wild will win window wine wing wink winner winter wire wisdom wise wish witness wolf woman wonder wood wool word work world worry worth wrap wreck wrestle wrist write wrong yard year yellow you young youth zebra zero zone zoo".split(" ");
  const W = { test: {}, WORDS };
  const T = (k, fb, v) => LX("rp." + k, fb, v);
  const IDX = new Map(WORDS.map((w, i) => [w, i])); const PRE = new Map(WORDS.map((w, i) => [w.slice(0, 4), i]));
  const subtle = () => globalThis.crypto.subtle;
  const err = (code, msg) => Object.assign(new Error(msg), { code });
  /** 16 bytes → the 12 words (11 bits each: the 128 bits, then the first 4 bits of their SHA-256). */
  async function bytesToWords(u) {
    if (!(u instanceof Uint8Array) || u.length !== 16) throw err("bad_len", "16 bytes expected");
    const h = new Uint8Array(await subtle().digest("SHA-256", u)); let bits = "";
    u.forEach(b => { bits += b.toString(2).padStart(8, "0"); }); bits += h[0].toString(2).padStart(8, "0").slice(0, 4);
    return bits.match(/.{11}/g).map(b => WORDS[parseInt(b, 2)]);
  }
  /** Typed words → their indices (full words or their first four letters), or a coded error naming the first unknown word. */
  function indices(text) {
    const ws = String(text || "").toLowerCase().normalize("NFKD").replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
    if (ws.length !== 12) throw err("bad_len", T("badLen", "A recovery phrase has 12 words."));
    return ws.map(w => { const i = IDX.has(w) ? IDX.get(w) : w.length >= 4 && PRE.has(w.slice(0, 4)) && WORDS[PRE.get(w.slice(0, 4))].startsWith(w) ? PRE.get(w.slice(0, 4)) : -1; if (i < 0) throw err("bad_word", T("badWord", "“{word}” is not a recovery word.", { word: w })); return i; });
  }
  /** The 12 words → the 16 bytes they encode (the checksum must match). */
  async function wordsToBytes(text) {
    const bits = indices(text).map(i => i.toString(2).padStart(11, "0")).join("");
    const u = new Uint8Array(bits.slice(0, 128).match(/.{8}/g).map(b => parseInt(b, 2)));
    const h = new Uint8Array(await subtle().digest("SHA-256", u));
    if (h[0].toString(2).padStart(8, "0").slice(0, 4) !== bits.slice(128)) throw err("bad_sum", T("badSum", "One of the words is wrong or out of order."));
    return u;
  }
  /** The canonical form used as the sync passphrase: the full words, lower case, single spaces. */
  const normalise = text => indices(text).map(i => WORDS[i]).join(" ");
  async function newPhrase() { const u = new Uint8Array(16); globalThis.crypto.getRandomValues(u); return (await bytesToWords(u)).join(" "); }

  /* ---------- phrase sign-in (wave G; off by default, revocable, follows a changed phrase) ---------- */
  /** The sign-in token the 12 words derive: "trp_" + base64url of HKDF-SHA256(their 16 bytes, info "trellis-recovery-signin-v1"). */
  async function signInToken(text) {
    const base = await subtle().importKey("raw", await wordsToBytes(text), "HKDF", false, ["deriveBits"]);
    const bits = await subtle().deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: new TextEncoder().encode("trellis-recovery-signin-v1") }, base, 256);
    return "trp_" + btoa(String.fromCharCode(...new Uint8Array(bits))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); // base64url
  }
  /** A pasted text → {url, words}: a "join line" holds the server address and the 12 words; plain words give url "". */
  const splitJoin = text => { const m = String(text || "").match(/https?:\/\/[^\s]+/i); return { url: m ? m[0].replace(/\/+$/, "") : "", words: m ? String(text).replace(m[0], " ") : String(text || "") }; };
  const meta = () => TrellisStorage.meta;
  /** The web page's Trellis Sync server when it is the sync provider with an address and a token, else null. */
  const webServer = () => { const c = meta().get("sync", {}) || {}; const w = meta().get("w5dServer", {}) || {}; return c.provider === "selfhosted-web" && w.url && w.token ? { url: String(w.url).replace(/\/+$/, ""), token: w.token } : null; };
  /** Fetch path on server url with bearer token → {status, json} (status 0 when unreachable). */
  async function call(url, token, method, path, body) {
    try { const r = await fetch(url + path, { method, headers: Object.assign({ Authorization: "Bearer " + token }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await r.json(); } catch (e) { j = null; } return { status: r.status, json: j }; } catch (e) { return { status: 0, json: null }; }
  }
  const refresh = () => pxRefresh(); // js/sync/sync-settings.js (start-up), like pxEncRun, pxRunSync and SyncEnc below
  /* The server's phrase sign-in state for Settings → Sync (GET /v1/recovery): st {set, createdAt, via} or {err: status}. */
  const R = { st: null, at: 0, busy: false };
  /** Ask the web page's sync server whether phrase sign-in is on, then redraw Settings. */
  async function refreshStatus() {
    const srv = webServer(); if (!srv) { R.st = null; return null; }
    R.busy = true; const r = await call(srv.url, srv.token, "GET", "/v1/recovery"); R.busy = false;
    R.st = r.status === 200 && r.json ? r.json : { err: r.status }; R.at = Date.now(); W.test.status = R.st; refresh(); return R.st;
  }
  /** Whether the words give this device's current sync key (its salt and iteration count, SyncEnc.ring): the words phrase
   * sign-in registers must be the ones the encryption uses. False while locked or off. */
  async function matches(p) {
    const ring = SyncEnc.ring; if (!ring.on || !ring.hasKey()) return false;
    try { return (await TrellisSync.exportKey(await TrellisSync.deriveKey(p, ring.salt, ring.kdf))) === (await TrellisSync.exportKey(ring.getKey(ring.salt))); } catch (e) { return false; }
  }
  /** Remember (device meta rpSignin) the encryption salt the registered words open, so a later key change can be noticed. */
  const markSignin = () => { const s = SyncEnc.state(); meta().set("rpSignin", { salt: s.salt || null, at: Date.now() }); };
  /** Register the phrase's sign-in token with the web page's sync server (PUT /v1/recovery, replacing an older one) →
   * {ok, status, code}. Only ever called after the person turned phrase sign-in on. */
  async function register(phrase) {
    const srv = webServer(); if (!srv) return { ok: false, status: -1 };
    const r = await call(srv.url, srv.token, "PUT", "/v1/recovery", { token: await signInToken(phrase) });
    W.test.registered = r.status; const ok = r.status === 200 || r.status === 201;
    if (ok) markSignin(); refreshStatus();
    return { ok, status: r.status, code: r.json && r.json.code };
  }
  /** Why a registration failed, in words: a device signed in with the words can't register (only the library's token can). */
  const regWhy = r => (r.code === "recovery_self" ? T("regSelf", "This device signed in with the recovery phrase, so it can't change which words sign in. Do it on a device set up with the server's token.") : T("regFailShort", "The sync server didn't take the phrase sign-in ({status}).", { status: r.status || "offline" }));
  /** Register after a confirm or restore form with the switch turned on; a failure is a toast (encryption is already done). */
  const registerFromForm = async p => { const r = await register(p); if (!r.ok) toast(regWhy(r) + " " + T("regFailEnc", "Encryption is on; a new device needs the address and token.")); };
  /** Stop the phrase sign-in on the web page's sync server (after the confirmation dialog). */
  async function unregister() {
    const srv = webServer(); if (!srv) return;
    const r = await call(srv.url, srv.token, "DELETE", "/v1/recovery"); W.test.unregistered = r.status;
    if (r.status === 200) meta().set("rpSignin", null);
    const gone = r.status === 200 && r.json && Array.isArray(r.json.devices) ? r.json.devices.length : 0; W.test.removedDevices = gone;
    toast(r.status === 200 ? T("regOff", "Phrase sign-in is off on this server.") + (gone ? " " + LX("dev.rpOffRemoved", "Devices removed: {n}.", { n: gone }) : "") : T("regOffFail", "Could not turn phrase sign-in off ({status}).", { status: r.status || "offline" }));
    refreshStatus(); if (gone && ACT["dv-refresh"]) ACT["dv-refresh"](); // Settings → Sync → Devices lists them as removed
  }
  /** The "let these words sign in" switch of the confirm and restore forms (only with the web page's sync server set up).
   * Off by default: nothing registers a sign-in token unless the person turns it on. */
  const regBox = () => (webServer() ? `<label class="switch"><input type="checkbox" name="signin"><span>${esc(T("regOn", "Let these words sign in to this sync server on a new device"))}<div class="sub">${esc(T("regOnSub", "Anyone with the 12 words and the server address can then open and change this library. You can turn it off in Settings → Sync."))}</div></span></label>` : "");
  /** An ISO time → a short local date ("" when it isn't one). */
  const when = iso => { const d = Date.parse(iso || ""); return isNaN(d) ? "" : new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); };
  /** Settings → Sync, the web sync server's phrase sign-in: its state from the server (On since <date> / Off), Turn on… /
   * Turn off, a warning when the encryption key changed since the words were registered, and what a device signed in with
   * the words may do. Fetches the state when it is unknown or over a minute old. */
  function settingsHTML() {
    if (!webServer()) return "";
    if (!R.busy && (!R.st || Date.now() - R.at > 60000)) refreshStatus();
    const st = R.st; const enc = SyncEnc.state(); const self = st && st.via === "recovery";
    const chip = (cls, txt) => `<span class="chip ${cls}">${esc(txt)}</span>`;
    let state, body = "", btn = "";
    if (!st) state = chip("", T("checking", "Checking…"));
    else if (st.err) { state = chip("warnchip", T("unknown", "Unknown")); body = st.err === 401 ? T("stateGone", "This device's sign-in to the sync server no longer works (401).") : T("stateErr", "Couldn't check phrase sign-in ({status}).", { status: st.err || "offline" }); btn = `<button type="button" class="btn sm" data-act="rp-status">${esc(T("recheck", "Check again"))}</button>`; }
    else if (st.set) {
      state = chip("on", st.createdAt ? T("stateOnSince", "On since {date}", { date: when(st.createdAt) }) : T("stateOn", "On"));
      body = T("onHelp", "Anyone with your 12 words and this server's address can open and change this library.");
      const rs = meta().get("rpSignin", null);
      if (rs && rs.salt && enc.on && enc.salt && rs.salt !== enc.salt) body += " " + (self ? T("staleSelf", "The encryption key changed since these words were set up, so they may no longer open your data. Update phrase sign-in on a device set up with the server's token.") : T("stale", "The encryption key changed since these words were set up, so they may no longer open your data. Update phrase sign-in with your current recovery phrase, or turn it off."));
      if (self) body += " " + T("selfNote", "This device signed in with the words.");
      btn = (!self && enc.unlocked ? `<button type="button" class="btn sm" data-act="rp-open" data-v="regon">${esc(T("regUpdate", "Update phrase sign-in…"))}</button>` : "") + `<button type="button" class="btn sm" data-act="px-rp-off">${esc(T("regStop", "Turn off phrase sign-in"))}</button>`;
    } else {
      state = chip("", T("stateOff", "Off"));
      body = T("offHelp", "Only devices set up with this server's token can sign in.") + (enc.unlocked ? "" : " " + T("offLocked", "Unlock sync encryption with your recovery phrase to turn phrase sign-in on."));
      if (enc.unlocked && !self) btn = `<button type="button" class="btn sm" data-act="rp-open" data-v="regon">${esc(T("regStart", "Turn on phrase sign-in…"))}</button>`;
    }
    return `<div class="px-rp-signin" data-rp-state="${!st ? "checking" : st.err ? "error" : st.set ? "on" : "off"}"><div class="lbl">${esc(T("regTitle", "Phrase sign-in"))} ${state}</div>${body ? `<p class="muted px-note">${esc(body)}</p>` : ""}${btn ? `<div class="fl-inline">${btn}</div>` : ""}</div>`;
  }

  /* ---------- the dialog (Settings → Sync → encryption) ---------- */
  // mode "": turn encryption on / restore / sign in; "change": a new phrase replaces the current one (key rotation)
  const D = { phrase: "", step: "", err: "", mode: "" };
  const grid = p => `<ol class="rp-grid">${p.split(" ").map(w => `<li><span class="mono">${esc(w)}</span></li>`).join("")}</ol>`;
  const btns = (...b) => `<div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.cancel", "Cancel"))}</button>${b.join("")}</div>`;
  const errP = () => (D.err ? `<p class="afa-err" role="alert">${esc(D.err)}</p>` : "");
  /** The textarea the 12 words are typed into. */
  const wordsIn = () => `<textarea class="ctl mono rp-in" name="words" rows="3" autocapitalize="none" autocorrect="off" spellcheck="false" required aria-label="${esc(T("title", "Your recovery phrase"))}"></textarea>`;
  /** The "remember on this device" switch of the forms that unlock. */
  const rememberBox = () => `<label class="switch"><input type="checkbox" name="remember"><span>${esc(pxT("enc.remember"))}<div class="sub">${esc(pxT("enc.rememberWarn"))}</div></span></label>`;
  /** Draw the recovery phrase dialog for the current step: the 12 words to write down, the form to type them back
   * (confirm) or to restore or sign in with them, turning phrase sign-in on or off, and the steps of changing the phrase,
   * with the current error; reuses the open dialog when there is one. */
  function draw() {
    let h;
    const srv = webServer(); const ch = D.mode === "change";
    if (D.step === "signin") h = `<form class="stack" data-form="rp-signin" autocomplete="off"><h2>${esc(T("signin", "Sign in with a recovery phrase"))}</h2><p class="muted">${esc(T("signinHelp", "Type your sync server's address and your 12 words, or paste the line with both."))}</p><label>${esc(LX("w5d.srvUrl", "Server address"))}<input class="ctl" type="url" name="url" value="${esc(D.url || "")}" placeholder="https://sync.example.com" spellcheck="false"></label>${wordsIn()}${rememberBox()}${errP()}${btns(`<button class="btn primary">${esc(T("signinGo", "Sign in"))}</button>`)}</form>`;
    else if (D.step === "show") h = `<h2>${esc(ch ? T("changeTitle", "Your new recovery phrase") : T("title", "Your recovery phrase"))}</h2><p>${esc(ch ? T("changeHelp", "Write these 12 new words down in order. Once you confirm them, your sync data is encrypted with them and the old words stop opening new data and stop signing in.") : T("showHelp", "Write these 12 words down in order and keep them safe. They are shown only once and open your encrypted sync data on any device."))}</p>${ch && typeof TrellisDevices === "object" && TrellisDevices.active() ? `<p class="muted" data-dv-rotwarn>${esc(LX("dev.rotWarn", "Your other devices will be signed out of the sync server and need to be added again (Settings → Sync → Devices). This device stays signed in."))}</p>` : ""}${grid(D.phrase)}${srv && !ch ? `<p class="muted">${esc(T("joinHelp", "On a new device: Settings → Sync → Sign in with a recovery phrase, with this server's address:"))} <span class="mono">${esc(srv.url)}</span></p>` : ""}${btns(`<button type="button" class="btn primary" data-act="rp-next">${esc(T("written", "I've written it down"))}</button>`)}`;
    else if (D.step === "regon") h = `<form class="stack" data-form="rp-regon" autocomplete="off"><h2>${esc(T("regStartTitle", "Turn on phrase sign-in"))}</h2><p class="muted">${esc(T("regStartHelp", "Type the recovery phrase your sync encryption uses. Anyone with these 12 words and this server's address can then open and change this library from a new device. You can turn it off here at any time."))}</p>${wordsIn()}${errP()}${btns(`<button class="btn primary">${esc(T("regStartGo", "Turn on phrase sign-in"))}</button>`)}</form>`;
    else if (D.step === "off") h = `<h2>${esc(T("offTitle", "Turn off phrase sign-in?"))}</h2><p>${esc(T("offConfirm", "Your 12 words will no longer sign in to this server. Devices that signed in with the words lose access at once, with any tokens or links they made. Your encryption and your recovery phrase stay as they are."))}</p>${offDevices()}${R.st && R.st.via === "recovery" ? `<p class="afa-err">${esc(T("offSelf", "This device signed in with the words, so it loses access too."))}</p>` : ""}${btns(`<button type="button" class="btn danger" data-act="rp-off-go">${esc(T("regStop", "Turn off phrase sign-in"))}</button>`)}`;
    else if (D.step === "working") h = `<h2>${esc(T("changeTitle", "Your new recovery phrase"))}</h2><p role="status">${esc(T("changeWorking", "Changing your recovery phrase…"))}</p>`;
    else if (D.step === "change-fail") h = `<h2>${esc(T("changeFailTitle", "Phrase sign-in not updated"))}</h2><p class="afa-err" role="alert">${esc(D.err)}</p><p>${esc(T("changeFailHelp", "Your sync encryption already uses the new phrase, so the old words can't open new data. Until phrase sign-in is updated, the old words still sign in to the server: try again, or turn phrase sign-in off."))}</p><div class="row-btns"><button type="button" class="btn" data-act="close-modal">${esc(LX("common.close", "Close"))}</button><button type="button" class="btn danger" data-act="rp-off-go">${esc(T("regStop", "Turn off phrase sign-in"))}</button><button type="button" class="btn primary" data-act="rp-retry">${esc(T("retry", "Try again"))}</button></div>`;
    else h = `<form class="stack" data-form="rp-${D.step}" autocomplete="off"><h2>${esc(ch ? T("changeTitle", "Your new recovery phrase") : D.step === "confirm" ? T("title", "Your recovery phrase") : T("restore", "Use your recovery phrase"))}</h2><p class="muted">${esc(T("restoreHelp", "Type your 12 words. The first four letters of each are enough."))}</p>${wordsIn()}${ch ? "" : rememberBox() + regBox()}${errP()}${btns(`<button class="btn primary">${esc(ch ? T("changeGo", "Change recovery phrase") : D.step === "confirm" ? pxT("enc.turnOn") : pxT("enc.unlock"))}</button>`)}</form>`;
    const box = document.querySelector("#modalWrap .rp-dlg"); if (box) box.innerHTML = h; else openModal(`<div class="rp-dlg">${h}</div>`);
    const i = document.querySelector("#modalWrap .rp-in"); if (i) i.focus();
  }
  /** The address the sign-in form starts with: the saved web server's, else this page's own when it is served over http(s)
   * (the sync server serving the app), else empty. */
  const defaultUrl = () => { const w = meta().get("w5dServer", {}) || {}; return w.url || (/^https?:$/.test(location.protocol) ? location.origin : ""); };
  /** The turn-off confirmation's device paragraphs: the devices the words added (GET /v1/recovery devices; the server
   * removes them with the sign-in, k-data), listed by name, and that devices added by approval keep their own keys. */
  function offDevices() {
    const list = (R.st && Array.isArray(R.st.devices) ? R.st.devices : []).map(d => String(d.name || LX("dev.unnamed", "Device")));
    const words = list.length ? `<p data-rp-off-devices="${list.length}">${esc(LX("dev.rpOffRemoves", "These devices were added with the recovery words and will be removed too:"))}</p><ul class="rp-off-list">${list.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : "";
    return words + `<p class="muted">${esc(LX("dev.rpOffKeeps", "Devices added by approval on another device keep their own keys (Settings → Sync → Devices)."))}</p>`;
  }
  /** Open the recovery phrase dialog: "new" makes a fresh phrase and shows it, "restore" asks for one, "signin" asks for a
   * server address and the words (a new device), "regon" turns phrase sign-in on (or updates it) with the current words,
   * "off" confirms turning it off, "change" makes a new phrase to replace the current one. */
  async function open(kind) {
    D.err = ""; D.mode = kind === "change" ? "change" : ""; D.phrase = kind === "new" || kind === "change" ? await newPhrase() : "";
    D.step = kind === "new" || kind === "change" ? "show" : ["signin", "regon", "off"].includes(kind) ? kind : "restore"; D.url = kind === "signin" ? defaultUrl() : "";
    if (D.step === "off") await refreshStatus(); // the devices the words added, for the confirmation's list
    W.test.phrase = D.phrase; draw();
  }
  ACT["rp-next"] = () => { D.step = "confirm"; D.err = ""; draw(); };
  ACT["form:rp-confirm"] = f => {
    let p; try { p = normalise(f.words.value); } catch (e) { D.err = e.message; draw(); return; }
    if (p !== D.phrase) { D.err = T("mismatch", "That isn't the phrase shown."); draw(); return; }
    if (D.mode === "change") { change(p); return; }
    const rem = f.remember.checked; const reg = !!(f.signin && f.signin.checked); D.phrase = ""; W.test.phrase = ""; closeModal();
    pxEncRun(p, derive => SyncEnc.enable(p, { remember: rem, derive, phrase: true })).then(() => (reg && SyncEnc.state().unlocked ? registerFromForm(p) : null)); W.test.enabled = true;
  };
  ACT["form:rp-restore"] = async f => {
    const raw = f.words.value; const rem = f.remember.checked; let p;
    try { await wordsToBytes(raw); p = normalise(raw); } catch (e) { D.err = e.message; draw(); return; }
    // encryption still off on this device (a fresh device: FULL-ANYTYPE bug 2): the phrase turns it on, and the sync that
    // follows opens the sealed data with it; already on: it unlocks
    const on = SyncEnc.state().on; const reg = !!(f.signin && f.signin.checked);
    closeModal(); pxEncRun(p, derive => (on ? SyncEnc.unlock(p, { remember: rem, derive, phrase: true }) : SyncEnc.enable(p, { remember: rem, derive, phrase: true }))).then(() => (reg && SyncEnc.state().unlocked ? registerFromForm(p) : null)); W.test.restored = true;
  };
  /* A new device: address + words → the sign-in token, checked with the server; then the web provider is set up with it
     and the phrase opens the sealed library (the same path as a restore). */
  ACT["form:rp-signin"] = async f => {
    const j = splitJoin(f.words.value); const url = String(j.url || f.url.value || "").trim().replace(/\/+$/, ""); const rem = f.remember.checked; let p, tok;
    D.url = url;
    try { await wordsToBytes(j.words); p = normalise(j.words); tok = await signInToken(p); } catch (e) { D.err = e.message; draw(); return; }
    const bad = !url ? LX("w5d.needUrl", "Enter your sync server address first.") : typeof W5D === "object" && W5D.checkSyncUrl ? W5D.checkSyncUrl(url, !!(meta().get("w5dServer", {}) || {}).allowInsecure) : "";
    if (bad) { D.err = bad; draw(); return; }
    const r = await call(url, tok, "GET", "/v1/recovery"); W.test.signin = r.status;
    if (r.status !== 200) { D.err = r.status === 0 ? T("signinOff", "That server can't be reached.") : r.status === 401 ? T("signinNo", "These words don't sign in to that server. On your first device, turn on phrase sign-in in Settings → Sync.") : T("signinErr", "The server answered {status}.", { status: r.status }); draw(); return; }
    meta().set("w5dServer", Object.assign({}, meta().get("w5dServer", {}) || {}, { url, token: tok })); meta().patch("sync", { provider: "selfhosted-web" });
    closeModal(); pxEncRun(p, derive => SyncEnc.enable(p, { remember: rem, derive, phrase: true })).then(() => { if (SyncEnc.state().unlocked) { markSignin(); spacesBack(); } W.test.signedIn = true; });
  };
  /* WS4 G10: once the sealed personal library is here, the device re-joins the shared spaces it lists (settings spaceAccounts,
     js/spaces/space-accounts.js): now, and after each sync of this session until the record has arrived. */
  function spacesBack() {
    let done = false;
    const go = () => { if (done || !S.settings.spaceAccounts || typeof TrellisSpaces !== "object" || !TrellisSpaces.accounts) return; done = true; TrellisSpaces.accounts().then(a => a.restore()).catch(() => { done = false; }); };
    go(); Hooks.on("sync:after", c => { Promise.resolve(c && c.result).then(go, () => {}); });
  }
  /* Turn phrase sign-in on (or point it at the current words after a key change): the words must open this device's key. */
  ACT["form:rp-regon"] = async f => {
    let p; try { p = normalise(f.words.value); } catch (e) { D.err = e.message; draw(); return; }
    if (!(await matches(p))) { D.err = T("regNoMatch", "These words don't open this library's encryption. Type the recovery phrase your sync encryption uses."); draw(); return; }
    const r = await register(p); if (!r.ok) { D.err = regWhy(r); draw(); return; }
    closeModal(); toast(T("regDone", "Phrase sign-in is on: your 12 words and this server's address now open this library on a new device."));
  };
  /** Change recovery phrase, after the new words were typed back: rotate the sync key to them (SyncEnc.rotate), point
   * phrase sign-in at them (when it is on) and sync, so the old words neither open new data nor sign in. */
  async function change(p) {
    D.step = "working"; D.err = ""; draw();
    try { await SyncEnc.rotate(p, { phrase: true }); } catch (e) { D.step = "confirm"; D.err = (e && e.message) || String(e); draw(); return; }
    W.test.rotated = true; refresh();
    D.sync = pxRunSync(false); // the next copy is sealed with the new key
    await pointSignin(p);
  }
  /** After a phrase change: when phrase sign-in is on, replace its token with the new words' (PUT); on failure keep the
   * dialog (and the new phrase, in memory only) open with Try again; on success close it and sync. */
  async function pointSignin(p) {
    const srv = webServer(); let on = false, fail = null;
    if (srv) {
      const g = await call(srv.url, srv.token, "GET", "/v1/recovery");
      if (g.status !== 200) fail = { status: g.status }; else on = !!(g.json && g.json.set);
      if (on) { const r = await register(p); if (!r.ok) fail = r; }
    }
    if (fail) { D.step = "change-fail"; D.err = regWhy(fail); draw(); W.test.changeFail = fail.status; return; }
    D.phrase = ""; W.test.phrase = ""; closeModal();
    toast(on ? T("changeDoneSignin", "Recovery phrase changed. The old words no longer open new data or sign in.") : T("changeDone", "Recovery phrase changed. The old words no longer open new data."));
    await D.sync;
    W.test.changed = (W.test.changed || 0) + 1;
  }
  ACT["rp-retry"] = () => { if (!D.phrase) { closeModal(); return; } D.step = "working"; draw(); pointSignin(D.phrase); };
  ACT["rp-off-go"] = () => { D.phrase = ""; W.test.phrase = ""; closeModal(); unregister(); };
  ACT["rp-status"] = () => { R.st = null; refreshStatus(); };
  addStyle(`.rp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:6px 14px;padding-left:28px;margin:10px 0;font-size:16px}.rp-grid li{padding:2px 0}.rp-in{font-size:15px}.px-rp-signin{margin:8px 0}.px-rp-signin .lbl{font-weight:600}`);
  return Object.assign(W, { bytesToWords, wordsToBytes, normalise, newPhrase, signInToken, splitJoin, open, settingsHTML, refreshStatus });
})();
globalThis.RecoveryPhrase = RecoveryPhrase; // read as globalThis.RecoveryPhrase by the start-up stub that loads this file
