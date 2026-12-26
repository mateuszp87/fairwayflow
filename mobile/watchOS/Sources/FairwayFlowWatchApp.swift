import SwiftUI
import WatchConnectivity
import WatchKit

struct WatchScore: Decodable { var strokes: [Int?]; var putts: Int?; var own: Int? { strokes.first.flatMap { $0 } } }
struct WatchMessage: Decodable, Identifiable { var id: Int; var text: String }
struct WatchWait: Decodable { var hole: Int; var wait: Int }
struct RoundSnapshot: Decodable {
    var roundId: String; var course: String; var hole: Int; var par: Int
    var active: Bool; var finished: Bool; var units: String
    var wind: String?; var source: String?; var front: Int?; var middle: Int?; var back: Int?; var playsLike: Int?
    var waiting: Int; var finish: Double?; var finishLow: Double?; var finishHigh: Double?; var tz: String?
    var behind: Int; var elapsed: Int; var shots: Int; var scores: [String: WatchScore]
    var path: [[Double]]; var messages: [WatchMessage]; var upcoming: [WatchWait]; var updatedAt: Double
}

final class WatchRound: NSObject, ObservableObject, WCSessionDelegate {
    @Published var round: RoundSnapshot?
    @Published var reachable = false
    @Published var busy = false
    @Published var notice = ""
    private let session = WCSession.default
    override init() {
        super.init(); session.delegate = self; session.activate()
    }
    private func receive(_ value: Any?) {
        guard let data = value as? Data, let decoded = try? JSONDecoder().decode(RoundSnapshot.self, from: data) else { return }
        DispatchQueue.main.async {
            if let old = self.round, old.updatedAt > decoded.updatedAt { return }
            self.round = decoded
        }
    }
    func refresh() {
        DispatchQueue.main.async { self.reachable = self.session.isReachable }
        guard session.isReachable else { return }
        session.sendMessage(["request": "snapshot"], replyHandler: { self.receive($0["snapshot"]) }, errorHandler: { _ in })
    }
    func send(_ type: String, fields: [String: Any] = [:]) {
        guard let round, round.active, !round.finished, session.isReachable, !busy,
              Date().timeIntervalSince1970 * 1000 - round.updatedAt < 30000 else { notice = "Open your iPhone to reconnect."; return }
        busy = true; notice = ""
        var action = fields; action["type"] = type; action["roundId"] = round.roundId; action["hole"] = round.hole
        session.sendMessage(["id": UUID().uuidString, "action": action], replyHandler: { result in
            DispatchQueue.main.async {
                self.busy = false
                let accepted = result["accepted"] as? Bool == true
                self.notice = accepted ? "Updated on your iPhone." : "Not saved. Open your iPhone to check."
                WKInterfaceDevice.current().play(accepted ? .success : .failure)
                self.refresh()
            }
        }, errorHandler: { _ in DispatchQueue.main.async { self.busy = false; self.notice = "Not saved. Reconnect your iPhone." } })
    }
    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        receive(session.receivedApplicationContext["snapshot"]); refresh()
    }
    func sessionReachabilityDidChange(_ session: WCSession) { refresh() }
    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { receive(applicationContext["snapshot"]) }
}

@main struct FairwayFlowWatchApp: App {
    @StateObject private var model = WatchRound()
    var body: some Scene { WindowGroup { NavigationStack { WatchHome().environmentObject(model) } } }
}
struct WatchHome: View {
    @EnvironmentObject var model: WatchRound
    @State private var strokes = 4
    @State private var putts = 2
    @State private var next = false
    private let forest = Color(red: 0.106, green: 0.302, blue: 0.243)
    private func clock(_ value: Double?, _ tz: String?) -> String {
        guard let value else { return "—" }
        let f = DateFormatter(); f.timeZone = TimeZone(identifier: tz ?? "America/Los_Angeles"); f.dateFormat = "h:mm"
        return f.string(from: Date(timeIntervalSince1970: value / 1000))
    }
    var body: some View {
        Group {
            if let r = model.round {
                if r.finished { VStack { Image(systemName: "flag.checkered"); Text("Round complete").font(.title3.bold()); Text("Review your card on iPhone.").font(.footnote) } }
                else if !r.active { welcome }
                else {
                    TabView {
                        ScrollView {
                            VStack(spacing: 10) {
                                Text("Hole \(r.hole) · Par \(r.par)").font(.caption).foregroundStyle(.secondary)
                                Text("\(r.source == "Tee estimate" ? "Tee estimate" : "To the pin") · \(r.units == "metres" ? "m" : "yd")").font(.caption2)
                                Text(r.middle.map(String.init) ?? "—").font(.system(size: 64, weight: .bold, design: .rounded)).minimumScaleFactor(0.5)
                                HStack { yard("Front", r.front); Spacer(); yard("Back", r.back) }
                                if let like = r.playsLike { Text("Plays like \(like)").font(.caption2).foregroundStyle(.secondary) }
                                if let wind = r.wind { Text(wind).font(.caption2).foregroundStyle(.secondary) }
                                Text(r.waiting >= 2 ? "Waiting · \(r.waiting) min" : "Check Pace for your finish").font(.caption2)
                                NavigationLink("Hole overview") { HoleOverview(points: r.path) }
                            }
                        }.tag(0)
                        ScrollView {
                            VStack(spacing: 8) {
                                Text("Your score · Hole \(r.hole)").font(.headline)
                                Stepper(value: $strokes, in: 1...99) { Text("\(strokes) strokes").font(.title3.bold()) }
                                Stepper(value: $putts, in: 0...min(10, strokes)) { Text("\(putts) putts") }
                                Button("Save score") { model.send("score", fields: ["strokes": strokes, "putts": putts]) }.tint(forest).disabled(putts > strokes || !model.reachable || model.busy)
                                if let s = r.scores[String(r.hole)]?.own { Text("On iPhone: \(s)").font(.caption) }
                            }
                        }.onChange(of: strokes) { _, value in putts = min(putts, value) }.tag(1)
                        ScrollView {
                            VStack(spacing: 12) {
                                Text("Expected finish").font(.caption)
                                Text("\(clock(r.finishLow ?? r.finish, r.tz)) – \(clock(r.finishHigh ?? r.finish, r.tz))").font(.title3.bold())
                                Text(r.waiting >= 2 ? "Waiting \(r.waiting) min" : r.behind >= 5 ? "\(r.behind) min behind" : "On pace").font(.headline)
                                if r.waiting >= 2 { Text("Waiting is separate from your playing pace.").font(.caption2) }
                                ForEach(r.upcoming, id: \.hole) { h in HStack { Text("Hole \(h.hole)"); Spacer(); Text(h.wait > 0 ? "\(h.wait) min wait" : "No wait expected") }.font(.caption2) }
                                Text("Estimates, not a clear-to-hit signal.").font(.caption2).foregroundStyle(.secondary)
                            }
                        }.tag(2)
                        List {
                            Button("Mark shot · \(r.shots)") { model.send("shot") }.disabled(!model.reachable || model.busy)
                            NavigationLink("Your card") { List(r.scores.keys.sorted { (Int($0) ?? 0) < (Int($1) ?? 0) }, id: \.self) { key in Text("Hole \(key): \(r.scores[key]?.own ?? 0)") } }
                            NavigationLink("Messages · \(r.messages.count)") { List { if r.messages.isEmpty { Text("No course messages.") }; ForEach(r.messages) { Text($0.text) } } }
                            Button("Open Clubhouse on iPhone") { model.send("clubhouse") }.disabled(!model.reachable || model.busy)
                            Button("Next hole") { next = true }.disabled(!model.reachable || model.busy)
                        }.tag(3)
                    }.tabViewStyle(.page)
                    .confirmationDialog("Move to the next tee?", isPresented: $next) { Button("Move to next hole") { model.send("next") }; Button("Cancel", role: .cancel) {} }
                    .onAppear { scores(r) }
                    .onChange(of: r.hole) { _, _ in scores(r) }
                    .onChange(of: r.scores[String(r.hole)]?.own) { _, _ in scores(r) }
                    .onChange(of: r.scores[String(r.hole)]?.putts) { _, _ in scores(r) }
                }
            } else { welcome }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 2) {
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    if let updated = model.round?.updatedAt, context.date.timeIntervalSince1970 * 1000 - updated > 30000 { Text("Last update is over 30s old").font(.caption2).foregroundStyle(.orange) }
                }
                if !model.reachable { Text("iPhone not connected").font(.caption2).foregroundStyle(.secondary) }
                if !model.notice.isEmpty { Text(model.notice).font(.caption2) }
            }.padding(.horizontal, 4)
        }
        .onAppear { model.refresh() }
        .background(Color.black)
        .navigationTitle("Fairway Flow")
    }
    private var welcome: some View { VStack(spacing: 12) { Image(systemName: "flag.fill").foregroundStyle(forest); Text("Ready when you are.").font(.title3.bold()); Text("Start your round on iPhone.").font(.footnote).multilineTextAlignment(.center); Button("Reconnect") { model.refresh() } } }
    private func yard(_ name: String, _ value: Int?) -> some View { VStack { Text(name).font(.caption2).foregroundStyle(.secondary); Text(value.map(String.init) ?? "—").font(.title3.bold()) } }
    private func scores(_ r: RoundSnapshot) { strokes = r.scores[String(r.hole)]?.own ?? r.par; putts = r.scores[String(r.hole)]?.putts ?? 2 }
}

struct HoleOverview: View {
    var points: [[Double]]
    var body: some View {
        VStack {
            Canvas { context, size in
                let valid = points.filter { $0.count == 2 }
                guard let first = valid.first, let minX = valid.map({ $0[0] }).min(), let maxX = valid.map({ $0[0] }).max(), let minY = valid.map({ $0[1] }).min(), let maxY = valid.map({ $0[1] }).max() else { return }
                let scale = min(Double(size.width - 28) / max(1, maxX - minX), Double(size.height - 28) / max(1, maxY - minY))
                func point(_ p: [Double]) -> CGPoint { CGPoint(x: CGFloat(14 + (p[0] - minX) * scale), y: CGFloat(14 + (p[1] - minY) * scale)) }
                var path = Path(); path.move(to: point(first)); for p in valid.dropFirst() { path.addLine(to: point(p)) }
                context.stroke(path, with: .color(Color(red: 0.106, green: 0.302, blue: 0.243)), style: StrokeStyle(lineWidth: 24, lineCap: .round, lineJoin: .round))
                context.stroke(path, with: .color(.green), style: StrokeStyle(lineWidth: 2, dash: [3,5]))
            }.frame(height: 150)
            Text("Tee to green overview").font(.caption2).foregroundStyle(.secondary)
        }.navigationTitle("Your hole")
    }
}
