import SwiftUI
import WatchConnectivity
import WatchKit

struct WatchScore: Decodable, Equatable { var strokes: [Int?]; var putts: Int?; var chips: Int?; var fairway: String?; var green: String?; var own: Int? { strokes.first.flatMap { $0 } } }
struct WatchMessage: Decodable, Identifiable { var id: Int; var text: String }
struct WatchWait: Decodable { var hole: Int; var wait: Int }
struct WatchLocation: Decodable { var kind: String; var fixAt: Double?; var accuracy: Double? }
struct RoundSnapshot: Decodable {
    var roundId: String; var course: String; var hole: Int; var par: Int
    var active: Bool; var finished: Bool; var units: String
    var wind: String?; var source: String?; var front: Int?; var middle: Int?; var back: Int?; var playsLike: Int?
    var onGreen: Bool?; var greenFeet: Int?; var greenMetres: Double?
    var location: WatchLocation?; var nextHolePrompt: Int?; var courseConnected: Bool?
    var remaining: Int?; var timeZoneLabel: String?
    var waiting: Int; var finish: Double?; var finishLow: Double?; var finishHigh: Double?; var tz: String?
    var behind: Int; var elapsed: Int; var shots: Int; var scores: [String: WatchScore]
    var messages: [WatchMessage]; var upcoming: [WatchWait]; var updatedAt: Double
}

final class WatchRound: NSObject, ObservableObject, WCSessionDelegate {
    @Published var round: RoundSnapshot?
    @Published var reachable = false
    @Published var busy = false
    @Published var notice = ""
    @Published var openPlay = UUID()
    @Published var celebration: WatchCelebration?
    private let session = WCSession.default
    override init() {
        super.init(); session.delegate = self; session.activate()
    }
    private func receive(_ value: Any?) {
        guard let data = value as? Data, let decoded = try? JSONDecoder().decode(RoundSnapshot.self, from: data) else { return }
        DispatchQueue.main.async {
            if let old = self.round, old.updatedAt > decoded.updatedAt { return }
            if let old = self.round, old.roundId == decoded.roundId, old.hole == decoded.hole,
               let n = decoded.scores[String(decoded.hole)]?.own, n < decoded.par,
               old.scores[String(old.hole)]?.own != n {
                let cheer = WatchCelebration(strokes: n, par: decoded.par, hole: decoded.hole)
                self.celebration = cheer
                DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if self.celebration?.id == cheer.id { self.celebration = nil } }
            }
            if decoded.nextHolePrompt != nil && (self.round?.roundId != decoded.roundId || self.round?.nextHolePrompt != decoded.nextHolePrompt) { WKInterfaceDevice.current().play(.click) }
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
                self.notice = accepted ? (type == "report" ? "Sent to course staff. Response time varies." : "Updated on your iPhone.") : "Not saved. Open your iPhone to check."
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
    @State private var path = NavigationPath()
    var body: some Scene { WindowGroup {
        NavigationStack(path: $path) { WatchHome().environmentObject(model) }
            .onOpenURL { url in if url.scheme == "fairwayflow" { path = NavigationPath(); model.openPlay = UUID(); model.refresh() } }
    } }
}
struct WatchHome: View {
    @EnvironmentObject var model: WatchRound
    @State private var next = false
    @State private var tab = 0
    @State private var request: String?
    private let forest = Color(red: 0.106, green: 0.302, blue: 0.243)
    var body: some View {
        Group {
            if let r = model.round {
                if r.finished { VStack { Image(systemName: "flag.checkered"); Text("Round complete").font(.title3.bold()); Text("Review your card on iPhone.").font(.footnote) } }
                else if !r.active { welcome }
                else {
                    TabView(selection: $tab) {
                        WatchYardages(round: r).tag(0)
                        WatchScoring(round: r, model: model).tag(1)
                        WatchPaceView(round: r).tag(2)
                        List {
                            Button("We’re waiting") { request = "waiting" }.disabled(r.courseConnected != true || !model.reachable || model.busy)
                            Button("Need assistance") { request = "hand" }.disabled(r.courseConnected != true || !model.reachable || model.busy)
                            if r.courseConnected != true { Text("Join a partner course on iPhone to contact staff.").font(.caption2) }
                            Button("Mark shot · \(r.shots)") { model.send("shot") }.disabled(!model.reachable || model.busy)
                            NavigationLink("Your card") { List(r.scores.keys.sorted { (Int($0) ?? 0) < (Int($1) ?? 0) }, id: \.self) { key in VStack(alignment: .leading) { Text("Hole \(key): \(r.scores[key]?.own ?? 0)"); Text("\(r.scores[key]?.putts.map(String.init) ?? "—") putts · \(r.scores[key]?.chips.map(String.init) ?? "—") chips").font(.caption2); Text("Fairway \(r.scores[key]?.fairway ?? "—") · GIR \(r.scores[key]?.green == "hit" ? "Yes" : r.scores[key]?.green == nil ? "—" : "No")").font(.caption2) } } }
                            NavigationLink("Messages · \(r.messages.count)") { List { if r.messages.isEmpty { Text("No course messages.") }; ForEach(r.messages) { Text($0.text) } } }
                            Button("Open Clubhouse on iPhone") { model.send("clubhouse") }.disabled(!model.reachable || model.busy)
                            Button("Next hole") { next = true }.disabled(!model.reachable || model.busy)
                        }.tag(3)
                    }.tabViewStyle(.page)
                    .confirmationDialog("Move to the next tee?", isPresented: $next) { Button("Move to next hole") { model.send("next") }; Button("Cancel", role: .cancel) {} }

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
        .onChange(of: model.openPlay) { _, _ in tab = 0 }
        .sheet(isPresented: Binding(get: { request != nil }, set: { if !$0 { request = nil } })) {
            ScrollView { VStack(spacing: 8) {
                Text(request == "waiting" ? "Tell staff you’re waiting?" : "Request assistance?").font(.headline)
                Text("Staff receive your hole number. Response time varies.").font(.caption2)
                Text(request == "waiting" ? "This reports a wait, not a slow group." : "For emergencies, call emergency services.").font(.caption2)
                Button("Send to course") { if let request { model.send("report", fields: ["kind": request]) }; request = nil }.disabled(model.busy || !model.reachable)
                Button("Cancel") { request = nil }
            } }
        }
        .sheet(isPresented: Binding(get: { model.round?.nextHolePrompt != nil && request == nil }, set: { if !$0 { model.send("dismiss-next") } })) {
            if let r = model.round, let hole = r.nextHolePrompt {
                VStack(spacing: 8) {
                    Text("At hole \(hole)?").font(.headline)
                    Text(r.scores[String(r.hole)] == nil ? "Hole \(r.hole) has no saved score." : "Your previous score is saved.").font(.caption2)
                    Button("Yes, hole \(hole)") { model.send("next", fields: ["to": hole]) }.disabled(model.busy || !model.reachable)
                    Button("Not yet") { model.send("dismiss-next") }.disabled(model.busy || !model.reachable)
                }
            }
        }
        .overlay { if let cheer = model.celebration { WatchBirdie(cheer: cheer) { model.celebration = nil } } }
        .background(Color.black)
        .navigationTitle("Fairway Flow")
    }
    private var welcome: some View { VStack(spacing: 12) { Image(systemName: "flag.fill").foregroundStyle(forest); Text("Ready when you are.").font(.title3.bold()); Text("Start your round on iPhone.").font(.footnote).multilineTextAlignment(.center); Button("Reconnect") { model.refresh() } } }

}

struct WatchScoring: View {
    let round: RoundSnapshot
    @ObservedObject var model: WatchRound
    @State private var step = 0
    @State private var strokes = 4
    @State private var fairway: String?
    @State private var green: String?
    @State private var chips: Int?
    @State private var putts: Int?
    @State private var saved = false
    @State private var pendingSave = false
    private var steps: [String] { ["Score"] + (round.par > 3 ? ["Fairway"] : []) + ["Green", "Chips", "Putts", "Review"] }
    private var page: String { steps[min(step, steps.count - 1)] }
    private var valid: Bool { (chips ?? 0) + (putts ?? 0) <= strokes }
    private var key: String { String(round.hole) }
    private func advance() { withAnimation(.easeOut(duration: 0.18)) { step = min(step + 1, steps.count - 1) } }
    private func load() {
        let s = round.scores[key]; strokes = s?.own ?? round.par; fairway = s?.fairway; green = s?.green; chips = s?.chips; putts = s?.putts
    }
    private func save() {
        var fields: [String: Any] = ["strokes": strokes]
        var skipped: [String] = []
        if let fairway, round.par > 3 { fields["fairway"] = fairway } else { skipped.append("fairway") }
        if let green { fields["green"] = green } else { skipped.append("green") }
        if let chips { fields["chips"] = chips } else { skipped.append("chips") }
        if let putts { fields["putts"] = putts } else { skipped.append("putts") }
        fields["skipped"] = skipped; pendingSave = true; model.send("score", fields: fields)
    }
    private func display(_ value: String?) -> String { value == "hit" ? "Hit" : value == "miss" ? "Missed" : value?.capitalized ?? "Skipped" }
    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(spacing: 8) {
                    Color.clear.frame(height: 1).id("top")
                    if saved {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(.green)
                        Text("Hole saved.").font(.headline)
                        Text("On your iPhone.").font(.caption)
                        Button("Edit this hole") { saved = false; step = 0 }
                    } else {
                        HStack { Button { step = max(0, step - 1) } label: { Image(systemName: "chevron.left") }.buttonStyle(.plain).frame(minWidth: 36, minHeight: 36).disabled(step == 0); Spacer(); Text("\(step + 1) of \(steps.count)").font(.caption2); Spacer(); if page != "Score" && page != "Review" { Button("Skip") { switch page { case "Fairway": fairway = nil; case "Green": green = nil; case "Chips": chips = nil; case "Putts": putts = nil; default: break }; advance() }.buttonStyle(.plain).font(.caption2).frame(minWidth: 40, minHeight: 36) } }
                        Text(page == "Green" ? "Green in regulation?" : page == "Fairway" ? "Fairway hit?" : page == "Score" ? "Your score" : page == "Review" ? "Review hole \(round.hole)" : page).font(.headline).multilineTextAlignment(.center)
                        if page == "Score" {
                            Button("Save score only · \(strokes)") { step = steps.count - 1 }.font(.caption)
                            Stepper("\(strokes) strokes", value: $strokes, in: 1...99)
                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())]) { ForEach(max(1, round.par - 2)...max(1, round.par - 2) + 5, id: \.self) { n in Button(String(n)) { strokes = n; advance() }.frame(minHeight: 38) } }
                            Button("Use \(strokes) strokes") { advance() }.tint(Color(red: 0.106, green: 0.302, blue: 0.243))
                        } else if page == "Fairway" {
                            WatchFairwayPicker(value: fairway) { fairway = $0; advance() }
                        } else if page == "Green" {
                            Text("On in \(round.par - 2) shots or fewer.").font(.caption2)
                            Button("Yes, in regulation") { green = "hit"; advance() }
                            Button("No, missed green") { green = "miss"; advance() }
                        } else if page == "Chips" || page == "Putts" {
                            let isChips = page == "Chips"
                            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())]) { ForEach(0...3, id: \.self) { n in Button("\(n) \(isChips ? "chips" : "putts")") { if isChips { chips = n } else { putts = n }; advance() }.disabled(n > strokes).frame(minHeight: 40) } }
                            Stepper(value: Binding(get: { (isChips ? chips : putts) ?? 0 }, set: { if isChips { chips = $0 } else { putts = $0 } }), in: 0...min(10, strokes)) { Text("\((isChips ? chips : putts) ?? 0)") }
                            Button("Use this count") { if isChips { chips = chips ?? 0 } else { putts = putts ?? 0 }; advance() }
                        } else {
                            review("Score", String(strokes), 0)
                            if round.par > 3 { review("Fairway", display(fairway), 1) }
                            review("Green in reg", green == "hit" ? "Yes" : green == nil ? "Skipped" : "No", steps.firstIndex(of: "Green")!)
                            review("Chips", chips.map(String.init) ?? "Skipped", steps.firstIndex(of: "Chips")!)
                            review("Putts", putts.map(String.init) ?? "Skipped", steps.firstIndex(of: "Putts")!)
                            if !valid { Text("Chips and putts exceed your score.").font(.caption2).foregroundStyle(.orange) }
                            Button("Save hole") { save() }.tint(Color(red: 0.106, green: 0.302, blue: 0.243)).disabled(!valid || model.busy || !model.reachable)
                        }
                    }
                }.id(page)
            }
            .onChange(of: step) { _, _ in proxy.scrollTo("top", anchor: .top) }
        }
        .onAppear { load() }
        .onChange(of: round.hole) { _, _ in load(); step = 0; saved = false; pendingSave = false }
        .onChange(of: model.notice) { _, notice in
            if pendingSave && notice == "Updated on your iPhone." { saved = true; pendingSave = false }
            else if !notice.isEmpty { pendingSave = false }
        }
        .onChange(of: round.scores[key]) { _, value in
            if pendingSave && value?.own == strokes && value?.putts == putts && value?.chips == chips && value?.green == green && (round.par == 3 || value?.fairway == fairway) { saved = true }
            pendingSave = false; load()
        }
    }
    private func review(_ label: String, _ value: String, _ index: Int) -> some View { Button { step = index } label: { HStack { Text(label); Spacer(); Text(value).foregroundStyle(.secondary) } }.font(.caption) }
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
    private let green = Color(red: 0.106, green: 0.302, blue: 0.243)
    var body: some View {
        VStack(spacing: 6) {
            HStack(spacing: 4) {
                pick("left", "Left", "arrow.left", "Missed fairway left")
                ZStack { Capsule().fill(green.opacity(0.3)).frame(width: 48, height: 78); pick("hit", "Hit", "checkmark", "Hit fairway") }
                pick("right", "Right", "arrow.right", "Missed fairway right")
            }
            pick("short", "Short", "arrow.down", "Missed fairway short")
        }.accessibilityElement(children: .contain)
    }
    private func pick(_ key: String, _ label: String, _ symbol: String, _ name: String) -> some View {
        Button { choose(key) } label: { VStack(spacing: 3) { Image(systemName: symbol); Text(label).font(.caption2) }.frame(maxWidth: .infinity, minHeight: 40) }
        .accessibilityLabel(name).tint(value == key ? green : Color.gray.opacity(0.3))
    }
}


struct WatchYardages: View {
    let round: RoundSnapshot
    private var green: Bool { round.onGreen == true }
    private var units: String { round.units == "metres" ? "m" : green ? "ft" : "yd" }
    private var distance: String {
        if green { return round.units == "metres" ? round.greenMetres.map { String(format: "%.1f", $0) } ?? "—" : round.greenFeet.map(String.init) ?? "—" }
        return round.middle.map(String.init) ?? "—"
    }
    var body: some View {
        ScrollView {
            VStack(spacing: 9) {
                Text("Hole \(round.hole) · Par \(round.par)").font(.caption).foregroundStyle(.secondary)
                WatchLocationStatus(location: round.location)
                Text("\(round.source == "Tee estimate" && !green ? "Pin from tee" : "To the pin") · \(units)").font(.caption2)
                Text(distance).font(.system(size: 64, weight: .bold, design: .rounded)).minimumScaleFactor(0.5)
                if green { Text("On the green").font(.caption2) }
                else { HStack { yard("Front", round.front); Spacer(); yard("Back", round.back) } }
                if let like = green ? nil : round.playsLike { Text("Plays like \(like)").font(.caption2).foregroundStyle(.secondary) }
                if let wind = round.wind { Text(wind).font(.caption2).foregroundStyle(.secondary) }
                Text(round.waiting >= 2 ? "Waiting · \(round.waiting) min" : "Check Pace for your finish").font(.caption2)
            }
        }
    }
    private func yard(_ label: String, _ n: Int?) -> some View { VStack { Text(label).font(.caption2).foregroundStyle(.secondary); Text(n.map(String.init) ?? "—").font(.title3.bold()) } }
}
struct WatchPaceView: View {
    let round: RoundSnapshot
    private func clock(_ value: Double?) -> String {
        guard let value else { return "Updating" }
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: round.tz ?? TimeZone.current.identifier); f.dateFormat = "h:mm a"
        return f.string(from: Date(timeIntervalSince1970: value / 1000))
    }
    private func duration(_ value: Int?) -> String { guard let n = value, n >= 0 else { return "Updating" }; return n >= 60 ? "\(n / 60)h\(n % 60 == 0 ? "" : " \(n % 60)m")" : "\(n)m" }
    var body: some View {
        let low = round.finishLow ?? round.finish, high = round.finishHigh ?? round.finish
        ScrollView {
            VStack(spacing: 9) {
                Text("Estimated time left").font(.caption2).foregroundStyle(.secondary)
                Text(duration(round.remaining)).font(.system(size: 32, weight: .bold, design: .rounded))
                VStack(spacing: 4) {
                    Text(low != high ? "Finish between" : "Estimated finish").font(.caption2).foregroundStyle(.secondary)
                    Text(clock(low)).font(.title3.bold())
                    if low != high { Text("and \(clock(high))").font(.headline) }
                    Text(round.timeZoneLabel ?? "Local time").font(.caption2).foregroundStyle(.secondary)
                }.frame(maxWidth: .infinity).padding(8).background(.gray.opacity(0.12), in: RoundedRectangle(cornerRadius: 14))
                Text(round.waiting >= 2 ? "Waiting \(round.waiting) min" : round.behind >= 5 ? "\(round.behind) min behind" : "On pace").font(.headline)
                Text(round.waiting >= 2 ? "Waiting is separate from your playing pace." : "\(duration(round.elapsed)) played so far").font(.caption2)
                ForEach(round.upcoming, id: \.hole) { h in HStack { Text("Hole \(h.hole)"); Spacer(); Text(h.wait > 0 ? "\(h.wait) min wait" : "No wait expected") }.font(.caption2) }
                Text("Estimates, not a clear-to-hit signal.").font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
}


struct WatchLocationStatus: View {
    var location: WatchLocation?
    private func label(_ now: Date) -> String {
        guard let l = location else { return "Location unconfirmed" }
        switch l.kind {
        case "simulated": return "Demo position"
        case "manual": return "Manual position"
        case "tee": return "From tee · no GPS"
        case "updating": return "Finding location…"
        default:
            guard let at = l.fixAt else { return "Location unconfirmed" }
            let age = max(0, Int(now.timeIntervalSince1970 - at / 1000))
            if age > 30 { return "Last GPS · \(age < 60 ? "\(age)s" : "\(age / 60)m") ago" }
            return (l.accuracy ?? 0) > 25 ? "Approximate GPS" : "Live GPS"
        }
    }
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { context in
            Text(label(context.date)).font(.caption2).foregroundStyle(.secondary)
                .accessibilityLabel("Location status: \(label(context.date))")
        }
    }
}
