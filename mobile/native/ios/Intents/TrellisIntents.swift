// Round 10 clean-room build (row 246): Apple Shortcuts and Siri actions (App Intents, iOS 16+). Not built or run in CI here.
//   Capture in Trellis   opens the app on the capture sheet, pre-filled for the person to confirm (queue item with confirm)
//   Add to Trellis Inbox adds silently (queue item; the app imports it at once when running, through the Darwin notification)
//   Open list            opens Inbox, Focus, Next, Waiting, Someday, Projects, Review or Calendar (trellis://show?id=…)
//   Get tasks            titles and ids from the read-only snapshot the app writes after each save; while App Lock is on there
//                        is no snapshot and the action answers "Unlock Trellis first"
// The intents write only to the App Group queue (Shared/TrellisQueue.swift); they never read or change the task store.
import AppIntents
import Foundation
import UIKit

@available(iOS 16.0, *)
struct CaptureInTrellisIntent: AppIntent {
    static var title: LocalizedStringResource = "Capture in Trellis"
    static var description = IntentDescription("Opens Trellis with a new task filled in, for you to check and add.")
    static var openAppWhenRun = true
    @Parameter(title: "Title") var taskTitle: String
    @Parameter(title: "Note") var note: String?
    @Parameter(title: "Tags") var tags: [String]?
    @Parameter(title: "Project") var project: String?
    func perform() async throws -> some IntentResult {
        try CaptureQueue.add(title: taskTitle, text: nil, url: nil, note: note, tags: tags ?? [], project: project, confirm: true, source: "intent-capture")
        return .result()
    }
}

@available(iOS 16.0, *)
struct AddToInboxIntent: AppIntent {
    static var title: LocalizedStringResource = "Add to Trellis Inbox"
    static var description = IntentDescription("Adds a task to your Trellis Inbox without opening the app.")
    static var openAppWhenRun = false
    @Parameter(title: "Title") var taskTitle: String
    @Parameter(title: "Note") var note: String?
    @Parameter(title: "Tags") var tags: [String]?
    @Parameter(title: "Project") var project: String?
    @Parameter(title: "Due date") var due: Date?
    func perform() async throws -> some IntentResult & ProvidesDialog {
        var dueText: String? = nil
        if let d = due { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; dueText = f.string(from: d) }
        // also while App Lock is on: the capture is queued, nothing is revealed
        try CaptureQueue.add(title: taskTitle, text: nil, url: nil, note: note, tags: tags ?? [], project: project, due: dueText, source: "intent-add")
        return .result(dialog: "Added to your Trellis Inbox.")
    }
}

@available(iOS 16.0, *)
enum TrellisList: String, AppEnum {
    case inbox, focus, next, waiting, someday, projects, review, calendar
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "List"
    static var caseDisplayRepresentations: [TrellisList: DisplayRepresentation] = [
        .inbox: "Inbox", .focus: "Focus", .next: "Next", .waiting: "Waiting", .someday: "Someday", .projects: "Projects", .review: "Review", .calendar: "Calendar",
    ]
}

@available(iOS 16.0, *)
struct OpenListIntent: AppIntent {
    static var title: LocalizedStringResource = "Open list"
    static var description = IntentDescription("Opens a Trellis list.")
    static var openAppWhenRun = true
    @Parameter(title: "List", default: .inbox) var list: TrellisList
    @MainActor
    func perform() async throws -> some IntentResult {
        if let u = URL(string: "trellis://show?id=\(list.rawValue)") { await UIApplication.shared.open(u) }
        return .result()
    }
}

@available(iOS 16.0, *)
struct TrellisTaskEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Task"
    static var defaultQuery = Query()
    var id: String
    var title: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(title)") }
    struct Query: EntityQuery {
        func entities(for identifiers: [String]) async throws -> [TrellisTaskEntity] { [] }
    }
}

@available(iOS 16.0, *)
struct GetTasksIntent: AppIntent {
    static var title: LocalizedStringResource = "Get tasks"
    static var description = IntentDescription("Returns the titles and ids of tasks in a Trellis list.")
    static var openAppWhenRun = false
    @Parameter(title: "List", default: .inbox) var list: TrellisList
    @Parameter(title: "Limit", default: 20, inclusiveRange: (1, 50)) var limit: Int
    struct Locked: Error, CustomLocalizedStringResourceConvertible { var localizedStringResource: LocalizedStringResource { "Unlock Trellis first" } }
    func perform() async throws -> some IntentResult & ReturnsValue<[TrellisTaskEntity]> {
        guard let root = AppGroupFiles.root else { throw Locked() }
        if FileManager.default.fileExists(atPath: root.appendingPathComponent("locked").path) { throw Locked() }
        guard let d = try? Data(contentsOf: root.appendingPathComponent("snapshot")),
              let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let lists = o["lists"] as? [String: Any] else { return .result(value: []) }
        let key = list == .projects || list == .review || list == .calendar ? "next" : list.rawValue
        let items = (lists[key] as? [[String: Any]]) ?? []
        return .result(value: items.prefix(max(1, min(50, limit))).compactMap { x in
            guard let id = x["id"] as? String, let t = x["title"] as? String else { return nil }
            return TrellisTaskEntity(id: id, title: t)
        })
    }
}

@available(iOS 16.0, *)
struct TrellisShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: CaptureInTrellisIntent(), phrases: ["Capture in \(.applicationName)", "New task in \(.applicationName)"], shortTitle: "Capture", systemImageName: "square.and.pencil")
        AppShortcut(intent: AddToInboxIntent(), phrases: ["Add to \(.applicationName) Inbox", "Add a task to \(.applicationName)"], shortTitle: "Add to Inbox", systemImageName: "tray.and.arrow.down")
        AppShortcut(intent: OpenListIntent(), phrases: ["Open \(.applicationName)", "Show my \(.applicationName) list"], shortTitle: "Open list", systemImageName: "list.bullet")
    }
}
