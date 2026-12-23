import UIKit
import Social
import UniformTypeIdentifiers

class ShareViewController: UIViewController {
    private let appGroupId = "group.com.cutthecrap.app"
    private let sharedUrlKey = "sharedUrl"
    private let appScheme = "cutthecrap"

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        handleSharedContent()
    }

    private func handleSharedContent() {
        guard let extensionItems = extensionContext?.inputItems as? [NSExtensionItem] else {
            close()
            return
        }

        for item in extensionItems {
            guard let attachments = item.attachments else { continue }

            for provider in attachments {
                if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
                    provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { [weak self] item, _ in
                        guard let self = self else { return }
                        if let url = item as? URL {
                            self.saveAndOpen(url: url.absoluteString)
                        } else if let data = item as? Data, let url = URL(dataRepresentation: data, relativeTo: nil) {
                            self.saveAndOpen(url: url.absoluteString)
                        } else {
                            self.close()
                        }
                    }
                    return
                }

                if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                    provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { [weak self] item, _ in
                        guard let self = self else { return }
                        if let text = item as? String, let url = URL(string: text), url.scheme?.hasPrefix("http") == true {
                            self.saveAndOpen(url: text)
                        } else {
                            self.close()
                        }
                    }
                    return
                }
            }
        }

        close()
    }

    private func saveAndOpen(url: String) {
        // Save the URL to App Group UserDefaults
        if let userDefaults = UserDefaults(suiteName: appGroupId) {
            userDefaults.set(url, forKey: sharedUrlKey)
            userDefaults.synchronize()
        }

        // Open the main app via deep link
        let deepLink = "\(appScheme)://extract?url=\(url.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? url)"
        guard let deepLinkUrl = URL(string: deepLink) else {
            close()
            return
        }

        // Use the responder chain to open the URL
        var responder: UIResponder? = self
        while let r = responder {
            if let application = r as? UIApplication {
                application.open(deepLinkUrl, options: [:]) { [weak self] _ in
                    self?.close()
                }
                return
            }
            responder = r.next
        }

        // Fallback: open via shared application selector
        let selector = sel_registerName("openURL:")
        var currentResponder: UIResponder? = self
        while let r = currentResponder {
            if r.responds(to: selector) {
                r.perform(selector, with: deepLinkUrl)
                break
            }
            currentResponder = r.next
        }

        close()
    }

    private func close() {
        DispatchQueue.main.async {
            self.extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
        }
    }
}
