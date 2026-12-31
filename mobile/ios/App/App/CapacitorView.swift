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
import HealthKit

// The iPhone side of the Apple Watch app.
// - The round (snapshot) and the course pack go to the watch as its latest state.
// - Recent courses go as a queued transfer, so the watch can start a round on its own.
// - What the watch records while this phone is asleep arrives as queued transfers too. They are kept
//   on disk here until the golfer app takes them, so nothing is lost if the app is closed.
@objc(WatchCompanionPlugin)
public class WatchCompanionPlugin: CAPPlugin, CAPBridgedPlugin, WCSessionDelegate {
    public let identifier = "WatchCompanionPlugin"
    public let jsName = "WatchCompanion"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "publish", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reply", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "course", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "library", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ground", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "startWatch", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ack", returnType: CAPPluginReturnPromise)
    ]
    private var pending: [String: ([String: Any]) -> Void] = [:]
    private var latest: Data?
    private var pack: Data?
    private let queueKey = "ff.watch.queue"
    private let libraryKey = "ff.watch.library.sent"
    private let health = HKHealthStore()

    public override func load() {
        if WCSession.isSupported() { WCSession.default.delegate = self; WCSession.default.activate() }
    }
    private var ready: Bool {
        let s = WCSession.default
        return WCSession.isSupported() && s.activationState == .activated && s.isPaired && s.isWatchAppInstalled
    }
    private func pushContext() {
        guard ready else { return }
        var context: [String: Any] = [:]
        if let latest { context["snapshot"] = latest }
        if let pack { context["course"] = pack }
        if !context.isEmpty { try? WCSession.default.updateApplicationContext(context) }
    }

    @objc func publish(_ call: CAPPluginCall) {
        guard let snapshot = call.getObject("snapshot"), let data = try? JSONSerialization.data(withJSONObject: snapshot) else { call.reject("Invalid round snapshot"); return }
        DispatchQueue.main.async { self.latest = data; self.pushContext(); call.resolve() }
    }
    @objc func course(_ call: CAPPluginCall) {
        guard let value = call.getObject("pack"), let data = try? JSONSerialization.data(withJSONObject: value) else { call.reject("Invalid course"); return }
        DispatchQueue.main.async { self.pack = data; self.pushContext(); call.resolve() }
    }
    @objc func library(_ call: CAPPluginCall) {
        guard let packs = call.getArray("packs"), let data = try? JSONSerialization.data(withJSONObject: packs) else { call.reject("Invalid courses"); return }
        DispatchQueue.main.async {
            let mark = String(data.reduce(UInt64(14695981039346656037)) { ($0 ^ UInt64($1)) &* 1099511628211 }) + ":" + String(data.count) // same courses, sent once
            if self.ready && UserDefaults.standard.string(forKey: self.libraryKey) != mark {
                WCSession.default.transferUserInfo(["library": data])
                UserDefaults.standard.set(mark, forKey: self.libraryKey)
            }
            call.resolve()
        }
    }
    // The slope of each green, for the watch's putt read: about 250 KB a course, so it goes as a file,
    // once per course (sent again only if it changes).
    @objc func ground(_ call: CAPPluginCall) {
        guard let value = call.getObject("pack"), let id = value["id"] as? String, let data = try? JSONSerialization.data(withJSONObject: value) else { call.reject("Invalid ground"); return }
        DispatchQueue.main.async {
            let mark = String(data.reduce(UInt64(14695981039346656037)) { ($0 ^ UInt64($1)) &* 1099511628211 }) + ":" + String(data.count)
            let key = "ff.watch.ground.\(id)"
            guard self.ready, UserDefaults.standard.string(forKey: key) != mark else { call.resolve(); return }
            let dir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            let url = dir.appendingPathComponent("ground-\(id).json")
            do {
                try data.write(to: url, options: .atomic)
                WCSession.default.transferFile(url, metadata: ["ground": id])
                UserDefaults.standard.set(mark, forKey: key)
            } catch {}
            call.resolve()
        }
    }
    // Opens the watch app for a golf workout, so the watch is ready on the first tee without touching it.
    @objc func startWatch(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { call.resolve(); return }
        let config = HKWorkoutConfiguration()
        config.activityType = .golf
        config.locationType = .outdoor
        health.startWatchApp(with: config) { _, _ in call.resolve() }
    }
    @objc func pending(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let items = (UserDefaults.standard.array(forKey: self.queueKey) as? [Data] ?? []).compactMap { (try? JSONSerialization.jsonObject(with: $0)) as? [String: Any] }
            call.resolve(["items": items])
        }
    }
    @objc func ack(_ call: CAPPluginCall) {
        let ids = Set((call.getArray("ids") as? [String]) ?? [])
        DispatchQueue.main.async {
            let kept = (UserDefaults.standard.array(forKey: self.queueKey) as? [Data] ?? []).filter { data in
                guard let item = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any], let id = item["id"] as? String else { return false }
                return !ids.contains(id)
            }
            UserDefaults.standard.set(kept, forKey: self.queueKey)
            call.resolve()
        }
    }
    @objc func reply(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Missing command ID"); return }
        DispatchQueue.main.async { self.pending.removeValue(forKey: id)?(["accepted": call.getBool("accepted") ?? false]); call.resolve() }
    }

    public func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async { self.pushContext() }
    }
    public func sessionDidBecomeInactive(_ session: WCSession) {}
    public func sessionDidDeactivate(_ session: WCSession) { session.activate() }
    // Queued from the watch: scores, shots, hole moves and rounds it started. Kept until the app takes them.
    public func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        guard let data = userInfo["item"] as? Data, (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { return }
        DispatchQueue.main.async {
            var queue = UserDefaults.standard.array(forKey: self.queueKey) as? [Data] ?? []
            queue.append(data)
            if queue.count > 600 { queue.removeFirst(queue.count - 600) }
            UserDefaults.standard.set(queue, forKey: self.queueKey)
            self.notifyListeners("queued", data: [:])
        }
    }
    // Live requests while both are awake: the latest snapshot, or a course staff request that needs an answer now.
    public func session(_ session: WCSession, didReceiveMessage message: [String: Any], replyHandler: @escaping ([String: Any]) -> Void) {
        DispatchQueue.main.async {
            if message["request"] as? String == "snapshot" {
                var out: [String: Any] = [:]; if let latest = self.latest { out["snapshot"] = latest }; if let pack = self.pack { out["course"] = pack }
                replyHandler(out); return
            }
            guard let id = message["id"] as? String, self.pending[id] == nil,
                  let action = message["action"] as? [String: Any],
                  let data = self.latest,
                  let snapshot = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                  let updated = snapshot["updatedAt"] as? Double,
                  Date().timeIntervalSince1970 * 1000 - updated < 30000,
                  (action["roundId"] as? String) == (snapshot["roundId"] as? String) else { replyHandler(["accepted": false]); return }
            self.pending[id] = replyHandler
            self.notifyListeners("command", data: ["id": id, "action": action])
            DispatchQueue.main.asyncAfter(deadline: .now() + 8) { self.pending.removeValue(forKey: id)?(["accepted": false]) }
        }
    }
}
