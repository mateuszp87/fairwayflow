import SwiftUI
import WatchConnectivity
import WatchKit
import CoreLocation
import HealthKit
import WidgetKit

// Fairway Flow on Apple Watch.
// The watch plays the round on its own: its own GPS for yards, the course sent from the iPhone, scores and
// shots saved on the watch first and sent to the phone in a queue that survives the phone being asleep.
// The phone stays the home of the round: its card, map, pace and course messages.

// MARK: - From the iPhone

struct WatchScore: Codable, Equatable {
    var strokes: [Int?]?; var putts: Int?; var chips: Int?; var fairway: String?; var green: String?; var at: Double?
    var own: Int? { strokes?.first.flatMap { $0 } }
}
struct WatchMessage: Decodable, Identifiable { var id: Int; var text: String }
struct WatchWait: Decodable { var hole: Int; var wait: Int }
struct WatchLocation: Decodable { var kind: String; var fixAt: Double?; var accuracy: Double? }
struct RoundSnapshot: Decodable {
    var roundId: String; var course: String; var hole: Int; var par: Int
    var active: Bool; var finished: Bool; var units: String
    var courseId: String?; var players: [String]?; var tee: String?; var start: Int?; var plan: Int?
    var wind: String?; var source: String?; var front: Int?; var middle: Int?; var back: Int?; var playsLike: Int?
    var onGreen: Bool?; var location: WatchLocation?; var nextHolePrompt: Int?; var courseConnected: Bool?
    var remaining: Int?; var timeZoneLabel: String?
    var waiting: Int; var finish: Double?; var finishLow: Double?; var finishHigh: Double?; var tz: String?
    var behind: Int; var elapsed: Int; var shots: Int; var scores: [String: WatchScore]
    var messages: [WatchMessage]; var upcoming: [WatchWait]; var updatedAt: Double
}

struct PackOrigin: Codable { var lat: Double; var lon: Double; var mx: Double; var my: Double; var pad: Double }
struct PackTee: Codable, Hashable { var name: String; var yards: [Int] }
struct PackBox: Codable { var name: String; var at: [Double] }
struct PackHazard: Codable { var k: String; var p: [[Double]] }
struct PackHole: Codable { var hole: Int; var par: Int; var si: Int?; var cup: [Double]; var green: [[Double]]; var boxes: [PackBox]; var hazards: [PackHazard] }
struct CoursePack: Codable, Identifiable {
    var id: String; var name: String; var region: String?; var phone: String?; var units: String
    var origin: PackOrigin; var tee: String; var tees: [PackTee]; var holes: [PackHole]
    // Roughly the middle of the course, for "near you" and for how far away it is.
    var middle: CLLocation {
        let pts = holes.map { $0.cup }
        let x = pts.map { $0[0] }.reduce(0, +) / Double(max(1, pts.count)), y = pts.map { $0[1] }.reduce(0, +) / Double(max(1, pts.count))
        return CLLocation(latitude: origin.lat - (y - origin.pad) / origin.my, longitude: origin.lon + (x - origin.pad) / origin.mx)
    }
}

// MARK: - The round on this watch

struct LocalScore: Codable, Equatable { var strokes: Int; var putts: Int?; var chips: Int?; var fairway: String?; var green: String?; var at: Double }
struct LocalRound: Codable {
    var roundId: String; var courseId: String; var tee: String; var hole: Int; var holeAt: Double
    var startedAt: Double; var scores: [String: LocalScore]; var shots: [String: [[Double]]]
    var finished: Bool; var fromWatch: Bool; var start: Int?
}

let forest = Color(red: 0.106, green: 0.302, blue: 0.243)
let leaf = Color(red: 0.36, green: 0.74, blue: 0.53)
let nowMs: () -> Double = { Date().timeIntervalSince1970 * 1000 }

// MARK: - Course maths, the same as the phone's

enum Course {
    // A GPS fix as a point on the course, in the same metres the phone uses.
    static func place(_ l: CLLocation, _ o: PackOrigin) -> [Double] {
        [(l.coordinate.longitude - o.lon) * o.mx + o.pad, (o.lat - l.coordinate.latitude) * o.my + o.pad]
    }
    static func dist(_ a: [Double], _ b: [Double]) -> Double { hypot(a[0] - b[0], a[1] - b[1]) }
    struct Green { var front: Double?; var middle: Double; var back: Double?; var on: Bool }
    // Front, pin and back along the line from you to the pin, as the phone works them out.
    static func green(_ h: PackHole, _ p: [Double]) -> Green {
        let c = h.cup, d = dist(p, c), poly = h.green
        if poly.count < 3 || d < 1 { return Green(front: nil, middle: d, back: nil, on: d < 8) }
        let ux = (c[0] - p[0]) / d, uy = (c[1] - p[1]) / d
        var along: [Double] = [], inside = false
        for i in poly.indices {
            let a = poly[i], b = poly[(i + 1) % poly.count]
            let ex = b[0] - a[0], ey = b[1] - a[1], det = ex * uy - ey * ux
            if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] { inside.toggle() }
            if det == 0 { continue }
            let s = (ux * (a[1] - p[1]) - uy * (a[0] - p[0])) / det, t = (ex * (a[1] - p[1]) - ey * (a[0] - p[0])) / det
            if s >= 0 && s <= 1 && t > 0 { along.append(t) }
        }
        return Green(front: along.count > 1 ? along.min() : nil, middle: d, back: along.isEmpty ? nil : along.max(), on: inside)
    }
    struct Trouble: Identifiable { let id = UUID(); var water: Bool; var side: String; var reach: Double; var clear: Double }
    // Bunkers and water ahead of you on the way to the pin: how far to reach each, and how far to clear it.
    static func trouble(_ h: PackHole, _ p: [Double]) -> [Trouble] {
        let c = h.cup, total = dist(p, c)
        guard total > 25 else { return [] }
        let ux = (c[0] - p[0]) / total, uy = (c[1] - p[1]) / total
        var out: [Trouble] = []
        for z in h.hazards {
            var near: [Double] = [], sides: [Double] = []
            for q in z.p {
                let dx = q[0] - p[0], dy = q[1] - p[1], ahead = dx * ux + dy * uy, right = dx * -uy + dy * ux
                if ahead > 15 && ahead < total + 25 && abs(right) < (z.k == "water" ? 45 : 38) { near.append(hypot(dx, dy)); sides.append(right) }
            }
            guard let reach = near.min(), let clear = near.max() else { continue }
            let avg = sides.reduce(0, +) / Double(sides.count), both = sides.contains { $0 > 4 } && sides.contains { $0 < -4 }
            out.append(Trouble(water: z.k == "water", side: both ? "across" : avg > 0 ? "right" : "left", reach: reach, clear: clear))
        }
        return Array(out.sorted { $0.reach < $1.reach }.prefix(4))
    }
    static func shown(_ metres: Double, _ units: String) -> Int { Int((units == "metres" ? metres : metres * 1.09361).rounded()) }
    static func unit(_ units: String) -> String { units == "metres" ? "m" : "yd" }
}

// MARK: - GPS on the watch

final class Locator: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published var fix: CLLocation?
    @Published var off = false
    private let manager = CLLocationManager()
    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
        manager.activityType = .fitness
        manager.distanceFilter = 2
    }
    func start() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: off = true
        default: manager.startUpdatingLocation()
        }
    }
    func stop() { manager.stopUpdatingLocation() }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        DispatchQueue.main.async { self.off = status == .denied || status == .restricted }
        if status == .authorizedWhenInUse || status == .authorizedAlways { manager.startUpdatingLocation() }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let l = locations.last, l.horizontalAccuracy > 0, l.horizontalAccuracy < 60 else { return }
        DispatchQueue.main.async { self.fix = l }
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

// MARK: - Golf workout: keeps the app awake between shots and logs the round in Apple Health

final class Workout: NSObject, ObservableObject, HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    @Published var running = false
    private let store = HKHealthStore()
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    func start() {
        guard HKHealthStore.isHealthDataAvailable(), session == nil else { return }
        let share: Set<HKSampleType> = [HKObjectType.workoutType(), HKQuantityType(.activeEnergyBurned), HKQuantityType(.distanceWalkingRunning)]
        let read: Set<HKObjectType> = [HKQuantityType(.heartRate), HKQuantityType(.activeEnergyBurned)]
        store.requestAuthorization(toShare: share, read: read) { _, _ in DispatchQueue.main.async { self.begin() } }
    }
    private func begin() {
        guard session == nil else { return }
        let config = HKWorkoutConfiguration()
        config.activityType = .golf
        config.locationType = .outdoor
        do {
            let s = try HKWorkoutSession(healthStore: store, configuration: config)
            let b = s.associatedWorkoutBuilder()
            b.dataSource = HKLiveWorkoutDataSource(healthStore: store, workoutConfiguration: config)
            s.delegate = self; b.delegate = self
            session = s; builder = b
            let now = Date()
            s.startActivity(with: now)
            b.beginCollection(withStart: now) { _, _ in }
            running = true
        } catch { running = false }
    }
    func end() {
        guard let s = session, let b = builder else { return }
        s.end()
        b.endCollection(withEnd: Date()) { _, _ in b.finishWorkout { _, _ in } }
        session = nil; builder = nil; running = false
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState, from fromState: HKWorkoutSessionState, date: Date) {
        DispatchQueue.main.async { self.running = toState == .running }
    }
    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { self.running = false; self.session = nil; self.builder = nil }
    }
    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {}
    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}

// MARK: - The store: round, course, sync

final class WatchStore: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = WatchStore()
    @Published var snapshot: RoundSnapshot?
    @Published var pack: CoursePack?
    @Published var library: [CoursePack] = []
    @Published var round: LocalRound?
    @Published var reachable = false
    @Published var notice = ""
    @Published var busy = false
    @Published var celebration: WatchCelebration?
    @Published var nextAsk: Int?
    @Published var viewing: Int?
    @Published var openPlay = UUID()
    let locator = Locator()
    let workout = Workout()
    private let session = WCSession.default
    private let defaults = UserDefaults.standard
    private let group = UserDefaults(suiteName: "group.com.drewmanley.fairwayflow")
    private var askedFor: Int?
    private var lastWidget: (hole: Int, yards: Int, at: Date)?
    private var outbox: [Data] = []

    override init() {
        super.init()
        round = load("ff.round"); pack = load("ff.pack"); library = load("ff.library") ?? []
        outbox = defaults.array(forKey: "ff.outbox") as? [Data] ?? []
        if WCSession.isSupported() { session.delegate = self; session.activate() }
        if let r = round, !r.finished { locator.start() }
    }
    private func load<T: Decodable>(_ key: String) -> T? { defaults.data(forKey: key).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    private func keep<T: Encodable>(_ value: T?, _ key: String) { if let value, let data = try? JSONEncoder().encode(value) { defaults.set(data, forKey: key) } else { defaults.removeObject(forKey: key) } }
    private func saveRound() { keep(round, "ff.round") }

    // The course being played, and the hole on screen.
    var course: CoursePack? { guard let r = round else { return pack }; if pack?.id == r.courseId { return pack }; return library.first { $0.id == r.courseId } ?? pack }
    var units: String { course?.units ?? snapshot?.units ?? "yards" }
    var active: Bool { round.map { !$0.finished } ?? false }
    var shownHole: Int { viewing ?? round?.hole ?? 1 }
    func hole(_ n: Int) -> PackHole? { guard let c = course, n >= 1, n <= c.holes.count else { return nil }; return c.holes[n - 1] }
    var here: [Double]? { guard let c = course, let fix = locator.fix else { return nil }; return Course.place(fix, c.origin) }
    // Where yards are measured from: your watch, or the tee before there is a fix.
    func from(_ n: Int) -> (point: [Double], live: Bool)? {
        guard let h = hole(n) else { return nil }
        if let p = here, Course.dist(p, h.cup) < 900 { return (p, true) }
        let tee = round?.tee ?? course?.tee
        guard let box = h.boxes.first(where: { $0.name == tee }) ?? h.boxes.first else { return nil }
        return (box.at, false)
    }
    // A fresh phone reading of the same hole, for what the phone alone knows (plays like, wind).
    var phoneNow: RoundSnapshot? {
        guard let s = snapshot, s.roundId == round?.roundId, s.hole == shownHole, nowMs() - s.updatedAt < 60000 else { return nil }
        return s
    }

    // MARK: Phone to watch
    private func receive(snapshot data: Any?, course packData: Any?) {
        let decodedPack = (packData as? Data).flatMap { try? JSONDecoder().decode(CoursePack.self, from: $0) }
        let decoded = (data as? Data).flatMap { try? JSONDecoder().decode(RoundSnapshot.self, from: $0) }
        DispatchQueue.main.async {
            if let p = decodedPack { self.pack = p; self.keep(p, "ff.pack"); self.remember(p) }
            if let s = decoded { self.take(s) }
        }
    }
    private func remember(_ p: CoursePack) {
        library = [p] + library.filter { $0.id != p.id }
        if library.count > 6 { library = Array(library.prefix(6)) }
        keep(library, "ff.library")
    }
    private func take(_ s: RoundSnapshot) {
        if let old = snapshot, old.updatedAt > s.updatedAt { return }
        snapshot = s
        guard s.active, let courseId = s.courseId else {
            if s.finished, var r = round, r.roundId == s.roundId, !r.finished { r.finished = true; round = r; saveRound(); finishUp() }
            return
        }
        if var r = round, r.roundId == s.roundId {
            if r.finished { return }
            for (key, phone) in s.scores {
                guard let n = phone.own else { continue }
                let mine = r.scores[key]
                if mine == nil || (phone.at ?? 0) >= (mine?.at ?? 0) {
                    r.scores[key] = LocalScore(strokes: n, putts: phone.putts, chips: phone.chips, fairway: phone.fairway, green: phone.green, at: phone.at ?? mine?.at ?? 0)
                }
            }
            if s.updatedAt > r.holeAt + 1500 && s.hole != r.hole { r.hole = s.hole; r.holeAt = s.updatedAt; viewing = nil }
            if s.finished { r.finished = true }
            round = r
        } else if !s.finished {
            var scores: [String: LocalScore] = [:]
            for (key, phone) in s.scores { if let n = phone.own { scores[key] = LocalScore(strokes: n, putts: phone.putts, chips: phone.chips, fairway: phone.fairway, green: phone.green, at: phone.at ?? 0) } }
            round = LocalRound(roundId: s.roundId, courseId: courseId, tee: s.tee ?? pack?.tee ?? "", hole: s.hole, holeAt: s.updatedAt, startedAt: s.updatedAt, scores: scores, shots: [:], finished: false, fromWatch: false, start: s.start)
            viewing = nil; locator.start(); workout.start()
        }
        saveRound()
        if round?.finished == true { finishUp() }
    }

    // MARK: Watch to phone, through a queue that waits for the phone
    private func queue(_ kind: String, hole: Int? = nil, _ fields: [String: Any] = [:]) {
        guard let r = round else { return }
        var item = fields
        item["id"] = UUID().uuidString; item["kind"] = kind; item["roundId"] = r.roundId; item["at"] = nowMs()
        if let hole { item["hole"] = hole }
        guard let data = try? JSONSerialization.data(withJSONObject: item) else { return }
        outbox.append(data); defaults.set(outbox, forKey: "ff.outbox")
        flush()
    }
    private func flush() {
        guard WCSession.isSupported(), session.activationState == .activated, !outbox.isEmpty else { return }
        for data in outbox { session.transferUserInfo(["item": data]) }
        outbox = []; defaults.set(outbox, forKey: "ff.outbox")
    }

    // MARK: Actions
    func save(hole n: Int, strokes: Int, fairway: String?, green: String?, chips: Int?, putts: Int?) {
        guard var r = round, let h = hole(n) else { return }
        let at = nowMs()
        r.scores[String(n)] = LocalScore(strokes: strokes, putts: putts, chips: chips, fairway: h.par > 3 ? fairway : nil, green: green, at: at)
        round = r; saveRound()
        var fields: [String: Any] = ["strokes": strokes], skipped: [String] = []
        if let fairway, h.par > 3 { fields["fairway"] = fairway } else { skipped.append("fairway") }
        if let green { fields["green"] = green } else { skipped.append("green") }
        if let chips { fields["chips"] = chips } else { skipped.append("chips") }
        if let putts { fields["putts"] = putts } else { skipped.append("putts") }
        fields["skipped"] = skipped
        queue("score", hole: n, fields)
        notice = reachable ? "Saved. Sending to iPhone." : "Saved on your watch. It goes to your iPhone when they reconnect."
        if strokes < h.par {
            let cheer = WatchCelebration(strokes: strokes, par: h.par, hole: n); celebration = cheer
            WKInterfaceDevice.current().play(.success)
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if self.celebration?.id == cheer.id { self.celebration = nil } }
        } else { WKInterfaceDevice.current().play(.click) }
    }
    func go(to n: Int) {
        guard var r = round, let c = course, n >= 1, n <= c.holes.count else { return }
        r.hole = n; r.holeAt = nowMs(); round = r; saveRound(); viewing = nil; nextAsk = nil
        queue("hole", hole: n)
        WKInterfaceDevice.current().play(.directionUp)
    }
    // The next hole in order, going round from a 10th-tee start, and none once every hole is played.
    func nextHole(after n: Int) -> Int? {
        guard let c = course, let r = round, r.scores.count < c.holes.count else { return nil }
        let first = r.start ?? 1, next = n >= c.holes.count ? 1 : n + 1
        return next == first ? nil : next
    }
    func look(_ delta: Int) {
        guard let c = course else { return }
        let n = ((shownHole - 1 + delta) % c.holes.count + c.holes.count) % c.holes.count + 1
        viewing = n == round?.hole ? nil : n
    }
    @discardableResult func markShot() -> Double? {
        guard var r = round, let p = here, let h = hole(r.hole) else { notice = "Waiting for GPS to mark a shot."; return nil }
        var list = r.shots[String(r.hole)] ?? []
        let start = list.last ?? (h.boxes.first { $0.name == r.tee } ?? h.boxes.first)?.at
        if let last = list.last, Course.dist(last, p) < 8 { notice = "Walk to your ball, then mark it."; return nil }
        list.append([(p[0] * 10).rounded() / 10, (p[1] * 10).rounded() / 10]); r.shots[String(r.hole)] = list; round = r; saveRound()
        queue("shot", hole: r.hole, ["to": list.last!])
        WKInterfaceDevice.current().play(.click)
        return start.map { Course.dist($0, p) }
    }
    func start(course c: CoursePack, tee: String) {
        let at = nowMs()
        pack = c; keep(c, "ff.pack")
        round = LocalRound(roundId: String(Int64(at)), courseId: c.id, tee: tee, hole: 1, holeAt: at, startedAt: at, scores: [:], shots: [:], finished: false, fromWatch: true, start: 1)
        saveRound(); viewing = nil; askedFor = nil
        queue("start", hole: 1, ["course": c.id, "tee": tee, "start": 1])
        locator.start(); workout.start()
        notice = "Round started. Your iPhone opens it next time you look at it."
    }
    func endRound() {
        guard var r = round else { return }
        r.finished = true; round = r; saveRound(); finishUp()
        notice = "Finish and save the card on your iPhone."
    }
    private func finishUp() { workout.end(); locator.stop(); nextAsk = nil; group?.removeObject(forKey: "now"); WidgetCenter.shared.reloadAllTimelines() }
    func clearFinished() { round = nil; saveRound(); snapshot = nil }
    func call() {
        guard let raw = course?.phone else { return }
        let digits = raw.filter { $0.isNumber || $0 == "+" }
        if let url = URL(string: "tel:\(digits)") { WKApplication.shared().openSystemURL(url) }
    }
    // Live requests to course staff need an answer, so they only go when the phone is awake.
    func send(_ type: String, fields: [String: Any] = [:]) {
        guard let r = round, session.isReachable, !busy else { notice = "Open your iPhone to reach the course."; return }
        busy = true; notice = ""
        var action = fields; action["type"] = type; action["roundId"] = r.roundId; action["hole"] = r.hole
        session.sendMessage(["id": UUID().uuidString, "action": action], replyHandler: { result in
            DispatchQueue.main.async {
                self.busy = false
                let ok = result["accepted"] as? Bool == true
                self.notice = ok ? (type == "report" ? "Sent to course staff. Response time varies." : "Done on your iPhone.") : "Not sent. Open your iPhone to check."
                WKInterfaceDevice.current().play(ok ? .success : .failure)
            }
        }, errorHandler: { _ in DispatchQueue.main.async { self.busy = false; self.notice = "Not sent. Reconnect your iPhone." } })
    }
    func refresh() {
        DispatchQueue.main.async { self.reachable = self.session.isReachable }
        guard session.activationState == .activated, session.isReachable else { return }
        session.sendMessage(["request": "snapshot"], replyHandler: { self.receive(snapshot: $0["snapshot"], course: $0["course"]) }, errorHandler: { _ in })
    }

    // Each new GPS fix: ask about the next tee when you walk onto it, and keep the complication current.
    func moved() {
        guard let r = round, !r.finished, let p = here, let h = hole(r.hole) else { return }
        if let n = nextHole(after: r.hole), let next = hole(n) {
            let tee = next.boxes.map { Course.dist(p, $0.at) }.min() ?? .infinity, green = Course.dist(p, h.cup)
            if tee < 30 && green > 40 && askedFor != n && viewing == nil {
                askedFor = n; nextAsk = n; WKInterfaceDevice.current().play(.notification)
            } else if tee > 90 && askedFor == n && nextAsk == nil { askedFor = nil }
        }
        let yards = Course.shown(Course.green(h, p).middle, units)
        if let last = lastWidget, last.hole == r.hole, abs(last.yards - yards) < 5 || Date().timeIntervalSince(last.at) < 30 { return }
        lastWidget = (r.hole, yards, Date())
        group?.set(["hole": r.hole, "yards": yards, "unit": Course.unit(units), "at": Date().timeIntervalSince1970], forKey: "now")
        WidgetCenter.shared.reloadTimelines(ofKind: "FairwayFlowShortcut")
    }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        receive(snapshot: session.receivedApplicationContext["snapshot"], course: session.receivedApplicationContext["course"])
        DispatchQueue.main.async { self.flush() }
        refresh()
    }
    func sessionReachabilityDidChange(_ session: WCSession) { refresh() }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        receive(snapshot: applicationContext["snapshot"], course: applicationContext["course"])
    }
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        guard let data = userInfo["library"] as? Data, let list = try? JSONDecoder().decode([CoursePack].self, from: data) else { return }
        DispatchQueue.main.async {
            var merged = list
            for p in self.library where !merged.contains(where: { $0.id == p.id }) { merged.append(p) }
            self.library = Array(merged.prefix(6)); self.keep(self.library, "ff.library")
        }
    }
}

// Starting a round on the iPhone opens this app for a golf workout.
final class WatchAppDelegate: NSObject, WKApplicationDelegate {
    func handle(_ workoutConfiguration: HKWorkoutConfiguration) {
        DispatchQueue.main.async { WatchStore.shared.workout.start(); WatchStore.shared.locator.start(); WatchStore.shared.refresh() }
    }
}

@main struct FairwayFlowWatchApp: App {
    @WKApplicationDelegateAdaptor(WatchAppDelegate.self) var delegate
    @StateObject private var model = WatchStore.shared
    @State private var path = NavigationPath()
    var body: some Scene {
        WindowGroup {
            NavigationStack(path: $path) { WatchHome().environmentObject(model).environmentObject(model.locator) }
                .onOpenURL { url in if url.scheme == "fairwayflow" { path = NavigationPath(); model.openPlay = UUID(); model.refresh() } }
        }
    }
}

// MARK: - Screens

struct WatchHome: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    @State private var tab = 0
    var body: some View {
        Group {
            if model.active, model.course != nil {
                TabView(selection: $tab) {
                    WatchYardages().tag(0)
                    WatchTrouble().tag(1)
                    WatchScoring().tag(2)
                    WatchShots().tag(3)
                    WatchCard().tag(4)
                    WatchPaceView().tag(5)
                    WatchMore().tag(6)
                }
                .tabViewStyle(.page)
            } else if let r = model.round, r.finished {
                VStack(spacing: 8) {
                    Image(systemName: "flag.checkered")
                    Text("Round complete").font(.title3.bold())
                    Text("Your card is on your iPhone.").font(.footnote).multilineTextAlignment(.center)
                    Button("New round") { model.clearFinished() }
                }
            } else { WatchStart() }
        }
        .safeAreaInset(edge: .bottom) {
            if !model.notice.isEmpty { Text(model.notice).font(.caption2).multilineTextAlignment(.center).padding(.horizontal, 4) }
        }
        .onAppear { model.refresh() }
        .onChange(of: model.openPlay) { _, _ in tab = 0 }
        .onChange(of: locator.fix) { _, _ in model.moved() }
        .onChange(of: model.notice) { _, value in
            guard !value.isEmpty else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { if model.notice == value { model.notice = "" } }
        }
        .sheet(isPresented: Binding(get: { model.nextAsk != nil }, set: { if !$0 { model.nextAsk = nil } })) { WatchNextAsk().environmentObject(model) }
        .overlay { if let cheer = model.celebration { WatchBirdie(cheer: cheer) { model.celebration = nil } } }
        .background(Color.black)
    }
}

// No round yet: courses near you or played lately, ready to start right here.
struct WatchStart: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    private func miles(_ c: CoursePack) -> Double? { locator.fix.map { $0.distance(from: c.middle) / 1609.34 } }
    private var sorted: [CoursePack] { model.library.sorted { (miles($0) ?? 9999) < (miles($1) ?? 9999) } }
    private var heading: String { if let first = sorted.first, let m = miles(first), m < 3 { return "Near you" }; return "Your courses" }
    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    Image(systemName: "flag.fill").foregroundStyle(leaf)
                    Text("Ready when you are").font(.headline)
                    Text("Start here, or start on iPhone and this opens by itself.").font(.caption2).foregroundStyle(.secondary)
                }.listRowBackground(Color.clear)
            }
            if model.library.isEmpty {
                Text("Open a course on your iPhone once and it shows up here.").font(.caption2)
            } else {
                Section(header: Text(heading)) {
                    ForEach(sorted) { c in
                        NavigationLink { WatchPickTee(course: c) } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(c.name).font(.headline).lineLimit(2)
                                if let m = miles(c) { Text(m < 0.2 ? "You’re here" : String(format: "%.1f mi", m)).font(.caption2).foregroundStyle(.secondary) }
                            }
                        }
                    }
                }
            }
            Button("Reconnect iPhone") { model.refresh() }.font(.caption)
        }
        .onAppear { locator.start() }
    }
}
struct WatchPickTee: View {
    @EnvironmentObject var model: WatchStore
    let course: CoursePack
    var body: some View {
        List {
            Text(course.name).font(.headline)
            ForEach(course.tees, id: \.name) { t in
                Button { model.start(course: course, tee: t.name) } label: {
                    HStack { Text(t.name); Spacer(); Text("\(t.yards.reduce(0, +)) yd").font(.caption2).foregroundStyle(.secondary) }
                }
            }
        }.navigationTitle("Pick tees")
    }
}

struct WatchHoleHeader: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        let n = model.shownHole, par = model.hole(n)?.par ?? 4
        HStack {
            Button { model.look(-1) } label: { Image(systemName: "chevron.left") }.buttonStyle(.plain).frame(width: 30, height: 30).accessibilityLabel("Previous hole")
            Spacer()
            VStack(spacing: 0) {
                Text("Hole \(n)").font(.headline)
                Text("Par \(par)").font(.caption2).foregroundStyle(.secondary)
            }
            Spacer()
            Button { model.look(1) } label: { Image(systemName: "chevron.right") }.buttonStyle(.plain).frame(width: 30, height: 30).accessibilityLabel("Next hole")
        }
    }
}

struct WatchYardages: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                WatchHoleHeader()
                if let h = model.hole(model.shownHole), let at = model.from(model.shownHole) {
                    let g = Course.green(h, at.point), u = model.units
                    if g.on {
                        Text("\(Int((g.middle * (u == "metres" ? 1 : 3.28084)).rounded()))").font(.system(size: 60, weight: .bold, design: .rounded)).minimumScaleFactor(0.5)
                        Text(u == "metres" ? "metres to the pin" : "feet to the pin").font(.caption2)
                    } else {
                        Text("\(Course.shown(g.middle, u))").font(.system(size: 64, weight: .bold, design: .rounded)).minimumScaleFactor(0.5)
                            .accessibilityLabel("\(Course.shown(g.middle, u)) \(u) to the pin")
                        Text("To the pin · \(Course.unit(u))").font(.caption2).foregroundStyle(.secondary)
                        HStack { yard("Front", g.front, u); Spacer(); yard("Back", g.back, u) }
                    }
                    if let s = model.phoneNow, !g.on, let like = s.playsLike { Text("Plays like \(like)").font(.caption2).foregroundStyle(.secondary) }
                    if let s = model.phoneNow, let wind = s.wind { Text(wind).font(.caption2).foregroundStyle(.secondary) }
                    Text(gpsLine(at.live)).font(.caption2).foregroundStyle(at.live ? leaf : Color.orange)
                }
                if model.viewing != nil, let r = model.round { Button("Back to hole \(r.hole)") { model.viewing = nil }.font(.caption).tint(forest) }
            }
        }
    }
    private func gpsLine(_ live: Bool) -> String {
        if live { return "Watch GPS" }
        if locator.off { return "Location is off for Fairway Flow" }
        return "From the \(model.round?.tee ?? "") tee · finding GPS"
    }
    private func yard(_ label: String, _ m: Double?, _ u: String) -> some View {
        VStack { Text(label).font(.caption2).foregroundStyle(.secondary); Text(m.map { "\(Course.shown($0, u))" } ?? "—").font(.title3.bold()) }
    }
}

struct WatchTrouble: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                WatchHoleHeader()
                if let h = model.hole(model.shownHole), let at = model.from(model.shownHole) {
                    let list = Course.trouble(h, at.point), u = model.units
                    if list.isEmpty { Text("No bunkers or water ahead on our map.").font(.caption2).foregroundStyle(.secondary) }
                    ForEach(list) { t in
                        VStack(alignment: .leading, spacing: 1) {
                            Label(t.water ? "Water \(t.side)" : "Bunker \(t.side)", systemImage: t.water ? "drop.fill" : "circle.dotted").font(.caption).foregroundStyle(t.water ? Color.blue : Color.yellow)
                            Text("\(Course.shown(t.reach, u)) to reach · \(Course.shown(t.clear, u)) to clear").font(.caption2)
                        }
                    }
                    Text("From the map, not a promise a shot is safe.").font(.caption2).foregroundStyle(.secondary)
                }
            }
        }
    }
}

struct WatchScoring: View {
    @EnvironmentObject var model: WatchStore
    @State private var step = 0
    @State private var strokes = 4
    @State private var fairway: String?
    @State private var green: String?
    @State private var chips: Int?
    @State private var putts: Int?
    @State private var saved = false
    private var n: Int { model.shownHole }
    private var par: Int { model.hole(n)?.par ?? 4 }
    private var steps: [String] { ["Score"] + (par > 3 ? ["Fairway"] : []) + ["Green", "Chips", "Putts", "Review"] }
    private var page: String { steps[min(step, steps.count - 1)] }
    private var valid: Bool { (chips ?? 0) + (putts ?? 0) <= strokes }
    private func advance() { withAnimation(.easeOut(duration: 0.18)) { step = min(step + 1, steps.count - 1) } }
    private func load() {
        let s = model.round?.scores[String(n)]
        strokes = s?.strokes ?? par; fairway = s?.fairway; green = s?.green; chips = s?.chips; putts = s?.putts
        saved = s != nil; step = 0
    }
    private func display(_ v: String?) -> String { v == "hit" ? "Hit" : v == "miss" ? "Missed" : v?.capitalized ?? "Skipped" }
    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: 8) {
                    Color.clear.frame(height: 1).id("top")
                    if saved, let s = model.round?.scores[String(n)] {
                        Text("Hole \(n)").font(.caption).foregroundStyle(.secondary)
                        Text("\(s.strokes)").font(.system(size: 52, weight: .bold, design: .rounded))
                        Text(scoreName(s.strokes, par)).font(.headline)
                        Text(s.putts.map { "\($0) putts" } ?? "Putts skipped").font(.caption2).foregroundStyle(.secondary)
                        Button("Edit hole \(n)") { saved = false; step = 0 }
                        if let next = model.nextHole(after: n), model.viewing == nil { Button("Go to hole \(next)") { model.go(to: next) }.tint(forest) }
                    } else {
                        HStack {
                            Button { step = max(0, step - 1) } label: { Image(systemName: "chevron.left") }.buttonStyle(.plain).frame(minWidth: 36, minHeight: 36).disabled(step == 0)
                            Spacer(); Text("Hole \(n) · \(step + 1)/\(steps.count)").font(.caption2); Spacer()
                            if page != "Score" && page != "Review" { Button("Skip") { skip() }.buttonStyle(.plain).font(.caption2).frame(minWidth: 40, minHeight: 36) }
                        }
                        Text(title).font(.headline).multilineTextAlignment(.center)
                        content
                    }
                }.id(page)
            }
            .onChange(of: step) { _, _ in proxy.scrollTo("top", anchor: .top) }
        }
        .onAppear { load() }
        .onChange(of: n) { _, _ in load() }
        .onChange(of: model.round?.scores[String(n)]) { _, _ in if step == 0 { load() } }
    }
    private var title: String { page == "Green" ? "Green in regulation?" : page == "Fairway" ? "Fairway hit?" : page == "Score" ? "Your score" : page == "Review" ? "Review hole \(n)" : page }
    private func skip() { switch page { case "Fairway": fairway = nil; case "Green": green = nil; case "Chips": chips = nil; case "Putts": putts = nil; default: break }; advance() }
    @ViewBuilder private var content: some View {
        if page == "Score" {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())]) {
                ForEach(max(1, par - 2)...max(1, par - 2) + 5, id: \.self) { k in
                    Button(String(k)) { strokes = k; advance() }.frame(minHeight: 38).tint(k == strokes ? forest : .gray)
                }
            }
            Stepper("\(strokes) strokes", value: $strokes, in: 1...20)
            Button("Save score only · \(strokes)") { model.save(hole: n, strokes: strokes, fairway: fairway, green: green, chips: chips, putts: putts); saved = true }.font(.caption)
        } else if page == "Fairway" {
            WatchFairwayPicker(value: fairway) { fairway = $0; advance() }
        } else if page == "Green" {
            Text("On in \(par - 2) or fewer.").font(.caption2)
            Button("Yes, in regulation") { green = "hit"; if putts == nil { putts = 2 }; advance() }
            Button("No, missed it") { green = "miss"; advance() }
        } else if page == "Chips" || page == "Putts" {
            let isChips = page == "Chips"
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())]) {
                ForEach(0...3, id: \.self) { k in
                    Button("\(k) \(isChips ? (k == 1 ? "chip" : "chips") : (k == 1 ? "putt" : "putts"))") { if isChips { chips = k } else { putts = k }; advance() }.disabled(k > strokes).frame(minHeight: 40)
                }
            }
        } else {
            review("Score", String(strokes), 0)
            if par > 3 { review("Fairway", display(fairway), 1) }
            review("Green in reg", green == "hit" ? "Yes" : green == nil ? "Skipped" : "No", steps.firstIndex(of: "Green") ?? 0)
            review("Chips", chips.map(String.init) ?? "Skipped", steps.firstIndex(of: "Chips") ?? 0)
            review("Putts", putts.map(String.init) ?? "Skipped", steps.firstIndex(of: "Putts") ?? 0)
            if !valid { Text("Chips and putts add up to more than your score.").font(.caption2).foregroundStyle(.orange) }
            Button("Save hole \(n)") { model.save(hole: n, strokes: strokes, fairway: fairway, green: green, chips: chips, putts: putts); saved = true }.tint(forest).disabled(!valid)
        }
    }
    private func review(_ label: String, _ value: String, _ index: Int) -> some View {
        Button { step = index } label: { HStack { Text(label); Spacer(); Text(value).foregroundStyle(.secondary) } }.font(.caption)
    }
}
func scoreName(_ n: Int, _ par: Int) -> String { n == 1 ? "Hole in one!" : n <= par - 3 ? "Albatross!" : n == par - 2 ? "Eagle!" : n == par - 1 ? "Birdie!" : n == par ? "Par" : n == par + 1 ? "Bogey" : n == par + 2 ? "Double bogey" : "+\(n - par)" }

struct WatchShots: View {
    @EnvironmentObject var model: WatchStore
    @State private var last: Double?
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                let r = model.round, list = r.map { $0.shots[String($0.hole)] ?? [] } ?? []
                Text("Hole \(r?.hole ?? 1) shots").font(.caption).foregroundStyle(.secondary)
                Button { last = model.markShot() } label: { Label("Mark ball here", systemImage: "scope").frame(maxWidth: .infinity, minHeight: 44) }.tint(forest)
                if let last { Text("\(Course.shown(last, model.units)) \(Course.unit(model.units))").font(.system(size: 40, weight: .bold, design: .rounded)); Text("Last shot").font(.caption2).foregroundStyle(.secondary) }
                ForEach(Array(distances(list).enumerated()), id: \.offset) { i, d in
                    HStack { Text("Shot \(i + 1)"); Spacer(); Text("\(Course.shown(d, model.units)) \(Course.unit(model.units))").foregroundStyle(.secondary) }.font(.caption)
                }
                Text("Stand at your ball and tap. The phone adds it to the hole.").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
        }
    }
    private func distances(_ list: [[Double]]) -> [Double] {
        guard let r = model.round, let h = model.hole(r.hole), let tee = (h.boxes.first { $0.name == r.tee } ?? h.boxes.first)?.at else { return [] }
        var from = tee, out: [Double] = []
        for p in list { out.append(Course.dist(from, p)); from = p }
        return out
    }
}

// The card: the whole group when the phone has them, your strokes against par as you go.
struct WatchCard: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        let holes = model.course?.holes ?? [], scores = model.round?.scores ?? [:]
        let played = holes.filter { scores[String($0.hole)] != nil }
        let total = played.reduce(0) { $0 + (scores[String($1.hole)]?.strokes ?? 0) }, par = played.reduce(0) { $0 + $1.par }
        let players = model.snapshot?.roundId == model.round?.roundId ? (model.snapshot?.players ?? ["You"]) : ["You"]
        List {
            VStack(alignment: .leading) {
                Text(played.isEmpty ? "No holes yet" : "\(total) through \(played.count)").font(.headline)
                if !played.isEmpty { Text(total == par ? "Even par" : total > par ? "+\(total - par)" : "\(total - par)").font(.caption).foregroundStyle(.secondary) }
            }
            ForEach(holes, id: \.hole) { h in
                HStack {
                    Text("\(h.hole)").frame(width: 22, alignment: .leading).foregroundStyle(.secondary)
                    Text("Par \(h.par)").font(.caption2).foregroundStyle(.secondary)
                    Spacer()
                    if players.count > 1, let others = model.snapshot?.scores[String(h.hole)]?.strokes?.dropFirst() {
                        ForEach(Array(others.enumerated()), id: \.offset) { _, s in Text(s.map { String($0) } ?? "·").font(.caption2).frame(width: 18) }
                    }
                    Text(scores[String(h.hole)].map { "\($0.strokes)" } ?? "–").font(.body.bold()).frame(width: 26)
                        .foregroundStyle((scores[String(h.hole)]?.strokes ?? h.par) < h.par ? leaf : Color.primary)
                }.font(.caption)
            }
            if players.count > 1 { Text("Others: \(players.dropFirst().joined(separator: ", "))").font(.caption2).foregroundStyle(.secondary) }
        }
    }
}

struct WatchPaceView: View {
    @EnvironmentObject var model: WatchStore
    private func clock(_ value: Double?, _ tz: String?) -> String {
        guard let value else { return "Updating" }
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: tz ?? TimeZone.current.identifier); f.dateFormat = "h:mm a"
        return f.string(from: Date(timeIntervalSince1970: value / 1000))
    }
    private func duration(_ value: Int?) -> String { guard let n = value, n >= 0 else { return "Updating" }; return n >= 60 ? "\(n / 60)h\(n % 60 == 0 ? "" : " \(n % 60)m")" : "\(n)m" }
    var body: some View {
        ScrollView {
            if let round = model.snapshot, round.roundId == model.round?.roundId, nowMs() - round.updatedAt < 5 * 60000 {
                let low = round.finishLow ?? round.finish, high = round.finishHigh ?? round.finish
                VStack(spacing: 8) {
                    Text("Estimated time left").font(.caption2).foregroundStyle(.secondary)
                    Text(duration(round.remaining)).font(.system(size: 32, weight: .bold, design: .rounded))
                    VStack(spacing: 4) {
                        Text(low != high ? "Finish between" : "Estimated finish").font(.caption2).foregroundStyle(.secondary)
                        Text(clock(low, round.tz)).font(.title3.bold())
                        if low != high { Text("and \(clock(high, round.tz))").font(.headline) }
                        Text(round.timeZoneLabel ?? "Local time").font(.caption2).foregroundStyle(.secondary)
                    }.frame(maxWidth: .infinity).padding(8).background(.gray.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
                    Text(round.waiting >= 2 ? "Waiting \(round.waiting) min" : round.behind >= 5 ? "\(round.behind) min behind" : "On pace").font(.headline)
                    ForEach(round.upcoming, id: \.hole) { h in HStack { Text("Hole \(h.hole)"); Spacer(); Text(h.wait > 0 ? "\(h.wait) min wait" : "No wait expected") }.font(.caption2) }
                    Text("Estimates, not a clear-to-hit signal.").font(.caption2).foregroundStyle(.secondary)
                }
            } else {
                VStack(spacing: 8) {
                    Image(systemName: "clock")
                    Text("Pace").font(.headline)
                    if let r = model.round { Text("\(duration(Int((nowMs() - r.startedAt) / 60000))) played so far").font(.caption) }
                    Text("Your finish time and any waits show when your iPhone is connected.").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
            }
        }
    }
}

struct WatchMore: View {
    @EnvironmentObject var model: WatchStore
    @State private var request: String?
    @State private var ending = false
    var body: some View {
        let s = model.snapshot?.roundId == model.round?.roundId ? model.snapshot : nil
        List {
            if model.course?.phone != nil { Button { model.call() } label: { Label("Call the course", systemImage: "phone.fill") } }
            if s?.courseConnected == true {
                Button("We’re waiting") { request = "waiting" }.disabled(!model.reachable || model.busy)
                Button("Need assistance") { request = "hand" }.disabled(!model.reachable || model.busy)
            }
            NavigationLink("Messages · \(s?.messages.count ?? 0)") {
                List { if (s?.messages ?? []).isEmpty { Text("No course messages.") }; ForEach(s?.messages ?? []) { Text($0.text) } }
            }
            Button("Open Clubhouse on iPhone") { model.send("clubhouse") }.disabled(!model.reachable || model.busy)
            if let r = model.round, let next = model.nextHole(after: r.hole) { Button("Move to hole \(next)") { model.go(to: next) } }
            Label(model.workout.running ? "Golf workout on" : "Golf workout off", systemImage: "figure.golf").font(.caption2).foregroundStyle(.secondary)
            Label(model.reachable ? "iPhone connected" : "iPhone not connected. Scores wait on your watch.", systemImage: model.reachable ? "iphone" : "iphone.slash").font(.caption2).foregroundStyle(.secondary)
            Button("End round", role: .destructive) { ending = true }
        }
        .confirmationDialog("End this round on your watch?", isPresented: $ending) {
            Button("End round", role: .destructive) { model.endRound() }
            Button("Keep playing", role: .cancel) {}
        } message: { Text("Your scores stay saved. Finish the card on your iPhone.") }
        .sheet(isPresented: Binding(get: { request != nil }, set: { if !$0 { request = nil } })) {
            ScrollView {
                VStack(spacing: 8) {
                    Text(request == "waiting" ? "Tell staff you’re waiting?" : "Ask for help?").font(.headline)
                    Text("Staff see your hole number. Response time varies.").font(.caption2)
                    if request == "hand" { Text("For emergencies, call emergency services.").font(.caption2) }
                    Button("Send to course") { if let request { model.send("report", fields: ["kind": request]) }; request = nil }.disabled(model.busy || !model.reachable)
                    Button("Cancel") { request = nil }
                }
            }
        }
    }
}

// Walked onto the next tee: ask, never move on by ourselves.
struct WatchNextAsk: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        if let n = model.nextAsk, let r = model.round {
            VStack(spacing: 8) {
                Text("On hole \(n)?").font(.headline)
                Text(r.scores[String(r.hole)] == nil ? "Hole \(r.hole) has no score yet." : "Hole \(r.hole) is saved.").font(.caption2)
                Button("Yes, hole \(n)") { model.go(to: n) }.tint(forest)
                if r.scores[String(r.hole)] == nil { Button("Score hole \(r.hole) first") { model.nextAsk = nil } }
                Button("Not yet") { model.nextAsk = nil }
            }
        }
    }
}

struct WatchCelebration { let id = UUID(); var strokes: Int; var par: Int; var hole: Int
    var title: String { strokes == 1 ? "Hole in one!" : strokes <= par - 3 ? "Albatross!" : strokes == par - 2 ? "Eagle!" : "Birdie!" }
}
struct WatchBirdie: View {
    var cheer: WatchCelebration
    var close: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false
    var body: some View {
        ZStack(alignment: .bottom) {
            LinearGradient(colors: [Color(red: 0.14, green: 0.325, blue: 0.263), Color(red: 0.09, green: 0.22, blue: 0.18)], startPoint: .top, endPoint: .bottom)
            Image("CelebrationHill").resizable().scaledToFit().frame(maxHeight: 72).offset(y: appeared ? 0 : reduceMotion ? 0 : 40)
            VStack(spacing: 9) {
                Text(String(cheer.strokes)).font(.system(size: 58, weight: .bold, design: .rounded)).frame(width: 86, height: 86).overlay(Circle().stroke(Color(red: 0.94, green: 0.64, blue: 0.53), lineWidth: 4)).scaleEffect(appeared || reduceMotion ? 1 : 1.8)
                Text(cheer.title).font(.title2.bold()).minimumScaleFactor(0.6)
                Text("Hole \(cheer.hole) · saved").font(.caption2)
            }.foregroundStyle(.white).frame(maxWidth: .infinity, maxHeight: .infinity).padding(.bottom, 38)
            VStack { HStack { Spacer(); Button(action: close) { Image(systemName: "xmark") }.buttonStyle(.plain).frame(width: 36, height: 36) }; Spacer() }
        }.ignoresSafeArea().onAppear { withAnimation(reduceMotion ? nil : .spring(response: 0.5, dampingFraction: 0.7)) { appeared = true } }.accessibilityElement(children: .contain)
    }
}

// A directional scoring control, not a miniature course map.
struct WatchFairwayPicker: View {
    var value: String?
    var choose: (String) -> Void
    var body: some View {
        VStack(spacing: 6) {
            HStack(spacing: 4) {
                pick("left", "Left", "arrow.left", "Missed fairway left")
                ZStack { Capsule().fill(forest.opacity(0.3)).frame(width: 48, height: 78); pick("hit", "Hit", "checkmark", "Hit fairway") }
                pick("right", "Right", "arrow.right", "Missed fairway right")
            }
            pick("short", "Short", "arrow.down", "Missed fairway short")
        }.accessibilityElement(children: .contain)
    }
    private func pick(_ key: String, _ label: String, _ symbol: String, _ name: String) -> some View {
        Button { choose(key) } label: { VStack(spacing: 3) { Image(systemName: symbol); Text(label).font(.caption2) }.frame(maxWidth: .infinity, minHeight: 40) }
            .accessibilityLabel(name).tint(value == key ? forest : Color.gray.opacity(0.3))
    }
}
