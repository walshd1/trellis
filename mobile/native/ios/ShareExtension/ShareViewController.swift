// Round 10 clean-room build (row 27): Share to Inbox on iOS. Accepts text, a URL and up to 5 images or PDFs (20 MB each),
// shows a small sheet (title pre-filled: the shared title, else the text's first line, else the URL; an optional note; Save)
// and writes one capture item into the App Group queue (Shared/TrellisQueue.swift). The app imports it into the Inbox on
// its next launch or resume. Never touches the task store. Not built or run in CI here.
import UIKit
import UniformTypeIdentifiers

final class ShareViewController: UIViewController {
    private let titleField = UITextField()
    private let noteView = UITextView()
    private let status = UILabel()
    private var sharedText: String?
    private var sharedURL: String?
    private var sharedTitle: String?
    private var files: [CaptureQueue.File] = []

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let bar = UINavigationBar()
        let item = UINavigationItem(title: NSLocalizedString("Add to Trellis", comment: "share sheet title"))
        item.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancel))
        item.rightBarButtonItem = UIBarButtonItem(title: NSLocalizedString("Save", comment: "save"), style: .done, target: self, action: #selector(save))
        bar.items = [item]
        titleField.placeholder = NSLocalizedString("Title", comment: "task title")
        titleField.borderStyle = .roundedRect
        titleField.accessibilityLabel = titleField.placeholder
        noteView.font = .preferredFont(forTextStyle: .body)
        noteView.layer.borderColor = UIColor.separator.cgColor
        noteView.layer.borderWidth = 1
        noteView.layer.cornerRadius = 6
        noteView.accessibilityLabel = NSLocalizedString("Note (optional)", comment: "note")
        status.font = .preferredFont(forTextStyle: .footnote)
        status.textColor = .secondaryLabel
        status.numberOfLines = 0
        let stack = UIStackView(arrangedSubviews: [bar, titleField, noteView, status])
        stack.axis = .vertical
        stack.spacing = 12
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
            noteView.heightAnchor.constraint(equalToConstant: 120),
        ])
        loadItems()
    }

    /// Read what was shared: only plain text, one URL, and images / PDFs within the limits.
    private func loadItems() {
        let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
        sharedTitle = items.compactMap { $0.attributedContentText?.string }.first { !$0.isEmpty }
        let group = DispatchGroup()
        for p in items.flatMap({ $0.attachments ?? [] }) {
            if p.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                group.enter()
                p.loadItem(forTypeIdentifier: UTType.url.identifier) { v, _ in
                    if let u = v as? URL, ["http", "https"].contains(u.scheme?.lowercased() ?? "") { DispatchQueue.main.async { self.sharedURL = self.sharedURL ?? u.absoluteString } }
                    group.leave()
                }
            } else if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                group.enter()
                p.loadItem(forTypeIdentifier: UTType.plainText.identifier) { v, _ in
                    if let s = v as? String { DispatchQueue.main.async { self.sharedText = String((((self.sharedText.map { $0 + "\n" }) ?? "") + s).prefix(20000)) } }
                    group.leave()
                }
            } else if self.files.count < CaptureQueue.maxFiles, let kind = [UTType.pdf, UTType.png, UTType.jpeg, UTType.gif, UTType.heic, UTType.webP].first(where: { p.hasItemConformingToTypeIdentifier($0.identifier) }) {
                group.enter()
                p.loadDataRepresentation(forTypeIdentifier: kind.identifier) { data, _ in
                    if let d = data, d.count <= CaptureQueue.maxBytes, let mime = kind.preferredMIMEType {
                        let name = (p.suggestedName ?? "file") + "." + (kind.preferredFilenameExtension ?? "bin")
                        DispatchQueue.main.async { if self.files.count < CaptureQueue.maxFiles { self.files.append(.init(data: d, type: mime, ext: kind.preferredFilenameExtension ?? "", name: name)) } }
                    }
                    group.leave()
                }
            }
        }
        group.notify(queue: .main) {
            let firstLine = self.sharedText?.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.first { !$0.isEmpty }
            self.titleField.text = self.sharedTitle ?? firstLine ?? self.sharedURL ?? ""
            if !self.files.isEmpty { self.status.text = String(format: NSLocalizedString("%d file(s) attached", comment: "files"), self.files.count) }
        }
    }

    @objc private func cancel() { extensionContext?.cancelRequest(withError: NSError(domain: "Trellis", code: 0)) }

    @objc private func save() {
        let title = titleField.text?.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            // a title the person kept or typed skips the page-title lookup for the link (N1)
            try CaptureQueue.add(title: title, text: sharedText, url: sharedURL, note: noteView.text, files: files, source: "share")
            extensionContext?.completeRequest(returningItems: nil)
        } catch {
            status.text = error.localizedDescription
        }
    }
}
