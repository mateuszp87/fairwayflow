import SwiftUI
import WatchConnectivity
import WatchKit
import CoreLocation
import HealthKit
import WidgetKit
import UIKit

// Fairway Flow on Apple Watch.
// The watch plays the round on its own: its own GPS for yards, the course sent from the iPhone, scores and
// shots saved on the watch first and sent to the phone in a queue that survives the phone being asleep.
// The phone stays the home of the round: its card, map, pace and course messages.

// MARK: - From the iPhone

struct WatchScore: Codable, Equatable {
    var strokes: [Int?]?; var putts: Int?; var chips: Int?; var sand: Int?; var pen: Int?; var fairway: String?; var green: String?; var at: Double?
    var own: Int? { strokes?.first.flatMap { $0 } }
}
struct WatchMessage: Decodable, Identifiable { var id: Int; var text: String }
struct WatchWait: Decodable { var hole: Int; var wait: Int }
struct WatchLocation: Decodable { var kind: String; var fixAt: Double?; var accuracy: Double? }
struct RoundSnapshot: Decodable {
    var roundId: String; var course: String; var hole: Int; var par: Int
    var active: Bool; var finished: Bool; var units: String
    var courseId: String?; var players: [String]?; var tee: String?; var start: Int?; var plan: Int?; var strict: Bool?
    var wind: String?; var source: String?; var front: Int?; var middle: Int?; var back: Int?; var playsLike: Int?
    var onGreen: Bool?; var location: WatchLocation?; var nextHolePrompt: Int?; var courseConnected: Bool?
    var remaining: Int?; var timeZoneLabel: String?
    var waiting: Int; var finish: Double?; var finishLow: Double?; var finishHigh: Double?; var tz: String?
    var behind: Int; var elapsed: Int; var shots: Int; var scores: [String: WatchScore]
    var messages: [WatchMessage]; var upcoming: [WatchWait]; var updatedAt: Double
}

struct PackOrigin: Codable { var lat: Double; var lon: Double; var mx: Double; var my: Double; var pad: Double }
struct PackTee: Codable, Hashable { var name: String; var yards: [Int]; var cr: Double?; var slope: Int? }
struct PackBox: Codable { var name: String; var at: [Double] }
struct PackHazard: Codable { var k: String; var p: [[Double]] }
struct PackHole: Codable { var hole: Int; var par: Int; var si: Int?; var cup: [Double]; var pin: String?; var green: [[Double]]; var boxes: [PackBox]; var hazards: [PackHazard] }
struct CoursePack: Codable, Identifiable {
    var id: String; var name: String; var region: String?; var phone: String?; var units: String
    var origin: PackOrigin; var tee: String; var tees: [PackTee]; var holes: [PackHole]
    // Roughly the middle of the course, for "near you" and for how far away it is.
    var par: Int { holes.reduce(0) { $0 + $1.par } }
    var middle: CLLocation {
        let pts = holes.map { $0.cup }
        let x = pts.map { $0[0] }.reduce(0, +) / Double(max(1, pts.count)), y = pts.map { $0[1] }.reduce(0, +) / Double(max(1, pts.count))
        return CLLocation(latitude: origin.lat - (y - origin.pad) / origin.my, longitude: origin.lon + (x - origin.pad) / origin.mx)
    }
}

// MARK: - The round on this watch

struct LocalScore: Codable, Equatable { var strokes: Int; var putts: Int?; var chips: Int?; var sand: Int?; var pen: Int?; var fairway: String?; var green: String?; var at: Double }
struct LocalRound: Codable {
    var roundId: String; var courseId: String; var tee: String; var hole: Int; var holeAt: Double
    var startedAt: Double; var scores: [String: LocalScore]; var shots: [String: [[Double]]]
    var finished: Bool; var fromWatch: Bool; var start: Int?
    var rules: Bool?  // a rules round: yards only, no slope, plays-like or putt reads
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

// MARK: - The slope of each green and the putt read, the same maths as the phone (shared/ground.mjs)

// Sent by the phone once a course: each green's smoothed heights, whole millimetres from its middle.
struct GroundPack: Codable { var v: Int?; var id: String; var step: Double; var w: Int; var h: Int; var greens: [[Double]?]; var data: String }
struct GreenGrid {
    let x0: Double, y0: Double, step: Double, w: Int, h: Int, z: [Double]
    func height(_ p: [Double]) -> Double {
        guard p.count >= 2, p[0].isFinite, p[1].isFinite, w >= 2, h >= 2, z.count >= w * h else { return z.first ?? 0 }
        let fx = max(0, min(Double(w) - 1.001, (p[0] - x0) / step - 0.5)), fy = max(0, min(Double(h) - 1.001, (p[1] - y0) / step - 0.5))
        let x = Int(fx.rounded(.down)), y = Int(fy.rounded(.down)), u = fx - Double(x), v = fy - Double(y), i = y * w + x
        return (z[i] * (1 - u) + z[i + 1] * u) * (1 - v) + (z[i + w] * (1 - u) + z[i + w + 1] * u) * v
    }
    // Rise per metre across and down the map. It points uphill.
    func tilt(_ p: [Double]) -> (Double, Double) {
        let e = step
        return ((height([p[0] + e, p[1]]) - height([p[0] - e, p[1]])) / (2 * e), (height([p[0], p[1] + e]) - height([p[0], p[1] - e])) / (2 * e))
    }
    // Hole number to its green. Holes without good survey data have none, and get no read.
    static func list(_ g: GroundPack) -> [Int: GreenGrid] {
        guard let data = Data(base64Encoded: g.data) else { return [:] }
        let n = g.w * g.h
        let values: [Int16] = data.withUnsafeBytes { raw in (0..<(data.count / 2)).map { Int16(littleEndian: raw.loadUnaligned(fromByteOffset: $0 * 2, as: Int16.self)) } }
        var out: [Int: GreenGrid] = [:]
        for (i, head) in g.greens.enumerated() {
            guard let head, head.count >= 3, (i + 1) * n <= values.count else { continue }
            out[i + 1] = GreenGrid(x0: head[0], y0: head[1], step: g.step, w: g.w, h: g.h, z: values[(i * n)..<((i + 1) * n)].map { head[2] + Double($0) / 1000 })
        }
        return out
    }
}
struct PuttRead: Equatable { var feet: Double; var rise: Double; var aim: Double?; var line: [[Double]]; var steep: Bool }
enum Putt {
    static let G = 9.81
    // Roll a ball over the green at an everyday speed, then change the aim until it drops.
    static func read(_ g: GreenGrid, ball: [Double], cup: [Double], stimp: Double = 9.5) -> PuttRead? {
        let slow = (1.83 * 1.83) / (2 * stimp * 0.3048), d = hypot(cup[0] - ball[0], cup[1] - ball[1]), way = atan2(cup[1] - ball[1], cup[0] - ball[0]), rise = g.height(cup) - g.height(ball)
        if d < 0.3 || !d.isFinite || !rise.isFinite { return nil }
        let pass = (2 * slow * 0.4).squareRoot(), ux = cos(way), uy = sin(way)
        struct Roll { var there: Bool; var off: Double; var v: Double; var line: [[Double]] }
        func roll(_ turn: Double, _ speed: Double) -> Roll {
            var x = ball[0], y = ball[1], vx = cos(way + turn) * speed, vy = sin(way + turn) * speed, was = 0.0, side = 0.0
            var line: [[Double]] = [[x, y]]; let dt = 0.02
            for i in 0..<900 {
                let (tx, ty) = g.tilt([x, y]), v = hypot(vx, vy)
                if (v < 0.05 && i > 0) || !v.isFinite || v == 0 { break }
                vx -= (tx * G * 5) / 7 * dt + (vx / v) * slow * dt; vy -= (ty * G * 5) / 7 * dt + (vy / v) * slow * dt
                x += vx * dt; y += vy * dt
                let along = (x - ball[0]) * ux + (y - ball[1]) * uy, off = (y - ball[1]) * ux - (x - ball[0]) * uy
                if i % 3 == 0 { line.append([x, y]) }
                if along >= d { let gap = along - was, k = (d - was) / (gap == 0 ? 1 : gap); line.append(cup); return Roll(there: true, off: side + (off - side) * k, v: hypot(vx, vy), line: line) }
                was = along; side = off
            }
            return Roll(there: false, off: side, v: 0, line: line)
        }
        struct Try { var turn: Double; var speed: Double; var off: Double; var miss: Double; var line: [[Double]] }
        // For each line, the softest hit that still gets there with a little left.
        func softest(_ turn: Double) -> Try? {
            var lo = 0.0, hi = (2 * slow * d).squareRoot() + 0.5, r = roll(turn, hi), i = 0
            while i < 7 && !(r.there && r.v >= pass) { lo = hi; hi *= 1.3; r = roll(turn, hi); i += 1 }
            if !r.there { return nil }
            for _ in 0..<9 { let mid = (lo + hi) / 2, t = roll(turn, mid); if t.there && t.v >= pass { hi = mid; r = t } else { lo = mid } }
            return Try(turn: turn, speed: hi, off: r.off, miss: abs(r.off), line: r.line)
        }
        var best: Try?, turn = 0.0, last: Try?
        for _ in 0..<14 {
            guard let r = softest(turn) else { break }
            if best == nil || r.miss < best!.miss { best = r }
            if r.miss < 0.03 { break }
            let slope = last != nil && abs(r.turn - last!.turn) > 1e-4 ? (r.off - last!.off) / (r.turn - last!.turn) : d
            last = r
            turn -= max(-0.3, min(0.3, r.off / (slope > d * 0.3 ? slope : d)))
            if abs(turn) > 1.2 { break }
        }
        guard let b = best, b.miss <= 0.4 else { return PuttRead(feet: d * 3.28084, rise: rise, aim: nil, line: [ball, cup], steep: true) }
        let aim = Foundation.tan(b.turn) * d // metres right of the hole, minus for left
        return PuttRead(feet: d * 3.28084, rise: rise, aim: aim, line: b.line, steep: abs(aim) > 2.4)
    }
    // In words a person would use. Never more exact than the survey is.
    static func words(_ p: PuttRead) -> (hill: String, brk: String?, line: String) {
        let inch = Int((abs(p.rise) * 39.37).rounded())
        var tall = String(format: "%.1f", Double(inch) / 12); if tall.hasSuffix(".0") { tall.removeLast(2) }
        let hill = inch < 2 ? "Flat" : "\(p.rise > 0 ? "Uphill" : "Downhill") \(inch < 12 ? "\(inch) in" : "\(tall) ft")"
        guard !p.steep, let aim = p.aim else { return (hill, nil, "A lot of break here") }
        let ft = abs(aim) * 3.28084, way = aim > 0 ? "right" : "left"
        if ft < 0.35 { return (hill, nil, "Nearly straight") }
        let much = ft < 0.75 ? "half a foot" : ft < 1.25 ? "a foot" : ft < 1.75 ? "a foot and a half" : "\(Int(ft.rounded())) feet"
        return (hill, aim > 0 ? "Breaks right to left" : "Breaks left to right", "Aim \(much) \(way)")
    }
}
// Where today's pin came from, in the phone's words (docs/PINS.md).
func pinWords(_ src: String?) -> String {
    switch src {
    case "course": return "Pin set by the course today"
    case "crowd": return "Pin placed by golfers today"
    case "yours": return "Your pin"
    case "old": return "Pin from an earlier day"
    default: return "No pin set today"
    }
}

// MARK: - Demo mode, for the simulator recording only (launched with FF_DEMO=1)
// The real app with a real course (Pine Ridge) and no phone: GPS moves through set spots on the course
// each time the recording asks for the next one, so every screen can be shown and checked.
enum Demo {
    static let on = ProcessInfo.processInfo.environment["FF_DEMO"] == "1" || ProcessInfo.processInfo.arguments.contains("-ffDemo")
    struct Course: Codable { var pack: CoursePack; var ground: GroundPack?; var spots: [[Double]] }
    static func load() -> Course? { NSDataAsset(name: "DemoCourse").flatMap { try? JSONDecoder().decode(Course.self, from: $0.data) } }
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
        if Demo.on { return }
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
        if Demo.on { return }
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
    @Published var page = 0  // 0 the hole, 1 the score, 2 the round
    @Published var waiting = 0
    let locator = Locator()
    let workout = Workout()
    private let session = WCSession.default
    private let defaults = UserDefaults.standard
    private let group = UserDefaults(suiteName: "group.com.drewmanley.fairwayflow")
    private var askedFor: Int?
    private var lastWidget: (hole: Int, yards: Int, at: Date)?
    private var outbox: [Data] = []
    private var grids: (id: String, list: [Int: GreenGrid])?
    private var demoGround: GroundPack?
    private var demoSpots: [[Double]] = []
    private var demoAt = 0

    override init() {
        super.init()
        if Demo.on, let d = Demo.load() {
            pack = d.pack; library = [d.pack]; demoGround = d.ground; demoSpots = d.spots
            for key in ["ff.round", "ff.outbox"] { defaults.removeObject(forKey: key) }
            demoAt = -1; demoNext()
            // No golf workout in demo mode, so ask to stay in front longer between taps.
            DispatchQueue.main.async { WKExtension.shared().isFrontmostTimeoutExtended = true }
            return
        }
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
    // A rules round (handicap rounds, events): yards only. Set on the watch at the start, or by the
    // phone's tournament mode.
    var strict: Bool {
        if let r = round, let rules = r.rules { return rules }
        if let s = snapshot, s.roundId == round?.roundId { return s.strict ?? false }
        return false
    }
    // The slope of a green, if this course came with it.
    private func groundURL(_ id: String) -> URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("ground-\(id).json") }
    func grid(_ n: Int) -> GreenGrid? {
        guard let c = course else { return nil }
        if grids?.id != c.id {
            let stored = (try? Data(contentsOf: groundURL(c.id))).flatMap { try? JSONDecoder().decode(GroundPack.self, from: $0) }
            let g = demoGround?.id == c.id ? demoGround : stored
            grids = (c.id, g.map(GreenGrid.list) ?? [:])
        }
        return grids?.list[n]
    }
    // Demo only: walk to the next set spot on the course.
    func demoNext() {
        guard Demo.on, let c = course ?? pack, !demoSpots.isEmpty else { return }
        demoAt = (demoAt + 1) % demoSpots.count
        let p = demoSpots[demoAt], o = c.origin
        let at = CLLocationCoordinate2D(latitude: o.lat - (p[1] - o.pad) / o.my, longitude: o.lon + (p[0] - o.pad) / o.mx)
        locator.fix = CLLocation(coordinate: at, altitude: 0, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: Date())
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
                    r.scores[key] = LocalScore(strokes: n, putts: phone.putts, chips: phone.chips, sand: phone.sand, pen: phone.pen, fairway: phone.fairway, green: phone.green, at: phone.at ?? mine?.at ?? 0)
                }
            }
            if s.updatedAt > r.holeAt + 1500 && s.hole != r.hole { r.hole = s.hole; r.holeAt = s.updatedAt; viewing = nil }
            if s.finished { r.finished = true }
            round = r
        } else if !s.finished {
            var scores: [String: LocalScore] = [:]
            for (key, phone) in s.scores { if let n = phone.own { scores[key] = LocalScore(strokes: n, putts: phone.putts, chips: phone.chips, sand: phone.sand, pen: phone.pen, fairway: phone.fairway, green: phone.green, at: phone.at ?? 0) } }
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
        countWaiting()
    }

    // MARK: Actions
    func save(hole n: Int, strokes: Int, fairway: String?, green: String?, chips: Int?, putts: Int?, sand: Int? = nil, pen: Int? = nil) {
        guard var r = round, let h = hole(n) else { return }
        let at = nowMs()
        r.scores[String(n)] = LocalScore(strokes: strokes, putts: putts, chips: chips, sand: sand, pen: pen, fairway: h.par > 3 ? fairway : nil, green: green, at: at)
        round = r; saveRound()
        var fields: [String: Any] = ["strokes": strokes], skipped: [String] = []
        if let fairway, h.par > 3 { fields["fairway"] = fairway } else { skipped.append("fairway") }
        if let green { fields["green"] = green } else { skipped.append("green") }
        if let chips { fields["chips"] = chips } else { skipped.append("chips") }
        if let putts { fields["putts"] = putts } else { skipped.append("putts") }
        if let sand { fields["sand"] = sand }
        if let pen { fields["pen"] = pen }
        fields["skipped"] = skipped
        queue("score", hole: n, fields)
        notice = reachable ? "" : "Saved on watch"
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
    func undoShot() {
        guard var r = round, var list = r.shots[String(r.hole)], let last = list.popLast() else { return }
        r.shots[String(r.hole)] = list; round = r; saveRound()
        queue("unshot", hole: r.hole, ["to": last])
    }
    var shotCount: Int { round.map { $0.shots[String($0.hole)]?.count ?? 0 } ?? 0 }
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
    func start(course c: CoursePack, tee: String, rules: Bool = false) {
        let at = nowMs()
        pack = c; keep(c, "ff.pack")
        round = LocalRound(roundId: String(Int64(at)), courseId: c.id, tee: tee, hole: 1, holeAt: at, startedAt: at, scores: [:], shots: [:], finished: false, fromWatch: true, start: 1, rules: rules)
        saveRound(); viewing = nil; askedFor = nil
        queue("start", hole: 1, ["course": c.id, "tee": tee, "start": 1, "rules": rules])
        locator.start(); workout.start()
        notice = "Round started"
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
        let g = Course.green(h, p), yards = Course.shown(g.middle, units)
        if let last = lastWidget, last.hole == r.hole, abs(last.yards - yards) < 5 || Date().timeIntervalSince(last.at) < 30 { return }
        lastWidget = (r.hole, yards, Date())
        var now: [String: Any] = ["hole": r.hole, "par": h.par, "yards": yards, "unit": Course.unit(units), "at": Date().timeIntervalSince1970]
        if let f = g.front { now["front"] = Course.shown(f, units) }
        if let b = g.back { now["back"] = Course.shown(b, units) }
        group?.set(now, forKey: "now")
        WidgetCenter.shared.reloadTimelines(ofKind: "FairwayFlowShortcut")
    }

    func countWaiting() {
        let n = (WCSession.isSupported() && session.activationState == .activated ? session.outstandingUserInfoTransfers.count : 0) + outbox.count
        DispatchQueue.main.async { self.waiting = n }
    }
    func session(_ session: WCSession, didFinish userInfoTransfer: WCSessionUserInfoTransfer, error: Error?) { countWaiting() }

    // MARK: WCSessionDelegate
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        receive(snapshot: session.receivedApplicationContext["snapshot"], course: session.receivedApplicationContext["course"])
        DispatchQueue.main.async { self.flush() }
        refresh()
    }
    func sessionReachabilityDidChange(_ session: WCSession) { refresh(); countWaiting() }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        receive(snapshot: applicationContext["snapshot"], course: applicationContext["course"])
    }
    // The slope of each green, sent once a course as a file. Moved before this returns, as the system asks.
    func session(_ session: WCSession, didReceive file: WCSessionFile) {
        guard let id = file.metadata?["ground"] as? String else { return }
        let to = groundURL(id)
        try? FileManager.default.removeItem(at: to)
        try? FileManager.default.moveItem(at: file.fileURL, to: to)
        DispatchQueue.main.async { if self.grids?.id == id { self.grids = nil }; self.objectWillChange.send() }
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
            // On the stack itself, so screens pushed onto it (the tee picker, stats) get them too.
            // On the root view only, starting a round from the tee picker crashed.
            NavigationStack(path: $path) { WatchHome() }
                // A new round (or none) starts the stack again, so the tee picker closes and the hole opens.
                .id(model.round?.roundId ?? "none")
                .environmentObject(model).environmentObject(model.locator)
                .onOpenURL { url in if url.scheme == "fairwayflow" { path = NavigationPath(); model.openPlay = UUID(); model.refresh() } }
        }
    }
}

// MARK: - Screens
// Three pages while playing, moved through with the Digital Crown: the hole (yards), the score, the round.
// No course pictures on the wrist: big numbers you can read at a glance, and big targets for a gloved hand.

let tan = Color(red: 0.85, green: 0.78, blue: 0.63)
let water = Color(red: 0.23, green: 0.53, blue: 0.79)
let panel = Color(white: 0.11)
let control = Color(white: 0.16)

func ordinal(_ n: Int) -> String { let t = n % 100; let s = (11...13).contains(t) ? "th" : n % 10 == 1 ? "st" : n % 10 == 2 ? "nd" : n % 10 == 3 ? "rd" : "th"; return "\(n)\(s)" }
func toPar(_ d: Int) -> String { d == 0 ? "E" : d > 0 ? "+\(d)" : "\(d)" }
func scoreName(_ n: Int, _ par: Int) -> String { n == 1 ? "Hole in one" : n <= par - 3 ? "Albatross" : n == par - 2 ? "Eagle" : n == par - 1 ? "Birdie" : n == par ? "Par" : n == par + 1 ? "Bogey" : n == par + 2 ? "Double bogey" : "\(toPar(n - par))" }

// Plain buttons answered only on their text, so the empty middle of a row (More stats, tees)
// did nothing. This makes the whole row tappable and dims it while pressed, so a tap feels answered.
struct Pressable: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.contentShape(Rectangle()).opacity(configuration.isPressed ? 0.6 : 1)
    }
}
// Double Tap (Series 9, Ultra 2 and later) presses the main button of a screen.
struct PrimaryTap: ViewModifier {
    func body(content: Content) -> some View {
        if #available(watchOS 11.0, *) { content.handGestureShortcut(.primaryAction) } else { content }
    }
}
struct BigButton: View {
    var title: String; var icon: String? = nil; var tint: Color = forest; var action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) { if let icon { Image(systemName: icon) }; Text(title).fontWeight(.semibold) }
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(Pressable()).background(tint, in: Capsule())
    }
}
struct Panel<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View { content.padding(.horizontal, 10).padding(.vertical, 7).frame(maxWidth: .infinity, alignment: .leading).background(panel, in: RoundedRectangle(cornerRadius: 14)) }
}

struct WatchHome: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    var body: some View {
        Group {
            if model.active, model.course != nil {
                TabView(selection: $model.page) {
                    WatchHolePage().tag(0)
                    WatchScorePage().tag(1)
                    WatchRoundPage().tag(2)
                }
                .tabViewStyle(.verticalPage)
            } else if let r = model.round, r.finished {
                WatchDone()
            } else {
                WatchStartHome()
            }
        }
        .safeAreaInset(edge: .bottom) {
            if !model.notice.isEmpty { Text(model.notice).font(.caption2).multilineTextAlignment(.center).padding(.horizontal, 6).padding(.vertical, 3).background(panel, in: Capsule()) }
        }
        .onAppear { model.refresh() }
        .onChange(of: model.openPlay) { _, _ in model.page = 0 }
        .onChange(of: locator.fix) { _, _ in model.moved() }
        .onChange(of: model.round?.hole) { _, _ in model.page = 0 }
        .onChange(of: model.notice) { _, value in
            guard !value.isEmpty else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 4) { if model.notice == value { model.notice = "" } }
        }
        .sheet(isPresented: Binding(get: { model.nextAsk != nil }, set: { if !$0 { model.nextAsk = nil } })) { WatchNextAsk().environmentObject(model).environmentObject(locator) }
        .overlay { if let cheer = model.celebration { WatchBirdie(cheer: cheer) { model.celebration = nil } } }
        .overlay(alignment: .bottomLeading) {
            if Demo.on {
                HStack(spacing: 4) {
                    Button { model.demoNext() } label: { demoPill("Walk ›") }.buttonStyle(Pressable()).accessibilityIdentifier("demo.next").accessibilityLabel("Demo walk")
                    if model.active { Button { model.page = (model.page + 1) % 3 } label: { demoPill("Page ›") }.buttonStyle(Pressable()).accessibilityIdentifier("demo.page").accessibilityLabel("Demo page") }
                }.padding(.leading, 14)
            }
        }
        .background(Color.black)
    }
}

func demoPill(_ t: String) -> some View { Text(t).font(.system(size: 10, weight: .semibold)).padding(.horizontal, 6).padding(.vertical, 2).background(Color.white.opacity(0.18), in: Capsule()) }

// MARK: Home: the logo, one Start round button, the course you are at
struct WatchStartHome: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    private func miles(_ c: CoursePack) -> Double? { locator.fix.map { $0.distance(from: c.middle) / 1609.34 } }
    private var sorted: [CoursePack] { model.library.sorted { (miles($0) ?? 9999) < (miles($1) ?? 9999) } }
    private func whereText(_ c: CoursePack) -> String {
        guard let m = miles(c) else { return "Par \(c.par)" }
        return m < 0.6 ? "You’re here · Par \(c.par)" : String(format: "%.1f mi · Par %d", m, c.par)
    }
    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                Image("Mark").resizable().scaledToFit().frame(width: 44, height: 44).clipShape(RoundedRectangle(cornerRadius: 11)).accessibilityHidden(true)
                Text("Fairway Flow").font(.system(size: 14, weight: .bold, design: .rounded))
                if let first = sorted.first {
                    NavigationLink { WatchPickTee(course: first) } label: {
                        Label("Start round", systemImage: "flag.fill").fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 46)
                    }.buttonStyle(Pressable()).background(forest, in: Capsule())
                    NavigationLink { WatchPickTee(course: first) } label: {
                        Panel { VStack(alignment: .leading, spacing: 1) { Text(first.name).font(.headline).lineLimit(2); Text(whereText(first)).font(.caption2).foregroundStyle(.secondary) } }
                    }.buttonStyle(Pressable())
                    if sorted.count > 1 { NavigationLink("Other courses") { WatchCourseList(courses: Array(sorted.dropFirst())) }.font(.footnote).buttonStyle(Pressable()).foregroundStyle(.secondary) }
                } else {
                    Panel { Text("Open a course on your iPhone once, and you can start it here.").font(.footnote) }
                }
                Text("Or start on iPhone. This opens by itself.").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }.padding(.horizontal, 4)
        }
        .onAppear { locator.start() }
    }
}
struct WatchCourseList: View {
    let courses: [CoursePack]
    var body: some View {
        List(courses) { c in NavigationLink { WatchPickTee(course: c) } label: { VStack(alignment: .leading) { Text(c.name).font(.headline); Text("Par \(c.par)").font(.caption2).foregroundStyle(.secondary) } } }
            .navigationTitle("Courses")
    }
}
struct WatchPickTee: View {
    @EnvironmentObject var model: WatchStore
    let course: CoursePack
    @State private var rules = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 5) {
                Text(course.name).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                Toggle(isOn: $rules) {
                    VStack(alignment: .leading, spacing: 0) { Text("Rules round").font(.footnote.weight(.semibold)); Text(rules ? "Yards only, for handicap rounds" : "Slope and putt reads on").font(.caption2).foregroundStyle(.secondary) }
                }.tint(forest).accessibilityIdentifier("rules")
                ForEach(course.tees, id: \.name) { t in
                    Button { model.start(course: course, tee: t.name, rules: rules) } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 0) { Text(t.name).font(.headline); Text("\(t.yards.reduce(0, +).formatted()) yd").font(.caption2).foregroundStyle(.secondary) }
                            Spacer()
                            if let cr = t.cr, let slope = t.slope { Text(String(format: "%.1f / %d", cr, slope)).font(.caption.weight(.semibold)) }
                        }
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(t.name == course.tee ? forest : panel, in: RoundedRectangle(cornerRadius: 13))
                    }.buttonStyle(Pressable())
                }
                Text("Rating / slope from the course’s scorecard.").font(.caption2).foregroundStyle(.secondary)
            }
        }.navigationTitle("Your tees")
    }
}

// MARK: Page 1: the hole
struct WatchHoleTitle: View {
    @EnvironmentObject var model: WatchStore
    @Environment(\.isLuminanceReduced) private var dim
    var live: Bool
    var body: some View {
        let n = model.shownHole
        HStack {
            if dim { Color.clear.frame(width: 34, height: 34) } else { circle("chevron.left", "Previous hole") { model.look(-1) } }
            Spacer(minLength: 2)
            VStack(spacing: 0) {
                HStack(spacing: 4) { Text("Hole \(n)").font(.headline); Circle().fill(live ? leaf : .orange).frame(width: 6, height: 6).accessibilityLabel(live ? "Watch GPS" : "No GPS yet") }
                Text(detail(n)).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            }
            Spacer(minLength: 2)
            if dim { Color.clear.frame(width: 34, height: 34) } else { circle("chevron.right", "Next hole") { model.look(1) } }
        }
    }
    private func detail(_ n: Int) -> String {
        var parts: [String] = []
        guard let h = model.hole(n) else { return "" }
        parts.append("Par \(h.par)")
        let tee = model.round?.tee ?? model.course?.tee
        if let yards = model.course?.tees.first(where: { $0.name == tee })?.yards, n <= yards.count { parts.append("\(yards[n - 1]) yd") }
        if let si = h.si { parts.append("Hcp \(si)") }
        return parts.joined(separator: " · ")
    }
    private func circle(_ icon: String, _ name: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: icon).font(.body.weight(.semibold)).frame(width: 34, height: 34).background(control, in: Circle()) }.buttonStyle(Pressable()).accessibilityLabel(name)
    }
}
struct WatchHolePage: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    @Environment(\.isLuminanceReduced) private var dim
    var body: some View {
        ScrollView {
            VStack(spacing: 4) {
                if let h = model.hole(model.shownHole), let at = model.from(model.shownHole) {
                    let g = Course.green(h, at.point), u = model.units
                    WatchHoleTitle(live: at.live)
                    if g.on, !model.strict, let grid = model.grid(h.hole) {
                        WatchPuttRead(hole: h, grid: grid, gps: at.point)
                    } else if g.on {
                        Text("\(Int((g.middle * (u == "metres" ? 1 : 3.28084)).rounded()))").font(.system(size: 76, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).padding(.top, 8)
                        Text(u == "metres" ? "metres to the pin" : "feet to the pin").font(.caption).foregroundStyle(.secondary)
                    } else {
                        side("Back", g.back, u)
                        Text("\(Course.shown(g.middle, u))").font(.system(size: 62, weight: .bold, design: .rounded)).minimumScaleFactor(0.5).lineLimit(1)
                            .accessibilityLabel("\(Course.shown(g.middle, u)) \(u) to the pin")
                        side("Front", g.front, u)
                    }
                    if let s = model.phoneNow, !g.on, !model.strict, let like = s.playsLike { Text(playsLine(like, s.wind)).font(.caption2).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8) }
                    if !at.live { Text(locator.off ? "Location is off for Fairway Flow" : "From the tee until GPS is found").font(.caption2).foregroundStyle(.orange) }
                    // Scoring one tap away from the yards: the Crown only scrolls a long page.
                    if !dim, model.viewing == nil {
                        BigButton(title: "Score hole \(model.shownHole)", icon: "pencil") { model.page = 1 }.padding(.top, 2)
                    }
                    if !dim { ForEach(Course.trouble(h, at.point).prefix(3)) { t in
                        HStack(spacing: 6) {
                            RoundedRectangle(cornerRadius: 3).fill(t.water ? water : tan).frame(width: 9, height: 9)
                            Text("\(t.water ? "Water" : "Bunker") \(t.side)").font(.caption2)
                            Spacer()
                            Text("\(Course.shown(t.reach, u)) · \(Course.shown(t.clear, u))").font(.caption.weight(.semibold).monospacedDigit())
                        }
                        .padding(.horizontal, 10).padding(.vertical, 5).background(panel, in: RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel("\(t.water ? "Water" : "Bunker") \(t.side), \(Course.shown(t.reach, u)) to reach, \(Course.shown(t.clear, u)) to clear")
                    }
                    }
                    if !dim, !g.on, let lay = layup(g.middle, u) {
                        HStack { Text("Leave 100 in").font(.caption2); Spacer(); Text(lay).font(.caption.weight(.semibold).monospacedDigit()).foregroundStyle(leaf) }
                            .padding(.horizontal, 10).padding(.vertical, 5).background(panel, in: RoundedRectangle(cornerRadius: 12))
                            .accessibilityLabel("Hit \(lay) to leave 100 \(u) to the pin")
                    }
                    if !dim && !Course.trouble(h, at.point).isEmpty { Text("Reach · clear. From the map, not a promise a shot is safe.").font(.system(size: 10)).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                    if !dim, model.viewing != nil, let r = model.round { BigButton(title: "Back to hole \(r.hole)", tint: control) { model.viewing = nil } }
                    WatchSyncTag()
                }
            }
        }
        // Each hole opens at the top: the old scroll position carried over and cut off the yards.
        .id(model.shownHole)
    }
    // The layup number: how far to hit to leave 100 to the middle of the green.
    private func layup(_ middle: Double, _ u: String) -> String? {
        let hundred = u == "metres" ? 100.0 : 91.44
        return middle > hundred + 80 ? "\(Course.shown(middle - hundred, u))" : nil
    }
    private func playsLine(_ like: Int, _ wind: String?) -> String { wind.map { "Plays like \(like) · \($0)" } ?? "Plays like \(like)" }
    private func side(_ label: String, _ m: Double?, _ u: String) -> some View {
        VStack(spacing: 0) {
            if label == "Front" { Text(m.map { "\(Course.shown($0, u))" } ?? "—").font(.title3.weight(.semibold)) }
            Text(label).font(.system(size: 10, weight: .semibold)).foregroundStyle(.secondary)
            if label == "Back" { Text(m.map { "\(Course.shown($0, u))" } ?? "—").font(.title3.weight(.semibold)) }
        }.accessibilityElement(children: .combine)
    }
}
// On the green: the phone's putt read. The ball starts at your GPS spot; GPS can be a few yards off on a
// green, so a tap on the drawing moves the ball. Off in a rules round.
struct GreenFrame {
    let c: [Double], fx: Double, fy: Double, scale: Double, mid: CGPoint
    init(ball: [Double], cup: [Double], size: CGSize) {
        let dx = cup[0] - ball[0], dy = cup[1] - ball[1], d = max(0.5, hypot(dx, dy))
        fx = dx / d; fy = dy / d; c = [(ball[0] + cup[0]) / 2, (ball[1] + cup[1]) / 2]
        scale = max(0.5, min(size.width / 10, size.height / (d + 4))); mid = CGPoint(x: size.width / 2, y: size.height / 2)
    }
    // Ball at the bottom, hole at the top.
    func screen(_ p: [Double]) -> CGPoint { let x = p[0] - c[0], y = p[1] - c[1]; return CGPoint(x: mid.x + (x * -fy + y * fx) * scale, y: mid.y - (x * fx + y * fy) * scale) }
    func course(_ s: CGPoint) -> [Double] { let a = (s.x - mid.x) / scale, b = -(s.y - mid.y) / scale; return [c[0] + a * -fy + b * fx, c[1] + a * fx + b * fy] }
}
struct WatchPuttRead: View {
    @EnvironmentObject var model: WatchStore
    let hole: PackHole; let grid: GreenGrid; let gps: [Double]
    @State private var placed: [Double]?
    @State private var read: PuttRead?
    private var ball: [Double] { placed ?? gps }
    var body: some View {
        VStack(spacing: 2) {
            GeometryReader { geo in
                let f = GreenFrame(ball: ball, cup: hole.cup, size: geo.size)
                Canvas { ctx, size in draw(ctx, f, size) }
                    .contentShape(Rectangle())
                    .gesture(SpatialTapGesture().onEnded { placed = f.course($0.location); WKInterfaceDevice.current().play(.click) })
            }
            .frame(height: 104).clipShape(RoundedRectangle(cornerRadius: 14))
            .accessibilityElement().accessibilityLabel("The green. Tap where your ball is.").accessibilityIdentifier("green.read")
            if let r = read {
                let w = Putt.words(r)
                Text("\(Int(r.feet.rounded())) ft").font(.system(size: 28, weight: .bold, design: .rounded)).accessibilityIdentifier("putt.feet")
                Text(w.line).font(.footnote.weight(.semibold)).foregroundStyle(leaf).multilineTextAlignment(.center).accessibilityIdentifier("putt.words")
                Text([w.hill, w.brk].compactMap { $0 }.joined(separator: " · ")).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
            } else { Text("Reading the green…").font(.caption2).foregroundStyle(.secondary) }
            if placed != nil { Button("Use my GPS spot") { placed = nil }.font(.caption2).buttonStyle(Pressable()).foregroundStyle(leaf) }
            else { Text("Tap the green to move the ball").font(.system(size: 10)).foregroundStyle(.secondary) }
            Text("\(pinWords(hole.pin)) · survey guide").font(.system(size: 10)).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
        }
        .task(id: ball.allSatisfy(\.isFinite) ? "\(hole.hole):\(Int((ball[0] * 2).rounded())):\(Int((ball[1] * 2).rounded()))" : "\(hole.hole)") {
            let g = grid, b = ball, c = hole.cup
            read = await Task.detached(priority: .userInitiated) { Putt.read(g, ball: b, cup: c) }.value
        }
    }
    private func draw(_ ctx: GraphicsContext, _ f: GreenFrame, _ size: CGSize) {
        ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(red: 0.06, green: 0.14, blue: 0.10)))
        var green = Path(); let pts = hole.green.map(f.screen)
        if let first = pts.first { green.move(to: first); for p in pts.dropFirst() { green.addLine(to: p) }; green.closeSubpath() }
        // High ground lighter, low ground darker, from the survey heights.
        var cells: [(CGRect, Double)] = [], lo = Double.infinity, hi = -Double.infinity
        for y in stride(from: 0.0, to: size.height, by: 5) { for x in stride(from: 0.0, to: size.width, by: 5) {
            let c = CGPoint(x: x + 2.5, y: y + 2.5), z = grid.height(f.course(c)); cells.append((CGRect(x: x, y: y, width: 5.5, height: 5.5), z))
            if green.contains(c) { lo = min(lo, z); hi = max(hi, z) }
        } }
        ctx.drawLayer { layer in
            layer.clip(to: green)
            for (r, z) in cells { let t = hi > lo ? max(0, min(1, (z - lo) / (hi - lo))) : 0.5; layer.fill(Path(r), with: .color(Color(red: 0.08 + 0.42 * t, green: 0.22 + 0.55 * t, blue: 0.15 + 0.40 * t))) }
        }
        ctx.stroke(green, with: .color(.white.opacity(0.45)), lineWidth: 1)
        let b = f.screen(ball), cup = f.screen(hole.cup)
        if let r = read, r.line.count > 1 {
            let k = r.line[min(4, r.line.count - 1)], s1 = f.screen(k), vx = s1.x - b.x, vy = s1.y - b.y, vl = max(0.001, hypot(vx, vy)), dd = hypot(cup.x - b.x, cup.y - b.y)
            let aim = CGPoint(x: b.x + vx / vl * dd, y: b.y + vy / vl * dd)
            if r.aim != nil {
                var dash = Path(); dash.move(to: b); dash.addLine(to: aim)
                ctx.stroke(dash, with: .color(.white.opacity(0.55)), style: StrokeStyle(lineWidth: 1.2, dash: [3, 3]))
                ctx.stroke(Path(ellipseIn: CGRect(x: aim.x - 3.5, y: aim.y - 3.5, width: 7, height: 7)), with: .color(.white), lineWidth: 1.3)
            }
            var roll = Path(); roll.move(to: f.screen(r.line[0])); for p in r.line.dropFirst() { roll.addLine(to: f.screen(p)) }
            ctx.stroke(roll, with: .color(leaf), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round))
        }
        var flag = Path(); flag.move(to: cup); flag.addLine(to: CGPoint(x: cup.x, y: cup.y - 15))
        ctx.stroke(flag, with: .color(.white), lineWidth: 1.6)
        var cloth = Path(); cloth.move(to: CGPoint(x: cup.x, y: cup.y - 15)); cloth.addLine(to: CGPoint(x: cup.x + 9, y: cup.y - 12)); cloth.addLine(to: CGPoint(x: cup.x, y: cup.y - 9)); cloth.closeSubpath()
        ctx.fill(cloth, with: .color(Color(red: 1, green: 0.35, blue: 0.31)))
        ctx.fill(Path(ellipseIn: CGRect(x: cup.x - 2.5, y: cup.y - 2.5, width: 5, height: 5)), with: .color(.white))
        ctx.fill(Path(ellipseIn: CGRect(x: b.x - 4.5, y: b.y - 4.5, width: 9, height: 9)), with: .color(.white))
        ctx.stroke(Path(ellipseIn: CGRect(x: b.x - 4.5, y: b.y - 4.5, width: 9, height: 9)), with: .color(.black), lineWidth: 1)
    }
}
struct WatchSyncTag: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        if !model.reachable && model.waiting > 0 {
            Label("iPhone away · \(model.waiting) waiting", systemImage: "iphone").font(.caption2).foregroundStyle(.secondary).padding(.horizontal, 8).padding(.vertical, 3).background(Color.white.opacity(0.12), in: Capsule())
        }
    }
}

// MARK: Page 2: the score, two taps
struct WatchScorePage: View {
    @EnvironmentObject var model: WatchStore
    @State private var strokes = 4
    @State private var putts: Int?
    @State private var fairway: String?
    @State private var green: String?
    @State private var chips: Int?
    @State private var sand: Int?
    @State private var pen: Int?
    @State private var editing = true
    @State private var statsOpen = false
    private var n: Int { model.shownHole }
    private var par: Int { model.hole(n)?.par ?? 4 }
    private var used: Int { (putts ?? 0) + (chips ?? 0) + (sand ?? 0) + (pen ?? 0) }
    private func load() {
        let s = model.round?.scores[String(n)]
        strokes = s?.strokes ?? par; putts = s?.putts; fairway = s?.fairway; green = s?.green; chips = s?.chips; sand = s?.sand; pen = s?.pen
        editing = s == nil
    }
    var body: some View {
        ScrollView {
            VStack(spacing: 6) {
                Text("Hole \(n) · Par \(par)").font(.headline)
                if !editing, let s = model.round?.scores[String(n)] {
                    Text("\(s.strokes)").font(.system(size: 64, weight: .bold, design: .rounded))
                    Text(scoreName(s.strokes, par)).font(.headline).foregroundStyle(s.strokes < par ? leaf : .primary)
                    Text(summary(s)).font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    if let next = model.nextHole(after: n), model.viewing == nil { BigButton(title: "Hole \(next)", icon: "arrow.right") { model.go(to: next) } }
                    BigButton(title: "Edit hole \(n)", tint: control) { editing = true }
                } else {
                    HStack {
                        step("minus", "One fewer stroke") { strokes = max(1, strokes - 1) }
                        Spacer()
                        VStack(spacing: 0) {
                            Text("\(strokes)").font(.system(size: 60, weight: .bold, design: .rounded)).contentTransition(.numericText())
                            Text(scoreName(strokes, par)).font(.caption.weight(.semibold)).foregroundStyle(strokes < par ? leaf : .secondary)
                        }
                        Spacer()
                        step("plus", "One more stroke") { strokes = min(15, strokes + 1) }
                    }
                    Text("Putts").font(.caption2.weight(.semibold)).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 4) {
                        ForEach(0...4, id: \.self) { k in
                            Button { putts = putts == k ? nil : k } label: { Text("\(k)").font(.headline).frame(maxWidth: .infinity, minHeight: 34) }
                                .buttonStyle(Pressable()).background(putts == k ? forest : control, in: RoundedRectangle(cornerRadius: 10)).disabled(k >= strokes && k > 0)
                                .accessibilityLabel("\(k) putts")
                        }
                    }
                    Button { statsOpen = true } label: {
                        HStack { Text("More stats").font(.footnote); Spacer(); Text(statsLine).font(.caption2).foregroundStyle(.secondary); Image(systemName: "chevron.right").font(.caption2) }.padding(.vertical, 4)
                    }.buttonStyle(Pressable())
                    if used > strokes { Text("Putts and shots add up to more than \(strokes).").font(.caption2).foregroundStyle(.orange) }
                    BigButton(title: "Save hole \(n)") {
                        model.save(hole: n, strokes: strokes, fairway: par > 3 ? fairway : nil, green: green ?? inferredGreen(strokes, putts, par), chips: chips, putts: putts, sand: sand, pen: pen)
                        WKInterfaceDevice.current().play(.success); editing = false
                    }
                        .disabled(used > strokes).opacity(used > strokes ? 0.5 : 1).modifier(PrimaryTap())
                }
                WatchSyncTag()
            }
        }
        .sheet(isPresented: $statsOpen) { WatchStats(par: par, strokes: strokes, putts: putts, fairway: $fairway, green: $green, chips: $chips, sand: $sand, pen: $pen) }
        .onAppear { load() }
        .onChange(of: n) { _, _ in load() }
        .onChange(of: model.round?.scores[String(n)]) { _, _ in if !editing { load() } }
    }
    private func summary(_ s: LocalScore) -> String {
        var parts: [String] = []
        if let p = s.putts { parts.append(p == 1 ? "1 putt" : "\(p) putts") }
        if let f = s.fairway { parts.append(f == "hit" ? "Fairway hit" : "Fairway \(f)") }
        if let g = s.green { parts.append(g == "hit" ? "Green in reg" : g == "miss" ? "Missed green" : "Missed \(g)") }
        return parts.joined(separator: " · ")
    }
    private var statsLine: String {
        let g = green ?? inferredGreen(strokes, putts, par)
        return [par > 3 ? fairway.map { $0 == "hit" ? "FW" : "FW \($0.prefix(1).uppercased())" } : nil, g.map { $0 == "hit" ? "GIR" : "No GIR" }].compactMap { $0 }.joined(separator: " · ")
    }
    private func step(_ icon: String, _ name: String, _ action: @escaping () -> Void) -> some View {
        Button(action: { action(); WKInterfaceDevice.current().play(.click) }) { Image(systemName: icon).font(.title3.weight(.bold)).frame(width: 44, height: 44).background(control, in: Circle()) }.buttonStyle(Pressable()).accessibilityLabel(name)
    }
}
// On in regulation is strokes minus putts at most par minus two. A putt from the fringe
// counts as a putt, so this can call a fringe two-putt a green hit; the golfer can change it.
func inferredGreen(_ strokes: Int, _ putts: Int?, _ par: Int) -> String? {
    guard let putts, putts > 0 || strokes <= par - 2 else { return nil }
    return strokes - putts <= par - 2 ? "hit" : nil
}
struct WatchStats: View {
    let par: Int
    var strokes: Int = 4
    var putts: Int? = nil
    @Binding var fairway: String?
    @Binding var green: String?
    @Binding var chips: Int?
    @Binding var sand: Int?
    @Binding var pen: Int?
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                if par > 3 {
                    Text("Fairway").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                    pick("long", "arrow.up", "Long").frame(maxWidth: .infinity)
                    HStack(spacing: 4) { pick("left", "arrow.left", "Left"); pick("hit", "checkmark", "Hit"); pick("right", "arrow.right", "Right") }
                    pick("short", "arrow.down", "Short").frame(maxWidth: .infinity)
                }
                if inferredGreen(strokes, putts, par) == "hit" && (green == nil || green == "hit") {
                    Label("Green in regulation", systemImage: "checkmark.circle").font(.footnote).foregroundStyle(leaf)
                    Text("From your strokes and putts.").font(.caption2).foregroundStyle(.secondary)
                } else {
                    Text(putts == nil ? "Green" : "Missed the green? Where").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                    side("long", "Long").frame(maxWidth: .infinity)
                    HStack(spacing: 4) { side("left", "Left"); side("hit", "On"); side("right", "Right") }
                    side("short", "Short").frame(maxWidth: .infinity)
                }
                count("Chips", $chips); count("Sand", $sand); count("Penalties", $pen)
                BigButton(title: "Done") { dismiss() }
            }
        }.navigationTitle("More stats")
    }
    private func pick(_ key: String, _ icon: String, _ name: String) -> some View {
        Button { fairway = fairway == key ? nil : key } label: { Image(systemName: icon).font(.body.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 36) }
            .buttonStyle(Pressable()).background(fairway == key ? forest : control, in: RoundedRectangle(cornerRadius: 10)).accessibilityLabel("Fairway \(name)")
    }
    private func side(_ key: String, _ label: String) -> some View {
        Button { green = green == key ? nil : key } label: { Text(label).font(.footnote.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 32) }
            .buttonStyle(Pressable()).background(green == key ? forest : control, in: RoundedRectangle(cornerRadius: 10)).accessibilityLabel(key == "hit" ? "On the green" : "Missed \(label.lowercased())")
    }
    private func choice(_ label: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) { Text(label).font(.headline).frame(maxWidth: .infinity, minHeight: 36) }.buttonStyle(Pressable()).background(on ? forest : control, in: RoundedRectangle(cornerRadius: 10))
    }
    private func count(_ label: String, _ value: Binding<Int?>) -> some View {
        HStack {
            Text(label).font(.footnote)
            Spacer()
            Button { value.wrappedValue = max(0, (value.wrappedValue ?? 0) - 1) } label: { Image(systemName: "minus").frame(width: 30, height: 30).background(control, in: Circle()) }.buttonStyle(Pressable()).accessibilityLabel("Fewer \(label.lowercased())")
            Text("\(value.wrappedValue ?? 0)").font(.headline.monospacedDigit()).frame(width: 22)
            Button { value.wrappedValue = min(9, (value.wrappedValue ?? 0) + 1) } label: { Image(systemName: "plus").frame(width: 30, height: 30).background(control, in: Circle()) }.buttonStyle(Pressable()).accessibilityLabel("More \(label.lowercased())")
        }
    }
}

// MARK: Page 3: the round
struct WatchRoundPage: View {
    @EnvironmentObject var model: WatchStore
    @State private var shot: Double?
    @State private var shotOpen = false
    @State private var ending = false
    @State private var request: String?
    private func clock(_ ms: Double, _ tz: String?) -> String {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: tz ?? TimeZone.current.identifier); f.dateFormat = "h:mm a"
        return f.string(from: Date(timeIntervalSince1970: ms / 1000))
    }
    var body: some View {
        let holes = model.course?.holes ?? [], scores = model.round?.scores ?? [:]
        let played = holes.filter { scores[String($0.hole)] != nil }
        let total = played.reduce(0) { $0 + (scores[String($1.hole)]?.strokes ?? 0) }, par = played.reduce(0) { $0 + $1.par }
        let s = model.snapshot?.roundId == model.round?.roundId ? model.snapshot : nil
        ScrollView {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(played.isEmpty ? "–" : toPar(total - par)).font(.system(size: 40, weight: .bold, design: .rounded)).foregroundStyle(total < par ? leaf : .primary)
                    Text(played.isEmpty ? "No holes yet" : "thru \(played.count) · \(total) strokes").font(.caption2).foregroundStyle(.secondary)
                }
                nine("Front 9", Array(holes.prefix(9)), scores)
                if holes.count > 9 { nine("Back 9", Array(holes.dropFirst(9)), scores) }
                if let s, nowMs() - s.updatedAt < 5 * 60000, let end = s.finishLow ?? s.finish {
                    Text(paceLine(clock(end, s.tz), s)).font(.caption2)
                } else if let r = model.round {
                    Text("\(Int((nowMs() - r.startedAt) / 60000)) min played").font(.caption2).foregroundStyle(.secondary)
                }
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 4), GridItem(.flexible(), spacing: 4)], spacing: 4) {
                    tile("scope", "Mark shot") { shot = model.markShot(); shotOpen = shot != nil }
                    if model.course?.phone != nil { tile("phone.fill", "Call course") { model.call() } }
                    NavigationLink { WatchMessages(list: s?.messages ?? []) } label: { tileLabel("envelope.fill", (s?.messages.count ?? 0) > 0 ? "Messages · \(s?.messages.count ?? 0)" : "Messages") }.buttonStyle(Pressable())
                    if s?.courseConnected == true { tile("hand.raised.fill", "Tell staff") { request = "hand" } }
                    tile("stop.fill", "End round") { ending = true }
                }
                WatchSyncTag()
                Text(model.workout.running ? "Golf workout on" : "Golf workout off").font(.system(size: 10)).foregroundStyle(.secondary)
            }
        }
        .sheet(isPresented: $shotOpen) { WatchShotSheet(distance: shot).environmentObject(model) }
        .confirmationDialog("End this round?", isPresented: $ending) {
            Button("End round", role: .destructive) { model.endRound() }
            Button("Keep playing", role: .cancel) {}
        } message: { Text("Your scores stay saved. Finish the card on your iPhone.") }
        .sheet(isPresented: Binding(get: { request != nil }, set: { if !$0 { request = nil } })) {
            ScrollView { VStack(spacing: 8) {
                Text("Tell course staff").font(.headline)
                Button("We’re waiting") { model.send("report", fields: ["kind": "waiting"]); request = nil }.disabled(model.busy || !model.reachable)
                Button("Need assistance") { model.send("report", fields: ["kind": "hand"]); request = nil }.disabled(model.busy || !model.reachable)
                Text("Staff see your hole number. Response time varies. For emergencies, call emergency services.").font(.caption2).foregroundStyle(.secondary).multilineTextAlignment(.center)
            } }
        }
    }
    private func paceLine(_ at: String, _ s: RoundSnapshot) -> String {
        let how: String
        if s.waiting >= 2 { how = "waiting \(s.waiting) min" } else if s.behind >= 5 { how = "\(s.behind) min behind" } else { how = "on pace" }
        return "Finish about \(at) · \(how)"
    }
    private func nine(_ label: String, _ holes: [PackHole], _ scores: [String: LocalScore]) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.system(size: 10, weight: .semibold)).foregroundStyle(.secondary)
            HStack(spacing: 2) {
                ForEach(holes, id: \.hole) { h in
                    WatchCardCell(hole: h.hole, par: h.par, strokes: scores[String(h.hole)]?.strokes)
                }
            }
        }
    }
    private func tileLabel(_ icon: String, _ title: String) -> some View {
        VStack(alignment: .leading, spacing: 2) { Image(systemName: icon).font(.body); Text(title).font(.caption2).lineLimit(1).minimumScaleFactor(0.8) }
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading).padding(.horizontal, 9).background(panel, in: RoundedRectangle(cornerRadius: 13))
    }
    private func tile(_ icon: String, _ title: String, _ action: @escaping () -> Void) -> some View { Button(action: action) { tileLabel(icon, title) }.buttonStyle(Pressable()) }
}
struct WatchCardCell: View {
    let hole: Int; let par: Int; let strokes: Int?
    private var under: Bool { (strokes ?? par) < par }
    var body: some View {
        Text(strokes.map { String($0) } ?? "·")
            .font(.system(size: 11, weight: .bold, design: .rounded))
            .foregroundStyle(strokes == nil ? Color.gray : under ? leaf : Color.white)
            .frame(maxWidth: .infinity, minHeight: 18)
            .background(under ? Color.clear : panel, in: RoundedRectangle(cornerRadius: 5))
            .overlay { if under { Circle().stroke(leaf, lineWidth: 1.5) } }
            .accessibilityLabel(strokes.map { "Hole \(hole), \($0)" } ?? "Hole \(hole), not played")
    }
}
struct WatchMessages: View {
    let list: [WatchMessage]
    var body: some View {
        List {
            if list.isEmpty { Text("No messages from the course.") }
            ForEach(list) { Text($0.text) }
        }.navigationTitle("Messages")
    }
}
struct WatchShotSheet: View {
    @EnvironmentObject var model: WatchStore
    let distance: Double?
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        VStack(spacing: 6) {
            Image(systemName: "scope").font(.title2).foregroundStyle(leaf)
            if let d = distance {
                Text("\(Course.shown(d, model.units))").font(.system(size: 54, weight: .bold, design: .rounded)) + Text(" \(Course.unit(model.units))").font(.title3).foregroundColor(.secondary)
                Text("Shot \(model.shotCount) · hole \(model.round?.hole ?? 1)").font(.caption2).foregroundStyle(.secondary)
            }
            BigButton(title: "Done") { dismiss() }
            Button("Undo") { model.undoShot(); dismiss() }.buttonStyle(Pressable()).font(.footnote).foregroundStyle(.secondary)
        }
    }
}

// Walked onto the next tee: ask, never move on by ourselves.
struct WatchNextAsk: View {
    @EnvironmentObject var model: WatchStore
    @EnvironmentObject var locator: Locator
    var body: some View {
        if let n = model.nextAsk, let r = model.round, let h = model.hole(n) {
            let tee = model.course?.tees.first(where: { $0.name == r.tee })?.yards
            let len: Int? = tee.flatMap { n <= $0.count ? $0[n - 1] : nil }
            let pin = model.here.map { Course.shown(Course.dist($0, h.cup), model.units) }
            ScrollView {
                VStack(spacing: 6) {
                    if let s = r.scores[String(r.hole)] { Label("Hole \(r.hole) · \(s.strokes) · \(scoreName(s.strokes, model.hole(r.hole)?.par ?? 4))", systemImage: "checkmark.circle.fill").font(.caption2).foregroundStyle(leaf) }
                    else { Text("Hole \(r.hole) has no score yet.").font(.caption2).foregroundStyle(.orange) }
                    Text("On the \(ordinal(n)) tee?").font(.headline)
                    Panel {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(len.map { "Hole \(n) · Par \(h.par) · \($0) yd" } ?? "Hole \(n) · Par \(h.par)").font(.footnote.weight(.semibold))
                            if let pin { Text("\(pin)").font(.system(size: 30, weight: .bold, design: .rounded)) + Text(" to the pin").font(.caption2).foregroundColor(.secondary) }
                        }
                    }
                    BigButton(title: "Go to hole \(n)") { model.go(to: n) }
                    Button("Not yet") { model.nextAsk = nil }.buttonStyle(Pressable()).foregroundStyle(.secondary)
                }
            }
        }
    }
}

// The end of a round: the total, the stats entered, and where it went.
struct WatchDone: View {
    @EnvironmentObject var model: WatchStore
    var body: some View {
        let holes = model.course?.holes ?? [], scores = model.round?.scores ?? [:]
        let played = holes.filter { scores[String($0.hole)] != nil }
        let total = played.reduce(0) { $0 + (scores[String($1.hole)]?.strokes ?? 0) }, par = played.reduce(0) { $0 + $1.par }
        let putts = played.compactMap { scores[String($0.hole)]?.putts }.reduce(0, +)
        let fwHoles = played.filter { $0.par > 3 }, fw = fwHoles.filter { scores[String($0.hole)]?.fairway == "hit" }.count
        let gir = played.filter { scores[String($0.hole)]?.green == "hit" }.count
        ScrollView {
            VStack(spacing: 6) {
                Image("Mark").resizable().scaledToFit().frame(width: 32, height: 32).clipShape(RoundedRectangle(cornerRadius: 8)).accessibilityHidden(true)
                Text(played.isEmpty ? "–" : "\(total)").font(.system(size: 52, weight: .bold, design: .rounded))
                Text("\(played.isEmpty ? "" : toPar(total - par) + " · ")\(model.course?.name ?? "")").font(.footnote).lineLimit(1)
                HStack(spacing: 4) { stat("\(putts)", "putts"); stat("\(fw)/\(fwHoles.count)", "fairways"); stat("\(gir)", "greens") }
                Text(model.waiting > 0 ? "\(model.waiting) waiting to send to iPhone" : "Saved to iPhone and Health").font(.caption2).foregroundStyle(model.waiting > 0 ? Color.orange : leaf)
                BigButton(title: "New round", tint: control) { model.clearFinished() }
            }
        }
    }
    private func stat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 0) { Text(value).font(.headline); Text(label).font(.system(size: 9.5)).foregroundStyle(.secondary) }.frame(maxWidth: .infinity, minHeight: 38).background(panel, in: RoundedRectangle(cornerRadius: 10))
    }
}

struct WatchCelebration { let id = UUID(); var strokes: Int; var par: Int; var hole: Int
    var title: String { strokes == 1 ? "Hole in one" : strokes <= par - 3 ? "Albatross" : strokes == par - 2 ? "Eagle" : "Birdie" }
}
struct WatchBirdie: View {
    var cheer: WatchCelebration
    var close: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var appeared = false
    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black
            VStack(spacing: 4) {
                Text(String(cheer.strokes)).font(.system(size: 50, weight: .bold, design: .rounded)).frame(width: 80, height: 80).overlay(Circle().stroke(Color.white, lineWidth: 2)).scaleEffect(appeared || reduceMotion ? 1 : 1.15)
                Text(cheer.title).font(.title2.bold()).minimumScaleFactor(0.6)
                Text("Hole \(cheer.hole) · Par \(cheer.par) · saved").font(.caption2).foregroundStyle(.secondary)
                Spacer()
            }.foregroundStyle(.white).padding(.top, 26)
        }
        // No close button over the clock: it closes by itself, or with a tap anywhere.
        .contentShape(Rectangle()).onTapGesture { close() }.accessibilityAddTraits(.isButton).accessibilityHint("Closes")
        .ignoresSafeArea().onAppear { WKInterfaceDevice.current().play(.success); withAnimation(reduceMotion ? nil : .spring(response: 0.4, dampingFraction: 0.85)) { appeared = true } }.accessibilityElement(children: .contain)
    }
}
