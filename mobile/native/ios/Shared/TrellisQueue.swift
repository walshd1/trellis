// Round 10 clean-room build (rows 27, 246): the App Group capture queue, shared by the app, the Share Extension and the
// App Intents targets (no Capacitor here). The extension and the intents never touch the task store: they only add items
// that the app imports into the Inbox (js/platform/native-shell.js importQueue) and deletes.
import Foundation

let trellisAppGroupID = "group.app.trellis.tasks"
let trellisQueueNotification = "app.trellis.tasks.queue"

enum AppGroupFiles {
    static var root: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: trellisAppGroupID) }
    /// Only names the app itself uses: "snapshot", "locked", "queue/<safe file name>". No "..", no absolute paths.
    static func url(_ name: String) -> URL? {
        guard let root = root else { return nil }
        let ok = name == "snapshot" || name == "locked" || name.range(of: "^queue/[A-Za-z0-9._-]{1,120}$", options: .regularExpression) != nil
        guard ok, !name.contains("..") else { return nil }
        return root.appendingPathComponent(name)
    }
}

/// Shared by the Share Extension and the intents: write one capture item (and its files) into the queue.
enum CaptureQueue {
    struct File { let data: Data; let type: String; let ext: String; let name: String }
    static let maxFiles = 5, maxBytes = 20 * 1_048_576
    static let allowed = ["image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif", "image/webp": "webp", "application/pdf": "pdf"]

    @discardableResult
    static func add(title: String?, text: String?, url: String?, note: String?, tags: [String] = [], project: String? = nil, due: String? = nil, confirm: Bool = false, files: [File] = [], source: String) throws -> String {
        guard let root = AppGroupFiles.root else { throw NSError(domain: "Trellis", code: 1, userInfo: [NSLocalizedDescriptionKey: "App Group missing"]) }
        let dir = root.appendingPathComponent("queue")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let id = UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(12).lowercased()
        let stamp = String(Int(Date().timeIntervalSince1970 * 1000))
        let base = "\(stamp)-\(id)"
        var atts: [[String: Any]] = []
        for (i, f) in files.prefix(maxFiles).enumerated() where f.data.count <= maxBytes && allowed[f.type] != nil {
            let fname = "\(base)-\(i).\(allowed[f.type]!)"
            try f.data.write(to: dir.appendingPathComponent(fname), options: .atomic)
            let safe = f.name.replacingOccurrences(of: "[\\\\/:*?\"<>|\\x00-\\x1f]", with: "_", options: .regularExpression)
            atts.append(["file": fname, "type": f.type, "size": f.data.count, "name": String(safe.prefix(120))])
        }
        var item: [String: Any] = ["v": 1, "id": String(id), "source": source, "createdAt": Int(Date().timeIntervalSince1970 * 1000), "confirm": confirm, "attachments": atts, "tags": tags]
        if let v = title, !v.isEmpty { item["title"] = String(v.prefix(500)) }
        if let v = text, !v.isEmpty { item["text"] = String(v.prefix(20000)) }
        if let v = url, !v.isEmpty { item["url"] = String(v.prefix(2000)) }
        if let v = note, !v.isEmpty { item["note"] = String(v.prefix(20000)) }
        if let v = project, !v.isEmpty { item["project"] = String(v.prefix(300)) }
        if let v = due { item["due"] = v }
        let json = try JSONSerialization.data(withJSONObject: item)
        try json.write(to: dir.appendingPathComponent(base + ".json"), options: .atomic)
        CFNotificationCenterPostNotification(CFNotificationCenterGetDarwinNotifyCenter(), CFNotificationName(trellisQueueNotification as CFString), nil, nil, true)
        return String(id)
    }
}
