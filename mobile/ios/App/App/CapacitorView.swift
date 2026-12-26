import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        FairwayBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// Registered locally, so the optional companion needs no external plugin package.
final class FairwayBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() { bridge?.registerPluginInstance(WatchCompanionPlugin()) }
}

import WatchConnectivity

@objc(WatchCompanionPlugin)
public class WatchCompanionPlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "WatchCompanionPlugin"
    public let jsName = "WatchCompanion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reply", returnType: CAPPluginReturnPromise)
    ]
    private var pending: [String: ([String: Any]) -> Void] = [:]
    private var latest: Data?
    public override func load() {
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }
    @objc func publish(_ call: CAPPluginCall) {
        guard let snapshot = call.getObject("snapshot"), let data = try? JSONSerialization.data(withJSONObject: snapshot) else { call.reject("Invalid round snapshot"); return }
        DispatchQueue.main.async {
            self.latest = data
            let session = WCSession.default
            if session.activationState == .activated && session.isPaired && session.isWatchAppInstalled {
                try? session.updateApplicationContext(["snapshot": data])
            }
            call.resolve()
        }
    }
    @objc func reply(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Missing command ID"); return }
        DispatchQueue.main.async { self.pending.removeValue(forKey: id)?(["accepted": call.getBool("accepted") ?? false]); call.resolve() }
    }
    public func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {}
    public func sessionDidBecomeInactive(_ session: WCSession) {}
    public func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    public func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async {
            if message["request"] as? String == "snapshot" { replyHandler(self.latest.map { ["snapshot": $0] } ?? [:]); return }
            guard let id = message["id"] as? String, self.pending[id] == nil,
                  let action = message["action"] as? [String: Any],
                  let data = self.latest,
                  let snapshot = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let updated = snapshot["updatedAt"] as? Double,
                  Date().timeIntervalSince1970 * 1000 - updated < 30000,
                  (action["roundId"] as? String) == (snapshot["roundId"] as? String),
                  (action["hole"] as? Int) == (snapshot["hole"] as? Int) else { replyHandler(["accepted": false]); return }
            self.pending[id] = replyHandler
            self.notifyListeners("command", data: ["id": id, "action": action])
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.pending.removeValue(forKey: id)?(["accepted": false]) }
        }
    }
}
