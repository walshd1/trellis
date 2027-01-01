# Assumed breach: limiting what a break-in can take

Status: **stages 1 to 6 are built**; the desktop part of stage 6 covers the WebDAV password and the AI key, not every secret (January 2027). Section 1 describes
the state before them. [SECURITY-MODEL.md](SECURITY-MODEL.md) describes how Trellis
keeps people out. This page starts from the opposite question: someone is already in. How much can they take, how far can
they get, and how soon does the owner know?

## 1. What a break-in gives today

Read from the code in January 2027. "Limits it" is what exists already.

| The thief has | They can | Limits it today | The gap |
| --- | --- | --- | --- |
| **A. An API, MCP or calendar secret** | Read all it covers, at up to 600 requests a minute from one address; a read token that is not limited to projects may take the whole library in one request (`GET /v1/data`) | Scopes, a project list, an expiry if one was chosen, revocation; an encrypted library shows the server only sealed data | No expiry unless chosen. Nobody is told when a secret is made or used from a new network. Ordinary reads are not in the audit log |
| **B. A device's or the library's credential** | Read and change the whole library, make more secrets | The device key proof (section 5h of the security model) once a device is bound; remote removal; notices of device changes | The library token itself is bearer-only unless the policy is `all`. A full copy looks the same as a normal first sync |
| **C. Script running in the page** | Read everything on screen and in memory, the desktop keychain entries the page may ask for, and send it to any address | Input never runs as code; Trusted Types; the desktop shell sends requests only to hosts the person approved | In a browser `connect-src` and `img-src` allow every host. On the desktop `img-src` allows any https host, so an image address can carry data out |
| **D. The server or its disk** | Unencrypted libraries, every stored integration credential, the hashes of tokens | End-to-end encryption (the default for a remote server); sealed credentials; a locked-down container | The key that opens the sealed credentials (`_imap.key`) is in the same folder and in every backup. Backups are not encrypted by the backup tool. Outgoing traffic is open in the Helm chart |
| **E. An unlocked or stolen device** | What is on it | App lock, OS disk encryption, erase on removal | The owner has to find and use several screens to cut everything off |

## 2. Principles

1. **Tell the owner early.** Most of the damage comes from nobody noticing. Detection comes first because it also shows
   whether the later limits are set right.
2. **Each secret opens little, for a limited time.** One stolen secret should not be worth a whole library.
3. **Data leaves only to known places.** The same rule as known senders, turned round.
4. **One action cuts it off.**
5. **Never lock the owner out or lose data.** A limit may slow or pause reading. It never deletes, and it never stops a
   device of the owner from saving.
6. **Say what it does not stop.** Every stage has an honest limit below.

## 3. The stages

### Stage 1: notice

- **A reading ledger.** For each secret the server counts, per day and for the busiest hour: requests and bytes read, full
  copies taken, and the coarse network (/24 or /48) they came from. Counts only, never titles or content; kept 30 days.
- **Notices on the owner's devices**, through the existing device activity log and push: a new API, MCP, calendar or
  capture secret was made; a secret was used from a network it has not used before; a secret took a full copy of the
  library; a secret read far more than its usual.
- The same events go to the audit log and to a metric an operator can alert on.
- **Honest limit:** a thief on the owner's own network looks normal. A phone changes networks all day, so devices get no
  "new network" notice, only narrow secrets do.

### Stage 2: limit

- **A reading budget for narrow secrets** (API, MCP, calendar). Past the budget the secret is paused, the owner is asked
  "Was this you?", and one tap resumes it or revokes it. Devices are never paused. The budget is set from the ledger's real
  numbers: 100 MB an hour, or ten times the secret's busiest hour if that is more. Resuming a paused secret lets it read twice
  what it had read, so a backup script that does read all asks once.
- **New secrets expire** after 90 days unless the person picks another time or "never".
- **"Whole library" becomes its own permission.** Today only a project list takes it away. A new read token can list and search what it covers; `GET /v1/data` and a
  full delta need the extra permission, asked for in plain words when the secret is made.
- **Honest limit:** a patient thief stays under the budget. The budget makes a full theft slow enough to be noticed.

### Stage 3: one button, "Cut everything off"

- In Settings → Sync → Devices and from the command line. In one step: revoke every API, MCP, calendar, capture and
  connection secret; end every other session; pause outgoing integrations and webhooks; offer to change the sync key.
  This device stays signed in, and a list shows what was cut so that each can be set up again.
- **Honest limit:** what was already copied stays copied.

### Stage 4: data leaves only to known places

- **Desktop:** images follow the same approved-host rule as requests. This closes the image route out of the page.
- **Browser:** at start the page adds a second content policy that lists only the hosts this person set up (sync server, AI
  provider, calendar, task sources). A browser policy can only be tightened, so script that arrives later cannot widen it
  for that page. Setting up a new host needs a reload.
- **Mobile:** the native request path asks the same list. As built, browser and phone share one switch, off by default,
  because pictures from other web sites in notes stop showing until their host is added.
- **Server:** an optional list of hosts it may contact, applied in the one outgoing fetch (`safe-fetch.js`), and an optional
  egress policy in the Helm chart.
- **Honest limit:** no browser policy stops a page from navigating to an address with data in it, and hostile script could
  edit the stored host list for the next start. In a browser this is a barrier, not a wall. The desktop shell can enforce it
  because the check is outside the page.

### Stage 5: decoys

- **A decoy secret.** The owner (or the server, in its own secrets file and in each backup) keeps a secret that opens
  nothing and that no honest program uses. Any use of it means someone is reading stolen files: the owner and the operator
  are told at once, and the calling address is refused for a day.
- Decoys are labelled as decoys in the owner's own list, so that nobody trips over one by mistake.
- As built, the library's devices and its own key still work from a refused address, so that a decoy tried on the owner's own
  network can't lock the owner out. The server's decoy is a file, because its secrets file holds only hashes.
- **Honest limit:** it catches a thief who tries what they found, not one who only reads.

### Stage 6: a stolen disk or backup opens less

- **The sealing key can live apart from the data** (a file or a mounted secret named in the configuration). Existing
  values are resealed once. The backup tool then leaves the key out and says so.
- **Encrypted backups:** the backup is sealed to a public key. The server holds no key that opens it.
- **The audit log's newest hash can be sent elsewhere** on a schedule, so a thief who owns the server cannot quietly rewrite
  the history.
- **Desktop secrets stay in the shell:** the page asks the shell to send a request with a named secret to the address that secret
  was saved for, and never receives it. Built for the WebDAV password and the AI key (`desktop/src-tauri/src/held_secrets.rs`);
  another address needs a yes in a system dialog. Still readable by the page: the sync server's token and the remembered sync
  keys (the page syncs and encrypts itself), Google, Dropbox and Microsoft sign-ins (a sign-in answer holds the next token), the
  quick-capture token and the tokens of connected tools. In a browser the page reads them all: there is no shell to hold them.
- **Honest limit:** whoever controls the running server process can still use its keys while they are there.

## 4. The tar pit question

A tar pit answers an attacker very slowly to waste their time. It is not recommended as a main defence here:

- Holding slow connections open uses this server's memory and sockets, so an attacker with many connections can turn it
  against the server.
- Attack tools run many connections at once and give up quickly, so it costs them little.
- It hides the signal: a blocked caller with an alert is worth more than a slow one without.

The useful part of the idea is kept: failed sign-ins are already limited, stage 2 pauses bulk reading, and stage 5 refuses
known thieves. If a tar pit is ever added it applies only to callers that used a decoy, with a small fixed number of
connections.

## 5. Order and reasons

Stages 1 to 3 help every installation and touch no existing data format. Stage 4's desktop part is small and closes a real
route, so it can go with stage 1. Stage 5 needs stage 1's notices. Stage 6 changes how operators run the server, so it comes
last and is optional for them.

## 6. How each stage is proved

Every stage gets a test that plays the thief, and that fails without the change:

| Stage | The test |
| --- | --- |
| 1 | A read token takes a full copy from a new network: the owner's device gets the notice, and the ledger holds no content |
| 2 | A token reads past its budget: paused with nothing more returned; the owner's device still saves; resume works |
| 3 | After the button, every old secret is refused and this device still syncs |
| 4 | Script in the page tries to send data by request, image, socket and beacon to an unknown host: none arrives |
| 5 | The decoy secret is used: the alert is sent, the caller refused, and other callers are unaffected |
| 6 | A copy of the data folder or a backup without the key opens no credential |
