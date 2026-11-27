// Link previews (NET-05 follow-up; not built or run in CI here): resolve a host name to its addresses so the web app can
// refuse a public name that points into the local network before CapacitorHttp fetches it (CapacitorHttp has no such
// check). JS: js/platform/platform.js httpPublic / addrsOk; every address must pass js/notes/app-link-previews.js hostOk.
// Only resolves: no connection is made here. Registered by TrellisBridgeViewController.
import Capacitor
import Foundation

@objc(TrellisNetPlugin)
public class TrellisNetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrellisNetPlugin"
    public let jsName = "TrellisNet"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "resolve", returnType: CAPPluginReturnPromise),
    ]

    /// resolve({host}) → {addresses: ["93.184.216.34", "2606:2800::1", …]}; rejects when the name does not resolve.
    @objc func resolve(_ call: CAPPluginCall) {
        let host = call.getString("host") ?? ""
        guard host.count <= 253, host.range(of: "^[A-Za-z0-9.:-]+$", options: .regularExpression) != nil else { return call.reject("bad host") }
        DispatchQueue.global(qos: .userInitiated).async {
            var hints = addrinfo()
            hints.ai_family = AF_UNSPEC
            hints.ai_socktype = SOCK_STREAM
            var res: UnsafeMutablePointer<addrinfo>?
            guard getaddrinfo(host, nil, &hints, &res) == 0, let first = res else { return call.reject("not found") }
            defer { freeaddrinfo(first) }
            var out: [String] = []
            var p: UnsafeMutablePointer<addrinfo>? = first
            while let ai = p {
                var buf = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                if getnameinfo(ai.pointee.ai_addr, ai.pointee.ai_addrlen, &buf, socklen_t(buf.count), nil, 0, NI_NUMERICHOST) == 0 {
                    let s = String(cString: buf)
                    if !out.contains(s) { out.append(s) }
                }
                p = ai.pointee.ai_next
            }
            call.resolve(["addresses": out])
        }
    }
}
