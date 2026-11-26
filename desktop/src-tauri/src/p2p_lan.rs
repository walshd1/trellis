//! Step P7a (docs/P2P-MULTIUSER-PLAN.md 1.2, 1.8; CONTRACT.md "Peer sync"): direct sync between paired devices on the
//! same local network, with no server. Off by default: nothing here runs until the web app calls `p2p_lan_start`
//! (Settings → Sync → "Sync directly between devices (Labs)" → "Local network (apps only)").
//!
//! This side only moves opaque bytes. Framing, the handshake, encryption, pairing, trust and revocation all stay in the
//! web app (lib/peer-proto.js, js/spaces/peer-sync.js, js/spaces/p2p-lan.js), exactly as over WebRTC. Being found on the
//! network proves nothing: a session still needs keys pinned in the signed roster (or the pairing secret).
//!
//! * Discovery: mDNS service `_trellis-p2p._tcp` (the `mdns-sd` crate, MIT OR Apache-2.0). The instance and host names
//!   are `trellis-<6 random base32>` chosen per start by the web app (no computer or device name: red team CRY-02); the
//!   only TXT entries are `v=1` and `t=<tag>`, an opaque value the web app derives from the group secret, the day, the
//!   instance and its device id, so only devices of the same group can tell who is who.
//! * Listener: TCP on a random port, bound only between `p2p_lan_start` and `p2p_lan_stop` (the accept thread drops
//!   the socket when stopped). Only connections from private or link-local addresses are taken (red team P2P-03: a
//!   computer with a public address would otherwise be reachable from the internet). At most 8 inbound connections at
//!   once, 2 per remote address, 30 accepted a minute; an inbound connection that sends nothing within 10 s is closed.
//!   mDNS runs on IPv4 interfaces only (P2P-04: IPv6 announcements could carry addresses derived from the hardware
//!   address, and no IPv6 link-local address can be dialled here anyway).
//! * Connecting: `p2p_connect(handle)` takes only a handle that discovery returned; there is no host or port parameter
//!   (red team SUP-04 / NAT-01: the bridge is no SSRF primitive). A resolved address must be a private or link-local
//!   LAN address (IPv4 10/8, 172.16/12, 192.168/16, 169.254/16; IPv6 fc00::/7) and the port at least 1024.
//! * Caps and backpressure: 256 KB per send, 1 MB queued to send per connection (`busy` past it: the caller retries),
//!   1 MB received but not yet read per connection (the reader stops reading, so TCP slows the peer down), 256 KB per
//!   read, 16 connections, 64 discovered services (when full, the one heard from longest ago makes room: P2P-05, so a
//!   burst of fake announcements cannot freeze discovery for good). A peer that does not read for 20 s is disconnected.
//!
//! Commands (the Capacitor plugin `TrellisP2P` of step P7b must answer the same shapes, see the plan's "P7b status"):
//!   p2p_lan_start {inst, tag} → {port}      p2p_lan_stop → null          p2p_discover → {peers: [{handle, inst, tag}]}
//!   p2p_connect {handle} → {conn}           p2p_accept → {conns: [id]}   p2p_send {conn, data: base64} → {queued}
//!   p2p_recv {conn} → {data: base64, closed}                             p2p_close {conn} → null
//! Event `p2p-lan` (no payload): something changed (a connection, data, a discovered service); the web app also polls.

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
/// Addresses a discovered service may be dialled at: private or link-local LAN addresses only (loopback in tests).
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

/* ---------------------------------------------------------------- base64 (standard alphabet, padded) */

const B64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub fn b64_encode(data: &[u8]) -> String {
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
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
    if b.len() % 4 != 0 {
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
        let mut b = self.buf.lock().unwrap();
        if !b.closed {
            b.closed = true;
            b.outq.clear();
            let _ = self.stream.shutdown(Shutdown::Both);
        }
        self.cv.notify_all();
    }
    fn is_closed(&self) -> bool {
        self.buf.lock().unwrap().closed
    }
}

#[derive(Clone, Debug)]
struct Peer {
    fullname: String,
    inst: String,
    tag: String,
    addrs: Vec<IpAddr>,
    port: u16,
    seen: Instant,
}

#[derive(Clone, Debug, Serialize, PartialEq)]
pub struct PeerOut {
    pub handle: String,
    pub inst: String,
    pub tag: String,
}

#[derive(Default)]
struct State {
    on: bool,
    gen: u64,
    port: u16,
    inst: String,
    tag: String,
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
}

impl Lan {
    pub fn new(limits: Limits, allow_loopback: bool) -> Lan {
        Lan { st: Arc::new(Mutex::new(State::default())), notify: Arc::new(Mutex::new(None)), limits, allow_loopback }
    }
    pub fn set_notify(&self, f: Notify) {
        *self.notify.lock().unwrap() = Some(f);
    }
    fn kick(&self) {
        let f = self.notify.lock().unwrap().clone();
        if let Some(f) = f {
            f();
        }
    }
    pub fn is_on(&self) -> bool {
        self.st.lock().unwrap().on
    }
    #[cfg(test)]
    pub fn port(&self) -> Option<u16> {
        let s = self.st.lock().unwrap();
        if s.on {
            Some(s.port)
        } else {
            None
        }
    }

    /// Bind the listener (once; a second call only changes the instance and tag) → the port.
    pub fn start(&self, inst: &str, tag: &str) -> Result<u16, String> {
        if !inst_ok(inst) || !tag_ok(tag) {
            return Err("bad instance or tag".into());
        }
        let mut s = self.st.lock().unwrap();
        if s.on {
            s.inst = inst.into();
            s.tag = tag.into();
            return Ok(s.port);
        }
        let host = if self.allow_loopback { Ipv4Addr::LOCALHOST } else { Ipv4Addr::UNSPECIFIED };
        let listener = TcpListener::bind((host, 0)).map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let port = listener.local_addr().map_err(|e| e.to_string())?.port();
        s.gen += 1;
        let gen = s.gen;
        s.on = true;
        s.port = port;
        s.inst = inst.into();
        s.tag = tag.into();
        drop(s);
        let me = self.clone();
        std::thread::spawn(move || me.accept_loop(listener, gen));
        Ok(port)
    }

    /// Close the listener and every connection, forget discovered services.
    pub fn stop(&self) {
        let conns: Vec<Arc<Conn>> = {
            let mut s = self.st.lock().unwrap();
            s.on = false;
            s.gen += 1;
            s.port = 0;
            s.peers.clear();
            s.incoming.clear();
            s.conns.drain().map(|(_, c)| c).collect()
        };
        for c in conns {
            c.close();
        }
        self.kick();
    }

    fn accept_loop(&self, listener: TcpListener, gen: u64) {
        loop {
            {
                let s = self.st.lock().unwrap();
                if !s.on || s.gen != gen {
                    break; // the listener is dropped here: the port closes
                }
            }
            match listener.accept() {
                Ok((stream, addr)) => self.admit(stream, addr),
                Err(ref e) if e.kind() == ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(20)),
                Err(_) => std::thread::sleep(Duration::from_millis(100)),
            }
        }
    }

    /// An inbound connection, unless a cap says no (then it is closed at once).
    fn admit(&self, stream: TcpStream, addr: SocketAddr) {
        let ip = addr.ip();
        if !lan_addr_ok(&ip, self.allow_loopback) {
            let _ = stream.shutdown(Shutdown::Both); // P2P-03: not from the local network
            return;
        }
        let id = {
            let mut s = self.st.lock().unwrap();
            let now = Instant::now();
            while s.accepts.front().map_or(false, |t| now.duration_since(*t) > Duration::from_secs(60)) {
                s.accepts.pop_front();
            }
            let inbound = s.conns.values().filter(|c| c.inbound && !c.is_closed()).count();
            let from_ip = s.conns.values().filter(|c| c.inbound && c.ip == ip && !c.is_closed()).count();
            if !s.on
                || s.accepts.len() >= self.limits.accepts_per_min
                || inbound >= self.limits.max_inbound
                || from_ip >= self.limits.per_ip_inbound
                || s.conns.len() >= self.limits.max_conns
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
            buf: Mutex::new(ConnBuf { inq: VecDeque::new(), outq: VecDeque::new(), closed: false, got_any: false }),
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
                let mut b = c.buf.lock().unwrap();
                while !b.closed && b.inq.len() >= self.limits.in_cap {
                    b = c.cv.wait_timeout(b, Duration::from_millis(250)).unwrap().0;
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
                    let mut b = c.buf.lock().unwrap();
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
                let mut b = c.buf.lock().unwrap();
                while !b.closed && b.outq.is_empty() {
                    b = c.cv.wait_timeout(b, Duration::from_millis(500)).unwrap().0;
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
    /// names, no usable address, a full table).
    pub fn add_discovered(&self, fullname: &str, tag: &str, addrs: &[IpAddr], port: u16) -> Option<String> {
        let inst = inst_of(fullname)?;
        if !tag_ok(tag) || port < 1024 {
            return None;
        }
        let mut list: Vec<IpAddr> = addrs.iter().copied().filter(|a| lan_addr_ok(a, self.allow_loopback)).collect();
        list.sort();
        list.dedup();
        list.truncate(4);
        if list.is_empty() {
            return None;
        }
        let mut s = self.st.lock().unwrap();
        if !s.on || inst == s.inst {
            return None;
        }
        let existing = s.peers.iter().find(|(_, p)| p.fullname == fullname).map(|(h, _)| h.clone());
        let handle = match existing {
            Some(h) => h,
            None => {
                if s.peers.len() >= self.limits.max_discovered {
                    // P2P-05: the service heard from longest ago makes room
                    let oldest = s.peers.iter().min_by_key(|(_, p)| p.seen).map(|(h, _)| h.clone());
                    if let Some(h) = oldest {
                        s.peers.remove(&h);
                    }
                }
                new_id()
            }
        };
        s.peers.insert(handle.clone(), Peer { fullname: fullname.into(), inst, tag: tag.into(), addrs: list, port, seen: Instant::now() });
        drop(s);
        self.kick();
        Some(handle)
    }
    pub fn remove_discovered(&self, fullname: &str) {
        let mut s = self.st.lock().unwrap();
        s.peers.retain(|_, p| p.fullname != fullname);
        drop(s);
        self.kick();
    }
    pub fn discover(&self) -> Vec<PeerOut> {
        let s = self.st.lock().unwrap();
        if !s.on {
            return vec![];
        }
        let mut v: Vec<PeerOut> = s.peers.iter().map(|(h, p)| PeerOut { handle: h.clone(), inst: p.inst.clone(), tag: p.tag.clone() }).collect();
        v.sort_by(|a, b| a.inst.cmp(&b.inst));
        v
    }

    /// Dial a discovered service by its handle (never a host or port from the caller) → a connection id.
    pub fn connect(&self, handle: &str) -> Result<String, String> {
        if !id_ok(handle) {
            return Err("unknown handle".into());
        }
        let peer = {
            let s = self.st.lock().unwrap();
            if !s.on {
                return Err("local network sync is off".into());
            }
            if s.conns.len() >= self.limits.max_conns {
                return Err("too many connections".into());
            }
            s.peers.get(handle).cloned().ok_or("unknown handle")?
        };
        let mut last = String::from("no address");
        for ip in &peer.addrs {
            if !lan_addr_ok(ip, self.allow_loopback) {
                continue;
            }
            match TcpStream::connect_timeout(&SocketAddr::new(*ip, peer.port), self.limits.connect_timeout) {
                Ok(stream) => {
                    let c = self.spawn_conn(stream, *ip, false).ok_or("socket setup failed")?;
                    let id = new_id();
                    let mut s = self.st.lock().unwrap();
                    if !s.on {
                        c.close();
                        return Err("local network sync is off".into());
                    }
                    if s.conns.len() >= self.limits.max_conns {
                        c.close(); // (another connect finished first)
                        return Err("too many connections".into());
                    }
                    s.conns.insert(id.clone(), c);
                    return Ok(id);
                }
                Err(e) => last = e.to_string(),
            }
        }
        Err(last)
    }

    /// Inbound connections the web app has not taken yet.
    pub fn accept(&self) -> Vec<String> {
        let mut s = self.st.lock().unwrap();
        s.incoming.drain(..).collect()
    }

    fn conn(&self, id: &str) -> Result<Arc<Conn>, String> {
        if !id_ok(id) {
            return Err("unknown connection".into());
        }
        self.st.lock().unwrap().conns.get(id).cloned().ok_or_else(|| "unknown connection".into())
    }

    /// Queue bytes (base64) to send → bytes now queued. `busy` when the queue would pass its cap (retry later).
    pub fn send(&self, id: &str, data: &str) -> Result<usize, String> {
        let c = self.conn(id)?;
        let bytes = b64_decode(data, self.limits.max_send)?;
        let mut b = c.buf.lock().unwrap();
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
        let mut b = c.buf.lock().unwrap();
        let n = b.inq.len().min(self.limits.recv_max);
        let data: Vec<u8> = b.inq.drain(..n).collect();
        let done = b.closed && b.inq.is_empty();
        drop(b);
        c.cv.notify_all();
        if done {
            self.st.lock().unwrap().conns.remove(id);
        }
        Ok((b64_encode(&data), done))
    }

    pub fn close(&self, id: &str) {
        if let Ok(c) = self.conn(id) {
            c.close();
            self.st.lock().unwrap().conns.remove(id);
        }
    }

    #[cfg(test)]
    pub fn conn_count(&self) -> usize {
        self.st.lock().unwrap().conns.len()
    }
    pub fn announce(&self) -> Option<(String, String, u16)> {
        let s = self.st.lock().unwrap();
        if s.on {
            Some((s.inst.clone(), s.tag.clone(), s.port))
        } else {
            None
        }
    }
}

/* ---------------------------------------------------------------- mDNS (mdns-sd) */

struct Mdns {
    daemon: mdns_sd::ServiceDaemon,
    fullname: String,
}

impl Mdns {
    fn start(lan: &Lan) -> Result<Mdns, String> {
        let (inst, tag, port) = lan.announce().ok_or("off")?;
        let daemon = mdns_sd::ServiceDaemon::new().map_err(|e| e.to_string())?;
        let _ = daemon.disable_interface(mdns_sd::IfKind::IPv6); // P2P-04
        let fullname = Self::register(&daemon, &inst, &tag, port)?;
        let rx = daemon.browse(SERVICE).map_err(|e| e.to_string())?;
        let lan2 = lan.clone();
        std::thread::spawn(move || {
            while let Ok(ev) = rx.recv() {
                match ev {
                    mdns_sd::ServiceEvent::ServiceResolved(info) => {
                        let tag = info.get_property_val_str("t").unwrap_or("").to_string();
                        let addrs: Vec<IpAddr> = info.get_addresses().iter().copied().collect();
                        lan2.add_discovered(info.get_fullname(), &tag, &addrs, info.get_port());
                    }
                    mdns_sd::ServiceEvent::ServiceRemoved(_, fullname) => lan2.remove_discovered(&fullname),
                    _ => {}
                }
            }
        });
        Ok(Mdns { daemon, fullname })
    }
    fn register(daemon: &mdns_sd::ServiceDaemon, inst: &str, tag: &str, port: u16) -> Result<String, String> {
        let name = format!("trellis-{}", inst);
        let host = format!("{}.local.", name);
        let props = [("v", "1"), ("t", tag)];
        let info = mdns_sd::ServiceInfo::new(SERVICE, &name, &host, "", port, &props[..]).map_err(|e| e.to_string())?.enable_addr_auto();
        let fullname = info.get_fullname().to_string();
        daemon.register(info).map_err(|e| e.to_string())?;
        Ok(fullname)
    }
    /// A new instance or tag (the web app's tag changes every day): announce again under it.
    fn reannounce(&mut self, lan: &Lan) -> Result<(), String> {
        let (inst, tag, port) = lan.announce().ok_or("off")?;
        let _ = self.daemon.unregister(&self.fullname);
        self.fullname = Self::register(&self.daemon, &inst, &tag, port)?;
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

fn service() -> &'static Service {
    static S: OnceLock<Service> = OnceLock::new();
    S.get_or_init(|| Service { lan: Lan::new(Limits::default(), false), mdns: Mutex::new(None) })
}

/* ---------------------------------------------------------------- commands */

#[derive(Serialize)]
pub struct Started {
    port: u16,
}
#[derive(Serialize)]
pub struct Discovered {
    peers: Vec<PeerOut>,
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
pub fn p2p_lan_start(app: tauri::AppHandle, inst: String, tag: String) -> Result<Started, String> {
    use tauri::Emitter;
    let sv = service();
    let was_on = sv.lan.is_on();
    let port = sv.lan.start(&inst, &tag)?;
    sv.lan.set_notify(Arc::new(move || {
        let _ = app.emit("p2p-lan", ());
    }));
    let mut m = sv.mdns.lock().unwrap();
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
    let sv = service();
    if let Some(md) = sv.mdns.lock().unwrap().take() {
        md.stop();
    }
    sv.lan.stop();
}

#[tauri::command]
pub fn p2p_discover() -> Discovered {
    Discovered { peers: service().lan.discover() }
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
        assert!(!ok("127.0.0.1") && !ok("8.8.8.8") && !ok("0.0.0.0") && !ok("224.0.0.251") && !ok("255.255.255.255") && !ok("::1") && !ok("fe80::1") && !ok("2001:db8::1"));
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
        assert!(l.start("BAD", "00112233aabb").is_err());
        assert!(l.start("abc234", "zz").is_err());
        assert!(!l.is_on());
        let port = l.start("abc234", "00112233aabb").unwrap();
        assert!(port >= 1024);
        assert_eq!(l.start("abc235", "00112233aabc").unwrap(), port, "a second start keeps the listener, changes the names");
        assert!(TcpStream::connect(("127.0.0.1", port)).is_ok(), "listening while on");
        l.stop();
        assert!(!l.is_on() && l.port().is_none());
        assert!(wait(|| TcpStream::connect_timeout(&SocketAddr::from(([127, 0, 0, 1], port)), Duration::from_millis(200)).is_err(), 2000), "the port closes once off");
        assert!(l.accept().is_empty() && l.discover().is_empty());
    }

    #[test]
    fn connect_only_by_discovered_handle() {
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
        // nothing discovered: no handle works, whatever the caller makes up (there is no host or port parameter at all)
        assert_eq!(a.connect("0123456789abcdef").unwrap_err(), "unknown handle");
        assert_eq!(a.connect("127.0.0.1:1234").unwrap_err(), "unknown handle");
        assert_eq!(a.connect("").unwrap_err(), "unknown handle");
        // discovery refuses its own instance, bad names and tags, low ports and addresses outside the LAN
        assert!(a.add_discovered(&full("aaaaaa"), "00112233aabb", &LO, pb).is_none(), "own instance");
        assert!(a.add_discovered(&full("BBBBBB"), "44556677ccdd", &LO, pb).is_none());
        assert!(a.add_discovered(&full("bbbbbb"), "nothex!", &LO, pb).is_none());
        assert!(a.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, 80).is_none(), "privileged port");
        let strict = Lan::new(Limits::default(), false);
        strict.start("cccccc", "00112233aabb").unwrap();
        assert!(strict.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, pb).is_none(), "loopback is no LAN address");
        assert!(strict.add_discovered(&full("bbbbbb"), "44556677ccdd", &["8.8.8.8".parse().unwrap()], pb).is_none(), "nor a public one");
        strict.stop();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, pb).unwrap();
        assert_eq!(a.add_discovered(&full("bbbbbb"), "44556677ccee", &LO, pb).unwrap(), h, "the same service keeps its handle");
        assert_eq!(a.discover(), vec![PeerOut { handle: h.clone(), inst: "bbbbbb".into(), tag: "44556677ccee".into() }]);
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
        a.start("aaaaaa", "00112233aabb").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, pb).unwrap();
        let ca = a.connect(&h).unwrap();
        let mut inc = vec![];
        assert!(wait(|| { inc.extend(b.accept()); !inc.is_empty() }, 2000));
        let cb = inc[0].clone();
        let msg: Vec<u8> = (0..200_000u32).map(|i| (i % 251) as u8).collect();
        for part in msg.chunks(100_000) {
            a.send(&ca, &b64_encode(part)).unwrap();
        }
        assert_eq!(read_n(&b, &cb, msg.len(), 5000), msg);
        b.send(&cb, &b64_encode(b"\x00\x00\x00\x05\x01{bad")).unwrap(); // malformed for the protocol: still just bytes here
        assert_eq!(read_n(&a, &ca, 9, 2000), b"\x00\x00\x00\x05\x01{bad");
        b.close(&cb);
        assert!(wait(|| a.recv(&ca).map(|(_, closed)| closed).unwrap_or(true), 2000), "the other end sees the close");
        assert_eq!(a.recv(&ca).unwrap_err(), "unknown connection", "a closed connection is forgotten once read");
        a.stop();
        b.stop();
    }

    #[test]
    fn send_caps_and_backpressure() {
        let lim = Limits { out_cap: 300_000, in_cap: 64 * 1024, ..Limits::default() };
        let (a, b) = (Lan::new(lim.clone(), true), Lan::new(lim, true));
        a.start("aaaaaa", "00112233aabb").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, pb).unwrap();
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
        let lim = Limits { max_inbound: 3, per_ip_inbound: 2, first_byte: Duration::from_millis(300), ..Limits::default() };
        let b = Lan::new(lim, true);
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
        let s1 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let s2 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let mut s3 = TcpStream::connect(("127.0.0.1", pb)).unwrap();
        let mut got = vec![];
        assert!(wait(|| { got.extend(b.accept()); got.len() >= 2 }, 2000));
        std::thread::sleep(Duration::from_millis(100));
        got.extend(b.accept());
        assert_eq!(got.len(), 2, "at most 2 at once from one address");
        s3.set_read_timeout(Some(Duration::from_millis(1000))).unwrap();
        let mut x = [0u8; 1];
        assert!(matches!(s3.read(&mut x), Ok(0) | Err(_)), "the third is closed at once");
        // connections that never send a byte are closed after first_byte
        assert!(wait(|| got.iter().all(|id| b.recv(id).map(|(_, c)| c).unwrap_or(true)), 3000), "silent inbound connections close");
        drop((s1, s2));
        b.stop();
    }

    #[test]
    fn only_lan_sources_are_taken() {
        // P2P-03: with loopback not counted as the local network, a connection from 127.0.0.1 is refused at once
        let b = Lan::new(Limits::default(), false);
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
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
        let a = Lan::new(Limits { max_discovered: 4, ..Limits::default() }, true);
        a.start("aaaaaa", "00112233aabb").unwrap();
        let names = ["bbbbbb", "cccccc", "dddddd", "eeeeee"];
        for n in names {
            assert!(a.add_discovered(&full(n), "44556677ccdd", &LO, 4000).is_some());
            std::thread::sleep(Duration::from_millis(2));
        }
        let h = a.add_discovered(&full("ffffff"), "44556677ccdd", &LO, 4000).expect("room was made");
        let list = a.discover();
        assert_eq!(list.len(), 4);
        assert!(list.iter().any(|p| p.handle == h) && !list.iter().any(|p| p.inst == "bbbbbb"), "the oldest went");
        a.stop();
    }

    #[test]
    fn stop_closes_connections_and_forgets_handles() {
        let (a, b) = (lan(), lan());
        a.start("aaaaaa", "00112233aabb").unwrap();
        let pb = b.start("bbbbbb", "44556677ccdd").unwrap();
        let h = a.add_discovered(&full("bbbbbb"), "44556677ccdd", &LO, pb).unwrap();
        let ca = a.connect(&h).unwrap();
        let mut inc = vec![];
        assert!(wait(|| { inc.extend(b.accept()); !inc.is_empty() }, 2000));
        b.stop();
        assert!(b.recv(&inc[0]).is_err(), "b forgot its connections");
        assert!(wait(|| a.recv(&ca).map(|(_, c)| c).unwrap_or(true), 2000), "a sees b's side close");
        assert!(a.add_discovered(&full("cccccc"), "44556677ccdd", &LO, pb).is_some());
        a.stop();
        assert!(a.discover().is_empty());
        assert!(a.add_discovered(&full("cccccc"), "44556677ccdd", &LO, pb).is_none(), "nothing is discovered while off");
    }
}
