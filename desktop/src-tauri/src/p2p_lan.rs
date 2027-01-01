//! Step P7a (docs/P2P-MULTIUSER-PLAN.md 1.2, 1.8; CONTRACT.md "Peer sync"): direct sync between paired devices on the
//! same local network, with no server. Off by default: nothing here runs until the web app calls `p2p_lan_start`
//! (Settings → Sync → "Sync directly between devices (Labs)" → "Local network (apps only)").
//!
//! This side only moves opaque bytes. Framing, the handshake, encryption, pairing, trust and revocation all stay in the
//! web app (lib/peer-proto.js, js/spaces/peer-sync.js, js/spaces/p2p-lan.js), exactly as over WebRTC. Being found on the
//! network proves nothing: a session still needs keys pinned in the signed roster (or the pairing secret).
//!
//! * Discovery: mDNS service `_trellis-p2p._tcp` (the `mdns-sd` crate, MIT OR Apache-2.0, 0.21.7 or later: 0.13 indexed
//!   past the end of a truncated HINFO record, so one ~25-byte packet panicked its thread: red team P2P-08). The instance
//!   and host names are `trellis-<6 random base32>` chosen per start by the web app (no computer or device name: red team
//!   CRY-02); the only TXT entries are `v=1`, `t=<tag>` (an opaque value the web app derives from the current group key,
//!   the day, the instance and its device id, so only devices of the same group can tell who is who) and, while a pairing
//!   code is shown, `p=<pairing tag>` (derived from the code's secret, so only the device holding the code finds it). The
//!   daemon runs in its own thread; the release profile unwinds (Cargo.toml), so a panic there ends that thread, not the
//!   app, and discovery reports itself down. Its record cache is bounded by restarting the browse every 10 minutes and
//!   whenever more than 300 events arrive in a minute (stop_browse drops the type's cached records).
//! * Listener: TCP on a random port, bound only between `p2p_lan_start` and `p2p_lan_stop` (the accept thread drops
//!   the socket when stopped). Only connections from the local network are taken (red team P2P-03: a computer with a
//!   public address would otherwise be reachable from the internet): a private or link-local address, or (owner
//!   decision, plan "P8 / S11 status" option b) a host address inside the IPv4 subnet of one of this computer's own
//!   interfaces, so offices that give machines public addresses work too. That subnet list (`own_subnets`: no loopback,
//!   no point-to-point link, no VPN / overlay / virtual adapter by name (`is_virtual`: Tailscale, WireGuard, wintun,
//!   OpenVPN TAP, ZeroTier, utun, Hyper-V …), no interface with a CGNAT 100.64/10 address, masks /8 to /30 only; never
//!   the network, broadcast, multicast, CGNAT or 0.0.0.0 address) is read
//!   at each start and again when older than 30 s at a check, so it follows the interfaces. At most 8 live inbound connections
//!   at once, 2 per remote address, 30 accepted a minute (closed ones free their slot: P2P-10); an inbound connection that
//!   sends nothing within 10 s is closed. The accept thread blocks; stop wakes it with a loopback connection. Every page
//!   load of the main window stops everything (lib.rs on_page_load: P2P-09), so a reload never leaves it listening.
//!   mDNS runs on IPv4 interfaces only (P2P-04: IPv6 announcements could carry addresses derived from the hardware
//!   address, and no IPv6 link-local address can be dialled here anyway).
//! * Connecting: `p2p_connect(handle)` takes only a handle that discovery returned; there is no host or port parameter
//!   (red team SUP-04 / NAT-01: the bridge is no SSRF primitive). A resolved address must pass the same rule as an
//!   inbound source (`Lan::addr_ok`: IPv4 10/8, 172.16/12, 192.168/16, 169.254/16, IPv6 fc00::/7, or an own-subnet IPv4
//!   host address), checked when discovered and again when dialled, and the port at least 1024. A handle keeps
//!   the address it was first seen at; a later announcement of the same name only adds candidates (at most 4), tried
//!   after it, and an address that fails moves to the back (P2P-11: a forged announcement cannot move a known device).
//! * Caps and backpressure: 256 KB per send, 1 MB queued to send per connection (`busy` past it: the caller retries),
//!   1 MB received but not yet read per connection (the reader stops reading, so TCP slows the peer down), 256 KB per
//!   read, 16 connections, 64 discovered services (when full, the one heard from longest ago makes room: P2P-05, so a
//!   burst of fake announcements cannot freeze discovery for good). A peer that does not read for 20 s is disconnected.
//!
//! Commands (the Capacitor plugin `TrellisP2P` of step P7b must answer the same shapes, see the plan's "P7b status"):
//!   p2p_lan_start {inst, tag, ptag?} → {port}   p2p_lan_stop → null   p2p_discover → {peers: [{handle, inst, tag, ptag}], mdns}
//!   p2p_connect {handle} → {conn}           p2p_accept → {conns: [id]}   p2p_send {conn, data: base64} → {queued}
//!   p2p_recv {conn} → {data: base64, closed}                             p2p_close {conn} → null
//! Event `p2p-lan` (no payload): something changed (a connection, data, a discovered service); the web app also polls.

use crate::LockExt; // poison-tolerant locking (TOOL-19)
use serde::Serialize;
use std::collections::{HashMap, VecDeque};
use std::io::{ErrorKind, Read, Write};
use std::net::{IpAddr, Ipv4Addr, Shutdown, SocketAddr, TcpListener, TcpStream};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const SERVICE: &str = "_trellis-p2p._tcp.local.";

/// The caps (tests shrink some of them).
#[derive(Clone, Debug)]
pub struct Limits {
    pub max_discovered: usize,
    pub max_conns: usize,
    pub max_inbound: usize,
    pub per_ip_inbound: usize,
    pub accepts_per_min: usize,
    pub max_send: usize,
    pub out_cap: usize,
    pub in_cap: usize,
    pub recv_max: usize,
    pub connect_timeout: Duration,
    pub write_timeout: Duration,
    pub first_byte: Duration,
    /// How long the own-subnet list is reused before the interfaces are read again.
    pub ifaces_ttl: Duration,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            max_discovered: 64,
            max_conns: 16,
            max_inbound: 8,
            per_ip_inbound: 2,
            accepts_per_min: 30,
            max_send: 262_144,
            out_cap: 1 << 20,
            in_cap: 1 << 20,
            recv_max: 262_144,
            connect_timeout: Duration::from_secs(3),
            write_timeout: Duration::from_secs(20),
            first_byte: Duration::from_secs(10),
            ifaces_ttl: Duration::from_secs(30),
        }
    }
}

/* ---------------------------------------------------------------- checks */

/// The instance part the web app chose: 6 lowercase base32 characters.
pub fn inst_ok(s: &str) -> bool {
    s.len() == 6 && s.bytes().all(|c| c.is_ascii_lowercase() || (b'2'..=b'7').contains(&c))
}
/// The opaque tag: 8 to 64 lowercase hex characters.
pub fn tag_ok(s: &str) -> bool {
    (8..=64).contains(&s.len()) && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}
/// An id this side handed out (a handle or a connection): 16 lowercase hex characters.
fn id_ok(s: &str) -> bool {
    s.len() == 16 && s.bytes().all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}
/// The instance part of a discovered service's full name `trellis-<inst>._trellis-p2p._tcp.local.`.
pub fn inst_of(fullname: &str) -> Option<String> {
    let rest = fullname.strip_suffix(SERVICE)?.strip_suffix('.')?;
    let inst = rest.strip_prefix("trellis-")?;
    if inst_ok(inst) {
        Some(inst.to_string())
    } else {
        None
    }
}
/// The fixed part of the address rule: private or link-local LAN addresses (loopback in tests). `Lan::addr_ok` adds
/// the own-subnet part.
pub fn lan_addr_ok(ip: &IpAddr, allow_loopback: bool) -> bool {
    match ip {
        IpAddr::V4(v) => {
            if v.is_loopback() {
                return allow_loopback;
            }
            v.is_private() || v.is_link_local()
        }
        IpAddr::V6(v) => {
            if v.is_loopback() {
                return allow_loopback;
            }
            (v.segments()[0] & 0xfe00) == 0xfc00 // unique local fc00::/7 (link-local fe80::/10 needs a scope id: not used)
        }
    }
}

/// One IPv4 address of this computer's network interfaces, as the operating system reports it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct IfaceV4 {
    /// The interface name (Linux / macOS: `eth0`, `wg0`, `utun3`; Windows: the friendly name, e.g. "Tailscale").
    pub name: String,
    pub ip: Ipv4Addr,
    pub netmask: Ipv4Addr,
    /// A point-to-point link (VPN tunnel, PPP): its "subnet" is not a shared network segment.
    pub p2p: bool,
}

/// Name prefixes of VPN, tunnel and overlay interfaces (Linux, macOS, BSD).
const VIRT_PREFIX: &[&str] = &[
    "tailscale",
    "wg",
    "utun",
    "tun",
    "tap",
    "zt",
    "ppp",
    "ipsec",
    "gre",
    "gif",
    "stf",
    "sit",
    "vti",
    "ip6tnl",
    "ipip",
    "nordlynx",
    "proton",
    "mullvad",
    "veth",
    "docker",
    "virbr",
    "vmnet",
    "vboxnet",
    "llw",
    "awdl",
    "bridge",
];
/// Words in an interface name (Windows friendly names included) that mark a VPN or virtual adapter.
const VIRT_WORD: &[&str] = &[
    "tailscale",
    "wireguard",
    "wintun",
    "openvpn",
    "tap-windows",
    "tap-win",
    "zerotier",
    "vpn",
    "tunnel",
    "virtual",
    "vethernet",
    "hyper-v",
    "vmware",
    "virtualbox",
    "vbox",
    "docker",
    "wsl",
    "hamachi",
    "nordlynx",
    "mullvad",
    "proton",
    "warp",
    "cloudflare",
    "forticlient",
    "fortinet",
    "cisco anyconnect",
    "globalprotect",
    "pangp",
    "juniper",
    "pulse secure",
    "npcap",
    "loopback",
];

/// A VPN, tunnel, overlay or virtual adapter: never a shared office segment, so it opens nothing through the own-subnet
/// rule (review: if-addrs flags point-to-point on Windows only for interface types 23 and 131, so WireGuard / wintun (53)
/// and OpenVPN TAP (6) looked like Ethernet; a Tailscale address would have let any tailnet peer in). By the
/// point-to-point flag and by name; the type number itself is not exposed by if-addrs.
pub fn is_virtual(i: &IfaceV4) -> bool {
    if i.p2p {
        return true;
    }
    let n = i.name.to_ascii_lowercase();
    VIRT_PREFIX.iter().any(|p| n.starts_with(p)) || VIRT_WORD.iter().any(|w| n.contains(w))
}

/// 100.64.0.0/10 (carrier-grade NAT, and the range Tailscale hands out): never opened by the own-subnet rule.
fn is_cgnat(v: &Ipv4Addr) -> bool {
    let o = v.octets();
    o[0] == 100 && (o[1] & 0xc0) == 64
}

/// The network segments of this computer's interfaces, as (network, mask). Owner decision (plan "P8 / S11 status",
/// option b): an address on one of them counts as the local network even when it is public. Left out: loopback,
/// point-to-point links, VPN / virtual adapters (`is_virtual`), interfaces with a CGNAT address (100.64/10), an
/// unspecified, multicast or broadcast interface address, and masks narrower than /30 (a /31 or /32 has no peers to share
/// it with) or wider than /8 (a broken mask must not open a large part of the internet).
pub fn own_subnets(ifaces: &[IfaceV4]) -> Vec<(u32, u32)> {
    let mut v: Vec<(u32, u32)> = ifaces
        .iter()
        .filter(|i| !is_virtual(i) && !is_cgnat(&i.ip) && !i.ip.is_loopback() && !i.ip.is_unspecified() && !i.ip.is_multicast() && !i.ip.is_broadcast())
        .filter_map(|i| {
            let mask = u32::from(i.netmask);
            let prefix = mask.leading_ones();
            if mask.count_ones() != prefix || !(8..=30).contains(&prefix) {
                return None; // not a contiguous mask, or outside /8 ../30
            }
            Some((u32::from(i.ip) & mask, mask))
        })
        .collect();
    v.sort();
    v.dedup();
    v
}

/// Whether `ip` is a host address on one of `subnets` (never the network or broadcast address, loopback, multicast,
/// CGNAT 100.64/10, 0.0.0.0 or 255.255.255.255; IPv4 only).
pub fn on_own_subnet(ip: &IpAddr, subnets: &[(u32, u32)]) -> bool {
    let v = match ip {
        IpAddr::V4(v) => *v,
        IpAddr::V6(_) => return false,
    };
    if v.is_loopback() || v.is_multicast() || v.is_unspecified() || v.is_broadcast() || is_cgnat(&v) {
        return false;
    }
    let a = u32::from(v);
    subnets.iter().any(|&(net, mask)| a & mask == net && a != net && a != (net | !mask))
}

/// The interface list the operating system reports now (IPv4 only; the `if-addrs` crate, MIT OR BSD-3-Clause, already
/// in the tree through mdns-sd).
fn system_ifaces() -> Vec<IfaceV4> {
    if_addrs::get_if_addrs()
        .map(|list| {
            list.into_iter()
                .filter_map(|i| match &i.addr {
                    if_addrs::IfAddr::V4(a) => Some(IfaceV4 {
                        name: i.name.clone(),
                        ip: a.ip,
                        netmask: a.netmask,
                        p2p: i.is_p2p(),
                    }),
                    _ => None,
                })
                .collect()
        })
        .unwrap_or_default()
}

pub type IfaceSource = Arc<dyn Fn() -> Vec<IfaceV4> + Send + Sync>;

/// The own-subnet rule, recomputed at each start and whenever it is older than `Limits::ifaces_ttl` when checked
/// (interfaces come and go: a laptop moves between networks).
struct Subnets {
    source: IfaceSource,
    list: Vec<(u32, u32)>,
    at: Option<Instant>,
}

/* ---------------------------------------------------------------- base64 (standard alphabet, padded) */

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity(data.len().div_ceil(3) * 4);
    for c in data.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        out.push(B64[(n >> 18) as usize & 63] as char);
        out.push(B64[(n >> 12) as usize & 63] as char);
        out.push(if c.len() > 1 { B64[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if c.len() > 2 { B64[n as usize & 63] as char } else { '=' });
    }
    out
}

/// Strict decoding: length a multiple of 4, padding only at the end, nothing outside the alphabet; at most `max` bytes.
pub fn b64_decode(s: &str, max: usize) -> Result<Vec<u8>, String> {
    let b = s.as_bytes();
    if !b.len().is_multiple_of(4) {
        return Err("bad base64".into());
    }
    if b.len() / 4 * 3 > max.saturating_add(2) {
        return Err("too large".into());
    }
    let val = |c: u8| -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    };
    let mut out = Vec::with_capacity(b.len() / 4 * 3);
    for (i, q) in b.chunks(4).enumerate() {
        let last = (i + 1) * 4 == b.len();
        let pad = q.iter().rev().take_while(|&&c| c == b'=').count();
        if pad > 2 || (pad > 0 && !last) {
            return Err("bad base64".into());
        }
        let mut n = 0u32;
        for (j, &c) in q.iter().enumerate() {
            let v = if j >= 4 - pad { 0 } else { val(c).ok_or("bad base64")? };
            n = n << 6 | v;
        }
        out.push((n >> 16) as u8);
        if pad < 2 {
            out.push((n >> 8) as u8);
        }
        if pad < 1 {
            out.push(n as u8);
        }
    }
    if out.len() > max {
        return Err("too large".into());
    }
    Ok(out)
}

fn new_id() -> String {
    let n: u64 = rand::random();
    format!("{:016x}", n)
}

/* ---------------------------------------------------------------- connections */

struct ConnBuf {
    inq: VecDeque<u8>,
    outq: VecDeque<u8>,
    closed: bool,
    got_any: bool,
}

struct Conn {
    inbound: bool,
    ip: IpAddr,
    stream: TcpStream,
    buf: Mutex<ConnBuf>,
    cv: Condvar,
}

impl Conn {
    fn close(&self) {
        let mut b = self.buf.locked();
        if !b.closed {
            b.closed = true;
            b.outq.clear();
            let _ = self.stream.shutdown(Shutdown::Both);
        }
        self.cv.notify_all();
    }
    fn is_closed(&self) -> bool {
        self.buf.locked().closed
    }
}

#[derive(Clone, Debug)]
struct Peer {
    fullname: String,
    inst: String,
    tag: String,
    ptag: String,
    cands: Vec<SocketAddr>, // first seen first (P2P-11)
    seen: Instant,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct PeerOut {
    pub handle: String,
    pub inst: String,
    pub tag: String,
    pub ptag: String,
}

#[derive(Default)]
struct State {
    on: bool,
    gen: u64,
    port: u16,
    inst: String,
    tag: String,
    ptag: String,
    mdns_down: bool,
    peers: HashMap<String, Peer>, // by handle
    conns: HashMap<String, Arc<Conn>>,
    incoming: VecDeque<String>,
    accepts: VecDeque<Instant>,
}

type Notify = Arc<dyn Fn() + Send + Sync>;

/// The transport core: listener, discovered services and connections, with no Tauri or mDNS types (unit tested).
#[derive(Clone)]
pub struct Lan {
    st: Arc<Mutex<State>>,
    notify: Arc<Mutex<Option<Notify>>>,
    pub limits: Limits,
    allow_loopback: bool,
    subnets: Arc<Mutex<Subnets>>,
}

impl Lan {
    pub fn new(limits: Limits, allow_loopback: bool) -> Lan {
        Self::with_ifaces(limits, allow_loopback, Arc::new(system_ifaces))
    }
    /// As `new`, reading the interface list from `source` (tests inject one).
    pub fn with_ifaces(limits: Limits, allow_loopback: bool, source: IfaceSource) -> Lan {
        let subnets = Arc::new(Mutex::new(Subnets {
            source,
            list: vec![],
            at: None,
        }));
        Lan {
            st: Arc::new(Mutex::new(State::default())),
            notify: Arc::new(Mutex::new(None)),
            limits,
            allow_loopback,
            subnets,
        }
    }
    /// Read the interfaces again now.
    fn refresh_subnets(&self) {
        let source = self.subnets.locked().source.clone();
        let list = own_subnets(&source()); // (outside the lock: the system call may take a moment)
        let mut sn = self.subnets.locked();
        sn.list = list;
        sn.at = Some(Instant::now());
    }
    /// The one address rule for discovered addresses, dialling and inbound sources: a private or link-local LAN
    /// address, or a host address on the subnet of one of this computer's interfaces (IPv4).
    pub fn addr_ok(&self, ip: &IpAddr) -> bool {
        if lan_addr_ok(ip, self.allow_loopback) {
            return true;
        }
        if !matches!(ip, IpAddr::V4(_)) {
            return false;
        }
        let stale = self.subnets.locked().at.is_none_or(|t| t.elapsed() >= self.limits.ifaces_ttl);
        if stale {
            self.refresh_subnets();
        }
        on_own_subnet(ip, &self.subnets.locked().list)
    }
    pub fn set_notify(&self, f: Notify) {
        *self.notify.locked() = Some(f);
    }
    fn kick(&self) {
        let f = self.notify.locked().clone();
        if let Some(f) = f {
            f();
        }
    }
    pub fn is_on(&self) -> bool {
        self.st.locked().on
    }
    #[cfg(test)]
    pub fn port(&self) -> Option<u16> {
        let s = self.st.locked();
        if s.on {
            Some(s.port)
        } else {
            None
        }
    }

    /// Bind the listener (once; a second call only changes the instance and tags) → the port. `ptag`: "" or a tag.
    pub fn start(&self, inst: &str, tag: &str, ptag: &str) -> Result<u16, String> {
        if !inst_ok(inst) || !tag_ok(tag) || !(ptag.is_empty() || tag_ok(ptag)) {
            return Err("bad instance or tag".into());
        }
        self.refresh_subnets(); // the interfaces as they are at this start
        let mut s = self.st.locked();
        if s.on {
            s.inst = inst.into();
            s.tag = tag.into();
            s.ptag = ptag.into();
            return Ok(s.port);
        }
        let host = if self.allow_loopback { Ipv4Addr::LOCALHOST } else { Ipv4Addr::UNSPECIFIED };
        let listener = TcpListener::bind((host, 0)).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        s.gen += 1;
        let gen = s.gen;
        s.on = true;
        s.mdns_down = false;
        s.port = port;
        s.inst = inst.into();
        s.tag = tag.into();
        s.ptag = ptag.into();
        drop(s);
        let me = self.clone();
        std::thread::spawn(move || me.accept_loop(listener, gen));
        Ok(port)
    }

    /// Close the listener and every connection, forget discovered services.
    pub fn stop(&self) {
        let (conns, port, was_on): (Vec<Arc<Conn>>, u16, bool) = {
            let mut s = self.st.locked();
            let was_on = s.on;
            let port = s.port;
            s.on = false;
            s.gen += 1;
            s.port = 0;
            s.peers.clear();
            s.incoming.clear();
            (s.conns.drain().map(|(_, c)| c).collect(), port, was_on)
        };
        for c in conns {
            c.close();
        }
        if was_on && port != 0 {
            // wake the blocking accept so it sees the stop and drops the listener (the port closes)
            let _ = TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(300));
        }
        self.kick();
    }

    fn accept_loop(&self, listener: TcpListener, gen: u64) {
        loop {
            let r = listener.accept(); // blocking: stop() wakes it
            {
                let s = self.st.locked();
                if !s.on || s.gen != gen {
                    break; // the listener is dropped here: the port closes
                }
            }
            match r {
                Ok((stream, addr)) => self.admit(stream, addr),
                Err(ref e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(20)),
                Err(_) => std::thread::sleep(Duration::from_millis(50)),
            }
        }
    }
    /// P2P-10: closed connections with nothing left to read leave the table, and only live ones count against the caps.
    fn prune(s: &mut State) {
        let dead: Vec<String> = s
            .conns
            .iter()
            .filter(|(_, c)| {
                let b = c.buf.locked();
                b.closed && b.inq.is_empty()
            })
            .map(|(k, _)| k.clone())
            .collect();
        for k in &dead {
            s.conns.remove(k);
        }
        let conns = &s.conns;
        s.incoming.retain(|k| conns.get(k).is_some_and(|c| !c.is_closed()));
    }

    /// An inbound connection, unless a cap says no (then it is closed at once).
    fn admit(&self, stream: TcpStream, addr: SocketAddr) {
        let ip = addr.ip();
        if !self.addr_ok(&ip) {
            let _ = stream.shutdown(Shutdown::Both); // P2P-03: not from the local network
            return;
        }
        let id = {
            let mut s = self.st.locked();
            let now = Instant::now();
            while s.accepts.front().is_some_and(|t| now.duration_since(*t) > Duration::from_secs(60)) {
                s.accepts.pop_front();
            }
            Self::prune(&mut s);
            let inbound = s.conns.values().filter(|c| c.inbound && !c.is_closed()).count();
            let from_ip = s.conns.values().filter(|c| c.inbound && c.ip == ip && !c.is_closed()).count();
            let live = s.conns.values().filter(|c| !c.is_closed()).count();
            if !s.on
                || s.accepts.len() >= self.limits.accepts_per_min
                || inbound >= self.limits.max_inbound
                || from_ip >= self.limits.per_ip_inbound
                || live >= self.limits.max_conns
                || s.incoming.len() >= self.limits.max_inbound
            {
                let _ = stream.shutdown(Shutdown::Both);
                return;
            }
            s.accepts.push_back(now);
            let id = new_id();
            match self.spawn_conn(stream, ip, true) {
                Some(c) => {
                    s.conns.insert(id.clone(), c);
                    s.incoming.push_back(id.clone());
                }
                None => return,
            }
            id
        };
        let _ = id;
        self.kick();
    }

    fn spawn_conn(&self, stream: TcpStream, ip: IpAddr, inbound: bool) -> Option<Arc<Conn>> {
        stream.set_nonblocking(false).ok()?;
        stream.set_nodelay(true).ok()?;
        stream.set_read_timeout(Some(Duration::from_millis(250))).ok()?;
        stream.set_write_timeout(Some(self.limits.write_timeout)).ok()?;
        let rd = stream.try_clone().ok()?;
        let wr = stream.try_clone().ok()?;
        let c = Arc::new(Conn {
            inbound,
            ip,
            stream,
            buf: Mutex::new(ConnBuf {
                inq: VecDeque::new(),
                outq: VecDeque::new(),
                closed: false,
                got_any: false,
            }),
            cv: Condvar::new(),
        });
        let (c1, me1) = (c.clone(), self.clone());
        std::thread::spawn(move || me1.read_loop(c1, rd));
        let (c2, me2) = (c.clone(), self.clone());
        std::thread::spawn(move || me2.write_loop(c2, wr));
        Some(c)
    }

    fn read_loop(&self, c: Arc<Conn>, mut rd: TcpStream) {
        let started = Instant::now();
        let mut chunk = vec![0u8; 16384];
        loop {
            {
                // backpressure: stop reading while the web app has not taken what arrived
                let mut b = c.buf.locked();
                while !b.closed && b.inq.len() >= self.limits.in_cap {
                    b =
                        c.cv.wait_timeout(b, Duration::from_millis(250))
                            .unwrap_or_else(std::sync::PoisonError::into_inner)
                            .0;
                }
                if b.closed {
                    break;
                }
                if c.inbound && !b.got_any && started.elapsed() > self.limits.first_byte {
                    drop(b);
                    c.close();
                    break;
                }
            }
            match rd.read(&mut chunk) {
                Ok(0) => {
                    c.close();
                    break;
                }
                Ok(n) => {
                    let mut b = c.buf.locked();
                    let was_empty = b.inq.is_empty();
                    b.inq.extend(&chunk[..n]);
                    b.got_any = true;
                    drop(b);
                    if was_empty {
                        self.kick();
                    }
                }
                Err(ref e) if e.kind() == ErrorKind::WouldBlock || e.kind() == ErrorKind::TimedOut || e.kind() == ErrorKind::Interrupted => {}
                Err(_) => {
                    c.close();
                    break;
                }
            }
        }
        self.kick();
    }

    fn write_loop(&self, c: Arc<Conn>, mut wr: TcpStream) {
        loop {
            let data: Vec<u8> = {
                let mut b = c.buf.locked();
                while !b.closed && b.outq.is_empty() {
                    b =
                        c.cv.wait_timeout(b, Duration::from_millis(500))
                            .unwrap_or_else(std::sync::PoisonError::into_inner)
                            .0;
                }
                if b.closed {
                    break;
                }
                let n = b.outq.len().min(65536);
                b.outq.drain(..n).collect()
            };
            if wr.write_all(&data).is_err() {
                c.close(); // includes a peer that read nothing for write_timeout
                break;
            }
            c.cv.notify_all();
        }
        self.kick();
    }

    /// A service mDNS resolved (the glue calls this) → its handle, or None when it is refused (own instance, bad
    /// names, no usable address, a full table). A known name keeps its first-seen address (P2P-11): new addresses only
    /// add candidates, tried after it.
    pub fn add_discovered(&self, fullname: &str, tag: &str, ptag: &str, addrs: &[IpAddr], port: u16) -> Option<String> {
        let inst = inst_of(fullname)?;
        if !tag_ok(tag) || !(ptag.is_empty() || tag_ok(ptag)) || port < 1024 {
            return None;
        }
        let mut list: Vec<IpAddr> = addrs.iter().copied().filter(|a| self.addr_ok(a)).collect();
        list.sort();
        list.dedup();
        if list.is_empty() {
            return None;
        }
        let new: Vec<SocketAddr> = list.into_iter().map(|ip| SocketAddr::new(ip, port)).collect();
        let mut s = self.st.locked();
        if !s.on || inst == s.inst {
            return None;
        }
        let existing = s.peers.iter_mut().find(|(_, p)| p.fullname == fullname);
        let handle = match existing {
            Some((h, p)) => {
                for c in new {
                    if p.cands.len() < 4 && !p.cands.contains(&c) {
                        p.cands.push(c);
                    }
                }
                p.tag = tag.into();
                p.ptag = ptag.into();
                p.seen = Instant::now();
                h.clone()
            }
            None => {
                if s.peers.len() >= self.limits.max_discovered {
                    // P2P-05: the service heard from longest ago makes room
                    let oldest = s.peers.iter().min_by_key(|(_, p)| p.seen).map(|(h, _)| h.clone());
                    if let Some(h) = oldest {
                        s.peers.remove(&h);
                    }
                }
                let h = new_id();
                let mut cands = new;
                cands.truncate(4);
                s.peers.insert(
                    h.clone(),
                    Peer {
                        fullname: fullname.into(),
                        inst,
                        tag: tag.into(),
                        ptag: ptag.into(),
                        cands,
                        seen: Instant::now(),
                    },
                );
                h
            }
        };
        drop(s);
        self.kick();
        Some(handle)
    }
    pub fn remove_discovered(&self, fullname: &str) {
        let mut s = self.st.locked();
        s.peers.retain(|_, p| p.fullname != fullname);
        drop(s);
        self.kick();
    }
    pub fn discover(&self) -> Vec<PeerOut> {
        let s = self.st.locked();
        if !s.on {
            return vec![];
        }
        let mut v: Vec<PeerOut> = s
            .peers
            .iter()
            .map(|(h, p)| PeerOut {
                handle: h.clone(),
                inst: p.inst.clone(),
                tag: p.tag.clone(),
                ptag: p.ptag.clone(),
            })
            .collect();
        v.sort_by(|a, b| a.inst.cmp(&b.inst));
        v
    }

    /// Dial a discovered service by its handle (never a host or port from the caller) → a connection id.
    pub fn connect(&self, handle: &str) -> Result<String, String> {
        if !id_ok(handle) {
            return Err("unknown handle".into());
        }
        let peer = {
            let s = self.st.locked();
            if !s.on {
                return Err("local network sync is off".into());
            }
            if s.conns.len() >= self.limits.max_conns {
                return Err("too many connections".into());
            }
            s.peers.get(handle).cloned().ok_or("unknown handle")?
        };
        let mut last = String::from("no address");
        for sa in &peer.cands {
            if !self.addr_ok(&sa.ip()) || sa.port() < 1024 {
                continue;
            }
            match TcpStream::connect_timeout(sa, self.limits.connect_timeout) {
                Ok(stream) => {
                    let c = self.spawn_conn(stream, sa.ip(), false).ok_or("socket setup failed")?;
                    let id = new_id();
                    let mut s = self.st.locked();
                    if !s.on {
                        c.close();
                        return Err("local network sync is off".into());
                    }
                    Self::prune(&mut s);
                    if s.conns.values().filter(|c| !c.is_closed()).count() >= self.limits.max_conns {
                        c.close(); // (another connect finished first)
                        return Err("too many connections".into());
                    }
                    s.conns.insert(id.clone(), c);
                    return Ok(id);
                }
                Err(e) => {
                    last = e.to_string();
                    // an address that fails moves to the back of the handle's candidates (P2P-11)
                    let mut s = self.st.locked();
                    if let Some(p) = s.peers.get_mut(handle) {
                        if let Some(i) = p.cands.iter().position(|c| c == sa) {
                            let c = p.cands.remove(i);
                            p.cands.push(c);
                        }
                    }
                }
            }
        }
        Err(last)
    }

    /// Inbound connections the web app has not taken yet.
    pub fn accept(&self) -> Vec<String> {
        let mut s = self.st.locked();
        s.incoming.drain(..).collect()
    }

    fn conn(&self, id: &str) -> Result<Arc<Conn>, String> {
        if !id_ok(id) {
            return Err("unknown connection".into());
        }
        self.st.locked().conns.get(id).cloned().ok_or_else(|| "unknown connection".into())
    }

    /// Queue bytes (base64) to send → bytes now queued. `busy` when the queue would pass its cap (retry later).
    pub fn send(&self, id: &str, data: &str) -> Result<usize, String> {
        let c = self.conn(id)?;
        let bytes = b64_decode(data, self.limits.max_send)?;
        let mut b = c.buf.locked();
        if b.closed {
            return Err("closed".into());
        }
        if b.outq.len() + bytes.len() > self.limits.out_cap {
            return Err("busy".into());
        }
        b.outq.extend(bytes);
        let n = b.outq.len();
        drop(b);
        c.cv.notify_all();
        Ok(n)
    }

    /// What arrived (base64, at most recv_max bytes) and whether the connection is closed with nothing left to read
    /// (the connection is then forgotten).
    pub fn recv(&self, id: &str) -> Result<(String, bool), String> {
        let c = self.conn(id)?;
        let mut b = c.buf.locked();
        let n = b.inq.len().min(self.limits.recv_max);
        let data: Vec<u8> = b.inq.drain(..n).collect();
        let done = b.closed && b.inq.is_empty();
        drop(b);
        c.cv.notify_all();
        if done {
            self.st.locked().conns.remove(id);
        }
        Ok((b64_encode(&data), done))
    }

    pub fn close(&self, id: &str) {
        if let Ok(c) = self.conn(id) {
            c.close();
            self.st.locked().conns.remove(id);
        }
    }

    #[cfg(test)]
    pub fn conn_count(&self) -> usize {
        self.st.locked().conns.len()
    }
    pub fn announce(&self) -> Option<(String, String, String, u16)> {
        let s = self.st.locked();
        if s.on {
            Some((s.inst.clone(), s.tag.clone(), s.ptag.clone(), s.port))
        } else {
            None
        }
    }
    /// Whether the mDNS thread is running (false once it ended while on: a panic there or a closed daemon).
    pub fn mdns_ok(&self) -> bool {
        let s = self.st.locked();
        s.on && !s.mdns_down
    }
    fn set_mdns_down(&self) {
        self.st.locked().mdns_down = true;
        self.kick();
    }
}

/* ---------------------------------------------------------------- mDNS (mdns-sd) */

struct Mdns {
    daemon: mdns_sd::ServiceDaemon,
    fullname: String,
}

const BROWSE_RESTART: Duration = Duration::from_secs(600);
const BROWSE_EVENTS_PER_MIN: usize = 300;

impl Mdns {
    fn start(lan: &Lan) -> Result<Mdns, String> {
        let daemon = mdns_sd::ServiceDaemon::new().map_err(|e| e.to_string())?;
        match Self::setup(lan, &daemon) {
            Ok(fullname) => Ok(Mdns { daemon, fullname }),
            Err(e) => {
                let _ = daemon.shutdown(); // (review: never leave a daemon running after a failed start)
                Err(e)
            }
        }
    }
    fn setup(lan: &Lan, daemon: &mdns_sd::ServiceDaemon) -> Result<String, String> {
        let (inst, tag, ptag, port) = lan.announce().ok_or("off")?;
        let _ = daemon.disable_interface(mdns_sd::IfKind::IPv6); // P2P-04
        let fullname = Self::register(daemon, &inst, &tag, &ptag, port)?;
        let rx = daemon.browse(SERVICE).map_err(|e| e.to_string())?;
        let (lan2, d2) = (lan.clone(), daemon.clone());
        std::thread::spawn(move || Self::browse_loop(lan2, d2, rx));
        Ok(fullname)
    }
    /// Feeds resolved services to the core; restarts the browse now and then so the crate's cache stays bounded.
    fn browse_loop(lan: Lan, daemon: mdns_sd::ServiceDaemon, mut rx: mdns_sd::Receiver<mdns_sd::ServiceEvent>) {
        let mut since = Instant::now();
        let mut window = (Instant::now(), 0usize);
        loop {
            if !lan.is_on() {
                return;
            }
            match rx.recv_timeout(Duration::from_secs(5)) {
                Ok(ev) => {
                    if window.0.elapsed() > Duration::from_secs(60) {
                        window = (Instant::now(), 0);
                    }
                    window.1 += 1;
                    match ev {
                        mdns_sd::ServiceEvent::ServiceResolved(info) => {
                            let tag = info.get_property_val_str("t").unwrap_or("").to_string();
                            let ptag = info.get_property_val_str("p").unwrap_or("").to_string();
                            let addrs: Vec<IpAddr> = info.get_addresses().iter().map(mdns_sd::ScopedIp::to_ip_addr).collect();
                            lan.add_discovered(info.get_fullname(), &tag, &ptag, &addrs, info.get_port());
                        }
                        mdns_sd::ServiceEvent::ServiceRemoved(_, fullname) => lan.remove_discovered(&fullname),
                        _ => {}
                    }
                }
                Err(mdns_sd::RecvTimeoutError::Timeout) => {}
                Err(_) => {
                    // the daemon's thread is gone (a panic there unwinds that thread only): discovery is down
                    lan.set_mdns_down();
                    return;
                }
            }
            if since.elapsed() > BROWSE_RESTART || window.1 > BROWSE_EVENTS_PER_MIN {
                let _ = daemon.stop_browse(SERVICE); // drops the type's cached records
                match daemon.browse(SERVICE) {
                    Ok(r) => rx = r,
                    Err(_) => {
                        lan.set_mdns_down();
                        return;
                    }
                }
                since = Instant::now();
                window = (Instant::now(), 0);
            }
        }
    }
    fn register(daemon: &mdns_sd::ServiceDaemon, inst: &str, tag: &str, ptag: &str, port: u16) -> Result<String, String> {
        let name = format!("trellis-{}", inst);
        let host = format!("{}.local.", name);
        let mut props = vec![("v", "1"), ("t", tag)];
        if !ptag.is_empty() {
            props.push(("p", ptag));
        }
        let info = mdns_sd::ServiceInfo::new(SERVICE, &name, &host, "", port, &props[..])
            .map_err(|e| e.to_string())?
            .enable_addr_auto();
        let fullname = info.get_fullname().to_string();
        daemon.register(info).map_err(|e| e.to_string())?;
        Ok(fullname)
    }
    /// A new instance or tag (the web app's tag changes every day): announce again under it.
    fn reannounce(&mut self, lan: &Lan) -> Result<(), String> {
        let (inst, tag, ptag, port) = lan.announce().ok_or("off")?;
        let _ = self.daemon.unregister(&self.fullname);
        self.fullname = Self::register(&self.daemon, &inst, &tag, &ptag, port)?;
        Ok(())
    }
    fn stop(self) {
        let _ = self.daemon.unregister(&self.fullname);
        let _ = self.daemon.shutdown();
    }
}

struct Service {
    lan: Lan,
    mdns: Mutex<Option<Mdns>>,
}

impl Service {
    /// Everything off: mDNS unregistered and shut down, listener closed, connections closed.
    fn reset(&self) {
        // taken out first, so the lock is not held while mDNS shuts down
        let md = self.mdns.locked().take();
        if let Some(md) = md {
            md.stop();
        }
        self.lan.stop();
    }
}

fn service() -> &'static Service {
    static S: OnceLock<Service> = OnceLock::new();
    S.get_or_init(|| Service {
        lan: Lan::new(Limits::default(), false),
        mdns: Mutex::new(None),
    })
}

/// P2P-09: every page load of the main window starts from nothing (lib.rs on_page_load), so a reload, a workspace
/// switch or the app lock never leaves the port bound or the instance announced.
pub fn reset_on_page_load() {
    service().reset();
}

/* ---------------------------------------------------------------- commands */

#[derive(Serialize)]
pub struct Started {
    port: u16,
}
#[derive(Serialize)]
pub struct Discovered {
    peers: Vec<PeerOut>,
    mdns: bool,
}
#[derive(Serialize)]
pub struct Connected {
    conn: String,
}
#[derive(Serialize)]
pub struct Accepted {
    conns: Vec<String>,
}
#[derive(Serialize)]
pub struct Sent {
    queued: usize,
}
#[derive(Serialize)]
pub struct Received {
    data: String,
    closed: bool,
}

#[tauri::command]
pub fn p2p_lan_start(app: tauri::AppHandle, inst: String, tag: String, ptag: Option<String>) -> Result<Started, String> {
    use tauri::Emitter;
    let sv = service();
    let was_on = sv.lan.is_on();
    let port = sv.lan.start(&inst, &tag, ptag.as_deref().unwrap_or(""))?;
    sv.lan.set_notify(Arc::new(move || {
        let _ = app.emit_to("main", "p2p-lan", ());
    }));
    let mut m = sv.mdns.locked();
    let r = match (was_on, m.as_mut()) {
        (true, Some(md)) => md.reannounce(&sv.lan),
        _ => Mdns::start(&sv.lan).map(|md| {
            *m = Some(md);
        }),
    };
    if let Err(e) = r {
        drop(m);
        p2p_lan_stop();
        return Err(e);
    }
    Ok(Started { port })
}

#[tauri::command]
pub fn p2p_lan_stop() {
    service().reset();
}

#[tauri::command]
pub fn p2p_discover() -> Discovered {
    let sv = service();
    Discovered {
        peers: sv.lan.discover(),
        mdns: sv.lan.mdns_ok(),
    }
}

#[tauri::command(async)]
pub fn p2p_connect(handle: String) -> Result<Connected, String> {
    service().lan.connect(&handle).map(|conn| Connected { conn })
}

#[tauri::command]
pub fn p2p_accept() -> Accepted {
    Accepted { conns: service().lan.accept() }
}

#[tauri::command]
pub fn p2p_send(conn: String, data: String) -> Result<Sent, String> {
    service().lan.send(&conn, &data).map(|queued| Sent { queued })
}

#[tauri::command]
pub fn p2p_recv(conn: String) -> Result<Received, String> {
    service().lan.recv(&conn).map(|(data, closed)| Received { data, closed })
}

#[tauri::command]
pub fn p2p_close(conn: String) {
    service().lan.close(&conn);
}

/* ---------------------------------------------------------------- tests */

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::Ipv6Addr;

    fn lan() -> Lan {
        Lan::new(Limits::default(), true)
    }
    fn wait<F: FnMut() -> bool>(mut f: F, ms: u64) -> bool {
        let t = Instant::now();
        while t.elapsed() < Duration::from_millis(ms) {
            if f() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        f()
    }
    fn full(inst: &str) -> String {
        format!("trellis-{}.{}", inst, SERVICE)
    }
    const LO: [IpAddr; 1] = [IpAddr::V4(Ipv4Addr::LOCALHOST)];
    /// Everything that arrives on `id` until `n` bytes or `ms`.
    fn read_n(l: &Lan, id: &str, n: usize, ms: u64) -> Vec<u8> {
        let mut got = vec![];
        let t = Instant::now();
        while got.len() < n && t.elapsed() < Duration::from_millis(ms) {
            let (d, _) = l.recv(id).unwrap();
            got.extend(b64_decode(&d, usize::MAX).unwrap());
            std::thread::sleep(Duration::from_millis(5));
        }
        got
    }

    #[test]
    fn names_tags_and_ids() {
        let l = lan();
        assert!(l.start("abc234", "00112233aabb", "nothex").is_err(), "a pairing tag is hex too");
        assert!(l.start("abc234", "00112233aabb", "ddeeff001122").is_ok());
        l.stop();
        assert!(inst_ok("abc234") && !inst_ok("ABC234") && !inst_ok("abc23") && !inst_ok("abc2341") && !inst_ok("abc18x"));
        assert!(tag_ok("0123456789abcdef0123") && !tag_ok("0123456") && !tag_ok("0123456789ABCDEF") && !tag_ok(&"a".repeat(65)));
        assert_eq!(inst_of(&full("abc234")), Some("abc234".into()));
        assert_eq!(inst_of("trellis-abc234._other._tcp.local."), None);
        assert_eq!(inst_of(&format!("someone-abc234.{}", SERVICE)), None);
        assert_eq!(inst_of(&format!("trellis-../etc.{}", SERVICE)), None);
    }

    #[test]
    fn lan_addresses_only() {
        let ok = |s: &str| lan_addr_ok(&s.parse().unwrap(), false);
        assert!(ok("192.168.1.20") && ok("10.0.0.5") && ok("172.16.3.4") && ok("169.254.10.1") && ok("fd12:3456::1"));
        assert!(
            !ok("127.0.0.1")
                && !ok("8.8.8.8")
                && !ok("0.0.0.0")
                && !ok("224.0.0.251")
                && !ok("255.255.255.255")
                && !ok("::1")
                && !ok("fe80::1")
                && !ok("2001:db8::1")
        );
        assert!(lan_addr_ok(&IpAddr::V6(Ipv6Addr::LOCALHOST), true));
    }

    #[test]
    fn base64_round_trip_and_malformed_input() {
        for n in 0..70 {
            let v: Vec<u8> = (0..n).map(|i| (i * 37 + 11) as u8).collect();
            assert_eq!(b64_decode(&b64_encode(&v), 1000).unwrap(), v);
        }
        assert_eq!(b64_encode(b"hi?"), "aGk/");
        for bad in ["abc", "ab=c", "a===", "ab==cd==", "ab\0c", "ab c", "=abc", "ab-_"] {
            assert!(b64_decode(bad, 100).is_err(), "{:?}", bad);
        }
        assert_eq!(b64_decode(&b64_encode(&[0u8; 101]), 100).unwrap_err(), "too large");
    }

    #[test]
    fn start_refuses_bad_names_and_listener_closes_when_off() {
        let l = lan();
        assert!(l.start("BAD", "00112233aabb", "").is_err());
        assert!(l.start("abc234", "zz", "").is_err());
        assert!(!l.is_on());
        let port = l.start("abc234", "00112233aabb", "").unwrap();
        assert!(port >= 1024);
        assert_eq!(
            l.start("abc235", "00112233aabc", "").unwrap(),
            port,
            "a second start keeps the listener, changes the names"
        );
        assert!(TcpStream::connect(("127.0.0.1", port)).is_ok(), "listening while on");
        l.stop();
        assert!(!l.is_on() && l.port().is_none());
        assert!(
            wait(
                || TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(200)).is_err(),
                2000
            ),
            "the port closes once off"
        );
        assert!(l.accept().is_empty() && l.discover().is_empty());
    }

    #[test]
    fn connect_only_by_discovered_handle() {
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        // nothing discovered: no handle works, whatever the caller makes up (there is no host or port parameter at all)
        assert_eq!(a.connect("0123456789abcdef").unwrap_err(), "unknown handle");
        assert_eq!(a.connect("127.0.0.1:1234").unwrap_err(), "unknown handle");
        assert_eq!(a.connect("").unwrap_err(), "unknown handle");
        // discovery refuses its own instance, bad names and tags, low ports and addresses outside the LAN
        assert!(a.add_discovered(&full("aaaaaa"), "00112233aabb", "", &LO, pb).is_none(), "own instance");
        assert!(a.add_discovered(&full("BBBBBB"), "44556677ccdd", "", &LO, pb).is_none());
        assert!(a.add_discovered(&full("bbbbbb"), "nothex!", "", &LO, pb).is_none());
        assert!(a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, 80).is_none(), "privileged port");
        let strict = Lan::new(Limits::default(), false);
        strict.start("cccccc", "00112233aabb", "").unwrap();
        assert!(
            strict.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).is_none(),
            "loopback is no LAN address"
        );
        assert!(
            strict
                .add_discovered(&full("bbbbbb"), "44556677ccdd", "", &["8.8.8.8".parse().unwrap()], pb)
                .is_none(),
            "nor a public one"
        );
        strict.stop();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).unwrap();
        assert_eq!(
            a.add_discovered(&full("bbbbbb"), "44556677ccee", "", &LO, pb).unwrap(),
            h,
            "the same service keeps its handle"
        );
        assert_eq!(
            a.discover(),
            vec![PeerOut {
                handle: h.clone(),
                inst: "bbbbbb".into(),
                tag: "44556677ccee".into(),
                ptag: "".into()
            }]
        );
        let ca = a.connect(&h).unwrap();
        assert!(wait(|| !b.accept().is_empty() || b.conn_count() > 0, 2000));
        a.close(&ca);
        // a service that went away cannot be dialled any more
        a.remove_discovered(&full("bbbbbb"));
        assert_eq!(a.connect(&h).unwrap_err(), "unknown handle");
        a.stop();
        b.stop();
        assert_eq!(a.connect(&h).unwrap_err(), "local network sync is off");
    }

    #[test]
    fn bytes_flow_both_ways_opaque() {
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).unwrap();
        let ca = a.connect(&h).unwrap();
        let mut inc = vec![];
        assert!(wait(
            || {
                inc.extend(b.accept());
                !inc.is_empty()
            },
            2000
        ));
        let cb = inc[0].clone();
        let msg: Vec<u8> = (0..200_000u32).map(|i| (i % 251) as u8).collect();
        for part in msg.chunks(100_000) {
            a.send(&ca, &b64_encode(part)).unwrap();
        }
        assert_eq!(read_n(&b, &cb, msg.len(), 5000), msg);
        b.send(&cb, &b64_encode(b"\x00\x00\x00\x05\x01{bad")).unwrap(); // malformed for the protocol: still just bytes here
        assert_eq!(read_n(&a, &ca, 9, 2000), b"\x00\x00\x00\x05\x01{bad");
        b.close(&cb);
        assert!(wait(|| a.recv(&ca).map_or(true, |(_, closed)| closed), 2000), "the other end sees the close");
        assert_eq!(a.recv(&ca).unwrap_err(), "unknown connection", "a closed connection is forgotten once read");
        a.stop();
        b.stop();
    }

    #[test]
    fn send_caps_and_backpressure() {
        let lim = Limits {
            out_cap: 300_000,
            in_cap: 64 * 1024,
            ..Limits::default()
        };
        let (a, b) = (Lan::new(lim.clone(), true), Lan::new(lim, true));
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).unwrap();
        let ca = a.connect(&h).unwrap();
        assert!(wait(|| !b.accept().is_empty(), 2000));
        assert_eq!(a.send(&ca, &b64_encode(&vec![1u8; 262_145])).unwrap_err(), "too large", "256 KB per send");
        assert_eq!(a.send(&ca, "not base64!").unwrap_err(), "bad base64");
        assert_eq!(a.send("ffffffffffffffff", "AAAA").unwrap_err(), "unknown connection");
        // b never reads: its receive buffer fills, its reader stops, TCP pushes back, a's queue fills, and a says busy
        let chunk = b64_encode(&vec![7u8; 200_000]);
        let mut busy = false;
        for _ in 0..400 {
            match a.send(&ca, &chunk) {
                Ok(_) => {}
                Err(e) => {
                    assert_eq!(e, "busy");
                    busy = true;
                    break;
                }
            }
            std::thread::sleep(Duration::from_millis(2));
        }
        assert!(busy, "the sender is told to wait rather than queue without bound");
        a.stop();
        b.stop();
    }

    #[test]
    fn inbound_caps_and_silent_connections() {
        let lim = Limits {
            max_inbound: 3,
            per_ip_inbound: 2,
            first_byte: Duration::from_millis(300),
            ..Limits::default()
        };
        let b = Lan::new(lim, true);
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let s1 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let s2 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let mut s3 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let mut got = vec![];
        assert!(wait(
            || {
                got.extend(b.accept());
                got.len() >= 2
            },
            2000
        ));
        std::thread::sleep(Duration::from_millis(100));
        got.extend(b.accept());
        assert_eq!(got.len(), 2, "at most 2 at once from one address");
        s3.set_read_timeout(Some(Duration::from_millis(1000))).unwrap();
        let mut x = [0u8; 1];
        assert!(matches!(s3.read(&mut x), Ok(0) | Err(_)), "the third is closed at once");
        // connections that never send a byte are closed after first_byte
        assert!(
            wait(|| got.iter().all(|id| b.recv(id).map_or(true, |(_, c)| c)), 3000),
            "silent inbound connections close"
        );
        drop((s1, s2));
        b.stop();
    }

    #[test]
    fn only_lan_sources_are_taken() {
        // P2P-03: with loopback not counted as the local network, a connection from 127.0.0.1 is refused at once
        let b = Lan::new(Limits::default(), false);
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let mut s = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        s.set_read_timeout(Some(Duration::from_millis(1500))).unwrap();
        let mut x = [0u8; 1];
        assert!(matches!(s.read(&mut x), Ok(0) | Err(_)), "closed without being admitted");
        std::thread::sleep(Duration::from_millis(100));
        assert!(b.accept().is_empty());
        b.stop();
    }

    #[test]
    fn a_full_discovery_table_makes_room() {
        // P2P-05: 64 fake services cannot keep a later one out for good
        let a = Lan::new(
            Limits {
                max_discovered: 4,
                ..Limits::default()
            },
            true,
        );
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let names = ["bbbbbb", "cccccc", "dddddd", "eeeeee"];
        for n in names {
            assert!(a.add_discovered(&full(n), "44556677ccdd", "", &LO, 4000).is_some());
            std::thread::sleep(Duration::from_millis(2));
        }
        let h = a.add_discovered(&full("ffffff"), "44556677ccdd", "", &LO, 4000).expect("room was made");
        let list = a.discover();
        assert_eq!(list.len(), 4);
        assert!(
            list.iter().any(|p| p.handle == h) && !list.iter().any(|p| p.inst == "bbbbbb"),
            "the oldest went"
        );
        a.stop();
    }

    /// A DNS response header (12 bytes) with `an` answers, then the given body.
    fn dns(an: u16, body: &[u8]) -> Vec<u8> {
        let mut v = vec![0, 0, 0x84, 0x00, 0, 0, (an >> 8) as u8, an as u8, 0, 0, 0, 0];
        v.extend_from_slice(body);
        v
    }
    fn name(labels: &[&str]) -> Vec<u8> {
        let mut v = vec![];
        for l in labels {
            v.push(l.len() as u8);
            v.extend_from_slice(l.as_bytes());
        }
        v.push(0);
        v
    }
    fn rr(n: &[u8], ty: u16, data: &[u8]) -> Vec<u8> {
        let mut v = n.to_vec();
        v.extend_from_slice(&[
            (ty >> 8) as u8,
            ty as u8,
            0x80,
            0x01,
            0,
            0,
            0x11,
            0x94,
            (data.len() >> 8) as u8,
            data.len() as u8,
        ]);
        v.extend_from_slice(data);
        v
    }

    #[test]
    fn mdns_parser_survives_malformed_packets() {
        // P2P-08: the review's packet: one HINFO record (type 13) with RDLENGTH 0 as the last bytes. mdns-sd 0.13.11
        // indexed past the end here (read_char_string) and, with panic = "abort", took the whole app down.
        let hinfo = dns(1, &rr(&name(&["a", "local"]), 13, &[]));
        assert!(hinfo.len() <= 32);
        mdns_sd::fuzz_api::parse_packet(&hinfo);
        // HINFO with a CPU string whose length runs past the end, and with nothing after it
        mdns_sd::fuzz_api::parse_packet(&dns(1, &rr(&name(&["a", "local"]), 13, &[9, b'x'])));
        // A valid announcement of our service (PTR, SRV, TXT, A), then every truncation and seeded byte changes.
        let inst = name(&["trellis-abc234", "_trellis-p2p", "_tcp", "local"]);
        let mut body = rr(&name(&["_trellis-p2p", "_tcp", "local"]), 12, &inst);
        let mut srv = vec![0, 0, 0, 0, 0x9c, 0x40];
        srv.extend(name(&["trellis-abc234", "local"]));
        body.extend(rr(&inst, 33, &srv));
        body.extend(rr(&inst, 16, b"\x03v=1\x16t=00112233445566778899"));
        body.extend(rr(&name(&["trellis-abc234", "local"]), 1, &[192, 168, 1, 20]));
        body.extend(rr(&name(&["a", "local"]), 13, &[3, b'c', b'p', b'u', 2, b'o', b's']));
        let good = dns(5, &body);
        mdns_sd::fuzz_api::parse_packet(&good);
        for n in 0..good.len() {
            mdns_sd::fuzz_api::parse_packet(&good[..n]);
        }
        let mut seed: u64 = 0x2545_f491_4f6c_dd1d;
        for _ in 0..4000 {
            let mut v = good.clone();
            for _ in 0..1 + (seed % 4) {
                seed ^= seed << 13;
                seed ^= seed >> 7;
                seed ^= seed << 17;
                let i = (seed as usize) % v.len();
                v[i] = (seed >> 32) as u8;
            }
            let cut = 12 + (seed as usize >> 8) % (v.len() - 11);
            mdns_sd::fuzz_api::parse_packet(&v[..cut]);
        }
    }

    #[test]
    fn closed_connections_free_their_slots() {
        // P2P-10: dropped inbound connections no longer hold the listener's slots
        let lim = Limits {
            max_inbound: 3,
            per_ip_inbound: 3,
            max_conns: 4,
            ..Limits::default()
        };
        let b = Lan::new(lim, true);
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        for round in 0..3 {
            let socks: Vec<TcpStream> = (0..3).map(|_| TcpStream::connect(("127.0.0.1", pb)).unwrap()).collect();
            let mut got = 0;
            assert!(
                wait(
                    || {
                        got += b.accept().len();
                        got >= 3
                    },
                    2000
                ),
                "round {}: all three admitted",
                round
            );
            drop(socks); // the peers go away; nobody here reads those connections
            std::thread::sleep(Duration::from_millis(400));
        }
        b.stop();
    }

    #[test]
    fn a_forged_announcement_does_not_move_a_known_handle() {
        // P2P-11: the same name announced again from another address or port only adds a candidate tried after it
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let dead = {
            let l = TcpListener::bind(("127.0.0.1", 0)).unwrap();
            l.local_addr().unwrap().port()
        }; // closed again
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).unwrap();
        assert_eq!(a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, dead).unwrap(), h);
        let c = a.connect(&h).expect("still reaches the first-seen address");
        assert!(wait(|| !b.accept().is_empty(), 2000), "the real device took the connection");
        a.close(&c);
        // a handle whose first address fails tries the next, and the failed one moves to the back
        let h2 = a.add_discovered(&full("cccccc"), "44556677ccdd", "", &LO, dead).unwrap();
        a.add_discovered(&full("cccccc"), "44556677ccdd", "", &LO, pb).unwrap();
        assert!(a.connect(&h2).is_ok(), "the second candidate");
        a.stop();
        b.stop();
    }

    #[test]
    fn a_page_load_reset_closes_everything() {
        // P2P-09: what lib.rs on_page_load runs for the main window
        let sv = Service {
            lan: lan(),
            mdns: Mutex::new(None),
        };
        let port = sv.lan.start("aaaaaa", "00112233aabb", "").unwrap();
        sv.lan.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, port + 1).unwrap();
        sv.reset();
        assert!(!sv.lan.is_on() && sv.lan.discover().is_empty());
        assert!(
            wait(
                || TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(200)).is_err(),
                2000
            ),
            "the port is closed"
        );
    }

    #[test]
    fn stop_closes_connections_and_forgets_handles() {
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb", "").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &LO, pb).unwrap();
        let ca = a.connect(&h).unwrap();
        let mut inc = vec![];
        assert!(wait(
            || {
                inc.extend(b.accept());
                !inc.is_empty()
            },
            2000
        ));
        b.stop();
        assert!(b.recv(&inc[0]).is_err(), "b forgot its connections");
        assert!(wait(|| a.recv(&ca).map_or(true, |(_, c)| c), 2000), "a sees b's side close");
        assert!(a.add_discovered(&full("cccccc"), "44556677ccdd", "", &LO, pb).is_some());
        a.stop();
        assert!(a.discover().is_empty());
        assert!(
            a.add_discovered(&full("cccccc"), "44556677ccdd", "", &LO, pb).is_none(),
            "nothing is discovered while off"
        );
    }

    fn iface(ip: &str, mask: &str, p2p: bool) -> IfaceV4 {
        named("eth0", ip, mask, p2p)
    }
    fn named(name: &str, ip: &str, mask: &str, p2p: bool) -> IfaceV4 {
        IfaceV4 {
            name: name.into(),
            ip: ip.parse().unwrap(),
            netmask: mask.parse().unwrap(),
            p2p,
        }
    }
    fn ip(s: &str) -> IpAddr {
        s.parse().unwrap()
    }
    /// A Lan reading its interfaces from a list the test can change (loopback not counted, as in the app).
    fn lan_on(list: Vec<IfaceV4>, ttl: Duration) -> (Lan, Arc<Mutex<Vec<IfaceV4>>>) {
        let cell = Arc::new(Mutex::new(list));
        let c2 = cell.clone();
        let l = Lan::with_ifaces(
            Limits {
                ifaces_ttl: ttl,
                ..Limits::default()
            },
            false,
            Arc::new(move || c2.locked().clone()),
        );
        (l, cell)
    }

    #[test]
    fn an_address_on_an_own_public_subnet_is_accepted() {
        // owner decision (plan "P8 / S11 status", option b): an office that gives machines public addresses
        let (l, _) = lan_on(vec![iface("203.0.113.10", "255.255.255.0", false)], Duration::from_secs(30));
        assert!(l.addr_ok(&ip("203.0.113.77")), "a neighbour on this computer's own segment");
        assert!(l.addr_ok(&ip("192.168.1.5")), "private addresses stay accepted");
        assert!(
            !l.addr_ok(&ip("203.0.113.0")) && !l.addr_ok(&ip("203.0.113.255")),
            "not the network or broadcast address"
        );
        assert!(!l.addr_ok(&ip("203.0.114.7")) && !l.addr_ok(&ip("8.8.8.8")), "outside the segment: refused");
        assert!(!l.addr_ok(&ip("0.0.0.0")) && !l.addr_ok(&ip("255.255.255.255")) && !l.addr_ok(&ip("224.0.0.251")) && !l.addr_ok(&ip("127.0.0.1")));
        assert!(!l.addr_ok(&ip("2001:db8::1")), "IPv4 only");
        // the same rule for discovered addresses: only the in-segment one is kept, and dialling re-checks it
        l.start("aaaaaa", "00112233aabb", "").unwrap();
        assert!(
            l.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &[ip("198.51.100.4")], 4000).is_none(),
            "a public address elsewhere"
        );
        let h = l.add_discovered(&full("cccccc"), "44556677ccdd", "", &[ip("198.51.100.4"), ip("203.0.113.20")], 4000);
        assert!(h.is_some(), "the in-segment address makes it usable");
        assert!(
            l.add_discovered(&full("dddddd"), "44556677ccdd", "", &[ip("203.0.113.20")], 80).is_none(),
            "port >= 1024 still"
        );
        l.stop();
    }

    #[test]
    fn host_routes_point_to_point_links_and_broken_masks_open_nothing() {
        let list = vec![
            iface("203.0.113.10", "255.255.255.255", false), // /32
            iface("198.51.100.1", "255.255.255.254", false), // /31
            iface("100.64.5.6", "255.255.255.0", true),      // a VPN tunnel
            iface("8.8.4.4", "0.0.0.0", false),              // /0
            iface("9.9.9.9", "128.0.0.0", false),            // /1
            iface("11.1.1.1", "255.0.255.0", false),         // not contiguous
            iface("127.0.0.1", "255.0.0.0", false),          // loopback
            iface("0.0.0.0", "255.255.255.0", false),
        ];
        assert!(own_subnets(&list).is_empty(), "{:?}", own_subnets(&list));
        let (l, _) = lan_on(list, Duration::from_secs(30));
        for a in [
            "203.0.113.11",
            "198.51.100.0",
            "100.64.5.7",
            "8.8.8.8",
            "1.2.3.4",
            "9.9.9.10",
            "11.1.2.1",
            "127.0.0.2",
        ] {
            assert!(!l.addr_ok(&ip(a)), "{} must stay refused", a);
        }
        assert_eq!(
            own_subnets(&[iface("10.1.2.3", "255.0.0.0", false)]),
            vec![(0x0a00_0000, 0xff00_0000)],
            "/8 is the widest taken"
        );
    }

    #[test]
    fn the_rule_follows_the_interfaces_when_they_change() {
        let (l, cell) = lan_on(vec![iface("203.0.113.10", "255.255.255.0", false)], Duration::ZERO);
        assert!(l.addr_ok(&ip("203.0.113.50")));
        *cell.locked() = vec![iface("198.51.100.10", "255.255.255.128", false)]; // the laptop moved
        assert!(!l.addr_ok(&ip("203.0.113.50")), "the old segment is gone");
        assert!(l.addr_ok(&ip("198.51.100.100")) && !l.addr_ok(&ip("198.51.100.200")), "the new /25 only");
        // with a long reuse time the list is read at each start
        let (l2, cell2) = lan_on(vec![], Duration::from_secs(3600));
        assert!(!l2.addr_ok(&ip("203.0.113.50")));
        *cell2.locked() = vec![iface("203.0.113.10", "255.255.255.0", false)];
        assert!(!l2.addr_ok(&ip("203.0.113.50")), "reused until the next start");
        l2.start("aaaaaa", "00112233aabb", "").unwrap();
        assert!(l2.addr_ok(&ip("203.0.113.50")), "a start reads the interfaces again");
        l2.stop();
        // a handle found while the segment was ours is not dialled once it is gone (connect re-checks)
        let (l3, cell3) = lan_on(vec![iface("203.0.113.10", "255.255.255.0", false)], Duration::ZERO);
        l3.start("aaaaaa", "00112233aabb", "").unwrap();
        let h3 = l3.add_discovered(&full("bbbbbb"), "44556677ccdd", "", &[ip("203.0.113.50")], 4000).unwrap();
        *cell3.locked() = vec![];
        assert_eq!(l3.connect(&h3).unwrap_err(), "no address", "refused before any connection attempt");
        l3.stop();
    }

    #[test]
    fn inbound_sources_use_the_same_rule() {
        // loopback is not counted (app setting) and no interface list opens it: a connection from 127.0.0.1 is closed
        let (b, _) = lan_on(
            vec![iface("127.0.0.1", "255.0.0.0", false), iface("203.0.113.10", "255.255.255.0", false)],
            Duration::ZERO,
        );
        let pb = b.start("bbbbbb", "44556677ccdd", "").unwrap();
        let mut s = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        s.set_read_timeout(Some(Duration::from_millis(1500))).unwrap();
        let mut x = [0u8; 1];
        assert!(matches!(s.read(&mut x), Ok(0) | Err(_)), "closed without being admitted");
        std::thread::sleep(Duration::from_millis(100));
        assert!(b.accept().is_empty());
        b.stop();
    }

    #[test]
    fn vpn_and_virtual_interfaces_open_nothing() {
        // review: on Windows WireGuard / wintun (type 53) and OpenVPN TAP (type 6) are not flagged point-to-point
        let vpns = [
            named("Tailscale", "100.101.102.103", "255.192.0.0", false), // Windows, CGNAT /10
            named("tailscale0", "100.101.102.103", "255.255.255.255", false),
            named("wg0", "198.51.100.2", "255.255.255.0", false),
            named("office", "203.0.113.2", "255.255.255.0", true), // a WireGuard tunnel the user named, flagged p2p
            named("WireGuard Tunnel", "198.51.100.2", "255.255.255.0", false),
            named("OpenVPN TAP-Windows6", "198.51.100.9", "255.255.255.0", false),
            named("OpenVPN Wintun", "198.51.100.9", "255.255.255.0", false),
            named("tap0", "198.51.100.9", "255.255.255.0", false),
            named("tun0", "198.51.100.9", "255.255.255.0", false),
            named("utun4", "198.51.100.9", "255.255.255.0", false),
            named("ztabcdef12", "198.51.100.9", "255.255.255.0", false),
            named("ZeroTier One [8056c2e21c000001]", "198.51.100.9", "255.255.255.0", false),
            named("ppp0", "198.51.100.9", "255.255.255.0", false),
            named("ipsec0", "198.51.100.9", "255.255.255.0", false),
            named("vEthernet (WSL)", "198.51.100.9", "255.255.255.0", false),
            named("VirtualBox Host-Only Network", "198.51.100.9", "255.255.255.0", false),
            named("Ethernet 3", "100.64.0.5", "255.255.255.0", false), // any interface with a CGNAT address
        ];
        for v in &vpns {
            assert!(own_subnets(std::slice::from_ref(v)).is_empty(), "{} must open nothing", v.name);
        }
        let (l, _) = lan_on(vpns.to_vec(), Duration::from_secs(30));
        for a in ["100.101.102.104", "100.64.0.6", "198.51.100.3", "198.51.100.10", "203.0.113.3"] {
            assert!(!l.addr_ok(&ip(a)), "{} must stay refused", a);
        }
        // a real segment next to them still works, a CGNAT address never passes through a wide subnet, private stays
        let (l2, _) = lan_on(
            vec![
                named("Ethernet", "203.0.113.10", "255.255.255.0", false),
                named("en0", "100.1.2.3", "255.0.0.0", false),
                named("Tailscale", "100.70.0.1", "255.192.0.0", false),
            ],
            Duration::from_secs(30),
        );
        assert!(l2.addr_ok(&ip("203.0.113.20")) && l2.addr_ok(&ip("100.1.9.9")));
        assert!(
            !l2.addr_ok(&ip("100.70.0.2")) && !l2.addr_ok(&ip("100.127.255.1")),
            "CGNAT never opens through the subnet rule"
        );
        assert!(
            l2.addr_ok(&ip("10.1.2.3")) && l2.addr_ok(&ip("192.168.0.4")),
            "the private-range rule is unchanged"
        );
        // names that only look similar are ordinary segments
        for n in ["eth0", "enp3s0", "en0", "wlan0", "wlp2s0", "Ethernet", "Wi-Fi", "WLAN"] {
            assert!(!is_virtual(&named(n, "203.0.113.10", "255.255.255.0", false)), "{} is a real segment", n);
        }
    }
}
