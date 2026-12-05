// Round 10 clean-room build (row 201): push tasks to an iOS calendar with EventKit (not built or run in CI here).
// JS: TrellisPlatform.cal (js/platform/platform.js capCal) → requestAccess / targets / find / upsert / delete. js/platform/native-shell.js
// decides what to write; this plugin writes only to the calendar id it is given and never changes or deletes an event that
// does not carry the task's marker (URL "trellis:task/<id>", repeated at the end of the notes).
import Capacitor
import EventKit
import Foundation

@objc(TrellisCalendarPlugin)
public class TrellisCalendarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrellisCalendarPlugin"
    public let jsName = "TrellisCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "targets", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "find", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "upsert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "delete", returnType: CAPPluginReturnPromise),
    ]
    private let store = EKEventStore()

    private func validMarker(_ m: String?) -> String? {
        guard let m = m, m.range(of: "^trellis:task/[A-Za-z0-9_-]{1,80}$", options: .regularExpression) != nil else { return nil }
        return m
    }
    private func ours(_ e: EKEvent, _ marker: String) -> Bool {
        e.url?.absoluteString == marker || (e.notes ?? "").hasSuffix(marker)
    }
    private func calendar(_ id: String?) -> EKCalendar? {
        guard let id = id, let c = store.calendar(withIdentifier: id), c.allowsContentModifications else { return nil }
        return c
    }
    private func byMarker(_ c: EKCalendar, _ marker: String) -> EKEvent? {
        let now = Date()
        let p = store.predicateForEvents(withStart: now.addingTimeInterval(-400 * 86400), end: now.addingTimeInterval(800 * 86400), calendars: [c])
        return store.events(matching: p).first { $0.url?.absoluteString == marker }
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        let done: (Bool, Error?) -> Void = { ok, _ in call.resolve(["granted": ok]) }
        if #available(iOS 17.0, *) { store.requestFullAccessToEvents(completion: done) } else { store.requestAccess(to: .event, completion: done) }
    }

    @objc func targets(_ call: CAPPluginCall) {
        // read-only and subscribed calendars are not offered
        let list = store.calendars(for: .event).filter { $0.allowsContentModifications && !$0.isSubscribed && $0.type != .birthday }
        call.resolve(["calendars": list.map { ["id": $0.calendarIdentifier, "title": $0.title, "account": $0.source.title, "writable": true] }])
    }

    @objc func find(_ call: CAPPluginCall) {
        guard let c = calendar(call.getString("calendarId")), let m = validMarker(call.getString("marker")) else { return call.resolve(["eventId": NSNull()]) }
        call.resolve(["eventId": byMarker(c, m)?.eventIdentifier ?? NSNull()])
    }

    @objc func upsert(_ call: CAPPluginCall) {
        guard let c = calendar(call.getString("calendarId")) else { return call.reject("That calendar can't be written to.") }
        guard let m = validMarker(call.getString("marker")) else { return call.reject("bad marker") }
        var e: EKEvent
        if let id = call.getString("eventId"), let found = store.event(withIdentifier: id) {
            guard ours(found, m) else { return call.reject("That event wasn't made by Trellis; it was left alone.") }
            e = found
        } else if let found = byMarker(c, m) {
            e = found
        } else {
            e = EKEvent(eventStore: store)
            e.calendar = c
        }
        let allDay = call.getBool("allDay") ?? false
        let df = DateFormatter(); df.locale = Locale(identifier: "en_US_POSIX"); df.timeZone = .current
        df.dateFormat = allDay ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm"
        guard let start = df.date(from: call.getString("start") ?? ""), let end0 = df.date(from: call.getString("end") ?? "") else { return call.reject("bad dates") }
        e.title = String((call.getString("title") ?? "").prefix(500))
        let notes = String((call.getString("notes") ?? "").prefix(8000))
        e.notes = notes.isEmpty ? m : notes + "\n\n" + m
        e.location = call.getString("location")
        e.isAllDay = allDay
        e.startDate = start
        e.endDate = allDay ? end0 : max(end0, start.addingTimeInterval(60))
        e.url = URL(string: m)
        do { try store.save(e, span: .thisEvent, commit: true); call.resolve(["eventId": e.eventIdentifier ?? ""]) }
        catch { call.reject("Couldn't write to \(c.title): \(error.localizedDescription)") }
    }

    @objc func delete(_ call: CAPPluginCall) {
        guard let m = validMarker(call.getString("marker")), let id = call.getString("eventId"), let e = store.event(withIdentifier: id) else { return call.resolve(["deleted": false]) }
        guard ours(e, m) else { return call.resolve(["deleted": false]) } // not ours: never deleted
        do { try store.remove(e, span: .thisEvent, commit: true); call.resolve(["deleted": true]) }
        catch { call.reject(error.localizedDescription) }
    }
}
