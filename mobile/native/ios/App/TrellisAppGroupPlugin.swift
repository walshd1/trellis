// Round 10 clean-room build (rows 27, 246): files the app shares with its Share Extension and App Intents through the App
// Group container "group.app.trellis.tasks" (not built or run in CI here; see scripts/setup-native.js).
//
//   queue/<time>-<id>.json   capture items written by the extension and the intents, imported and deleted by the app
//   queue/<time>-<id>-<n>.<ext>  their files (images, PDF), at most 5 per item and 20 MB each
//   snapshot                 the read-only list snapshot for "Get tasks" (ids, titles, status, due), excluded from backups
//   locked                   present while App Lock is on (the snapshot is removed then)
//
// JS: TrellisPlatform.appGroup (js/platform/platform.js) → list / read / readFile / write / remove, and a "queueChanged" event when an
// intent adds to the queue while the app runs (Darwin notification app.trellis.tasks.queue).
import Capacitor
import Foundation
// AppGroupFiles, CaptureQueue: Shared/TrellisQueue.swift (also in the Share Extension and Intents targets)

@objc(TrellisAppGroupPlugin)
public class TrellisAppGroupPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrellisAppGroupPlugin"
    public let jsName = "TrellisAppGroup"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readFile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        let center = CFNotificationCenterGetDarwinNotifyCenter()
        let observer = Unmanaged.passUnretained(self).toOpaque()
        CFNotificationCenterAddObserver(center, observer, { _, observer, _, _, _ in
            guard let observer = observer else { return }
            let plugin = Unmanaged<TrellisAppGroupPlugin>.fromOpaque(observer).takeUnretainedValue()
            DispatchQueue.main.async { plugin.notifyListeners("queueChanged", data: [:]) }
        }, trellisQueueNotification as CFString, nil, .deliverImmediately)
    }

    @objc func list(_ call: CAPPluginCall) {
        guard call.getString("dir") == "queue", let dir = AppGroupFiles.root?.appendingPathComponent("queue") else { return call.reject("unknown folder") }
        let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
        call.resolve(["names": names.filter { $0.range(of: "^[A-Za-z0-9._-]{1,120}$", options: .regularExpression) != nil }.sorted()])
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let u = AppGroupFiles.url(call.getString("name") ?? ""), let d = try? Data(contentsOf: u), d.count <= 1_048_576 else { return call.reject("not found") }
        call.resolve(["text": String(decoding: d, as: UTF8.self)])
    }

    @objc func readFile(_ call: CAPPluginCall) {
        guard let u = AppGroupFiles.url(call.getString("name") ?? ""), let d = try? Data(contentsOf: u), d.count <= 20 * 1_048_576 else { return call.reject("not found") }
        call.resolve(["data": d.base64EncodedString()])
    }

    @objc func write(_ call: CAPPluginCall) {
        let name = call.getString("name") ?? ""
        guard name == "snapshot" || name == "locked", var u = AppGroupFiles.url(name) else { return call.reject("the app writes only the snapshot and the lock marker") }
        do {
            try Data((call.getString("text") ?? "").utf8).write(to: u, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            var rv = URLResourceValues(); rv.isExcludedFromBackup = true; try? u.setResourceValues(rv)
            call.resolve()
        } catch { call.reject(error.localizedDescription) }
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let u = AppGroupFiles.url(call.getString("name") ?? "") else { return call.reject("unknown file") }
        try? FileManager.default.removeItem(at: u)
        call.resolve()
    }
}
