// Round 10 clean-room build: registers the app's own Capacitor plugins (App Group files, EventKit calendar, name resolution).
// scripts/setup-native.js points Main.storyboard at this class instead of CAPBridgeViewController.
import Capacitor
import UIKit

class TrellisBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TrellisAppGroupPlugin())
        bridge?.registerPluginInstance(TrellisCalendarPlugin())
        bridge?.registerPluginInstance(TrellisNetPlugin()) // link previews: name resolution (platform.js httpPublic)
    }
}
